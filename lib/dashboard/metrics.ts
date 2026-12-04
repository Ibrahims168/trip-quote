/**
 * Overview dashboard data — pure functions (unit-tested in tests/dashboard.test.ts).
 * Every figure is derived from the agency's own records. Money in different
 * currencies is never added together unless it was converted with a real
 * exchange rate, and the original per-currency amounts always travel along.
 */
import { effectiveStatus } from "@/lib/stats";
import type { QuoteStatus } from "@/lib/quote-config";

const DAY = 86_400_000;

export interface DashQuote {
  id: string;
  reference: string;
  title: string;
  status: QuoteStatus;
  currency: string;
  total: number;
  profit: number;
  destination: string;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  responded_at: string | null;
  valid_until: string | null;
  view_count: number;
  start_date: string | null;
  end_date: string | null;
  public_token: string;
  customer_id: string | null;
  customer: { full_name: string; phone: string | null; email: string | null } | null;
  /** Added by the integrations migration; absent on older databases. */
  booking_status?: "none" | "confirmed" | "cancelled";
  in_negotiation?: boolean;
}

// ── Date ranges ─────────────────────────────────────────────────────
export type RangeKey = "7d" | "30d" | "90d" | "12m" | "ytd";
export const RANGE_OPTIONS: { key: RangeKey; label: string; short: string }[] = [
  { key: "7d", label: "Last 7 days", short: "7D" },
  { key: "30d", label: "Last 30 days", short: "30D" },
  { key: "90d", label: "Last 90 days", short: "90D" },
  { key: "12m", label: "Last 12 months", short: "12M" },
  { key: "ytd", label: "Year to date", short: "YTD" },
];
export const isRangeKey = (v: unknown): v is RangeKey => RANGE_OPTIONS.some((r) => r.key === v);

export interface ResolvedRange {
  key: RangeKey;
  label: string;
  from: number;
  to: number;
  prevFrom: number;
  /** Bucket start timestamps (equal-width) for sparklines. */
  buckets: number[];
  bucketMs: number;
}

export function resolveRange(key: RangeKey, now: Date): ResolvedRange {
  const to = now.getTime();
  const spans: Record<Exclude<RangeKey, "ytd">, [number, number]> = { "7d": [7, 7], "30d": [30, 15], "90d": [90, 13], "12m": [365, 12] };
  let from: number, n: number;
  if (key === "ytd") {
    from = Date.UTC(now.getUTCFullYear(), 0, 1);
    n = Math.max(4, Math.min(12, now.getUTCMonth() + 1));
    if (to - from < 7 * DAY) n = Math.max(2, Math.ceil((to - from) / DAY));
  } else {
    const [d, b] = spans[key];
    from = to - d * DAY;
    n = b;
  }
  const span = Math.max(DAY, to - from);
  const bucketMs = span / n;
  return {
    key,
    label: RANGE_OPTIONS.find((r) => r.key === key)!.label,
    from,
    to,
    prevFrom: from - span,
    buckets: Array.from({ length: n }, (_, i) => from + i * bucketMs),
    bucketMs,
  };
}

// ── Money & currency ────────────────────────────────────────────────
export interface Fx {
  base: string;
  /** Units of currency X per 1 unit of `base` (Frankfurter format). */
  rates: Record<string, number>;
  date: string | null;
}

export function toBase(amount: number, currency: string, fx: Fx): number | null {
  if (currency === fx.base) return amount;
  const r = fx.rates[currency];
  return r && r > 0 ? amount / r : null;
}

export interface MoneySum {
  /** Total in the base currency: base-currency amounts plus whatever could be converted. */
  value: number;
  /** Original amounts per currency (never converted). */
  byCurrency: Record<string, number>;
  /** True when at least one foreign amount was converted into `value`. */
  converted: boolean;
  /** Currencies with no exchange rate — NOT included in `value`. */
  unconverted: string[];
}

export function sumMoney(entries: { amount: number; currency: string }[], fx: Fx): MoneySum {
  const byCurrency: Record<string, number> = {};
  let value = 0;
  let converted = false;
  const unconverted = new Set<string>();
  for (const e of entries) {
    const a = Number(e.amount) || 0;
    byCurrency[e.currency] = (byCurrency[e.currency] ?? 0) + a;
    const b = toBase(a, e.currency, fx);
    if (b === null) unconverted.add(e.currency);
    else {
      value += b;
      if (e.currency !== fx.base) converted = true;
    }
  }
  return { value, byCurrency, converted, unconverted: [...unconverted] };
}

// ── Helpers ─────────────────────────────────────────────────────────
const t = (iso: string | null | undefined) => (iso ? Date.parse(iso.length === 10 ? iso + "T23:59:59Z" : iso) : NaN);
const isOpen = (s: QuoteStatus) => s === "sent" || s === "viewed";

