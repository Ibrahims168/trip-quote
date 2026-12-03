/**
 * Deterministic business summary for the Copilot's analytics context.
 * All figures are computed here — the AI only explains them.
 */
export interface SummaryQuote {
  status: string;
  currency: string;
  total: number;
  profit: number;
  destination: string;
  created_at: string;
  valid_until: string | null;
  view_count: number;
}

export function analyticsSummary(quotes: SummaryQuote[], now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const eff = (q: SummaryQuote) => ((q.status === "sent" || q.status === "viewed") && q.valid_until && q.valid_until < today ? "expired" : q.status);
  const counts: Record<string, number> = {};
  const won: Record<string, { revenue: number; profit: number }> = {};
  const pipeline: Record<string, number> = {};
  const dest = new Map<string, { quotes: number; won: number }>();
  const months = new Map<string, { created: number; won: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.set(d.toISOString().slice(0, 7), { created: 0, won: 0 });
  }
  let viewedNoReply = 0;
  for (const q of quotes) {
    const s = eff(q);
    counts[s] = (counts[s] ?? 0) + 1;
    if (s === "accepted") {
      const w = (won[q.currency] ??= { revenue: 0, profit: 0 });
      w.revenue += Number(q.total) || 0;
      w.profit += Number(q.profit) || 0;
    }
    if (s === "sent" || s === "viewed") pipeline[q.currency] = (pipeline[q.currency] ?? 0) + (Number(q.total) || 0);
    if (s === "viewed" || (s === "sent" && q.view_count > 0)) viewedNoReply++;
    const key = q.destination.trim();
    if (key) {
      const e = dest.get(key) ?? { quotes: 0, won: 0 };
      e.quotes++;
      if (s === "accepted") e.won++;
      dest.set(key, e);
    }
    const m = months.get(q.created_at.slice(0, 7));
    if (m) { m.created++; if (s === "accepted") m.won++; }
  }
  const decided = (counts.accepted ?? 0) + (counts.rejected ?? 0) + (counts.expired ?? 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    total_quotes: quotes.length,
    by_status: counts,
    win_rate_pct: decided ? r2(((counts.accepted ?? 0) / decided) * 100) : null,
    accepted_revenue: Object.fromEntries(Object.entries(won).map(([c, v]) => [c, r2(v.revenue)])),
    accepted_profit: Object.fromEntries(Object.entries(won).map(([c, v]) => [c, r2(v.profit)])),
    margin_pct: Object.fromEntries(Object.entries(won).map(([c, v]) => [c, v.revenue > 0 ? r2((v.profit / v.revenue) * 100) : null])),
    open_pipeline: Object.fromEntries(Object.entries(pipeline).map(([c, v]) => [c, r2(v)])),
    viewed_awaiting_reply: viewedNoReply,
    top_destinations: [...dest].sort((a, b) => b[1].quotes - a[1].quotes).slice(0, 6).map(([name, v]) => ({ name, ...v })),
    monthly: [...months].map(([month, v]) => ({ month, ...v })),
  };
}
