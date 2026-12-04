"use server";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizeScenarios } from "@/lib/analytics/simulator";

type Result = { ok: true; stored: "account" } | { ok: false; stored: "device"; error: string };

/**
 * Saves the user's simulator scenarios for this workspace. Scenarios are
 * plans only — nothing here touches quotations or other business records.
 * Without migration 20261213 the client keeps them on this device instead.
 */
export async function saveScenarios(raw: unknown): Promise<Result> {
  const ctx = await requireAgency();
  const scenarios = normalizeScenarios(raw);
  const supabase = await createClient();
  const { data, error: readErr } = await supabase.from("user_preferences").select("analytics").eq("user_id", ctx.userId).maybeSingle();
  if (readErr) return { ok: false, stored: "device", error: /analytics|user_preferences/.test(readErr.message) ? "migration" : "Could not save to your account." };
  const all = (data?.analytics && typeof data.analytics === "object" ? data.analytics : {}) as Record<string, unknown>;
  const next = { ...all, [ctx.agency.id]: { scenarios } };
  if (JSON.stringify(next).length > 60_000) return { ok: false, stored: "device", error: "Too many saved scenarios." };
  const { error } = await supabase.from("user_preferences").upsert({ user_id: ctx.userId, analytics: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return { ok: false, stored: "device", error: /analytics|user_preferences/.test(error.message) ? "migration" : "Could not save to your account." };
  return { ok: true, stored: "account" };
}