/** When a quotation reached its final state, or null while it is still open/draft. */
export function decidedAt(q: DashQuote, s = effectiveStatus(q)): number | null {
  if (s === "accepted" || s === "rejected") return t(q.responded_at ?? q.updated_at);
  if (s === "expired") return q.valid_until ? t(q.valid_until) : t(q.updated_at);
  return null;
}

/** Whether the quotation was waiting for a customer answer at time `at`. */
export function wasOpenAt(q: DashQuote, at: number): boolean {
  if (!q.sent_at || t(q.sent_at) > at) return false;
  const d = decidedAt(q);
  if (d !== null && d <= at) return false;
  if (q.valid_until && t(q.valid_until) < at) return false;
  return effectiveStatus(q) !== "draft";
}

// ── KPIs ────────────────────────────────────────────────────────────
export type KpiId = "pipeline" | "accepted" | "conversion" | "revenue" | "profit" | "average" | "pending";

export interface KpiData {
  id: KpiId;
  label: string;
  format: "money" | "count" | "percent";
  value: number | null;
  previous: number | null;
  /** Change vs. previous period: % for money/count, percentage points for percent. */
  change: number | null;
  series: (number | null)[];
  money?: MoneySum;
  sub: string;
  hint: string;
  href: string;
  restricted?: boolean;
}

export function pctChange(value: number | null, previous: number | null): number | null {
  if (value === null || previous === null || previous === 0) return null;
  return ((value - previous) / Math.abs(previous)) * 100;
}

