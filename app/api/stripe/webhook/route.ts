import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { emails, sendEmail } from "@/lib/email";
import { PLANS } from "@/lib/plans";
import { agencyByCustomer, applySubscription, notify, ownerEmail, recordSubscriptionEvent } from "@/lib/stripe-sync";
import { formatMoney } from "@/lib/currency";

export const runtime = "nodejs";

/**
 * Stripe webhook — the single source of truth for subscription state.
 * Events to enable in Stripe → Developers → Webhooks:
 *   checkout.session.completed, customer.subscription.created, customer.subscription.updated,
 *   customer.subscription.deleted, customer.subscription.trial_will_end, invoice.paid,
 *   invoice.payment_failed, invoice.upcoming, customer.source.expiring
 * Every notification and history row is keyed by the Stripe event id, so retries never duplicate them.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) return NextResponse.json({ error: "Not configured" }, { status: 503 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: 400 });

  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), signature, secret);
  } catch (err) {
    console.warn("[stripe] bad signature", (err as Error).message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const db = createAdminClient();

  // Idempotency: Stripe may deliver the same event more than once.
  const { error: dupErr } = await db.from("stripe_events").insert({ id: event.id, type: event.type });
  if (dupErr) {
    if (dupErr.code === "23505") return NextResponse.json({ received: true, duplicate: true });
    console.error("[stripe] could not record event", dupErr);
    return NextResponse.json({ error: "db" }, { status: 500 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.mode !== "subscription" || !s.subscription) break;
        const sub = await stripe.subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id);
        const applied = await applySubscription(db, sub, (s.client_reference_id || s.metadata?.agency_id) ?? undefined);
        if (applied) {
          await recordSubscriptionEvent(db, { agencyId: applied.agencyId, type: applied.status === "trialing" ? "trial_started" : "started", plan: applied.plan, interval: applied.interval, stripeEventId: event.id });
          await notify(db, applied.agencyId, { kind: "billing", title: `${PLANS[applied.plan].name} plan activated`, body: "Thank you for subscribing — all plan features are unlocked.", link: "/dashboard/billing", key: event.id });
          const owner = await ownerEmail(db, applied.agencyId);
          if (owner) await sendEmail({ to: owner, ...emails.subscriptionActivated({ planName: PLANS[applied.plan].name, interval: applied.interval }) });
        }
        break;
      }
      case "customer.subscription.created":
        await applySubscription(db, event.data.object as Stripe.Subscription);
        break;
      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const prev = (event.data.previous_attributes ?? {}) as Partial<Stripe.Subscription>;
        const before = await agencyByCustomer(db, sub.customer);
        const applied = await applySubscription(db, sub);
        if (!applied) break;
        if (before && (before.plan !== applied.plan || before.billing_interval !== applied.interval) && prev.items) {
          await recordSubscriptionEvent(db, { agencyId: applied.agencyId, type: "changed", plan: applied.plan, interval: applied.interval, stripeEventId: event.id });
          await notify(db, applied.agencyId, { kind: "billing", title: `Plan changed to ${PLANS[applied.plan].name}`, body: applied.interval === "year" ? "Annual billing" : "Monthly billing", link: "/dashboard/billing", key: event.id });
        } else if (prev.cancel_at_period_end !== undefined && prev.cancel_at_period_end !== sub.cancel_at_period_end) {
          await recordSubscriptionEvent(db, { agencyId: applied.agencyId, type: sub.cancel_at_period_end ? "canceled" : "reactivated", plan: applied.plan, interval: applied.interval, stripeEventId: event.id });
          await notify(db, applied.agencyId, { kind: "billing", title: sub.cancel_at_period_end ? "Subscription set to cancel" : "Subscription reactivated", link: "/dashboard/billing", key: event.id });
        }
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        const { data: agency } = await db
          .from("agencies")
          .update({ plan: "free", subscription_status: "canceled", stripe_subscription_id: null, billing_interval: null, current_period_end: null, cancel_at_period_end: false })
          .eq("stripe_customer_id", customerId)
          .select("id")
          .maybeSingle();
        if (agency) {
          await recordSubscriptionEvent(db, { agencyId: agency.id, type: "canceled", plan: "free", stripeEventId: event.id });
          await notify(db, agency.id, { kind: "billing", title: "Subscription ended", body: "Your agency is now on the Free plan. All data is kept.", link: "/dashboard/billing", key: event.id });
          const owner = await ownerEmail(db, agency.id);
          if (owner) await sendEmail({ to: owner, ...emails.subscriptionCanceled() });
        }
        break;
      }
      case "customer.subscription.trial_will_end": {
        const sub = event.data.object as Stripe.Subscription;
        const agency = await agencyByCustomer(db, sub.customer);
        if (!agency || !sub.trial_end) break;
        const endsAt = new Date(sub.trial_end * 1000).toISOString();
        await notify(db, agency.id, { kind: "billing", title: "Your trial ends soon", body: `Trial ends ${endsAt.slice(0, 10)}.`, link: "/dashboard/billing", key: event.id });
        const owner = await ownerEmail(db, agency.id);
        if (owner) await sendEmail({ to: owner, ...emails.trialEnding({ endsAt }) });
        break;
      }
      case "invoice.paid": {
        const inv = event.data.object as Stripe.Invoice;
        const agency = await agencyByCustomer(db, inv.customer);
        if (!agency) break;
        await recordSubscriptionEvent(db, { agencyId: agency.id, type: "payment_succeeded", amount: inv.amount_paid / 100, currency: inv.currency, plan: agency.plan, interval: agency.billing_interval, stripeEventId: event.id });
        await notify(db, agency.id, { kind: "billing", title: "Payment received", body: `${formatMoney(inv.amount_paid / 100, inv.currency.toUpperCase())} — thank you.`, link: "/dashboard/billing#invoices", key: event.id });
        // Renewal confirmations only — the first invoice is covered by the activation email.
        if (inv.billing_reason !== "subscription_cycle") break;
        const owner = await ownerEmail(db, agency.id);
        if (owner) {
          const periodEnd = inv.lines?.data?.[0]?.period?.end;
          await sendEmail({ to: owner, ...emails.paymentSucceeded({ amount: inv.amount_paid / 100, currency: inv.currency, periodEnd: periodEnd ? new Date(periodEnd * 1000).toISOString() : null, invoiceUrl: inv.hosted_invoice_url }) });
        }
        break;
      }
      case "invoice.payment_failed": {
        const inv = event.data.object as Stripe.Invoice;
        const agency = await agencyByCustomer(db, inv.customer);
        if (!agency) break;
        await db.from("agencies").update({ subscription_status: "past_due" }).eq("id", agency.id);
        await recordSubscriptionEvent(db, { agencyId: agency.id, type: "payment_failed", amount: inv.amount_due / 100, currency: inv.currency, stripeEventId: event.id });
        await notify(db, agency.id, { kind: "billing", title: "Payment failed", body: "Update your payment method to keep your plan.", link: "/dashboard/billing#payment", key: event.id });
        const owner = await ownerEmail(db, agency.id);
        if (owner) await sendEmail({ to: owner, ...emails.paymentFailed({ amount: inv.amount_due / 100, currency: inv.currency }) });
        break;
      }
      case "invoice.upcoming": {
        const inv = event.data.object as Stripe.Invoice;
        const agency = await agencyByCustomer(db, inv.customer);
        if (!agency) break;
        const date = inv.next_payment_attempt ? new Date(inv.next_payment_attempt * 1000).toISOString() : null;
        // One reminder per billing period
        const key = `upcoming:${inv.customer}:${inv.period_end ?? date ?? event.id}`;
        await notify(db, agency.id, { kind: "billing", title: "Upcoming renewal", body: `${formatMoney(inv.amount_due / 100, inv.currency.toUpperCase())}${date ? ` on ${date.slice(0, 10)}` : ""}`, link: "/dashboard/billing", key });
        const owner = await ownerEmail(db, agency.id);
        if (owner) await sendEmail({ to: owner, ...emails.renewalUpcoming({ amount: inv.amount_due / 100, currency: inv.currency, date }) });
        break;
      }
      case "customer.source.expiring": {
        const card = event.data.object as unknown as { customer: string; brand?: string; last4?: string; exp_month?: number; exp_year?: number };
        const agency = await agencyByCustomer(db, card.customer);
        if (!agency) break;
        const exp = `${String(card.exp_month ?? "").padStart(2, "0")}/${card.exp_year ?? ""}`;
        await notify(db, agency.id, { kind: "billing", title: "Card expiring soon", body: `${card.brand ?? "Card"} ending ${card.last4 ?? ""} expires ${exp}.`, link: "/dashboard/billing#payment", key: `expiring:${card.last4}:${exp}` });
        const owner = await ownerEmail(db, agency.id);
        if (owner) await sendEmail({ to: owner, ...emails.cardExpiring({ brand: card.brand ?? "Card", last4: card.last4 ?? "", exp }) });
        break;
      }
    }
  } catch (err) {
    console.error(`[stripe] handler failed for ${event.type}`, err);
    // Allow Stripe to retry this event.
    await db.from("stripe_events").delete().eq("id", event.id);
    return NextResponse.json({ error: "handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
