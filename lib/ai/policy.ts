import { PLATFORM_MONTHLY_REQUESTS, WORKSPACE_KEY_DEFAULT_LIMIT } from "./catalog";

/**
 * Who may use TripQuote AI, and how much. Pure so it's unit-tested.
 * Order matters: the first failing rule decides the message the agent sees.
 */
export interface AccessInput {
  plan: string;
  planAllowsAi: boolean;
  suspended: boolean;
  extensionOn: boolean;
  /** Name of the extension that's off, for the message. */
  extensionName?: string;
  /** null = no provider key is available (neither the workspace's nor the platform's). */
  keySource: "workspace" | "platform" | null;
  usedThisMonth: number;
  /** Optional limit set by the workspace owner. */
  workspaceLimit: number | null;
}

export type AccessResult =
  | { ok: true; limit: number; remaining: number }
  | { ok: false; code: "forbidden" | "not_configured" | "quota"; status: number; message: string };

export function monthlyLimit(i: Pick<AccessInput, "plan" | "keySource" | "workspaceLimit">): number {
  const base = i.keySource === "workspace" ? WORKSPACE_KEY_DEFAULT_LIMIT : (PLATFORM_MONTHLY_REQUESTS[i.plan] ?? 0);
  return i.workspaceLimit ? Math.min(base, i.workspaceLimit) : base;
}

export function checkAiAccess(i: AccessInput): AccessResult {
  if (i.suspended) return { ok: false, code: "forbidden", status: 403, message: "This agency account is suspended." };
  if (!i.planAllowsAi) return { ok: false, code: "forbidden", status: 403, message: "TripQuote AI is included in the Business plan." };
  if (!i.extensionOn) return { ok: false, code: "forbidden", status: 403, message: `This feature is turned off for this workspace. An owner or admin can turn on “${i.extensionName ?? "AI Travel Assistant"}” in Extensions.` };
  if (!i.keySource) return { ok: false, code: "not_configured", status: 503, message: "TripQuote AI isn't connected yet. An owner or admin can add a provider key in Intelligence → AI settings." };
  const limit = monthlyLimit(i);
  if (i.usedThisMonth >= limit) return { ok: false, code: "quota", status: 429, message: `This workspace has used its ${limit.toLocaleString("en")} AI requests for this month. The allowance resets on the 1st${i.keySource === "workspace" ? ", or an owner can raise the limit in AI settings" : ""}.` };
  return { ok: true, limit, remaining: limit - i.usedThisMonth };
}

export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
