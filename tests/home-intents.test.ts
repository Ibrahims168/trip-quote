import { describe, expect, it } from "vitest";
import { routeCommand } from "@/lib/home/intent";

const NOW = new Date(2026, 11, 3); // Thu 3 Dec 2026
const first = (t: string, files = 0) => routeCommand(t, { now: NOW, files })[0]!;

describe("AI workspace commands", () => {
  it("routes the brief's examples, keeping data questions free", () => {
    expect(first("Create a 7-day Thailand package for two adults.")).toMatchObject({ intent: { kind: "ai_quote" }, ai: true });
    expect(first("Show me all unpaid quotations")).toMatchObject({ intent: { kind: "payments" }, ai: false });
    expect(first("Find customers traveling next week")).toMatchObject({ intent: { kind: "departures", from: "2026-12-07", to: "2026-12-13" }, ai: false });
    expect(first("Create a quotation from this screenshot")).toMatchObject({ intent: { kind: "attach" }, ai: false });
    expect(first("Create a quotation from this screenshot", 1)).toMatchObject({ intent: { kind: "ai_import" }, ai: true });
    expect(first("Show my revenue this month")).toMatchObject({ intent: { kind: "revenue", from: "2026-12-01", to: "2026-12-03", label: "this month" }, ai: false });
    expect(first("Continue my last quotation")).toMatchObject({ intent: { kind: "continue_last" }, ai: false });
    expect(first("Build a 10-day Japan itinerary")).toMatchObject({ intent: { kind: "ai_itinerary" }, ai: true });
    expect(first("Which quotations are expiring tomorrow?")).toMatchObject({ intent: { kind: "expiring", from: "2026-12-04", to: "2026-12-04" }, ai: false });
  });

  it("handles revenue periods and leaves old phrasings unchanged", () => {
    expect(first("how much did we make last month?")).toMatchObject({ intent: { kind: "revenue", from: "2026-11-01", to: "2026-11-30", label: "last month" }, ai: false });
    expect(first("revenue next month")).toMatchObject({ intent: { kind: "revenue", from: "2027-01-01", to: "2027-01-31" } });
    expect(first("quotations expiring soon").intent).toEqual({ kind: "quotes", filter: "expiring" });
    expect(first("where was I")).toMatchObject({ intent: { kind: "continue_last" } });
  });
});

import { parseTripBrief, revenueReport } from "@/lib/home/workspace";
import type { DashQuote } from "@/lib/dashboard/metrics";

describe("trip briefs", () => {
  it("reads destination, length and travellers", () => {
    expect(parseTripBrief("Build a 10-day Japan itinerary")).toMatchObject({ destination: "Japan", days: 10, adults: 2 });
    expect(parseTripBrief("Plan an itinerary for 7 nights in Kyoto and Osaka for 3 adults and 1 child")).toMatchObject({ destination: "Kyoto and Osaka", days: 8, adults: 3, children: 1 });
    expect(parseTripBrief("two week honeymoon itinerary to Bali")).toMatchObject({ destination: "Bali", days: 14, adults: 2 });
    expect(parseTripBrief("make an itinerary").destination).toBe("");
  });
});

describe("revenue report", () => {
  const q = (p: Partial<DashQuote>): DashQuote => ({ id: Math.random().toString(36).slice(2), reference: "Q-1", title: "Trip", status: "accepted", currency: "USD", total: 1000, profit: 100, destination: null, created_at: "2026-11-01T00:00:00Z", updated_at: "2026-12-02T10:00:00Z", sent_at: "2026-11-02T00:00:00Z", first_viewed_at: null, last_viewed_at: null, responded_at: "2026-12-02T10:00:00Z", valid_until: null, view_count: 1, start_date: null, end_date: null, public_token: "t", customer_id: null, customer: null, ...p } as DashQuote);
  it("counts accepted quotations in the period, converts currencies and compares", () => {
    const quotes = [
      q({ total: 1000 }),
      q({ total: 500, currency: "EUR", responded_at: "2026-12-03T09:00:00Z" }),
      q({ total: 300, currency: "AED", responded_at: "2026-12-01T09:00:00Z" }), // no rate → listed separately
      q({ total: 800, responded_at: "2026-11-29T09:00:00Z" }), // previous period (same length: 28–30 Nov)
      q({ total: 999, status: "sent", responded_at: null }), // not accepted
    ];
    const r = revenueReport(quotes, "2026-12-01", "2026-12-03", "this month", { base: "USD", rates: { EUR: 0.5 }, date: "2026-12-03" });
    expect(r.count).toBe(3);
    expect(r.total.value).toBe(2000); // 1000 USD + 500 EUR at 0.5
    expect(r.total.unconverted).toEqual(["AED"]);
    expect(r.previous.value).toBe(800);
    expect(r.daily.map((d) => d.value)).toEqual([0, 1000, 1000]);
    expect(r.top[0]!.amount).toBe(1000);
  });
});
