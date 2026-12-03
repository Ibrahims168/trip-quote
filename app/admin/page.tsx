import { Building2, CreditCard, FileText, LifeBuoy, TrendingUp, Wallet } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, StatCard } from "@/components/app/bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { mrrFor, PLANS, type PlanTier } from "@/lib/plans";
import { formatMoney } from "@/lib/currency";

export default async function AdminOverview() {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

  const [{ data: agencies }, { count: quotesMonth }, { count: quotesAll }, { count: openTickets }] = await Promise.all([
    db.from("agencies").select("id, plan, billing_interval, subscription_status, created_at, suspended").limit(10000),
    db.from("quotes").select("id", { count: "exact", head: true }).gte("created_at", monthStart),
    db.from("quotes").select("id", { count: "exact", head: true }),
    db.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "awaiting_reply", "in_progress"]),
  ]);

  const list = agencies ?? [];
  const paying = list.filter((a) => a.plan !== "free" && ["active", "trialing", "past_due"].includes(a.subscription_status));
  const mrr = paying.reduce((s, a) => s + mrrFor(a.plan as PlanTier, a.billing_interval), 0);
  const byPlan = (["free", "professional", "business"] as PlanTier[]).map((p) => ({ plan: p, count: list.filter((a) => a.plan === p).length }));

  // Growth: new agencies per month, last 6 months (single series)
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return { label: d.toLocaleString("en", { month: "short" }), value: list.filter((a) => new Date(a.created_at) >= d && new Date(a.created_at) < next).length };
  });
  const max = Math.max(1, ...months.map((m) => m.value));

  return (
    <>
      <PageHeader title="Platform overview" description="Health of the TripQuote business at a glance." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Monthly recurring revenue" value={formatMoney(mrr, "USD")} hint={`ARR ${formatMoney(mrr * 12, "USD")}`} icon={Wallet} />
        <StatCard label="Active subscriptions" value={String(paying.length)} hint={`${list.length ? ((paying.length / list.length) * 100).toFixed(0) : 0}% of agencies pay`} icon={CreditCard} />
        <StatCard label="Registered agencies" value={String(list.length)} hint={`${list.filter((a) => a.suspended).length} suspended`} icon={Building2} />
        <StatCard label="Quotations this month" value={String(quotesMonth ?? 0)} hint={`${quotesAll ?? 0} all-time`} icon={FileText} />
        <StatCard label="New agencies this month" value={String(months.at(-1)?.value ?? 0)} icon={TrendingUp} />
        <StatCard label="Open support requests" value={String(openTickets ?? 0)} icon={LifeBuoy} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader><CardTitle>Customer growth</CardTitle><CardDescription>New agencies per month</CardDescription></CardHeader>
          <CardContent>
            <div className="flex h-44 items-end gap-3 border-b" role="img" aria-label="New agencies per month">
              {months.map((m) => (
                <div key={m.label} className="group relative flex h-full flex-1 flex-col justify-end">
                  <span className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded border bg-card px-1.5 py-0.5 text-xs opacity-0 shadow group-hover:opacity-100">{m.value}</span>
                  <div className="mx-auto w-full max-w-10 rounded-t-[4px] bg-primary/85 group-hover:bg-primary" style={{ height: `${Math.max(m.value ? 3 : 0, (m.value / max) * 100)}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">{months.map((m) => <span key={m.label} className="flex-1 text-center">{m.label}</span>)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Plan distribution</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {byPlan.map((p) => (
              <div key={p.plan} className="grid grid-cols-[100px_1fr_40px] items-center gap-3 text-sm">
                <span>{PLANS[p.plan].name}</span>
                <div className="h-6 rounded-[4px] bg-muted"><div className="h-full rounded-[4px] bg-primary/85" style={{ width: `${list.length ? Math.max(2, (p.count / list.length) * 100) : 0}%` }} /></div>
                <span className="text-right tabular-nums">{p.count}</span>
              </div>
            ))}
            <p className="pt-2 text-xs text-muted-foreground">MRR counts active, trialing and past-due subscriptions; annual plans are divided by 12.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
