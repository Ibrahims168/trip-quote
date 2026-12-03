"use client";
import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, Check, ChevronDown, Compass, PartyPopper, Rocket, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { buildChecklist, checklistProgress, type ChecklistFacts } from "@/lib/onboarding/checklist";
import { useOnboarding } from "./provider";

/** Ring showing completion — compact enough for the minimized header. */
function Ring({ percent, size = 22 }: { percent: number; size?: number }) {
  const r = (size - 4) / 2, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90 shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth="3" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} className="transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none" />
    </svg>
  );
}

export function ChecklistCard({ facts, delay = 0 }: { facts: ChecklistFacts; delay?: number }) {
  const ob = useOnboarding();
  const tasks = useMemo(() => buildChecklist(facts, ob.state, ob.caps), [facts, ob.state, ob.caps]);
  const p = checklistProgress(tasks);
  const { minimized } = ob.state.checklist;
  // Completed in an earlier session → it's gone from Home for good.
  const completedBefore = useRef(Boolean(ob.state.checklist.completedAt));

  useEffect(() => {
    if (p.complete && !ob.state.checklist.completedAt) ob.update((s) => ({ ...s, checklist: { ...s.checklist, completedAt: new Date().toISOString() } }));
  }, [p.complete, ob]);

  if (completedBefore.current || ob.state.checklist.dismissed || !tasks.length) return null;

  const setMin = (v: boolean) => ob.update((s) => ({ ...s, checklist: { ...s.checklist, minimized: v } }));
  const dismiss = () => {
    ob.update((s) => ({ ...s, checklist: { ...s.checklist, dismissed: true } }));
    toast("Getting started hidden", { description: "Bring it back from Customize, or find every guide in the Learning Center.", action: { label: "Undo", onClick: () => ob.update((s) => ({ ...s, checklist: { ...s.checklist, dismissed: false } })) } });
  };
  const next = tasks.find((t) => !t.done);
  const wizard = ob.state.wizard.status;

  return (
    <section data-tour="home-checklist" aria-labelledby="home-checklist-title" className="home-card min-w-0 animate-fade-up overflow-hidden motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex min-h-11 items-center gap-2.5 border-b border-[var(--home-line)] px-4 py-2">
        <Ring percent={p.percent} />
        <h2 id="home-checklist-title" className="min-w-0 flex-1 text-[13.5px] font-semibold tracking-tight">
          {p.complete ? "You're all set" : "Getting started"}
          <span className="ms-2 text-[11.5px] font-normal text-muted-foreground tabular-nums">{p.percent}%</span>
        </h2>
        <button type="button" onClick={() => setMin(!minimized)} aria-expanded={!minimized} aria-controls="home-checklist-body" aria-label={minimized ? "Expand getting started" : "Minimize getting started"} title={minimized ? "Expand" : "Minimize"}
          className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown className={cn("size-3.5 transition-transform duration-200", minimized && "-rotate-90")} />
        </button>
        <button type="button" onClick={dismiss} aria-label="Dismiss getting started" title="Dismiss" className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3.5" /></button>
      </div>

      {minimized ? (
        next && (
          <Link href={next.href} className="group flex items-center gap-2 px-4 py-2.5 text-[12.5px] transition-colors hover:bg-muted/50">
            <span className="text-muted-foreground">Next:</span><span className="min-w-0 flex-1 truncate font-medium">{next.label}</span>
            <ArrowRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
          </Link>
        )
      ) : (
        <div id="home-checklist-body">
          {p.complete ? (
            <div className="flex items-start gap-3 px-4 py-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-success/10 text-success"><PartyPopper className="size-4" /></span>
              <div className="min-w-0">
                <p className="text-[13px] font-medium">Setup complete — nice work.</p>
                <p className="mt-0.5 text-[12.5px] text-muted-foreground">This card won't come back. Guides and tours are always in the <Link href="/dashboard/support/learn" className="font-medium text-primary hover:underline">Learning Center</Link>.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 px-4 pt-3 pb-1.5">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done} aria-label="Setup progress">
                  <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${p.percent}%` }} />
                </div>
                <span className="text-[11.5px] text-muted-foreground tabular-nums">{p.done} of {p.total}</span>
              </div>
              <ul className="px-1.5 pb-1.5">
                {tasks.map((t) => (
                  <li key={t.id} className="group/row relative">
                    <Link href={t.href} aria-disabled={t.done || undefined} tabIndex={t.done ? -1 : undefined}
                      className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 pe-16 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none", t.done && "pointer-events-none")}>
                      {t.done
                        ? <span className="grid size-[18px] shrink-0 place-items-center rounded-full bg-success text-white"><Check className="size-3" strokeWidth={3} /><span className="sr-only">Done: </span></span>
                        : <span className="size-[18px] shrink-0 rounded-full border-2 border-border" aria-hidden />}
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-[12.5px]", t.done ? "text-muted-foreground line-through decoration-muted-foreground/40" : "font-medium")}>{t.label}</span>
                        {!t.done && <span className="block truncate text-[11.5px] text-muted-foreground">{t.hint}</span>}
                      </span>
                    </Link>
                    {!t.done && t.tour && (
                      <button type="button" onClick={() => ob.startTour(t.tour!)} title="Show me how"
                        className="absolute end-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-primary opacity-70 transition-opacity hover:bg-primary-soft hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover/row:opacity-100">
                        <Compass className="size-3" /> Guide
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {(wizard === "skipped" || wizard === "in_progress") && (
                <button type="button" onClick={ob.openWizard} className="flex w-full items-center gap-2 border-t border-[var(--home-line)] px-4 py-2.5 text-start text-[12px] font-medium text-primary transition-colors hover:bg-muted/50">
                  <Rocket className="size-3.5" /> Resume the setup assistant
                </button>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
