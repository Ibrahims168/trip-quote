/**
 * Dashboard insights — pure functions so they are unit-testable.
 * Everything is derived from the agency's own quotations; nothing is estimated.
 */
import { effectiveStatus } from "@/lib/stats";
import type { QuoteStatus } from "@/lib/quote-config";

export interface InsightQuote {
  id: string;
  reference: string;
  title: string;
  status: QuoteStatus;
  currency: string;
  total: number;
  profit: number;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
  responded_at: string | null;
  valid_until: string | null;
  last_viewed_at: string | null;
  view_count: number;
  public_token: string;
  customer: { full_name: string; phone: string | null; email: string | null } | null;
}

export type AttentionKind = "changes" | "expiring" | "viewed_no_reply" | "not_opened" | "stale_draft" | "accepted";

export interface AttentionItem {
  kind: AttentionKind;
  quote: InsightQuote;
  /** Short reason, e.g. "Expires in 2 days". */
  reason: string;
  detail?: string;
  priority: number;
}

const DAY = 86_400_000;
const days = (ms: number) => Math.floor(ms / DAY);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * What the agent should act on now, most urgent first.
 * `changeRequests` = latest change_requested event per quote.
 */
export function computeAttention(
  quotes: InsightQuote[],
  changeRequests: Map<string, { created_at: string; note: string }>,
  now: Date,
  can: { tracking: boolean; followUps?: boolean; viewedDays?: number; unopenedDays?: number },
): AttentionItem[] {
  // Smart Follow-ups extension: nudges can be switched off or re-timed.
  const nudges = can.followUps !== false;
  const viewedMs = (can.viewedDays ?? 2) * DAY;
  const unopenedMs = (can.unopenedDays ?? 3) * DAY;
  const t = now.getTime();
  const today = now.toISOString().slice(0, 10);
  const out: AttentionItem[] = [];

  for (const q of quotes) {
    const s = effectiveStatus(q);
    const cr = changeRequests.get(q.id);

    // 1. Customer asked for changes and the quote hasn't been edited since
    if (cr && (s === "sent" || s === "viewed") && Date.parse(cr.created_at) > Date.parse(q.updated_at)) {
      out.push({ kind: "changes", quote: q, reason: "Customer asked for changes", detail: cr.note, priority: 100 });
      continue;
    }
    // 2. Expiring soon
    if ((s === "sent" || s === "viewed") && q.valid_until && q.valid_until >= today) {
      const left = days(Date.parse(q.valid_until + "T23:59:59Z") - t);
      if (left <= 3) {
        out.push({ kind: "expiring", quote: q, reason: left <= 0 ? "Expires today" : `Expires in ${plural(left, "day")}`, priority: 90 - left });
        continue;
      }
    }
    // 3. Viewed but no answer for 2+ days
    if (nudges && can.tracking && s === "viewed" && q.last_viewed_at && t - Date.parse(q.last_viewed_at) > viewedMs) {
      out.push({ kind: "viewed_no_reply", quote: q, reason: `Viewed ${plural(q.view_count, "time")}, no answer yet`, detail: `Last opened ${plural(days(t - Date.parse(q.last_viewed_at)), "day")} ago`, priority: 70 });
      continue;
    }
    // 4. Sent 3+ days ago and never opened
    if (nudges && can.tracking && s === "sent" && q.view_count === 0 && q.sent_at && t - Date.parse(q.sent_at) > unopenedMs) {
      out.push({ kind: "not_opened", quote: q, reason: "Not opened yet", detail: `Sent ${plural(days(t - Date.parse(q.sent_at)), "day")} ago`, priority: 60 });
      continue;
    }
    // 5. Draft untouched for a day
    if (s === "draft" && t - Date.parse(q.updated_at) > DAY) {
      out.push({ kind: "stale_draft", quote: q, reason: "Draft not sent", detail: `Last edited ${plural(days(t - Date.parse(q.updated_at)), "day")} ago`, priority: 40 });
      continue;
    }
    // 6. Recently accepted — time to confirm the booking
    if (s === "accepted" && q.responded_at && t - Date.parse(q.responded_at) < 7 * DAY) {
      out.push({ kind: "accepted", quote: q, reason: "Accepted — send the booking confirmation", priority: 50 });
    }
  }
  return out.sort((a, b) => b.priority - a.priority);
}

