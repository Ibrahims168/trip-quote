"use client";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { STEP_REVEAL_MS, prefersReducedMotion } from "@/lib/motion/tokens";
import { finishedCount, nextRevealed, progressOf, type StepState } from "@/lib/motion/pipeline";
import { ProgressRing } from "./primitives";

/**
 * Paces how many finished steps are *shown*: steps that complete in the same
 * frame are revealed ~90ms apart so each check is readable. Never shows a
 * step as done before it really is, and never delays the work itself.
 * `caughtUp` tells the caller when every real result is on screen.
 */
export function useRevealedSteps(states: StepState[]) {
  const actual = finishedCount(states);
  const [revealed, setRevealed] = useState(actual);
  useEffect(() => {
    if (revealed === actual) return;
    if (revealed > actual || prefersReducedMotion()) { setRevealed(actual); return; }
    const t = setTimeout(() => setRevealed((r) => nextRevealed(r, actual)), revealed === 0 ? 40 : STEP_REVEAL_MS);
    return () => clearTimeout(t);
  }, [revealed, actual]);
  return { revealed, caughtUp: revealed === actual };
}

/** Vertical list of steps with animated checkmarks. */
export function ProgressChecklist({ states, revealed, className }: { states: StepState[]; revealed: number; className?: string }) {
  return (
    <ol className={cn("space-y-0.5", className)}>
      {states.map((s, i) => {
        // Only what has been revealed is shown as finished; the next real step shows as active.
        const status = i < revealed ? (s.status === "skipped" ? "skipped" : "done") : s.status === "error" ? "error" : i === revealed && (s.status === "active" || s.status === "done") ? "active" : "pending";
        return (
          <li key={s.id} className="tq-step flex items-start gap-3 rounded-lg px-2 py-1.5" data-status={status} aria-current={status === "active" ? "step" : undefined}>
            <span className={cn(
              "tq-step-icon mt-px grid size-5 shrink-0 place-items-center rounded-full",
              status === "done" && "bg-success text-white",
              status === "skipped" && "bg-muted text-muted-foreground",
              status === "active" && "bg-primary-soft text-primary shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_10%,transparent)]",
              status === "error" && "bg-danger/12 text-danger",
              status === "pending" && "border border-border bg-card",
            )} aria-hidden>
              {status === "done" && <svg viewBox="0 0 24 24" className="size-3" fill="none"><path className="tq-step-check" d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              {status === "active" && <Loader2 className="size-3 animate-spin" />}
              {status === "error" && <AlertCircle className="size-3" />}
              {status === "skipped" && <span className="h-px w-2 bg-current" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("tq-step-label block text-[13.5px] leading-5", status === "pending" ? "text-muted-foreground/70" : status === "skipped" ? "text-muted-foreground line-through decoration-muted-foreground/40" : status === "error" ? "text-danger" : "text-foreground")}>
                {s.label}
                <span className="sr-only">{status === "done" ? " — done" : status === "active" ? " — in progress" : status === "error" ? " — failed" : status === "skipped" ? " — not needed" : ""}</span>
              </span>
              {status === "done" && s.detail && <span className="tq-step-detail block text-[11.5px] leading-4 text-muted-foreground">{s.detail}</span>}
              {status === "error" && s.error && <span className="block text-[12px] text-danger/90">{s.error}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Centered modal for long-running work: blurred, dimmed background, focus
 * kept inside, polite progress announcements. The phase decides the body;
 * the caller renders the success / error content.
 */
export function ProcessingDialog({ open, label, onClose, closable, children, className }: {
  open: boolean;
  /** Accessible name. */
  label: string;
  /** Esc / close button. Omit to make the dialog non-dismissible (e.g. mid-save). */
  onClose?: () => void;
  closable?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) { returnTo.current = document.activeElement as HTMLElement | null; d.showModal(); }
    if (!open && d.open) { d.close(); returnTo.current?.focus?.(); }
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(e) => { e.preventDefault(); if (closable && onClose) onClose(); }}
      className={cn("tq-dialog tq-processing m-auto w-[calc(100%-2rem)] max-w-[460px] overflow-hidden rounded-2xl border bg-card p-0 text-foreground shadow-[0_30px_80px_-30px_rgba(10,14,30,0.55)]", className)}
    >
      {closable && onClose && (
        <button type="button" onClick={onClose} aria-label="Close" className="absolute end-3 top-3 z-10 grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      )}
      {open && children}
    </dialog>
  );
}

/** Header used while work is in progress: real-progress ring + title + live status. */
export function ProcessingHeader({ title, states, revealed, busy, failed }: { title: string; states: StepState[]; revealed: number; busy: boolean; failed?: boolean }) {
  const current = states[revealed];
  const pct = Math.round(progressOf(states, revealed) * 100);
  return (
    <div className="flex items-center gap-4">
      <ProgressRing value={progressOf(states, revealed)} busy={busy && !failed} tone={failed ? "danger" : "primary"}>
        <span className="text-[11px] font-semibold tabular-nums text-muted-foreground" aria-hidden>{pct}%</span>
      </ProgressRing>
      <div className="min-w-0">
        <p className="text-[16px] font-semibold tracking-tight">{title}</p>
        <p className="truncate text-[12.5px] text-muted-foreground" aria-live="polite" aria-atomic>
          {failed ? "Stopped — nothing was sent to anyone." : current ? `${current.label}…` : "Finishing…"}
        </p>
      </div>
      <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="sr-only" />
    </div>
  );
}
