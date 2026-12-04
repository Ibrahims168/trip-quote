"use client";
import { AlertCircle, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useTween } from "./hooks";
import type { SuccessIntensity } from "@/lib/motion/success";

// ── Skeleton ────────────────────────────────────────────────────────
/** Placeholder block with a soft sheen. Shape it to match the final layout. */
export function Skeleton({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <div aria-hidden className={cn("tq-skeleton rounded-md", className)} style={style} />;
}

// ── Animated number ────────────────────────────────────────────────
/**
 * A number that glides to new values. Screen readers and copy/paste get the
 * final formatted value immediately; only the visible digits animate.
 */
export function AnimatedNumber({ value, format = (n) => Math.round(n).toLocaleString(), ms, className }: { value: number; format?: (n: number) => string; ms?: number; className?: string }) {
  const v = useTween(value, ms);
  const final = format(value);
  return (
    <span className={cn("tabular-nums", className)}>
      <span aria-hidden>{format(v)}</span>
      <span className="sr-only">{final}</span>
    </span>
  );
}

// ── Success mark ────────────────────────────────────────────────────
const SIZES = { sm: 18, md: 44, lg: 72 } as const;

/** Animated check. "celebrate" adds a soft expanding ring — no confetti, no bounce loops. */
export function SuccessMark({ size = "md", intensity = "standard", className }: { size?: keyof typeof SIZES; intensity?: SuccessIntensity; className?: string }) {
  const px = SIZES[size];
  return (
    <span className={cn("tq-success-mark relative inline-grid shrink-0 place-items-center", className)} style={{ width: px, height: px }} aria-hidden>
      {intensity === "celebrate" && (
        <>
          <span className="tq-success-burst absolute inset-0 rounded-full border-2 border-[var(--motion-success-color)]" />
          <span className="tq-success-burst absolute inset-0 rounded-full bg-[color-mix(in_srgb,var(--motion-success-color)_18%,transparent)]" style={{ animationDelay: "220ms" }} />
        </>
      )}
      <span className={cn("tq-success-disc absolute inset-0 rounded-full", size === "sm" ? "bg-[var(--motion-success-color)]" : "bg-[var(--motion-success-color)] shadow-[0_10px_30px_-10px_color-mix(in_srgb,var(--motion-success-color)_70%,transparent)]")} />
      <svg viewBox="0 0 24 24" className="relative" style={{ width: px * 0.56, height: px * 0.56 }} fill="none">
        <path className="tq-success-check" d="M5 12.5l4.2 4.2L19 7" stroke="white" strokeWidth={size === "sm" ? 3 : 2.4} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

// ── Progress ring ───────────────────────────────────────────────────
/** Determinate ring from real progress (0–1). `busy` adds a slow rotating arc while waiting on the server. */
export function ProgressRing({ value, busy, size = 56, tone = "primary", children }: { value: number; busy?: boolean; size?: number; tone?: "primary" | "danger"; children?: React.ReactNode }) {
  const r = 22, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      {busy && <span aria-hidden className="tq-ring-glow absolute -inset-3 rounded-full" />}
      <svg viewBox="0 0 52 52" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="3.5" className="tq-ring-track" />
        <circle cx="26" cy="26" r={r} fill="none" strokeWidth="3.5" strokeLinecap="round" className="tq-ring-value" style={{ strokeDasharray: c, strokeDashoffset: c * (1 - Math.max(0.03, Math.min(1, value))), ...(tone === "danger" ? { stroke: "var(--danger)" } : {}) }} />
      </svg>
      {busy && (
        <svg viewBox="0 0 52 52" className="tq-ring-spin absolute inset-0" aria-hidden>
          <circle cx="26" cy="26" r={r + 4.5} fill="none" strokeWidth="1.5" strokeLinecap="round" stroke="color-mix(in srgb, var(--primary) 45%, transparent)" strokeDasharray={`${c * 0.18} ${c * 2}`} />
        </svg>
      )}
      <span className="relative">{children}</span>
    </span>
  );
}

// ── Error / retry ───────────────────────────────────────────────────
export function ErrorState({ title = "Something went wrong", message, onRetry, retryLabel = "Try again", secondary, className }: { title?: string; message: string; onRetry?: () => void; retryLabel?: string; secondary?: React.ReactNode; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center text-center", className)}>
      <span className="tq-enter-scale grid size-12 place-items-center rounded-full bg-danger/10 text-danger"><AlertCircle className="size-6" /></span>
      <p className="mt-3 text-[15px] font-semibold tracking-tight">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] text-muted-foreground">{message}</p>
      {(onRetry || secondary) && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {secondary}
          {onRetry && <Button size="sm" onClick={onRetry}><RotateCcw className="size-3.5" /> {retryLabel}</Button>}
        </div>
      )}
    </div>
  );
}

/** Smooth open/close for a block of content without measuring heights. */
export function Expandable({ open, children, className, id }: { open: boolean; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <div id={id} className={cn("tq-expand", className)} data-open={open} aria-hidden={!open || undefined} inert={!open || undefined}>
      <div>{children}</div>
    </div>
  );
}

/** Crossfades whenever `swapKey` changes (status text, saving indicators). */
export function Swap({ swapKey, children, className }: { swapKey: string; children: React.ReactNode; className?: string }) {
  return <span key={swapKey} className={cn("tq-swap inline-flex items-center", className)}>{children}</span>;
}
