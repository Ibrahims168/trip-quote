"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canManageAgency, getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import { MODEL_ID_RE, PROVIDERS, PROVIDER_IDS, type AiProviderId } from "@/lib/ai/catalog";
import { encryptSecret, keyHint } from "@/lib/ai/crypto";
import { loadAiSettings, missingAiTable } from "@/lib/ai/config";
import { AiError, generate } from "@/lib/ai/providers";
import { getAiStatus, type AiStatus } from "@/lib/ai/status";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export async function fetchAiStatus(): Promise<AiStatus | null> {
  return getAiStatus();
}

const settingsInput = z.object({
  provider: z.enum(PROVIDER_IDS as [AiProviderId, ...AiProviderId[]]),
  model: z.string().trim().regex(MODEL_ID_RE, "Model names use letters, digits, dots and dashes.").optional().nullable(),
  apiKey: z.string().trim().max(400).optional().nullable(),
  removeKey: z.boolean().default(false),
  monthlyLimit: z.coerce.number().int().min(1).max(100000).optional().nullable(),
});

async function verifyKey(provider: AiProviderId, model: string, apiKey: string): Promise<string | null> {
  try {
    await generate({ provider, model, apiKey }, { system: "You are a connection test.", messages: [{ role: "user", content: "Reply with the word OK." }], maxTokens: 200, effort: "low" });
    return null;
  } catch (e) {
    return e instanceof AiError ? e.message : "Couldn't reach the AI provider with this key.";
  }
}

/** Owners/admins only. The key is verified, encrypted and stored server-side; it is never sent back to the browser. */
export async function saveAiSettings(input: z.input<typeof settingsInput>): Promise<Result<{ status: AiStatus | null }>> {
  const ctx = await getAgencyContext();
  if (!ctx) return { ok: false, error: "Your session expired — please sign in again." };
  if (!canManageAgency(ctx.role)) return { ok: false, error: "Only owners and admins can change AI settings." };
  if (!rateLimit(`ai-settings:${ctx.userId}`, 10, 10 * 60_000).ok) return { ok: false, error: "Too many changes — try again in a few minutes." };
  const p = settingsInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid settings." };
  const d = p.data;
  const model = d.model || PROVIDERS[d.provider].defaultModel;

  const { row, ready } = await loadAiSettings(ctx.agency.id);
  if (!ready) return { ok: false, error: "The AI database update hasn't been applied yet (migration 20261208_ai)." };

  const patch: Record<string, unknown> = { agency_id: ctx.agency.id, provider: d.provider, model, monthly_request_limit: d.monthlyLimit ?? null, updated_by: ctx.userId };
  if (d.apiKey) {
    if (/\s/.test(d.apiKey) || d.apiKey.length < 20) return { ok: false, error: "That doesn't look like an API key." };
    const problem = await verifyKey(d.provider, model, d.apiKey);
    if (problem) return { ok: false, error: `Key not saved: ${problem}` };
    patch.api_key_ciphertext = encryptSecret(d.apiKey);
    patch.api_key_hint = keyHint(d.apiKey);
  } else if (d.removeKey) {
    patch.api_key_ciphertext = null;
    patch.api_key_hint = null;
  } else if (row?.api_key_ciphertext && row.provider !== d.provider) {
    return { ok: false, error: `Your saved key is for ${PROVIDERS[row.provider].label}. Paste a ${PROVIDERS[d.provider].label} key to switch provider.` };
  }

  const { error } = await createAdminClient().from("ai_settings").upsert(patch, { onConflict: "agency_id" });
  if (error) {
    log.error("ai.settings_save_failed", { code: error.code });
    return { ok: false, error: missingAiTable(error.message) ? "The AI database update hasn't been applied yet." : "Couldn't save AI settings." };
  }
  log.info("ai.settings_changed", { agencyId: ctx.agency.id, by: ctx.userId, provider: d.provider, keyChanged: Boolean(d.apiKey || d.removeKey) });
  revalidatePath("/dashboard/ai", "layout");
  return { ok: true, status: await getAiStatus() };
}

