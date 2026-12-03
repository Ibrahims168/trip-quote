"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, CalendarCheck2, Check, CheckCircle2, Circle, Clock3, FilePlus2, MessageSquareText, PartyPopper, Plane, X } from "lucide-react";
import { cn, timeAgo } from "@/lib/utils";
import { hueFor, initialsOf, orderContinue, type ContinueItem, type ContinueType, type GlanceItem, type HomeStage, type OnboardingStep } from "@/lib/home/model";

/** Section wrapper: quiet heading, optional action, consistent spacing. */
export function Section({ title, action, children, className, delay = 0, id }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string; delay?: number; id?: string }) {
  return (
    <section aria-labelledby={id} className={cn("animate-fade-up motion-reduce:animate-none", className)} style={{ animationDelay: `${delay}ms` }}>
      <div className="mb-2 flex min-h-7 items-center justify-between gap-2 px-0.5">
        <h2 id={id} className="text-[13px] font-semibold tracking-tight text-foreground/90">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// ── Thumbnail: destination image or a calm tinted monogram ──────────
export function Thumb({ src, label, type, size = 36 }: { src: string | null; label: string; type: ContinueType; size?: number }) {
  const [broken, setBroken] = useState(false);
  const hue = hueFor(label);
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="shrink-0 rounded-lg border object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-lg text-[11px] font-semibold tracking-wide", type === "customer" && "rounded-full")}
      style={{ width: size, height: size, background: `hsl(${hue} 55% 50% / 0.12)`, color: `hsl(${hue} 45% 42%)` }}>
      <span className="dark:brightness-150">{initialsOf(label)}</span>
    </span>
  );
}

const TONE: Record<ContinueItem["tone"], string> = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-primary-soft text-primary",
  success: "bg-success/10 text-success",
  warn: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  danger: "bg-danger/10 text-danger",
};

type Tab = "all" | "draft" | "quote" | "package" | "customer";
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" }, { id: "draft", label: "Drafts" }, { id: "quote", label: "Quotations" }, { id: "package", label: "Packages" }, { id: "customer", label: "Customers" },
];

export function ContinueSection({ items, stage, compact, delay }: { items: ContinueItem[]; stage: HomeStage; compact: boolean; delay?: number }) {
  const [tab, setTab] = useState<Tab>("all");
  const [expanded, setExpanded] = useState(false);
  const limit = compact ? 6 : 5;
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.id, t.id === "all" ? items.length : items.filter((i) => i.type === t.id).length])) as Record<Tab, number>, [items]);
  const list = useMemo(() => {
    const ordered = orderContinue(items, stage);
    return tab === "all" ? ordered : ordered.filter((i) => i.type === tab);
  }, [items, stage, tab]);
  const shown = expanded ? list.slice(0, 12) : list.slice(0, limit);

  return (
    <Section id="home-continue" title="Continue where you left off" delay={delay}
      action={items.length > 0 && (
        <div role="tablist" aria-label="Filter recent work" className="scroll-thin -me-1 flex max-w-full gap-0.5 overflow-x-auto">
          {TABS.filter((t) => t.id === "all" || counts[t.id] > 0).map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); setExpanded(false); }}
              className={cn("h-7 shrink-0 rounded-md px-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", tab === t.id ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t.label}
            </button>
          ))}
        </div>
      )}>
      <div className="overflow-hidden rounded-xl border bg-card">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <span className="grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground"><Clock3 className="size-5" /></span>
            <p className="text-sm font-medium">Your recent work will appear here</p>
            <p className="max-w-xs text-[13px] text-muted-foreground">Drafts, quotations, saved packages and customers you open show up so you can pick up in one click.</p>
            <Link href="/dashboard/quotes/new" className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"><FilePlus2 className="size-3.5" /> Create your first quotation</Link>
          </div>
        ) : (
          <>
            <ul className="divide-y">
              {shown.map((it) => (
                <li key={it.key}>
                  <Link href={it.href} className={cn("group flex items-center gap-3 px-3.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none", compact ? "py-2" : "py-2.5")}>
                    <Thumb src={it.image} label={it.label} type={it.type} size={compact ? 32 : 36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{it.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{it.subtitle}</span>
                    </span>
                    <span className={cn("hidden max-w-[150px] shrink-0 truncate rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline", TONE[it.tone])}>{it.status}</span>
                    <span className="hidden w-14 shrink-0 text-end text-[11.5px] text-muted-foreground tabular-nums md:inline">{timeAgo(it.at)}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary opacity-100 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-visible:opacity-100">
                      {it.action}<ArrowRight className="size-3" />
                    </span>
                  </Link>
                </li>
              ))}
              {shown.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-muted-foreground">Nothing here yet.</li>}
            </ul>
            {list.length > limit && (
              <button type="button" onClick={() => setExpanded((e) => !e)} className="w-full border-t py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                {expanded ? "Show less" : `Show ${Math.min(list.length, 12) - limit} more`}
              </button>
            )}
          </>
        )}
      </div>
    </Section>
  );
}

