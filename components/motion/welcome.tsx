"use client";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/logo";
import { prefersReducedMotion } from "@/lib/motion/tokens";
import { WELCOME_COOKIE } from "@/lib/motion/welcome";

/** Total ~1s: logo + greeting (0–650ms), then the overlay fades while the workspace rises (650–1000ms). */
const HOLD_MS = 650;
const FADE_MS = 340;

function readAndClearWelcome(): "new" | "back" | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${WELCOME_COOKIE}=([^;]*)`));
  if (!m) return null;
  document.cookie = `${WELCOME_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
  return m[1] === "new" ? "new" : "back";
}

/**
 * Branded transition shown once, right after a successful sign-in (the
 * sign-in action sets a short-lived one-time cookie). Refreshes and normal
 * navigation never replay it. It sits over the already-rendered workspace,
 * never blocks clicks, and adds no waiting time to loading.
 */
export function WelcomeTransition({ firstName }: { firstName: string }) {
  const [kind, setKind] = useState<"new" | "back" | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [announce, setAnnounce] = useState("");

  // Read the one-time cookie once. Timers live in a separate effect keyed on
  // `kind`, so a re-run of effects (React dev double-invoke, re-render) can
  // never leave the overlay stuck on screen.
  useEffect(() => {
    const k = readAndClearWelcome();
    if (!k) return;
    const text = k === "new" ? `Welcome to TripQuote${firstName ? `, ${firstName}` : ""}` : `Welcome back${firstName ? `, ${firstName}` : ""}`;
    setAnnounce(`Signed in. ${text}.`);
    if (!prefersReducedMotion()) setKind(k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!kind) return;
    const root = document.documentElement;
    root.setAttribute("data-welcome", "");
    const t1 = setTimeout(() => setLeaving(true), HOLD_MS);
    const t2 = setTimeout(() => setKind(null), HOLD_MS + FADE_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [kind]);

  // The workspace-reveal attribute outlives the overlay briefly so the sidebar/main entrance finishes.
  useEffect(() => {
    if (kind !== null || !leaving) return;
    const root = document.documentElement;
    const t = setTimeout(() => root.removeAttribute("data-welcome"), 600);
    return () => { clearTimeout(t); root.removeAttribute("data-welcome"); };
  }, [kind, leaving]);

  return (
    <>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
      {kind && (
        <div aria-hidden className="tq-welcome pointer-events-none fixed inset-0 z-[95] grid place-items-center bg-background" data-leaving={leaving || undefined}>
          <div className="tq-welcome-glow absolute inset-0" />
          <div className="relative flex flex-col items-center text-center">
            <span className="tq-welcome-logo"><LogoMark className="size-14 drop-shadow-[0_12px_28px_color-mix(in_srgb,var(--primary)_45%,transparent)]" /></span>
            <p className="tq-welcome-text mt-5 text-[22px] font-semibold tracking-tight">
              {kind === "new" ? "Welcome to TripQuote" : "Welcome back"}{firstName && <span className="ai-gradient-text">, {firstName}</span>}
            </p>
            <p className="tq-welcome-text mt-1 text-[13px] text-muted-foreground" style={{ animationDelay: "220ms" }}>Your workspace is ready.</p>
          </div>
        </div>
      )}
    </>
  );
}

/** Branded loader for full-workspace loading states (route-level loading.tsx). */
export function WorkspaceLoader({ label = "Loading your workspace" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-[50vh] place-items-center">
      <div className="flex flex-col items-center gap-3">
        <span className="relative grid place-items-center">
          <span aria-hidden className="tq-ring-glow absolute -inset-4 rounded-full" />
          <LogoMark className="relative size-9" />
        </span>
        <span className="text-[12.5px] text-muted-foreground">{label}…</span>
      </div>
    </div>
  );
}
