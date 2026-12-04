"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { METRICS } from "@/lib/analytics/model";
import { inWindow } from "@/lib/analytics/period";
import type { SeriesMetric } from "@/lib/analytics/performance";
import type { AnalyticsReport } from "@/lib/analytics/report";
import { formatMoney } from "@/lib/currency";
import { Funnel, TrendChart, fmt, type Fmt } from "./charts";
import { Empty, KpiTile, Note, Panel, QuoteDrawer } from "./ui";

const KPI_META: Record<string, { label: string; def: string; fmt: Fmt; series: SeriesMetric; pp: boolean }> = {
  revenue: { label: METRICS.revenue.label, def: METRICS.revenue.def, fmt: "money", series: "revenue", pp: false },
  profit: { label: METRICS.profit.label, def: METRICS.profit.def, fmt: "money", series: "profit", pp: false },
  margin: { label: METRICS.margin.label, def: METRICS.margin.def, fmt: "percent", series: "profit", pp: true },
  avgValue: { label: METRICS.avgValue.label, def: METRICS.avgValue.def, fmt: "money", series: "avgValue", pp: false },
  conversion: { label: METRICS.conversion.label, def: METRICS.conversion.def, fmt: "percent", series: "conversion", pp: true },
  winRate: { label: METRICS.winRate.label, def: METRICS.winRate.def, fmt: "percent", series: "winRate", pp: true },
  accepted: { label: "Accepted", def: "Quotations accepted in the period, by acceptance date.", fmt: "count", series: "accepted", pp: false },
  sent: { label: "Sent", def: "Quotations sent to customers in the period.", fmt: "count", series: "sent", pp: false },
};

const SERIES_LABEL: Record<SeriesMetric, { label: string; fmt: Fmt }> = {
  revenue: { label: "Accepted value", fmt: "money" }, profit: { label: "Gross profit", fmt: "money" }, created: { label: "Created", fmt: "count" },
  sent: { label: "Sent", fmt: "count" }, accepted: { label: "Accepted", fmt: "count" }, winRate: { label: "Win rate", fmt: "percent" },
  conversion: { label: "Conversion rate", fmt: "percent" }, avgValue: { label: "Average quotation", fmt: "money" }, collected: { label: "Collected", fmt: "money" },
};

