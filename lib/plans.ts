export type PlanTier = "free" | "professional" | "business";
export type BillingInterval = "month" | "year";

export interface PlanDef {
  id: PlanTier;
  name: string;
  tagline: string;
  monthly: number;
  yearly: number; // per year (2 months free)
  quoteLimit: number | null; // per calendar month
  features: string[];
  can: {
    branding: boolean;
    pdf: boolean;
    customers: boolean;
    premiumTemplates: boolean;
    tracking: boolean;
    analytics: boolean;
    team: boolean;
    customDomain: boolean;
    ai: boolean;
    whiteLabel: boolean;
  };
}

export const PLANS: Record<PlanTier, PlanDef> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Try TripQuote with real clients.",
    monthly: 0,
    yearly: 0,
    quoteLimit: 3,
    features: ["3 quotations per month", "Basic template", "Shareable quotation links", "TripQuote branding"],
    can: { branding: false, pdf: false, customers: false, premiumTemplates: false, tracking: false, analytics: false, team: false, customDomain: false, ai: false, whiteLabel: false },
  },
  professional: {
    id: "professional",
    name: "Professional",
    tagline: "For independent agents who sell every week.",
    monthly: 19,
    yearly: 190,
    quoteLimit: null,
    features: ["Unlimited quotations", "Your own logo & brand colors", "PDF downloads", "Customer management", "Premium templates", "View & acceptance tracking"],
    can: { branding: true, pdf: true, customers: true, premiumTemplates: true, tracking: true, analytics: false, team: false, customDomain: false, ai: false, whiteLabel: false },
  },
  business: {
    id: "business",
    name: "Business",
    tagline: "For agencies with a team and a brand to grow.",
    monthly: 49,
    yearly: 490,
    quoteLimit: null,
    features: ["Everything in Professional", "Multiple team members", "Custom domain", "Advanced analytics", "AI itinerary generation", "Full white-label (no TripQuote mention)"],
    can: { branding: true, pdf: true, customers: true, premiumTemplates: true, tracking: true, analytics: true, team: true, customDomain: true, ai: true, whiteLabel: true },
  },
};

export const planOf = (p: string | null | undefined): PlanDef => PLANS[(p ?? "free") as PlanTier] ?? PLANS.free;

/** Monthly recurring revenue contribution of one subscription. */
export function mrrFor(plan: PlanTier, interval: BillingInterval | null | string) {
  const def = PLANS[plan];
  if (!def || plan === "free") return 0;
  return interval === "year" ? def.yearly / 12 : def.monthly;
}
