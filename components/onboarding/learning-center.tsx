"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, BarChart3, BookOpen, CalendarDays, Check, ChevronRight, Clock, Compass, FileText, FlaskConical, GraduationCap, History, Keyboard, Library, LifeBuoy,
  Palette, Play, Puzzle, RotateCcw, Rocket, ScanLine, Search, Sparkles, Users, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { GUIDES, GUIDE_BY_SLUG, GUIDE_CATEGORIES, GUIDE_ORDER, guideDone, searchGuides, type Guide, type GuideCategory } from "@/lib/onboarding/guides";
import { TOURS, TOUR_BY_ID, stepsFor, type TourDef } from "@/lib/onboarding/tours";
import type { ResetScope } from "@/lib/onboarding/state";
import { useOnboarding } from "./provider";

export const CATEGORY_ICON: Record<GuideCategory, LucideIcon> = {
  "getting-started": Rocket, quotations: FileText, customers: Users, ai: Sparkles, "smart-import": ScanLine, packages: Library,
  calendar: CalendarDays, analytics: BarChart3, extensions: Puzzle, branding: Palette, shortcuts: Keyboard,
};

export function Minutes({ n }: { n: number }) {
  return <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground tabular-nums"><Clock className="size-3" />{n} min</span>;
}

export function DoneBadge() {
  return <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-1.5 py-px text-[11px] font-medium text-success"><Check className="size-3" strokeWidth={3} />Done</span>;
}

