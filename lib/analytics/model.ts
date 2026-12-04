/**
 * The shared analytics model — ONE definition of every business metric, used
 * by the Overview, Analytics and the AI analyst so the same question always
 * gets the same number.
 *
 * Rules:
 *  - Every figure is derived from the agency's own records. Nothing is
 *    estimated unless it is labelled as a forecast with its assumptions.
 *  - Money in different currencies is only added together after conversion
 *    with real ECB rates; anything that couldn't be converted is reported
 *    separately (MoneySum.unconverted), never silently dropped or mixed.
 *  - Supplier costs, profit and margins are private: they're stripped on the
 *    server (see `redactPrivate`) for anyone who may not see them.
 */
import { effectiveStatus } from "@/lib/stats";
import type { ItemCategory, QuoteStatus } from "@/lib/quote-config";
import { decidedAt, sumMoney, toBase, type DashQuote, type Fx, type MoneySum } from "@/lib/dashboard/metrics";

export { sumMoney, toBase, type Fx, type MoneySum };

const DAY = 86_400_000;

export interface AItem { category: ItemCategory; quantity: number; unit_cost: number; unit_price: number; details?: Record<string, string> | null; title?: string }

export interface AQuote extends DashQuote {
  created_by: string | null;
  assigned_to: string | null;
  booking_status: "none" | "confirmed" | "cancelled";
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_cost: number;
  items: AItem[];
}

export interface APayment { id: string; quote_id: string; amount: number; currency: string; status: "pending" | "paid" | "cancelled"; due_date: string | null; paid_at: string | null; label: string }
export interface ACustomer { id: string; full_name: string; country: string | null; created_at: string; status?: string | null }
export interface AMember { id: string; name: string }

/** Glossary — shown in the UI next to every metric so definitions are never ambiguous. */
export const METRICS = {
  revenue: { label: "Accepted value", def: "Total price of quotations the customer accepted, dated by acceptance. This is agreed sales — not yet confirmed bookings or money collected." },
  confirmed: { label: "Confirmed bookings", def: "Accepted quotations you marked as booked (booking status “confirmed”)." },
  collected: { label: "Collected", def: "Payments recorded as paid on payment schedules, dated by payment date." },
  profit: { label: "Gross profit", def: "Selling price after discount minus recorded supplier cost, on accepted quotations. Before overheads. Private." },
  margin: { label: "Gross margin", def: "Gross profit ÷ net selling price (after discount, before tax)." },
  conversion: { label: "Conversion rate", def: "Of the quotations sent in the period, the share the customer has accepted so far. Quotations still open count as not (yet) converted." },
  winRate: { label: "Win rate", def: "Accepted ÷ all quotations that reached a decision (accepted, declined or expired) in the period. Open quotations are ignored." },
  viewRate: { label: "Open rate", def: "Share of sent quotations the customer opened at least once (needs view tracking)." },
  avgValue: { label: "Average quotation", def: "Average total of quotations sent in the period." },
  pipeline: { label: "Open pipeline", def: "Total value of sent quotations still waiting for an answer and not expired." },
} as const;
export type MetricId = keyof typeof METRICS;

/** Destination grouping key: last comma-separated part ("Bali, Indonesia" → "Indonesia"). */
export function destKey(destination: string | null | undefined): string {
  const k = (destination || "").split(",").pop()!.trim();
  return k || "Unspecified";
}

export const ts = (v: string | null | undefined) => (v ? Date.parse(v.length === 10 ? v + "T00:00:00Z" : v) : NaN);

export interface EQ {
  q: AQuote;
  s: QuoteStatus;
  created: number;
  sent: number | null;
  decided: number | null;
  accepted: number | null;
  dest: string;
  /** Total in base currency, or null when it couldn't be converted. */
  total: number | null;
  /** Profit in base currency (null when unconvertible). */
  profit: number | null;
  /** Net selling price (total − tax) in base currency. */
  net: number | null;
  owner: string | null;
}

export function enrich(quotes: AQuote[], fx: Fx): EQ[] {
  return quotes.map((q) => {
    const s = effectiveStatus(q);
    const d = decidedAt(q, s);
    const conv = (v: number) => toBase(Number(v) || 0, q.currency, fx);
    return {
      q, s, created: ts(q.created_at), sent: q.sent_at ? ts(q.sent_at) : null, decided: d,
      accepted: s === "accepted" ? d : null, dest: destKey(q.destination),
      total: conv(q.total), profit: conv(q.profit), net: conv((Number(q.total) || 0) - (Number(q.tax_amount) || 0)),
      owner: q.assigned_to ?? q.created_by ?? null,
    };
  });
}

export const isOpenStatus = (s: QuoteStatus) => s === "sent" || s === "viewed";
export const money = (list: EQ[], k: "total" | "profit", fx: Fx): MoneySum =>
  sumMoney(list.map((e) => ({ amount: k === "total" ? Number(e.q.total) || 0 : Number(e.q.profit) || 0, currency: e.q.currency })), fx);

export const rate = (num: number, den: number) => (den > 0 ? (num / den) * 100 : null);
export const mean = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null);
export function median(vals: number[]) {
  if (!vals.length) return null;
  const s = [...vals].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
export const days = (ms: number) => ms / DAY;
export const pctChange = (v: number | null, p: number | null) => (v === null || p === null || p === 0 ? null : ((v - p) / Math.abs(p)) * 100);

/** Wilson score interval for a proportion (z = 1.28 ≈ 80% confidence). Returns percentages. */
export function wilson(successes: number, n: number, z = 1.28): { low: number; mid: number; high: number } | null {
  if (n <= 0) return null;
  const p = successes / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { low: Math.max(0, centre - half) * 100, mid: p * 100, high: Math.min(1, centre + half) * 100 };
}

/** How much history backs a statistic. */
export type Sufficiency = "none" | "low" | "ok" | "good";
export function sufficiency(n: number, ok = 10, good = 30): Sufficiency {
  return n <= 0 ? "none" : n < ok ? "low" : n < good ? "ok" : "good";
}

/**
 * Removes every private financial field (supplier costs, profit) so it never
 * reaches the browser for users who may not see it.
 */
export function redactPrivate<T extends AQuote>(q: T): T {
  return { ...q, profit: 0, total_cost: 0, items: q.items.map((i) => ({ ...i, unit_cost: 0 })) };
}
