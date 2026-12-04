/**
 * Customer intelligence from recorded quotations and payments only. Segments
 * are defined by plain, visible rules — no demographic or behavioural guesses.
 */
import { mean, rate, toBase, type ACustomer, type APayment, type EQ, type Fx } from "./model";

const DAY = 86_400_000;

export type SegmentId = "repeat" | "one_time" | "prospect" | "high_value" | "lapsed" | "unconverted" | "new";
export const SEGMENTS: Record<SegmentId, { label: string; rule: string }> = {
  high_value: { label: "Top customers", rule: "Top 20% by recorded accepted value (needs at least 5 customers with bookings)." },
  repeat: { label: "Repeat travellers", rule: "2 or more accepted quotations." },
  one_time: { label: "One-time travellers", rule: "Exactly 1 accepted quotation." },
  prospect: { label: "Active prospects", rule: "Has a quotation waiting for an answer right now." },
  lapsed: { label: "Lapsed", rule: "Booked before, but nothing accepted or open in the last 12 months." },
  unconverted: { label: "Not converted yet", rule: "2 or more quotations sent, none accepted." },
  new: { label: "New", rule: "Added in the last 90 days with no accepted quotation yet." },
};

export interface CustomerRow {
  id: string;
  name: string;
  country: string | null;
  since: string;
  quotes: number;
  sent: number;
  accepted: number;
  open: number;
  /** Recorded accepted value, base currency (converted amounts only). */
  value: number;
  collected: number;
  avgTrip: number | null;
  lastActivity: string | null;
  lastAccepted: string | null;
  destinations: string[];
  /** Opened sent quotations ÷ sent (null without tracking or nothing sent). */
  engagement: number | null;
  segments: SegmentId[];
}

export interface CustomerIntel {
  rows: CustomerRow[];
  totals: { customers: number; withBooking: number; repeat: number; repeatRate: number | null; avgLifetimeValue: number | null; avgTrip: number | null; retention: number | null };
  segments: { id: SegmentId; count: number; value: number }[];
  /** New vs returning customers among quotations accepted per month (last 12 months). */
  newVsReturning: { label: string; new: number; returning: number }[];
  topDestinationsReturning: { name: string; count: number }[];
}

