"use client";
/**
 * Analytics chart kit — hand-built SVG (no chart dependency). Every chart:
 * one y-axis, recessive hairline grid, 2px lines / ≤24px bars with rounded
 * data ends, hover/focus tooltip, a "View as table" alternative, and the
 * validated palette tokens from `.viz` in globals.css (light + dark).
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Table2 } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

export type Fmt = "money" | "count" | "percent" | "days";

export function fmt(v: number | null | undefined, f: Fmt, currency: string, compact = false): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (f === "percent") return `${v.toFixed(v !== 0 && Math.abs(v) < 10 ? 1 : 0)}%`;
  if (f === "days") return v < 1 ? `${Math.max(1, Math.round(v * 24))}h` : `${v < 10 ? v.toFixed(1) : Math.round(v)}d`;
  if (f === "count") return compact && Math.abs(v) >= 10_000 ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v) : Math.round(v).toLocaleString("en");
  if (compact && Math.abs(v) >= 10_000) {
    try { return new Intl.NumberFormat("en", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }).format(v); } catch { /* fall through */ }
  }
  return formatMoney(v, currency);
}

export function niceMax(v: number) {
  if (v <= 0) return 1;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * step >= v) return m * step;
  return 10 * step;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Toggle between the chart and an accessible table of the same numbers. */
export function ChartFrame({ table, children, className, legend }: { table: React.ReactNode; children: React.ReactNode; className?: string; legend?: React.ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className={cn("viz", className)}>
      <div className="mb-1 flex min-h-6 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-muted-foreground">{legend}</div>
        <button type="button" onClick={() => setAsTable(!asTable)} aria-pressed={asTable} className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          <Table2 className="size-3" /> {asTable ? "View as chart" : "View as table"}
        </button>
      </div>
      {asTable ? <div className="motion-fade scroll-thin max-h-[360px] overflow-auto rounded-lg border">{table}</div> : <div className="motion-fade">{children}</div>}
    </div>
  );
}

export function LegendKey({ color, label, dashed }: { color: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="14" height="8" aria-hidden><line x1="0" y1="4" x2="14" y2="4" stroke={color} strokeWidth="2" strokeLinecap="round" strokeDasharray={dashed ? "3 3" : undefined} /></svg>
      {label}
    </span>
  );
}

// ── Trend (line/area) ───────────────────────────────────────────────
export interface TrendPoint { label: string; value: number | null; compare?: number | null }