// ── KPIs with period comparison ─────────────────────────────────────
export interface Kpi {
  value: number;
  previous: number | null;
}

const inRange = (iso: string | null, from: number, to: number) => {
  if (!iso) return false;
  const v = Date.parse(iso);
  return v >= from && v < to;
};

/** Values in the agency's main currency; other currencies are reported separately, never converted. */
export function computeKpis(quotes: InsightQuote[], now: Date, currency: string) {
  const t = now.getTime();
  const cur = quotes.filter((q) => q.currency === currency);
  const otherCurrencies = [...new Set(quotes.filter((q) => q.currency !== currency).map((q) => q.currency))];

  const pipelineQuotes = cur.filter((q) => ["sent", "viewed"].includes(effectiveStatus(q)));
  const won = (from: number, to: number) => cur.filter((q) => effectiveStatus(q) === "accepted" && inRange(q.responded_at ?? q.updated_at, from, to));
  const sum = (list: InsightQuote[], k: "total" | "profit") => list.reduce((a, q) => a + Number(q[k] || 0), 0);

  const won30 = won(t - 30 * DAY, t + DAY);
  const wonPrev = won(t - 60 * DAY, t - 30 * DAY);

  // Win rate over decided quotes (accepted / accepted+rejected+expired) by decision date, all currencies
  const decided = (from: number, to: number) => {
    const list = quotes.filter((q) => ["accepted", "rejected", "expired"].includes(effectiveStatus(q)) && inRange(q.responded_at ?? q.valid_until ?? q.updated_at, from, to));
    const a = list.filter((q) => effectiveStatus(q) === "accepted").length;
    return list.length ? { rate: (a / list.length) * 100, n: list.length } : null;
  };
  const wr = decided(t - 90 * DAY, t + DAY);
  const wrPrev = decided(t - 180 * DAY, t - 90 * DAY);

  return {
    pipeline: { value: sum(pipelineQuotes, "total"), count: pipelineQuotes.length },
    won30: { value: sum(won30, "total"), previous: sum(wonPrev, "total"), count: won30.length } as Kpi & { count: number },
    profit30: { value: sum(won30, "profit"), previous: sum(wonPrev, "profit") } as Kpi,
    winRate: { value: wr?.rate ?? 0, previous: wrPrev?.rate ?? null, decided: wr?.n ?? 0 },
    otherCurrencies,
  };
}

/** Percentage change, or null when there is no meaningful baseline. */
export function delta(k: Kpi): number | null {
  if (k.previous === null || k.previous === 0) return null;
  return ((k.value - k.previous) / Math.abs(k.previous)) * 100;
}

// ── Weekly series for the activity chart ────────────────────────────
export interface WeekBucket {
  start: string; // ISO date (Monday)
  created: number;
  won: number;
  wonValue: number; // main currency only
}

function mondayUtc(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - dow);
  return x;
}

export function weeklySeries(quotes: InsightQuote[], now: Date, weeks: number, currency: string): WeekBucket[] {
  const first = mondayUtc(now);
  first.setUTCDate(first.getUTCDate() - (weeks - 1) * 7);
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, i) => {
    const d = new Date(first);
    d.setUTCDate(d.getUTCDate() + i * 7);
    return { start: d.toISOString().slice(0, 10), created: 0, won: 0, wonValue: 0 };
  });
  const idx = (iso: string) => Math.floor((Date.parse(iso) - first.getTime()) / (7 * DAY));
  for (const q of quotes) {
    const c = idx(q.created_at);
    if (c >= 0 && c < weeks) buckets[c]!.created++;
    if (effectiveStatus(q) === "accepted") {
      const w = idx(q.responded_at ?? q.updated_at);
      if (w >= 0 && w < weeks) {
        buckets[w]!.won++;
        if (q.currency === currency) buckets[w]!.wonValue += Number(q.total || 0);
      }
    }
  }
  return buckets;
}
