"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Compass, GraduationCap, RotateCcw, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GUIDES, guideDone } from "@/lib/onboarding/guides";
import { TOURS } from "@/lib/onboarding/tours";
import { useOnboarding } from "./provider";
import { RestartDialog } from "./learning-center";

/** Learning Center entry on Help & support, with progress and the restart option. */
export function LearnBanner() {
  const ob = useOnboarding();
  const [restart, setRestart] = useState(false);
  const done = GUIDES.filter((g) => guideDone(g, ob.state)).length;
  const toursDone = TOURS.filter((t) => ob.state.tours[t.id]?.status === "completed").length;
  const w = ob.state.wizard.status;
  return (
    <section aria-labelledby="learn-banner-title" className="relative overflow-hidden rounded-2xl border bg-card p-5 sm:p-6">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(60% 140% at 100% 0%, color-mix(in srgb, var(--primary) 9%, transparent), transparent 60%)" }} />
      <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/30"><GraduationCap className="size-5" /></span>
          <div>
            <h2 id="learn-banner-title" className="text-[16px] font-semibold tracking-tight">Learning Center</h2>
            <p className="mt-0.5 text-[13.5px] text-muted-foreground">{GUIDES.length} guides and {TOURS.length} interactive tours on the real app.</p>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground tabular-nums">{done} of {GUIDES.length} guides · {toursDone} of {TOURS.length} tours completed</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(w === "skipped" || w === "in_progress") && <Button size="sm" variant="outline" onClick={ob.openWizard}><Rocket className="size-3.5" /> Resume setup</Button>}
          <Button size="sm" variant="ghost" onClick={() => setRestart(true)}><RotateCcw className="size-3.5" /> Restart onboarding</Button>
          <Button size="sm" variant="outline" onClick={() => ob.startTour("home")}><Compass className="size-3.5" /> Workspace tour</Button>
          <Button asChild size="sm"><Link href="/dashboard/support/learn">Open Learning Center <ArrowRight className="size-3.5" /></Link></Button>
        </div>
      </div>
      <RestartDialog open={restart} onClose={() => setRestart(false)} />
    </section>
  );
}
