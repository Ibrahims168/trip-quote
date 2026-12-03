/**
 * Lets app components tell a running tour that something happened (e.g. a
 * quotation was created) without knowing anything about tours. Harmless when
 * no tour is running.
 */
export const TOUR_EVENT = "tq:tour";

export interface TourEventDetail { name: string; vars?: Record<string, string> }

export function tourEvent(name: string, vars?: Record<string, string>) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<TourEventDetail>(TOUR_EVENT, { detail: { name, vars } }));
}
