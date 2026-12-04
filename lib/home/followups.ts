import { CATEGORIES, type ItemCategory } from "@/lib/quote-config";
import { round2 } from "@/lib/pricing";
import { CURRENCY_CODES } from "@/lib/currency";
import type { ImportRow } from "@/lib/ai/import-rows";

/**
 * Follow-up commands on extracted services ("add a 15% margin", "remove the
 * second hotel", "convert to USD"…). Plain rules, no AI: every change is
 * calculated by TripQuote, applied to the latest Smart Import result, and
 * can be undone. Nothing here invents a value — services without a stated
 * cost or currency are skipped and reported.
 */
export type FollowUp =
  | { kind: "create_quote" }
  | { kind: "add_to_quote"; term: string }
  | { kind: "price"; pct: number; mode: "margin" | "markup" }
  | { kind: "convert"; currency: string }
  | { kind: "remove"; category: ItemCategory | null; ordinal: number | null; all: boolean; term: string }
  | { kind: "save_package"; name: string }
  | { kind: "compare" }
  | { kind: "approve_all" };

export const FOLLOW_UP_LABEL: Record<FollowUp["kind"], string> = {
  create_quote: "Create a quotation from these services",
  add_to_quote: "Add these services to an existing quotation",
  price: "Set selling prices",
  convert: "Convert prices",
  remove: "Remove services",
  save_package: "Save as a reusable package",
  compare: "Compare the offers",
  approve_all: "Approve all services",
};

const REFS = /\b(these|this|those|them|it|all|services?|items?|extracted|imported|above|offers?|results?)\b/;
const CAT_WORDS: [RegExp, ItemCategory][] = [
  [/\bflights?\b|\bair(?:line)? ?tickets?\b/, "flight"],
  [/\bhotels?\b|\baccommodations?\b|\bstays?\b|\brooms?\b/, "hotel"],
  [/\btransfers?\b|\bpick-?ups?\b|\bshuttles?\b/, "transfer"],
  [/\bactivit(?:y|ies)\b|\btours?\b|\bexcursions?\b/, "activity"],
  [/\binsurances?\b/, "insurance"],
];
const ORDINALS: Record<string, number> = {
  first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5,
  sixth: 6, "6th": 6, seventh: 7, "7th": 7, eighth: 8, "8th": 8, ninth: 9, "9th": 9, tenth: 10, "10th": 10, last: -1,
};
const CURRENCY_NAMES: Record<string, string> = {
  dollar: "USD", dollars: "USD", usd: "USD", "us dollars": "USD", euro: "EUR", euros: "EUR", eur: "EUR",
  pound: "GBP", pounds: "GBP", sterling: "GBP", gbp: "GBP", shekel: "ILS", shekels: "ILS", nis: "ILS", ils: "ILS",
  dirham: "AED", dirhams: "AED", aed: "AED", baht: "THB", thb: "THB",
};
const SUPPORTED = new Set<string>(CURRENCY_CODES);

