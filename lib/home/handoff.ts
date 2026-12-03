/**
 * Hand-off from the Home command center to an existing workflow page
 * (Smart Paste, AI quotation builder, Smart Import).
 *
 * Files live only in memory, which survives client-side navigation but not a
 * reload. `autorun` (the user already confirmed an AI request on Home) is
 * also memory-only, so refreshing the destination page can never spend a
 * second AI request. Text is mirrored in sessionStorage so it isn't lost.
 */
export type HandoffKind = "smart_paste" | "ai_quote" | "ai_import";
export interface HomeHandoff { kind: HandoffKind; text: string; files: File[]; autorun: boolean }

const KEY = "tq-home-handoff";
let pending: (HomeHandoff & { at: number }) | null = null;

export function setHomeHandoff(h: HomeHandoff) {
  pending = { ...h, at: Date.now() };
  try { window.sessionStorage.setItem(KEY, JSON.stringify({ kind: h.kind, text: h.text.slice(0, 20_000), at: pending.at })); } catch { /* private mode */ }
}

export function takeHomeHandoff(kind: HandoffKind): HomeHandoff | null {
  let stored: { kind?: string; text?: string; at?: number } | null = null;
  try { stored = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null"); } catch { /* ignore */ }
  if (pending && pending.kind === kind && Date.now() - pending.at < 120_000) {
    const h = pending;
    pending = null;
    try { window.sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    return { kind: h.kind, text: h.text, files: h.files, autorun: h.autorun };
  }
  if (stored && stored.kind === kind && typeof stored.text === "string" && Date.now() - Number(stored.at) < 10 * 60_000) {
    try { window.sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    return { kind, text: stored.text, files: [], autorun: false };
  }
  return null;
}
