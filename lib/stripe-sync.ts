import "server-only";
import type Stripe from "stripe";
import { planForPrice } from "@/lib/stripe";
import type { createAdminClient } from "@/lib/supabase/admin";

type Db = ReturnType<typeof createAdminClient>;

/** Writes a Stripe subscription onto the agency. Used by the webhook and by in-app plan changes. */
export async function applySubscription(db: Db, sub: Stripe.Subscription, agencyIdHint?: string) {
  const item = sub.items.data[0];
  const mapped = planForPrice(item?.price.id);
  if (!mapped) {
    console.warn("[stripe] unknown price", item?.price.id);
    return null;
  }
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const agencyId = agencyIdHint || sub.metadata?.agency_id;
  // Newer API versions moved current_period_end onto the subscription item.
  const raw = sub as unknown as { current_period_end?: number };
  const periodEnd = raw.current_period_end ?? (item as unknown as { current_period_end?: number })?.current_period_end;
  const active = ["active", "trialing", "past_due"].includes(sub.status);

  const patch = {
    plan: active ? mapped.plan : "free",
    billing_interval: mapped.interval,
    subscription_status: sub.status,
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: sub.cancel_at_period_end,
  };
  const q = db.from("agencies").update(patch);
  const { data } = await (agencyId ? q.eq("id", agencyId) : q.eq("stripe_customer_id", customerId)).select("id").maybeSingle();
  return data ? { agencyId: data.id as string, plan: mapped.plan, interval: mapped.interval, status: sub.status } : null;
}

/** In-app notification; the (agency, key) pair is unique so retries never duplicate it. */
export async function notify(db: Db, agencyId: string, n: { kind: "billing" | "support" | "quotation" | "system"; title: string; body?: string; link?: string; key: string }) {
  await db.from("notifications").upsert(
    { agency_id: agencyId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 1000) ?? null, link: n.link ?? null, dedupe_key: n.key.slice(0, 200) },
    { onConflict: "agency_id,dedupe_key", ignoreDuplicates: true },
  );
}

/** Verified subscription history (for churn and growth). One row per Stripe event at most. */
export async function recordSubscriptionEvent(db: Db, e: { agencyId: string | null; type: string; plan?: string | null; interval?: string | null; amount?: number | null; currency?: string | null; source?: "stripe" | "admin"; stripeEventId?: string | null }) {
  const row = { agency_id: e.agencyId, type: e.type, plan: e.plan ?? null, interval: e.interval ?? null, amount: e.amount ?? null, currency: e.currency ?? null, source: e.source ?? "stripe", stripe_event_id: e.stripeEventId ?? null };
  const { error } = e.stripeEventId
    ? await db.from("subscription_events").upsert(row, { onConflict: "stripe_event_id", ignoreDuplicates: true })
    : await db.from("subscription_events").insert(row);
  if (error) console.error("[billing] could not record subscription event", error.message);
}

export async function agencyByCustomer(db: Db, customer: string | Stripe.Customer | Stripe.DeletedCustomer | null) {
  if (!customer) return null;
  const id = typeof customer === "string" ? customer : customer.id;
  const { data } = await db.from("agencies").select("id, plan, billing_interval").eq("stripe_customer_id", id).maybeSingle();
  return data;
}

export async function ownerEmail(db: Db, agencyId: string): Promise<string | null> {
  const { data } = await db.from("agency_members").select("user_id").eq("agency_id", agencyId).eq("role", "owner").limit(1).maybeSingle();
  if (!data) return null;
  const { data: p } = await db.from("profiles").select("email").eq("id", data.user_id).maybeSingle();
  return p?.email ?? null;
}
