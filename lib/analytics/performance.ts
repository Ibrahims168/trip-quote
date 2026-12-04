/**
 * Performance metrics for a window and per-bucket time series, with
 * previous-period / year-over-year comparison. Definitions: see METRICS.
 */
import { inWindow, type Period } from "./period";
import { isOpenStatus, mean, money, pctChange, rate, sumMoney, type APayment, type EQ, type Fx, type MoneySum } from "./model";

export interface WindowSummary {
  created: number;
  sent: number;
  /** Of quotations sent in the window: accepted so far. */
  sentAccepted: number;
  opened: number;
  accepted: number;
  rejected: number;
  expired: number;
  decided: number;
  revenue: MoneySum;
  profit: MoneySum;
  /** Net selling price (total − tax) of accepted quotations, base currency. */
  netRevenue: number;
  confirmed: MoneySum;
  confirmedCount: number;
  collected: MoneySum;
  conversion: number | null;
  winRate: number | null;
  viewRate: number | null;
  avgValue: number | null;
  avgAccepted: number | null;
  margin: number | null;
}

export function summarize(list: EQ[], payments: APayment[], from: number, to: number, fx: Fx): WindowSummary {
  const created = list.filter((e) => inWindow(e.created, from, to));
  const sent = list.filter((e) => inWindow(e.sent, from, to));
  const accepted = list.filter((e) => inWindow(e.accepted, from, to));
  const decided = list.filter((e) => inWindow(e.decided, from, to));
  const sentAccepted = sent.filter((e) => e.s === "accepted").length;
  const opened = sent.filter((e) => (e.q.view_count ?? 0) > 0 || e.q.first_viewed_at).length;
  const confirmed = accepted.filter((e) => e.q.booking_status === "confirmed");
  const paid = payments.filter((p) => p.status === "paid" && p.paid_at && inWindow(Date.parse(p.paid_at), from, to));
  const revenue = money(accepted, "total", fx);
  const profit = money(accepted, "profit", fx);
  const netRevenue = accepted.reduce((a, e) => a + (e.net ?? 0), 0);
  const convertedProfit = accepted.filter((e) => e.net !== null && e.profit !== null);
  const netForMargin = convertedProfit.reduce((a, e) => a + e.net!, 0);
  const profitForMargin = convertedProfit.reduce((a, e) => a + e.profit!, 0);
  const sentVals = sent.map((e) => e.total).filter((v): v is number => v !== null);
  const accVals = accepted.map((e) => e.total).filter((v): v is number => v !== null);
  return {
    created: created.length,
    sent: sent.length,
    sentAccepted,
    opened,
    accepted: accepted.length,
    rejected: decided.filter((e) => e.s === "rejected").length,
    expired: decided.filter((e) => e.s === "expired").length,
    decided: decided.length,
    revenue,
    profit,
    netRevenue,
    confirmed: money(confirmed, "total", fx),
    confirmedCount: confirmed.length,
    collected: sumMoney(paid.map((p) => ({ amount: p.amount, currency: p.currency })), fx),
    conversion: rate(sentAccepted, sent.length),
    winRate: rate(accepted.length, decided.length),
    viewRate: rate(opened, sent.length),
    avgValue: mean(sentVals),
    avgAccepted: mean(accVals),
    margin: netForMargin > 0 ? (profitForMargin / netForMargin) * 100 : null,
  };
}

export type SeriesMetric = "revenue" | "profit" | "created" | "sent" | "accepted" | "winRate" | "conversion" | "avgValue" | "collected";

export interface SeriesPoint { label: string; start: number; end: number; value: number | null; compare: number | null }

function metricOf(s: WindowSummary, m: SeriesMetric): number | null {
  switch (m) {
    case "revenue": return s.revenue.value;
    case "profit": return s.profit.value;
    case "created": return s.created;
    case "sent": return s.sent;
    case "accepted": return s.accepted;
    case "winRate": return s.winRate;
    case "conversion": return s.conversion;
    case "avgValue": return s.avgValue;
    case "collected": return s.collected.value;
  }
}

export function buildSeries(list: EQ[], payments: APayment[], period: Period, fx: Fx, metrics: SeriesMetric[]): Record<SeriesMetric, SeriesPoint[]> {
  const out = {} as Record<SeriesMetric, SeriesPoint[]>;
  const cur = period.buckets.map((b) => summarize(list, payments, b.start, b.end, fx));
  const cmp = period.compareBuckets.map((b) => summarize(list, payments, b.start, b.end, fx));
  for (const m of metrics) {
    out[m] = period.buckets.map((b, i) => ({ label: b.label, start: b.start, end: b.end, value: metricOf(cur[i]!, m), compare: cmp[i] ? metricOf(cmp[i]!, m) : null }));
  }
  return out;
}

export interface KpiCard {
  id: SeriesMetric | "margin" | "pipeline";
  value: number | null;
  previous: number | null;
  /** % change for money/counts; percentage points for rates. */
  change: number | null;
  format: "money" | "count" | "percent";
  money?: MoneySum;
}

export function kpiCards(cur: WindowSummary, prev: WindowSummary | null, opts: { profit: boolean }): KpiCard[] {
  const pp = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
  const cards: KpiCard[] = [
    { id: "revenue", value: cur.revenue.value, previous: prev?.revenue.value ?? null, change: pctChange(cur.revenue.value, prev?.revenue.value ?? null), format: "money", money: cur.revenue },
    ...(opts.profit ? [
      { id: "profit" as const, value: cur.profit.value, previous: prev?.profit.value ?? null, change: pctChange(cur.profit.value, prev?.profit.value ?? null), format: "money" as const, money: cur.profit },
      { id: "margin" as const, value: cur.margin, previous: prev?.margin ?? null, change: pp(cur.margin, prev?.margin ?? null), format: "percent" as const },
    ] : []),
    { id: "avgValue", value: cur.avgValue, previous: prev?.avgValue ?? null, change: pctChange(cur.avgValue, prev?.avgValue ?? null), format: "money" },
    { id: "conversion", value: cur.conversion, previous: prev?.conversion ?? null, change: pp(cur.conversion, prev?.conversion ?? null), format: "percent" },
    { id: "winRate", value: cur.winRate, previous: prev?.winRate ?? null, change: pp(cur.winRate, prev?.winRate ?? null), format: "percent" },
    { id: "accepted", value: cur.accepted, previous: prev?.accepted ?? null, change: pctChange(cur.accepted, prev?.accepted ?? null), format: "count" },
    { id: "sent", value: cur.sent, previous: prev?.sent ?? null, change: pctChange(cur.sent, prev?.sent ?? null), format: "count" },
  ];
  return cards;
}

/** Value of sent quotations still awaiting an answer right now. */
export function openPipeline(list: EQ[], fx: Fx) {
  const open = list.filter((e) => isOpenStatus(e.s));
  return { count: open.length, money: money(open, "total", fx), items: open };
}
