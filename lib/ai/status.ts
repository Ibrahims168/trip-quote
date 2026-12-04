import "server-only";
import { canManageAgency, getAgencyContext } from "@/lib/auth";
import { getExtensionAccess } from "@/lib/extensions/server";
import { PROVIDERS, type AiProviderId } from "./catalog";
import { platformProvider, resolveAi } from "./config";
import { checkAiAccess, monthlyLimit } from "./policy";
import { monthlyRequests } from "./usage";

/** What the browser may know about AI availability — never any key material. */
export interface AiStatus {
  available: boolean;
  /** Why AI can't be used right now (null when available). */
  reason: string | null;
  reasonCode: "forbidden" | "not_configured" | "quota" | null;
  planAllows: boolean;
  extensionOn: boolean;
  canManage: boolean;
  source: "workspace" | "platform" | null;
  provider: AiProviderId | null;
  providerLabel: string | null;
  model: string | null;
  keyHint: string | null;
  keyBroken: boolean;
  platformAvailable: boolean;
  ready: boolean;
  /** Why ready is false: server key missing, migration missing, or another database error. */
  notReady: "service_key" | "migration" | "error" | null;
  savedProvider: AiProviderId | null;
  savedModel: string | null;
  monthlyLimitSetting: number | null;
  used: number;
  limit: number;
}

export async function getAiStatus(): Promise<AiStatus | null> {
  const ctx = await getAgencyContext();
  if (!ctx) return null;
  const [ext, ai, used] = await Promise.all([getExtensionAccess(), resolveAi(ctx.agency.id), monthlyRequests(ctx.agency.id)]);
  const input = {
    plan: ctx.plan.id, planAllowsAi: ctx.plan.can.ai, suspended: ctx.agency.suspended, extensionOn: ext.on("ai-assistant"),
    keySource: ai.source, usedThisMonth: used, workspaceLimit: ai.settings?.monthly_request_limit ?? null,
  };
  const access = checkAiAccess(input);
  return {
    available: access.ok,
    reason: access.ok ? null : access.message,
    reasonCode: access.ok ? null : access.code,
    planAllows: ctx.plan.can.ai,
    extensionOn: input.extensionOn,
    canManage: canManageAgency(ctx.role),
    source: ai.source,
    provider: ai.conn?.provider ?? null,
    providerLabel: ai.conn ? PROVIDERS[ai.conn.provider].label : null,
    model: ai.conn?.model ?? null,
    keyHint: ai.settings?.api_key_hint ?? null,
    keyBroken: ai.keyBroken,
    platformAvailable: Boolean(platformProvider()),
    ready: ai.ready,
    notReady: ai.notReady ?? null,
    savedProvider: ai.settings?.provider ?? null,
    savedModel: ai.settings?.model ?? null,
    monthlyLimitSetting: ai.settings?.monthly_request_limit ?? null,
    used,
    limit: monthlyLimit(input),
  };
}
