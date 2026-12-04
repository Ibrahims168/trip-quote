"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AnalyticsReport } from "@/lib/analytics/report";
import { fmt } from "./charts";
import { Empty, Locked, Note, Panel } from "./ui";

const SUFF = {
  none: { label: "No history", cls: "bg-muted text-muted-foreground" },
  low: { label: "Insufficient history", cls: "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300" },
  ok: { label: "Limited history — wide range", cls: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" },
  good: { label: "Good history", cls: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" },
} as const;

export function ForecastTab({ report }: { report: AnalyticsReport }) {
  const f = report.forecast;
  const { currency } = report;
  if (!f) return <Locked title="Forecasting is part of the Business plan" body="Conservative, expected and optimistic revenue scenarios from your open pipeline and historical win rates." />;
  const s = SUFF[f.sufficiency];
  const max = Math.max(1, ...(f.scenarios ?? []).map((x) => x.value), f.pipeline.value);

  return (
    <div className="space-y-4">
      <Panel title="Revenue forecast from your open pipeline" subtitle={`${f.pipeline.count} open quotation${f.pipeline.count === 1 ? "" : "s"} worth ${fmt(f.pipeline.value, "money", currency)}`}
        actions={<span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", s.cls)}>{s.label} · {f.decided} decided</span>}
        more={<ul className="list-disc space-y-1 ps-4 text-xs text-muted-foreground">{f.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>} moreLabel="Assumptions & method">
        {!f.scenarios ? (
          <Empty title="Not enough history to forecast responsibly">
            A forecast needs at least 8 quotations decided (accepted, declined or expired) in the last 12 months — you have {f.decided}. Until then we show your open pipeline only, rather than an invented number.
          </Empty>
        ) : (
          <>
            <div className="viz motion-stagger grid gap-3 md:grid-cols-3">
              {f.scenarios.map((sc, i) => (
                <div key={sc.id} style={{ "--i": i } as React.CSSProperties} className={cn("rounded-xl border p-4", sc.id === "expected" && "border-primary/50 bg-primary-soft/30")}>
                  <p className="text-[12px] font-medium text-muted-foreground">{sc.label}</p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{fmt(sc.value, "money", currency)}</p>
                  <p className="text-[11px] text-muted-foreground">at a {sc.winRate.toFixed(0)}% win rate</p>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[var(--viz-grid)]"><span className="viz-bar-x block h-full rounded-full bg-[var(--viz-1)]" style={{ width: `${(sc.value / max) * 100}%`, opacity: sc.id === "expected" ? 1 : 0.55 }} /></span>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-1.5">
              <Note>The range comes from an 80% confidence interval on your win rate ({f.accepted} of {f.decided}). It narrows as more quotations are decided. These are accepted (agreed) values, not confirmed bookings or cash.</Note>
              {f.segmented && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {f.segmented.map((g) => <div key={g.label} className="rounded-lg bg-muted/50 p-2.5 text-xs"><p className="font-medium">{g.label}</p><p className="text-muted-foreground">{g.open} open · {fmt(g.value, "money", currency, true)} · historical win rate {fmt(g.winRate, "percent", currency)} (n={g.n})</p></div>)}
                </div>
              )}
            </div>
          </>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Timing" subtitle="How quickly accepted quotations were accepted (last 12 months)">
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-muted/50 p-3"><dt className="text-[11.5px] text-muted-foreground">Median days to accept</dt><dd className="text-xl font-semibold tabular-nums">{fmt(f.medianDaysToAccept, "days", currency)}</dd></div>
            <div className="rounded-lg bg-muted/50 p-3"><dt className="text-[11.5px] text-muted-foreground">Accepted within 30 days</dt><dd className="text-xl font-semibold tabular-nums">{fmt(f.acceptedWithin30, "percent", currency)}</dd></div>
          </dl>
          <div className="mt-3">
            <p className="text-[12.5px] font-medium">Monthly run-rate</p>
            {f.runRate.avg === null ? <p className="text-xs text-muted-foreground">Needs 3 full months of history.</p> : (
              <p className="text-xs text-muted-foreground">Over the last {f.runRate.months} full months you accepted on average <b className="text-foreground">{fmt(f.runRate.avg, "money", currency)}</b> a month (lowest {fmt(f.runRate.min, "money", currency, true)}, highest {fmt(f.runRate.max, "money", currency, true)}). This includes quotations you hadn&apos;t sent yet at the start of each month, so it complements the pipeline forecast.</p>
            )}
          </div>
        </Panel>
        <Panel title="Agreed, booked, collected" subtitle="Last 30 days — three different numbers">
          <ul className="space-y-2 text-[13px]">
            {[
              ["Accepted value", f.actuals.accepted.value, "Customers agreed to these quotations"],
              ["Confirmed bookings", f.actuals.confirmed.value, "Accepted and marked as booked"],
              ["Collected", f.actuals.collected.value, "Payments recorded as paid"],
              ["Scheduled to collect", f.actuals.scheduled.value, "Pending payment milestones, not yet due"],
              ["Overdue", f.actuals.overdue.value, "Pending payment milestones past due"],
            ].map(([k, v, h]) => (
              <li key={k as string} className="flex items-baseline justify-between gap-3 border-b pb-2 last:border-b-0">
                <span><span className="font-medium">{k}</span><span className="block text-[11px] text-muted-foreground">{h}</span></span>
                <span className={cn("font-semibold tabular-nums", k === "Overdue" && (v as number) > 0 && "text-rose-700 dark:text-rose-400")}>{fmt(v as number, "money", currency)}</span>
              </li>
            ))}
          </ul>
          <Link href="/dashboard/analytics?tab=sales#priority" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Raise the forecast: follow up on high-priority quotations <ArrowRight className="size-3" /></Link>
        </Panel>
      </div>
    </div>
  );
}
