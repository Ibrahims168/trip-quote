"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bookmark, RotateCcw, Trash2, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { saveScenarios } from "@/app/dashboard/analytics/actions";
import { marginFromMarkup, normalizeScenarios, sanitize, simulate, type SavedScenario, type SimInput } from "@/lib/analytics/simulator";
import type { AnalyticsReport } from "@/lib/analytics/report";
import { useTween } from "@/components/dashboard/primitives";
import { fmt } from "./charts";
import { Note, Panel, Seg } from "./ui";

const KEY = "tq-sim-scenarios";

type Field = { key: keyof SimInput; label: string; min: number; max: number; step: number; unit: "money" | "pct" | "count" };

export function SimulatorTab({ report, saved, synced }: { report: AnalyticsReport; saved: SavedScenario[] | null; synced: boolean }) {
  const base = report.simulator;
  const { currency } = report;
  const [input, setInput] = useState<SimInput>(base.input);
  const [scenarios, setScenarios] = useState<SavedScenario[]>(saved ?? []);
  const [name, setName] = useState("");
  const [store, setStore] = useState<"account" | "device">(synced ? "account" : "device");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (saved) return;
    try { const raw = window.localStorage.getItem(KEY); if (raw) setScenarios(normalizeScenarios(JSON.parse(raw))); } catch { /* ignore */ }
  }, [saved]);

  const persist = (next: SavedScenario[]) => {
    setScenarios(next);
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => { try { const r = await saveScenarios(next); setStore(r.ok ? "account" : "device"); } catch { setStore("device"); } }, 400);
  };

  const result = useMemo(() => simulate(input), [input]);
  const baseResult = useMemo(() => simulate(base.input), [base.input]);
  const set = <K extends keyof SimInput>(k: K, v: SimInput[K]) => setInput((p) => sanitize({ ...p, [k]: v }));

  const fields: Field[] = [
    { key: "volume", label: "Quotations sent per month", min: 0, max: Math.max(100, base.input.volume * 3), step: 1, unit: "count" },
    { key: "conversion", label: "Conversion rate", min: 0, max: 100, step: 0.5, unit: "pct" },
    { key: "avgValue", label: "Average accepted value", min: 0, max: Math.max(10_000, base.input.avgValue * 3), step: 50, unit: "money" },
    ...(input.marginMode === "direct"
      ? [{ key: "margin" as const, label: "Gross profit margin", min: 0, max: 60, step: 0.5, unit: "pct" as const }]
      : [{ key: "markup" as const, label: "Markup on cost", min: 0, max: 100, step: 0.5, unit: "pct" as const }, { key: "discount" as const, label: "Average discount", min: 0, max: 40, step: 0.5, unit: "pct" as const }]),
    { key: "opex", label: "Monthly operating expenses", min: 0, max: Math.max(50_000, input.opex * 2), step: 100, unit: "money" },
  ];

  const save = () => {
    const n = name.trim() || `Scenario ${scenarios.length + 1}`;
    if (scenarios.length >= 12) { toast.error("You can keep up to 12 scenarios — delete one first."); return; }
    persist([...scenarios, { id: crypto.randomUUID().slice(0, 12), name: n.slice(0, 60), input, savedAt: new Date().toISOString() }]);
    setName("");
    toast.success(`Saved “${n}”`, { description: "Scenarios are plans only — your real records are unchanged." });
  };

  return (
    <div className="space-y-4">
      <Note>The simulator is a planning tool. Nothing here changes quotations, prices or any other record. Starting values come from your recent actuals where available; each field says where its value came from.</Note>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Panel title="Assumptions" subtitle="Drag or type — results update instantly"
          actions={<button type="button" onClick={() => setInput(base.input)} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"><RotateCcw className="size-3" /> Reset to actuals</button>}>
          <div className="mb-3">
            <Seg label="Margin input" value={input.marginMode} onChange={(v) => set("marginMode", v)} options={[{ value: "direct", label: "Set margin" }, { value: "markup", label: "From markup & discount" }]} />
            {input.marginMode === "markup" && <p className="mt-1 text-[11px] text-muted-foreground">Margin = 1 − 1 ÷ ((1 + markup) × (1 − discount)) → <b className="text-foreground">{marginFromMarkup(input.markup, input.discount).toFixed(1)}%</b></p>}
          </div>
          <div className="space-y-4">
            {fields.map((f) => (
              <div key={f.key}>
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor={`sim-${f.key}`} className="text-[13px] font-medium">{f.label}</label>
                  <span className="flex items-center gap-1">
                    <input id={`sim-${f.key}`} type="number" inputMode="decimal" min={f.min} step={f.step} value={input[f.key] as number}
                      onChange={(e) => set(f.key, Number(e.target.value) as never)} className="h-7 w-28 rounded-md border bg-card px-2 text-end text-[13px] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                    <span className="w-8 text-xs text-muted-foreground">{f.unit === "pct" ? "%" : f.unit === "money" ? currency : "/mo"}</span>
                  </span>
                </div>
                <input type="range" aria-label={f.label} min={f.min} max={f.max} step={f.step} value={Math.min(f.max, input[f.key] as number)} onChange={(e) => set(f.key, Number(e.target.value) as never)} className="mt-1.5 w-full accent-[var(--primary)]" />
                {base.notes[f.key] && <p className="text-[11px] text-muted-foreground">{base.notes[f.key]}</p>}
              </div>
            ))}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="Projected results" subtitle="Monthly and annual, from the assumptions">
            <div className="grid grid-cols-2 gap-3">
              <Big label="Monthly sales" value={result.monthlySales} base={baseResult.monthlySales} currency={currency} />
              <Big label="Annual sales" value={result.annualSales} base={baseResult.annualSales} currency={currency} />
              <Big label="Monthly gross profit" value={result.monthlyGrossProfit} base={baseResult.monthlyGrossProfit} currency={currency} />
              <Big label="Annual gross profit" value={result.annualGrossProfit} base={baseResult.annualGrossProfit} currency={currency} />
              <Big label="Monthly operating profit" value={result.monthlyOperatingProfit} base={baseResult.monthlyOperatingProfit} currency={currency} signed />
              <Big label="Annual operating profit" value={result.annualOperatingProfit} base={baseResult.annualOperatingProfit} currency={currency} signed />
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">{result.bookingsPerMonth.toFixed(1)} bookings a month at a {result.effectiveMargin.toFixed(1)}% margin. Differences are vs. your actuals baseline.</p>
          </Panel>
          <Panel title="Break-even targets" subtitle={input.opex > 0 ? `To cover ${fmt(input.opex, "money", currency)} of monthly expenses` : "Enter monthly operating expenses to see break-even"}>
            {input.opex <= 0 ? <p className="text-xs text-muted-foreground">Operating expenses aren&apos;t recorded in TripQuote — add yours above.</p> : result.effectiveMargin <= 0 ? <Note tone="warn">With a margin of 0% or less, no sales volume covers your expenses.</Note> : (
              <dl className="grid grid-cols-2 gap-3 text-[13px]">
                <Target label="Sales needed / month" value={fmt(result.breakEven.sales, "money", currency)} ok={result.monthlySales >= (result.breakEven.sales ?? Infinity)} />
                <Target label="Bookings needed / month" value={result.breakEven.bookings === null ? "—" : result.breakEven.bookings.toFixed(1)} ok={result.bookingsPerMonth >= (result.breakEven.bookings ?? Infinity)} />
                <Target label={`Quotations to send / month (at ${input.conversion}%)`} value={result.breakEven.volume === null ? "—" : Math.ceil(result.breakEven.volume).toString()} ok={input.volume >= (result.breakEven.volume ?? Infinity)} />
                <Target label={`Conversion needed (at ${input.volume}/mo)`} value={result.breakEven.conversion === null ? "—" : `${result.breakEven.conversion.toFixed(1)}%`} ok={input.conversion >= (result.breakEven.conversion ?? Infinity)} />
              </dl>
            )}
          </Panel>
        </div>
      </div>

      <Panel title="Saved scenarios" subtitle={`${scenarios.length} saved · ${store === "account" ? "saved to your account" : "saved on this device"}`}
        actions={<form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex items-center gap-1"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Scenario name" aria-label="Scenario name" className="h-7 w-40 rounded-md border bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring" /><button type="submit" className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background hover:bg-foreground/85"><Bookmark className="size-3" /> Save current</button></form>}>
        {scenarios.length === 0 ? <p className="text-xs text-muted-foreground">Save a few what-ifs (e.g. “Raise markup 5%”, “Hire an agent”) to compare them side by side.</p> : (
          <div className="scroll-thin -mx-4 overflow-x-auto">
            <table className="w-full min-w-[720px] text-[12.5px]">
              <thead className="border-b text-left text-[11.5px] text-muted-foreground">
                <tr><th className="px-4 py-2 font-medium">Scenario</th><th className="px-3 py-2 text-right font-medium">Sent/mo</th><th className="px-3 py-2 text-right font-medium">Conv.</th><th className="px-3 py-2 text-right font-medium">Avg value</th><th className="px-3 py-2 text-right font-medium">Margin</th><th className="px-3 py-2 text-right font-medium">Annual sales</th><th className="px-3 py-2 text-right font-medium">Annual GP</th><th className="px-3 py-2 text-right font-medium">Annual op. profit</th><th className="px-4 py-2" /></tr>
              </thead>
              <tbody className="divide-y">
                {[{ id: "__base", name: "Your actuals (baseline)", input: base.input, savedAt: "" }, ...scenarios].map((s) => {
                  const r = simulate(s.input);
                  return (
                    <tr key={s.id} className={cn(s.id === "__base" && "bg-muted/40")}>
                      <td className="px-4 py-2 font-medium">{s.name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.input.volume}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.input.conversion}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(s.input.avgValue, "money", currency, true)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.effectiveMargin.toFixed(1)}%</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(r.annualSales, "money", currency, true)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt(r.annualGrossProfit, "money", currency, true)}</td>
                      <td className={cn("px-3 py-2 text-right font-medium tabular-nums", r.annualOperatingProfit < 0 && "text-rose-700 dark:text-rose-400")}>{fmt(r.annualOperatingProfit, "money", currency, true)}</td>
                      <td className="px-4 py-2 text-right">
                        <span className="inline-flex gap-0.5">
                          <button type="button" onClick={() => { setInput(s.input); toast.success(`Loaded “${s.name}”`); }} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" title="Load into the simulator" aria-label={`Load ${s.name}`}><Upload className="size-3.5" /></button>
                          {s.id !== "__base" && <button type="button" onClick={() => persist(scenarios.filter((x) => x.id !== s.id))} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-rose-600" title="Delete" aria-label={`Delete ${s.name}`}><Trash2 className="size-3.5" /></button>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

function Big({ label, value, base, currency, signed }: { label: string; value: number; base: number; currency: string; signed?: boolean }) {
  const v = useTween(value, 350);
  const diff = value - base;
  return (
    <div className="rounded-lg bg-muted/50 p-3">
      <p className="text-[11.5px] text-muted-foreground">{label}</p>
      <p className={cn("text-xl font-semibold tracking-tight tabular-nums", signed && value < 0 && "text-rose-700 dark:text-rose-400")}>{fmt(v, "money", currency)}</p>
      {Math.abs(diff) >= 1 && <p className={cn("text-[11px] tabular-nums", diff > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400")}>{diff > 0 ? "+" : ""}{fmt(diff, "money", currency, true)} vs actuals</p>}
    </div>
  );
}

function Target({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-[11.5px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-1.5 text-lg font-semibold tabular-nums">{value}<span className={cn("rounded px-1 text-[10px] font-semibold", ok ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300")}>{ok ? "met" : "not yet"}</span></dd>
    </div>
  );
}
