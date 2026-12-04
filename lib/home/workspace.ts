/**
 * AI workspace data helpers — pure, so the numbers shown in conversation
 * cards are unit-tested and match the Overview page. Money is always
 * calculated here, never by a language model.
 */
import { decidedAt, sumMoney, type DashQuote, type Fx, type MoneySum } from "@/lib/dashboard/metrics";
import { effectiveStatus } from "@/lib/stats";

export interface RevenueReport {
  from: string;
  to: string;
  label: string;
  base: string;
  total: MoneySum;
  count: number;
  previous: MoneySum;
  previousCount: number;
  /** Converted daily totals (base currency). */
  daily: { date: string; value: number }[];
  top: { id: string; title: string; customer: string | null; amount: number; currency: string; date: string }[];
}

const DAY = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Accepted quotations decided within [from, to] (inclusive), with the same-length previous period for comparison. */
export function revenueReport(quotes: DashQuote[], from: string, to: string, label: string, fx: Fx): RevenueReport {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T23:59:59Z`);
  // Whole calendar days in the period (1 Dec–3 Dec = 3), and the same-length period just before it.
  const len = Math.max(1, Math.round((Date.parse(`${to}T00:00:00Z`) - start) / DAY) + 1);
  const prevStart = start - len * DAY, prevEnd = start - 1;

  const accepted = quotes.map((q) => ({ q, at: effectiveStatus(q) === "accepted" ? decidedAt(q) : null })).filter((x): x is { q: DashQuote; at: number } => x.at !== null && !Number.isNaN(x.at));
  const inRange = accepted.filter((x) => x.at >= start && x.at <= end);
  const inPrev = accepted.filter((x) => x.at >= prevStart && x.at <= prevEnd);

  const days = Math.min(400, len);
  const daily = Array.from({ length: days }, (_, i) => ({ date: isoDay(start + i * DAY), value: 0 }));
  for (const { q, at } of inRange) {
    const idx = Math.floor((at - start) / DAY);
    const rate = q.currency === fx.base ? 1 : fx.rates[q.currency];
    if (daily[idx] && rate) daily[idx]!.value += q.total / rate;
  }

  return {
    from, to, label, base: fx.base,
    total: sumMoney(inRange.map(({ q }) => ({ amount: q.total, currency: q.currency })), fx),
    count: inRange.length,
    previous: sumMoney(inPrev.map(({ q }) => ({ amount: q.total, currency: q.currency })), fx),
    previousCount: inPrev.length,
    daily,
    top: [...inRange].sort((a, b) => b.q.total - a.q.total).slice(0, 5).map(({ q, at }) => ({ id: q.id, title: q.title || q.reference, customer: q.customer?.full_name ?? null, amount: q.total, currency: q.currency, date: isoDay(at) })),
  };
}

/** % change, or null when there's nothing to compare against. */
export const change = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : null);

// ── Trip briefs (rule-based, for the itinerary tool) ─────────────────
export interface TripBrief { destination: string; days: number | null; adults: number; children: number; start: string | null }

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20 };
const num = (s: string | undefined) => (s ? (Number.isFinite(Number(s)) ? Number(s) : NUM[s.toLowerCase()] ?? null) : null);
const STOP = /^(?:a|an|the|my|our|me|us|day|days|night|nights|week|weeks|trip|itinerary|tour|plan|package|holiday|vacation|honeymoon|family|couple|two|adults?)$/i;

/** Pulls destination, length and travellers out of "Build a 10-day Japan itinerary for 2 adults". */
export function parseTripBrief(text: string): TripBrief {
  const t = text.replace(/\s+/g, " ").trim();
  const N = String.raw`(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|fifteen|twenty)`;
  const daysM = t.match(new RegExp(String.raw`\b${N}[\s-]*(day|night|week)s?\b`, "i"));
  let days: number | null = null;
  if (daysM) {
    const v = num(daysM[1])!;
    days = /night/i.test(daysM[2]!) ? v + 1 : /week/i.test(daysM[2]!) ? v * 7 : v;
    days = Math.max(1, Math.min(30, days));
  }
  const adultsM = t.match(new RegExp(String.raw`\b${N}\s+(?:adults?|people|persons?|pax|travell?ers?|guests)\b`, "i"));
  const kidsM = t.match(new RegExp(String.raw`\b${N}\s+(?:kids?|child(?:ren)?)\b`, "i"));
  const adults = adultsM ? num(adultsM[1])! : /\b(couple|honeymoon|two of us|me and my (?:wife|husband|partner))\b/i.test(t) ? 2 : /\bsolo\b/i.test(t) ? 1 : 2;

  // Destination: "to Japan", "in Kyoto and Osaka", "Japan itinerary", "10-day Japan trip".
  let destination = "";
  const prep = t.match(/\b(?:to|in|for|around|across|through|of)\s+((?:[A-Z][\p{L}'’.-]+)(?:(?:\s+(?:and|&)\s+|,\s*|\s+)[A-Z][\p{L}'’.-]+)*)/u);
  if (prep && !STOP.test(prep[1]!)) destination = prep[1]!;
  if (!destination) {
    const before = t.match(/((?:[A-Z][\p{L}'’.-]+\s+){0,2}[A-Z][\p{L}'’.-]+)\s+(?:itinerary|trip|tour|holiday|vacation|getaway|honeymoon|package)\b/u);
    if (before) destination = before[1]!.split(/\s+/).filter((w) => !STOP.test(w) && !/^(Build|Create|Make|Plan|Draft|Design|Prepare|Please|A|An|The)$/.test(w)).join(" ");
  }
  return { destination: destination.replace(/[.,!?]+$/, "").slice(0, 120), days, adults: Math.min(50, adults), children: kidsM ? Math.min(50, num(kidsM[1])!) : 0, start: null };
}