export function LearningCenter() {
  const ob = useOnboarding();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<GuideCategory | "all">("all");
  const [restart, setRestart] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === "/" && !(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const results = useMemo(() => (q.trim() ? searchGuides(q) : []), [q]);
  const doneCount = GUIDES.filter((g) => guideDone(g, ob.state)).length;
  const pct = Math.round((doneCount / GUIDES.length) * 100);
  const recent = ob.state.learn.viewed.map((v) => GUIDE_BY_SLUG.get(v.slug)).filter(Boolean).slice(0, 5) as Guide[];
  const last = ob.state.lastTutorial ? TOUR_BY_ID.get(ob.state.lastTutorial.id) : undefined;
  const lastState = last ? ob.state.tours[last.id] : undefined;
  const w = ob.state.wizard.status;
  const tours = TOURS;
  const shown = cat === "all" ? GUIDE_ORDER : [cat];

  return (
    <div className="mx-auto max-w-[1120px] space-y-8 pb-10">
      {/* Header */}
      <section className="relative overflow-hidden rounded-2xl border bg-card px-6 py-7 sm:px-8">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(70% 120% at 0% 0%, color-mix(in srgb, var(--primary) 10%, transparent), transparent 60%), radial-gradient(50% 100% at 100% 0%, color-mix(in srgb, #7c6cf0 8%, transparent), transparent 60%)" }} />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.08em] text-primary uppercase"><GraduationCap className="size-4" /> Learning Center</p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight sm:text-[28px]">Learn TripQuote at your own pace</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">Short guides and interactive tours that use the real app. Start anywhere — your progress is saved to your account.</p>
            <label className="relative mt-5 flex h-11 items-center rounded-xl border bg-card transition-[border-color,box-shadow] focus-within:border-ring/60 focus-within:ring-[3px] focus-within:ring-ring/15">
              <Search className="ms-3.5 size-4 shrink-0 text-muted-foreground" />
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} placeholder="Search guides — “smart paste”, “share”, “logo”…" aria-label="Search guides" aria-controls="learn-results" className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground" />
              {q ? <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="me-2 grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"><X className="size-3.5" /></button> : <kbd className="me-3 hidden rounded border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground sm:block">/</kbd>}
            </label>
          </div>
          <div className="w-full shrink-0 rounded-xl border bg-background/70 p-4 backdrop-blur lg:w-[300px]">
            <div className="flex items-baseline justify-between"><p className="text-[13px] font-medium">Your progress</p><p className="text-[13px] tabular-nums text-muted-foreground">{doneCount} of {GUIDES.length}</p></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Guides completed" aria-valuemin={0} aria-valuemax={GUIDES.length} aria-valuenow={doneCount}>
              <div className="h-full rounded-full bg-gradient-to-r from-primary to-[#7c6cf0] transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
            {last && lastState?.status === "dismissed" ? (
              <Button size="sm" className="mt-3 w-full min-w-0" title={last.title} onClick={() => ob.startTour(last.id, { resume: true })}><Play className="size-3.5" /><span className="truncate">Resume: {last.title}</span></Button>
            ) : (w === "skipped" || w === "in_progress") ? (
              <Button size="sm" className="mt-3 w-full" onClick={ob.openWizard}><Rocket className="size-3.5" /> Resume setup assistant</Button>
            ) : (
              <Button size="sm" variant="outline" className="mt-3 w-full" onClick={ob.openWizard}><Rocket className="size-3.5" /> Open setup assistant</Button>
            )}
            <div className="mt-2 flex items-center justify-between gap-2">
              <button type="button" onClick={() => setRestart(true)} className="inline-flex items-center gap-1 rounded text-[12px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><RotateCcw className="size-3" /> Restart onboarding</button>
              <TipsSwitch />
            </div>
            {!ob.synced && <p className="mt-2 text-[11px] leading-snug text-muted-foreground">Progress is saved on this device until the latest database update is applied.</p>}
          </div>
        </div>
      </section>

      {/* Search results */}
      {q.trim() && (
        <section id="learn-results" aria-live="polite" aria-label="Search results">
          <h2 className="mb-3 text-[15px] font-semibold tracking-tight">{results.length ? `${results.length} guide${results.length === 1 ? "" : "s"} found` : "No guides match"}</h2>
          {results.length ? <GuideGrid guides={results} /> : <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Try another word, or <Link href="/dashboard/support#tickets" className="font-medium text-primary hover:underline">ask our support team</Link>.</p>}
        </section>
      )}

      {!q.trim() && (
        <>
          {/* Interactive tours */}
          <section aria-labelledby="tours-title">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div>
                <h2 id="tours-title" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Compass className="size-4 text-primary" /> Interactive tours</h2>
                <p className="text-[13px] text-muted-foreground">Step-by-step on the real screens. Use ← → to move and Esc to stop — you can resume later.</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tours.map((t) => <TourCard key={t.id} tour={t} />)}
            </div>
          </section>

          {recent.length > 0 && (
            <section aria-labelledby="recent-title">
              <h2 id="recent-title" className="mb-2.5 flex items-center gap-2 text-[15px] font-semibold tracking-tight"><History className="size-4 text-muted-foreground" /> Recently viewed</h2>
              <div className="flex flex-wrap gap-2">
                {recent.map((g) => (
                  <Link key={g.slug} href={`/dashboard/support/learn/${g.slug}`} className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-[13px] transition-colors hover:border-primary/40 hover:bg-primary-soft/40">
                    {guideDone(g, ob.state) ? <Check className="size-3.5 text-success" strokeWidth={3} /> : <BookOpen className="size-3.5 text-muted-foreground" />}{g.title}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Guides by category */}
          <section aria-labelledby="guides-title">
            <h2 id="guides-title" className="mb-3 flex items-center gap-2 text-[15px] font-semibold tracking-tight"><BookOpen className="size-4 text-muted-foreground" /> Guides</h2>
            <div className="scroll-thin -mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter by topic">
              <Chip on={cat === "all"} onClick={() => setCat("all")}>All topics</Chip>
              {GUIDE_ORDER.map((c) => <Chip key={c} on={cat === c} onClick={() => setCat(cat === c ? "all" : c)}>{GUIDE_CATEGORIES[c].title}</Chip>)}
            </div>
            <div className="space-y-7">
              {shown.map((c) => {
                const list = GUIDES.filter((g) => g.category === c);
                if (!list.length) return null;
                const Icon = CATEGORY_ICON[c];
                const done = list.filter((g) => guideDone(g, ob.state)).length;
                return (
                  <div key={c} id={`topic-${c}`} className="scroll-mt-6">
                    <div className="mb-2.5 flex items-center gap-2.5">
                      <span className="grid size-7 place-items-center rounded-lg bg-primary-soft text-primary"><Icon className="size-3.5" /></span>
                      <h3 className="text-[14px] font-semibold">{GUIDE_CATEGORIES[c].title}</h3>
                      <span className="text-[12px] text-muted-foreground">{GUIDE_CATEGORIES[c].blurb}</span>
                      <span className="ms-auto text-[12px] text-muted-foreground tabular-nums">{done}/{list.length}</span>
                    </div>
                    <GuideGrid guides={list} />
                  </div>
                );
              })}
            </div>
          </section>

          <section className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid size-9 place-items-center rounded-lg bg-muted"><LifeBuoy className="size-4" /></span>
              <div><p className="text-[14px] font-medium">Still stuck?</p><p className="text-[13px] text-muted-foreground">Browse help articles or open a ticket — we reply in the conversation and by email.</p></div>
            </div>
            <Button asChild variant="outline" size="sm"><Link href="/dashboard/support">Help &amp; support <ArrowRight className="size-3.5" /></Link></Button>
          </section>
        </>
      )}

      <RestartDialog open={restart} onClose={() => setRestart(false)} />
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("h-8 shrink-0 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground")}>{children}</button>
  );
}

function GuideGrid({ guides }: { guides: Guide[] }) {
  const ob = useOnboarding();
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {guides.map((g) => {
        const done = guideDone(g, ob.state);
        const note = g.note?.(ob.caps);
        return (
          <li key={g.slug}>
            <Link href={`/dashboard/support/learn/${g.slug}`} className="group flex h-full flex-col rounded-xl border bg-card p-4 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:border-primary/35 hover:shadow-[0_8px_24px_-12px_rgba(16,24,40,0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0">
              <div className="flex items-center gap-2">
                <Minutes n={g.minutes} />
                {g.tour && <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-1.5 py-px text-[11px] font-medium text-primary"><Compass className="size-3" />Tour</span>}
                <span className="ms-auto">{done && <DoneBadge />}</span>
              </div>
              <p className="mt-2 text-[14px] font-medium tracking-tight">{g.title}</p>
              <p className="mt-0.5 flex-1 text-[12.5px] text-muted-foreground">{g.summary}</p>
              {note && <p className="mt-2 text-[11.5px] text-amber-700 dark:text-amber-400">{note}</p>}
              <span className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-primary">Read guide <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function TourCard({ tour }: { tour: TourDef }) {
  const ob = useOnboarding();
  const s = ob.state.tours[tour.id];
  const why = tour.unavailable?.(ob.caps) ?? null;
  const steps = stepsFor(tour, ob.caps).length;
  const resumable = s?.status === "dismissed" && s.step !== undefined && s.step > 0 && s.step < steps;
  return (
    <div className="flex flex-col rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <Minutes n={tour.minutes} />
        <span className="text-[11.5px] text-muted-foreground">· {steps} steps</span>
        {tour.practice && <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"><FlaskConical className="size-3" />Sample data</span>}
        <span className="ms-auto">{s?.status === "completed" && <DoneBadge />}</span>
      </div>
      <p className="mt-2 text-[14px] font-medium tracking-tight">{tour.title}</p>
      <p className="mt-0.5 flex-1 text-[12.5px] text-muted-foreground">{tour.summary}</p>
      {why ? <p className="mt-3 text-[12px] text-muted-foreground">{why}</p> : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {resumable && <Button size="sm" onClick={() => ob.startTour(tour.id, { resume: true })}><Play className="size-3.5" /> Resume</Button>}
          <Button size="sm" variant={resumable ? "outline" : s?.status === "completed" ? "outline" : "default"} onClick={() => ob.startTour(tour.id)}>
            {s?.status === "completed" ? <><RotateCcw className="size-3.5" /> Replay</> : resumable ? "Start over" : <><Play className="size-3.5" /> Start tour</>}
          </Button>
        </div>
      )}
    </div>
  );
}

function TipsSwitch() {
  const ob = useOnboarding();
  const on = !ob.state.tipsOff;
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-muted-foreground">
      Tips
      <button type="button" role="switch" aria-checked={on} aria-label="Show tips when opening a feature for the first time" onClick={() => ob.update((s) => ({ ...s, tipsOff: on }))}
        className={cn("relative h-4 w-7 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-primary" : "bg-input")}>
        <span className={cn("absolute top-0.5 size-3 rounded-full bg-white shadow-sm transition-[inset-inline-start] duration-200", on ? "start-3.5" : "start-0.5")} />
      </button>
    </label>
  );
}

const RESET_OPTIONS: { value: ResetScope; label: string; body: string }[] = [
  { value: "all", label: "Everything", body: "Setup assistant, tours, tips, checklist and guide progress." },
  { value: "tours", label: "Tours only", body: "Mark every tour as not started." },
  { value: "tips", label: "Tips only", body: "Show feature tips again on first visit." },
  { value: "checklist", label: "Getting started checklist", body: "Show the checklist on Home again." },
];

export function RestartDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ob = useOnboarding();
  const [scope, setScope] = useState<ResetScope>("all");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title="Restart onboarding" description="Your quotations, customers and settings are not affected — only your learning progress."
      footer={<>
        <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
        <Button size="sm" loading={busy} onClick={async () => { setBusy(true); await ob.reset(scope); setBusy(false); onClose(); if (scope === "all") ob.openWizard(); }}>{!busy && <RotateCcw className="size-3.5" />} Restart</Button>
      </>}>
      <fieldset className="space-y-2">
        <legend className="sr-only">What to restart</legend>
        {RESET_OPTIONS.map((o) => (
          <label key={o.value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors", scope === o.value ? "border-primary/50 bg-primary-soft/40" : "hover:bg-muted/50")}>
            <input type="radio" name="reset-scope" value={o.value} checked={scope === o.value} onChange={() => setScope(o.value)} className="mt-0.5 accent-[var(--primary)]" />
            <span><span className="block text-[13.5px] font-medium">{o.label}</span><span className="block text-[12.5px] text-muted-foreground">{o.body}</span></span>
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}
