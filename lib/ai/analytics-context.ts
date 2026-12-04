import "server-only";
import { requireAgency } from "@/lib/auth";
import { loadAnalyticsData } from "@/lib/analytics/server";
import { enrich } from "@/lib/analytics/model";
import { resolvePeriod } from "@/lib/analytics/period";
import { summarize, type WindowSummary } from "@/lib/analytics/performance";
import { buildReport } from "@/lib/analytics/report";
import { healthScore } from "@/lib/analytics/health";
import { simulate } from "@/lib/analytics/simulator";
import { firstName } from "./guard";

/**
 * Facts for the AI business analyst. Every number is computed by the shared
 * analytics layer — the same one the Overview and Analytics pages use — from
 * records loaded through the user's own Supabase session (row-level security).
 * Private profit data is already stripped by the loader for users who may not
 * see it, so it can never reach the prompt for them. Customers appear by first
 * name only.
 */
const r1 = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 10) / 10);
const r0 = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n));

function win(s: WindowSummary, profit: boolean) {
  return {
    created: s.created, sent: s.sent, accepted: s.accepted, declined: s.rejected, expired: s.expired,
    accepted_value: r0(s.revenue.value), confirmed_bookings_value: r0(s.confirmed.value), collected: r0(s.collected.value),
    conversion_rate_pct: r1(s.conversion), win_rate_pct: r1(s.winRate), open_rate_pct: r1(s.viewRate), avg_quotation_value: r0(s.avgValue),
    ...(profit ? { gross_profit: r0(s.profit.value), gross_margin_pct: r1(s.margin) } : {}),
    ...(s.revenue.unconverted.length ? { not_converted_currencies: s.revenue.unconverted } : {}),
  };
}