const clean = (s: string) => s.replace(/[“”"'.!?]+/g, " ").replace(/\s+/g, " ").trim();

/** Reads a follow-up command. Only call it while a Smart Import result is on screen. */
export function parseFollowUp(raw: string): FollowUp | null {
  const t = raw.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 400);
  if (!t || t.length > 300) return null;

  // Percentages: "add a 15% profit margin", "apply 20 percent markup", "markup of 12%".
  const pct = t.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:%|percent|per ?cent)/);
  if (pct && /\b(margin|mark-?up|profit|commission)\b/.test(t)) {
    const n = Number(pct[1]!.replace(",", "."));
    const mode = /\bmark-?up\b/.test(t) ? "markup" : "margin";
    if (Number.isFinite(n) && n >= 0 && (mode === "markup" ? n <= 1000 : n < 100)) return { kind: "price", pct: n, mode };
  }

  // Currency conversion: "convert all prices to USD", "show everything in euros".
  const cur = t.match(/\b(?:convert|change|switch|show|put|express|display)\b.*?\b(?:to|into|in)\s+([a-z]{3}|us dollars|dollars?|euros?|pounds?|sterling|shekels?|nis|dirhams?|baht)\b/);
  if (cur) {
    const code = CURRENCY_NAMES[cur[1]!] ?? cur[1]!.toUpperCase();
    if (SUPPORTED.has(code)) return { kind: "convert", currency: code };
  }

  if (/^(?:please\s+)?compare\b/.test(t) || /\bwhich (?:offer|supplier|one) is (?:cheaper|better)\b/.test(t)) return { kind: "compare" };

  if (/^(?:please\s+)?(?:approve|accept|confirm|mark)\b.*\b(all|everything|these|them)\b/.test(t) && !/\bquot/.test(t)) return { kind: "approve_all" };

  // Removal: "remove the second hotel", "delete the flights", "drop hotel 2", "remove the Hilton".
  const rm = t.match(/^(?:please\s+)?(?:remove|delete|drop|exclude|discard|take out|get rid of)\s+(.+)$/);
  if (rm) {
    let rest = rm[1]!;
    let category: ItemCategory | null = null;
    let plural = false;
    for (const [re, c] of CAT_WORDS) {
      const m = rest.match(re);
      if (m) { category = c; plural = /s$/.test(m[0]) && !/^(?:insurance|pass|bus)$/.test(m[0]); rest = rest.replace(re, " "); break; }
    }
    let ordinal: number | null = null;
    const ord = rest.match(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|\d{1,2}(?:st|nd|rd|th))\b/) ?? rest.match(/(?:#|no\.?\s*|number\s+)?\b(\d{1,2})\b/);
    if (ord) {
      const w = ord[1]!;
      ordinal = ORDINALS[w] ?? (Number.parseInt(w, 10) || null);
      rest = rest.replace(ord[0], " ");
    }
    const all = /\b(all|every|both)\b/.test(rest) || (plural && ordinal === null);
    const term = clean(rest.replace(/\b(the|a|an|all|every|both|one|ones|service|services|item|items|from|list|this|that|these|those|of|please|it|them|number|no)\b/g, " "));
    if (category || ordinal !== null || term.length >= 2) return { kind: "remove", category, ordinal, all, term: category || ordinal !== null ? "" : term };
    return null;
  }

  // Save as a package: "save this as a reusable package called Bali Escape".
  if (/\bsave\b/.test(t) && /\b(package|template)\b/.test(t)) {
    const named = raw.match(/\b(?:called|named|as|titled)\s+[“"']?([^“”"']{2,120}?)[”"']?\s*$/i);
    const name = named && !/\b(package|template)\b/i.test(named[1]!) ? clean(named[1]!) : "";
    return { kind: "save_package", name };
  }

  // Into an existing quotation: "add these services to my existing quotation", "add them to the Bali honeymoon quote".
  if (/^(?:please\s+)?(?:add|insert|put|append|move|copy)\b/.test(t) && /\b(?:to|into)\b/.test(t) && /\b(quot(?:e|ation)s?|proposals?|existing)\b/.test(t)) {
    const after = t.split(/\b(?:to|into)\b/).slice(1).join(" ");
    const term = clean(after.replace(/\b(my|the|an?|our|existing|current|open|quot(?:e|ation)s?|proposals?|for|please|one)\b/g, " "));
    return { kind: "add_to_quote", term };
  }

  // A new quotation: "create a quotation from these services", "turn this into a quote".
  if ((/\b(create|make|build|start|draft|prepare|turn|convert|generate)\b/.test(t) && /\b(quot(?:e|ation)|proposal)\b/.test(t) && REFS.test(t)) || /^(?:use|quote) (?:these|them|this)\b/.test(t)) {
    return { kind: "create_quote" };
  }
  return null;
}

/** A sentence describing what the command will do (shown in the composer hint). */
export function describeFollowUp(f: FollowUp): string {
  switch (f.kind) {
    case "price": return f.mode === "margin" ? `Set selling prices for a ${f.pct}% profit margin` : `Add a ${f.pct}% markup to supplier costs`;
    case "convert": return `Convert prices to ${f.currency} at ECB rates`;
    case "remove": return f.term ? `Remove “${f.term}”` : `Remove ${f.all ? "all" : f.ordinal === -1 ? "the last" : f.ordinal ? `#${f.ordinal}` : "the"} ${f.category ? CATEGORIES[f.category].label.toLowerCase() : "service"}${f.all ? "s" : ""}`;
    case "save_package": return f.name ? `Save as the package “${f.name}”` : FOLLOW_UP_LABEL.save_package;
    case "add_to_quote": return f.term ? `Add these services to “${f.term}”` : FOLLOW_UP_LABEL.add_to_quote;
    default: return FOLLOW_UP_LABEL[f.kind];
  }
}

// ── Transforms (pure) ───────────────────────────────────────────────

export const sellingPrice = (cost: number, pct: number, mode: "margin" | "markup") =>
  mode === "markup" ? round2(cost * (1 + pct / 100)) : round2(cost / (1 - pct / 100));

/** Sets selling prices from supplier cost. Services without a cost are left as they are. */
export function applyPricing(rows: ImportRow[], pct: number, mode: "margin" | "markup"): { rows: ImportRow[]; changed: number; skipped: string[] } {
  let changed = 0;
  const skipped: string[] = [];
  const next = rows.map((r) => {
    if (!r.include) return r;
    const cost = Number(r.unit_cost);
    if (!r.unit_cost || !Number.isFinite(cost) || cost <= 0) { skipped.push(r.title || "Untitled service"); return r; }
    changed++;
    return { ...r, unit_price: String(sellingPrice(cost, pct, mode)) };
  });
  return { rows: next, changed, skipped };
}

/**
 * Converts every priced service into `to`. `rates` holds units of each currency per 1 `to`
 * (ECB / Frankfurter format, base = `to`). Services with no stated currency, or with no rate, are not touched.
 */
