/**
 * Subscription policy for integrations and automations.
 *
 * Defaults live here; platform administrators override them from
 * /admin/integrations (stored in platform_settings.integration_policy).
 * Pure and client-safe.
 */
import type { PlanTier } from "@/lib/plans";
import { INTEGRATIONS, type IntegrationDef, type IntegrationId } from "./catalog";

export interface PlanLimits {
  /** Max automations (enabled or not). null = unlimited. */
  maxAutomations: number | null;
  /** Automation runs per calendar month (UTC). null = unlimited. */
  monthlyRuns: number | null;
  /** Developer API keys allowed. */
  developerApi: boolean;
}

export interface IntegrationOverride {
  /** false = hidden from every workspace's marketplace (and actions stop). */
  enabled?: boolean;
  /** Minimum plan, replacing the catalog default. */
  plan?: PlanTier;
}

export interface IntegrationPolicy {
  plans: Record<PlanTier, PlanLimits>;
  integrations: Partial<Record<IntegrationId, IntegrationOverride>>;
}

export const DEFAULT_POLICY: IntegrationPolicy = {
  plans: {
    free: { maxAutomations: 2, monthlyRuns: 100, developerApi: false },
    professional: { maxAutomations: 15, monthlyRuns: 2000, developerApi: true },
    business: { maxAutomations: null, monthlyRuns: 20000, developerApi: true },
  },
  integrations: {},
};

const TIERS: PlanTier[] = ["free", "professional", "business"];
const RANK: Record<PlanTier, number> = { free: 0, professional: 1, business: 2 };
export const tierAllows = (plan: PlanTier, required: PlanTier) => RANK[plan] >= RANK[required];

const cleanLimit = (v: unknown, fallback: number | null, max: number): number | null => {
  if (v === null) return null;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n))) : fallback;
};

/** Merges a stored (untrusted) policy value onto the defaults, dropping anything unknown. */
export function parsePolicy(raw: unknown): IntegrationPolicy {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const plansSrc = (src.plans && typeof src.plans === "object" ? src.plans : {}) as Record<string, Record<string, unknown> | undefined>;
  const intSrc = (src.integrations && typeof src.integrations === "object" ? src.integrations : {}) as Record<string, Record<string, unknown> | undefined>;

  const plans = {} as Record<PlanTier, PlanLimits>;
  for (const t of TIERS) {
    const d = DEFAULT_POLICY.plans[t];
    const p = plansSrc[t] ?? {};
    plans[t] = {
      maxAutomations: "maxAutomations" in p ? cleanLimit(p.maxAutomations, d.maxAutomations, 1000) : d.maxAutomations,
      monthlyRuns: "monthlyRuns" in p ? cleanLimit(p.monthlyRuns, d.monthlyRuns, 10_000_000) : d.monthlyRuns,
      developerApi: typeof p.developerApi === "boolean" ? p.developerApi : d.developerApi,
    };
  }

  const integrations: IntegrationPolicy["integrations"] = {};
  for (const def of INTEGRATIONS) {
    const o = intSrc[def.id];
    if (!o) continue;
    const out: IntegrationOverride = {};
    if (typeof o.enabled === "boolean") out.enabled = o.enabled;
    if (typeof o.plan === "string" && TIERS.includes(o.plan as PlanTier)) out.plan = o.plan as PlanTier;
    if (Object.keys(out).length) integrations[def.id] = out;
  }
  return { plans, integrations };
}

export type IntegrationAccess =
  | "available"     // can connect
  | "locked"        // plan too low
  | "disabled"      // turned off by the platform administrator
  | "coming_soon";

export function requiredPlan(def: IntegrationDef, policy: IntegrationPolicy): PlanTier {
  return policy.integrations[def.id]?.plan ?? def.plan;
}

export function integrationAccess(def: IntegrationDef, plan: PlanTier, policy: IntegrationPolicy): IntegrationAccess {
  if (def.availability === "coming_soon") return "coming_soon";
  if (policy.integrations[def.id]?.enabled === false) return "disabled";
  return tierAllows(plan, requiredPlan(def, policy)) ? "available" : "locked";
}

/** Whether another automation may be created. */
export function canCreateAutomation(limits: PlanLimits, existing: number) {
  return limits.maxAutomations === null || existing < limits.maxAutomations;
}

/** Whether another run fits this month's allowance. */
export function runsRemaining(limits: PlanLimits, used: number): number | null {
  return limits.monthlyRuns === null ? null : Math.max(0, limits.monthlyRuns - used);
}

/** First instant of the current UTC month, used for monthly run counting. */
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
