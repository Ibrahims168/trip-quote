/**
 * Builds the complete, serialisable Analytics report from loaded records.
 * Pure — no I/O — so it's unit-testable and identical wherever it runs.
 */
import { customerIntel, type CustomerIntel } from "./customers";
import { destinations, type DestinationRow } from "./destinations";
import { forecast, type ForecastResult } from "./forecast";
import { enrich, mean, median, rate, type ACustomer, type AMember, type APayment, type AQuote, type EQ, type Fx } from "./model";
import { inWindow, type Period } from "./period";
import { buildSeries, kpiCards, openPipeline, summarize, type KpiCard, type SeriesMetric, type SeriesPoint, type WindowSummary } from "./performance";
import { detectLeakage, packageProfit, profitByCategory, type CategoryProfit, type LeakIssue, type PackageProfit } from "./profit";
import { byDimension, funnel, timings, type DimRow, type FunnelData, type Timing } from "./sales";
import { scoreQuotes, type ScoringResult } from "./scoring";
import type { SimInput } from "./simulator";

const DAY = 86_400_000;

export interface SlimQuote {
  id: string; reference: string; title: string; customer: string | null; dest: string; status: string;
  total: number; currency: string; base: number | null; profit: number | null;
  created: number; sent: number | null; accepted: number | null; decided: number | null; owner: string | null; categories: string[];
}

export interface SimBaseline { input: SimInput; notes: Partial<Record<keyof SimInput, string>> }

export interface AnalyticsReport {
  generatedAt: string;
  period: Period;
  currency: string;
  fx: { date: string | null; converted: boolean; unconverted: string[] };
  access: { profit: boolean; tracking: boolean; advanced: boolean; ai: boolean; aiUpsell: boolean };
  totals: { quotes: number; truncated: boolean; firstRecord: number | null };
  summary: { cur: WindowSummary; prev: WindowSummary | null };
  kpis: KpiCard[];
  series: Record<SeriesMetric, SeriesPoint[]>;
  pipeline: { count: number; value: number };
  rows: SlimQuote[];
  sales: { funnel: FunnelData; timings: Timing[]; byDestination: DimRow[]; byAgent: DimRow[] | null; byCategory: DimRow[] };
  destinations: DestinationRow[] | null;
  profit: { byCategory: CategoryProfit[]; discounts: number; packages: PackageProfit[]; leakage: { issues: LeakIssue[]; scanned: number; thresholds: { minMargin: number; discountPct: number } } } | null;
  customers: CustomerIntel | null;
  scoring: ScoringResult;
  forecast: ForecastResult | null;
  simulator: SimBaseline;
}

function slim(e: EQ, profit: boolean): SlimQuote {
  return {
    id: e.q.id, reference: e.q.reference, title: e.q.title, customer: e.q.customer?.full_name ?? null, dest: e.dest, status: e.s,
    total: Number(e.q.total) || 0, currency: e.q.currency, base: e.total, profit: profit ? e.profit : null,
    created: e.created, sent: e.sent, accepted: e.accepted, decided: e.decided, owner: e.owner, categories: [...new Set(e.q.items.map((i) => i.category))],
  };
}

export function simulatorBaseline(list: EQ[], now: Date, opts: { profit: boolean; defaultMarkup: number }): SimBaseline {
  const nowMs = now.getTime();
  const notes: SimBaseline["notes"] = {};
  const sent90 = list.filter((e) => inWindow(e.sent, nowMs - 90 * DAY, nowMs + DAY)).length;
  // Matured cohort: sent 30–210 days ago, so most have had time to get an answer.
  const matured = list.filter((e) => inWindow(e.sent, nowMs - 210 * DAY, nowMs - 30 * DAY));
  const conv = rate(matured.filter((e) => e.s === "accepted").length, matured.length);
  const acc12 = list.filter((e) => inWindow(e.accepted, nowMs - 365 * DAY, nowMs + DAY));
  const avg = mean(acc12.map((e) => e.total).filter((v): v is number => v !== null));
  const withProfit = acc12.filter((e) => e.net && e.net > 0 && e.profit !== null);
  const net = withProfit.reduce((a, e) => a + e.net!, 0), prof = withProfit.reduce((a, e) => a + e.profit!, 0);
  const margin = opts.profit && net > 0 ? (prof / net) * 100 : null;
  const discounts = list.filter((e) => e.s !== "draft" && Number(e.q.subtotal) > 0).map((e) => ((Number(e.q.discount_amount) || 0) / Number(e.q.subtotal)) * 100);
  const disc = median(discounts) ?? 0;
  notes.volume = sent90 ? `Your average over the last 90 days (${sent90} sent).` : "No quotations sent in the last 90 days — enter your own figure.";
  notes.conversion = conv !== null && matured.length >= 5 ? `Quotations sent 1–7 months ago: ${matured.filter((e) => e.s === "accepted").length} of ${matured.length} accepted.` : "Not enough matured quotations yet — this is a placeholder to adjust.";
  notes.avgValue = avg !== null ? `Average accepted quotation, last 12 months (${acc12.length}).` : "No accepted quotations in the last 12 months — enter your own figure.";
  notes.margin = margin !== null ? `Gross margin on accepted quotations, last 12 months.` : opts.profit ? "No recorded margin yet — placeholder." : "Your margin is private to owners/admins — enter an assumption.";
  notes.markup = `Your default markup from Settings (${opts.defaultMarkup}%).`;
  notes.discount = discounts.length ? `Median discount on your sent quotations.` : "No discounts recorded.";
  notes.opex = "Not recorded in TripQuote — enter your monthly costs.";
  return {
    input: {
      volume: Math.round((sent90 / 3) * 10) / 10, conversion: Math.round((conv !== null && matured.length >= 5 ? conv : 25) * 10) / 10,
      avgValue: Math.round(avg ?? 2000), marginMode: "direct", margin: Math.round((margin ?? 15) * 10) / 10,
      markup: opts.defaultMarkup || 15, discount: Math.round(disc * 10) / 10, opex: 0,
    },
    notes,
  };
}