export function convertRows(rows: ImportRow[], to: string, rates: Record<string, number>): { rows: ImportRow[]; changed: number; skipped: { title: string; why: string }[] } {
  let changed = 0;
  const skipped: { title: string; why: string }[] = [];
  const next = rows.map((r) => {
    if (!r.include || (!r.unit_cost && !r.unit_price)) return r;
    if (r.currency === to) return r;
    if (!r.currency) { skipped.push({ title: r.title, why: "no currency in the document" }); return r; }
    const rate = rates[r.currency];
    if (!rate || rate <= 0) { skipped.push({ title: r.title, why: `no exchange rate for ${r.currency}` }); return r; }
    const conv = (v: string) => (v ? String(round2(Number(v) / rate)) : v);
    changed++;
    return { ...r, unit_cost: conv(r.unit_cost), unit_price: conv(r.unit_price), currency: to, costNote: `Converted from ${r.currency} (ECB: 1 ${r.currency} = ${Math.round((1 / rate) * 10000) / 10000} ${to})` };
  });
  return { rows: next, changed, skipped };
}

/** Which rows a removal command means. `ambiguous` lists candidates when it can't tell. */
export function removalTargets(rows: ImportRow[], f: Extract<FollowUp, { kind: "remove" }>): { ids: string[]; ambiguous: ImportRow[] } {
  const live = rows.filter((r) => r.include);
  if (f.term) {
    const words = f.term.toLowerCase().split(" ").filter(Boolean);
    const hits = live.filter((r) => words.every((w) => `${r.title} ${r.details}`.toLowerCase().includes(w)));
    return hits.length ? { ids: hits.map((r) => r.id), ambiguous: [] } : { ids: [], ambiguous: [] };
  }
  const pool = f.category ? live.filter((r) => r.category === f.category) : live;
  if (!pool.length) return { ids: [], ambiguous: [] };
  if (f.ordinal !== null) {
    const r = f.ordinal === -1 ? pool[pool.length - 1] : pool[f.ordinal - 1];
    return { ids: r ? [r.id] : [], ambiguous: [] };
  }
  if (f.all || pool.length === 1) return { ids: pool.map((r) => r.id), ambiguous: [] };
  return { ids: [], ambiguous: pool };
}

// ── Offer comparison ─────────────────────────────────────────────────

export interface OfferSummary {
  label: string;
  services: number;
  byCategory: Partial<Record<ItemCategory, number>>;
  /** Supplier cost per currency, summed only from services with a stated cost. */
  cost: Record<string, number>;
  /** Cost in the comparison currency (null when any priced service couldn't be converted). */
  costIn: number | null;
  unpriced: number;
  needsCheck: number;
  titles: string[];
}

/** Groups services into offers (one per source file) and totals what the documents state. */
export function summarizeOffers(groups: { label: string; rows: ImportRow[] }[], base: string, rates: Record<string, number>): OfferSummary[] {
  return groups.map(({ label, rows }) => {
    const live = rows.filter((r) => r.include);
    const cost: Record<string, number> = {};
    let costIn: number | null = 0;
    let unpriced = 0;
    const byCategory: Partial<Record<ItemCategory, number>> = {};
    for (const r of live) {
      byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
      const c = Number(r.unit_cost);
      if (!r.unit_cost || !Number.isFinite(c)) { unpriced++; continue; }
      const total = c * (Number(r.quantity) || 1);
      const cur = r.currency ?? "?";
      cost[cur] = round2((cost[cur] ?? 0) + total);
      if (costIn !== null) {
        if (r.currency === base) costIn += total;
        else if (r.currency && rates[r.currency]) costIn += total / rates[r.currency]!;
        else costIn = null;
      }
    }
    return {
      label, services: live.length, byCategory, cost, costIn: costIn === null ? null : round2(costIn), unpriced,
      needsCheck: live.filter((r) => r.confidence !== "high" || r.uncertain.length > 0).length,
      titles: live.map((r) => r.title).slice(0, 12),
    };
  });
}

/** A neutral reading of the comparison — only what the figures support. */
export function compareVerdict(offers: OfferSummary[], base: string): string | null {
  if (offers.length < 2) return null;
  const complete = offers.filter((o) => o.unpriced === 0 && o.costIn !== null && o.services > 0);
  if (complete.length < 2) return "Not every offer states a price for every service, so the totals can't be compared fairly yet.";
  const sorted = [...complete].sort((a, b) => a.costIn! - b.costIn!);
  const [lo, hi] = [sorted[0]!, sorted[sorted.length - 1]!];
  if (hi.costIn! - lo.costIn! < 0.005) return "Both offers cost the same in supplier prices.";
  const sameShape = JSON.stringify(Object.keys(lo.byCategory).sort()) === JSON.stringify(Object.keys(hi.byCategory).sort());
  const diff = round2(hi.costIn! - lo.costIn!);
  return `${lo.label} is ${new Intl.NumberFormat("en", { style: "currency", currency: base, maximumFractionDigits: 0 }).format(diff)} lower in stated supplier cost than ${hi.label}${sameShape ? "" : " — but they don't include the same kinds of services, so check what each covers"}.`;
}