/** Sends a tiny request with the active configuration (counts as one request). */
export async function testAiConnection(): Promise<Result<{ provider: string; model: string }>> {
  const ctx = await getAgencyContext();
  if (!ctx) return { ok: false, error: "Your session expired — please sign in again." };
  if (!canManageAgency(ctx.role)) return { ok: false, error: "Only owners and admins can test the connection." };
  if (!rateLimit(`ai-test:${ctx.userId}`, 5, 10 * 60_000).ok) return { ok: false, error: "Too many tests — try again in a few minutes." };
  const { resolveAi } = await import("@/lib/ai/config");
  const ai = await resolveAi(ctx.agency.id);
  if (!ai.conn) return { ok: false, error: "No AI provider key is configured." };
  const problem = await verifyKey(ai.conn.provider, ai.conn.model, ai.conn.apiKey);
  const { recordUsage } = await import("@/lib/ai/usage");
  await recordUsage({ agencyId: ctx.agency.id, userId: ctx.userId, feature: "copilot", provider: ai.conn.provider, model: ai.conn.model, source: ai.source!, inputTokens: 20, outputTokens: 5, status: problem ? "error" : "ok" });
  return problem ? { ok: false, error: problem } : { ok: true, provider: PROVIDERS[ai.conn.provider].label, model: ai.conn.model };
}

// ── Conversation history (private to the signed-in user via RLS) ──
export interface ConversationLite { id: string; title: string; updated_at: string; context: { kind?: string; label?: string } }

export async function listConversations(query = "", limit = 30): Promise<Result<{ items: ConversationLite[] }>> {
  const ctx = await getAgencyContext();
  if (!ctx) return { ok: false, error: "Signed out." };
  const supabase = await createClient();
  let q = supabase.from("ai_conversations").select("id, title, updated_at, context").eq("user_id", ctx.userId).eq("agency_id", ctx.agency.id);
  const term = query.replace(/[%,()*\\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (term.length >= 2) q = q.ilike("title", `%${term}%`);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(Math.max(1, Math.min(100, limit)));
  if (error) return missingAiTable(error.message) ? { ok: true, items: [] } : { ok: false, error: "Couldn't load conversations." };
  return { ok: true, items: (data ?? []) as ConversationLite[] };
}

export interface SavedMessage { role: "user" | "assistant"; content: string; meta?: Record<string, unknown> }

export async function getConversation(id: string): Promise<Result<{ title: string; messages: SavedMessage[] }>> {
  if (!z.guid().safeParse(id).success) return { ok: false, error: "Not found." };
  const supabase = await createClient();
  const [conv, msgs] = await Promise.all([
    supabase.from("ai_conversations").select("title").eq("id", id).maybeSingle(),
    supabase.from("ai_messages").select("role, content, meta").eq("conversation_id", id).order("created_at").limit(200),
  ]);
  if (msgs.error || !conv.data) return { ok: false, error: "Couldn't load the conversation." };
  return { ok: true, title: String(conv.data.title ?? ""), messages: (msgs.data ?? []) as SavedMessage[] };
}

export async function renameConversation(id: string, title: string): Promise<Result> {
  if (!z.guid().safeParse(id).success) return { ok: false, error: "Not found." };
  const clean = title.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!clean) return { ok: false, error: "Give the conversation a name." };
  const supabase = await createClient();
  const { error } = await supabase.from("ai_conversations").update({ title: clean }).eq("id", id);
  return error ? { ok: false, error: "Couldn't rename the conversation." } : { ok: true };
}

export async function deleteConversation(id: string): Promise<Result> {
  if (!z.guid().safeParse(id).success) return { ok: false, error: "Not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("ai_conversations").delete().eq("id", id);
  return error ? { ok: false, error: "Couldn't delete the conversation." } : { ok: true };
}
