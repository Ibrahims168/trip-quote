"use server";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { limitByIp, rateLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/safe-redirect";
import { emailRef, securityEvent } from "@/lib/audit";
import { needsMfa } from "@/lib/mfa";
import { emails, sendEmail } from "@/lib/email";
import { CURRENCY_CODES } from "@/lib/currency";
import { appUrl } from "@/lib/utils";
import { welcomeCookie } from "@/lib/motion/welcome";

/** One-time branded welcome on the next dashboard paint (see components/motion/welcome.tsx). */
const markWelcome = async (kind: "back" | "new") => { (await cookies()).set(welcomeCookie(kind)); };

export type AuthState = { error?: string; message?: string } | undefined;

const safeNext = (n: FormDataEntryValue | null) => safeNextPath(n);

/**
 * Base URL for links in auth emails. In production this is always the
 * configured app URL — never a request header, which an attacker could
 * forge to point password-reset links at their own site.
 */
async function origin() {
  if (process.env.NODE_ENV === "production") return appUrl();
  const h = await headers();
  return h.get("origin") || appUrl();
}

export async function login(_: AuthState, form: FormData): Promise<AuthState> {
  if (!(await limitByIp("login", 10, 60_000)).ok) return { error: "Too many attempts. Please wait a minute and try again." };
  const parsed = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) }).safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });
  if (!parsed.success) return { error: "Enter a valid email and password." };
  // Per-account limit too, so one account can't be brute-forced from many IPs.
  if (!rateLimit(`login-acct:${parsed.data.email.toLowerCase()}`, 10, 15 * 60_000).ok) {
    await securityEvent("auth.login_rate_limited", { user: emailRef(parsed.data.email) });
    return { error: "Too many attempts for this account. Please wait 15 minutes or reset your password." };
  }

  const supabase = await createClient();
  const { data: signedIn, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await securityEvent("auth.login_failed", { user: emailRef(parsed.data.email), reason: error.code ?? "invalid" });
    if (error.message.toLowerCase().includes("confirm")) return { error: "Please verify your email first — check your inbox for the confirmation link." };
    return { error: "Incorrect email or password." };
  }
  const next = safeNext(form.get("next"));
  if (await needsMfa(supabase)) redirect(`/login/mfa?next=${encodeURIComponent(next)}`);
  await securityEvent("auth.login_succeeded", { userId: signedIn.user?.id });
  await markWelcome("back");
  redirect(next);
}

const signupSchema = z.object({
  full_name: z.string().trim().min(1, "Enter your name").max(120),
  agency_name: z.string().trim().min(1, "Enter your agency name").max(120),
  email: z.string().trim().email("Enter a valid email"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72)
    .regex(/[A-Za-z]/, "Password must include a letter")
    .regex(/\d/, "Password must include a number"),
  currency: z.enum(CURRENCY_CODES).default("USD"),
  terms: z.literal("on", { error: "Please accept the terms and privacy policy" }),
});

export async function signup(_: AuthState, form: FormData): Promise<AuthState> {
  if (!(await limitByIp("signup", 5, 10 * 60_000)).ok) return { error: "Too many sign-up attempts. Please try again later." };
  const parsed = signupSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { data: setting } = await supabase.from("platform_settings").select("value").eq("key", "signups_enabled").maybeSingle();
  if (setting && setting.value === false) return { error: "New sign-ups are temporarily paused. Please try again soon." };

  const { full_name, agency_name, email, password, currency } = parsed.data;
  const next = safeNext(form.get("next"));
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name, agency_name, currency },
      emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: error.message.includes("registered") ? "An account with this email already exists." : error.message };

  await securityEvent("auth.signup", { userId: data.user?.id, user: emailRef(email) });
  const welcome = emails.welcome(full_name);
  await sendEmail({ to: email, ...welcome });

  // If email confirmation is disabled (e.g. local dev), the user is signed in already.
  if (data.session) { await markWelcome("new"); redirect(next); }
  return { message: `We sent a verification link to ${email}. Click it to activate your account.` };
}

export async function requestPasswordReset(_: AuthState, form: FormData): Promise<AuthState> {
  if (!(await limitByIp("reset", 5, 10 * 60_000)).ok) return { error: "Too many requests. Please try again later." };
  const email = z.string().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email." };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${await origin()}/auth/callback?next=/reset-password`,
  });
  await securityEvent("auth.password_reset_requested", { user: emailRef(email.data) });
  // Same response whether or not the account exists (no user enumeration).
  return { message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_: AuthState, form: FormData): Promise<AuthState> {
  const pw = signupSchema.shape.password.safeParse(form.get("password"));
  if (!pw.success) return { error: pw.error.issues[0]?.message };
  if (form.get("password") !== form.get("confirm")) return { error: "Passwords do not match." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: pw.data });
  if (error) return { error: "Your reset link has expired. Please request a new one." };
  const { data: u } = await supabase.auth.getUser();
  await securityEvent("auth.password_changed", { userId: u.user?.id });
  redirect("/dashboard?password=updated");
}

export async function signOut() {
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  await supabase.auth.signOut();
  await securityEvent("auth.signed_out", { userId: u.user?.id });
  redirect("/login");
}

/** Second sign-in step for accounts with two-factor authentication. */
export async function verifyMfa(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect("/login");
  if (!rateLimit(`mfa:${u.user.id}`, 6, 5 * 60_000).ok) {
    await securityEvent("auth.login_rate_limited", { userId: u.user.id, step: "mfa" });
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  if (code.length !== 6) return { error: "Enter the 6-digit code from your authenticator app." };
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = (factors?.totp ?? []).find((f) => f.status === "verified");
  if (!factor) redirect(safeNext(form.get("next")));
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) {
    await securityEvent("auth.mfa_failed", { userId: u.user.id });
    return { error: "That code didn't match. Use the newest code from your app." };
  }
  await securityEvent("auth.login_succeeded", { userId: u.user.id, mfa: true });
  await markWelcome("back");
  redirect(safeNext(form.get("next")));
}

