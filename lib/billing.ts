import "server-only";
import type Stripe from "stripe";
import { integrations } from "@/lib/env";
import { configuredPrices, getStripe } from "@/lib/stripe";
import type { Agency } from "@/lib/types";

/** Payments are offered to customers only when every piece is configured. */
export const billingAvailable = () => integrations.stripe() && integrations.stripeWebhook() && configuredPrices().every((p) => p.set);

export interface BillingSnapshot {
  available: boolean;
  /** Stripe was reachable for this agency (false = show a neutral message, never technical details). */
  reachable: boolean;
  subscription: { start: string | null; amount: number | null; currency: string | null; interval: string | null; trialEnd: string | null; cancelAt: string | null } | null;
  nextInvoice: { amount: number; currency: string; date: string | null } | null;
  paymentMethod: { brand: string; last4: string; expMonth: number; expYear: number; expiringSoon: boolean } | null;
  details: { email: string | null; name: string | null; address: string | null; taxIds: string[] } | null;
}

const iso = (s?: number | null) => (s ? new Date(s * 1000).toISOString() : null);

export async function getBillingSnapshot(a: Agency): Promise<BillingSnapshot> {
  const empty: BillingSnapshot = { available: billingAvailable(), reachable: true, subscription: null, nextInvoice: null, paymentMethod: null, details: null };
  if (!empty.available || !a.stripe_customer_id) return empty;
  try {
    const stripe = getStripe();
    const [customer, sub] = await Promise.all([
      stripe.customers.retrieve(a.stripe_customer_id, { expand: ["invoice_settings.default_payment_method", "tax_ids"] }),
      a.stripe_subscription_id ? stripe.subscriptions.retrieve(a.stripe_subscription_id, { expand: ["default_payment_method"] }).catch(() => null) : Promise.resolve(null),
    ]);
    if ((customer as Stripe.DeletedCustomer).deleted) return empty;
    const c = customer as Stripe.Customer;
    const pm = ((sub?.default_payment_method as Stripe.PaymentMethod | null) ?? (c.invoice_settings?.default_payment_method as Stripe.PaymentMethod | null)) || null;
    const card = pm && typeof pm === "object" ? pm.card : null;
    const now = new Date();
    const price = sub?.items.data[0]?.price;
    let nextInvoice: BillingSnapshot["nextInvoice"] = null;
    if (sub && !sub.cancel_at_period_end && ["active", "trialing", "past_due"].includes(sub.status)) {
      const preview = await stripe.invoices.createPreview({ customer: c.id, subscription: sub.id }).catch(() => null);
      if (preview) nextInvoice = { amount: preview.amount_due / 100, currency: preview.currency.toUpperCase(), date: iso(preview.next_payment_attempt ?? preview.period_end) };
    }
    const addr = c.address;
    return {
      ...empty,
      subscription: sub ? {
        start: iso(sub.start_date),
        amount: price?.unit_amount != null ? price.unit_amount / 100 : null,
        currency: price?.currency?.toUpperCase() ?? null,
        interval: price?.recurring?.interval ?? null,
        trialEnd: iso(sub.trial_end),
        cancelAt: iso(sub.cancel_at),
      } : null,
      nextInvoice,
      paymentMethod: card ? {
        brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year,
        expiringSoon: card.exp_year < now.getFullYear() || (card.exp_year === now.getFullYear() && card.exp_month - (now.getMonth() + 1) <= 1),
      } : null,
      details: {
        email: c.email ?? null,
        name: c.name ?? null,
        address: addr ? [addr.line1, addr.line2, [addr.postal_code, addr.city].filter(Boolean).join(" "), addr.state, addr.country].filter(Boolean).join(", ") || null : null,
        taxIds: (c.tax_ids?.data ?? []).map((t) => `${t.type.toUpperCase().replace(/_/g, " ")}: ${t.value}`),
      },
    };
  } catch (e) {
    console.error("[billing] snapshot failed", (e as Error).message);
    return { ...empty, reachable: false };
  }
}