export function computeKpis(quotes: DashQuote[], range: ResolvedRange, fx: Fx, opts: { profit: boolean }): KpiData[] {
  const enriched = quotes.map((q) => ({ q, s: effectiveStatus(q), d: decidedAt(q) }));
  const inR = (v: number | null, a: number, b: number) => v !== null && v >= a && v < b;
  const end = range.to + 1;
  const accepted = (a: number, b: number) => enriched.filter((e) => e.s === "accepted" && inR(e.d, a, b)).map((e) => e.q);
  const decided = (a: number, b: number) => enriched.filter((e) => e.d !== null && inR(e.d, a, b));
  const rate = (list: typeof enriched) => (list.length ? (list.filter((e) => e.s === "accepted").length / list.length) * 100 : null);
  const money = (list: DashQuote[], k: "total" | "profit") => sumMoney(list.map((q) => ({ amount: Number(q[k]) || 0, currency: q.currency })), fx);
  const sentIn = (a: number, b: number) => quotes.filter((q) => q.sent_at && inR(t(q.sent_at), a, b));
  const avgOf = (list: DashQuote[]) => {
    const vals = list.map((q) => toBase(Number(q.total) || 0, q.currency, fx)).filter((v): v is number => v !== null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const openAt = (at: number) => quotes.filter((q) => wasOpenAt(q, at));
  const bucketEnd = (i: number) => Math.min(range.to, range.buckets[i]! + range.bucketMs);
  const per = <T,>(fn: (a: number, b: number) => T) => range.buckets.map((b, i) => fn(b, i === range.buckets.length - 1 ? end : bucketEnd(i)));

  const curAcc = accepted(range.from, end);
  const prevAcc = accepted(range.prevFrom, range.from);
  const rev = money(curAcc, "total");
  const revPrev = money(prevAcc, "total");
  const prof = money(curAcc, "profit");
  const profPrev = money(prevAcc, "profit");
  const conv = rate(decided(range.from, end));
  const convPrev = rate(decided(range.prevFrom, range.from));
  const openNow = enriched.filter((e) => isOpen(e.s)).map((e) => e.q);
  const pipeNow = money(openNow, "total");
  const pipeStart = money(openAt(range.from), "total");
  const avg = avgOf(sentIn(range.from, end));
  const avgPrev = avgOf(sentIn(range.prevFrom, range.from));
  const n = (k: number) => `${k} quotation${k === 1 ? "" : "s"}`;

  const kpis: KpiData[] = [
    {
      id: "pipeline", label: "Open pipeline", format: "money", value: pipeNow.value, previous: pipeStart.value, change: pctChange(pipeNow.value, pipeStart.value),
      series: range.buckets.map((_, i) => money(openAt(bucketEnd(i)), "total").value), money: pipeNow,
      sub: `${n(openNow.length)} awaiting an answer`, hint: "Total value of sent quotations that are not yet accepted, declined or expired. Compared with the open value at the start of the period.",
      href: "/dashboard/quotes?tab=open",
    },
    {
      id: "accepted", label: "Accepted", format: "count", value: curAcc.length, previous: prevAcc.length, change: pctChange(curAcc.length, prevAcc.length),
      series: per((a, b) => accepted(a, b).length), sub: `vs ${prevAcc.length} in the previous period`, hint: "Quotations accepted by the customer in this period, by acceptance date.",
      href: "/dashboard/quotes?tab=accepted",
    },
    {
      id: "conversion", label: "Win rate", format: "percent", value: conv, previous: convPrev, change: conv !== null && convPrev !== null ? conv - convPrev : null,
      series: per((a, b) => rate(decided(a, b))), sub: (() => { const d = decided(range.from, end).length; return d ? `of ${n(d)} decided` : "No decisions in this period"; })(),
      hint: "Accepted ÷ all quotations that reached a decision (accepted, declined or expired) in this period.",
      href: "/dashboard/analytics?tab=sales",
    },
    {
      id: "revenue", label: "Accepted value", format: "money", value: rev.value, previous: revPrev.value, change: pctChange(rev.value, revPrev.value),
      series: per((a, b) => money(accepted(a, b), "total").value), money: rev, sub: `From ${n(curAcc.length)} accepted`,
      hint: "Total price of quotations accepted in this period (what customers agreed to pay) — not yet confirmed bookings or collected payments.", href: "/dashboard/analytics?tab=performance",
    },
    {
      id: "profit", label: "Profit", format: "money", value: opts.profit ? prof.value : null, previous: opts.profit ? profPrev.value : null, change: opts.profit ? pctChange(prof.value, profPrev.value) : null,
      series: opts.profit ? per((a, b) => money(accepted(a, b), "profit").value) : [], money: opts.profit ? prof : undefined,
      sub: opts.profit ? (rev.value > 0 ? `${((prof.value / rev.value) * 100).toFixed(1)}% margin · private` : "Private — never shown to customers") : "Visible to owners and admins",
      hint: "Selling price minus supplier cost on accepted quotations (before overheads). Never shown to customers.", href: "/dashboard/analytics?tab=profit", restricted: !opts.profit,
    },
    {
      id: "average", label: "Average quotation", format: "money", value: avg, previous: avgPrev, change: pctChange(avg, avgPrev),
      series: per((a, b) => avgOf(sentIn(a, b))), sub: (() => { const k = sentIn(range.from, end).length; return k ? `Across ${n(k)} sent` : "Nothing sent in this period"; })(),
      hint: "Average total of quotations sent in this period.", href: "/dashboard/quotes?tab=all&sort=total",
    },
    {
      id: "pending", label: "Pending responses", format: "count", value: openNow.length, previous: openAt(range.from).length, change: pctChange(openNow.length, openAt(range.from).length),
      series: range.buckets.map((_, i) => openAt(bucketEnd(i)).length), sub: `${openNow.filter((q) => (q.view_count ?? 0) > 0).length} opened · ${openNow.filter((q) => !q.view_count).length} not opened`,
      hint: "Customers who received a quotation and haven't answered yet.", href: "/dashboard/quotes?tab=open",
    },
  ];
  return kpis;
}

// ── Pipeline ────────────────────────────────────────────────────────
export type StageId = "draft" | "not_opened" | "opened" | "accepted" | "rejected" | "expired";
export interface StageCard {
  id: string; reference: string; title: string; customer: string | null; total: number; currency: string;
  /** When the quotation entered its current stage (ISO). */
  since: string; views: number; validUntil: string | null; publicToken: string; destination: string; phone: string | null; email: string | null;
}
export interface StageData {
  id: StageId;
  label: string;
  count: number;
  byCurrency: Record<string, number>;
  value: number;
  unconverted: string[];
  /** Share relevant to the stage (see `pctLabel`). */
  pct: number | null;
  pctLabel: string;
  avgDays: number | null;
  avgLabel: string;
  href: string;
  cards: StageCard[];
}

const STAGE_HREF: Record<StageId, string> = {
  draft: "/dashboard/quotes?tab=draft", not_opened: "/dashboard/quotes?tab=sent", opened: "/dashboard/quotes?tab=viewed",
  accepted: "/dashboard/quotes?tab=accepted", rejected: "/dashboard/quotes?tab=rejected", expired: "/dashboard/quotes?tab=expired",
};

export function stageOfQuote(q: DashQuote): StageId {
  const s = effectiveStatus(q);
  if (s === "sent") return (q.view_count ?? 0) > 0 ? "opened" : "not_opened";
  if (s === "viewed") return "opened";
  return s as StageId;
}

function stageSince(q: DashQuote, id: StageId): string {
  switch (id) {
    case "draft": return q.created_at;
    case "not_opened": return q.sent_at ?? q.updated_at;
    case "opened": return q.first_viewed_at ?? q.sent_at ?? q.updated_at;
    case "accepted": case "rejected": return q.responded_at ?? q.updated_at;
    case "expired": return q.valid_until ? q.valid_until + "T23:59:59Z" : q.updated_at;
  }
}

export function computePipeline(quotes: DashQuote[], fx: Fx): { stages: StageData[]; total: number; sent: number } {
  const avg = (vals: number[]) => (vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length / DAY : null);
  const diff = (a: string | null, b: string | null) => (a && b ? t(b) - t(a) : NaN);
  const by: Record<StageId, DashQuote[]> = { draft: [], not_opened: [], opened: [], accepted: [], rejected: [], expired: [] };
  for (const q of quotes) by[stageOfQuote(q)].push(q);
  const sent = quotes.length - by.draft.length;
  const everOpened = quotes.filter((q) => q.status !== "draft" && ((q.view_count ?? 0) > 0 || q.first_viewed_at)).length;
  const share = (k: number, of: number) => (of ? (k / of) * 100 : null);
  const ok = (v: number) => Number.isFinite(v) && v >= 0;

  const meta: Record<StageId, { label: string; pct: number | null; pctLabel: string; avgDays: number | null; avgLabel: string }> = {
    draft: { label: "Drafts", pct: share(by.draft.length, quotes.length), pctLabel: "of all quotations", avgDays: avg(quotes.map((q) => diff(q.created_at, q.sent_at)).filter(ok)), avgLabel: "to send" },
    not_opened: { label: "Not opened", pct: share(by.not_opened.length, sent), pctLabel: "of sent", avgDays: avg(quotes.map((q) => diff(q.sent_at, q.first_viewed_at)).filter(ok)), avgLabel: "until opened" },
    opened: { label: "Opened", pct: share(everOpened, sent), pctLabel: "open rate", avgDays: avg(quotes.filter((q) => q.responded_at).map((q) => diff(q.first_viewed_at, q.responded_at)).filter(ok)), avgLabel: "to decide" },
    accepted: { label: "Accepted", pct: share(by.accepted.length, sent), pctLabel: "conversion", avgDays: avg(by.accepted.map((q) => diff(q.sent_at, q.responded_at)).filter(ok)), avgLabel: "sent → accepted" },
    rejected: { label: "Declined", pct: share(by.rejected.length, sent), pctLabel: "of sent", avgDays: avg(by.rejected.map((q) => diff(q.sent_at, q.responded_at)).filter(ok)), avgLabel: "sent → declined" },
    expired: { label: "Expired", pct: share(by.expired.length, sent), pctLabel: "of sent", avgDays: null, avgLabel: "" },
  };

  const stages = (Object.keys(by) as StageId[]).map((id) => {
    const list = by[id];
    const m = sumMoney(list.map((q) => ({ amount: Number(q.total) || 0, currency: q.currency })), fx);
    return {
      id, ...meta[id], count: list.length, byCurrency: m.byCurrency, value: m.value, unconverted: m.unconverted, href: STAGE_HREF[id],
      cards: [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 50).map((q) => ({
        id: q.id, reference: q.reference, title: q.title, customer: q.customer?.full_name ?? null, total: Number(q.total) || 0, currency: q.currency,
        since: stageSince(q, id), views: q.view_count ?? 0, validUntil: q.valid_until, publicToken: q.public_token, destination: q.destination,
        phone: q.customer?.phone ?? null, email: q.customer?.email ?? null,
      })),
    };
  });
  return { stages, total: quotes.length, sent };
}

// ── Action Center ───────────────────────────────────────────────────
export type ActionKind = "changes" | "expiring" | "viewed_no_reply" | "not_opened" | "follow_up" | "payment" | "departure" | "incomplete" | "unsent" | "accepted" | "missing_dates" | "unconfirmed";
export type Urgency = "now" | "soon" | "later";

export interface ActionQuoteRef {
  id: string; reference: string; title: string; public_token: string; status: QuoteStatus; valid_until: string | null;
  customer: { full_name: string; phone: string | null; email: string | null } | null;
}

export interface ActionItem {
  /** Stable while the underlying state is unchanged — used to dismiss an item. */
  key: string;
  kind: ActionKind;
  urgency: Urgency;
  title: string;
  detail: string;
  note?: string;
  quote: ActionQuoteRef | null;
  customerName?: string | null;
  followUpId?: string;
  paymentId?: string;
  due?: string;
  amount?: { value: number; currency: string };
  /** Sort key: lower = more urgent. */
  rank: number;
}

export interface FollowUpRow { id: string; due_date: string; note: string | null; quote_id: string | null; customer_id: string | null; customer?: { full_name: string; phone: string | null; email: string | null } | null }
export interface PaymentRow { id: string; quote_id: string; label: string; amount: number; currency: string; due_date: string | null }

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const daysBetween = (fromIso: string, toIso: string) => Math.round((Date.parse(toIso + "T00:00:00Z") - Date.parse(fromIso + "T00:00:00Z")) / DAY);
const relDay = (d: number) => (d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : d < 0 ? `${plural(-d, "day")} ago` : `in ${plural(d, "day")}`);

export function missingFields(q: DashQuote): string[] {
  const m: string[] = [];
  if (!q.customer_id) m.push("customer");
  if (!q.destination?.trim()) m.push("destination");
  if (!q.start_date) m.push("travel dates");
  if (!(Number(q.total) > 0)) m.push("prices");
  return m;
}

export function buildActionCenter(input: {
  quotes: DashQuote[];
  changeRequests: Map<string, { created_at: string; note: string }>;
  followUps: FollowUpRow[];
  payments: PaymentRow[];
  now: Date;
  can: { tracking: boolean; followUps: boolean; viewedDays: number; unopenedDays: number };
}): ActionItem[] {
  const { quotes, changeRequests, followUps, payments, now, can } = input;
  const today = now.toISOString().slice(0, 10);
  const nowMs = now.getTime();
  const byId = new Map(quotes.map((q) => [q.id, q]));
  const ref = (q: DashQuote): ActionQuoteRef => ({ id: q.id, reference: q.reference, title: q.title, public_token: q.public_token, status: effectiveStatus(q), valid_until: q.valid_until, customer: q.customer });
  const out: ActionItem[] = [];
  const push = (a: ActionItem) => out.push(a);

  for (const q of quotes) {
    const s = effectiveStatus(q);
    const cr = changeRequests.get(q.id);
    const who = q.customer?.full_name;
    if (cr && isOpen(s) && Date.parse(cr.created_at) > Date.parse(q.updated_at)) {
      push({ key: `changes:${q.id}:${cr.created_at}`, kind: "changes", urgency: "now", title: `${who ?? "Customer"} asked for changes`, detail: `${q.reference} · ${q.title}`, note: cr.note || undefined, quote: ref(q), rank: 0 });
      continue;
    }
    if (isOpen(s) && q.valid_until && q.valid_until >= today) {
      const left = daysBetween(today, q.valid_until);
      if (left <= 3) {
        push({ key: `expiring:${q.id}:${q.valid_until}`, kind: "expiring", urgency: left <= 1 ? "now" : "soon", title: `Expires ${relDay(left)}`, detail: `${q.reference} · ${q.title}${who ? ` · ${who}` : ""}`, quote: ref(q), due: q.valid_until, rank: 10 + left });
        continue;
      }
    }
    if (can.followUps && can.tracking && s === "viewed" && q.last_viewed_at && nowMs - Date.parse(q.last_viewed_at) > can.viewedDays * DAY) {
      const d = Math.floor((nowMs - Date.parse(q.last_viewed_at)) / DAY);
      push({ key: `viewed:${q.id}:${q.last_viewed_at}`, kind: "viewed_no_reply", urgency: "soon", title: `${who ?? "Customer"} opened it, no decision yet`, detail: `${q.reference} · viewed ${plural(q.view_count, "time")} · last ${plural(d, "day")} ago`, quote: ref(q), rank: 30 });
      continue;
    }
    if (can.followUps && s === "sent" && !q.view_count && q.sent_at && nowMs - Date.parse(q.sent_at) > can.unopenedDays * DAY) {
      const d = Math.floor((nowMs - Date.parse(q.sent_at)) / DAY);
      push({ key: `unopened:${q.id}:${q.sent_at}`, kind: "not_opened", urgency: "soon", title: can.tracking ? `${who ?? "Customer"} hasn't opened it` : `No response from ${who ?? "the customer"}`, detail: `${q.reference} · sent ${plural(d, "day")} ago`, quote: ref(q), rank: 35 });
      continue;
    }
    if (s === "draft") {
      const miss = missingFields(q);
      if (miss.length) {
        push({ key: `incomplete:${q.id}:${q.updated_at}`, kind: "incomplete", urgency: "later", title: "Incomplete quotation", detail: `${q.reference} · ${q.title} · missing ${miss.join(", ")}`, quote: ref(q), rank: 70 });
      } else if (nowMs - Date.parse(q.updated_at) > DAY) {
        push({ key: `unsent:${q.id}:${q.updated_at}`, kind: "unsent", urgency: "later", title: "Ready to send", detail: `${q.reference} · ${q.title} · last edited ${plural(Math.floor((nowMs - Date.parse(q.updated_at)) / DAY), "day")} ago`, quote: ref(q), rank: 65 });
      }
      continue;
    }
    if (s === "accepted" && q.booking_status === "none" && q.start_date && q.start_date >= today && daysBetween(today, q.start_date) <= 30) {
      const left = daysBetween(today, q.start_date);
      push({ key: `unconfirmed:${q.id}:${q.start_date}`, kind: "unconfirmed", urgency: left <= 7 ? "now" : "soon", title: `Booking not confirmed — ${who ?? "customer"} departs ${relDay(left)}`, detail: `${q.reference} · ${q.destination || q.title} · confirm with suppliers and mark it booked`, quote: ref(q), due: q.start_date, rank: 8 + left / 10 });
      continue;
    }
    if (isOpen(s) && !q.start_date && q.sent_at) {
      push({ key: `nodates:${q.id}:${q.updated_at}`, kind: "missing_dates", urgency: "later", title: "Travel dates missing", detail: `${q.reference} · ${q.title}${who ? ` · ${who}` : ""} · ask the customer for dates`, quote: ref(q), rank: 60 });
    }
    if (s === "accepted" && q.start_date && q.start_date >= today) {
      const left = daysBetween(today, q.start_date);
      if (left <= 14) {
        push({ key: `departure:${q.id}:${q.start_date}`, kind: "departure", urgency: left <= 3 ? "now" : left <= 7 ? "soon" : "later", title: `${who ?? "Customer"} departs ${relDay(left)}`, detail: `${q.reference} · ${q.destination || q.title}`, quote: ref(q), due: q.start_date, rank: 20 + left });
        continue;
      }
    }
    if (s === "accepted" && q.booking_status === "none" && q.responded_at && nowMs - Date.parse(q.responded_at) >= 3 * DAY && (!q.start_date || q.start_date >= today)) {
      push({ key: `booking:${q.id}`, kind: "unconfirmed", urgency: "later", title: `Accepted ${Math.floor((nowMs - Date.parse(q.responded_at)) / DAY)} days ago — booking not confirmed`, detail: `${q.reference} · ${q.title}${who ? ` · ${who}` : ""}`, quote: ref(q), rank: 55 });
      continue;
    }
    if (s === "accepted" && q.responded_at && nowMs - Date.parse(q.responded_at) < 3 * DAY) {
      push({ key: `accepted:${q.id}`, kind: "accepted", urgency: "soon", title: `${who ?? "Customer"} accepted — confirm the booking`, detail: `${q.reference} · ${q.title}`, quote: ref(q), rank: 25 });
    }
  }

  for (const f of followUps) {
    const left = daysBetween(today, f.due_date);
    if (left > 7) continue;
    const q = f.quote_id ? byId.get(f.quote_id) : undefined;
    const who = q?.customer?.full_name ?? f.customer?.full_name ?? null;
    push({
      key: `followup:${f.id}`, kind: "follow_up", urgency: left <= 0 ? "now" : left <= 2 ? "soon" : "later",
      title: left < 0 ? `Follow-up overdue (${relDay(left)})` : `Follow-up due ${relDay(left)}`,
      detail: [who, q ? `${q.reference} · ${q.title}` : null].filter(Boolean).join(" · ") || "Reminder",
      note: f.note ?? undefined, quote: q ? ref(q) : null, customerName: who, followUpId: f.id, due: f.due_date, rank: left <= 0 ? 5 + left / 100 : 40 + left,
    });
  }

  for (const p of payments) {
    if (!p.due_date) continue;
    const left = daysBetween(today, p.due_date);
    if (left > 14) continue;
    const q = byId.get(p.quote_id);
    push({
      key: `payment:${p.id}`, kind: "payment", urgency: left < 0 ? "now" : left <= 7 ? "soon" : "later",
      title: left < 0 ? `Payment overdue (${relDay(left)})` : `Payment due ${relDay(left)}`,
      detail: [p.label, q?.customer?.full_name, q?.reference].filter(Boolean).join(" · "),
      quote: q ? ref(q) : null, paymentId: p.id, due: p.due_date, amount: { value: Number(p.amount), currency: p.currency }, rank: left < 0 ? 3 : 45 + left,
    });
  }
  return out.sort((a, b) => a.rank - b.rank);
}

/** Smart Action Center grouping: urgent → today → this week → later. */
export type ActionBucket = "urgent" | "today" | "week" | "later";
export const BUCKET_LABEL: Record<ActionBucket, string> = { urgent: "Urgent", today: "Today", week: "This week", later: "Later" };
export function actionBucket(a: ActionItem, today: string): ActionBucket {
  if (a.due && a.due < today) return "urgent";
  if (a.kind === "changes") return "urgent";
  if (a.due === today) return a.urgency === "now" && a.kind !== "follow_up" ? "urgent" : "today";
  if (a.urgency === "now") return "urgent";
  if (a.due && daysBetween(today, a.due) <= 7) return "week";
  if (a.urgency === "soon") return "week";
  return "later";
}

// ── Daily briefing (rule-based — no AI request) ─────────────────────
export type InsightCategory = "urgent" | "change" | "opportunity" | "recommendation";
export interface Insight {
  id: string;
  tone: "positive" | "warning" | "info";
  /** Urgent issues, notable changes, opportunities, recommended actions. */
  category: InsightCategory;
  text: string;
  /** Why it matters — the reasoning behind the insight, from the same records. */
  why: string;
  action?: { label: string; href: string };
}

export function buildBriefing(input: { quotes: DashQuote[]; actions: ActionItem[]; range: ResolvedRange; kpis: KpiData[]; now: Date }): Insight[] {
  const { quotes, actions, range, kpis, now } = input;
  const out: Insight[] = [];
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now.getTime() + DAY).toISOString().slice(0, 10);
  const nowMs = now.getTime();
  const span = range.label.replace(/^Last /, "").toLowerCase();

  // Urgent
  const changes = actions.filter((a) => a.kind === "changes").length;
  if (changes) out.push({ id: "changes", tone: "warning", category: "urgent", text: `${plural(changes, "customer")} asked for changes to ${changes === 1 ? "a quotation" : "their quotations"}.`, why: "A customer asking for changes is still interested — a quick revised version is the shortest path to a booking.", action: { label: "Review", href: "/dashboard/quotes?tab=attention" } });

  const expSoon = quotes.filter((q) => isOpen(effectiveStatus(q)) && q.valid_until && q.valid_until >= today && q.valid_until <= tomorrow);
  if (expSoon.length) {
    const viewed = expSoon.filter((q) => q.view_count > 0).length;
    out.push({ id: "expiring", tone: "warning", category: "urgent", text: `${plural(expSoon.length, "quotation")} expire${expSoon.length === 1 ? "s" : ""} by tomorrow.`, why: `Once a quotation expires the customer can no longer accept it online.${viewed ? ` ${viewed} of them ${viewed === 1 ? "was" : "were"} opened by the customer.` : ""}`, action: { label: "View", href: `/dashboard/quotes?tab=open&expires_from=${today}&expires_to=${tomorrow}` } });
  }

  const overdue = actions.filter((a) => a.kind === "payment" && a.due && a.due < today).length;
  if (overdue) out.push({ id: "payments", tone: "warning", category: "urgent", text: `${plural(overdue, "payment")} ${overdue === 1 ? "is" : "are"} overdue.`, why: "Recorded payment milestones are past their due date — unpaid trips can block supplier confirmations.", action: { label: "Action Center", href: "/dashboard#actions" } });

  const unconfirmed = actions.filter((a) => a.kind === "unconfirmed" && a.urgency !== "later").length;
  if (unconfirmed) out.push({ id: "unconfirmed", tone: "warning", category: "urgent", text: `${plural(unconfirmed, "trip")} departing within 30 days ${unconfirmed === 1 ? "isn't" : "aren't"} marked as booked.`, why: "Accepted trips without a confirmed booking risk losing hotel or flight availability before departure.", action: { label: "Review", href: "/dashboard#actions" } });

  // Changes
  const conv = kpis.find((k) => k.id === "conversion");
  if (conv?.change != null && Math.abs(conv.change) >= 3) {
    out.push({ id: "conversion", tone: conv.change > 0 ? "positive" : "warning", category: "change", text: `Your win rate ${conv.change > 0 ? "increased" : "dropped"} ${Math.abs(conv.change).toFixed(0)} points vs. the previous ${span}.`, why: `Based on ${conv.sub.replace(/^of /, "")} in this period. Win rate = accepted ÷ quotations that reached a decision.`, action: { label: "Sales analysis", href: "/dashboard/analytics?tab=sales" } });
  }
  const rev = kpis.find((k) => k.id === "revenue");
  if (rev?.change != null && Math.abs(rev.change) >= 20 && (rev.previous ?? 0) > 0) {
    out.push({ id: "revenue", tone: rev.change > 0 ? "positive" : "warning", category: "change", text: `Accepted value is ${rev.change > 0 ? "up" : "down"} ${Math.abs(rev.change).toFixed(0)}% vs. the previous ${span}.`, why: `${rev.sub}. Compared with accepted quotations in the equally long period before.`, action: { label: "Performance", href: "/dashboard/analytics?tab=performance" } });
  }

  // Opportunities
  const silent = quotes.filter((q) => isOpen(effectiveStatus(q)) && q.sent_at && nowMs - Date.parse(q.sent_at) > 5 * DAY);
  const silentCustomers = new Set(silent.map((q) => q.customer_id ?? q.id)).size;
  if (silentCustomers) out.push({ id: "silent", tone: "info", category: "opportunity", text: `${plural(silentCustomers, "customer")} ${silentCustomers === 1 ? "hasn't" : "haven't"} responded in over 5 days.`, why: "A short, friendly follow-up often brings an answer — open quotations aren't lost yet.", action: { label: "Follow up", href: "/dashboard/quotes?tab=open&sort=updated&dir=asc" } });

  const monthStart = `${today.slice(0, 7)}-01`;
  const dest = new Map<string, number>();
  for (const q of quotes) {
    if (q.created_at.slice(0, 10) < monthStart) continue;
    const key = (q.destination || "").split(",").pop()!.trim();
    if (key) dest.set(key, (dest.get(key) ?? 0) + 1);
  }
  const top = [...dest].sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 2) out.push({ id: "destination", tone: "info", category: "opportunity", text: `${top[0]} is your most requested destination this month (${plural(top[1], "quotation")}).`, why: "Repeated demand is a signal to save a reusable package or negotiate better supplier rates for it.", action: { label: "See them", href: `/dashboard/quotes?destination=${encodeURIComponent(top[0])}` } });

  // Recommendations
  const departures = actions.filter((a) => a.kind === "departure" && a.due && daysBetween(today, a.due) <= 7).length;
  if (departures) out.push({ id: "departures", tone: "info", category: "recommendation", text: `${plural(departures, "trip")} depart${departures === 1 ? "s" : ""} in the next 7 days.`, why: "A pre-departure message with final details is a good moment to check documents and confirm transfers.", action: { label: "Calendar", href: "/dashboard/calendar" } });

  const incomplete = actions.filter((a) => a.kind === "incomplete").length;
  if (incomplete) out.push({ id: "incomplete", tone: "info", category: "recommendation", text: `You have ${plural(incomplete, "incomplete quotation")}.`, why: "Drafts missing a customer, destination, dates or prices can't be sent yet.", action: { label: "Finish", href: "/dashboard/quotes?tab=draft" } });

  return out.slice(0, 8);
}

