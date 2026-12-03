"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAgency, canManageAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { securityEvent } from "@/lib/audit";
import { brandingSchema, firstError } from "@/lib/validation";
import { getStripe } from "@/lib/stripe";

type Result = { ok: true } | { ok: false; error: string };

export async function saveBranding(input: unknown): Promise<Result> {
  const ctx = await requireAgency();
  if (!canManageAgency(ctx.role)) return { ok: false, error: "Only owners and admins can change agency settings." };
  const parsed = brandingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;

  // Plan gating — enforced server-side, not just hidden in the UI.
  const patch: Record<string, unknown> = { ...d, social: Object.fromEntries(Object.entries(d.social).filter(([, v]) => v)) };
  if (!ctx.plan.can.branding) {
    delete patch.logo_url;
    delete patch.brand_color;
    delete patch.accent_color;
  }
  if (!ctx.plan.can.premiumTemplates) patch.quote_template = "classic";
  if (!ctx.plan.can.customDomain) delete patch.custom_domain;
  // Preferences from migration 20261203: only send them once the columns exist.
  if (!("quote_prefix" in ctx.agency)) for (const k of ["default_valid_days", "min_margin", "default_show_item_prices", "quote_prefix"]) delete patch[k];
  for (const k of Object.keys(patch)) if (patch[k] === undefined) delete patch[k];

  const supabase = await createClient();
  const { error } = await supabase.from("agencies").update(patch).eq("id", ctx.agency.id);
  if (error) return { ok: false, error: error.code === "23505" ? "That custom domain is already in use." : "Could not save settings." };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export async function updateProfile(fullName: string): Promise<Result> {
  const ctx = await requireAgency();
  const name = fullName.trim().slice(0, 120);
  if (!name) return { ok: false, error: "Name is required." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ full_name: name }).eq("id", ctx.userId);
  if (error) return { ok: false, error: "Could not update your profile." };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

/** GDPR erasure: cancels billing, deletes the agency (cascades to all data) and the owner's login. */
export async function deleteAgencyAccount(confirmName: string): Promise<Result> {
  const ctx = await requireAgency();
  if (ctx.role !== "owner") return { ok: false, error: "Only the agency owner can delete the account." };
  if (confirmName.trim() !== ctx.agency.name) return { ok: false, error: "Type the agency name exactly to confirm." };

  if (ctx.agency.stripe_subscription_id && process.env.STRIPE_SECRET_KEY) {
    try {
      await getStripe().subscriptions.cancel(ctx.agency.stripe_subscription_id);
    } catch (e) {
      console.error("[gdpr] could not cancel subscription", e);
    }
  }

  const admin = createAdminClient();
  // Remove uploaded files under <agency_id>/
  for (const f of ["logos", "covers", "services", "itinerary", "images"]) {
    const { data: files } = await admin.storage.from("agency-assets").list(`${ctx.agency.id}/${f}`, { limit: 1000 });
    if (files?.length) await admin.storage.from("agency-assets").remove(files.map((x) => `${ctx.agency.id}/${f}/${x.name}`));
  }
  const { error } = await admin.from("agencies").delete().eq("id", ctx.agency.id);
  if (error) return { ok: false, error: "Could not delete the agency. Please contact support." };
  await admin.auth.admin.deleteUser(ctx.userId);
  await securityEvent("account.deleted", { userId: ctx.userId, agencyId: ctx.agency.id });

  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/?account=deleted");
}

/** Records a two-factor change in the security log after checking it really happened. */
export async function recordMfaChange(enabled: boolean): Promise<void> {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const hasVerified = (data?.totp ?? []).some((f) => f.status === "verified");
  if (hasVerified === enabled) await securityEvent(enabled ? "auth.mfa_enrolled" : "auth.mfa_removed", { userId: ctx.userId });
}
