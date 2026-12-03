import "server-only";
import Stripe from "stripe";
import type { BillingInterval, PlanTier } from "@/lib/plans";

let _stripe: Stripe | null = null;

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY (see .env.example).");
  if (!_stripe) _stripe = new Stripe(key, { appInfo: { name: "TripQuote" } });
  return _stripe;
}

export const isStripeTestMode = () => (process.env.STRIPE_SECRET_KEY ?? "").startsWith("sk_test_");

const PRICE_ENV: Record<Exclude<PlanTier, "free">, Record<BillingInterval, string>> = {
  professional: { month: "STRIPE_PRICE_PRO_MONTHLY", year: "STRIPE_PRICE_PRO_YEARLY" },
  business: { month: "STRIPE_PRICE_BUSINESS_MONTHLY", year: "STRIPE_PRICE_BUSINESS_YEARLY" },
};

export function priceIdFor(plan: Exclude<PlanTier, "free">, interval: BillingInterval) {
  const id = process.env[PRICE_ENV[plan][interval]];
  if (!id) throw new Error(`Missing ${PRICE_ENV[plan][interval]} — create the price in Stripe and add its ID.`);
  return id;
}

/** Reverse lookup: Stripe price ID → plan + interval */
export function planForPrice(priceId: string | undefined | null): { plan: PlanTier; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const plan of ["professional", "business"] as const) {
    for (const interval of ["month", "year"] as const) {
      if (process.env[PRICE_ENV[plan][interval]] === priceId) return { plan, interval };
    }
  }
  return null;
}

export function configuredPrices() {
  return Object.values(PRICE_ENV)
    .flatMap((m) => Object.values(m))
    .map((name) => ({ name, set: Boolean(process.env[name]) }));
}
