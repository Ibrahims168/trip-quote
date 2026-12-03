import { describe, expect, it } from "vitest";
import { calculateQuote, priceFromMargin, priceFromMarkup } from "@/lib/pricing";
import { computeStats, effectiveStatus } from "@/lib/stats";
import { quoteSchema } from "@/lib/validation";
import en from "@/lib/i18n/en";
import ar from "@/lib/i18n/ar";
import he from "@/lib/i18n/he";

const base = { discount_type: "amount" as const, discount_value: 0, tax_rate: 0, adults: 2, children: 0 };

describe("calculateQuote", () => {
  it("sums cost and selling price by quantity", () => {
    const r = calculateQuote({ ...base, items: [{ quantity: 2, unit_cost: 100, unit_price: 120 }, { quantity: 1, unit_cost: 50, unit_price: 80 }] });
    expect(r.total_cost).toBe(250);
    expect(r.subtotal).toBe(320);
    expect(r.total).toBe(320);
    expect(r.profit).toBe(70);
    expect(r.markup_pct).toBe(28);
    expect(r.margin_pct).toBe(21.88);
    expect(r.per_traveler).toBe(160);
  });

  it("applies percent discount before tax", () => {
    const r = calculateQuote({ ...base, discount_type: "percent", discount_value: 10, tax_rate: 7, items: [{ quantity: 1, unit_cost: 800, unit_price: 1000 }] });
    expect(r.discount_amount).toBe(100);
    expect(r.tax_amount).toBe(63);
    expect(r.total).toBe(963);
    expect(r.profit).toBe(100); // tax is not profit
  });

  it("never discounts below zero and ignores invalid numbers", () => {
    const r = calculateQuote({ ...base, discount_value: 9999, items: [{ quantity: 1, unit_cost: -5, unit_price: 100 }, { quantity: NaN, unit_cost: 1, unit_price: 1 }] });
    expect(r.discount_amount).toBe(100);
    expect(r.total).toBe(0);
    expect(r.total_cost).toBe(0);
  });

  it("guards per-traveler against zero travelers", () => {
    const r = calculateQuote({ ...base, adults: 0, children: 0, items: [{ quantity: 1, unit_cost: 0, unit_price: 500 }] });
    expect(r.travelers).toBe(1);
    expect(r.per_traveler).toBe(500);
  });
});

describe("markup helpers", () => {
  it("computes markup and margin prices", () => {
    expect(priceFromMarkup(100, 20)).toBe(120);
    expect(priceFromMargin(100, 20)).toBe(125);
  });
});

describe("stats", () => {
  it("treats overdue sent quotes as expired and keeps currencies separate", () => {
    const q = (status: "sent" | "accepted" | "draft", currency: string, total: number, valid_until: string | null = null) =>
      ({ status, currency, total, profit: total / 10, destination: "Bali", created_at: new Date().toISOString(), sent_at: null, responded_at: null, valid_until });
    expect(effectiveStatus({ status: "sent", valid_until: "2000-01-01" })).toBe("expired");
    const s = computeStats([q("accepted", "USD", 1000), q("accepted", "EUR", 500), q("sent", "USD", 300, "2000-01-01"), q("draft", "USD", 50)]);
    expect(s.revenue).toEqual({ USD: 1000, EUR: 500 });
    expect(s.counts.expired).toBe(1);
    expect(s.conversionRate).toBeCloseTo(66.67, 1);
  });
});

describe("quoteSchema", () => {
  const valid = { title: "Trip", adults: 2, children: 0, currency: "USD", discount_type: "amount", discount_value: 0, tax_rate: 0, items: [], days: [] };
  it("accepts a minimal quote", () => expect(quoteSchema.safeParse(valid).success).toBe(true));
  it("rejects return before departure", () => expect(quoteSchema.safeParse({ ...valid, start_date: "2027-05-10", end_date: "2027-05-01" }).success).toBe(false));
  it("rejects unsupported currencies", () => expect(quoteSchema.safeParse({ ...valid, currency: "JPY" }).success).toBe(false));
  it("rejects javascript: image URLs", () => expect(quoteSchema.safeParse({ ...valid, cover_image_url: "javascript:alert(1)" }).success).toBe(false));
});

describe("i18n", () => {
  it("has every English key translated in Arabic and Hebrew", () => {
    for (const dict of [ar, he]) expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
  });
});
