"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { mergeStates, normalizeState, onboardingKey, resetState, type OnboardingState, type ResetScope } from "@/lib/onboarding/state";
import { TOUR_BY_ID, NEXT_TOUR, stepsFor, type Caps } from "@/lib/onboarding/tours";
import { resetOnboarding, saveOnboarding } from "@/app/dashboard/onboarding-actions";
import { TourRunner } from "./tour";
import { ContextualTip } from "./contextual-tip";

// The setup assistant is only needed once — keep it out of the main bundle.
const SetupWizard = dynamic(() => import("./wizard").then((m) => m.SetupWizard), { ssr: false });

export interface WizardAgency {
  id: string; name: string; email: string | null; phone: string | null; whatsapp: string | null; website: string | null; address: string | null;
  logo_url: string | null; brand_color: string; default_currency: string;
}

export interface OnboardingBootProps {
  state: OnboardingState;
  synced: boolean;
  fresh: boolean;
  existingUser: boolean;
  caps: Caps;
}

export interface ActiveTour { id: string; index: number; vars: Record<string, string>; /** Restored after a full page load. */ restored?: boolean }

interface Ctx {
  state: OnboardingState;
  caps: Caps;
  /** Saved to the account (true) or only on this device. */
  synced: boolean;
  existingUser: boolean;
  ready: boolean;
  update: (fn: (s: OnboardingState) => OnboardingState) => void;
  active: ActiveTour | null;
  startTour: (id: string, opts?: { resume?: boolean }) => void;
  setActive: (a: ActiveTour | null) => void;
  finishTour: (id: string) => void;
  closeTour: (id: string, step: number) => void;
  wizardOpen: boolean;
  openWizard: () => void;
  closeWizard: () => void;
  dismissTip: (id: string) => void;
  markSeen: (feature: string) => void;
  confirm: (what: string) => void;
  reset: (scope: ResetScope) => Promise<void>;
  viewGuide: (slug: string) => void;
  setGuideDone: (slug: string, done: boolean) => void;
  agency: WizardAgency;
  firstName: string;
}

const OnboardingCtx = createContext<Ctx | null>(null);

/** Use inside the dashboard. */
export function useOnboarding(): Ctx {
  const c = useContext(OnboardingCtx);
  if (!c) throw new Error("useOnboarding must be used inside OnboardingProvider");
  return c;
}
/** Safe anywhere (returns null outside the dashboard). */
export const useOnboardingOptional = () => useContext(OnboardingCtx);

const TOUR_SESSION = "tq-tour";

