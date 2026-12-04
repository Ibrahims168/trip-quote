/**
 * Quotation opportunity scoring — transparent and rule-based. Each point
 * comes from a named signal the agent can see. The score ranks follow-up
 * PRIORITY; it is not a probability. Historical acceptance rates per band are
 * shown only when enough decided quotations exist to measure them, and are
 * labelled as observed rates, not predictions.
 */
import { rate, type EQ } from "./model";

const DAY = 86_400_000;

export interface ScoreSignal { label: string; points: number }
export type Band = "high" | "medium" | "low";
export interface ScoredQuote {
  id: string; reference: string; title: string; customer: string | null; customerId: string | null; destination: string;
  total: number; currency: string; base: number | null; status: string; validUntil: string | null; publicToken: string;
  views: number; lastViewed: string | null; sentAt: string | null;
  score: number; band: Band; signals: ScoreSignal[];
}

export interface BandCalibration { band: Band; decided: number; accepted: number; rate: number | null }
export interface ScoringResult {
  quotes: ScoredQuote[];
  calibration: { bands: BandCalibration[]; sufficient: boolean; decided: number };
}

export const bandOf = (score: number): Band => (score >= 60 ? "high" : score >= 35 ? "medium" : "low");

/** Signals that only use facts known when a quotation was still open (no time-of-day effects) — also used for calibration. */
function staticSignals(e: EQ, ctx: { priorBookings: (customerId: string, before: number) => number; highValue: number; changeRequested: boolean }): ScoreSignal[] {
  const s: ScoreSignal[] = [];
  const views = e.q.view_count ?? 0;
  if (views > 0) s.push({ label: "Customer opened the quotation", points: 20 });
  if (views >= 3) s.push({ label: `Opened ${views} times`, points: 10 });
  if (ctx.changeRequested) s.push({ label: "Customer asked for changes", points: 20 });
  if (e.q.customer_id && ctx.priorBookings(e.q.customer_id, e.created) > 0) s.push({ label: "Returning customer (booked before)", points: 15 });
  if (e.total !== null && ctx.highValue > 0 && e.total >= ctx.highValue) s.push({ label: "High value (top 25% of open quotations)", points: 10 });
  return s;
}

export function scoreQuotes(list: EQ[], opts: { now: Date; changeRequests: Set<string>; tracking: boolean }): ScoringResult {
  const nowMs = opts.now.getTime();
  const today = opts.now.toISOString().slice(0, 10);
  const accByCustomer = new Map<string, number[]>();
  for (const e of list) if (e.s === "accepted" && e.q.customer_id && e.accepted !== null) {
    const l = accByCustomer.get(e.q.customer_id) ?? []; l.push(e.accepted); accByCustomer.set(e.q.customer_id, l);
  }
  const priorBookings = (c: string, before: number) => (accByCustomer.get(c) ?? []).filter((t) => t < before).length;
  const open = list.filter((e) => e.s === "sent" || e.s === "viewed");
  const vals = open.map((e) => e.total).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const highValue = vals.length >= 4 ? vals[Math.floor(vals.length * 0.75)]! : Infinity;

  const quotes: ScoredQuote[] = open.map((e) => {
    const signals = opts.tracking ? staticSignals(e, { priorBookings, highValue, changeRequested: opts.changeRequests.has(e.q.id) }) : staticSignals({ ...e, q: { ...e.q, view_count: 0 } }, { priorBookings, highValue, changeRequested: opts.changeRequests.has(e.q.id) });
    if (opts.tracking && e.q.last_viewed_at && nowMs - Date.parse(e.q.last_viewed_at) < 3 * DAY) signals.push({ label: "Opened in the last 3 days", points: 10 });
    if (e.q.in_negotiation) signals.push({ label: "Marked as in negotiation", points: 10 });
    if (e.q.valid_until && e.q.valid_until >= today) {
      const left = Math.round((Date.parse(e.q.valid_until) - Date.parse(today)) / DAY);
      if (left <= 7) signals.push({ label: `Expires ${left === 0 ? "today" : `in ${left} day${left === 1 ? "" : "s"}`} — act before it lapses`, points: 10 });
    }
    const sentAge = e.q.sent_at ? (nowMs - Date.parse(e.q.sent_at)) / DAY : 0;
    if (opts.tracking && !(e.q.view_count > 0) && sentAge > 5) signals.push({ label: `Not opened ${Math.floor(sentAge)} days after sending`, points: -15 });
    if (sentAge > 21) signals.push({ label: "Waiting more than 3 weeks", points: -10 });
    const score = Math.max(0, Math.min(100, 10 + signals.reduce((a, s) => a + s.points, 0)));
    return {
      id: e.q.id, reference: e.q.reference, title: e.q.title, customer: e.q.customer?.full_name ?? null, customerId: e.q.customer_id, destination: e.q.destination,
      total: Number(e.q.total) || 0, currency: e.q.currency, base: e.total, status: e.s, validUntil: e.q.valid_until, publicToken: e.q.public_token,
      views: e.q.view_count ?? 0, lastViewed: e.q.last_viewed_at, sentAt: e.q.sent_at,
      score, band: bandOf(score), signals: [{ label: "Base", points: 10 }, ...signals],
    };
  }).sort((a, b) => b.score - a.score || (b.base ?? 0) - (a.base ?? 0));

  // Calibration on decided quotations using only the static signals.
  const decided = list.filter((e) => e.s === "accepted" || e.s === "rejected" || e.s === "expired");
  const dVals = decided.map((e) => e.total).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const dHigh = dVals.length >= 4 ? dVals[Math.floor(dVals.length * 0.75)]! : Infinity;
  const tally: Record<Band, { decided: number; accepted: number }> = { high: { decided: 0, accepted: 0 }, medium: { decided: 0, accepted: 0 }, low: { decided: 0, accepted: 0 } };
  for (const e of decided) {
    const sig = staticSignals(opts.tracking ? e : { ...e, q: { ...e.q, view_count: 0 } }, { priorBookings, highValue: dHigh, changeRequested: false });
    const b = bandOf(10 + sig.reduce((a, s) => a + s.points, 0));
    tally[b].decided++;
    if (e.s === "accepted") tally[b].accepted++;
  }
  const bands = (["high", "medium", "low"] as Band[]).map((band) => ({ band, ...tally[band], rate: rate(tally[band].accepted, tally[band].decided) }));
  const sufficient = decided.length >= 30 && bands.filter((b) => b.decided >= 10).length >= 2;
  return { quotes, calibration: { bands, sufficient, decided: decided.length } };
}
