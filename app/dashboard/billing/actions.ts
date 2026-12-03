"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgency, canManageAgency } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, priceIdFor } from "@/lib/stripe";
import { billingAvailable } from "@/lib/billing";
import { applySubscription, notify, ownerEmail, recordSubscriptionEvent } from "@/lib/stripe-sync";
import { describeChange } from "@/lib/billing-rules";
import { PLANS, type PlanTier } from "@/lib/plans";
import { emails, sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/utils";
import { rateLimit } from "@/lib/rate-limit";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const UNAVAILABLE = "Online subscription management is temporarily unavailable.";
const target = z.object({ plan: z.enum(["professional", "business"]), interval: z.enum(["month", "year"]) });

async function managerCtx() {
  const ctx = await requireAgency();
  if (!canManageAgency(ctx.role)) return { ctx, error: "Only the agency owner or an admin can manage billing." };
  if (!billingAvailable()) return { ctx, error: UNAVAILABLE };
  return { ctx, error: null as string | null };
}
const hasLiveSubscription = (a: { stripe_subscription_id: string | null; subscription_status: string }) =>
  Boolean(a.stripe_subscription_id) && ["active", "trialing", "past_due"].includes(a.subscription_status);

export interface ChangePreview {
  mode: "checkout" | "update";
  from: { plan: PlanTier; interval: string | null };
  to: { plan: PlanTier; interval: "month" | "year" };
  newPrice: number;
  dueNow: number | null;
  currency: string;
  nextAmount: number | null;
  nextDate: string | null;
  effective: "now";
  gained: string[];
  lost: string[];
}

/** Exact amounts from Stripe's own invoice preview — nothing is estimated. */
export async function previewPlanChange(input: { plan: string; interval: string }): Promise<Result<{ preview: ChangePreview }>> {
  const { ctx, error } = await managerCtx();
  if (error) return { ok: false, error };
  const p = target.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid plan." };
  const { plan, interval } = p.data;
  const a = ctx.agency;
  const def = PLANS[plan];
  const change = describeChange(a.plan, plan);
  const base: ChangePreview = {
    mode: "checkout", from: { plan: a.plan, interval: a.billing_interval }, to: { plan, interval },
    newPrice: interval === "year" ? def.yearly : def.monthly, dueNow: null, currency: "USD", nextAmount: null, nextDate: null, effective: "now",
    gained: change.gained, lost: change.lost,
  };
  if (!hasLiveSubscription(a)) return { ok: true, preview: base };
  if (a.plan === plan && a.billing_interval === interval) return { ok: false, error: "That's your current plan." };
  try {
    const stripe = getStripe();
    const sub = await stripe.subscriptions.retrieve(a.stripe_subscription_id!);
    const item = sub.items.data[0]!;
    const preview = await stripe.invoices.createPreview({
      customer: a.stripe_customer_id!,
      subscription: sub.id,
      subscription_details: { items: [{ id: item.id, price: priceIdFor(plan, interval) }], proration_behavior: "always_invoice" },
    });
    const next = await stripe.prices.retrieve(priceIdFor(plan, interval));
    return {
      ok: true,
      preview: {
        ...base, mode: "update",
        newPrice: (next.unit_amount ?? 0) / 100,
        currency: (next.currency ?? "usd").toUpperCase(),
        dueNow: preview.amount_due / 100,
        nextAmount: (next.unit_amount ?? 0) / 100,
        nextDate: preview.period_end ? new Date(preview.period_end * 1000).toISOString() : null,
      },
    };
  } catch (e) {
    console.error("[billing] preview failed", (e as Error).message);
    return { ok: false, error: "We couldn't calculate this change right now. Please try again." };
  }
}

/** Upgrade/downgrade/switch interval for an existing subscription (prorated immediately). */
export async function changePlan(input: { plan: string; interval: string }): Promise<Result<{ url?: string }>> {
  const { ctx, error } = await managerCtx();
  if (error) return { ok: false, error };
  if (!rateLimit(`plan:${ctx.agency.id}`, 6, 60_000).ok) return { ok: false, error: "Too many changes — please wait a minute." };
  const p = target.safeParse(input);
  if (!p.success) return { ok: false, error: "Invalid plan." };
  const a = ctx.agency;
  if (!hasLiveSubscription(a)) return { ok: false, error: "Start a subscription through checkout first." };
  try {
    const stripe = getStripe();
    const sub = await stripe.subscriptions.retrieve(a.stripe_subscription_id!);
    const updated = await stripe.subscriptions.update(sub.id, {
      items: [{ id: sub.items.data[0]!.id, price: priceIdFor(p.data.plan, p.data.interval) }],
      proration_behavior: "always_invoice",
      cancel_at_period_end: false,
      payment_behavior: "error_if_incomplete",
    });
    const db = createAdminClient();
    const applied = await applySubscription(db, updated, a.id);
    if (applied) {
      await recordSubscriptionEvent(db, { agencyId: a.id, type: "changed", plan: applied.plan, interval: applied.interval });
      await notify(db, a.id, { kind: "billing", title: `Plan changed to ${PLANS[applied.plan].name}`, link: "/dashboard/billing", key: `change:${updated.id}:${updated.items.data[0]?.price.id}:${Date.now()}` });
      const owner = await ownerEmail(db, a.id);
      if (owner) await sendEmail({ to: owner, ...emails.planChanged({ planName: PLANS[applied.plan].name, interval: applied.interval }) });
    }
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (e) {
    const msg = (e as { code?: string; message?: string });
    console.error("[billing] change failed", msg.message);
    if (msg.code === "card_declined" || /payment/i.test(msg.message ?? "")) return { ok: false, error: "The payment for this change didn't go through. Update your payment method and try again." };
    return { ok: false, error: "We couldn't change your plan right now. No charge was made." };
  }
}

export async function setCancelAtPeriodEnd(cancel: boolean): Promise<Result> {
  const { ctx, error } = await managerCtx();
  if (error) return { ok: false, error };
  const a = ctx.agency;
  if (!a.stripe_subscription_id) return { ok: false, error: "There is no paid subscription to change." };
  try {
    const updated = await getStripe().subscriptions.update(a.stripe_subscription_id, { cancel_at_period_end: cancel });
    const db = createAdminClient();
    const applied = await applySubscription(db, updated, a.id);
    await recordSubscriptionEvent(db, { agencyId: a.id, type: cancel ? "canceled" : "reactivated", plan: applied?.plan, interval: applied?.interval });
    await notify(db, a.id, { kind: "billing", title: cancel ? "Subscription set to cancel" : "Subscription reactivated", link: "/dashboard/billing", key: `cancel:${updated.id}:${cancel}:${Date.now()}` });
    if (cancel) {
      const owner = await ownerEmail(db, a.id);
      const raw = updated as unknown as { current_period_end?: number };
      const end = raw.current_period_end ?? (updated.items.data[0] as unknown as { current_period_end?: number })?.current_period_end;
      if (owner) await sendEmail({ to: owner, ...emails.cancelScheduled({ endsAt: end ? new Date(end * 1000).toISOString() : null }) });
    }
    revalidatePath("/dashboard", "layout");
    return { ok: true };
  } catch (e) {
    console.error("[billing] cancel toggle failed", (e as Error).message);
    return { ok: false, error: "We couldn't update your subscription right now. Please try again." };
  }
}

/** Stripe-hosted page for card, billing email, address and tax ID (card data never touches TripQuote). */
export async function openPaymentPortal(flow?: "payment_method_update"): Promise<Result<{ url: string }>> {
  const { ctx, error } = await managerCtx();
  if (error) return { ok: false, error };
  if (!ctx.agency.stripe_customer_id) return { ok: false, error: "Choose a plan first — billing details are added at checkout." };
  try {
    const session = await getStripe().billingPortal.sessions.create({
      customer: ctx.agency.stripe_customer_id,
      return_url: appUrl("/dashboard/billing"),
      ...(flow ? { flow_data: { type: flow } } : {}),
    });
    return { ok: true, url: session.url };
  } catch (e) {
    console.error("[billing] portal failed", (e as Error).message);
    return { ok: false, error: "We couldn't open the secure billing page right now." };
  }
}

export interface InvoiceRow { id: string; number: string | null; date: string; description: string; amount: number; currency: string; status: string; pdf: string | null; url: string | null }

export async function listInvoices(input: { startingAfter?: string; status?: "paid" | "open" | "void" | "uncollectible" | "" }): Promise<Result<{ invoices: InvoiceRow[]; hasMore: boolean }>> {
  const ctx = await requireAgency();
  if (!canManageAgency(ctx.role)) return { ok: false, error: "Only the agency owner or an admin can view invoices." };
  if (!billingAvailable()) return { ok: false, error: UNAVAILABLE };
  if (!ctx.agency.stripe_customer_id) return { ok: true, invoices: [], hasMore: false };
  try {
    const res = await getStripe().invoices.list({
      customer: ctx.agency.stripe_customer_id,
      limit: 10,
      ...(input.startingAfter && /^in_[A-Za-z0-9]+$/.test(input.startingAfter) ? { starting_after: input.startingAfter } : {}),
      ...(input.status ? { status: input.status } : {}),
    });
    return {
      ok: true,
      hasMore: res.has_more,
      invoices: res.data.map((i) => ({
        id: i.id!, number: i.number, date: new Date(i.created * 1000).toISOString(),
        description: i.lines?.data?.[0]?.description ?? "Subscription",
        amount: (i.status === "paid" ? i.amount_paid : i.amount_due) / 100, currency: i.currency.toUpperCase(), status: i.status ?? "draft",
        pdf: i.invoice_pdf ?? null, url: i.hosted_invoice_url ?? null,
      })),
    };
  } catch (e) {
    console.error("[billing] invoices failed", (e as Error).message);
    return { ok: false, error: "Invoices are temporarily unavailable." };
  }
}

/** In-app notifications (billing, support…) for the bell. */
export async function listNotifications(): Promise<{ id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }[]> {
  await requireAgency();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data } = await supabase.from("notifications").select("id, kind, title, body, link, read_at, created_at").order("created_at", { ascending: false }).limit(30);
  return data ?? [];
}

export async function markNotificationsRead(): Promise<void> {
  await requireAgency();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
}
