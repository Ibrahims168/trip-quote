"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgency, canManageAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { brandingSchema, firstError } from "@/lib/validation";
import { mergeStates, normalizeState, resetState, type OnboardingState, type ResetScope } from "@/lib/onboarding/state";

type SaveResult = { ok: true; stored: "account"; state: OnboardingState } | { ok: false; stored: "device"; error: string };

const missingTable = (msg: string) => /user_onboarding|schema cache|does not exist/i.test(msg);

async function readRow(userId: string, agencyId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_onboarding").select("state").eq("user_id", userId).eq("agency_id", agencyId).maybeSingle();
  return { supabase, stored: data ? normalizeState(data.state) : null, error };
}

/**
 * Saves onboarding progress for the signed-in user in the current workspace.
 * The incoming state is merged with what's stored, so a second device never
 * erases progress made on the first.
 */
export async function saveOnboarding(raw: unknown): Promise<SaveResult> {
  const ctx = await requireAgency();
  const incoming = normalizeState(raw);
  const { supabase, stored, error: readError } = await readRow(ctx.userId, ctx.agency.id);
  if (readError) return { ok: false, stored: "device", error: missingTable(readError.message) ? "migration" : "Could not save your progress." };
  const state = stored ? mergeStates(stored, incoming) : incoming;
  if (JSON.stringify(state).length > 30_000) return { ok: false, stored: "device", error: "Progress data is too large." };
  const { error } = await supabase.from("user_onboarding").upsert(
    { user_id: ctx.userId, agency_id: ctx.agency.id, state, updated_at: new Date().toISOString() },
    { onConflict: "user_id,agency_id" },
  );
  if (error) return { ok: false, stored: "device", error: missingTable(error.message) ? "migration" : "Could not save your progress." };
  return { ok: true, stored: "account", state };
}

const SCOPES: ResetScope[] = ["all", "wizard", "tours", "tips", "checklist"];

/** "Restart onboarding" and the narrower resets. Starts a new epoch so older saves can't bring progress back. */
export async function resetOnboarding(scope: ResetScope, deviceState: unknown): Promise<SaveResult> {
  const ctx = await requireAgency();
  if (!SCOPES.includes(scope)) return { ok: false, stored: "device", error: "Unknown reset." };
  const { supabase, stored, error: readError } = await readRow(ctx.userId, ctx.agency.id);
  if (readError) return { ok: false, stored: "device", error: missingTable(readError.message) ? "migration" : "Could not reset." };
  const base = stored ?? normalizeState(deviceState);
  const device = normalizeState(deviceState);
  // Start from whichever copy is further along, so the new epoch is higher than both.
  const from = device.epoch > base.epoch ? device : base;
  const state = resetState(from, scope, new Date().toISOString());
  const { error } = await supabase.from("user_onboarding").upsert(
    { user_id: ctx.userId, agency_id: ctx.agency.id, state, updated_at: new Date().toISOString() },
    { onConflict: "user_id,agency_id" },
  );
  if (error) return { ok: false, stored: "device", error: "Could not reset." };
  return { ok: true, stored: "account", state };
}

/** The subset of agency settings the setup assistant edits. Validated with the same rules as Settings. */
const basicsSchema = brandingSchema
  .pick({ name: true, email: true, phone: true, whatsapp: true, website: true, address: true, logo_url: true, brand_color: true, default_currency: true })
  .partial()
  .extend({ name: z.string().trim().min(1, "Agency name is required").max(120).optional() });

type BasicsResult = { ok: true } | { ok: false; error: string };

/** Saves agency profile, branding and currency from the setup assistant. Owners and admins only. */
export async function saveAgencyBasics(input: unknown): Promise<BasicsResult> {
  const ctx = await requireAgency();
  if (!canManageAgency(ctx.role)) return { ok: false, error: "Only owners and admins can change agency settings." };
  const parsed = basicsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const patch: Record<string, unknown> = { ...parsed.data };
  // Plan gating — enforced here, not just hidden in the UI.
  if (!ctx.plan.can.branding) { delete patch.logo_url; delete patch.brand_color; }
  for (const k of Object.keys(patch)) if (patch[k] === undefined) delete patch[k];
  if (!Object.keys(patch).length) return { ok: true };
  const supabase = await createClient();
  const { error } = await supabase.from("agencies").update(patch).eq("id", ctx.agency.id);
  if (error) return { ok: false, error: "Could not save. Please try again." };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
