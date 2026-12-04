import { describe, expect, it } from "vitest";
import { enrich, redactPrivate, wilson, type AQuote, type Fx } from "@/lib/analytics/model";
import { makeBuckets, resolvePeriod } from "@/lib/analytics/period";
import { summarize } from "@/lib/analytics/performance";
import { funnel } from "@/lib/analytics/sales";
import { healthScore } from "@/lib/analytics/health";
import { scoreQuotes } from "@/lib/analytics/scoring";
import { forecast } from "@/lib/analytics/forecast";
import { detectLeakage, profitByCategory } from "@/lib/analytics/profit";
import { marginFromMarkup, normalizeScenarios, simulate } from "@/lib/analytics/simulator";
import { customerIntel } from "@/lib/analytics/customers";
import { operationsRadar, opportunities } from "@/lib/analytics/operations";
import { buildReport } from "@/lib/analytics/report";
import { geoLookup } from "@/lib/analytics/geo";
import { actionBucket, buildActionCenter, type ActionItem } from "@/lib/dashboard/metrics";

const NOW = new Date();
const DAY = 86_400_000;
const ago = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
const day = (d: number) => new Date(NOW.getTime() + d * DAY).toISOString().slice(0, 10);
const NO_FX: Fx = { base: "USD", rates: {}, date: null };
const FX: Fx = { base: "USD", rates: { EUR: 0.5 }, date: "2026-12-01" };

