"use server";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { normalizePrefs } from "@/lib/dashboard/layout";

type Result = { ok: true; stored: "account" } | { ok: false; stored: "device"; error: string };

/**
 * Saves the signed-in user's dashboard preferences. If the preferences table
 * isn't there yet (migration 20261210 not applied) the client keeps them on
 * this device instead, so nothing breaks.
 */
export async function saveDashboardPrefs(raw: unknown): Promise<Result> {
  const ctx = await requireAgency();
  const prefs = normalizePrefs(raw);
  const json = JSON.stringify(prefs);
  if (json.length > 30_000) return { ok: false, stored: "device", error: "Preferences are too large." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("user_preferences")
    .upsert({ user_id: ctx.userId, dashboard: prefs, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return { ok: false, stored: "device", error: /user_preferences/.test(error.message) ? "migration" : "Could not save to your account." };
  return { ok: true, stored: "account" };
}
