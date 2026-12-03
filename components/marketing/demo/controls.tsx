"use client";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { STEPS } from "./steps";

/** Shared demo controls: play/pause, previous/next, replay, caption and step timeline. */
export function DemoControls({ playing, done, index, onToggle, onPrev, onNext, onReplay, onJump, segProgress, compact }: {
  playing: boolean; done: boolean; index: number; onToggle: () => void; onPrev: () => void; onNext: () => void; onReplay: () => void; onJump: (i: number) => void; segProgress: (i: number) => number; compact?: boolean;
}) {
  const step = STEPS[index]!;
  const btn = "grid size-9 place-items-center rounded-full border bg-card text-foreground shadow-sm transition hover:bg-muted active:scale-95 disabled:opacity-40 disabled:active:scale-100";
  return (
    <div className="mt-5">
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={onPrev} disabled={index === 0} className={btn} aria-label="Previous step"><ChevronLeft className="size-4" /></button>
          <button type="button" onClick={onToggle} className={cn(btn, "size-10 bg-foreground text-background hover:bg-foreground/90")} aria-label={done ? "Replay demo" : playing ? "Pause demo" : "Play demo"}>
            {done ? <RotateCcw className="size-4" /> : playing ? <Pause className="size-4" /> : <Play className="size-4 translate-x-px" />}
          </button>
          <button type="button" onClick={onNext} disabled={index === STEPS.length - 1} className={btn} aria-label="Next step"><ChevronRight className="size-4" /></button>
          {!compact && <button type="button" onClick={onReplay} className="ms-1 hidden h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] text-muted-foreground transition hover:bg-muted hover:text-foreground sm:inline-flex"><RotateCcw className="size-3.5" /> Replay</button>}
        </div>
        <p className="min-h-10 min-w-0 flex-1 text-[13.5px] leading-snug text-muted-foreground sm:text-[14px]" aria-live="polite">
          <span className="me-2 font-mono text-[11px] text-foreground/60 tabular-nums">{String(index + 1).padStart(2, "0")}/{STEPS.length}</span>
          <span className="me-1.5 font-medium text-foreground">{step.label}.</span>
          <span className={compact ? "hidden" : "hidden sm:inline"}>{step.caption}</span>
        </p>
      </div>
      {compact && <p className="mt-2 text-[13.5px] leading-snug text-muted-foreground">{step.caption}</p>}
      <div className="mt-4 flex gap-1" role="group" aria-label="Demo steps">
        {STEPS.map((s, i) => (
          <button key={s.id} type="button" onClick={() => onJump(i)} aria-label={`Step ${i + 1}: ${s.label}`} aria-current={i === index ? "step" : undefined} className="group flex-1 rounded py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="block h-[3px] overflow-hidden rounded-full bg-border transition-colors group-hover:bg-muted-foreground/30">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-150 ease-linear" style={{ width: `${segProgress(i) * 100}%` }} />
            </span>
            {!compact && <span className={cn("mt-2 hidden truncate text-start text-[11px] lg:block", i === index ? "font-medium text-foreground" : "text-muted-foreground group-hover:text-foreground")}>{s.label}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
