"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import type { MoneySum } from "@/lib/dashboard/metrics";

// ── Tooltip ─────────────────────────────────────────────────────────
/** Hover/focus tooltip rendered in a portal so cards never clip it. */
export function Tooltip({ content, children, side = "top", className }: { content: React.ReactNode; children: React.ReactElement; side?: "top" | "bottom" | "right"; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const id = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = () => { clearTimeout(timer.current); timer.current = setTimeout(() => ref.current && setAnchor(ref.current.getBoundingClientRect()), 140); };
  const hide = () => { clearTimeout(timer.current); setAnchor(null); setPos(null); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!anchor) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", k);
    window.addEventListener("scroll", hide, true);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("scroll", hide, true); };
  }, [anchor]);
  useLayoutEffect(() => {
    if (!anchor || !tip.current) return;
    const w = tip.current.offsetWidth, h = tip.current.offsetHeight;
    let x: number, y: number;
    if (side === "right") { x = anchor.right + 8; y = anchor.top + anchor.height / 2 - h / 2; }
    else {
      x = anchor.left + anchor.width / 2 - w / 2;
      y = side === "top" ? anchor.top - h - 8 : anchor.bottom + 8;
      if (y < 8) y = anchor.bottom + 8;
      if (y + h > window.innerHeight - 8) y = anchor.top - h - 8;
    }
    setPos({ x: Math.max(8, Math.min(x, window.innerWidth - w - 8)), y: Math.max(8, y) });
  }, [anchor, side]);
  return (
    <span ref={ref} className={cn("inline-flex", className)} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} aria-describedby={anchor ? id : undefined}>
      {children}
      {anchor && typeof document !== "undefined" && createPortal(
        <div ref={tip} id={id} role="tooltip" style={{ left: pos?.x ?? -9999, top: pos?.y ?? -9999 }} className="pointer-events-none fixed z-[80] max-w-[280px] animate-[tip-in_120ms_ease-out] rounded-lg border bg-card px-3 py-2 text-xs leading-relaxed text-foreground shadow-[0_12px_32px_-12px_rgba(0,0,0,0.35)]">
          {content}
        </div>,
        document.body,
      )}
    </span>
  );
}

// ── Animated number ─────────────────────────────────────────────────
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Tweens between values (e.g. when the date range changes). Static for reduced-motion users. */
export function useTween(value: number, ms = 450) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (reduced() || from.current === value) { from.current = value; setV(value); return; }
    const start = performance.now(), a = from.current, b = value;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(a + (b - a) * e);
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = b; };
  }, [value, ms]);
  return v;
}

// ── Money ───────────────────────────────────────────────────────────
/** Breakdown shown in tooltips: original amounts per currency + how the total was made. */
export function MoneyBreakdown({ sum, currency, fxDate }: { sum: MoneySum; currency: string; fxDate: string | null }) {
  const entries = Object.entries(sum.byCurrency).filter(([, v]) => v);
  if (entries.length <= 1 && !sum.unconverted.length) return null;
  return (
    <div className="mt-2 border-t pt-2">
      <p className="mb-1 font-medium">By currency</p>
      {entries.map(([c, v]) => (
        <p key={c} className="flex justify-between gap-4 tabular-nums"><span className="text-muted-foreground">{c}{sum.unconverted.includes(c) ? " · not converted" : ""}</span><span>{formatMoney(v, c)}</span></p>
      ))}
      {sum.converted && <p className="mt-1 text-muted-foreground">Total converted to {currency} at ECB reference rates{fxDate ? ` of ${fxDate}` : ""}.</p>}
      {sum.unconverted.length > 0 && <p className="mt-1 text-muted-foreground">No rate available for {sum.unconverted.join(", ")} — listed separately, not added to the total.</p>}
    </div>
  );
}

/** Compact "+ ฿12,000" chip for amounts that couldn't be converted. */
export function UnconvertedChip({ sum }: { sum: MoneySum }) {
  if (!sum.unconverted.length) return null;
  const parts = sum.unconverted.map((c) => formatMoney(sum.byCurrency[c] ?? 0, c));
  return <span className="truncate text-[11px] font-medium text-muted-foreground">+ {parts.join(" · ")}</span>;
}

// ── Sparkline ───────────────────────────────────────────────────────
export function Sparkline({ data, className, label, tone = "neutral" }: { data: (number | null)[]; className?: string; label: string; tone?: "up" | "down" | "neutral" }) {
  const vals = data.map((d) => (d === null || !Number.isFinite(d) ? null : d));
  const nums = vals.filter((v): v is number => v !== null);
  const W = 100, H = 28;
  if (nums.length < 2) return <svg viewBox={`0 0 ${W} ${H}`} className={className} aria-hidden><line x1="0" x2={W} y1={H - 2} y2={H - 2} stroke="var(--border)" strokeDasharray="2 3" /></svg>;
  const min = Math.min(...nums), max = Math.max(...nums);
  const span = max - min || 1;
  const x = (i: number) => (i / (vals.length - 1)) * W;
  const y = (v: number) => H - 3 - ((v - min) / span) * (H - 6);
  let d = "";
  let pen = false;
  vals.forEach((v, i) => {
    if (v === null) { pen = false; return; }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
    pen = true;
  });
  const lastI = vals.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop()!;
  const color = tone === "up" ? "var(--success)" : tone === "down" ? "var(--danger)" : "var(--primary)";
  const firstI = vals.findIndex((v) => v !== null);
  const area = `${d} L${x(lastI).toFixed(1)},${H} L${x(firstI).toFixed(1)},${H} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={className} role="img" aria-label={label}>
      {/* Area fill only for continuous series — with gaps it would suggest values that don't exist. */}
      {vals.every((v) => v !== null) && <path d={area} fill={color} opacity={0.08} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(lastI)} cy={y(vals[lastI]!)} r={2} fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ── Skeleton ────────────────────────────────────────────────────────
export function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return <kbd className={cn("inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border border-b-2 bg-muted/60 px-1 font-sans text-[10px] font-medium text-muted-foreground", className)}>{children}</kbd>;
}
