import "server-only";
import { cache } from "react";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier } from "@/lib/plans";
import { extensionAccess, resolveAll, type ExtensionMap, type ExtensionRow } from "./state";

export const missingTable = (msg: string) => /agency_extensions/.test(msg) && /does not exist|schema cache/.test(msg);

/**
 * The current workspace's extensions, cached per request.
 * If the migration hasn't been applied yet, every extension falls back to its
 * default so existing features keep working, and `ready` is false.
 */
export const getExtensions = cache(async (): Promise<{ map: ExtensionMap; ready: boolean; error: string | null }> => {
  const ctx = await getAgencyContext();
  const plan = (ctx?.plan.id ?? "free") as PlanTier;
  if (!ctx) return { map: resolveAll([], plan), ready: false, error: null };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("agency_extensions")
    .select("extension_id, enabled, settings, early_access_requested_at, updated_at")
    .eq("agency_id", ctx.agency.id);

  if (error) {
    if (!missingTable(error.message)) console.error("[extensions] load failed", error.message);
    return { map: resolveAll([], plan), ready: false, error: missingTable(error.message) ? null : "Could not load extensions." };
  }
  return { map: resolveAll((data ?? []) as ExtensionRow[], plan), ready: true, error: null };
});

export async function getExtensionAccess() {
  return extensionAccess((await getExtensions()).map);
}

/** Server-side capabilities the platform operator provides (never exposes the values). */
export const serverCapabilities = () => ({ openai: Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY) });
