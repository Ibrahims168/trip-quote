import type { Metadata } from "next";
import { requireAgency, canManageAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getBillingSnapshot } from "@/lib/billing";
import { quoteUsage, subscriptionKind } from "@/lib/billing-rules";
import { isStripeTestMode } from "@/lib/stripe";
import { BillingCenter } from "./billing-client";

export const metadata: Metadata = { title: "Plan & billing" };
export const dynamic = "force-dynamic";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ checkout?: string; upgrade?: string; interval?: string }> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const supabase = await createClient();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const nextMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toISOString();

  const [{ count: quotesMonth }, { count: customers }, { count: members }, { data: notes }, snapshot] = await Promise.all([
    supabase.from("quotes").select("id", { count: "exact", head: true }).gte("created_at", monthStart),
    supabase.from("customers").select("id", { count: "exact", head: true }),
    supabase.from("agency_members").select("user_id", { count: "exact", head: true }).eq("agency_id", ctx.agency.id),
    supabase.from("notifications").select("id, title, body, created_at, read_at, link").eq("kind", "billing").order("created_at", { ascending: false }).limit(8),
    getBillingSnapshot(ctx.agency),
  ]);

  const a = ctx.agency;
  return (
    <BillingCenter
      agency={{ plan: a.plan, interval: a.billing_interval, status: a.subscription_status, periodEnd: a.current_period_end, cancelAtPeriodEnd: a.cancel_at_period_end, hasSubscription: Boolean(a.stripe_subscription_id), hasCustomer: Boolean(a.stripe_customer_id) }}
      kind={subscriptionKind(a)}
      manager={canManageAgency(ctx.role)}
      snapshot={snapshot}
      testMode={snapshot.available && isStripeTestMode()}
      usage={{ quotes: quoteUsage(ctx.plan, quotesMonth ?? 0), resetsOn: nextMonth, customers: customers ?? 0, members: members ?? 1 }}
      notifications={(notes ?? []) as { id: string; title: string; body: string | null; created_at: string; read_at: string | null; link: string | null }[]}
      checkout={sp.checkout ?? null}
      autoPlan={sp.upgrade ?? null}
      autoInterval={sp.interval ?? null}
    />
  );
}