export function OnboardingProvider({ boot, userId, agency, firstName, children }: { boot: OnboardingBootProps; userId: string; agency: WizardAgency; firstName: string; children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const key = onboardingKey(userId, agency.id);
  const [state, setState] = useState<OnboardingState>(boot.state);
  const [synced, setSynced] = useState(boot.synced);
  const [ready, setReady] = useState(false);
  const [active, setActiveState] = useState<ActiveTour | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stateRef = useRef(state);
  stateRef.current = state;

  const persist = useCallback((next: OnboardingState, immediate = false) => {
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode */ }
    // Without the onboarding table (migration not applied) progress lives on this device only —
    // don't send a server request that's bound to fail (it would also hold up navigation).
    if (!boot.synced) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const res = await saveOnboarding(stateRef.current).catch(() => null);
      if (res?.ok) {
        setSynced(true);
        // Fold in anything another device saved meanwhile.
        setState((cur) => {
          const merged = mergeStates(res.state, cur);
          try { window.localStorage.setItem(key, JSON.stringify(merged)); } catch { /* ignore */ }
          return merged;
        });
      } else setSynced(false);
    }, immediate ? 0 : 700);
  }, [key, boot.synced]);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const update = useCallback((fn: (s: OnboardingState) => OnboardingState) => {
    setState((cur) => {
      const next = normalizeState(fn(cur));
      persist(next);
      return next;
    });
  }, [persist]);

  // Device copy: covers progress made before the migration was applied, and offline changes.
  useEffect(() => {
    let local: OnboardingState | null = null;
    try { const raw = window.localStorage.getItem(key); if (raw) local = normalizeState(JSON.parse(raw)); } catch { /* ignore */ }
    if (local) {
      const merged = mergeStates(boot.state, local);
      setState(merged);
      if (JSON.stringify(merged) !== JSON.stringify(boot.state)) persist(merged);
    } else if (boot.fresh) persist(boot.state);
    try {
      const t = sessionStorage.getItem(TOUR_SESSION);
      if (t) { const a = JSON.parse(t) as ActiveTour; if (TOUR_BY_ID.has(a.id)) setActiveState({ id: a.id, index: Math.max(0, Number(a.index) || 0), vars: a.vars ?? {}, restored: true }); }
    } catch { /* ignore */ }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setActive = useCallback((a: ActiveTour | null) => {
    setActiveState(a);
    try { if (a) sessionStorage.setItem(TOUR_SESSION, JSON.stringify({ id: a.id, index: a.index, vars: a.vars })); else sessionStorage.removeItem(TOUR_SESSION); } catch { /* ignore */ }
  }, []);

  const startTour = useCallback((id: string, opts?: { resume?: boolean }) => {
    const tour = TOUR_BY_ID.get(id);
    if (!tour) return;
    const why = tour.unavailable?.(boot.caps);
    if (why) { toast(why); return; }
    setWizardOpen(false);
    const saved = stateRef.current.tours[id];
    const count = stepsFor(tour, boot.caps).length;
    const index = opts?.resume && saved?.status === "dismissed" && saved.step !== undefined && saved.step < count ? saved.step : 0;
    setActive({ id, index, vars: {} });
  }, [boot.caps, setActive]);

  const finishTour = useCallback((id: string) => {
    const at = new Date().toISOString();
    update((s) => ({ ...s, tours: { ...s.tours, [id]: { status: "completed", at } }, lastTutorial: { id, at } }));
    setActive(null);
    const tour = TOUR_BY_ID.get(id);
    const next = NEXT_TOUR[id] ? TOUR_BY_ID.get(NEXT_TOUR[id]!) : undefined;
    const nextOpen = next && stateRef.current.tours[next.id]?.status !== "completed" && !next.unavailable?.(boot.caps);
    toast.success(`${tour?.title ?? "Tour"} complete`, {
      description: nextOpen ? `Up next: ${next!.title} (${next!.minutes} min)` : "Find every guide in the Learning Center.",
      action: nextOpen ? { label: "Start", onClick: () => startTour(next!.id) } : { label: "Learning Center", onClick: () => router.push("/dashboard/support/learn") },
    });
  }, [update, setActive, boot.caps, startTour, router]);

  const closeTour = useCallback((id: string, step: number) => {
    const at = new Date().toISOString();
    update((s) => (s.tours[id]?.status === "completed" ? s : { ...s, tours: { ...s.tours, [id]: { status: "dismissed", at, step } }, lastTutorial: { id, at } }));
    setActive(null);
  }, [update, setActive]);

  const openWizard = useCallback(() => { setActive(null); setWizardOpen(true); }, [setActive]);
  const closeWizard = useCallback(() => setWizardOpen(false), []);

  // Auto-open the setup assistant for newcomers only (after the device copy has been considered).
  useEffect(() => {
    if (!ready) return;
    const w = stateRef.current.wizard.status;
    if ((w === "pending" || w === "in_progress") && !active && !path.startsWith("/dashboard/quotes/new")) setWizardOpen(true);
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Links can start things: ?tour=<id> starts a tour, ?onboarding=1 opens the setup assistant.
  useEffect(() => {
    if (!ready) return;
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("tour");
    const o = sp.get("onboarding");
    if (!t && !o) return;
    const resume = sp.get("resume") === "1";
    for (const k of ["tour", "onboarding", "resume"]) sp.delete(k);
    const rest = sp.toString();
    router.replace(`${path}${rest ? `?${rest}` : ""}${window.location.hash}`, { scroll: false });
    if (t && TOUR_BY_ID.has(t)) startTour(t, { resume });
    else if (o === "1") openWizard();
  }, [ready, path, router, startTour, openWizard]);

  const dismissTip = useCallback((id: string) => update((s) => (s.tips.includes(id) ? s : { ...s, tips: [...s.tips, id] })), [update]);
  const markSeen = useCallback((f: string) => { if (!stateRef.current.seen.includes(f)) update((s) => ({ ...s, seen: [...s.seen, f] })); }, [update]);
  const confirm = useCallback((w: string) => { if (!stateRef.current.confirmed.includes(w)) update((s) => ({ ...s, confirmed: [...s.confirmed, w] })); }, [update]);
  const viewGuide = useCallback((slug: string) => update((s) => ({ ...s, learn: { ...s.learn, viewed: [{ slug, at: new Date().toISOString() }, ...s.learn.viewed.filter((v) => v.slug !== slug)] } })), [update]);
  const setGuideDone = useCallback((slug: string, done: boolean) => update((s) => ({ ...s, learn: { ...s.learn, completed: done ? [...new Set([...s.learn.completed, slug])] : s.learn.completed.filter((x) => x !== slug) } })), [update]);

  const reset = useCallback(async (scope: ResetScope) => {
    clearTimeout(saveTimer.current);
    setActive(null);
    const res = await resetOnboarding(scope, stateRef.current).catch(() => null);
    const next = res?.ok ? res.state : resetState(stateRef.current, scope, new Date().toISOString());
    setSynced(Boolean(res?.ok));
    setState(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ }
    router.refresh();
  }, [key, router, setActive]);

  const value = useMemo<Ctx>(() => ({
    state, caps: boot.caps, synced, existingUser: boot.existingUser, ready, update, active, startTour, setActive, finishTour, closeTour,
    wizardOpen, openWizard, closeWizard, dismissTip, markSeen, confirm, reset, viewGuide, setGuideDone, agency, firstName,
  }), [state, boot.caps, synced, boot.existingUser, ready, update, active, startTour, setActive, finishTour, closeTour, wizardOpen, openWizard, closeWizard, dismissTip, markSeen, confirm, reset, viewGuide, setGuideDone, agency, firstName]);

  return (
    <OnboardingCtx.Provider value={value}>
      {children}
      {ready && <TourRunner />}
      {ready && <ContextualTip />}
      {wizardOpen && <SetupWizard />}
    </OnboardingCtx.Provider>
  );
}
