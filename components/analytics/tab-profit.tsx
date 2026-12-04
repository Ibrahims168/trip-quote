"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { LEAK_LABEL, type LeakKind } from "@/lib/analytics/profit";
import type { AnalyticsReport } from "@/lib/analytics/report";
import { BarRanking, fmt } from "./charts";
import { Empty, Locked, Note, Panel, Seg } from "./ui";

const SEV = {
  high: { label: "High", cls: "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300", icon: ShieldAlert },
  medium: { label: "Medium", cls: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300", icon: AlertTriangle },
  low: { label: "Low", cls: "bg-muted text-muted-foreground", icon: AlertTriangle },
} as const;

export function ProfitTab({ report }: { report: AnalyticsReport }) {
  const [kind, setKind] = useState<"all" | LeakKind>("all");
  const [view, setView] = useState<"profit" | "margin">("profit");
  if (!report.access.advanced) return <Locked title="Profit intelligence is part of the Business plan" body="Profit by service, packages and destinations, plus an automatic profit leakage detector." />;
  if (!report.access.profit || !report.profit) return <Locked plan="" title="Profit figures are private" body="Only owners and admins see supplier costs and margins, and only while the Profit Manager extension is on (Extensions → Installed)." />;
  const p = report.profit;
  const { currency } = report;
  const issues = p.leakage.issues;
  const kinds = [...new Set(issues.map((i) => i.kind))];
  const list = kind === "all" ? issues : issues.filter((i) => i.kind === kind);
  const atStake = issues.reduce((a, i) => a + (i.impact ?? 0), 0);
  const totals = p.byCategory.reduce((a, r) => ({ revenue: a.revenue + r.revenue, profit: a.profit + r.profit }), { revenue: 0, profit: 0 });

  return (
    <div className="space-y-4">
      <div className="motion-stagger grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Line revenue", fmt(totals.revenue, "money", currency, true), "Selling price of services on accepted quotations, before quote discounts"],
          ["Gross profit (lines)", fmt(totals.profit, "money", currency, true), "Price − recorded cost per service line"],
          ["Discounts given", fmt(p.discounts, "money", currency, true), "Quote-level discounts on accepted quotations"],
          ["Margin (lines)", fmt(totals.revenue ? (totals.profit / totals.revenue) * 100 : null, "percent", currency), "Line profit ÷ line revenue"],
        ].map(([k, v, h], i) => <div key={k} style={{ "--i": i } as React.CSSProperties} className="rounded-xl border bg-card px-3.5 py-3" title={h}><p className="text-[11.5px] font-medium text-muted-foreground">{k}</p><p className="mt-1 text-xl font-semibold tabular-nums">{v}</p><p className="text-[11px] text-muted-foreground">{h}</p></div>)}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Profit by service" subtitle="Accepted quotations in this period" actions={<Seg label="Show" value={view} onChange={setView} options={[{ value: "profit", label: "Profit" }, { value: "margin", label: "Margin" }]} />}>
          {p.byCategory.length === 0 ? <Empty title="No accepted quotations in this period" /> : (
            <BarRanking rows={p.byCategory.map((c) => ({ key: c.id, label: c.label, value: view === "profit" ? c.profit : c.margin, sub: `${c.quotes} quot. · ${fmt(c.revenue, "money", currency, true)} sales${c.missingCost ? ` · ${c.missingCost} without cost` : ""}`, tone: (view === "profit" ? c.profit : c.margin ?? 0) < 0 ? "negative" : "default" }))}
              format={view === "profit" ? "money" : "percent"} currency={currency} valueLabel={view === "profit" ? "Gross profit" : "Margin"} />
          )}
        </Panel>
        <Panel title="Profitability heatmap" subtitle="Margin and share of profit per service" info="Darker = higher margin. Share = this service's part of total line profit.">
          {p.byCategory.length === 0 ? <Empty title="No data" /> : (
            <div className="viz space-y-1">
              <div className="grid grid-cols-[1fr_repeat(4,minmax(0,80px))] gap-1 text-[11px] text-muted-foreground"><span /><span className="text-center">Margin</span><span className="text-center">Markup</span><span className="text-center">Profit share</span><span className="text-center">Sales share</span></div>
              {p.byCategory.map((c) => {
                const salesShare = totals.revenue ? (c.revenue / totals.revenue) * 100 : 0;
                const cell = (v: number | null, max: number, suffix = "%") => {
                  const s = v === null || v <= 0 ? 0 : Math.min(6, 1 + Math.floor((v / max) * 5.99));
                  return <span className={cn("grid h-8 place-items-center rounded-[4px] text-[11.5px] font-medium tabular-nums", s >= 4 ? "text-white" : "text-foreground")} style={{ background: s ? `var(--viz-seq-${s})` : v !== null && v < 0 ? "color-mix(in oklab, var(--viz-2) 35%, transparent)" : "var(--viz-grid)" }}>{v === null ? "—" : `${v.toFixed(0)}${suffix}`}</span>;
                };
                return (
                  <div key={c.id} className="grid grid-cols-[1fr_repeat(4,minmax(0,80px))] items-center gap-1">
                    <span className="truncate text-[12.5px] font-medium">{c.label}</span>
                    {cell(c.margin, 40)}{cell(c.markup, 60)}{cell(c.share, 100)}{cell(salesShare, 100)}
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Panel id="leakage" title="Profit leakage detector" subtitle={`Scanned ${p.leakage.scanned} sent and accepted quotations (this period plus everything still open)`}
        info="Flags missing supplier costs, losses, low margins, excessive discounts, inconsistent markups and low-contribution services — each with the rule that triggered it."
        actions={kinds.length > 1 ? <select aria-label="Issue type" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-7 rounded-md border bg-card px-2 text-xs font-medium"><option value="all">All issues ({issues.length})</option>{kinds.map((k) => <option key={k} value={k}>{LEAK_LABEL[k]} ({issues.filter((i) => i.kind === k).length})</option>)}</select> : undefined}
        more={<p className="text-xs leading-relaxed text-muted-foreground">Rules: minimum margin = your setting ({p.leakage.thresholds.minMargin}%) · excessive discount = above {p.leakage.thresholds.discountPct.toFixed(0)}% (twice the median discount across scanned quotations, at least 10%) · inconsistent markup = less than half your median markup for that service (needs 5+ priced lines) · low contribution = a service with 15%+ of sales but under 5% of profit. “At stake” only counts amounts computable from your records.</p>} moreLabel="How issues are detected">
        {issues.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"><CheckCircle2 className="size-5" /> No profit leaks found in the scanned quotations.</div>
        ) : (
          <>
            {atStake > 0 && <div className="mb-3"><Note tone="warn">About <b>{fmt(atStake, "money", currency)}</b> of profit is at stake across the issues below that can be quantified.</Note></div>}
            <ul className="motion-stagger divide-y rounded-lg border">
              {list.slice(0, 40).map((i, n) => {
                const s = SEV[i.severity];
                return (
                  <li key={i.id} style={{ "--i": n } as React.CSSProperties} className="flex items-start gap-3 px-3 py-3">
                    <span className={cn("mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold", s.cls)}><s.icon className="size-3" />{s.label}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium">{i.title}</p>
                      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{LEAK_LABEL[i.kind]}{i.quote ? ` · ${i.quote.reference} · ${i.quote.title} · ${i.quote.status}` : ""}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{i.detail}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {i.impact !== null && i.impact > 0 && <span className="text-[13px] font-semibold tabular-nums">{fmt(i.impact, "money", currency, true)}</span>}
                      <Link href={i.action.href} className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background hover:bg-foreground/85">{i.action.label} <ArrowRight className="size-3" /></Link>
                    </div>
                  </li>
                );
              })}
            </ul>
            {list.length > 40 && <p className="mt-2 text-xs text-muted-foreground">Showing 40 of {list.length}.</p>}
          </>
        )}
      </Panel>

      <Panel title="Most profitable packages" subtitle="Complete quotations accepted in this period">
        {p.packages.length === 0 ? <Empty title="No accepted quotations in this period" /> : (
          <div className="scroll-thin -mx-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-[13px]">
              <thead className="border-b text-left text-[11.5px] text-muted-foreground"><tr><th className="px-4 py-2 font-medium">Quotation</th><th className="px-3 py-2 font-medium">Destination</th><th className="px-3 py-2 text-right font-medium">Value</th><th className="px-3 py-2 text-right font-medium">Profit</th><th className="px-3 py-2 text-right font-medium">Margin</th><th className="px-4 py-2 text-right font-medium">Discount</th></tr></thead>
              <tbody className="divide-y">
                {p.packages.map((q) => (
                  <tr key={q.id} className="hover:bg-muted/50">
                    <td className="px-4 py-2"><Link href={`/dashboard/quotes/${q.id}`} className="font-medium hover:underline">{q.title}</Link><span className="block text-xs text-muted-foreground">{q.reference}{q.customer ? ` · ${q.customer}` : ""}</span></td>
                    <td className="px-3 py-2 text-muted-foreground">{q.destination || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(q.revenue, "money", currency, true)}</td>
                    <td className={cn("px-3 py-2 text-right font-medium tabular-nums", (q.profit ?? 0) < 0 && "text-rose-700 dark:text-rose-400")}>{fmt(q.profit, "money", currency, true)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{fmt(q.margin, "percent", currency)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{q.discountPct ? fmt(q.discountPct, "percent", currency) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

