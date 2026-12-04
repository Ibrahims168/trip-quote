/**
 * Travel Operations Radar and the Opportunity Center. Every entry comes from
 * an existing record: quotation dates, hotel check-in/out and flight times
 * saved on services, booking status, payment milestones and follow-ups.
 * Nothing is inferred beyond what those records say.
 */
import type { FollowUpRow, PaymentRow } from "@/lib/dashboard/metrics";
import { isValidDate, isValidDateTime } from "@/lib/service-details";
import { type EQ } from "./model";

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);

export type RadarKind = "departure" | "return" | "check_in" | "check_out" | "flight" | "unconfirmed" | "payment" | "follow_up";
export interface RadarEvent {
  id: string;
  date: string;
  time?: string;
  kind: RadarKind;
  title: string;
  sub: string;
  href: string;
  overdue?: boolean;
  /** Needs attention (unconfirmed booking, overdue payment…). */
  alert?: boolean;
}

export const RADAR_SOURCES: { kind: RadarKind; label: string; source: string }[] = [
  { kind: "departure", label: "Departures", source: "Travel start date on accepted quotations" },
  { kind: "return", label: "Returns", source: "Travel end date on accepted quotations" },
  { kind: "flight", label: "Flights", source: "Departure time saved on flight services" },
  { kind: "check_in", label: "Check-ins", source: "Check-in date saved on hotel services" },
  { kind: "check_out", label: "Check-outs", source: "Check-out date saved on hotel services" },
  { kind: "unconfirmed", label: "Supplier confirmations", source: "Accepted trips not yet marked as booked" },
  { kind: "payment", label: "Payments", source: "Pending payment milestones" },
  { kind: "follow_up", label: "Customer reminders", source: "Follow-up reminders" },
];

export function operationsRadar(input: { list: EQ[]; followUps: FollowUpRow[]; payments: PaymentRow[]; today: string; days?: number }): RadarEvent[] {
  const { list, today } = input;
  const until = addDays(today, input.days ?? 21);
  const inWin = (d: string | null | undefined) => !!d && d >= today && d <= until;
  const out: RadarEvent[] = [];
  const byId = new Map(list.map((e) => [e.q.id, e]));

  for (const e of list) {
    const q = e.q;
    if (e.s !== "accepted" || q.booking_status === "cancelled") continue;
    const who = q.customer?.full_name ?? "Customer";
    const href = `/dashboard/quotes/${q.id}`;
    const where = q.destination || q.title;
    if (inWin(q.start_date)) out.push({ id: `dep:${q.id}`, date: q.start_date!, kind: "departure", title: `${who} departs`, sub: `${where} · ${q.reference}`, href });
    if (q.end_date && q.end_date !== q.start_date && inWin(q.end_date)) out.push({ id: `ret:${q.id}`, date: q.end_date, kind: "return", title: `${who} returns`, sub: `${where} · ${q.reference}`, href });
    if (q.booking_status !== "confirmed" && q.start_date && q.start_date >= today && q.start_date <= addDays(today, 30)) {
      out.push({ id: `unc:${q.id}`, date: today, kind: "unconfirmed", title: "Supplier confirmation missing", sub: `${who} · departs ${q.start_date} · ${q.reference}`, href, alert: true });
    }
    for (const [i, it] of q.items.entries()) {
      const d = it.details ?? {};
      const name = it.title || (it.category === "hotel" ? "Hotel" : "Flight");
      if (it.category === "hotel") {
        const cin = d._in ?? d.check_in, cout = d._out ?? d.check_out;
        if (isValidDate(cin) && inWin(cin)) out.push({ id: `cin:${q.id}:${i}`, date: cin, kind: "check_in", title: `Check-in · ${name}`, sub: `${who} · ${q.reference}`, href });
        if (isValidDate(cout) && inWin(cout)) out.push({ id: `cout:${q.id}:${i}`, date: cout, kind: "check_out", title: `Check-out · ${name}`, sub: `${who} · ${q.reference}`, href });
      }
      if (it.category === "flight") {
        const dep = d.departure;
        if (isValidDateTime(dep) && inWin(dep.slice(0, 10))) out.push({ id: `fl:${q.id}:${i}`, date: dep.slice(0, 10), time: dep.length > 10 ? dep.slice(11, 16) : undefined, kind: "flight", title: `Flight · ${[d.flight_number, d.route].filter(Boolean).join(" · ") || name}`, sub: `${who} · ${q.reference}`, href });
      }
    }
  }
  for (const p of input.payments) {
    if (!p.due_date) continue;
    const overdue = p.due_date < today;
    if (!overdue && !inWin(p.due_date)) continue;
    const e = byId.get(p.quote_id);
    out.push({ id: `pay:${p.id}`, date: overdue ? today : p.due_date, kind: "payment", title: `${overdue ? "Overdue payment" : "Payment due"} · ${p.label}`, sub: [e?.q.customer?.full_name, e?.q.reference].filter(Boolean).join(" · "), href: `/dashboard/quotes/${p.quote_id}`, overdue, alert: overdue });
  }
  for (const f of input.followUps) {
    const overdue = f.due_date < today;
    if (!overdue && !inWin(f.due_date)) continue;
    const e = f.quote_id ? byId.get(f.quote_id) : undefined;
    const who = e?.q.customer?.full_name ?? f.customer?.full_name ?? "";
    out.push({ id: `fu:${f.id}`, date: overdue ? today : f.due_date, kind: "follow_up", title: f.note?.trim() ? f.note.trim().slice(0, 80) : "Follow up", sub: [who, e?.q.reference].filter(Boolean).join(" · ") || "Reminder", href: e ? `/dashboard/quotes/${e.q.id}` : f.customer_id ? `/dashboard/customers/${f.customer_id}` : "/dashboard", overdue });
  }
  const order: Record<RadarKind, number> = { unconfirmed: 0, payment: 1, follow_up: 2, flight: 3, departure: 4, check_in: 5, check_out: 6, return: 7 };
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99") || order[a.kind] - order[b.kind]);
}