export async function analyticsFacts(): Promise<string> {
  const ctx = await requireAgency();
  const data = await loadAnalyticsData({ customers: true, members: true });
  const now = new Date();
  const profit = data.access.profit;
  const list = enrich(data.quotes, data.fx);
  const d = new Date(now);
  const monthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const lastMonthStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1);
  const sameDayLastMonth = lastMonthStart + (now.getTime() - monthStart);
  const DAY = 86_400_000;
  const period = resolvePeriod({ key: "90d", compare: "previous" }, now);
  const report = buildReport({
    quotes: data.quotes, payments: data.payments, customers: data.customers, members: data.members, changeRequests: new Set(data.changeRequests.keys()),
    fx: data.fx, currency: data.currency, minMargin: data.minMargin, defaultMarkup: Number(ctx.agency.default_markup) || 0, period, now, truncated: false,
    access: { profit, tracking: data.access.tracking, advanced: true, ai: true, aiUpsell: false },
  });
  const health = healthScore({ list, followUps: data.followUps, payments: data.duePayments, now, minMargin: data.minMargin, profit });
  const base = report.simulator.input;
  const plus10 = { ...base, conversion: Math.min(100, base.conversion + 10) };

  const facts = {
    currency: data.currency,
    fx: { source: "ECB reference rates (Frankfurter)", date: data.fx.date, note: "Amounts in currencies without a rate are excluded from converted totals, never guessed." },
    privacy: profit ? "This user may see profit and margins." : "This user may NOT see profit, supplier costs or margins — they are not included. If asked, explain that only owners/admins with the Profit Manager see them.",
    definitions: {
      conversion_rate: "of quotations SENT in the period, share accepted so far (open ones count as not yet converted)",
      win_rate: "accepted ÷ quotations that reached a decision (accepted, declined, expired) in the period",
      accepted_value: "agreed sales by acceptance date — not confirmed bookings, not collected cash",
    },
    periods: {
      month_to_date: win(summarize(list, data.payments, monthStart, now.getTime() + 1, data.fx), profit),
      same_days_last_month: win(summarize(list, data.payments, lastMonthStart, sameDayLastMonth + 1, data.fx), profit),
      full_last_month: win(summarize(list, data.payments, lastMonthStart, monthStart, data.fx), profit),
      last_30_days: win(summarize(list, data.payments, now.getTime() - 30 * DAY, now.getTime() + 1, data.fx), profit),
      previous_30_days: win(summarize(list, data.payments, now.getTime() - 60 * DAY, now.getTime() - 30 * DAY, data.fx), profit),
      last_90_days: win(report.summary.cur, profit),
      previous_90_days: report.summary.prev ? win(report.summary.prev, profit) : null,
    },
    funnel_last_90_days: { stages: report.sales.funnel.stages.map((s) => ({ stage: s.label, count: s.count, pct_of_created: r1(s.pctOfFirst) })), biggest_drop: report.sales.funnel.biggestDrop, exits: report.sales.funnel.exits.map((x) => ({ [x.label]: x.count })) },
    median_days: Object.fromEntries(report.sales.timings.map((t) => [t.label, { days: r1(t.median), n: t.n }])),
    open_pipeline: { count: report.pipeline.count, value: r0(report.pipeline.value) },
    destinations_last_90_days: (report.destinations ?? []).slice(0, 10).map((x) => ({ name: x.name, quotations: x.quotes, accepted: x.accepted, conversion_pct: r1(x.conversion), accepted_value: r0(x.revenue), avg_trip_value: r0(x.avgTripValue), ...(profit ? { gross_profit: r0(x.profit), margin_pct: r1(x.margin) } : {}) })),
    service_categories_last_90_days: report.sales.byCategory.map((c) => ({ service: c.label, sent: c.sent, conversion_pct: r1(c.conversion), win_rate_pct: r1(c.winRate) })),
    ...(report.sales.byAgent ? { agents_last_90_days: report.sales.byAgent.map((a) => ({ agent: firstName(a.label), sent: a.sent, conversion_pct: r1(a.conversion), accepted_value: r0(a.value) })) } : {}),
    ...(profit && report.profit ? {
      profit_by_service_last_90_days: report.profit.byCategory.map((c) => ({ service: c.label, revenue: r0(c.revenue), profit: r0(c.profit), margin_pct: r1(c.margin), share_of_profit_pct: r1(c.share), lines_missing_cost: c.missingCost })),
      discounts_given_last_90_days: r0(report.profit.discounts),
      profit_leaks: { scanned: report.profit.leakage.scanned, thresholds: report.profit.leakage.thresholds, issues: report.profit.leakage.issues.slice(0, 12).map((i) => ({ type: i.kind, severity: i.severity, title: i.title, quotation: i.quote?.reference ?? null, money_at_stake: r0(i.impact) })) },
    } : {}),
    follow_up_priority: {
      method: "rule-based priority score 0–100 from visible signals; NOT a probability",
      top: report.scoring.quotes.slice(0, 10).map((q) => ({ reference: q.reference, customer_first_name: firstName(q.customer) || null, destination: q.destination, value: q.total, currency: q.currency, score: q.score, signals: q.signals.filter((s) => s.label !== "Base").map((s) => `${s.label} (${s.points > 0 ? "+" : ""}${s.points})`) })),
      historical_band_rates: report.scoring.calibration.sufficient ? report.scoring.calibration.bands : "not enough decided quotations to measure",
    },
    forecast: report.forecast?.scenarios ? { sufficiency: report.forecast.sufficiency, based_on_decided: report.forecast.decided, scenarios: report.forecast.scenarios.map((s) => ({ [s.label]: r0(s.value), win_rate_pct: r1(s.winRate) })) } : { note: "Not enough history for a forecast", decided_last_12_months: report.forecast?.decided ?? 0 },
    health_score: { score: health.score, reason: health.reason ?? null, factors: health.factors.map((f) => ({ factor: f.label, score: f.score, now: f.value })) },
    what_if: {
      baseline_from_actuals: { quotations_sent_per_month: base.volume, conversion_pct: base.conversion, avg_accepted_value: base.avgValue, ...(profit ? { margin_pct: base.margin } : {}) },
      baseline_monthly_sales: r0(simulate(base).monthlySales),
      plus_10_points_conversion_monthly_sales: r0(simulate(plus10).monthlySales),
      plus_10_points_conversion_annual_extra_sales: r0(simulate(plus10).annualSales - simulate(base).annualSales),
      ...(profit ? { plus_10_points_conversion_annual_extra_gross_profit: r0(simulate(plus10).annualGrossProfit - simulate(base).annualGrossProfit) } : {}),
      note: "Simple model: sent × conversion × average value. Holds volume and value constant.",
    },
  };
  return `Business analytics for ${ctx.agency.name}, calculated by TripQuote's shared analytics layer (same numbers as the Analytics page). Today is ${now.toISOString().slice(0, 10)}.\n${JSON.stringify(facts)}`;
}
