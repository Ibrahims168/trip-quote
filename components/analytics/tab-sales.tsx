"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import { METRICS, type AMember } from "@/lib/analytics/model";
import type { AnalyticsReport } from "@/lib/analytics/report";
import type { DimRow } from "@/lib/analytics/sales";
import type { Band } from "@/lib/analytics/scoring";
import { Funnel, fmt } from "./charts";
import { Empty, Note, Panel, QuoteDrawer, Seg } from "./ui";

type Dim = "destination" | "agent" | "category";
type SortKey = "sent" | "conversion" | "winRate" | "value" | "medianDaysToAccept";

const BAND: Record<Band, { label: string; cls: string }> = {
  high: { label: "High priority", cls: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" },
  medium: { label: "Medium", cls: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" },
  low: { label: "Low", cls: "bg-muted text-muted-foreground" },
};

export function SalesTab({ report }: { report: AnalyticsReport; members: AMember[] }) {
  const { sales, currency, period } = report;
  const [dim, setDim] = useState<Dim>("destination");
  const [sort, setSort] = useState<SortKey>("sent");
  const [drill, setDrill] = useState<{ title: string; dim: Dim; key: string } | null>(null);
  const rows: DimRow[] = (dim === "destination" ? sales.byDestination : dim === "agent" ? sales.byAgent ?? [] : sales.byCategory);
  const sorted = useMemo(() => [...rows].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1)), [rows, sort]);
  const f = sales.funnel;

  const drillRows = useMemo(() => {
    if (!drill) return [];
    return report.rows.filter((r) => r.status !== "draft" && r.sent !== null && r.sent >= period.from && r.sent < period.to
      && (drill.dim === "destination" ? r.dest === drill.key : drill.dim === "agent" ? (r.owner ?? "unknown") === drill.key : r.categories.includes(drill.key)));
  }, [drill, report.rows, period.from, period.to]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Panel title="Quotation funnel" subtitle={f.cohortLabel} info={`${METRICS.conversion.def} ${METRICS.winRate.def}`}>
          {f.stages[0]!.count === 0 ? <Empty title="No quotations created in this period" /> : <Funnel stages={f.stages} />}
          {f.biggestDrop && <div className="mt-3"><Note>Biggest drop-off: <b className="font-medium text-foreground">{f.biggestDrop.from} → {f.biggestDrop.to}</b> — {f.biggestDrop.lost} quotation{f.biggestDrop.lost === 1 ? "" : "s"} ({f.biggestDrop.pct.toFixed(0)}%) didn&apos;t continue.</Note></div>}
        </Panel>
        <Panel title="Where quotations end up" subtitle="Every quotation in the cohort that didn't get accepted">
          <ul className="space-y-2">
            {f.exits.map((x) => {
              const total = f.stages[0]!.count || 1;
              return (
                <li key={x.id}>
                  <div className="flex items-baseline justify-between gap-3 text-[13px]"><span className="font-medium">{x.label}</span><span className="tabular-nums"><b className="font-semibold">{x.count}</b> <span className="text-xs text-muted-foreground">{((x.count / total) * 100).toFixed(0)}%</span></span></div>
                  <span className="viz mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--viz-grid)]"><span className={cn("viz-bar-x block h-full rounded-full", x.id === "open" ? "bg-[var(--viz-1)]" : "bg-[var(--viz-cmp)]")} style={{ width: `${(x.count / total) * 100}%` }} /></span>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{x.hint}</p>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <Panel title="Response times" subtitle="Medians for quotations created in this period — less sensitive to one slow outlier than averages">
        <div className="motion-stagger grid grid-cols-2 gap-3 md:grid-cols-4">
          {sales.timings.map((t, i) => (
            <div key={t.id} style={{ "--i": i } as React.CSSProperties} className="rounded-lg border p-3">
              <p className="text-[11.5px] text-muted-foreground">{t.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{t.median === null ? "—" : fmt(t.median, "days", currency)}</p>
              <p className="text-[11px] text-muted-foreground">{t.n ? `from ${t.n} quotation${t.n === 1 ? "" : "s"}` : "no data yet"}</p>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Performance by segment" subtitle="Quotations sent in this period · click a row for the quotations"
        actions={<Seg<Dim> label="Group by" value={dim} onChange={setDim} options={[{ value: "destination", label: "Destination" }, ...(sales.byAgent ? [{ value: "agent" as const, label: "Agent" }] : []), { value: "category", label: "Service" }]} />}>
        {dim === "agent" && !sales.byAgent ? <Empty title="Only one team member">Agent comparison appears once more people send quotations.</Empty> : sorted.length === 0 ? <Empty title="Nothing sent in this period" /> : (
          <div className="scroll-thin -mx-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead className="border-b text-left text-[11.5px] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">{dim === "destination" ? "Destination" : dim === "agent" ? "Agent" : "Contains service"}</th>
                  {([["sent", "Sent"], ["conversion", "Conversion"], ["winRate", "Win rate"], ["value", "Accepted value"], ["medianDaysToAccept", "Days to accept"]] as [SortKey, string][]).map(([k, l]) => (
                    <th key={k} className="px-3 py-2 text-right font-medium" aria-sort={sort === k ? "descending" : "none"}>
                      <button type="button" onClick={() => setSort(k)} className={cn("inline-flex items-center gap-0.5 hover:text-foreground", sort === k && "text-foreground")}>{l}{sort === k && <ChevronDown className="size-3" />}</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {sorted.map((r) => (
                  <tr key={r.key} className="cursor-pointer transition-colors hover:bg-muted/50" onClick={() => setDrill({ title: r.label, dim, key: r.key })}>
                    <td className="px-4 py-2 font-medium">{r.label}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.sent}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(r.conversion, "percent", currency)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.decided ? fmt(r.winRate, "percent", currency) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(r.value, "money", currency, true)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(r.medianDaysToAccept, "days", currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {dim === "category" && <p className="mt-2 text-[11px] text-muted-foreground">A quotation counts once for every service type it contains.</p>}
      </Panel>

      <PriorityPanel report={report} />

      <QuoteDrawer open={!!drill} onClose={() => setDrill(null)} title={drill?.title ?? ""} description="Quotations sent in this period" rows={drillRows} currency={currency} showProfit={report.access.profit} />
    </div>
  );
}

function PriorityPanel({ report }: { report: AnalyticsReport }) {
  const { scoring } = report;
  const [open, setOpen] = useState<string | null>(null);
  const [band, setBand] = useState<"all" | Band>("all");
  const list = band === "all" ? scoring.quotes : scoring.quotes.filter((q) => q.band === band);
  const cal = scoring.calibration;
  return (
    <Panel id="priority" title="Quotation priority" subtitle="Open quotations ranked by transparent, rule-based signals — expand any row to see exactly why"
      info="The score ranks follow-up priority from visible signals (views, change requests, returning customer, value, expiry). It is not a probability."
      actions={<Seg<"all" | Band> label="Priority" value={band} onChange={setBand} options={[{ value: "all", label: `All ${scoring.quotes.length}` }, { value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }]} />}
      more={
        <div className="space-y-2 text-xs text-muted-foreground">
          <p>Signals: opened (+20), opened 3+ times (+10), opened in the last 3 days (+10), change requested (+20), returning customer (+15), top-25% value (+10), in negotiation (+10), expires within 7 days (+10), not opened after 5 days (−15), waiting 3+ weeks (−10). Every quotation starts at 10.</p>
          {cal.sufficient ? (
            <>
              <p className="font-medium text-foreground">Observed history ({cal.decided} decided quotations, scored with the same static signals):</p>
              <ul className="grid gap-1 sm:grid-cols-3">{cal.bands.map((b) => <li key={b.band} className="rounded-md bg-muted/60 px-2 py-1.5"><b className="text-foreground">{BAND[b.band].label}</b>: {b.accepted} of {b.decided} accepted{b.rate !== null ? ` (${b.rate.toFixed(0)}%)` : ""}</li>)}</ul>
              <p>These are past acceptance rates for similar quotations — useful context, not a prediction for any single quotation.</p>
            </>
          ) : (
            <p>Historical acceptance rates per priority band appear once at least 30 quotations have been decided ({cal.decided} so far), so we don&apos;t show probabilities we can&apos;t back with your data.</p>
          )}
        </div>
      } moreLabel="How priority is calculated">
      {list.length === 0 ? <Empty title="No open quotations">Quotations waiting for a customer answer are ranked here.</Empty> : (
        <ul className="motion-stagger divide-y rounded-lg border">
          {list.slice(0, 25).map((q, i) => {
            const isOpen = open === q.id;
            return (
              <li key={q.id} style={{ "--i": i } as React.CSSProperties}>
                <div className="flex items-center gap-3 px-3 py-2.5">
                  <span className={cn("grid h-8 w-11 shrink-0 place-items-center rounded-md text-sm font-semibold tabular-nums", BAND[q.band].cls)} title={BAND[q.band].label}>{q.score}</span>
                  <button type="button" onClick={() => setOpen(isOpen ? null : q.id)} aria-expanded={isOpen} className="min-w-0 flex-1 text-start">
                    <span className="flex items-center gap-1 truncate text-[13px] font-medium">{q.title}<ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} /></span>
                    <span className="block truncate text-xs text-muted-foreground">{[q.reference, q.customer ?? "No customer", q.destination].filter(Boolean).join(" · ")}{q.views ? <> · <Eye className="inline size-3" /> {q.views}</> : null}</span>
                  </button>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums">{formatMoney(q.total, q.currency)}</span>
                  <Link href={`/dashboard/quotes/${q.id}`} className="inline-flex h-7 shrink-0 items-center rounded-md bg-foreground px-2.5 text-xs font-medium text-background hover:bg-foreground/85">Open</Link>
                </div>
                {isOpen && (
                  <ul className="motion-panel space-y-0.5 px-3 pb-3 ps-[68px] text-xs">
                    {q.signals.map((s) => <li key={s.label} className="flex justify-between gap-3"><span className="text-muted-foreground">{s.label}</span><span className={cn("tabular-nums font-medium", s.points > 0 ? "text-emerald-700 dark:text-emerald-400" : s.points < 0 ? "text-rose-700 dark:text-rose-400" : "")}>{s.points > 0 ? "+" : ""}{s.points}</span></li>)}
                    <li className="flex justify-between gap-3 border-t pt-1 font-medium"><span>Score (0–100)</span><span className="tabular-nums">{q.score}</span></li>
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 25 && <p className="mt-2 text-xs text-muted-foreground">Showing the top 25 of {list.length}.</p>}
    </Panel>
  );
}
