/** Pure billing rules derived from the configured plans (lib/plans.ts). */
import { PLANS, type PlanDef, type PlanTier } from "@/lib/plans";

export const CAPABILITY_LABELS: Record<keyof PlanDef["can"], string> = {
  branding: "Your logo & brand colours",
  pdf: "PDF download for customers",
  customers: "Customer management (CRM)",
  premiumTemplates: "Premium quotation templates",
  tracking: "View & acceptance tracking",
  analytics: "Advanced analytics",
  team: "Multiple team members",
  customDomain: "Custom domain",
  ai: "AI itinerary drafts",
  whiteLabel: "Full white-label",
};
/** Sold but not built yet — shown with a "coming soon" label. */
export const COMING_SOON = new Set<keyof PlanDef["can"]>(["team", "customDomain"]);

export function describeChange(from: PlanTier, to: PlanTier) {
  const a = PLANS[from], b = PLANS[to];
  const keys = Object.keys(CAPABILITY_LABELS) as (keyof PlanDef["can"])[];
  const gained = keys.filter((k) => !a.can[k] && b.can[k]).map((k) => CAPABILITY_LABELS[k]);
  const lost = keys.filter((k) => a.can[k] && !b.can[k]).map((k) => CAPABILITY_LABELS[k]);
  if (a.quoteLimit !== null && b.quoteLimit === null) gained.unshift("Unlimited quotations");
  if (a.quoteLimit === null && b.quoteLimit !== null) lost.unshift(`Quotations limited to ${b.quoteLimit} per month`);
  return { gained, lost, direction: rank(to) > rank(from) ? "upgrade" as const : rank(to) < rank(from) ? "downgrade" as const : "same" as const };
}
export const rank = (p: PlanTier) => ({ free: 0, professional: 1, business: 2 })[p];

export function quoteUsage(plan: PlanDef, used: number) {
  if (plan.quoteLimit === null) return { used, limit: null, remaining: null, near: false, reached: false };
  const remaining = Math.max(0, plan.quoteLimit - used);
  return { used, limit: plan.quoteLimit, remaining, near: remaining <= 1, reached: remaining === 0 };
}

export const annualSavings = (p: PlanDef) => Math.max(0, p.monthly * 12 - p.yearly);

export type SubscriptionKind = "free" | "complimentary" | "trial" | "paid" | "past_due" | "canceling" | "canceled";
/** How the current plan is held — manual/complimentary plans are never shown as paid. */
export function subscriptionKind(a: { plan: PlanTier; subscription_status: string; cancel_at_period_end: boolean; stripe_subscription_id: string | null }): SubscriptionKind {
  if (a.plan === "free") return a.subscription_status === "canceled" ? "canceled" : "free";
  if (a.subscription_status === "manual" || !a.stripe_subscription_id) return "complimentary";
  if (a.subscription_status === "trialing") return "trial";
  if (a.subscription_status === "past_due" || a.subscription_status === "unpaid") return "past_due";
  if (a.cancel_at_period_end) return "canceling";
  return "paid";
}
export const KIND_LABEL: Record<SubscriptionKind, { label: string; tone: string }> = {
  free: { label: "Free plan", tone: "bg-muted text-muted-foreground" },
  complimentary: { label: "Assigned by TripQuote", tone: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  trial: { label: "Free trial", tone: "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
  paid: { label: "Active", tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  past_due: { label: "Payment failed", tone: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300" },
  canceling: { label: "Cancels at period end", tone: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  canceled: { label: "Canceled", tone: "bg-muted text-muted-foreground" },
};
