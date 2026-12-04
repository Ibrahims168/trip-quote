"use client";
import { useMemo, useState } from "react";
import type { AnalyticsReport } from "@/lib/analytics/report";
import type { DestinationRow } from "@/lib/analytics/destinations";
import { BarRanking, DestinationMap, MonthHeatmap, fmt } from "./charts";
import { Empty, Locked, Note, Panel, QuoteDrawer, Seg } from "./ui";

type M = "revenue" | "quotes" | "conversion" | "profit" | "avgTripValue";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function DestinationsTab({ report }: { report: AnalyticsReport }) {
  const rows = report.destinations;
  const [metric, setMetric] = useState<M>("revenue");
  const [selected, setSelected] = useState<string | null>(null);
  const [drill, setDrill] = useState(false);
  const { currency, period } = report;
  const val = (r: DestinationRow): number | null => (metric === "quotes" ? r.quotes : metric === "conversion" ? r.conversion : metric === "profit" ? r.profit : metric === "avgTripValue" ? r.avgTripValue : r.revenue);
  const ranked = useMemo(() => (rows ?? []).filter((r) => r.name !== "Unspecified").sort((a, b) => (val(b) ?? -1) - (val(a) ?? -1)), [rows, metric]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rows) return <Locked title="Destination intelligence is part of the Business plan" body="Rankings, a destination map, seasonality and repeat demand from your own quotations." />;
  if (!rows.length) return <Empty title="No quotations in this period">Destination insights appear once quotations with a destination are created.</Empty>;

  const sel = rows.find((r) => r.name === selected) ?? null;
  const mapped = ranked.filter((r) => r.geo);
  const unmapped = ranked.filter((r) => !r.geo);
  const fmtOf = metric === "quotes" ? "count" : metric === "conversion" ? "percent" : "money";
  const label = { revenue: "Accepted value", quotes: "Quotations", conversion: "Conversion", profit: "Gross profit", avgTripValue: "Avg trip value" }[metric];
  const unspecified = rows.find((r) => r.name === "Unspecified");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Seg<M> label="Measure" value={metric} onChange={setMetric} options={[{ value: "revenue", label: "Accepted value" }, { value: "quotes", label: "Volume" }, { value: "conversion", label: "Conversion" }, ...(report.access.profit ? [{ value: "profit" as const, label: "Profit" }] : []), { value: "avgTripValue", label: "Trip value" }]} />
        <p className="text-xs text-muted-foreground">Quotations created in this period · grouped by the last part of the destination (e.g. “Bali, Indonesia” → Indonesia)</p>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Destination map" subtitle={`Bubble size = ${label.toLowerCase()} · click a bubble for details`}>
          {mapped.length ? <DestinationMap points={mapped.map((r) => ({ key: r.name, label: r.name, lat: r.geo!.lat, lng: r.geo!.lng, value: Math.max(0, val(r) ?? 0), sub: `${fmt(val(r), fmtOf, currency)} · ${r.quotes} quotation${r.quotes === 1 ? "" : "s"}` }))} selected={selected} onSelect={setSelected} metricLabel={label} /> : <Empty title="None of these destinations could be placed on the map" />}
          {unmapped.length > 0 && <p className="mt-2 text-[11px] text-muted-foreground">Not on the map (not recognised): {unmapped.map((r) => r.name).join(", ")}. They&apos;re still in every ranking.</p>}
        </Panel>
        <Panel title="Ranking" subtitle={label}>
          <BarRanking rows={ranked.slice(0, 12).map((r) => ({ key: r.name, label: r.name, value: val(r), sub: `${r.quotes} quot. · ${r.accepted} accepted` }))} format={fmtOf} currency={currency} onSelect={setSelected} selected={selected} valueLabel={label} max={metric === "conversion" ? 100 : undefined} />
        </Panel>
      </div>

      {sel && (
        <Panel title={sel.name} subtitle="Destination profile from your quotations" actions={<><button type="button" onClick={() => setDrill(true)} className="h-7 rounded-md border px-2.5 text-xs font-medium hover:bg-muted">See quotations</button><button type="button" onClick={() => setSelected(null)} className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">Close</button></>}>
          <div className="motion-stagger grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {[
              ["Quotations", fmt(sel.quotes, "count", currency)], ["Accepted", fmt(sel.accepted, "count", currency)], ["Conversion", fmt(sel.conversion, "percent", currency)], ["Accepted value", fmt(sel.revenue, "money", currency, true)],
              ...(report.access.profit ? [["Gross profit", fmt(sel.profit, "money", currency, true)], ["Margin", fmt(sel.margin, "percent", currency)]] : []),
              ["Avg trip value", fmt(sel.avgTripValue, "money", currency, true)], ["Avg nights", sel.avgNights === null ? "—" : sel.avgNights.toFixed(1)],
              ["Customers", String(sel.customers)], ["Repeat demand", `${sel.repeatCustomers} customer${sel.repeatCustomers === 1 ? "" : "s"}`],
              ...(period.compare !== "none" ? [["Momentum", `${sel.quotes} vs ${sel.previousQuotes}`]] : []),
            ].map(([k, v], i) => <div key={k} style={{ "--i": i } as React.CSSProperties} className="rounded-lg bg-muted/50 p-2.5"><p className="text-[11px] text-muted-foreground">{k}</p><p className="text-[15px] font-semibold tabular-nums">{v}</p></div>)}
          </div>
          <p className="mt-3 mb-1 text-xs font-medium">Travel seasonality (by departure month)</p>
          <div className="viz grid grid-cols-12 gap-1">
            {sel.demandByMonth.map((d, i) => {
              const max = Math.max(1, ...sel.demandByMonth);
              return (
                <div key={i} className="text-center" title={`${MONTHS[i]}: ${d} requested, ${sel.seasonality[i]} accepted`}>
                  <div className="relative mx-auto h-16 w-full max-w-6 rounded-[3px] bg-[var(--viz-grid)]">
                    <span className="viz-bar-y absolute inset-x-0 bottom-0 rounded-t-[4px] bg-[var(--viz-seq-3)]" style={{ height: `${(d / max) * 100}%` }} />
                    <span className="viz-bar-y absolute inset-x-1 bottom-0 rounded-t-[3px] bg-[var(--viz-1)]" style={{ height: `${(sel.seasonality[i]! / max) * 100}%` }} />
                  </div>
                  <span className="text-[10px] text-muted-foreground">{MONTHS[i]![0]}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-1 flex gap-3 text-[11px] text-muted-foreground"><span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-[var(--viz-seq-3)]" /> Requested</span><span className="inline-flex items-center gap-1"><span className="size-2 rounded-sm bg-[var(--viz-1)]" /> Accepted</span> · Only quotations with travel dates count.</p>
        </Panel>
      )}

      <Panel title="Seasonality heatmap" subtitle="Quotations by departure month — top destinations" info="Based on the travel start date of quotations created in this period. Quotations without travel dates are not included.">
        {ranked.filter((r) => r.demandByMonth.some(Boolean)).length === 0 ? <Empty title="No travel dates recorded yet">Add travel dates to quotations to see when customers want to travel.</Empty> : (
          <MonthHeatmap unit="quotations" rows={[...ranked].sort((a, b) => b.quotes - a.quotes).filter((r) => r.demandByMonth.some(Boolean)).slice(0, 10).map((r) => ({ label: r.name, values: r.demandByMonth }))} />
        )}
      </Panel>

      {unspecified && <Note>{unspecified.quotes} quotation{unspecified.quotes === 1 ? " has" : "s have"} no destination and {unspecified.quotes === 1 ? "is" : "are"} grouped as “Unspecified”.</Note>}
      <QuoteDrawer open={drill && !!sel} onClose={() => setDrill(false)} title={sel ? `${sel.name} · quotations` : ""} description="Created in this period" rows={report.rows.filter((r) => sel && r.dest === sel.name && r.created >= period.from && r.created < period.to)} currency={currency} showProfit={report.access.profit} />
    </div>
  );
}
