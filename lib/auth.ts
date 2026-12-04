import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { planOf, type PlanDef } from "@/lib/plans";
import type { Agency } from "@/lib/types";

export type Role = "owner" | "admin" | "agent";

export interface AgencyContext {
  userId: string;
  email: string;
  fullName: string;
  agency: Agency;
  role: Role;
  plan: PlanDef;
}

/** The user id inside the session cookie's access token (no network, not yet trusted). */
function tokenSubject(accessToken: string | undefined): string | null {
  try {
    const part = accessToken?.split(".")[1];
    if (!part) return null;
    const sub = JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")).sub;
    return typeof sub === "string" && /^[0-9a-f-]{36}$/i.test(sub) ? sub : null;
  } catch {
    return null;
  }
}

/**
 * Current user + their agency. Cached per request. Returns null when signed out.
 *
 * Performance: the verified user check (Supabase Auth) and the membership and
 * profile queries run in parallel instead of one after another — saving two
 * network round trips on every dashboard request. The queries use the id from
 * the session token only as a hint: the database validates the token itself
 * (row-level security), and the result is used only when the verified user
 * matches. Otherwise it falls back to the sequential path.
 */
export const getAgencyContext = cache(async (): Promise<AgencyContext | null> => {
  const supabase = await createClient();
  const membershipOf = (uid: string) => supabase.from("agency_members").select("role, agency:agencies(*)").eq("user_id", uid).order("created_at", { ascending: true }).limit(1).maybeSingle();
  const profileOf = (uid: string) => supabase.from("profiles").select("full_name").eq("id", uid).maybeSingle();

  const { data: { session } } = await supabase.auth.getSession(); // reads the cookie (refreshes only if expired)
  const hint = tokenSubject(session?.access_token);
  const [{ data: { user } }, hinted] = await Promise.all([
    supabase.auth.getUser(),
    hint ? Promise.all([membershipOf(hint), profileOf(hint)]) : Promise.resolve(null),
  ]);
  if (!user) return null;
  const [{ data: membership }, { data: profile }] = hinted && hint === user.id ? hinted : await Promise.all([membershipOf(user.id), profileOf(user.id)]);

  const agency = (membership?.agency ?? null) as unknown as Agency | null;
  if (!agency) return null;

  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? "",
    agency,
    role: membership!.role as Role,
    plan: planOf(agency.plan),
  };
});

/** For pages/actions in the agency app. Redirects when not allowed. */
export async function requireAgency(): Promise<AgencyContext> {
  const ctx = await getAgencyContext();
  if (!ctx) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    // Signed in but no agency — platform admins land on /admin.
    const { data: isAdmin } = await supabase.rpc("is_platform_admin");
    redirect(isAdmin ? "/admin" : "/login?error=no_agency");
  }
  return ctx;
}

export async function requirePlatformAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) {
    const { securityEvent } = await import("@/lib/audit");
    await securityEvent("access.denied", { userId: user.id, area: "admin" });
    redirect("/dashboard");
  }
  return { userId: user.id, email: user.email ?? "" };
}

export const canManageAgency = (role: Role) => role === "owner" || role === "admin";
