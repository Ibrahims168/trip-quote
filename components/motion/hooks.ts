"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { DURATION, easeOutCubic, prefersReducedMotion } from "@/lib/motion/tokens";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** Live reduced-motion preference (false on the server). */
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}

/**
 * Keeps something mounted while it animates out. `state` is "enter" while
 * open and "exit" during the closing animation; `mounted` turns false after.
 */
export function usePresence(open: boolean, exitMs: number = DURATION.dialog) {
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<"enter" | "exit">(open ? "enter" : "exit");
  useEffect(() => {
    if (open) { setMounted(true); setState("enter"); return; }
    setState("exit");
    if (prefersReducedMotion()) { setMounted(false); return; }
    const t = setTimeout(() => setMounted(false), exitMs);
    return () => clearTimeout(t);
  }, [open, exitMs]);
  return { mounted: mounted || open, state };
}

/**
 * Smoothly tweens a number toward `value` (KPI counters, totals). The first
 * render shows the real value — no count-up from zero on page load, so
 * figures are readable immediately; later changes animate. Reduced motion jumps.
 */
export function useTween(value: number, ms: number = DURATION.value) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (prefersReducedMotion() || from.current === value || !Number.isFinite(value)) { from.current = value; setV(value); return; }
    const start = performance.now(), a = from.current, b = value;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setV(a + (b - a) * easeOutCubic(p));
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = b; };
  }, [value, ms]);
  return v;
}

/** Seconds elapsed since `running` turned true — a truthful "working for 6s" signal. */
export function useElapsed(running: boolean) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) { setS(0); return; }
    const t0 = Date.now();
    const t = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [running]);
  return s;
}