export function customerIntel(list: EQ[], customers: ACustomer[], payments: APayment[], fx: Fx, now: Date, tracking: boolean): CustomerIntel {
  const nowMs = now.getTime();
  const byCustomer = new Map<string, EQ[]>();
  for (const e of list) if (e.q.customer_id) { const l = byCustomer.get(e.q.customer_id); if (l) l.push(e); else byCustomer.set(e.q.customer_id, [e]); }
  const quoteCustomer = new Map(list.map((e) => [e.q.id, e.q.customer_id]));
  const collectedBy = new Map<string, number>();
  for (const p of payments) {
    if (p.status !== "paid") continue;
    const c = quoteCustomer.get(p.quote_id);
    const v = toBase(p.amount, p.currency, fx);
    if (c && v !== null) collectedBy.set(c, (collectedBy.get(c) ?? 0) + v);
  }

  const rows: CustomerRow[] = customers.map((c) => {
    const qs = byCustomer.get(c.id) ?? [];
    const sent = qs.filter((e) => e.s !== "draft");
    const acc = qs.filter((e) => e.s === "accepted");
    const open = qs.filter((e) => e.s === "sent" || e.s === "viewed");
    const opened = sent.filter((e) => (e.q.view_count ?? 0) > 0 || e.q.first_viewed_at || e.s === "accepted" || e.s === "rejected");
    const latest = (vals: (string | null)[]) => vals.filter((v): v is string => !!v).sort().at(-1) ?? null;
    const dests = new Map<string, number>();
    for (const e of acc) dests.set(e.dest, (dests.get(e.dest) ?? 0) + 1);
    return {
      id: c.id, name: c.full_name, country: c.country, since: c.created_at,
      quotes: qs.length, sent: sent.length, accepted: acc.length, open: open.length,
      value: acc.reduce((a, e) => a + (e.total ?? 0), 0), collected: collectedBy.get(c.id) ?? 0,
      avgTrip: mean(acc.map((e) => e.total).filter((v): v is number => v !== null)),
      lastActivity: latest(qs.map((e) => e.q.updated_at)), lastAccepted: latest(acc.map((e) => e.q.responded_at ?? e.q.updated_at)),
      destinations: [...dests].sort((a, b) => b[1] - a[1]).map(([d]) => d).filter((d) => d !== "Unspecified").slice(0, 3),
      engagement: tracking ? rate(opened.length, sent.length) : null,
      segments: [],
    };
  });

  const booked = rows.filter((r) => r.accepted > 0).sort((a, b) => b.value - a.value);
  const topCut = booked.length >= 5 ? booked[Math.max(0, Math.ceil(booked.length * 0.2) - 1)]!.value : Infinity;
  for (const r of rows) {
    const s: SegmentId[] = [];
    if (r.accepted > 0 && r.value >= topCut && r.value > 0) s.push("high_value");
    if (r.accepted >= 2) s.push("repeat"); else if (r.accepted === 1) s.push("one_time");
    if (r.open > 0) s.push("prospect");
    if (r.accepted > 0 && r.open === 0 && r.lastAccepted && nowMs - Date.parse(r.lastAccepted) > 365 * DAY) s.push("lapsed");
    if (r.accepted === 0 && r.sent >= 2) s.push("unconverted");
    if (r.accepted === 0 && nowMs - Date.parse(r.since) < 90 * DAY) s.push("new");
    r.segments = s;
  }

  // Retention: of customers who booked 12–24 months ago, share who booked again in the last 12 months.
  const y1 = nowMs - 365 * DAY, y2 = nowMs - 730 * DAY;
  const bookedPrior = new Set<string>(), bookedRecent = new Set<string>();
  for (const e of list) {
    if (e.s !== "accepted" || !e.q.customer_id || e.accepted === null) continue;
    if (e.accepted >= y2 && e.accepted < y1) bookedPrior.add(e.q.customer_id);
    if (e.accepted >= y1) bookedRecent.add(e.q.customer_id);
  }
  const retained = [...bookedPrior].filter((c) => bookedRecent.has(c)).length;

  // New vs returning per month by acceptance date.
  const months: { label: string; start: number; end: number; new: number; returning: number }[] = [];
  const d = new Date(nowMs);
  for (let i = 11; i >= 0; i--) {
    const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1);
    const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i + 1, 1);
    months.push({ label: new Date(start).toLocaleString("en", { month: "short", timeZone: "UTC" }), start, end, new: 0, returning: 0 });
  }
  const accSorted = list.filter((e) => e.s === "accepted" && e.accepted !== null && e.q.customer_id).sort((a, b) => a.accepted! - b.accepted!);
  const seen = new Set<string>();
  const returningDest = new Map<string, number>();
  for (const e of accSorted) {
    const returning = seen.has(e.q.customer_id!);
    seen.add(e.q.customer_id!);
    if (returning) returningDest.set(e.dest, (returningDest.get(e.dest) ?? 0) + 1);
    const m = months.find((x) => e.accepted! >= x.start && e.accepted! < x.end);
    if (m) { if (returning) m.returning++; else m.new++; }
  }

  const segIds = Object.keys(SEGMENTS) as SegmentId[];
  return {
    rows: rows.sort((a, b) => b.value - a.value || b.quotes - a.quotes),
    totals: {
      customers: rows.length, withBooking: booked.length, repeat: rows.filter((r) => r.accepted >= 2).length,
      repeatRate: rate(rows.filter((r) => r.accepted >= 2).length, booked.length),
      avgLifetimeValue: mean(booked.map((r) => r.value)), avgTrip: mean(booked.map((r) => r.avgTrip).filter((v): v is number => v !== null)),
      retention: bookedPrior.size >= 5 ? rate(retained, bookedPrior.size) : null,
    },
    segments: segIds.map((id) => { const rs = rows.filter((r) => r.segments.includes(id)); return { id, count: rs.length, value: rs.reduce((a, r) => a + r.value, 0) }; }),
    newVsReturning: months.map(({ label, new: n, returning }) => ({ label, new: n, returning })),
    topDestinationsReturning: [...returningDest].filter(([n]) => n !== "Unspecified").sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count })),
  };
}
