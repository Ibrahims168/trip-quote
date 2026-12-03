import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/http";
import { form, IntegrationError, request } from "../http";

/** The workspace's own Stripe account, via a restricted key. */
const API = "https://api.stripe.com/v1";
const headers = (key: string, idem?: string) => ({
  Authorization: `Bearer ${key}`,
  "Content-Type": "application/x-www-form-urlencoded",
  "Stripe-Version": "2024-06-20",
  ...(idem ? { "Idempotency-Key": idem } : {}),
});

export async function verifyStripe(key: string) {
  const a = await request<{ id: string; settings?: { dashboard?: { display_name?: string } }; business_profile?: { name?: string }; charges_enabled?: boolean }>(`${API}/account`, { service: "Stripe", headers: headers(key), retries: 1 });
  const name = a.settings?.dashboard?.display_name || a.business_profile?.name || a.id;
  return { label: `${name}${key.includes("_test_") ? " (test mode)" : ""}`, chargesEnabled: a.charges_enabled !== false };
}

const ZERO_DECIMAL = new Set(["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
export const toMinorUnits = (amount: number, currency: string) => Math.round(amount * (ZERO_DECIMAL.has(currency.toUpperCase()) ? 1 : 100));

export async function createCheckout(key: string, p: {
  paymentId: string; agencyId: string; amount: number; currency: string; name: string; description?: string;
  customerEmail?: string | null; successUrl: string; cancelUrl: string;
}) {
  const unit = toMinorUnits(p.amount, p.currency);
  if (unit < 50) throw new IntegrationError("Stripe needs a payment of at least 0.50.", "config");
  const res = await request<{ id: string; url: string }>(`${API}/checkout/sessions`, {
    service: "Stripe",
    method: "POST",
    // Same payment + amount → same session on retries; no duplicate links.
    headers: headers(key, `tq-${p.paymentId}-${unit}-${p.currency}`),
    body: form({
      mode: "payment",
      "line_items[0][quantity]": 1,
      "line_items[0][price_data][currency]": p.currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": unit,
      "line_items[0][price_data][product_data][name]": p.name.slice(0, 250),
      "line_items[0][price_data][product_data][description]": p.description?.slice(0, 500) || undefined,
      client_reference_id: p.paymentId,
      "metadata[tq_payment_id]": p.paymentId,
      "metadata[tq_agency_id]": p.agencyId,
      "payment_intent_data[metadata][tq_payment_id]": p.paymentId,
      customer_email: p.customerEmail || undefined,
      success_url: p.successUrl,
      cancel_url: p.cancelUrl,
      expires_at: Math.floor(Date.now() / 1000) + 23 * 3600,
    }),
  });
  return { id: res.id, url: res.url };
}

/**
 * Verifies a Stripe-Signature header (t=…,v1=…) against the raw body,
 * rejecting events older than five minutes to stop replays.
 */
export function verifyStripeSignature(rawBody: string, header: string | null, secret: string, toleranceSec = 300, now = Date.now()) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((kv) => { const i = kv.indexOf("="); return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()]; }).filter(([k]) => k)) as Record<string, string>;
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`, "utf8").digest("hex");
  const sigs = header.split(",").filter((kv) => kv.trim().startsWith("v1=")).map((kv) => kv.trim().slice(3));
  return sigs.some((s) => safeEqual(s, expected));
}
