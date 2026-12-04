"use client";
import { toast } from "sonner";
import { intensityFor, SUCCESS_DURATION, type SuccessKind } from "@/lib/motion/success";
import { SuccessMark } from "./primitives";

/**
 * One entry point for success feedback. Call it only after the operation has
 * really completed. Intensity follows the action: routine actions get a small
 * toast; business milestones get a more expressive, still non-blocking card.
 */
export function notifySuccess(kind: SuccessKind, title: string, opts: { description?: string; action?: { label: string; onClick: () => void } } = {}) {
  const intensity = intensityFor(kind);
  const duration = SUCCESS_DURATION[intensity];
  if (intensity === "subtle") return toast.success(title, { description: opts.description, duration, action: opts.action });
  return toast.custom((id) => (
    <div role="status" className="tq-toast-celebrate tq-enter-scale flex w-[356px] max-w-[calc(100vw-2rem)] items-center gap-3.5 border bg-card p-4 text-foreground shadow-[0_18px_50px_-20px_rgba(16,24,40,0.45)]">
      <SuccessMark size="md" intensity={intensity} className={intensity === "standard" ? "scale-[0.82]" : undefined} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold tracking-tight">{title}</p>
        {opts.description && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{opts.description}</p>}
        {opts.action && (
          <button type="button" onClick={() => { opts.action!.onClick(); toast.dismiss(id); }} className="mt-2 text-[12.5px] font-medium text-primary hover:underline">{opts.action.label}</button>
        )}
      </div>
      <button type="button" onClick={() => toast.dismiss(id)} aria-label="Dismiss" className="self-start rounded p-0.5 text-muted-foreground hover:text-foreground">×</button>
    </div>
  ), { duration });
}
