import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDashed, CreditCard, Gift, TrendingDown, TrendingUp, Wallet, XCircle } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, StatCard } from "@/components/app/bits";
import { Card } from "@/components/ui/card";
import { integrations } from "@/lib/env";
import { configuredPrices, isStripeTestMode } from "@/lib/stripe";
import { mrrFor, PLANS, type PlanTier } from "@/lib/plans";
import { KIND_LABEL, subscriptionKind, type SubscriptionKind } from "@/lib/billing-rules";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn, timeAgo } from "@/lib/utils";
import { CompControl } from "./controls";

export const dynamic = "force-dynamic";

const FILTERS: { key: "all" | SubscriptionKind; label: string }[] = [
  { key: "all", label: "All" }, { key: "paid", label: "Active" }, { key: "trial", label: "Trialing" }, { key: "complimentary", label: "Complimentary" },
  { key: "past_due", label: "Payment failed" }, { key: "canceling", label: "Canceling" }, { key: "canceled", label: "Canceled" }, { key: "free", label: "Free" },
];
const DAY = 86_400_000;

export default async function AdminBilling({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const db = createAdminClient();
  const since = new Date(Date.now() - 90 * DAY).toISOString();
  const [{ data: agencies }, eventsRes, { data: lastWebhook }] = await Promise.all([
    db.from("agencies").select("id, name, plan, billing_interval, subscription_status, stripe_customer_id, stripe_subscription_id, current_period_end, cancel_at_period_end, created_at").order("created_at", { ascending: false }).limit(5000),
    db.from("subscription_events").select("id, agency_id, type, plan, interval, amount, currency, source, occurred_at").gte("occurred_at", since).order("occurred_at", { ascending: false }).limit(2000),
    db.from("stripe_events").select("type, received_at").order("received_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const eventsMissing = Boolean(eventsRes.error);
  const events = eventsRes.data ?? [];
  const { count: olderEvents } = eventsMissing ? { count: 0 } : await db.from("subscription_events").select("id", { count: "exact", head: true }).lt("occurred_at", new Date(Date.now() - 30 * DAY).toISOString());

  const rows = (agencies ?? []).map((a) => ({ ...a, kind: subscriptionKind({ ...a, plan: a.plan as PlanTier }) }));
  const count = (k: SubscriptionKind) => rows.filter((r) => r.kind === k).length;
  const revenue = rows.filter((r) => ["paid", "canceling", "past_due"].includes(r.kind));
  const mrr = revenue.reduce((s, r) => s + mrrFor(r.plan as PlanTier, r.billing_interval), 0);

  // Growth & churn only from recorded subscription events — never estimated
  const t30 = Date.now() - 30 * DAY;
  const t60 = Date.now() - 60 * DAY;
  const inRange = (e: { occurred_at: string }, from: number, to: number) => { const t = new Date(e.occurred_at).getTime(); return t >= from && t < to; };
  const started30 = events.filter((e) => e.type === "started" && e.source === "stripe" && inRange(e, t30, Infinity)).length;
  const startedPrev = events.filter((e) => e.type === "started" && e.source === "stripe" && inRange(e, t60, t30)).length;
  const canceled30 = events.filter((e) => e.type === "canceled" && e.source === "stripe" && inRange(e, t30, Infinity)).length;
  const enoughHistory = (olderEvents ?? 0) > 0;
  const base = revenue.length + canceled30 - started30;
  const churn = enoughHistory && base > 0 ? (canceled30 / base) * 100 : null;
  const failed30 = events.filter((e) => e.type === "payment_failed" && inRange(e, t30, Infinity));

  const filter = (FILTERS.find((f) => f.key === sp.kind)?.key ?? "all") as "all" | SubscriptionKind;
  const q = (sp.q ?? "").trim().toLowerCase();
  const list = rows.filter((r) => (filter === "all" || r.kind === filter) && (!q || r.name.toLowerCase().includes(q) || (r.stripe_customer_id ?? "").toLowerCase().includes(q)));
  const names = new Map(rows.map((r) => [r.id, r.name]));

  const prices = configuredPrices();
  const checks = [
    { label: "Stripe secret key", ok: integrations.stripe(), detail: integrations.stripe() ? (isStripeTestMode() ? "Test mode" : "Live mode") : "Not set — STRIPE_SECRET_KEY" },
    { label: "Webhook signing secret", ok: integrations.stripeWebhook(), detail: integrations.stripeWebhook() ? "Set" : "Not set — STRIPE_WEBHOOK_SECRET" },
    { label: "Price IDs", ok: prices.every((p) => p.set), detail: prices.every((p) => p.set) ? `${prices.length} of ${prices.length} set` : `Missing: ${prices.filter((p) => !p.set).map((p) => p.name).join(", ")}` },
    { label: "Last webhook received", ok: Boolean(lastWebhook), detail: lastWebhook ? `${lastWebhook.type} · ${timeAgo(lastWebhook.received_at)}` : "None recorded yet" },
    { label: "Billing emails (Resend)", ok: integrations.resend(), detail: integrations.resend() ? "Set" : "Not set — RESEND_API_KEY (emails are logged only)" },
  ];
  const href = (k: string) => `/admin/billing?${new URLSearchParams({ ...(k !== "all" ? { kind: k } : {}), ...(q ? { q } : {}) })}`;

  return (
    <>
      <PageHeader title="Billing" description="Subscriptions, revenue and payment configuration. Figures come only from agency records and recorded Stripe events."
        actions={<><Link href="/admin/coupons" className="rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted">Plans & coupons</Link>{integrations.stripe() && <a href="https://dashboard.stripe.com/subscriptions" target="_blank" rel="noreferrer" className="rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted">Open Stripe ↗</a>}</>} />

      {eventsMissing && <p className="mb-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Growth and churn need the latest database update (migration 20261205).</p>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="MRR" value={formatMoney(mrr, "USD")} hint={`ARR ${formatMoney(mrr * 12, "USD")} · from ${revenue.length} paid plan${revenue.length === 1 ? "" : "s"} at list price`} icon={Wallet} />
        <StatCard label="New paid (30 days)" value={enoughHistory || started30 ? String(started30) : "—"} hint={enoughHistory ? `${startedPrev} in the previous 30 days` : "Insufficient history to compare"} icon={TrendingUp} />
        <StatCard label="Churn (30 days)" value={churn == null ? "—" : `${churn.toFixed(1)}%`} hint={churn == null ? "Insufficient history" : `${canceled30} cancellation${canceled30 === 1 ? "" : "s"}`} icon={TrendingDown} />
        <StatCard label="Payment failed" value={String(count("past_due"))} hint={`${failed30.length} failed payment event${failed30.length === 1 ? "" : "s"} in 30 days`} icon={AlertTriangle} tone={count("past_due") ? "bg-rose-50 text-rose-600 dark:bg-rose-950" : undefined} />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Trialing" value={String(count("trial"))} icon={CircleDashed} />
        <StatCard label="Complimentary" value={String(count("complimentary"))} hint="Assigned by admins — not revenue" icon={Gift} />
        <StatCard label="Canceling at period end" value={String(count("canceling"))} icon={XCircle} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
            <nav className="scroll-thin flex gap-1 overflow-x-auto text-[13px]" aria-label="Filter subscriptions">
              {FILTERS.map((f) => {
                const n = f.key === "all" ? rows.length : count(f.key);
                return <Link key={f.key} href={href(f.key)} className={cn("whitespace-nowrap rounded-md px-2.5 py-1", filter === f.key ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>{f.label} <span className="opacity-60">{n}</span></Link>;
              })}
            </nav>
            <form className="flex gap-2"><input type="hidden" name="kind" value={filter === "all" ? "" : filter} /><input name="q" defaultValue={sp.q} placeholder="Agency or customer ID…" className="h-8 w-52 rounded-md border bg-background px-2.5 text-sm" aria-label="Search" /></form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2.5 font-medium">Agency</th><th className="px-3 py-2.5 font-medium">Plan</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-3 py-2.5 font-medium">MRR</th><th className="px-3 py-2.5 font-medium">Renews / ends</th><th className="px-4 py-2.5 text-right font-medium">Assign plan</th></tr></thead>
              <tbody className="divide-y">
                {list.slice(0, 200).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5"><span className="font-medium">{r.name}</span>{r.stripe_customer_id && integrations.stripe() && <a href={`https://dashboard.stripe.com/${isStripeTestMode() ? "test/" : ""}customers/${r.stripe_customer_id}`} target="_blank" rel="noreferrer" className="block font-mono text-[11px] text-muted-foreground hover:underline">{r.stripe_customer_id}</a>}</td>
                    <td className="px-3 py-2.5">{PLANS[r.plan as PlanTier]?.name ?? r.plan}{r.billing_interval && <span className="text-xs text-muted-foreground"> · {r.billing_interval === "year" ? "annual" : "monthly"}</span>}</td>
                    <td className="px-3 py-2.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", KIND_LABEL[r.kind].tone)}>{r.kind === "complimentary" ? "Complimentary" : KIND_LABEL[r.kind].label}</span></td>
                    <td className="px-3 py-2.5 tabular-nums">{["paid", "canceling", "past_due"].includes(r.kind) ? formatMoney(mrrFor(r.plan as PlanTier, r.billing_interval), "USD") : "—"}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{r.current_period_end && r.stripe_subscription_id ? formatDate(r.current_period_end, "en", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                    <td className="px-4 py-2.5 text-right"><CompControl id={r.id} plan={r.plan} stripeManaged={Boolean(r.stripe_subscription_id) && ["paid", "trial", "past_due", "canceling"].includes(r.kind)} /></td>
                  </tr>
                ))}
                {!list.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No subscriptions match.</td></tr>}
              </tbody>
            </table>
          </div>
          {list.length > 200 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing 200 of {list.length}. Narrow with search.</p>}
        </Card>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold"><CreditCard className="size-4 text-muted-foreground" /> Payment configuration</h2>
            <ul className="space-y-2.5 text-sm">
              {checks.map((c) => (
                <li key={c.label} className="flex gap-2.5">
                  {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />}
                  <span className="min-w-0"><span className="block">{c.label}</span><span className="block break-words text-xs text-muted-foreground">{c.detail}</span></span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t pt-3 text-[11px] text-muted-foreground">Visible to platform admins only. Customers see a neutral &ldquo;temporarily unavailable&rdquo; message while anything here is missing.</p>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Recent subscription activity</h2>
            {events.length === 0 ? <p className="text-sm text-muted-foreground">No events recorded yet. They appear here as Stripe webhooks arrive or admins assign plans.</p> : (
              <ul className="space-y-2 text-sm">
                {events.slice(0, 12).map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0"><span className={cn("font-medium", e.type === "payment_failed" && "text-danger")}>{e.type.replace(/_/g, " ")}</span><span className="block truncate text-xs text-muted-foreground">{(e.agency_id && names.get(e.agency_id)) ?? "Unknown agency"}{e.plan ? ` · ${e.plan}` : ""}{e.amount != null ? ` · ${formatMoney(Number(e.amount), (e.currency ?? "usd").toUpperCase())}` : ""}{e.source === "admin" ? " · admin" : ""}</span></span>
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(e.occurred_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
