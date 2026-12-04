/**
 * TripQuote motion tokens — the single source of truth for timing and easing.
 * The same values exist as CSS custom properties in app/globals.css
 * (--motion-*), so CSS and JS animations stay in step. Change both together.
 */
export const DURATION = {
  /** Hover, press, focus, toggles. */
  micro: 140,
  /** Dropdowns, popovers, tooltips. */
  popover: 180,
  /** Dialogs, drawers, panels. */
  dialog: 240,
  /** Route changes inside the app. */
  page: 200,
  /** Number counters and chart value changes. */
  value: 450,
  /** Major success moments. */
  success: 560,
} as const;

export const EASING = {
  /** Default: quick start, soft landing. */
  standard: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  /** Elements entering the screen. */
  enter: "cubic-bezier(0.16, 1, 0.3, 1)",
  /** Elements leaving the screen. */
  exit: "cubic-bezier(0.4, 0, 1, 1)",
} as const;

/** Small, consistent movement distances (px) — never large slides. */
export const DISTANCE = { xs: 2, sm: 4, md: 8 } as const;

/** Minimum time between two checklist items being revealed, so steps that finish in the same frame stay readable. */
export const STEP_REVEAL_MS = 90;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Cubic ease-out used by counters — matches EASING.standard closely enough for numbers. */
export const easeOutCubic = (p: number) => 1 - Math.pow(1 - p, 3);