export function TrendChart({ data, format, currency, height = 240, compareLabel, seriesLabel, area = true, onSelect, selected }: {
  data: TrendPoint[]; format: Fmt; currency: string; height?: number; compareLabel?: string; seriesLabel: string; area?: boolean;
  onSelect?: (index: number) => void; selected?: number | null;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const gid = useId().replace(/:/g, "");
  const hasCmp = data.some((d) => d.compare != null);
  const padL = 52, padR = 12, padT = 12, padB = 26;
  const W = Math.max(240, width), H = height;
  const pw = W - padL - padR, ph = H - padT - padB;
  const vals = data.flatMap((d) => [d.value, hasCmp ? d.compare : null]).filter((v): v is number => v != null && Number.isFinite(v));
  const minV = Math.min(0, ...vals);
  const max = niceMax(Math.max(...vals, format === "percent" ? 10 : 1));
  const x = (i: number) => padL + (data.length <= 1 ? pw / 2 : (i / (data.length - 1)) * pw);
  const y = (v: number) => padT + ph - ((v - minV) / (max - minV || 1)) * ph;
  const path = (k: "value" | "compare") => {
    let d = "", pen = false;
    data.forEach((p, i) => { const v = p[k]; if (v == null || !Number.isFinite(v)) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const line = path("value");
  const firstIdx = data.findIndex((p) => p.value != null), lastIdx = data.length - 1 - [...data].reverse().findIndex((p) => p.value != null);
  const areaPath = area && line && firstIdx >= 0 ? `${line}L${x(lastIdx).toFixed(1)},${y(Math.max(0, minV))}L${x(firstIdx).toFixed(1)},${y(Math.max(0, minV))}Z` : "";
  const ticks = [minV, minV + (max - minV) / 2, max];
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(pw / 64))));
  const h = hover ?? null;
  const key = data.map((d) => d.value).join(",");

  const table = (
    <table className="w-full text-xs">
      <thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="px-3 py-1.5 font-medium">Period</th><th className="px-3 py-1.5 text-right font-medium">{seriesLabel}</th>{hasCmp && <th className="px-3 py-1.5 text-right font-medium">{compareLabel}</th>}</tr></thead>
      <tbody className="divide-y">{data.map((d, i) => <tr key={i}><td className="px-3 py-1.5">{d.label}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(d.value, format, currency)}</td>{hasCmp && <td className="px-3 py-1.5 text-right tabular-nums">{fmt(d.compare, format, currency)}</td>}</tr>)}</tbody>
    </table>
  );

  return (
    <ChartFrame table={table} legend={hasCmp ? <><LegendKey color="var(--viz-1)" label={seriesLabel} /><LegendKey color="var(--viz-cmp)" label={compareLabel ?? "Comparison"} dashed /></> : null}>
      <div ref={ref} className="relative">
        <svg width={W} height={H} role="img" aria-label={`${seriesLabel} over time`} className="block overflow-visible"
          onMouseLeave={() => setHover(null)}
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = e.clientX - r.left;
            const i = data.length <= 1 ? 0 : Math.round(((px - padL) / pw) * (data.length - 1));
            setHover(Math.max(0, Math.min(data.length - 1, i)));
          }}
          onClick={() => { if (onSelect && h !== null) onSelect(h); }}
          style={{ cursor: onSelect ? "pointer" : undefined }}>
          <defs><linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--viz-1)" stopOpacity="0.16" /><stop offset="100%" stopColor="var(--viz-1)" stopOpacity="0.01" /></linearGradient></defs>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth="1" />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize="10.5" fill="var(--viz-axis)" className="tabular-nums">{fmt(t, format, currency, true)}</text>
            </g>
          ))}
          {data.map((d, i) => (i % every === 0 || i === data.length - 1) && (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} fontSize="10.5" fill="var(--viz-axis)">{d.label}</text>
          ))}
          {selected != null && <rect x={x(selected) - Math.max(6, pw / data.length / 2)} y={padT} width={Math.max(12, pw / data.length)} height={ph} fill="var(--viz-1)" opacity="0.08" rx="4" />}
          {hasCmp && <path key={`c${key}`} d={path("compare")} fill="none" stroke="var(--viz-cmp)" strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" strokeLinejoin="round" />}
          {areaPath && <path key={`a${key}`} d={areaPath} fill={`url(#g${gid})`} className="motion-fade" />}
          <path key={`l${key}`} d={line} fill="none" stroke="var(--viz-1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="viz-line" pathLength={2000} />
          {h !== null && (
            <g pointerEvents="none">
              <line x1={x(h)} x2={x(h)} y1={padT} y2={padT + ph} stroke="var(--viz-axis)" strokeOpacity="0.35" strokeWidth="1" />
              {data[h]!.compare != null && <circle cx={x(h)} cy={y(data[h]!.compare!)} r="4" fill="var(--viz-cmp)" stroke="var(--card)" strokeWidth="2" />}
              {data[h]!.value != null && <circle cx={x(h)} cy={y(data[h]!.value!)} r="4.5" fill="var(--viz-1)" stroke="var(--card)" strokeWidth="2" />}
            </g>
          )}
        </svg>
        {h !== null && (
          <div className="pointer-events-none absolute top-1 z-10 min-w-[150px] rounded-lg border bg-card px-3 py-2 text-xs shadow-[0_12px_32px_-12px_rgba(0,0,0,0.35)] motion-panel" style={{ left: Math.min(Math.max(0, x(h) + 12), W - 170) }}>
            <p className="mb-1 font-medium">{data[h]!.label}</p>
            <p className="flex justify-between gap-4"><span className="flex items-center gap-1.5 text-muted-foreground"><span className="h-0.5 w-3 rounded bg-[var(--viz-1)]" />{seriesLabel}</span><span className="font-semibold tabular-nums">{fmt(data[h]!.value, format, currency)}</span></p>
            {hasCmp && <p className="flex justify-between gap-4"><span className="flex items-center gap-1.5 text-muted-foreground"><span className="h-0.5 w-3 rounded bg-[var(--viz-cmp)]" />{compareLabel}</span><span className="tabular-nums">{fmt(data[h]!.compare, format, currency)}</span></p>}
            {onSelect && <p className="mt-1 text-[10.5px] text-muted-foreground">Click to see the quotations</p>}
          </div>
        )}
      </div>
    </ChartFrame>
  );
}

