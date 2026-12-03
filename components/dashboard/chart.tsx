"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { WeekBucket } from "@/lib/insights";
import { HeaderButton, Pills, WidgetCard } from "./frame";

const shortDate = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });

function niceMax(v: number) {
  if (v <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= v) return m * step;
  return 10 * step;
}


export function ActivityChart({ series12, series26, currency }: { series12: WeekBucket[]; series26: WeekBucket[]; currency: string }) {
  const [range, setRange] = useState<"12" | "26">("12");
  const [asTable, setAsTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 640, h: 200 });
  const width = size.w;

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    // The plot fills whatever height the card is given (cards in a row share a height).
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: Math.max(180, Math.min(360, el.clientHeight)) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable]);

  const data = range === "12" ? series12 : series26;
  const totals = useMemo(() => data.reduce((a, b) => ({ created: a.created + b.created, won: a.won + b.won, wonValue: a.wonValue + b.wonValue }), { created: 0, won: 0, wonValue: 0 }), [data]);

  const H = size.h, padL = 28, padR = 16, padB = 24, padT = 8;
  const plotW = Math.max(100, width - padL - padR);
  const plotH = H - padB - padT;
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.created, d.won))));
  const band = plotW / data.length;
  const barW = Math.max(3, Math.min(12, (band - 8) / 2));
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const labelEvery = data.length > 14 ? 4 : 2;


  return (
    <WidgetCard
      title="Weekly activity"
      icon={BarChart3}
      labelledBy="w-chart"
      subtitle={`Created vs. won · last ${range} weeks`}
      className="[--s1:#257de0] [--s2:#00b894] dark:[--s1:#338ced] dark:[--s2:#00a888]"
      bodyClassName="flex flex-col"
      actions={
        <>
          <Pills label="Range" value={range} onChange={(v) => { setRange(v); setHover(null); }} options={[{ value: "12", label: "12w" }, { value: "26", label: "26w" }]} />
          <HeaderButton onClick={() => setAsTable(!asTable)} active={asTable} aria-pressed={asTable} title="Show as table" aria-label="Show as table"><Table2 className="size-3.5" /></HeaderButton>
        </>
      }
    >
      {/* Legend with totals (identity never by color alone) */}
      <div className="flex flex-wrap gap-x-5 gap-y-1 px-[var(--pad)] pt-3 text-[13px]">
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm bg-[var(--s1)]" aria-hidden /> Created <b className="font-semibold tabular-nums">{totals.created}</b></span>
        <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-sm bg-[var(--s2)]" aria-hidden /> Won <b className="font-semibold tabular-nums">{totals.won}</b>{totals.wonValue > 0 && <span className="text-muted-foreground">· {formatMoney(totals.wonValue, currency)}<span className="text-[11px]"> ({currency} quotations)</span></span>}</span>
      </div>

      {asTable ? (
        <div className="scroll-thin max-h-[240px] overflow-auto px-[var(--pad)] py-3">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1.5 font-medium">Week of</th><th className="py-1.5 text-right font-medium">Created</th><th className="py-1.5 text-right font-medium">Won</th><th className="py-1.5 text-right font-medium">Won value ({currency})</th></tr></thead>
            <tbody className="divide-y">
              {[...data].reverse().map((d) => (
                <tr key={d.start}><td className="py-1.5">{shortDate(d.start)}</td><td className="py-1.5 text-right tabular-nums">{d.created}</td><td className="py-1.5 text-right tabular-nums">{d.won}</td><td className="py-1.5 text-right tabular-nums">{d.wonValue ? formatMoney(d.wonValue, currency) : "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative min-h-[200px] flex-1">
        <div ref={wrapRef} className="absolute inset-x-[var(--pad)] top-1 bottom-3" onMouseLeave={() => setHover(null)}>
          <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} className="block" role="img" aria-label={`Bar chart: ${totals.created} quotations created and ${totals.won} won in the last ${range} weeks`}>
            {ticks.map((tk) => (
              <g key={tk}>
                <line x1={padL} x2={width} y1={y(tk)} y2={y(tk)} stroke="var(--border)" strokeDasharray={tk === 0 ? undefined : "2 4"} />
                <text x={padL - 8} y={y(tk)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">{tk}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = padL + band * i + band / 2;
              const bar = (v: number, x: number, color: string) => {
                if (v <= 0) return null;
                const top = y(v), h = padT + plotH - top, r = Math.min(4, h, barW / 2);
                return <path d={`M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`} fill={color} />;
              };
              return (
                <g key={d.start}>
                  {hover === i && <rect x={padL + band * i + 2} y={padT} width={band - 4} height={plotH} rx={6} fill="var(--muted)" />}
                  {bar(d.created, cx - barW - 1, "var(--s1)")}
                  {bar(d.won, cx + 1, "var(--s2)")}
                  {i % labelEvery === (data.length - 1) % labelEvery && (
                    <text x={cx} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">{shortDate(d.start)}</text>
                  )}
                  <rect x={padL + band * i} y={0} width={band} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} role="img" aria-label={`Week of ${shortDate(d.start)}: ${d.created} created, ${d.won} won`} className="outline-none" />
                </g>
              );
            })}
          </svg>
          {hover !== null && data[hover] && (
            <div role="tooltip" className="pointer-events-none absolute top-1 z-10 min-w-[150px] rounded-lg border bg-card px-3 py-2 text-xs shadow-lg" style={{ left: Math.min(Math.max(padL + band * hover + band / 2 + 20 - 75, 0), width - 150) }}>
              <p className="mb-1 font-medium">Week of {shortDate(data[hover]!.start)}</p>
              <p className="flex items-center justify-between gap-4"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[var(--s1)]" />Created</span><b className="tabular-nums">{data[hover]!.created}</b></p>
              <p className="flex items-center justify-between gap-4"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[var(--s2)]" />Won</span><b className="tabular-nums">{data[hover]!.won}</b></p>
              {data[hover]!.wonValue > 0 && <p className="mt-1 border-t pt-1 text-muted-foreground">{formatMoney(data[hover]!.wonValue, currency)} won</p>}
            </div>
          )}
        </div>
        </div>
      )}
    </WidgetCard>
  );
}