// ── Opportunity Center ──────────────────────────────────────────────
export type OpportunityKind = "viewed_no_reply" | "returning" | "recoverable" | "rebook" | "negotiating";
export interface Opportunity {
  id: string;
  kind: OpportunityKind;
  title: string;
  /** Why this is an opportunity, in terms of the records behind it. */
  reason: string;
  customer: string | null;
  customerId: string | null;
  quote: { id: string; reference: string; title: string; publicToken: string } | null;
  value: { amount: number; currency: string } | null;
  base: number | null;
  action: { label: string; href: string };
  /** The AI writing assistant can draft a message for this one (agent approves before anything is sent). */
  draft: "follow_up" | "customer_message" | null;
}

export const OPPORTUNITY_LABEL: Record<OpportunityKind, string> = {
  viewed_no_reply: "Viewed, no answer",
  returning: "Returning customer",
  recoverable: "Recoverable",
  rebook: "Next trip",
  negotiating: "In negotiation",
};

export function opportunities(input: { list: EQ[]; now: Date; tracking: boolean; changeRequests: Set<string> }): Opportunity[] {
  const { list, now } = input;
  const nowMs = now.getTime();
  const today = now.toISOString().slice(0, 10);
  const out: Opportunity[] = [];
  const accByCustomer = new Map<string, EQ[]>();
  const lastQuoteByCustomer = new Map<string, number>();
  for (const e of list) {
    const c = e.q.customer_id;
    if (!c) continue;
    if (e.s === "accepted") { const l = accByCustomer.get(c) ?? []; l.push(e); accByCustomer.set(c, l); }
    lastQuoteByCustomer.set(c, Math.max(lastQuoteByCustomer.get(c) ?? 0, e.created));
  }
  const ref = (e: EQ) => ({ id: e.q.id, reference: e.q.reference, title: e.q.title, publicToken: e.q.public_token });
  const val = (e: EQ) => ({ amount: Number(e.q.total) || 0, currency: e.q.currency });
  const daysAgo = (iso: string) => Math.floor((nowMs - Date.parse(iso)) / DAY);

  for (const e of list) {
    const q = e.q;
    const who = q.customer?.full_name ?? null;
    const open = e.s === "sent" || e.s === "viewed";
    if (open && q.customer_id && (accByCustomer.get(q.customer_id)?.filter((a) => a.accepted! < e.created).length ?? 0) > 0) {
      const n = accByCustomer.get(q.customer_id)!.filter((a) => a.accepted! < e.created).length;
      out.push({ id: `ret:${q.id}`, kind: "returning", title: `${who ?? "A returning customer"} is considering another trip`, reason: `Booked ${n} trip${n === 1 ? "" : "s"} with you before. ${q.reference} (${q.destination || q.title}) is waiting for an answer.`, customer: who, customerId: q.customer_id, quote: ref(e), value: val(e), base: e.total, action: { label: "Open quotation", href: `/dashboard/quotes/${q.id}` }, draft: "follow_up" });
      continue;
    }
    if (open && q.in_negotiation) {
      out.push({ id: `neg:${q.id}`, kind: "negotiating", title: `${who ?? "Customer"} is negotiating`, reason: `${q.reference} is marked as in negotiation${input.changeRequests.has(q.id) ? " and the customer asked for changes" : ""}.`, customer: who, customerId: q.customer_id, quote: ref(e), value: val(e), base: e.total, action: { label: "Open quotation", href: `/dashboard/quotes/${q.id}` }, draft: "customer_message" });
      continue;
    }
    if (input.tracking && open && q.view_count > 0 && q.last_viewed_at && daysAgo(q.last_viewed_at) >= 2) {
      out.push({ id: `viewed:${q.id}`, kind: "viewed_no_reply", title: `${who ?? "Customer"} viewed it, but hasn't answered`, reason: `Opened ${q.view_count} time${q.view_count === 1 ? "" : "s"}, last ${daysAgo(q.last_viewed_at)} days ago${q.valid_until ? ` · valid until ${q.valid_until}` : ""}.`, customer: who, customerId: q.customer_id, quote: ref(e), value: val(e), base: e.total, action: { label: "Open quotation", href: `/dashboard/quotes/${q.id}` }, draft: "follow_up" });
      continue;
    }
    if (e.s === "expired" && q.valid_until && q.valid_until < today && daysAgo(q.valid_until + "T00:00:00Z") <= 21 && (q.view_count > 0 || input.changeRequests.has(q.id))) {
      out.push({ id: `rec:${q.id}`, kind: "recoverable", title: `${who ?? "Customer"}'s quotation expired after they opened it`, reason: `${q.reference} expired ${daysAgo(q.valid_until + "T00:00:00Z")} days ago after ${q.view_count} view${q.view_count === 1 ? "" : "s"}. Re-check prices, extend the validity and resend.`, customer: who, customerId: q.customer_id, quote: ref(e), value: val(e), base: e.total, action: { label: "Extend & resend", href: `/dashboard/quotes/${q.id}` }, draft: "customer_message" });
      continue;
    }
    if (e.s === "accepted" && q.customer_id && q.end_date) {
      const back = daysAgo(q.end_date + "T00:00:00Z");
      const last = lastQuoteByCustomer.get(q.customer_id) ?? 0;
      if (back >= 30 && back <= 120 && last <= Date.parse(q.end_date)) {
        out.push({ id: `rebook:${q.id}`, kind: "rebook", title: `${who ?? "Customer"} returned from ${q.destination || "their trip"} ${back} days ago`, reason: `No new quotation since they travelled (${q.reference}). A check-in about their next trip keeps you top of mind.`, customer: who, customerId: q.customer_id, quote: ref(e), value: null, base: null, action: { label: "Customer profile", href: `/dashboard/customers/${q.customer_id}` }, draft: "customer_message" });
      }
    }
  }
  const order: Record<OpportunityKind, number> = { negotiating: 0, returning: 1, viewed_no_reply: 2, recoverable: 3, rebook: 4 };
  return out.sort((a, b) => order[a.kind] - order[b.kind] || (b.base ?? 0) - (a.base ?? 0)).slice(0, 40);
}