export function buildReport(input: {
  quotes: AQuote[]; payments: APayment[]; customers: ACustomer[]; members: AMember[];
  changeRequests: Set<string>; fx: Fx; currency: string; minMargin: number; defaultMarkup: number;
  period: Period; now: Date; truncated: boolean;
  access: { profit: boolean; tracking: boolean; advanced: boolean; ai: boolean; aiUpsell: boolean };
}): AnalyticsReport {
  const { period, fx, access, now } = input;
  const list = enrich(input.quotes, fx);
  const cur = summarize(list, input.payments, period.from, period.to, fx);
  const prev = period.compareFrom !== null && period.compareTo !== null ? summarize(list, input.payments, period.compareFrom, period.compareTo, fx) : null;
  const metrics: SeriesMetric[] = ["revenue", "created", "sent", "accepted", "winRate", "conversion", "avgValue", "collected", ...(access.profit ? ["profit" as const] : [])];
  const series = buildSeries(list, input.payments, period, fx, metrics);
  const lo = Math.min(period.from, period.compareFrom ?? period.from);
  const rows = list.filter((e) => [e.created, e.sent, e.decided].some((t) => inWindow(t, lo, period.to))).slice(0, 2500).map((e) => slim(e, access.profit));
  const unconverted = [...new Set(list.filter((e) => e.total === null).map((e) => e.q.currency))];
  const pipe = openPipeline(list, fx);
  const firstRecord = list.length ? Math.min(...list.map((e) => e.created).filter(Number.isFinite)) : null;

  return {
    generatedAt: now.toISOString(),
    period,
    currency: input.currency,
    fx: { date: fx.date, converted: Object.keys(fx.rates).length > 0, unconverted },
    access,
    totals: { quotes: list.length, truncated: input.truncated, firstRecord },
    summary: { cur, prev },
    kpis: kpiCards(cur, prev, { profit: access.profit }),
    series,
    pipeline: { count: pipe.count, value: pipe.money.value },
    rows,
    sales: {
      funnel: funnel(list, period.from, period.to, access.tracking),
      timings: timings(list, period.from, period.to),
      byDestination: byDimension(list, period.from, period.to, "destination").slice(0, 15),
      byAgent: input.members.length > 1 ? byDimension(list, period.from, period.to, "agent", input.members) : null,
      byCategory: byDimension(list, period.from, period.to, "category"),
    },
    destinations: access.advanced ? destinations(list, period.from, period.to, { profit: access.profit, compareFrom: period.compareFrom, compareTo: period.compareTo }) : null,
    profit: access.profit && access.advanced ? {
      ...(() => { const c = profitByCategory(list, period.from, period.to, fx); return { byCategory: c.rows, discounts: c.discounts }; })(),
      packages: packageProfit(list, period.from, period.to).slice(0, 25),
      leakage: detectLeakage(list, period.from, period.to, { minMargin: input.minMargin, fx }),
    } : null,
    customers: access.advanced ? customerIntel(list, input.customers, input.payments, fx, now, access.tracking) : null,
    scoring: scoreQuotes(list, { now, changeRequests: input.changeRequests, tracking: access.tracking }),
    forecast: access.advanced ? forecast(list, input.payments, fx, now, { tracking: access.tracking }) : null,
    simulator: simulatorBaseline(list, now, { profit: access.profit, defaultMarkup: input.defaultMarkup }),
  };
}
