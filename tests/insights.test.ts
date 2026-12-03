import { describe, expect, it } from "vitest";
import { computeAttention, computeKpis, delta, weeklySeries, type InsightQuote } from "@/lib/insights";

const NOW = new Date("2026-12-02T12:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const inDays = (d: number) => new Date(NOW.getTime() + d * 86_400_000).toISOString().slice(0, 10);

let n = 0;
const q = (p: Partial<InsightQuote>): InsightQuote => ({
  id: `q${++n}`, reference: `Q-${n}`, title: `Trip ${n}`, status: "sent", currency: "USD", total: 1000, profit: 200,
  created_at: ago(10), updated_at: ago(10), sent_at: ago(10), responded_at: null, valid_until: inDays(30), last_viewed_at: null, view_count: 0,
  public_token: "t".repeat(36), customer: { full_name: "Sam Lee", phone: "+1 555 0100", email: null }, ...p,
});

describe("computeAttention", () => {
  it("ranks change requests above everything and ignores ones already handled", () => {
    const open = q({ status: "viewed", updated_at: ago(3) });
    const handled = q({ status: "viewed", updated_at: ago(1) });
    const req = new Map([[open.id, { created_at: ago(2), note: "Add a spa day" }], [handled.id, { created_at: ago(2), note: "x" }]]);
    const a = computeAttention([handled, open], req, NOW, { tracking: true });
    expect(a[0]).toMatchObject({ kind: "changes", detail: "Add a spa day" });
    expect(a.find((x) => x.quote.id === handled.id)?.kind).not.toBe("changes");
  });

  it("flags offers expiring within 3 days", () => {
    const a = computeAttention([q({ valid_until: inDays(2) })], new Map(), NOW, { tracking: true });
    expect(a[0]).toMatchObject({ kind: "expiring", reason: "Expires in 2 days" });
  });

  it("flags viewed-without-reply and never-opened only with tracking", () => {
    const viewed = q({ status: "viewed", last_viewed_at: ago(4), view_count: 3 });
    const unopened = q({ status: "sent", sent_at: ago(5) });
    expect(computeAttention([viewed, unopened], new Map(), NOW, { tracking: true }).map((x) => x.kind)).toEqual(["viewed_no_reply", "not_opened"]);
    expect(computeAttention([viewed, unopened], new Map(), NOW, { tracking: false })).toHaveLength(0);
  });

  it("flags stale drafts and recent acceptances, not fresh drafts", () => {
    const a = computeAttention([q({ status: "draft", updated_at: ago(3) }), q({ status: "draft", updated_at: ago(0.1) }), q({ status: "accepted", responded_at: ago(1) })], new Map(), NOW, { tracking: true });
    expect(a.map((x) => x.kind).sort()).toEqual(["accepted", "stale_draft"]);
  });
});

describe("computeKpis", () => {
  it("compares the last 30 days with the previous 30, in the main currency only", () => {
    const list = [
      q({ status: "accepted", responded_at: ago(5), total: 3000, profit: 600 }),
      q({ status: "accepted", responded_at: ago(40), total: 2000, profit: 400 }),
      q({ status: "accepted", responded_at: ago(5), total: 9999, currency: "EUR" }),
      q({ status: "viewed", total: 1500 }),
    ];
    const k = computeKpis(list, NOW, "USD");
    expect(k.won30.value).toBe(3000);
    expect(k.won30.previous).toBe(2000);
    expect(delta(k.won30)).toBe(50);
    expect(k.profit30.value).toBe(600);
    expect(k.pipeline).toEqual({ value: 1500, count: 1 });
    expect(k.otherCurrencies).toEqual(["EUR"]);
  });

  it("has no change figure without a baseline", () => {
    expect(delta({ value: 100, previous: 0 })).toBeNull();
    expect(delta({ value: 100, previous: null })).toBeNull();
  });
});

describe("weeklySeries", () => {
  it("buckets created and won quotations by week", () => {
    const s = weeklySeries([q({ created_at: ago(1) }), q({ created_at: ago(1), status: "accepted", responded_at: ago(0) }), q({ created_at: ago(200) })], NOW, 12, "USD");
    expect(s).toHaveLength(12);
    expect(s.at(-1)).toMatchObject({ created: 2, won: 1, wonValue: 1000 });
    expect(s.reduce((a, b) => a + b.created, 0)).toBe(2);
  });
});