const GLANCE_ICON: Record<GlanceItem["kind"], LucideIcon> = { changes: MessageSquareText, expiring: Clock3, follow_up: CalendarCheck2, departure: Plane, accepted: PartyPopper };
const GLANCE_TONE: Record<GlanceItem["tone"], string> = {
  danger: "bg-danger/10 text-danger",
  warn: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  info: "bg-primary-soft text-primary",
  success: "bg-success/10 text-success",
};

export function GlanceSection({ items, more, delay }: { items: GlanceItem[]; more: number; delay?: number }) {
  return (
    <Section id="home-glance" title="Today at a glance" delay={delay}
      action={<Link href="/dashboard#actions" className="text-xs font-medium text-muted-foreground hover:text-foreground">Action Center{more > 0 ? ` · ${more} more` : ""} →</Link>}>
      {items.length === 0 ? (
        <div className="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success/10 text-success"><CheckCircle2 className="size-4" /></span>
          <div className="min-w-0">
            <p className="text-[13.5px] font-medium">You&apos;re all caught up</p>
            <p className="text-xs text-muted-foreground">Nothing needs your attention today.</p>
          </div>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {items.map((g) => {
            const Icon = GLANCE_ICON[g.kind];
            return (
              <li key={g.key}>
                <Link href={g.href} className="group flex items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none">
                  <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-full", GLANCE_TONE[g.tone])}><Icon className="size-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{g.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{g.detail}</span>
                  </span>
                  <ArrowRight className="mt-1.5 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const EXT_SEEN_KEY = "tq-ext-seen";

export function OnboardingSection({ steps, onDismiss, delay }: { steps: OnboardingStep[]; onDismiss: () => void; delay?: number }) {
  // Opening the Marketplace on this device also counts as "explored".
  const [visited, setVisited] = useState(false);
  useEffect(() => { try { setVisited(Boolean(window.localStorage.getItem(EXT_SEEN_KEY))); } catch { /* private mode */ } }, []);
  const list = steps.map((s) => (s.id === "integrations" && visited ? { ...s, done: true } : s));
  const done = list.filter((s) => s.done).length;
  if (done === list.length) return null;
  return (
    <Section id="home-onboarding" title="Getting started" delay={delay}
      action={<button type="button" onClick={onDismiss} aria-label="Dismiss getting started" title="Dismiss" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3.5" /></button>}>
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-3 px-3.5 pt-3 pb-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={done} aria-label="Setup progress">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${(done / list.length) * 100}%` }} />
          </div>
          <span className="text-[11.5px] text-muted-foreground tabular-nums">{done} of {list.length}</span>
        </div>
        <ul className="pb-1.5">
          {list.map((s) => (
            <li key={s.id}>
              <Link href={s.href} aria-disabled={s.done || undefined} className={cn("group flex items-center gap-2.5 px-3.5 py-1.5 transition-colors hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:outline-none", s.done && "pointer-events-none")}>
                {s.done ? <span className="grid size-[18px] place-items-center rounded-full bg-success text-white"><Check className="size-3" strokeWidth={3} /></span> : <Circle className="size-[18px] text-border" />}
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[13px]", s.done ? "text-muted-foreground line-through decoration-muted-foreground/40" : "font-medium")}>{s.label}</span>
                  {!s.done && <span className="block truncate text-[11.5px] text-muted-foreground">{s.hint}</span>}
                </span>
                {!s.done && <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
