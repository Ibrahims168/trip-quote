/**
 * Marketing facts derived from the real product configuration, so the public
 * website can never drift from what the application actually enforces.
 * Client-safe: plain data, no server imports.
 */
import { PLANS, type PlanDef, type PlanTier } from "@/lib/plans";
import { FEATURES as AI_FEATURES, PLATFORM_MONTHLY_REQUESTS, WORKSPACE_KEY_DEFAULT_LIMIT } from "@/lib/ai/catalog";
import { EXTENSIONS, type ExtensionDef } from "@/lib/extensions/registry";

export const PLAN_RANK: Record<PlanTier, number> = { free: 0, professional: 1, business: 2 };
export const planIncludes = (plan: PlanTier, required: PlanTier) => PLAN_RANK[plan] >= PLAN_RANK[required];

/** Extensions a workspace on `plan` can turn on today (released only). */
export const extensionsFor = (plan: PlanTier): ExtensionDef[] =>
  EXTENSIONS.filter((e) => e.availability !== "coming_soon" && planIncludes(plan, e.plan));

export const liveExtensions = () => EXTENSIONS.filter((e) => e.availability !== "coming_soon");
export const plannedExtensions = () => EXTENSIONS.filter((e) => e.availability === "coming_soon");

/** AI requests per month included with the platform key (0 = not included). */
export const aiRequestsFor = (plan: PlanTier) => PLATFORM_MONTHLY_REQUESTS[plan] ?? 0;
export const AI_OWN_KEY_CEILING = WORKSPACE_KEY_DEFAULT_LIMIT;
export const AI_FEATURE_LIST = Object.values(AI_FEATURES);

/** The plan that first unlocks AI, derived from the plan flags. */
export const AI_PLAN: PlanDef = Object.values(PLANS).find((p) => p.can.ai) ?? PLANS.business;

/** Plan features sold but not built yet — labelled "Soon" everywhere on the site. Remove when shipped. */
export const SOON_FEATURES = new Set(["Multiple team members", "Custom domain"]);

export interface PlanSummary {
  plan: PlanDef;
  quotations: string;
  aiRequests: number;
  extensions: number;
  team: { label: string; soon: boolean };
}

export function planSummaries(): PlanSummary[] {
  return Object.values(PLANS).map((p) => ({
    plan: p,
    quotations: p.quoteLimit === null ? "Unlimited" : `${p.quoteLimit} / month`,
    aiRequests: aiRequestsFor(p.id),
    extensions: extensionsFor(p.id).length,
    team: p.can.team ? { label: "Multiple", soon: SOON_FEATURES.has("Multiple team members") } : { label: "1 member", soon: false },
  }));
}

/** Public integration status: what a visitor can actually connect today. */
export type HubStatus = "available" | "development" | "planned";
export interface HubNode { id: string; name: string; brand: string; status: HubStatus; tagline: string; category: string }
