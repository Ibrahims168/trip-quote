"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { BarChart3, Calculator, CalendarRange, Coins, Gauge, Globe2, Lock, LineChart, Sparkles, Target, Users } from "lucide-react";
import { useOptionalCopilot } from "@/components/ai/copilot-context";
import { cn } from "@/lib/utils";
import { PERIOD_OPTIONS, type CompareMode, type PeriodKey } from "@/lib/analytics/period";
import type { AnalyticsReport } from "@/lib/analytics/report";
import type { AMember } from "@/lib/analytics/model";
import type { SavedScenario } from "@/lib/analytics/simulator";
import { Note, Seg } from "./ui";
import { PerformanceTab } from "./tab-performance";
import { SalesTab } from "./tab-sales";
import { DestinationsTab } from "./tab-destinations";
import { ProfitTab } from "./tab-profit";
import { CustomersTab } from "./tab-customers";
import { ForecastTab } from "./tab-forecast";
import { SimulatorTab } from "./tab-simulator";

import type { TabId } from "@/lib/analytics/tabs";
export type { TabId };
export const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "performance", label: "Performance", icon: LineChart },
  { id: "sales", label: "Sales Intelligence", icon: Target },
  { id: "destinations", label: "Destinations", icon: Globe2 },
  { id: "profit", label: "Profitability", icon: Coins },
  { id: "customers", label: "Customers", icon: Users },
  { id: "forecast", label: "Forecasting", icon: Gauge },
  { id: "simulator", label: "Simulator", icon: Calculator },
];

const QUESTIONS = [
  "Why did my conversion rate change compared with the previous period?",
  "Which destination is most profitable?",
  "Which quotations should I follow up on first, and why?",
  "How can I improve my margins?",
  "What happens if I increase my conversion rate by 10 percentage points?",
  "Compare this month with last month.",
];

