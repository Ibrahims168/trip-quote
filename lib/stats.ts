import type { QuoteStatus } from "@/lib/quote-config";

export interface StatQuote {
  status: QuoteStatus;
  currency: string;
  total: number;
  profit: number;
  destination: string;
  created_at: string;
  sent_at: string | null;
  responded_at: string | null;
  valid_until?: string | null;
}

export type MoneyByCurrency = Record<string, number>;

const add = (m: MoneyByCurrency, c: string, v: number) => {
  m[c] = (m[c] ?? 0) + Number(v || 0);
};

/** Effective status: sent/viewed quotes past their validity count as expired. */
export function effectiveStatus(q: { status: QuoteStatus; valid_until?: string | null }): QuoteStatus {
  if ((q.status === "sent" || q.status === "viewed") && q.valid_until && q.valid_until < new Date().toISOString().slice(0, 10)) return "expired";
  return q.status;
}

export function computeStats(quotes: StatQuote[]) {
  const counts: Record<QuoteStatus, number> = { draft: 0, sent: 0, viewed: 0, accepted: 0, rejected: 0, expired: 0 };
  const revenue: MoneyByCurrency = {};
  const profit: MoneyByCurrency = {};
  const pipeline: MoneyByCurrency = {};
  const byDestination = new Map<string, { sent: number; accepted: number }>();

  for (const q of quotes) {
    const s = effectiveStatus(q);
    counts[s]++;
    if (s === "accepted") {
      add(revenue, q.currency, q.total);
      add(profit, q.currency, q.profit);
    }
    if (s === "sent" || s === "viewed") add(pipeline, q.currency, q.total);
    if (s !== "draft") {
      const key = (q.destination || "Unspecified").split(",").pop()!.trim() || "Unspecified";
      const d = byDestination.get(key) ?? { sent: 0, accepted: 0 };
      d.sent++;
      if (s === "accepted") d.accepted++;
      byDestination.set(key, d);
    }
  }

  const sentEver = quotes.length - counts.draft;
  const decided = counts.accepted + counts.rejected + counts.expired;
  const viewedEver = counts.viewed + counts.accepted + counts.rejected;

  return {
    total: quotes.length,
    counts,
    pending: counts.sent + counts.viewed,
    revenue,
    profit,
    pipeline,
    conversionRate: sentEver ? (counts.accepted / sentEver) * 100 : 0,
    winRate: decided ? (counts.accepted / decided) * 100 : 0,
    viewRate: sentEver ? (viewedEver / sentEver) * 100 : 0,
    destinations: [...byDestination.entries()]
      .map(([name, v]) => ({ name, ...v, rate: v.sent ? (v.accepted / v.sent) * 100 : 0 }))
      .sort((a, b) => b.sent - a.sent)
      .slice(0, 8),
  };
}

/** Last N months bucketed by created_at. */
export function monthlySeries(quotes: StatQuote[], months = 6) {
  const now = new Date();
  const buckets = Array.from({ length: months }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString("en", { month: "short" }), created: 0, accepted: 0 };
  });
  const idx = new Map(buckets.map((b, i) => [b.key, i]));
  for (const q of quotes) {
    const d = new Date(q.created_at);
    const i = idx.get(`${d.getFullYear()}-${d.getMonth()}`);
    if (i === undefined) continue;
    buckets[i]!.created++;
    if (q.status === "accepted") buckets[i]!.accepted++;
  }
  return buckets;
}