let n = 0;
const q = (p: Partial<AQuote> = {}): AQuote => ({
  id: `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, reference: `Q-${n}`, title: `Trip ${n}`, status: "sent", currency: "USD", total: 1000, profit: 200,
  subtotal: 1000, discount_amount: 0, tax_amount: 0, total_cost: 800, destination: "Bangkok, Thailand", created_at: ago(20), updated_at: ago(20), sent_at: ago(20),
  first_viewed_at: null, last_viewed_at: null, responded_at: null, valid_until: day(30), view_count: 0, start_date: null, end_date: null, public_token: "t".repeat(36),
  customer_id: "c1", customer: { full_name: "Sam Lee", phone: null, email: null }, created_by: "u1", assigned_to: null, booking_status: "none",
  items: [{ category: "hotel", title: "Hotel", quantity: 1, unit_cost: 800, unit_price: 1000 }], ...p,
});
const accepted = (d: number, p: Partial<AQuote> = {}) => q({ status: "accepted", sent_at: ago(d + 3), responded_at: ago(d), created_at: ago(d + 4), ...p });
const declined = (d: number, p: Partial<AQuote> = {}) => q({ status: "rejected", sent_at: ago(d + 3), responded_at: ago(d), created_at: ago(d + 4), ...p });

describe("periods", () => {
  it("resolves presets, previous-period and year-over-year windows", () => {
    const p = resolvePeriod({ key: "30d", compare: "previous" }, NOW);
    expect(p.to - p.from).toBe(30 * DAY);
    expect(p.compareTo).toBe(p.from);
    expect(p.granularity).toBe("day");
    const y = resolvePeriod({ key: "mtd", compare: "yoy" }, NOW);
    expect(new Date(y.compareFrom!).getUTCFullYear()).toBe(new Date(y.from).getUTCFullYear() - 1);
    expect(y.compareBuckets).toHaveLength(y.buckets.length);
  });
  it("accepts custom ranges, swaps reversed dates and ignores junk", () => {
    const c = resolvePeriod({ key: "custom", from: "2026-03-10", to: "2026-03-01" }, NOW);
    expect(c.fromIso).toBe("2026-03-01");
    expect(c.toIso).toBe("2026-03-10");
    expect(resolvePeriod({ key: "custom", from: "nope", to: "x" }, NOW).key).toBe("30d");
    expect(resolvePeriod({ key: "evil" }, NOW).key).toBe("30d");
  });
  it("month buckets cover the window without gaps", () => {
    const from = Date.UTC(2026, 0, 15), to = Date.UTC(2026, 3, 1);
    const b = makeBuckets(from, to, "month");
    expect(b.map((x) => x.label)).toEqual(["Jan", "Feb", "Mar"]);
    expect(b[0]!.start).toBe(from);
    expect(b.at(-1)!.end).toBe(to);
  });
});

describe("metric definitions", () => {
  it("keeps conversion rate (of sent) and win rate (of decided) distinct", () => {
    const list = enrich([accepted(2, { sent_at: ago(5) }), declined(3, { sent_at: ago(6) }), q({ sent_at: ago(4) }), q({ sent_at: ago(3) })], NO_FX);
    const s = summarize(list, [], NOW.getTime() - 30 * DAY, NOW.getTime() + DAY, NO_FX);
    expect(s.sent).toBe(4);
    expect(s.conversion).toBe(25); // 1 of 4 sent
    expect(s.winRate).toBe(50); // 1 of 2 decided
  });
  it("separates accepted value, confirmed bookings and collected cash, and never adds unconvertible money", () => {
    const a = accepted(2, { booking_status: "confirmed" });
    const b = accepted(2, { currency: "AED", total: 5000 });
    const list = enrich([a, b], FX);
    const s = summarize(list, [{ id: "p", quote_id: a.id, amount: 300, currency: "USD", status: "paid", due_date: null, paid_at: ago(1), label: "Deposit" }], NOW.getTime() - 30 * DAY, NOW.getTime() + DAY, FX);
    expect(s.revenue.value).toBe(1000);
    expect(s.revenue.unconverted).toEqual(["AED"]);
    expect(s.confirmed.value).toBe(1000);
    expect(s.collected.value).toBe(300);
  });
  it("redaction removes every private figure before calculation", () => {
    const r = redactPrivate(q());
    expect(r.profit).toBe(0);
    expect(r.total_cost).toBe(0);
    expect(r.items.every((i) => i.unit_cost === 0)).toBe(true);
  });
});

describe("funnel", () => {
  it("follows the cohort and finds the biggest drop-off", () => {
    const list = enrich([q({ status: "draft", sent_at: null }), q({ status: "draft", sent_at: null }), q({ status: "draft", sent_at: null }), q(), accepted(1)], NO_FX);
    const f = funnel(list, NOW.getTime() - 60 * DAY, NOW.getTime() + DAY, false);
    expect(f.stages.map((s) => s.count)).toEqual([5, 2, 1, 1]);
    expect(f.biggestDrop?.from).toBe("Created");
  });
});

describe("health score", () => {
  it("refuses to score with too little data", () => {
    const h = healthScore({ list: enrich([q()], NO_FX), followUps: [], payments: [], now: NOW, minMargin: 5, profit: true });
    expect(h.score).toBeNull();
    expect(h.reason).toContain("5 quotations");
  });
  it("is a transparent weighted average once enough factors are measured", () => {
    const quotes = [...Array.from({ length: 4 }, (_, i) => accepted(5 + i)), ...Array.from({ length: 4 }, (_, i) => declined(5 + i)), q({ start_date: day(40) })];
    const h = healthScore({ list: enrich(quotes, NO_FX), followUps: [], payments: [], now: NOW, minMargin: 5, profit: false });
    expect(h.score).not.toBeNull();
    expect(h.factors.find((f) => f.id === "margin")).toBeUndefined(); // private factor hidden without profit access
    expect(h.factors.find((f) => f.id === "win_rate")!.score).toBe(100); // 50% ≥ 40% target
  });
});

describe("opportunity scoring", () => {
  it("explains every point and only reports historical rates with enough data", () => {
    const viewed = q({ status: "viewed", view_count: 4, last_viewed_at: ago(1), first_viewed_at: ago(2) });
    const r = scoreQuotes(enrich([viewed, q({ sent_at: ago(9) })], NO_FX), { now: NOW, changeRequests: new Set([viewed.id]), tracking: true });
    const top = r.quotes[0]!;
    expect(top.id).toBe(viewed.id);
    expect(top.score).toBe(top.signals.reduce((a, s) => a + s.points, 0));
    expect(top.signals.map((s) => s.label)).toContain("Customer asked for changes");
    expect(r.calibration.sufficient).toBe(false);
  });
});

describe("forecast", () => {
  it("produces no figures with insufficient history", () => {
    const f = forecast(enrich([q(), accepted(10)], NO_FX), [], NO_FX, NOW, { tracking: false });
    expect(f.scenarios).toBeNull();
    expect(f.sufficiency).toBe("low");
  });
  it("brackets the expected value between conservative and optimistic", () => {
    const hist = [...Array.from({ length: 6 }, (_, i) => accepted(10 + i)), ...Array.from({ length: 6 }, (_, i) => declined(10 + i))];
    const f = forecast(enrich([...hist, q(), q()], NO_FX), [], NO_FX, NOW, { tracking: false });
    const [lo, mid, hi] = f.scenarios!;
    expect(mid!.value).toBe(1000); // 2000 open × 50%
    expect(lo!.value).toBeLessThan(mid!.value);
    expect(hi!.value).toBeGreaterThan(mid!.value);
  });
  it("wilson interval stays within 0–100", () => {
    const w = wilson(0, 3)!;
    expect(w.low).toBe(0);
    expect(w.high).toBeLessThanOrEqual(100);
  });
});

describe("profit leakage", () => {
  it("flags missing costs, below-cost lines, low margins and big discounts with explanations", () => {
    const missing = q({ items: [{ category: "hotel", title: "Resort", quantity: 1, unit_cost: 0, unit_price: 900 }] });
    const below = q({ items: [{ category: "flight", title: "Flight", quantity: 2, unit_cost: 500, unit_price: 450 }], profit: -100 });
    const thin = q({ profit: 20, subtotal: 1000, items: [{ category: "hotel", title: "H", quantity: 1, unit_cost: 980, unit_price: 1000 }] });
    const disc = q({ subtotal: 1000, discount_amount: 300, total: 700, profit: -100 });
    const r = detectLeakage(enrich([missing, below, thin, disc], NO_FX), NOW.getTime() - 60 * DAY, NOW.getTime() + DAY, { minMargin: 5, fx: NO_FX });
    const kinds = r.issues.map((i) => i.kind);
    expect(kinds).toContain("missing_cost");
    expect(kinds).toContain("below_cost");
    expect(kinds).toContain("low_margin");
    expect(kinds).toContain("excessive_discount");
    expect(r.issues.find((i) => i.kind === "below_cost")!.impact).toBe(100);
    expect(r.issues.every((i) => i.detail.length > 20 && i.action.href)).toBe(true);
  });
  it("profit by category uses line prices and costs on accepted quotations", () => {
    const r = profitByCategory(enrich([accepted(3)], NO_FX), NOW.getTime() - 30 * DAY, NOW.getTime() + DAY, NO_FX);
    expect(r.rows[0]).toMatchObject({ id: "hotel", revenue: 1000, cost: 800, profit: 200, margin: 20, markup: 25 });
  });
});

describe("simulator", () => {
  it("computes sales, profit and break-even", () => {
    const r = simulate({ volume: 20, conversion: 25, avgValue: 2000, marginMode: "direct", margin: 20, markup: 0, discount: 0, opex: 4000 });
    expect(r.monthlySales).toBe(10_000);
    expect(r.monthlyGrossProfit).toBe(2000);
    expect(r.monthlyOperatingProfit).toBe(-2000);
    expect(r.breakEven.sales).toBe(20_000);
    expect(r.breakEven.volume).toBe(40);
  });
  it("derives margin from markup and discount", () => {
    expect(marginFromMarkup(25, 0)).toBeCloseTo(20);
    expect(marginFromMarkup(25, 20)).toBeCloseTo(0);
  });
  it("normalizes untrusted saved scenarios", () => {
    const s = normalizeScenarios([{ id: "a", name: "x", input: { volume: -5, conversion: 500 } }, { evil: true }, "junk"]);
    expect(s).toHaveLength(1);
    expect(s[0]!.input.volume).toBe(0);
    expect(s[0]!.input.conversion).toBe(100);
  });
});

describe("customers", () => {
  it("segments by visible rules only", () => {
    const quotes = [accepted(10, { customer_id: "a" }), accepted(400, { customer_id: "a" }), accepted(20, { customer_id: "b" }), q({ customer_id: "c" }), declined(5, { customer_id: "d" }), declined(6, { customer_id: "d" })];
    const customers = ["a", "b", "c", "d"].map((id) => ({ id, full_name: id.toUpperCase(), country: null, created_at: ago(500) }));
    const c = customerIntel(enrich(quotes, NO_FX), customers, [], NO_FX, NOW, false);
    const seg = (id: string) => c.rows.find((r) => r.id === id)!.segments;
    expect(seg("a")).toContain("repeat");
    expect(seg("b")).toContain("one_time");
    expect(seg("c")).toContain("prospect");
    expect(seg("d")).toContain("unconverted");
    expect(c.totals.repeatRate).toBe(50);
  });
});

describe("operations", () => {
  it("builds the radar only from saved records", () => {
    const trip = accepted(3, { start_date: day(5), end_date: day(12), items: [{ category: "hotel", title: "Beach Resort", quantity: 1, unit_cost: 1, unit_price: 2, details: { _in: day(5), _out: day(12) } }] });
    const ev = operationsRadar({ list: enrich([trip], NO_FX), followUps: [], payments: [], today: day(0) });
    expect(ev.map((e) => e.kind).sort()).toEqual(["check_in", "check_out", "departure", "return", "unconfirmed"].sort());
  });
  it("finds returning customers and recoverable offers", () => {
    const prior = accepted(200, { customer_id: "r" });
    const again = q({ customer_id: "r", created_at: ago(5), sent_at: ago(5) });
    const lapsed = q({ customer_id: "z", status: "sent", valid_until: day(-3), view_count: 2 });
    const o = opportunities({ list: enrich([prior, again, lapsed], NO_FX), now: NOW, tracking: true, changeRequests: new Set() });
    expect(o.find((x) => x.kind === "returning")?.quote?.id).toBe(again.id);
    expect(o.find((x) => x.kind === "recoverable")?.quote?.id).toBe(lapsed.id);
  });
});

describe("smart action center buckets", () => {
  const item = (p: Partial<ActionItem>): ActionItem => ({ key: "k", kind: "follow_up", urgency: "later", title: "", detail: "", quote: null, rank: 1, ...p });
  it("groups urgent, today, this week and later", () => {
    const t = day(0);
    expect(actionBucket(item({ due: day(-1) }), t)).toBe("urgent");
    expect(actionBucket(item({ due: t, urgency: "now" }), t)).toBe("today");
    expect(actionBucket(item({ kind: "expiring", due: t, urgency: "now" }), t)).toBe("urgent");
    expect(actionBucket(item({ due: day(4) }), t)).toBe("week");
    expect(actionBucket(item({ due: day(20) }), t)).toBe("later");
  });
  it("flags accepted trips departing soon without a confirmed booking", () => {
    const trip = accepted(4, { start_date: day(6) });
    const items = buildActionCenter({ quotes: [trip], changeRequests: new Map(), followUps: [], payments: [], now: NOW, can: { tracking: true, followUps: true, viewedDays: 3, unopenedDays: 3 } });
    expect(items[0]!.kind).toBe("unconfirmed");
    expect(items[0]!.urgency).toBe("now");
  });
});

describe("report", () => {
  it("hides advanced and private sections according to access", () => {
    const base = { payments: [], customers: [], members: [], changeRequests: new Set<string>(), fx: NO_FX, currency: "USD", minMargin: 5, defaultMarkup: 15, period: resolvePeriod({ key: "90d" }, NOW), now: NOW, truncated: false };
    const quotes = [accepted(3), q()];
    const pro = buildReport({ ...base, quotes, access: { profit: false, tracking: true, advanced: false, ai: false, aiUpsell: true } });
    expect(pro.profit).toBeNull();
    expect(pro.destinations).toBeNull();
    expect(pro.kpis.some((k) => k.id === "profit")).toBe(false);
    expect(pro.rows.every((r) => r.profit === null)).toBe(true);
    const owner = buildReport({ ...base, quotes, access: { profit: true, tracking: true, advanced: true, ai: true, aiUpsell: false } });
    expect(owner.profit).not.toBeNull();
    expect(owner.destinations![0]!.name).toBe("Thailand");
    expect(JSON.parse(JSON.stringify(owner)).period.key).toBe("90d"); // serialisable
  });
  it("places known destinations on the map and leaves unknown ones off", () => {
    expect(geoLookup("Thailand", "Phuket, Thailand")).not.toBeNull();
    expect(geoLookup("Atlantis", "Atlantis")).toBeNull();
  });
});
