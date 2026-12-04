/**
 * Revenue forecasting from the current open pipeline × the agency's own
 * historical win rates. Three scenarios come from an 80% confidence interval
 * on the win rate (Wilson), so the spread honestly reflects how much history
 * there is. With too little history, no forecast figures are produced.
 */
import { median, money, rate, sufficiency, sumMoney, wilson, type APayment, type EQ, type Fx, type MoneySum, type Sufficiency } from "./model";

const DAY = 86_400_000;

export interface Scenario { id: "conservative" | "expected" | "optimistic"; label: string; winRate: number; value: number }
export interface ForecastResult {
  sufficiency: Sufficiency;
  decided: number;
  accepted: number;
  pipeline: { count: number; value: number; unconverted: string[] };
  scenarios: Scenario[] | null;
  segmented: { label: string; open: number; value: number; winRate: number | null; n: number }[] | null;
  medianDaysToAccept: number | null;
  acceptedWithin30: number | null;
  runRate: { months: number; avg: number | null; min: number | null; max: number | null };
  assumptions: string[];
  actuals: { accepted: MoneySum; confirmed: MoneySum; collected: MoneySum; scheduled: MoneySum; overdue: MoneySum };
}

export function forecast(list: EQ[], payments: APayment[], fx: Fx, now: Date, opts: { tracking: boolean; windowDays?: number }): ForecastResult {
  const nowMs = now.getTime();
  const hist = list.filter((e) => e.decided !== null && e.decided >= nowMs - 365 * DAY && (e.s === "accepted" || e.s === "rejected" || e.s === "expired"));
  const acc = hist.filter((e) => e.s === "accepted");
  const open = list.filter((e) => e.s === "sent" || e.s === "viewed");
  const pipe = money(open, "total", fx);
  const suff = sufficiency(hist.length, 8, 30);
  const ci = wilson(acc.length, hist.length);

  let scenarios: Scenario[] | null = null;
  let segmented: ForecastResult["segmented"] = null;
  const openVal = (l: EQ[]) => l.reduce((a, e) => a + (e.total ?? 0), 0);

  if (ci && suff !== "none" && suff !== "low") {
    // When tracking data exists and both groups have ≥10 decisions, use separate rates for opened vs not-opened quotations.
    const wasOpened = (e: EQ) => (e.q.view_count ?? 0) > 0 || !!e.q.first_viewed_at || e.s === "accepted" || e.s === "rejected";
    const hO = hist.filter(wasOpened), hN = hist.filter((e) => !wasOpened(e));
    const oO = open.filter((e) => (e.q.view_count ?? 0) > 0), oN = open.filter((e) => !(e.q.view_count ?? 0));
    const useSeg = opts.tracking && hO.length >= 10 && hN.length >= 10;
    if (useSeg) {
      const rO = wilson(hO.filter((e) => e.s === "accepted").length, hO.length)!;
      const rN = wilson(hN.filter((e) => e.s === "accepted").length, hN.length)!;
      segmented = [
        { label: "Opened by the customer", open: oO.length, value: openVal(oO), winRate: rO.mid, n: hO.length },
        { label: "Not opened yet", open: oN.length, value: openVal(oN), winRate: rN.mid, n: hN.length },
      ];
      const v = (k: "low" | "mid" | "high") => (openVal(oO) * rO[k] + openVal(oN) * rN[k]) / 100;
      scenarios = [
        { id: "conservative", label: "Conservative", winRate: ci.low, value: v("low") },
        { id: "expected", label: "Expected", winRate: ci.mid, value: v("mid") },
        { id: "optimistic", label: "Optimistic", winRate: ci.high, value: v("high") },
      ];
    } else {
      scenarios = [
        { id: "conservative", label: "Conservative", winRate: ci.low, value: (pipe.value * ci.low) / 100 },
        { id: "expected", label: "Expected", winRate: ci.mid, value: (pipe.value * ci.mid) / 100 },
        { id: "optimistic", label: "Optimistic", winRate: ci.high, value: (pipe.value * ci.high) / 100 },
      ];
    }
  }

  const toAccept = acc.map((e) => (e.q.sent_at && e.q.responded_at ? (Date.parse(e.q.responded_at) - Date.parse(e.q.sent_at)) / DAY : NaN)).filter((v) => Number.isFinite(v) && v >= 0);

  // Run-rate: accepted value per full calendar month over the last 6 months.
  const d = new Date(nowMs);
  const monthly: number[] = [];
  for (let i = 6; i >= 1; i--) {
    const a = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1), b = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 1);
    monthly.push(list.filter((e) => e.accepted !== null && e.accepted >= a && e.accepted < b).reduce((s, e) => s + (e.total ?? 0), 0));
  }
  const firstActivity = Math.min(...list.map((e) => e.created).filter(Number.isFinite));
  const fullMonths = monthly.filter((_, i) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (6 - i), 1) >= firstActivity - 31 * DAY);

  const win = opts.windowDays ?? 30;
  const inLast = (ms: number | null) => ms !== null && ms >= nowMs - win * DAY;
  const accRecent = list.filter((e) => inLast(e.accepted));
  const paid = payments.filter((p) => p.status === "paid" && p.paid_at && Date.parse(p.paid_at) >= nowMs - win * DAY);
  const pending = payments.filter((p) => p.status === "pending");
  const today = now.toISOString().slice(0, 10);

  return {
    sufficiency: suff,
    decided: hist.length,
    accepted: acc.length,
    pipeline: { count: open.length, value: pipe.value, unconverted: pipe.unconverted },
    scenarios,
    segmented,
    medianDaysToAccept: median(toAccept),
    acceptedWithin30: rate(toAccept.filter((v) => v <= 30).length, toAccept.length),
    runRate: { months: fullMonths.length, avg: fullMonths.length >= 3 ? fullMonths.reduce((a, b) => a + b, 0) / fullMonths.length : null, min: fullMonths.length >= 3 ? Math.min(...fullMonths) : null, max: fullMonths.length >= 3 ? Math.max(...fullMonths) : null },
    assumptions: [
      `Based on ${hist.length} quotation${hist.length === 1 ? "" : "s"} decided in the last 12 months (${acc.length} accepted).`,
      "Only quotations currently open and not expired are counted; new quotations you'll send later are not included.",
      "Scenarios use the 80% confidence range of your historical win rate — fewer decisions means a wider range.",
      segmented ? "Opened and not-opened quotations use separate historical win rates." : "One win rate is applied to every open quotation.",
      "Forecast values are accepted (agreed) value — not confirmed bookings or collected cash.",
    ],
    actuals: {
      accepted: money(accRecent, "total", fx),
      confirmed: money(accRecent.filter((e) => e.q.booking_status === "confirmed"), "total", fx),
      collected: sumMoney(paid.map((p) => ({ amount: p.amount, currency: p.currency })), fx),
      scheduled: sumMoney(pending.filter((p) => !p.due_date || p.due_date >= today).map((p) => ({ amount: p.amount, currency: p.currency })), fx),
      overdue: sumMoney(pending.filter((p) => p.due_date && p.due_date < today).map((p) => ({ amount: p.amount, currency: p.currency })), fx),
    },
  };
}