// ── Agenda ──────────────────────────────────────────────────────────
export type AgendaKind = "departure" | "return" | "follow_up" | "payment" | "expiry";
export interface AgendaEvent { id: string; date: string; kind: AgendaKind; title: string; sub: string; href: string; overdue?: boolean }

export function buildAgenda(input: { quotes: DashQuote[]; followUps: FollowUpRow[]; payments: PaymentRow[]; from: string; to: string; today: string; includeOverdue?: boolean }): AgendaEvent[] {
  const { quotes, followUps, payments, from, to, today } = input;
  const inWin = (d: string | null | undefined) => !!d && d >= from && d <= to;
  const byId = new Map(quotes.map((q) => [q.id, q]));
  const out: AgendaEvent[] = [];
  for (const q of quotes) {
    const s = effectiveStatus(q);
    const who = q.customer?.full_name ?? "No customer";
    if (s === "accepted" && inWin(q.start_date)) out.push({ id: `dep:${q.id}`, date: q.start_date!, kind: "departure", title: `${who} departs`, sub: `${q.destination || q.title} · ${q.reference}`, href: `/dashboard/quotes/${q.id}` });
    if (s === "accepted" && q.end_date && q.end_date !== q.start_date && inWin(q.end_date)) out.push({ id: `ret:${q.id}`, date: q.end_date, kind: "return", title: `${who} returns`, sub: `${q.destination || q.title} · ${q.reference}`, href: `/dashboard/quotes/${q.id}` });
    if (isOpen(s) && inWin(q.valid_until)) out.push({ id: `exp:${q.id}`, date: q.valid_until!, kind: "expiry", title: "Quotation expires", sub: `${q.reference} · ${who}`, href: `/dashboard/quotes/${q.id}` });
  }
  for (const f of followUps) {
    const overdue = f.due_date < today;
    if (!inWin(f.due_date) && !(input.includeOverdue && overdue)) continue;
    const q = f.quote_id ? byId.get(f.quote_id) : undefined;
    const who = q?.customer?.full_name ?? f.customer?.full_name ?? "";
    out.push({ id: `fu:${f.id}`, date: overdue && input.includeOverdue ? today : f.due_date, kind: "follow_up", title: f.note?.trim() ? f.note.trim().slice(0, 80) : "Follow up", sub: [who, q?.reference].filter(Boolean).join(" · ") || "Reminder", href: q ? `/dashboard/quotes/${q.id}` : f.customer_id ? `/dashboard/customers/${f.customer_id}` : "/dashboard", overdue });
  }
  for (const p of payments) {
    if (!p.due_date) continue;
    const overdue = p.due_date < today;
    if (!inWin(p.due_date) && !(input.includeOverdue && overdue)) continue;
    const q = byId.get(p.quote_id);
    out.push({ id: `pay:${p.id}`, date: overdue && input.includeOverdue ? today : p.due_date, kind: "payment", title: `Payment due · ${p.label}`, sub: [q?.customer?.full_name, q?.reference].filter(Boolean).join(" · "), href: `/dashboard/quotes/${p.quote_id}`, overdue });
  }
  const order: Record<AgendaKind, number> = { payment: 0, follow_up: 1, departure: 2, expiry: 3, return: 4 };
  return out.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
}
