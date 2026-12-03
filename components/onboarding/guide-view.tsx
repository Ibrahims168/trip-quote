"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Compass, ExternalLink, Info, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GUIDES, GUIDE_BY_SLUG, GUIDE_CATEGORIES, guideDone } from "@/lib/onboarding/guides";
import { TOUR_BY_ID } from "@/lib/onboarding/tours";
import { shortcutGroups } from "@/lib/shortcuts";
import { useOnboarding } from "./provider";
import { CATEGORY_ICON, DoneBadge, Minutes } from "./learning-center";

export function GuideView({ slug }: { slug: string }) {
  const ob = useOnboarding();
  const g = GUIDE_BY_SLUG.get(slug)!;
  const { viewGuide } = ob;
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => { viewGuide(slug); }, [slug, viewGuide]);
  useEffect(() => { if (/Mac|iPhone|iPad/.test(navigator.platform)) setMod("⌘"); }, []);

  const done = guideDone(g, ob.state);
  const markedDone = ob.state.learn.completed.includes(g.slug);
  const tour = g.tour ? TOUR_BY_ID.get(g.tour) : undefined;
  const tourBlocked = tour?.unavailable?.(ob.caps) ?? null;
  const note = g.note?.(ob.caps);
  const Icon = CATEGORY_ICON[g.category];
  const siblings = GUIDES.filter((x) => x.category === g.category);
  const i = GUIDES.indexOf(g);
  const prev = GUIDES[i - 1], next = GUIDES[i + 1];

  return (
    <div className="mx-auto grid max-w-[1040px] gap-8 pb-10 lg:grid-cols-[minmax(0,1fr)_260px]">
      <article className="min-w-0">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-[12.5px] text-muted-foreground">
          <Link href="/dashboard/support" className="hover:text-foreground">Help &amp; support</Link><ChevronRight className="size-3" />
          <Link href="/dashboard/support/learn" className="hover:text-foreground">Learning Center</Link><ChevronRight className="size-3" />
          <span className="text-foreground/80">{GUIDE_CATEGORIES[g.category].title}</span>
        </nav>

        <header className="mt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-2 py-0.5 text-[11.5px] font-medium text-primary"><Icon className="size-3" />{GUIDE_CATEGORIES[g.category].title}</span>
            <Minutes n={g.minutes} />
            {done && <DoneBadge />}
          </div>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-tight sm:text-[28px]">{g.title}</h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">{g.summary}</p>
          {note && <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"><Info className="mt-0.5 size-3.5 shrink-0" />{note}</p>}
          <div className="mt-5 flex flex-wrap gap-2">
            {tour && !tourBlocked && <Button onClick={() => ob.startTour(tour.id)}><Compass className="size-4" /> Start tour <span className="text-primary-foreground/70">· {tour.minutes} min</span></Button>}
            {g.href && <Button asChild variant="outline"><Link href={g.href}>Open it <ExternalLink className="size-3.5" /></Link></Button>}
            <Button variant="ghost" onClick={() => ob.setGuideDone(g.slug, !markedDone)} aria-pressed={markedDone}>
              <Check className={cn("size-4", markedDone && "text-success")} strokeWidth={markedDone ? 3 : 2} /> {markedDone ? "Marked as done" : "Mark as done"}
            </Button>
          </div>
        </header>

        <ol className="mt-8 space-y-3">
          {g.steps.map((s, n) => (
            <li key={n} className="flex gap-3.5 rounded-xl border bg-card p-4">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-soft text-[12.5px] font-semibold text-primary tabular-nums">{n + 1}</span>
              <p className="pt-0.5 text-[14px] leading-relaxed">{s}</p>
            </li>
          ))}
        </ol>

        {g.tips?.length ? (
          <div className="mt-5 rounded-xl border border-primary/20 bg-primary-soft/40 p-4">
            {g.tips.map((t) => <p key={t} className="flex items-start gap-2 text-[13.5px]"><Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" />{t}</p>)}
          </div>
        ) : null}

        {g.shortcuts && (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {shortcutGroups(mod).map((grp) => (
              <section key={grp.title}>
                <h2 className="mb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{grp.title}</h2>
                <ul className="divide-y rounded-lg border bg-card">
                  {grp.rows.map(([keys, label]) => (
                    <li key={label} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                      <span>{label}</span>
                      <span className="flex shrink-0 items-center gap-1">{keys.map((k, j) => <kbd key={j} className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-b-2 bg-muted/60 px-1 text-[10.5px] font-medium text-muted-foreground">{k}</kbd>)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

        <nav aria-label="More guides" className="mt-10 grid gap-3 border-t pt-6 sm:grid-cols-2">
          {prev ? <Link href={`/dashboard/support/learn/${prev.slug}`} className="group rounded-xl border p-3.5 hover:border-primary/35"><span className="flex items-center gap-1 text-[11.5px] text-muted-foreground"><ArrowLeft className="size-3" /> Previous</span><span className="mt-0.5 block text-[13.5px] font-medium">{prev.title}</span></Link> : <span />}
          {next && <Link href={`/dashboard/support/learn/${next.slug}`} className="group rounded-xl border p-3.5 text-end hover:border-primary/35"><span className="flex items-center justify-end gap-1 text-[11.5px] text-muted-foreground">Next <ArrowRight className="size-3" /></span><span className="mt-0.5 block text-[13.5px] font-medium">{next.title}</span></Link>}
        </nav>
      </article>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">In this topic</p>
          <ul className="mt-2 space-y-0.5">
            {siblings.map((x) => (
              <li key={x.slug}>
                <Link href={`/dashboard/support/learn/${x.slug}`} aria-current={x.slug === g.slug ? "page" : undefined}
                  className={cn("flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors", x.slug === g.slug ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
                  {guideDone(x, ob.state) ? <Check className="size-3.5 shrink-0 text-success" strokeWidth={3} /> : <span className="size-3.5 shrink-0 rounded-full border-2 border-border" />}
                  <span className="truncate">{x.title}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <Link href="/dashboard/support/learn" className="flex items-center gap-1.5 px-1 text-[13px] font-medium text-primary hover:underline"><ArrowLeft className="size-3.5" /> All guides</Link>
      </aside>
    </div>
  );
}
