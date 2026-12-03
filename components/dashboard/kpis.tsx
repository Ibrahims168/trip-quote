"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Info, Lock, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import type { KpiData } from "@/lib/dashboard/metrics";
import { MoneyBreakdown, Sparkline, Tooltip, UnconvertedChip, useTween } from "./primitives";

function fmt(k: KpiData, v: number | null, currency: string) {
  if (v === null || !Number.isFinite(v)) return "—";
  if (k.format === "money") return formatMoney(v, currency);
  if (k.format === "percent") return `${v.toFixed(v < 10 && v % 1 ? 1 : 0)}%`;
  return Math.round(v).toLocaleString();
}

/** Spans in a 12-column grid so 7 → 4 + 3 and 6 → 3 + 3, without empty cells. */
function spanFor(i: number, n: number) {
  if (n === 7) return i < 4 ? "@3xl:col-span-3" : "@3xl:col-span-4";
  if (n === 6) return "@3xl:col-span-4";
  return "@3xl:col-span-3";
}

export function KpiGrid({ kpis, currency, fxDate, buckets, rangeLabel, pending }: { kpis: KpiData[]; currency: string; fxDate: string | null; buckets: string[]; rangeLabel: string; pending: boolean }) {
  // Profit is left out entirely for people who may not see it (no locked teaser tile).
  const shown = kpis.filter((k) => !k.restricted);
  return (
    <section aria-label={`Business overview · ${rangeLabel}`} className="@container">
      <div className={cn("grid grid-cols-12 gap-px overflow-hidden rounded-xl border bg-border transition-opacity duration-200", pending && "opacity-60")} aria-busy={pending || undefined}>
        {shown.map((k, i) => (
          <div key={k.id} className={cn("col-span-6", spanFor(i, shown.length), shown.length % 2 === 1 && i === shown.length - 1 && "col-span-12")}>
            <KpiCell k={k} currency={currency} fxDate={fxDate} buckets={buckets} rangeLabel={rangeLabel} />
          </div>
        ))}
      </div>
    </section>
  );
}

function KpiCell({ k, currency, fxDate, buckets, rangeLabel }: { k: KpiData; currency: string; fxDate: string | null; buckets: string[]; rangeLabel: string }) {
  const tweened = useTween(k.value ?? 0);
  const [hover, setHover] = useState<number | null>(null);
  const empty = k.value === null;
  const up = k.change !== null && k.change > 0.5, down = k.change !== null && k.change < -0.5;
  // For "pending responses" a rising number isn't good news — keep its trend neutral.
  const tone = k.id === "pending" ? "neutral" : up ? "up" : down ? "down" : "neutral";
  const bucketLabel = (i: number) => new Date(buckets[i]!).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const pointVal = hover !== null ? k.series[hover] ?? null : null;

  if (k.restricted) {
    return (
      <div className="flex h-full flex-col bg-card p-[var(--pad)]">
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><Lock className="size-3" /> {k.label}</p>
        <p className="mt-2 text-[22px] leading-none font-semibold tracking-tight text-muted-foreground/50">••••</p>
        <p className="mt-auto pt-3 text-[11.5px] text-muted-foreground">{k.sub}</p>
      </div>
    );
  }

  const tooltip = (
    <div>
      <p className="font-medium">{k.label} · {rangeLabel}</p>
      <p className="mt-0.5 text-muted-foreground">{k.hint}</p>
      {k.previous !== null && k.id !== "pending" && k.id !== "pipeline" && <p className="mt-1.5 tabular-nums">Previous period: <b>{fmt(k, k.previous, currency)}</b></p>}
      {k.previous !== null && (k.id === "pending" || k.id === "pipeline") && <p className="mt-1.5 tabular-nums">At the start of the period: <b>{fmt(k, k.previous, currency)}</b></p>}
      {k.money && <MoneyBreakdown sum={k.money} currency={currency} fxDate={fxDate} />}
    </div>
  );

  return (
    <Link href={k.href} className="group relative flex h-full flex-col bg-card p-[var(--pad)] transition-colors hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
      <div className="flex items-center gap-1.5">
        <p className="truncate text-[12.5px] text-muted-foreground">{k.label}{k.id === "profit" && <Lock className="ms-1 inline size-3 align-[-1px]" aria-label="Private" />}</p>
        <Tooltip content={tooltip}>
          <span tabIndex={0} role="button" aria-label={`About ${k.label}`} onClick={(e) => e.preventDefault()} className="grid size-4 place-items-center rounded-full text-muted-foreground/60 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <Info className="size-3" />
          </span>
        </Tooltip>
      </div>
      <div className="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="truncate text-[22px] leading-tight font-semibold tracking-tight tabular-nums">
          {k.money?.converted && !empty && <span className="me-0.5 text-[15px] font-normal text-muted-foreground" title="Includes converted amounts">≈</span>}
          {empty ? "—" : fmt(k, tweened, currency)}
        </p>
        {k.change !== null && Number.isFinite(k.change) && (
          <span className={cn(
            "inline-flex items-center gap-0.5 rounded-md px-1 py-px text-[11px] font-medium tabular-nums",
            tone === "up" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : tone === "down" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300" : "bg-muted text-muted-foreground",
          )} aria-label={`${up ? "Up" : down ? "Down" : "Unchanged"} ${Math.abs(k.change).toFixed(0)}${k.format === "percent" ? " points" : " percent"} versus the previous period`}>
            {up ? <ArrowUpRight className="size-3" /> : down ? <ArrowDownRight className="size-3" /> : <Minus className="size-3" />}
            {Math.abs(k.change).toFixed(0)}{k.format === "percent" ? " pts" : "%"}
          </span>
        )}
      </div>
      {k.money && <UnconvertedChip sum={k.money} />}
      <div
        className="relative mt-2 h-7"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const n = k.series.length;
          if (n < 2) return;
          setHover(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <Sparkline data={k.series} className="h-full w-full" tone={tone} label={`${k.label} trend over ${rangeLabel.toLowerCase()}`} />
        {hover !== null && k.series.length > 1 && <span className="pointer-events-none absolute inset-y-0 w-px bg-foreground/25" style={{ left: `${(hover / (k.series.length - 1)) * 100}%` }} aria-hidden />}
      </div>
      <p className="mt-1.5 truncate text-[11.5px] text-muted-foreground tabular-nums">
        {hover !== null ? <><span className="font-medium text-foreground">{fmt(k, pointVal, currency)}</span> · from {bucketLabel(hover)}</> : k.sub}
      </p>
    </Link>
  );
}
