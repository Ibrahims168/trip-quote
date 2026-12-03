"use client";
/**
 * Browser helpers for TripQuote AI: JSON calls, streamed text, and the
 * hand-off that carries an AI draft into the quotation editor. The hand-off
 * lives in sessionStorage (this tab only) and is consumed once — the agent
 * still reviews and saves the quotation explicitly.
 */
import type { ItemCategory } from "@/lib/quote-config";
import type { TripProfile } from "@/lib/trip-profile";

export class AiClientError extends Error {
  constructor(message: string, public code?: string, public status?: number) { super(message); }
}

export async function aiPost<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new AiClientError("Cancelled.", "aborted");
    throw new AiClientError("Couldn't reach TripQuote. Check your connection.", "network");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiClientError(data.error || "The AI request failed.", data.code, res.status);
  return data as T;
}

export async function aiUpload<T>(url: string, form: FormData, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", body: form, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new AiClientError("Cancelled.", "aborted");
    throw new AiClientError("Couldn't upload. Check your connection.", "network");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiClientError(data.error || "The upload failed.", data.code, res.status);
  return data as T;
}

const ERR = /\n*\[\[error:([^\]]*)\]\]\s*$/;

/** Streams a text response; resolves with the full text. Throws AiClientError on failure. */
export async function aiStream(url: string, body: unknown, onText: (full: string) => void, signal?: AbortSignal): Promise<{ text: string; headers: Headers }> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new AiClientError("Stopped.", "aborted");
    throw new AiClientError("Couldn't reach TripQuote. Check your connection.", "network");
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new AiClientError(data.error || "The AI request failed.", data.code, res.status);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += dec.decode(value, { stream: true });
      onText(text.replace(ERR, ""));
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") return { text: text.replace(ERR, ""), headers: res.headers };
    throw new AiClientError("The response was interrupted.", "network");
  }
  const m = ERR.exec(text);
  if (m) throw Object.assign(new AiClientError(m[1] || "The AI response failed."), { partial: text.replace(ERR, "") });
  return { text, headers: res.headers };
}

// ── Hand-off into the quotation editor ──────────────────────────────
export interface HandoffItem {
  category: ItemCategory;
  title: string;
  description?: string;
  details?: Record<string, string>;
  quantity?: number | null;
  unit_cost?: number | null;
  unit_price?: number | null;
}
export interface HandoffDay { title: string; location?: string; description?: string; accommodation?: string; transport?: string; activities?: string[] }

export interface AiHandoff {
  v: 1;
  /** "new" or the id of the quotation to add to. */
  target: string;
  source: "quote_builder" | "smart_import" | "itinerary";
  createdAt: number;
  fields?: {
    title?: string; destination?: string; start_date?: string | null; end_date?: string | null;
    adults?: number | null; children?: number | null; currency?: string | null; intro?: string;
    included?: string[]; notes_internal?: string; trip_profile?: TripProfile;
  };
  items?: HandoffItem[];
  days?: HandoffDay[];
  /** Shown in the editor banner so the agent knows what to double-check. */
  checks?: string[];
}

const KEY = "tq-ai-handoff";

export function writeHandoff(h: Omit<AiHandoff, "v" | "createdAt">) {
  try { window.sessionStorage.setItem(KEY, JSON.stringify({ ...h, v: 1, createdAt: Date.now() })); } catch { /* storage disabled */ }
}

/** Reads and removes the hand-off if it targets this quotation and is under 30 minutes old. */
export function takeHandoff(target: string): AiHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const h = JSON.parse(raw) as AiHandoff;
    if (h.v !== 1 || h.target !== target || Date.now() - h.createdAt > 30 * 60_000) return null;
    window.sessionStorage.removeItem(KEY);
    return h;
  } catch {
    return null;
  }
}

export const handoffUrl = (target: string) => (target === "new" ? "/dashboard/quotes/new?mode=advanced&from=ai" : `/dashboard/quotes/${target}?from=ai`);