export function AnalyticsShell({ report, tab: initialTab, members, scenarios, scenariosSynced }: {
  report: AnalyticsReport; tab: TabId; members: AMember[]; scenarios: SavedScenario[] | null; scenariosSynced: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [tab, setTab] = useState<TabId>(initialTab);
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(report.period.key === "custom");
  const [from, setFrom] = useState(report.period.fromIso);
  const [to, setTo] = useState(report.period.toIso);
  const copilot = useOptionalCopilot();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => { setFrom(report.period.fromIso); setTo(report.period.toIso); }, [report.period.fromIso, report.period.toIso]);

  const nav = (patch: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) if (v === null) sp.delete(k); else sp.set(k, v);
    sp.set("tab", tab);
    start(() => router.replace(`${path}?${sp.toString()}`, { scroll: false }));
  };
  const selectTab = (id: TabId) => {
    setTab(id);
    const sp = new URLSearchParams(params.toString());
    sp.set("tab", id);
    window.history.replaceState(null, "", `${path}?${sp.toString()}`);
  };
  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]!;
    selectTab(next.id);
    tabRefs.current[next.id]?.focus();
  };
  const ask = (q: string) => copilot?.launch(`chat:${q}`);
  const locked = (id: TabId) => !report.access.advanced && id !== "performance" && id !== "sales" && id !== "simulator";

  return (
    <div className="space-y-4" data-analytics>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">Travel Intelligence</p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-tight">Analytics</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Every figure comes from your own quotations, bookings and payments — converted to {report.currency}{report.fx.date ? ` at ECB rates of ${report.fx.date}` : ""}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="an-period">Period</label>
          <div className="flex items-center gap-1 rounded-lg border bg-card p-0.5">
            <CalendarRange className="ms-1.5 size-3.5 text-muted-foreground" aria-hidden />
            <select id="an-period" value={custom ? "custom" : report.period.key} onChange={(e) => { const v = e.target.value as PeriodKey; if (v === "custom") { setCustom(true); return; } setCustom(false); nav({ period: v, from: null, to: null }); }} className="h-7 rounded-md bg-transparent pe-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {PERIOD_OPTIONS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
              <option value="custom">Custom range…</option>
            </select>
          </div>
          {custom && (
            <form className="motion-panel flex items-center gap-1 rounded-lg border bg-card p-0.5" onSubmit={(e) => { e.preventDefault(); if (from && to) nav({ period: "custom", from, to }); }}>
              <input type="date" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-7 rounded-md bg-transparent px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <span className="text-xs text-muted-foreground">–</span>
              <input type="date" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-7 rounded-md bg-transparent px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              <button type="submit" className="h-7 rounded-md bg-foreground px-2.5 text-xs font-medium text-background hover:bg-foreground/85">Apply</button>
            </form>
          )}
          <Seg<CompareMode> label="Compare with" value={report.period.compare} onChange={(v) => nav({ compare: v })} options={[{ value: "previous", label: "Prev. period" }, { value: "yoy", label: "Last year" }, { value: "none", label: "No compare" }]} />
          {report.access.ai && (
            <button type="button" onClick={() => ask("Summarise my business performance for the selected period: what improved, what got worse and the three actions with the biggest impact. Explain the numbers behind each point.")} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#7c6cf0] px-3 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#6d5ce8]">
              <Sparkles className="size-3.5" /> Ask the AI analyst
            </button>
          )}
        </div>
      </header>

      <nav data-tour="an-tabs" aria-label="Analytics sections" className="scroll-thin -mx-1 overflow-x-auto px-1">
        <div role="tablist" className="flex min-w-max gap-1 border-b">
          {TABS.map((t, i) => (
            <button key={t.id} ref={(el) => { tabRefs.current[t.id] = el; }} type="button" role="tab" id={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
              onClick={() => selectTab(t.id)} onKeyDown={(e) => onTabKey(e, i)}
              className={cn("relative inline-flex h-10 items-center gap-1.5 px-3 text-[13px] font-medium transition-colors duration-150", tab === t.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              <t.icon className="size-3.5" />{t.label}{locked(t.id) && <Lock className="size-3 opacity-60" aria-label="Business plan" />}
              {tab === t.id && <span className="motion-fade absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" />}
            </button>
          ))}
        </div>
      </nav>

      <p className="text-xs text-muted-foreground">
        <b className="font-medium text-foreground">{report.period.label}</b> · {report.period.fromIso} → {report.period.toIso}
        {report.period.compare !== "none" && <> · compared with the {report.period.compareLabel}</>}
        {pending && <span className="ms-2 inline-flex items-center gap-1 text-primary"><span className="size-1.5 animate-pulse rounded-full bg-primary" /> Updating…</span>}
      </p>
      {(report.fx.unconverted.length > 0 || report.totals.truncated) && (
        <div className="space-y-1.5">
          {report.fx.unconverted.length > 0 && <Note tone="warn">No exchange rate was available for {report.fx.unconverted.join(", ")}. Those amounts are left out of converted totals rather than guessed; counts still include them.</Note>}
          {report.totals.truncated && <Note tone="warn">Analytics covers your {report.totals.quotes.toLocaleString("en")} most recent quotations.</Note>}
        </div>
      )}

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} key={tab} className={cn("motion-rise transition-opacity duration-200", pending && "pointer-events-none opacity-60")}>
        {tab === "performance" && <PerformanceTab report={report} />}
        {tab === "sales" && <SalesTab report={report} members={members} />}
        {tab === "destinations" && <DestinationsTab report={report} />}
        {tab === "profit" && <ProfitTab report={report} />}
        {tab === "customers" && <CustomersTab report={report} />}
        {tab === "forecast" && <ForecastTab report={report} />}
        {tab === "simulator" && <SimulatorTab report={report} saved={scenarios} synced={scenariosSynced} />}
      </div>

      <section aria-label="AI business analyst" className="rounded-xl border bg-gradient-to-br from-[#7c6cf0]/[0.06] to-transparent p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-[14px] font-semibold"><Sparkles className="size-4 text-[#7c6cf0]" /> AI business analyst</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Answers from the same figures you see here, within your permissions. It explains the numbers behind each conclusion and never changes your data.</p>
          </div>
          {!report.access.ai && <a href="/dashboard/billing" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Lock className="size-3" /> {report.access.aiUpsell ? "Included in the Business plan" : "Turn on the AI assistant in Extensions"}</a>}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUESTIONS.map((q) => (
            <button key={q} type="button" disabled={!report.access.ai} onClick={() => ask(q)} className="rounded-full border bg-card px-3 py-1.5 text-xs transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-[#7c6cf0]/50 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:hover:translate-y-0">
              {q}
            </button>
          ))}
        </div>
      </section>
      <p className="flex items-center gap-1 pb-2 text-[11px] text-muted-foreground"><BarChart3 className="size-3" /> Generated {new Date(report.generatedAt).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" })}. No figures are estimated unless clearly labelled as a forecast.</p>
    </div>
  );
}
