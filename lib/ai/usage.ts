import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { estimateCost, type AiFeature } from "./catalog";
import { missingAiTable } from "./config";
import { monthStart } from "./policy";

/**
 * AI usage metering. Every provider call is recorded (feature, model, token
 * counts, estimated cost, outcome) — never the prompt or the answer.
 * Until the migration is applied, counts are kept in memory so limits still hold.
 */
const memory = new Map<string, number>();
const memKey = (agencyId: string) => `${agencyId}:${monthStart().slice(0, 7)}`;

export interface UsageEntry {
  agencyId: string;
  userId: string;
  feature: AiFeature;
  provider: string;
  model: string;
  source: "workspace" | "platform";
  inputTokens: number;
  outputTokens: number;
  status: "ok" | "error" | "invalid_output" | "refused";
}

export async function recordUsage(e: UsageEntry) {
  // One credit per answer the agent received: failed calls and the hidden corrective retry of an
  // invalid answer are logged (with their cost) but do not count against the monthly allowance.
  if (e.status === "ok") memory.set(memKey(e.agencyId), (memory.get(memKey(e.agencyId)) ?? 0) + 1);
  const cost = estimateCost(e.provider, e.model, e.inputTokens, e.outputTokens) ?? 0;
  log.info("ai.call", { agencyId: e.agencyId, feature: e.feature, provider: e.provider, model: e.model, in: e.inputTokens, out: e.outputTokens, status: e.status });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  const { error } = await createAdminClient().from("ai_usage").insert({
    agency_id: e.agencyId, user_id: e.userId, feature: e.feature, provider: e.provider, model: e.model.slice(0, 80), key_source: e.source,
    input_tokens: Math.max(0, Math.round(e.inputTokens)), output_tokens: Math.max(0, Math.round(e.outputTokens)), cost_usd: cost, status: e.status,
  });
  if (error && !missingAiTable(error.message)) log.error("ai.usage_insert_failed", { code: error.code });
}

/** AI requests that produced an answer this calendar month (errors, refusals and invalid-output retries don't count). */
export async function monthlyRequests(agencyId: string): Promise<number> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return memory.get(memKey(agencyId)) ?? 0;
  const { count, error } = await createAdminClient().from("ai_usage").select("id", { count: "exact", head: true })
    .eq("agency_id", agencyId).gte("created_at", monthStart()).eq("status", "ok");
  if (error) return memory.get(memKey(agencyId)) ?? 0;
  return count ?? 0;
}

export interface UsageSummary {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  byFeature: { feature: string; requests: number; costUsd: number }[];
  ready: boolean;
}

export async function usageSummary(agencyId: string): Promise<UsageSummary> {
  const empty: UsageSummary = { requests: memory.get(memKey(agencyId)) ?? 0, inputTokens: 0, outputTokens: 0, costUsd: 0, byFeature: [], ready: false };
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return empty;
  const { data, error } = await createAdminClient().from("ai_usage").select("feature, input_tokens, output_tokens, cost_usd, status")
    .eq("agency_id", agencyId).gte("created_at", monthStart()).limit(20000);
  if (error) return empty;
  const by = new Map<string, { requests: number; costUsd: number }>();
  const s: UsageSummary = { requests: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, byFeature: [], ready: true };
  for (const r of data ?? []) {
    if (r.status === "ok") s.requests++;
    s.inputTokens += r.input_tokens;
    s.outputTokens += r.output_tokens;
    s.costUsd += Number(r.cost_usd);
    const f = by.get(r.feature) ?? { requests: 0, costUsd: 0 };
    f.requests++;
    f.costUsd += Number(r.cost_usd);
    by.set(r.feature, f);
  }
  s.byFeature = [...by].map(([feature, v]) => ({ feature, ...v })).sort((a, b) => b.requests - a.requests);
  s.costUsd = Math.round(s.costUsd * 100) / 100;
  return s;
}