export function PerformanceTab({ report }: { report: AnalyticsReport }) {
  const [metric, setMetric] = useState<SeriesMetric>("revenue");
  const [drill, setDrill] = useState<number | null>(null);
  const { summary, period, currency } = report;
  const cur = summary.cur;
  const cmpLabel = period.compare === "yoy" ? "last year" : "prev. period";
  const series = report.series[metric] ?? [];
  const sl = SERIES_LABEL[metric];
  const empty = cur.created === 0 && cur.sent === 0 && cur.accepted === 0;

  const drillRows = useMemo(() => {
    if (drill === null) return [];
    const b = period.buckets[drill];
    if (!b) return [];
    const pick = metric === "created" ? "created" : metric === "sent" || metric === "avgValue" || metric === "conversion" ? "sent" : metric === "winRate" ? "decided" : "accepted";
    return report.rows.filter((r) => inWindow(r[pick], b.start, b.end));
  }, [drill, metric, period.buckets, report.rows]);

  const metricOptions: SeriesMetric[] = ["revenue", ...(report.access.profit ? ["profit" as const] : []), "accepted", "sent", "created", "avgValue", "conversion", "winRate", "collected"];

  return (
    <div className="space-y-4">
      <div data-tour="an-kpis" className="motion-stagger grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-4">
        {report.kpis.map((k, i) => {
          const m = KPI_META[k.id]!;
          return (
            <div key={k.id} style={{ "--i": i } as React.CSSProperties}>
              <KpiTile label={m.label} value={k.value} format={m.fmt} currency={currency} change={k.change} changeFormat={m.pp ? "pp" : "pct"} compareLabel={cmpLabel} hint={m.def}
                active={metric === m.series && k.id !== "margin"} onClick={() => { setMetric(m.series); setDrill(null); }}
                sub={k.id === "revenue" && k.money?.unconverted.length ? `+ ${k.money.unconverted.map((c) => formatMoney(k.money!.byCurrency[c] ?? 0, c)).join(", ")} not converted` : k.id === "winRate" ? `${cur.decided} decided` : k.id === "conversion" ? `${cur.sentAccepted} of ${cur.sent} sent` : undefined} />
            </div>
          );
        })}
      </div>

      <Panel tour="an-trends" title={`${sl.label} over time`} subtitle={`${period.granularity === "day" ? "Daily" : period.granularity === "week" ? "Weekly" : "Monthly"} · click a point to see the quotations behind it`}
        info={METRICS[metric as keyof typeof METRICS]?.def}
        actions={
          <select aria-label="Metric" value={metric} onChange={(e) => { setMetric(e.target.value as SeriesMetric); setDrill(null); }} className="h-7 rounded-md border bg-card px-2 text-xs font-medium">
            {metricOptions.map((m) => <option key={m} value={m}>{SERIES_LABEL[m].label}</option>)}
          </select>
        }
        more={<Glossary profit={report.access.profit} />} moreLabel="How these numbers are defined">
        {empty ? <Empty title="No activity in this period">Pick a longer period, or create and send quotations — trends appear as soon as there is data.</Empty> : (
          <TrendChart data={series.map((p) => ({ label: p.label, value: p.value, compare: period.compare === "none" ? null : p.compare }))} format={sl.fmt} currency={currency}
            seriesLabel={sl.label} compareLabel={period.compareLabel ? period.compareLabel[0]!.toUpperCase() + period.compareLabel.slice(1) : undefined}
            area={sl.fmt !== "percent"} onSelect={(i) => setDrill(i)} selected={drill} />
        )}
        {(metric === "conversion") && <div className="mt-2"><Note>Recent periods look lower because quotations sent lately haven&apos;t been answered yet. Win rate ignores open quotations.</Note></div>}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Panel tour="an-funnel" title="Conversion snapshot" subtitle="Quotations created in this period, followed to today" info={`${METRICS.conversion.def} ${METRICS.winRate.def}`}
          actions={<Link href="?tab=sales" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Full funnel <ArrowRight className="size-3" /></Link>}>
          {report.sales.funnel.stages[0]!.count === 0 ? <Empty title="No quotations created in this period" /> : <Funnel stages={report.sales.funnel.stages} />}
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-muted/50 p-2.5"><p className="text-muted-foreground">Conversion rate</p><p className="text-base font-semibold tabular-nums">{fmt(cur.conversion, "percent", currency)}</p><p className="text-[11px] text-muted-foreground">accepted ÷ sent (open ones count as not yet)</p></div>
            <div className="rounded-lg bg-muted/50 p-2.5"><p className="text-muted-foreground">Win rate</p><p className="text-base font-semibold tabular-nums">{fmt(cur.winRate, "percent", currency)}</p><p className="text-[11px] text-muted-foreground">accepted ÷ decided (open ones ignored)</p></div>
          </div>
        </Panel>

        <Panel title="From agreement to cash" subtitle="Accepted value, confirmed bookings and money collected are different things" info={`${METRICS.revenue.def} ${METRICS.confirmed.def} ${METRICS.collected.def}`}>
          <ul className="space-y-2.5">
            {[
              { label: "Accepted value", sub: `${cur.accepted} accepted in this period`, v: cur.revenue.value, share: 100 },
              { label: "Confirmed bookings", sub: `${cur.confirmedCount} of those marked as booked`, v: cur.confirmed.value, share: cur.revenue.value ? (cur.confirmed.value / cur.revenue.value) * 100 : 0 },
              { label: "Collected", sub: "Payments recorded as paid in this period", v: cur.collected.value, share: cur.revenue.value ? Math.min(100, (cur.collected.value / cur.revenue.value) * 100) : 0 },
              { label: "Open pipeline (now)", sub: `${report.pipeline.count} quotations awaiting an answer`, v: report.pipeline.value, share: null },
            ].map((r) => (
              <li key={r.label}>
                <div className="flex items-baseline justify-between gap-3"><span className="text-[13px] font-medium">{r.label}</span><span className="text-[15px] font-semibold tabular-nums">{fmt(r.v, "money", currency)}</span></div>
                <p className="text-[11px] text-muted-foreground">{r.sub}</p>
                {r.share !== null && <span className="viz mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--viz-grid)]"><span className="viz-bar-x block h-full rounded-full bg-[var(--viz-1)]" style={{ width: `${r.share}%` }} /></span>}
              </li>
            ))}
          </ul>
          {cur.collected.value === 0 && cur.revenue.value > 0 && <div className="mt-3"><Note>No payments are recorded for this period. Add payment schedules on accepted quotations (Booking & payments) to track collected cash.</Note></div>}
        </Panel>
      </div>

      <QuoteDrawer open={drill !== null} onClose={() => setDrill(null)} title={drill !== null ? `${sl.label} · ${period.buckets[drill]?.label ?? ""}` : ""}
        description={drill !== null ? `${fmt(series[drill]?.value, sl.fmt, currency)} in this ${period.granularity}` : undefined}
        rows={drillRows} currency={currency} showProfit={report.access.profit} />
    </div>
  );
}

function Glossary({ profit }: { profit: boolean }) {
  const ids = (Object.keys(METRICS) as (keyof typeof METRICS)[]).filter((k) => profit || (k !== "profit" && k !== "margin"));
  return (
    <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
      {ids.map((k) => <div key={k}><dt className="font-medium">{METRICS[k].label}</dt><dd className="text-muted-foreground">{METRICS[k].def}</dd></div>)}
    </dl>
  );
}
