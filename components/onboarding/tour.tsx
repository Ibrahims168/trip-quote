"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Compass, Hand, Keyboard, Pause, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOUR_EVENT, type TourEventDetail } from "@/lib/onboarding/events";
import { TOUR_BY_ID, placeCard, resolveRoute, routeMatches, stepsFor, targetSelector, type Rect, type TourDef, type TourStep } from "@/lib/onboarding/tours";
import { useOnboarding } from "./provider";

const PAD = 6;
const LOCATE_MS = 4000;
const NAV_WAIT_MS = 20_000;

/** First matching element that is actually visible (anchors can exist in hidden mobile/desktop variants). */
function findTarget(target: string): HTMLElement | null {
  let els: NodeListOf<HTMLElement>;
  try { els = document.querySelectorAll<HTMLElement>(targetSelector(target)); } catch { return null; }
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

function hasValue(root: HTMLElement): boolean {
  const fields = (root.matches("input, select, textarea") ? [root] : [...root.querySelectorAll("input, select, textarea")]) as HTMLInputElement[];
  return fields.some((f) => f.type !== "hidden" && f.type !== "checkbox" && String((f as HTMLInputElement).value ?? "").trim() !== "");
}

export function TourRunner() {
  const { active } = useOnboarding();
  const tour = active ? TOUR_BY_ID.get(active.id) : undefined;
  if (!active || !tour) return null;
  return <TourPlayer key={active.id} tour={tour} />;
}

type Phase = { kind: "route" } | { kind: "waiting" } | { kind: "paused"; reason: "left" | "needs-record" } | { kind: "locating"; since: number } | { kind: "shown"; el: HTMLElement | null };

function TourPlayer({ tour }: { tour: TourDef }) {
  const { active, setActive, caps, finishTour, closeTour } = useOnboarding();
  const router = useRouter();
  const pathname = usePathname();
  const steps = useMemo(() => stepsFor(tour, caps), [tour, caps]);
  const index = Math.min(active?.index ?? 0, steps.length - 1);
  const step = steps[index]!;
  const vars = useMemo(() => active?.vars ?? {}, [active?.vars]);

  const [loc, setLoc] = useState(() => ({ path: typeof window === "undefined" ? pathname : window.location.pathname, search: typeof window === "undefined" ? "" : window.location.search }));
  const [phase, setPhase] = useState<Phase>({ kind: "route" });
  const [rect, setRect] = useState<Rect | null>(null);
  const [view, setView] = useState({ width: 1200, height: 800 });
  const [done, setDone] = useState(false);
  // A tour restored after a full page load never navigates on its own — it waits for "Resume".
  const nav = useRef({ allow: !active?.restored, pending: null as string | null, since: 0, waitApp: false });
  const dir = useRef<1 | -1>(1);
  const cardRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const [cardSize, setCardSize] = useState({ width: 360, height: 220 });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    restoreFocus.current = document.activeElement as HTMLElement | null;
    return () => { try { restoreFocus.current?.focus?.({ preventScroll: true }); } catch { /* element gone */ } };
  }, []);

  // Location (path + query) and viewport, polled lightly: query-only changes don't always change the pathname hook.
  useEffect(() => {
    const read = () => {
      setLoc((cur) => (cur.path === window.location.pathname && cur.search === window.location.search ? cur : { path: window.location.pathname, search: window.location.search }));
      setView((v) => (v.width === window.innerWidth && v.height === window.innerHeight ? v : { width: window.innerWidth, height: window.innerHeight }));
    };
    read();
    const id = setInterval(() => { read(); setTick((t) => (t + 1) % 1_000_000); }, 250);
    window.addEventListener("resize", read);
    return () => { clearInterval(id); window.removeEventListener("resize", read); };
  }, [pathname]);

  const go = useCallback((i: number, opts?: { waitApp?: boolean; vars?: Record<string, string> }) => {
    if (i >= steps.length) { finishTour(tour.id); return; }
    const next = Math.max(0, i);
    dir.current = next >= index ? 1 : -1;
    nav.current = { allow: !opts?.waitApp, pending: null, since: Date.now(), waitApp: Boolean(opts?.waitApp) };
    setDone(false);
    setRect(null);
    setPhase({ kind: "route" });
    setActive({ id: tour.id, index: next, vars: { ...vars, ...(opts?.vars ?? {}) } });
  }, [steps.length, finishTour, tour.id, index, setActive, vars]);

  const close = useCallback(() => {
    closeTour(tour.id, index);
    toast("Tour closed", { description: "Pick up where you left off from the Learning Center.", action: { label: "Resume", onClick: () => setActive({ id: tour.id, index, vars }) } });
  }, [closeTour, tour.id, index, setActive, vars]);

  // ── Phase machine: get to the right page, then find the element ──
  useEffect(() => {
    if (phase.kind === "shown") {
      // Re-locate if the element disappeared (re-render, navigation) or the route changed underneath.
      if (step.route && !routeMatches(step.route, loc.path, loc.search)) setPhase({ kind: "route" });
      else if (phase.el && !phase.el.isConnected) setPhase({ kind: "locating", since: Date.now() });
      // Shown without its element (page still loading)? Attach as soon as it appears.
      else if (!phase.el && step.target) { const el = findTarget(step.target); if (el) setPhase({ kind: "shown", el }); }
      return;
    }
    if (phase.kind === "route" || phase.kind === "waiting" || phase.kind === "paused") {
      const onRoute = !step.route || routeMatches(step.route, loc.path, loc.search);
      if (onRoute) { nav.current.pending = null; setPhase({ kind: "locating", since: Date.now() }); return; }
      const resolved = resolveRoute(step.route!, vars);
      const n = nav.current;
      const waited = Date.now() - n.since;
      if (n.waitApp && waited < 15_000) { if (phase.kind !== "waiting") setPhase({ kind: "waiting" }); return; }
      if (n.allow && resolved) {
        n.allow = false; n.pending = resolved; n.since = Date.now();
        router.push(resolved);
        setPhase({ kind: "waiting" });
        return;
      }
      if (n.pending && waited < NAV_WAIT_MS) { if (phase.kind !== "waiting") setPhase({ kind: "waiting" }); return; }
      const reason = resolved ? "left" : "needs-record";
      if (phase.kind !== "paused" || phase.reason !== reason) setPhase({ kind: "paused", reason });
      return;
    }
    if (phase.kind === "locating") {
      if (!step.target) { setPhase({ kind: "shown", el: null }); return; }
      const el = findTarget(step.target);
      if (el) { setPhase({ kind: "shown", el }); return; }
      if (Date.now() - phase.since < LOCATE_MS) return; // keep polling (tick)
      if (step.optional) {
        const nextIndex = index + dir.current;
        if (nextIndex >= 0 && nextIndex < steps.length) { go(nextIndex); return; }
        if (nextIndex >= steps.length) { finishTour(tour.id); return; }
      }
      setPhase({ kind: "shown", el: null });
    }
  }, [phase, step, loc, vars, tick, router, index, steps.length, go, finishTour, tour.id]);

  // Scroll the target into view once, then follow it every frame (scrolling, resizing, layout shifts).
  useEffect(() => {
    if (phase.kind !== "shown" || !phase.el) { setRect(null); return; }
    const el = phase.el;
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight;
    if (r.top < 72 || r.bottom > vh - 24) el.scrollIntoView({ block: r.height > vh * 0.7 ? "start" : "center", behavior: reducedMotion() ? "auto" : "smooth" });
    let raf = 0;
    const loop = () => {
      const b = el.getBoundingClientRect();
      setRect((cur) => (cur && Math.abs(cur.top - b.top) < 0.5 && Math.abs(cur.left - b.left) < 0.5 && Math.abs(cur.width - b.width) < 0.5 && Math.abs(cur.height - b.height) < 0.5 ? cur : { top: b.top, left: b.left, width: b.width, height: b.height }));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  // Interactive steps.
  useEffect(() => {
    if (phase.kind !== "shown") return;
    const action = step.action;
    if (!action) return;
    const el = phase.el;
    if (action.kind === "click" && el) {
      const onClick = (e: MouseEvent) => {
        if (!el.contains(e.target as Node)) return;
        setDone(true);
        setTimeout(() => go(index + 1), 350);
      };
      document.addEventListener("click", onClick, true);
      return () => document.removeEventListener("click", onClick, true);
    }
    if (action.kind === "input" && el) {
      const check = () => setDone(hasValue(el));
      check();
      el.addEventListener("input", check);
      el.addEventListener("change", check);
      return () => { el.removeEventListener("input", check); el.removeEventListener("change", check); };
    }
    if (action.kind === "event") {
      const onEvent = (e: Event) => {
        const d = (e as CustomEvent<TourEventDetail>).detail;
        if (d?.name !== action.event) return;
        setDone(true);
        go(index + 1, { waitApp: true, vars: d.vars });
      };
      window.addEventListener(TOUR_EVENT, onEvent);
      return () => window.removeEventListener(TOUR_EVENT, onEvent);
    }
  }, [phase, step, index, go]);

  // Focus: the card on each step; for typing steps, the field itself so people can start right away.
  const shownKey = phase.kind === "shown" ? `${index}` : null;
  useEffect(() => {
    if (shownKey === null) return;
    const t = setTimeout(() => {
      const el = phase.kind === "shown" ? phase.el : null;
      const field = step.action?.kind === "input" && el ? (el.matches("input, select, textarea") ? el : el.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea")) : null;
      if (field) field.focus({ preventScroll: true });
      else cardRef.current?.focus({ preventScroll: true });
    }, reducedMotion() ? 0 : 260);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey]);

  // Keyboard: ← → move, Esc closes. Arrows are left alone while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        if (document.querySelector("dialog[open]")) return; // let an open dialog close first
        e.preventDefault(); close(); return;
      }
      if (isTyping(document.activeElement)) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
      else if (e.key === "ArrowLeft" && index > 0) { e.preventDefault(); go(index - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, go, index]);

  // Card size for placement.
  useLayoutEffect(() => {
    const c = cardRef.current;
    if (!c) return;
    const ro = new ResizeObserver(() => setCardSize((s) => (s.width === c.offsetWidth && s.height === c.offsetHeight ? s : { width: c.offsetWidth, height: c.offsetHeight })));
    ro.observe(c);
    return () => ro.disconnect();
  }, [phase.kind]);

  if (typeof document === "undefined") return null;

  if (phase.kind === "paused" || phase.kind === "waiting") {
    return createPortal(
      <PausedPill tour={tour} waiting={phase.kind === "waiting"} needsRecord={phase.kind === "paused" && phase.reason === "needs-record"} step={step}
        onResume={() => { nav.current = { allow: true, pending: null, since: Date.now(), waitApp: false }; setPhase({ kind: "route" }); if (phase.kind === "paused" && phase.reason === "needs-record") router.push("/dashboard/quotes"); }}
        onEnd={close} />,
      document.body,
    );
  }
  if (phase.kind !== "shown") return null;

  const mobile = view.width < 640;
  const hole = rect ? {
    top: Math.max(4, rect.top - PAD), left: Math.max(4, rect.left - PAD),
    width: Math.min(view.width - 8, rect.width + PAD * 2), height: Math.min(view.height - 8, rect.height + PAD * 2),
  } : null;
  const anchored = Boolean(hole);
  let cardStyle: React.CSSProperties;
  if (!hole) cardStyle = { top: Math.max(12, (view.height - cardSize.height) / 2), left: Math.max(12, (view.width - cardSize.width) / 2) };
  else if (mobile) {
    const below = hole.top + hole.height / 2 < view.height * 0.55;
    cardStyle = below ? { bottom: 12, left: 12, right: 12 } : { top: 12, left: 12, right: 12 };
  } else {
    const p = placeCard(hole, cardSize, view, step.placement ?? "auto");
    cardStyle = { top: p.top, left: p.left };
  }

  return createPortal(
    <div className="tq-tour" data-tour-active={tour.id}>
      {/* Dimmed backdrop with a spotlight hole. Clicks outside the highlight are absorbed. */}
      {hole ? (
        <>
          <div aria-hidden className="tq-tour-hole pointer-events-none fixed z-[100] rounded-[10px] transition-[top,left,width,height] duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none" style={hole} data-pulse={step.action && !done ? "" : undefined} />
          <div aria-hidden className="fixed inset-x-0 top-0 z-[100]" style={{ height: hole.top }} />
          <div aria-hidden className="fixed inset-x-0 bottom-0 z-[100]" style={{ top: hole.top + hole.height }} />
          <div aria-hidden className="fixed z-[100]" style={{ top: hole.top, height: hole.height, left: 0, width: hole.left }} />
          <div aria-hidden className="fixed z-[100]" style={{ top: hole.top, height: hole.height, left: hole.left + hole.width, right: 0 }} />
        </>
      ) : (
        <div aria-hidden className="tq-tour-dim fixed inset-0 z-[100] animate-[fade-in_200ms_ease-out] motion-reduce:animate-none" />
      )}

      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tq-tour-title"
        aria-describedby="tq-tour-body"
        tabIndex={-1}
        className={cn(
          "fixed z-[101] w-auto rounded-2xl border bg-card text-foreground shadow-[0_24px_64px_-16px_rgba(0,0,0,0.45),0_0_0_1px_rgba(0,0,0,0.02)] outline-none",
          "transition-[top,left] duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none",
          !mobile && "w-[min(380px,calc(100vw-24px))]",
        )}
        style={cardStyle}
      >
        <div key={step.id} className="animate-[tour-in_240ms_cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none">
          <div className="flex items-start justify-between gap-3 px-5 pt-4">
            <p className="flex min-w-0 items-center gap-1.5 text-[11.5px] font-medium text-primary">
              <Compass className="size-3.5 shrink-0" /><span className="truncate">{tour.title}</span>
              {tour.practice && <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Practice</span>}
            </p>
            <button type="button" onClick={close} aria-label="Close tour" className="-me-1.5 -mt-0.5 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button>
          </div>
          <div className="px-5 pt-1.5 pb-4">
            <h2 id="tq-tour-title" className="text-[15.5px] font-semibold tracking-tight text-balance">{step.title}</h2>
            <p id="tq-tour-body" className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{step.body}</p>
            {!anchored && step.target && <p className="mt-2 rounded-md bg-muted px-2.5 py-1.5 text-[12px] text-muted-foreground">This part isn't on screen right now — it may appear later or on a wider screen.</p>}
            {step.tip && <p className="mt-2.5 flex items-start gap-1.5 text-[12px] text-muted-foreground"><Keyboard className="mt-0.5 size-3.5 shrink-0" />{step.tip}</p>}
            {step.action && (
              <p className={cn("mt-3 flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[12.5px] font-medium transition-colors", done ? "border-success/30 bg-success/10 text-success" : "border-primary/25 bg-primary-soft/60 text-primary")} aria-live="polite">
                {done ? <Check className="size-3.5 shrink-0" strokeWidth={3} /> : <Hand className="size-3.5 shrink-0" />}
                {done ? "Done" : step.action.hint}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 border-t px-5 py-3">
            <Progress index={index} total={steps.length} />
            <div className="flex items-center gap-1.5">
              {index > 0 && <Button variant="ghost" size="sm" onClick={() => go(index - 1)} aria-label="Previous step"><ArrowLeft className="size-3.5" /><span className="hidden sm:inline">Back</span></Button>}
              {index === steps.length - 1 ? (
                <Button size="sm" onClick={() => finishTour(tour.id)}><Check className="size-3.5" /> Finish</Button>
              ) : step.action && !done ? (
                <Button size="sm" variant="outline" onClick={() => go(index + 1)} title="Skip this step">Skip step <ArrowRight className="size-3.5" /></Button>
              ) : (
                <Button size="sm" onClick={() => go(index + 1)}>Next <ArrowRight className="size-3.5" /></Button>
              )}
            </div>
          </div>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">{`Step ${index + 1} of ${steps.length}: ${step.title}`}</p>
    </div>,
    document.body,
  );
}

function Progress({ index, total }: { index: number; total: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2" aria-hidden>
      {total <= 12 ? (
        <span className="flex items-center gap-1">
          {Array.from({ length: total }, (_, i) => (
            <span key={i} className={cn("h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none", i === index ? "w-4 bg-primary" : i < index ? "w-1.5 bg-primary/45" : "w-1.5 bg-border")} />
          ))}
        </span>
      ) : (
        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${((index + 1) / total) * 100}%` }} /></span>
      )}
      <span className="text-[11.5px] text-muted-foreground tabular-nums">{index + 1}/{total}</span>
    </div>
  );
}

function PausedPill({ tour, step, waiting, needsRecord, onResume, onEnd }: { tour: TourDef; step: TourStep; waiting: boolean; needsRecord: boolean; onResume: () => void; onEnd: () => void }) {
  return (
    <div role="status" className="fixed inset-x-3 bottom-4 z-[101] mx-auto flex max-w-md animate-[tour-in_200ms_ease-out] items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.35)] motion-reduce:animate-none sm:bottom-6">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">{waiting ? <span className="size-3 animate-spin rounded-full border-2 border-primary border-t-transparent" /> : <Pause className="size-3.5" />}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold">{waiting ? "Opening the next page…" : `${tour.title} paused`}</p>
        <p className="truncate text-[12px] text-muted-foreground">{waiting ? step.title : needsRecord ? "Create the quotation, or open one to continue." : "You left the page this step is on."}</p>
      </div>
      {!waiting && <Button size="sm" onClick={onResume}>{needsRecord ? "Open quotations" : "Resume"}</Button>}
      <Button size="sm" variant="ghost" onClick={onEnd} aria-label="End tour"><X className="size-4" /></Button>
    </div>
  );
}
