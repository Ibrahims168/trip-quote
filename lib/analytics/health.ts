/**
 * Agency Health Score (0–100). Transparent: a weighted average of a few
 * measurable factors, each with its own value, target and how to improve it.
 * Factors without enough data are left out (and say why); with fewer than
 * three measurable factors no score is produced at all.
 */
import type { FollowUpRow, PaymentRow } from "@/lib/dashboard/metrics";
import { rate, type EQ } from "./model";

const DAY = 86_400_000;

export interface HealthFactor {
  id: "win_rate" | "responsiveness" | "margin" | "overdue" | "completeness";
  label: string;
  weight: number;
  /** 0–100, or null when there isn't enough data. */
  score: number | null;
  value: string;
  target: string;
  explain: string;
  improve: { label: string; href: string };
  missing?: string;
}

export interface HealthScore {
  score: number | null;
  grade: "excellent" | "good" | "fair" | "attention" | null;
  factors: HealthFactor[];
  reason?: string;
  measuredWeight: number;
}

export const WIN_RATE_TARGET = 40;

export function healthScore(input: {
  list: EQ[];
  followUps: FollowUpRow[];
  payments: PaymentRow[];
  now: Date;
  minMargin: number;
  profit: boolean;
}): HealthScore {
  const { list, now } = input;
  const nowMs = now.getTime();
  const today = now.toISOString().slice(0, 10);
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(100, v)));
  const factors: HealthFactor[] = [];

  // 1. Win rate over the last 90 days.
  const decided = list.filter((e) => e.decided !== null && e.decided >= nowMs - 90 * DAY && e.decided <= nowMs + DAY);
  const won = decided.filter((e) => e.s === "accepted").length;
  const wr = rate(won, decided.length);
  factors.push({
    id: "win_rate", label: "Win rate", weight: 30,
    score: decided.length >= 5 && wr !== null ? clamp((wr / WIN_RATE_TARGET) * 100) : null,
    value: wr !== null ? `${wr.toFixed(0)}% (${won} of ${decided.length} decided, last 90 days)` : "No decisions in the last 90 days",
    target: `${WIN_RATE_TARGET}% or more scores 100`,
    explain: "Accepted ÷ quotations that were accepted, declined or expired in the last 90 days.",
    improve: { label: "Follow up on open quotations", href: "/dashboard/quotes?tab=open" },
    missing: decided.length < 5 ? `Needs 5 decided quotations in the last 90 days (has ${decided.length}).` : undefined,
  });

  // 2. Responsiveness: open quotations that are fresh or have a follow-up planned.
  const open = list.filter((e) => e.s === "sent" || e.s === "viewed");
  const planned = new Set(input.followUps.map((f) => f.quote_id).filter(Boolean));
  const stale = open.filter((e) => e.q.sent_at && nowMs - Date.parse(e.q.sent_at) > 7 * DAY && !planned.has(e.q.id) && !(e.q.updated_at && nowMs - Date.parse(e.q.updated_at) < 7 * DAY));
  factors.push({
    id: "responsiveness", label: "Follow-up coverage", weight: 20,
    score: open.length ? clamp(((open.length - stale.length) / open.length) * 100) : null,
    value: open.length ? `${stale.length} of ${open.length} open quotation${open.length === 1 ? "" : "s"} waiting 7+ days with no follow-up` : "No open quotations",
    target: "Every open quotation is recent, updated, or has a follow-up scheduled",
    explain: "Share of open quotations that were sent or updated in the last 7 days, or have a follow-up reminder.",
    improve: { label: "Schedule follow-ups", href: "/dashboard/quotes?tab=open&sort=updated&dir=asc" },
    missing: open.length ? undefined : "Measured once you have quotations waiting for an answer.",
  });

  // 3. Margin (private — only for users who may see profit).
  if (input.profit) {
    const acc = list.filter((e) => e.accepted !== null && e.accepted >= nowMs - 90 * DAY && e.net !== null && e.profit !== null);
    const net = acc.reduce((a, e) => a + e.net!, 0);
    const prof = acc.reduce((a, e) => a + e.profit!, 0);
    const margin = net > 0 ? (prof / net) * 100 : null;
    const target = Math.max(15, input.minMargin);
    factors.push({
      id: "margin", label: "Gross margin", weight: 20,
      score: acc.length >= 3 && margin !== null ? clamp((margin / target) * 100) : null,
      value: margin !== null ? `${margin.toFixed(1)}% on ${acc.length} accepted (last 90 days)` : "No accepted quotations in the last 90 days",
      target: `${target}% or more scores 100 (the higher of 15% and your minimum margin)`,
      explain: "Gross profit ÷ net selling price on quotations accepted in the last 90 days. Private.",
      improve: { label: "Open profit analysis", href: "/dashboard/analytics?tab=profit" },
      missing: acc.length < 3 ? `Needs 3 accepted quotations in the last 90 days (has ${acc.length}).` : undefined,
    });
  }

  // 4. Overdue work.
  const overdueFu = input.followUps.filter((f) => f.due_date < today).length;
  const overduePay = input.payments.filter((p) => p.due_date && p.due_date < today).length;
  const sentEver = list.some((e) => e.s !== "draft");
  const overdue = overdueFu + overduePay;
  factors.push({
    id: "overdue", label: "Overdue tasks", weight: 15,
    score: sentEver ? clamp(100 - overdue * 20) : null,
    value: `${overdueFu} overdue follow-up${overdueFu === 1 ? "" : "s"}, ${overduePay} overdue payment${overduePay === 1 ? "" : "s"}`,
    target: "Nothing overdue (each overdue item costs 20 points)",
    explain: "Follow-up reminders and payment milestones past their due date.",
    improve: { label: "Open the Action Center", href: "/dashboard#actions" },
    missing: sentEver ? undefined : "Measured once you start sending quotations.",
  });

  // 5. Operational completeness of live work.
  let checks = 0, passed = 0;
  const gaps = { dates: 0, customer: 0, booking: 0, cost: 0 };
  for (const e of list) {
    const live = e.s === "sent" || e.s === "viewed" || (e.s === "accepted" && (!e.q.start_date || e.q.start_date >= today));
    if (!live) continue;
    checks += 2;
    if (e.q.start_date) passed++; else gaps.dates++;
    if (e.q.customer_id) passed++; else gaps.customer++;
    if (e.s === "accepted" && e.q.start_date && Date.parse(e.q.start_date) - nowMs < 30 * DAY) {
      checks++;
      if (e.q.booking_status === "confirmed") passed++; else gaps.booking++;
    }
    const priced = e.q.items.filter((i) => Number(i.unit_price) > 0 && i.category !== "service");
    if (input.profit && priced.length) {
      checks++;
      if (priced.every((i) => Number(i.unit_cost) > 0)) passed++; else gaps.cost++;
    }
  }
  const gapText = [gaps.dates && `${gaps.dates} without travel dates`, gaps.customer && `${gaps.customer} without a customer`, gaps.booking && `${gaps.booking} departing within 30 days not confirmed`, gaps.cost && `${gaps.cost} missing supplier costs`].filter(Boolean).join(" · ");
  factors.push({
    id: "completeness", label: "Operational completeness", weight: 15,
    score: checks ? clamp((passed / checks) * 100) : null,
    value: checks ? (gapText || "All live quotations are complete") : "No live quotations",
    target: "Open and upcoming trips have dates, a customer" + (input.profit ? ", supplier costs" : "") + " and a confirmed booking before departure",
    explain: "Checks on quotations that are open or accepted for upcoming travel.",
    improve: { label: "See incomplete work", href: "/dashboard#actions" },
    missing: checks ? undefined : "Measured once you have open or upcoming trips.",
  });

  const measured = factors.filter((f) => f.score !== null);
  const totalSent = list.filter((e) => e.s !== "draft").length;
  if (measured.length < 3 || totalSent < 5) {
    return { score: null, grade: null, factors, measuredWeight: 0, reason: totalSent < 5 ? `Your health score appears after you've sent 5 quotations (${totalSent} so far).` : "Not enough activity yet to measure at least three factors." };
  }
  const w = measured.reduce((a, f) => a + f.weight, 0);
  const score = Math.round(measured.reduce((a, f) => a + f.score! * f.weight, 0) / w);
  const grade = score >= 80 ? "excellent" : score >= 65 ? "good" : score >= 45 ? "fair" : "attention";
  return { score, grade, factors, measuredWeight: w };
}