// ── Horizontal bar ranking ──────────────────────────────────────────
export interface BarRow { key: string; label: string; value: number | null; sub?: string; tone?: "default" | "muted" | "negative" }

export function BarRanking({ rows, format, currency, onSelect, selected, valueLabel, max: maxProp }: {
  rows: BarRow[]; format: Fmt; currency: string; onSelect?: (key: string) => void; selected?: string | null; valueLabel: string; max?: number;
}) {
  const max = maxProp ?? Math.max(1e-9, ...rows.map((r) => Math.abs(r.value ?? 0)));
  const table = (
    <table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="px-3 py-1.5 font-medium">Name</th><th className="px-3 py-1.5 text-right font-medium">{valueLabel}</th></tr></thead>
      <tbody className="divide-y">{rows.map((r) => <tr key={r.key}><td className="px-3 py-1.5">{r.label}{r.sub ? <span className="text-muted-foreground"> · {r.sub}</span> : null}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(r.value, format, currency)}</td></tr>)}</tbody></table>
  );
  return (
    <ChartFrame table={table}>
      <ul className="motion-stagger space-y-0.5">
        {rows.map((r, i) => {
          const w = r.value == null ? 0 : (Math.abs(r.value) / max) * 100;
          const Tag = onSelect ? "button" : "div";
          return (
            <li key={r.key} style={{ "--i": i } as React.CSSProperties}>
              <Tag {...(onSelect ? { type: "button" as const, onClick: () => onSelect(r.key), "aria-pressed": selected === r.key } : {})} className={cn("group grid w-full grid-cols-[minmax(90px,34%)_1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 text-start", onSelect && "transition-colors hover:bg-muted/60", selected === r.key && "bg-muted")}>
                <span className="min-w-0"><span className="block truncate text-[12.5px] font-medium">{r.label}</span>{r.sub && <span className="block truncate text-[11px] text-muted-foreground">{r.sub}</span>}</span>
                <span className="relative h-3 rounded-[3px]" aria-hidden>
                  <span className={cn("viz-bar-x absolute inset-y-0 start-0 rounded-e-[4px]", r.tone === "negative" ? "bg-[var(--viz-2)]" : r.tone === "muted" ? "bg-[var(--viz-cmp)]" : "bg-[var(--viz-1)]", "transition-opacity group-hover:opacity-85")} style={{ width: `${Math.max(w ? 1.5 : 0, w)}%` }} />
                </span>
                <span className="text-end text-[12.5px] font-semibold tabular-nums">{fmt(r.value, format, currency, true)}</span>
              </Tag>
            </li>
          );
        })}
      </ul>
    </ChartFrame>
  );
}

