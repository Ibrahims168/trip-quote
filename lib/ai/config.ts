import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { PROVIDERS, isProvider, type AiProviderId } from "./catalog";
import { decryptSecret } from "./crypto";
import type { AiConnection } from "./providers";

/**
 * Where TripQuote AI gets its provider key from:
 *  1. the workspace's own key (AI settings, encrypted in ai_settings), else
 *  2. the platform key from server environment variables.
 * Keys are only ever read here, on the server, and are never returned to a browser.
 */
export interface AiSettingsRow {
  agency_id: string;
  provider: AiProviderId;
  model: string | null;
  api_key_ciphertext: string | null;
  api_key_hint: string | null;
  monthly_request_limit: number | null;
  updated_at: string;
}

const ENV_KEYS: Record<AiProviderId, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY" };

export const missingAiTable = (msg: string | undefined) => !!msg && /ai_(settings|usage|conversations|messages)/.test(msg) && /does not exist|schema cache|Could not find/i.test(msg);

/** The platform's provider from env, or null when no key is set. */
export function platformConnection(): AiConnection | null {
  const preferred = process.env.AI_PROVIDER;
  const order: AiProviderId[] = [...(isProvider(preferred) ? [preferred] : []), "anthropic", "openai", "gemini"];
  for (const p of order) {
    const key = process.env[ENV_KEYS[p]]?.trim();
    if (!key) continue;
    const model = (p === preferred ? process.env.AI_MODEL : undefined) || (p === "openai" ? process.env.OPENAI_MODEL : undefined) || PROVIDERS[p].defaultModel;
    return { provider: p, model, apiKey: key };
  }
  return null;
}

export const platformProvider = () => {
  const c = platformConnection();
  return c ? { provider: c.provider, model: c.model } : null;
};

/** Reads the workspace's AI settings with the service role (the table is closed to browser roles). */
/** Why the AI tables can't be read: the server key is missing, the migration isn't applied, or another error. */
export type AiNotReady = "service_key" | "migration" | "error";

export async function loadAiSettings(agencyId: string): Promise<{ row: AiSettingsRow | null; ready: boolean; notReady?: AiNotReady }> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return { row: null, ready: false, notReady: "service_key" };
  const { data, error } = await createAdminClient().from("ai_settings").select("*").eq("agency_id", agencyId).maybeSingle();
  if (error) {
    const missing = missingAiTable(error.message);
    if (!missing) log.error("ai.settings_load_failed", { code: error.code });
    return { row: null, ready: false, notReady: missing ? "migration" : "error" };
  }
  return { row: (data as AiSettingsRow | null) ?? null, ready: true };
}

export interface ResolvedAi {
  conn: AiConnection | null;
  source: "workspace" | "platform" | null;
  settings: AiSettingsRow | null;
  /** False when the AI tables can't be read (see notReady). */
  ready: boolean;
  notReady?: AiNotReady;
  /** The workspace key exists but can't be decrypted (server encryption key changed). */
  keyBroken: boolean;
}

export async function resolveAi(agencyId: string): Promise<ResolvedAi> {
  const { row, ready, notReady } = await loadAiSettings(agencyId);
  if (row?.api_key_ciphertext) {
    const key = decryptSecret(row.api_key_ciphertext);
    if (key) return { conn: { provider: row.provider, model: row.model || PROVIDERS[row.provider].defaultModel, apiKey: key }, source: "workspace", settings: row, ready, notReady, keyBroken: false };
    log.error("ai.workspace_key_undecryptable", { agencyId });
    const p = platformConnection();
    return { conn: p, source: p ? "platform" : null, settings: row, ready, notReady, keyBroken: true };
  }
  const p = platformConnection();
  return { conn: p, source: p ? "platform" : null, settings: row, ready, notReady, keyBroken: false };
}
