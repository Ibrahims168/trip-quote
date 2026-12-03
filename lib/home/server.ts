import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { DASH_QUOTE_COLUMNS } from "@/lib/dashboard/server";
import { LANDING_COOKIE, isLanding, pickWorkspacePrefs, type HomePrefs, type Landing } from "./prefs";
import type { HomeQuote } from "./model";

/**
 * The user's Home prefs for this workspace. `synced` is false when the
 * preferences migration isn't applied yet — the client then keeps prefs on
 * this device so nothing breaks.
 */
export async function loadHomePrefs(userId: string, agencyId: string): Promise<{ prefs: HomePrefs | null; synced: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_preferences").select("home").eq("user_id", userId).maybeSingle();
  if (error) return { prefs: null, synced: false };
  return { prefs: pickWorkspacePrefs(data?.home, agencyId), synced: true };
}

/** Where to send the user after sign-in: their saved choice, else the cookie mirror, else Home. */
export async function resolveLanding(userId: string, agencyId: string): Promise<Landing> {
  const saved = await loadHomePrefs(userId, agencyId);
  if (saved.prefs) return saved.prefs.landing;
  const c = (await cookies()).get(LANDING_COOKIE)?.value;
  return isLanding(c) ? c : "home";
}

/** Recent active quotations with cover images (for thumbnails). Falls back if archived_at is missing. */
export async function loadHomeQuotes(limit = 400): Promise<HomeQuote[]> {
  const supabase = await createClient();
  const cols = `${DASH_QUOTE_COLUMNS}, cover_image_url`;
  const base = () => supabase.from("quotes").select(cols).order("updated_at", { ascending: false }).limit(limit);
  let { data, error } = await base().is("archived_at", null);
  if (error && /archived_at/.test(error.message)) ({ data, error } = await base());
  return ((data ?? []) as unknown as HomeQuote[]).map((q) => ({ ...q, total: Number(q.total) || 0, profit: Number(q.profit) || 0 }));
}