// ── Columns (one or two series, grouped) ────────────────────────────
export function Columns({ data, series, format, currency, height = 200 }: {
  data: { label: string; values: number[] }[]; series: { label: string; color: string }[]; format: Fmt; currency: string; height?: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 40, padB = 22, padT = 8, W = Math.max(240, width), H = height;
  const pw = W - padL - 8, ph = H - padT - padB;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => d.values)));
  const band = pw / Math.max(1, data.length);
  const bw = Math.min(24, Math.max(4, (band - 8) / series.length - 2));
  const y = (v: number) => padT + ph - (v / max) * ph;
  const table = (
    <table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="px-3 py-1.5 font-medium">Period</th>{series.map((s) => <th key={s.label} className="px-3 py-1.5 text-right font-medium">{s.label}</th>)}</tr></thead>
      <tbody className="divide-y">{data.map((d) => <tr key={d.label}><td className="px-3 py-1.5">{d.label}</td>{d.values.map((v, i) => <td key={i} className="px-3 py-1.5 text-right tabular-nums">{fmt(v, format, currency)}</td>)}</tr>)}</tbody></table>
  );
  return (
    <ChartFrame table={table} legend={series.length > 1 ? series.map((s) => <span key={s.label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: s.color }} />{s.label}</span>) : null}>
      <div ref={ref} className="relative">
        <svg width={W} height={H} role="img" aria-label={series.map((s) => s.label).join(" and ")} className="block" onMouseLeave={() => setHover(null)}>
          {[0, max / 2, max].map((t, i) => <g key={i}><line x1={padL} x2={W - 8} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" /><text x={padL - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize="10.5" fill="var(--viz-axis)">{fmt(t, format, currency, true)}</text></g>)}
          {data.map((d, i) => {
            const cx = padL + band * i + band / 2;
            const groupW = series.length * (bw + 2) - 2;
            return (
              <g key={d.label} onMouseEnter={() => setHover(i)}>
                <rect x={padL + band * i} y={padT} width={band} height={ph} fill="transparent" />
                {hover === i && <rect x={padL + band * i + 2} y={padT} width={band - 4} height={ph} rx="4" fill="var(--viz-1)" opacity="0.06" />}
                {d.values.map((v, k) => {
                  const h = (v / max) * ph;
                  const x0 = cx - groupW / 2 + k * (bw + 2);
                  return v > 0 ? <path key={k} className="viz-bar-y" style={{ animationDelay: `${i * 18}ms` }} d={`M${x0},${y(0)}V${y(0) - h + Math.min(4, h)}Q${x0},${y(0) - h} ${x0 + Math.min(4, bw / 2)},${y(0) - h}H${x0 + bw - Math.min(4, bw / 2)}Q${x0 + bw},${y(0) - h} ${x0 + bw},${y(0) - h + Math.min(4, h)}V${y(0)}Z`} fill={series[k]!.color} /> : null;
                })}
                {(data.length <= 12 || i % 2 === 0) && <text x={cx} y={H - 6} textAnchor="middle" fontSize="10.5" fill="var(--viz-axis)">{d.label}</text>}
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-0 z-10 rounded-lg border bg-card px-3 py-2 text-xs shadow-lg motion-panel" style={{ left: Math.min(padL + band * hover + band, W - 150) }}>
            <p className="mb-1 font-medium">{data[hover]!.label}</p>
            {series.map((s, k) => <p key={s.label} className="flex justify-between gap-4"><span className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2 rounded-sm" style={{ background: s.color }} />{s.label}</span><span className="font-semibold tabular-nums">{fmt(data[hover]!.values[k], format, currency)}</span></p>)}
          </div>
        )}
      </div>
    </ChartFrame>
  );
}

// ── Heatmap (rows × 12 months, sequential blue) ─────────────────────
const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function MonthHeatmap({ rows, unit }: { rows: { label: string; values: number[] }[]; unit: string }) {
  const max = Math.max(1, ...rows.flatMap((r) => r.values));
  const step = (v: number) => (v <= 0 ? 0 : Math.min(6, 1 + Math.floor((v / max) * 5.999)));
  const table = (
    <table className="w-full text-xs"><thead className="sticky top-0 bg-card text-muted-foreground"><tr><th className="px-2 py-1.5 text-left font-medium">Destination</th>{MONTHS_LONG.map((m) => <th key={m} className="px-1 py-1.5 text-right font-medium">{m.slice(0, 3)}</th>)}</tr></thead>
      <tbody className="divide-y">{rows.map((r) => <tr key={r.label}><td className="px-2 py-1.5">{r.label}</td>{r.values.map((v, i) => <td key={i} className="px-1 py-1.5 text-right tabular-nums">{v || ""}</td>)}</tr>)}</tbody></table>
  );
  return (
    <ChartFrame table={table} legend={<span className="inline-flex items-center gap-1.5">Fewer {[1, 2, 3, 4, 5, 6].map((s) => <span key={s} className="size-2.5 rounded-[2px]" style={{ background: `var(--viz-seq-${s})` }} />)} More {unit}</span>}>
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full border-separate border-spacing-[2px] text-[11px]">
          <thead><tr><th className="w-[30%]" />{MONTHS.map((m, i) => <th key={i} className="font-normal text-muted-foreground" title={MONTHS_LONG[i]}>{m}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="truncate pe-2 text-[12px] font-medium">{r.label}</td>
                {r.values.map((v, i) => (
                  <td key={i} title={`${r.label} · ${MONTHS_LONG[i]}: ${v} ${unit}`} className="h-6 min-w-5 rounded-[3px] transition-transform hover:scale-110 motion-reduce:hover:scale-100" style={{ background: step(v) ? `var(--viz-seq-${step(v)})` : "var(--viz-grid)" }}>
                    <span className="sr-only">{v}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartFrame>
  );
}

// ── Funnel ──────────────────────────────────────────────────────────
export function Funnel({ stages }: { stages: { label: string; count: number; pctOfFirst: number | null; pctOfPrev: number | null }[] }) {
  const max = Math.max(1, stages[0]?.count ?? 1);
  const table = (
    <table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="px-3 py-1.5 font-medium">Stage</th><th className="px-3 py-1.5 text-right font-medium">Quotations</th><th className="px-3 py-1.5 text-right font-medium">Of first</th><th className="px-3 py-1.5 text-right font-medium">Step conversion</th></tr></thead>
      <tbody className="divide-y">{stages.map((s) => <tr key={s.label}><td className="px-3 py-1.5">{s.label}</td><td className="px-3 py-1.5 text-right tabular-nums">{s.count}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(s.pctOfFirst, "percent", "")}</td><td className="px-3 py-1.5 text-right tabular-nums">{fmt(s.pctOfPrev, "percent", "")}</td></tr>)}</tbody></table>
  );
  return (
    <ChartFrame table={table}>
      <ol className="space-y-1">
        {stages.map((s, i) => (
          <li key={s.label}>
            {i > 0 && <p className="ms-[96px] py-0.5 text-[10.5px] text-muted-foreground tabular-nums">↓ {fmt(s.pctOfPrev, "percent", "")} continue</p>}
            <div className="grid grid-cols-[88px_1fr] items-center gap-2">
              <span className="text-[12.5px] text-muted-foreground">{s.label}</span>
              <div className="relative flex h-9 items-center justify-center">
                <span className="viz-bar-x absolute inset-y-0 rounded-[5px] bg-[var(--viz-1)]" style={{ insetInlineStart: `${(100 - (s.count / max) * 100) / 2}%`, width: `${Math.max(s.count ? 2 : 0, (s.count / max) * 100)}%`, opacity: 1 - i * 0.12, animationDelay: `${i * 60}ms` }} />
                <span className="relative rounded bg-card/90 px-1.5 text-[12px] font-semibold tabular-nums shadow-sm">{s.count} <span className="font-normal text-muted-foreground">· {fmt(s.pctOfFirst, "percent", "")}</span></span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </ChartFrame>
  );
}

// ── Destination map (equirectangular, stylised continents) ──────────
const LAND: number[][][] = [
  [[-168, 66], [-140, 70], [-95, 72], [-80, 63], [-60, 55], [-52, 47], [-67, 44], [-76, 35], [-81, 25], [-97, 26], [-97, 20], [-87, 21], [-83, 10], [-78, 8], [-92, 15], [-105, 20], [-112, 30], [-117, 33], [-124, 40], [-124, 48], [-135, 57], [-150, 59], [-165, 62]],
  [[-50, 82], [-25, 83], [-20, 70], [-42, 60], [-52, 65], [-58, 76]],
  [[-78, 8], [-60, 10], [-50, 0], [-35, -6], [-40, -22], [-48, -28], [-58, -38], [-65, -55], [-72, -50], [-73, -38], [-71, -18], [-81, -5], [-80, 1]],
  [[-10, 36], [-9, 43], [-2, 44], [-5, 48], [2, 51], [8, 54], [10, 57], [5, 62], [14, 68], [25, 71], [40, 68], [45, 60], [40, 45], [28, 41], [26, 38], [22, 37], [15, 38], [12, 44], [3, 42]],
  [[-17, 15], [-17, 21], [-10, 30], [-6, 36], [10, 37], [20, 32], [32, 31], [35, 28], [43, 12], [51, 12], [41, -2], [40, -15], [35, -25], [20, -35], [17, -29], [12, -17], [13, -6], [9, 4], [-8, 5], [-15, 10]],
  [[26, 41], [36, 36], [35, 32], [43, 13], [52, 16], [58, 22], [56, 26], [62, 25], [67, 24], [73, 20], [77, 8], [80, 15], [88, 22], [92, 22], [98, 16], [100, 5], [104, 1], [104, 10], [109, 12], [108, 21], [117, 24], [122, 30], [121, 40], [127, 39], [129, 35], [130, 43], [141, 47], [141, 53], [156, 51], [163, 60], [180, 66], [180, 70], [140, 72], [110, 77], [80, 73], [60, 70], [45, 68], [40, 68], [45, 60], [40, 45], [28, 41]],
  [[130, 31], [135, 34], [140, 35], [142, 40], [141, 45], [145, 44], [140, 38], [132, 34]],
  [[109, 1], [117, 7], [119, 5], [116, -4], [110, -3]],
  [[95, 5], [106, -6], [104, -5], [98, 2]],
  [[114, -22], [122, -18], [130, -12], [137, -12], [142, -11], [146, -19], [153, -26], [150, -37], [141, -38], [131, -31], [115, -34]],
  [[172, -34], [178, -38], [174, -41], [167, -46], [171, -42]],
  [[-5, 50], [1, 51], [0, 53], [-2, 56], [-5, 58], [-6, 55], [-3, 54]],
  [[44, -25], [47, -25], [50, -15], [49, -12], [44, -17]],
  [[-24, 65], [-14, 66], [-14, 64], [-22, 63]],
];

export interface MapPoint { key: string; label: string; lat: number; lng: number; value: number; sub: string }

export function DestinationMap({ points, selected, onSelect, metricLabel }: { points: MapPoint[]; selected?: string | null; onSelect?: (key: string) => void; metricLabel: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<MapPoint | null>(null);
  const W = Math.max(280, width), H = Math.round(W * 0.46);
  const px = (lng: number) => ((lng + 180) / 360) * W;
  const py = (lat: number) => ((84 - lat) / (84 + 58)) * H;
  const max = Math.max(1e-9, ...points.map((p) => p.value));
  const r = (v: number) => 4 + Math.sqrt(Math.max(0, v) / max) * Math.min(26, W / 32);
  const land = useMemo(() => LAND.map((poly) => `M${poly.map(([lng, lat]) => `${px(lng!).toFixed(1)},${py(lat!).toFixed(1)}`).join("L")}Z`), [W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  const sorted = [...points].sort((a, b) => b.value - a.value);
  return (
    <div ref={ref} className="viz relative">
      <svg width={W} height={H} role="img" aria-label={`Map of destinations sized by ${metricLabel}`} className="block">
        {[-60, -30, 0, 30, 60].map((lat) => <line key={lat} x1={0} x2={W} y1={py(lat)} y2={py(lat)} stroke="var(--viz-grid)" />)}
        {land.map((d, i) => <path key={i} d={d} fill="var(--viz-grid)" stroke="var(--viz-grid)" strokeWidth="1" strokeLinejoin="round" />)}
        {sorted.map((p, i) => (
          <g key={p.key} className="motion-fade" style={{ animationDelay: `${i * 25}ms` }}>
            <circle cx={px(p.lng)} cy={py(p.lat)} r={r(p.value)} fill="var(--viz-1)" fillOpacity={selected && selected !== p.key ? 0.25 : 0.55} stroke="var(--card)" strokeWidth="2"
              tabIndex={0} role="button" aria-label={`${p.label}: ${p.sub}`} style={{ cursor: onSelect ? "pointer" : undefined }}
              onMouseEnter={() => setHover(p)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(p)} onBlur={() => setHover(null)}
              onClick={() => onSelect?.(p.key)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(p.key); } }} />
            {(i < 5 || selected === p.key) && <text x={px(p.lng)} y={py(p.lat) - r(p.value) - 4} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="var(--foreground)" pointerEvents="none">{p.label}</text>}
          </g>
        ))}
      </svg>
      {hover && (
        <div className="pointer-events-none absolute z-10 rounded-lg border bg-card px-3 py-2 text-xs shadow-lg motion-panel" style={{ left: Math.min(px(hover.lng) + 10, W - 180), top: Math.max(0, py(hover.lat) - 50) }}>
          <p className="font-medium">{hover.label}</p><p className="text-muted-foreground">{hover.sub}</p>
        </div>
      )}
    </div>
  );
}

/** Thin progress meter on a lighter step of the same hue. */
export function Meter({ value, tone = "default", label }: { value: number | null; tone?: "default" | "good" | "warn" | "bad"; label: string }) {
  const c = tone === "good" ? "bg-emerald-500" : tone === "warn" ? "bg-amber-500" : tone === "bad" ? "bg-rose-500" : "bg-[var(--viz-1)]";
  return (
    <span className="viz block h-1.5 overflow-hidden rounded-full bg-[var(--viz-grid)]" role="meter" aria-label={label} aria-valuenow={value ?? 0} aria-valuemin={0} aria-valuemax={100}>
      <span className={cn("viz-bar-x block h-full rounded-full", c)} style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} />
    </span>
  );
}
