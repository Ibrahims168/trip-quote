import type { Metadata } from "next";
import { Eye, Percent, Send, Trophy, Wallet } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { computeStats, monthlySeries, type StatQuote } from "@/lib/stats";
import { PageHeader, StatCard, UpgradeNotice } from "@/components/app/bits";
import { primaryMoney } from "@/components/app/money-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Analytics" };

function BarChart({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <div className="flex h-48 items-end gap-3 border-b border-border/80" role="img" aria-label={`${label} per month`}>
        {data.map((d) => (
          <div key={d.label} className="group relative flex h-full flex-1 flex-col justify-end">
            <div className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border bg-card px-2 py-1 text-xs opacity-0 shadow-md transition group-hover:opacity-100">
              <span className="font-medium tabular-nums">{d.value}</span> <span className="text-muted-foreground">· {d.label}</span>
            </div>
            <div className="mx-auto w-full max-w-10 rounded-t-[4px] bg-primary/85 transition group-hover:bg-primary" style={{ height: `${Math.max(d.value ? 3 : 0, (d.value / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-3 text-[11px] text-muted-foreground">
        {data.map((d) => <span key={d.label} className="flex-1 text-center">{d.label}</span>)}
      </div>
      <details className="mt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer">View as table</summary>
        <table className="mt-2 w-full"><tbody>{data.map((d) => <tr key={d.label} className="border-t"><td className="py-1">{d.label}</td><td className="py-1 text-right tabular-nums">{d.value}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

export default async function AnalyticsPage() {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data } = await supabase.from("quotes").select("status, currency, total, profit, destination, created_at, sent_at, responded_at, valid_until").limit(5000);
  const quotes = (data ?? []) as StatQuote[];
  const s = computeStats(quotes);
  const cur = ctx.agency.default_currency;
  const rev = primaryMoney(s.revenue, cur);
  const profit = primaryMoney(s.profit, cur);
  const sent = s.total - s.counts.draft;
  const viewed = s.counts.viewed + s.counts.accepted + s.counts.rejected;

  const funnel = [
    { label: "Sent", value: sent },
    { label: "Viewed", value: viewed },
    { label: "Accepted", value: s.counts.accepted },
  ];

  return (
    <>
      <PageHeader title="Analytics" description="How your quotations convert into bookings." />
      <div data-tour="an-kpis" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Conversion rate" value={`${s.conversionRate.toFixed(0)}%`} hint="Accepted ÷ sent" icon={Percent} />
        <StatCard label="Win rate" value={`${s.winRate.toFixed(0)}%`} hint="Accepted ÷ (accepted + rejected + expired)" icon={Trophy} />
        <StatCard label="View rate" value={ctx.plan.can.tracking ? `${s.viewRate.toFixed(0)}%` : "—"} hint={ctx.plan.can.tracking ? "Sent quotes opened by clients" : "Professional plan"} icon={Eye} />
        <StatCard label="Revenue (accepted)" value={rev.main} hint={rev.rest || undefined} icon={Wallet} />
      </div>

      <Card data-tour="an-funnel" className="mt-6">
        <CardHeader><CardTitle>Conversion funnel</CardTitle><CardDescription>All-time, across all currencies.</CardDescription></CardHeader>
        <CardContent className="space-y-3">
          {funnel.map((f) => (
            <div key={f.label} className="grid grid-cols-[80px_1fr_70px] items-center gap-3 text-sm">
              <span className="text-muted-foreground">{f.label}</span>
              <div className="h-7 rounded-[4px] bg-muted">
                <div className="h-full rounded-[4px] bg-primary/85" style={{ width: `${sent ? Math.max(2, (f.value / sent) * 100) : 0}%` }} />
              </div>
              <span className="text-right tabular-nums">{f.value} <span className="text-xs text-muted-foreground">{sent ? `${Math.round((f.value / sent) * 100)}%` : ""}</span></span>
            </div>
          ))}
        </CardContent>
      </Card>

      {ctx.plan.can.analytics ? (
        <div data-tour="an-trends" className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Quotations created</CardTitle><CardDescription>Last 6 months</CardDescription></CardHeader>
            <CardContent><BarChart label="Quotations created" data={monthlySeries(quotes).map((m) => ({ label: m.label, value: m.created }))} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Quotations accepted</CardTitle><CardDescription>Last 6 months, by creation month</CardDescription></CardHeader>
            <CardContent><BarChart label="Quotations accepted" data={monthlySeries(quotes).map((m) => ({ label: m.label, value: m.accepted }))} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Top destinations</CardTitle><CardDescription>Sent quotations and acceptance rate</CardDescription></CardHeader>
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground"><tr><th className="px-5 py-2 font-medium">Destination</th><th className="px-3 py-2 text-right font-medium">Sent</th><th className="px-3 py-2 text-right font-medium">Accepted</th><th className="px-5 py-2 text-right font-medium">Rate</th></tr></thead>
              <tbody className="divide-y">
                {s.destinations.map((d) => (
                  <tr key={d.name}><td className="px-5 py-2.5">{d.name}</td><td className="px-3 py-2.5 text-right tabular-nums">{d.sent}</td><td className="px-3 py-2.5 text-right tabular-nums">{d.accepted}</td><td className="px-5 py-2.5 text-right tabular-nums">{d.rate.toFixed(0)}%</td></tr>
                ))}
                {!s.destinations.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">Send quotations to see destination performance.</td></tr>}
              </tbody>
            </table>
            </div>
          </Card>
          <Card>
            <CardHeader><CardTitle>Profit from accepted quotations</CardTitle><CardDescription>Private — computed from supplier costs</CardDescription></CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold tabular-nums text-success">{profit.main}</p>
              {profit.rest && <p className="mt-1 text-sm text-muted-foreground">{profit.rest}</p>}
              <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
                <div><p className="text-xs text-muted-foreground">Open pipeline</p><p className="font-medium">{primaryMoney(s.pipeline, cur).main}</p></div>
                <div><p className="flex items-center gap-1 text-xs text-muted-foreground"><Send className="size-3" /> Awaiting response</p><p className="font-medium">{s.pending}</p></div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div data-tour="an-trends" className="mt-6"><UpgradeNotice feature="Advanced analytics (trends, destinations, profit)" plan="Business" /></div>
      )}
    </>
  );
}
