import { describe, expect, it } from "vitest";
import {
  buildActionCenter, buildAgenda, buildBriefing, computeKpis, computePipeline, resolveRange, sumMoney, wasOpenAt, type DashQuote, type Fx,
} from "@/lib/dashboard/metrics";
import { DEFAULT_PREFS, normalizePrefs, presetPrefs } from "@/lib/dashboard/layout";
import { navHeight, pickNavLevel, recentChatSlots, movedKeys, parseNavPrefs, MAX_PINS, CHAT_BASE, CHAT_ROW } from "@/lib/sidebar";

// effectiveStatus() compares with the real clock, so tests are anchored to now.
const NOW = new Date();
const DAY = 86_400_000;
const ago = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
const day = (d: number) => new Date(NOW.getTime() + d * DAY).toISOString().slice(0, 10);
const TODAY = day(0);

let n = 0;
const q = (p: Partial<DashQuote>): DashQuote => ({
  id: `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, reference: `Q-${n}`, title: `Trip ${n}`, status: "sent", currency: "USD", total: 1000, profit: 200,
  destination: "Bangkok, Thailand", created_at: ago(20), updated_at: ago(20), sent_at: ago(20), first_viewed_at: null, last_viewed_at: null, responded_at: null,
  valid_until: day(30), view_count: 0, start_date: null, end_date: null, public_token: "t".repeat(36), customer_id: "c1",
  customer: { full_name: "Sam Lee", phone: "+1 555 0100", email: "sam@example.com" }, ...p,
});
const NO_FX: Fx = { base: "USD", rates: {}, date: null };
const FX: Fx = { base: "USD", rates: { EUR: 0.5, THB: 35 }, date: "2026-12-02" };

describe("sumMoney", () => {
  it("never adds a currency it cannot convert", () => {
    const s = sumMoney([{ amount: 100, currency: "USD" }, { amount: 50, currency: "EUR" }, { amount: 999, currency: "AED" }], FX);
    expect(s.value).toBe(200); // 100 + 50 / 0.5
    expect(s.converted).toBe(true);
    expect(s.unconverted).toEqual(["AED"]);
    expect(s.byCurrency).toEqual({ USD: 100, EUR: 50, AED: 999 });
  });
  it("without rates, only the main currency is totalled", () => {
    const s = sumMoney([{ amount: 100, currency: "USD" }, { amount: 50, currency: "EUR" }], NO_FX);
    expect(s.value).toBe(100);
    expect(s.converted).toBe(false);
    expect(s.unconverted).toEqual(["EUR"]);
  });
});

describe("computeKpis", () => {
  const range = resolveRange("30d", NOW);
  const won = q({ status: "accepted", responded_at: ago(5), total: 2000, profit: 500 });
  const wonPrev = q({ status: "accepted", responded_at: ago(40), total: 1000, profit: 100 });
  const wonEur = q({ status: "accepted", responded_at: ago(3), total: 300, profit: 60, currency: "EUR" });
  const lost = q({ status: "rejected", responded_at: ago(4) });
  const open = q({ status: "viewed", view_count: 2, sent_at: ago(10), total: 700 });
  const draft = q({ status: "draft", sent_at: null });
  const all = [won, wonPrev, wonEur, lost, open, draft];

  it("counts revenue by acceptance date and compares with the previous period", () => {
    const k = computeKpis(all, range, FX, { profit: true });
    const rev = k.find((x) => x.id === "revenue")!;
    expect(rev.value).toBe(2000 + 300 / 0.5);
    expect(rev.previous).toBe(1000);
    expect(rev.money?.byCurrency).toEqual({ USD: 2000, EUR: 300 });
    expect(k.find((x) => x.id === "accepted")!.value).toBe(2);
  });

  it("conversion = accepted ÷ decided in the period", () => {
    const conv = computeKpis(all, range, FX, { profit: true }).find((x) => x.id === "conversion")!;
    expect(conv.value).toBeCloseTo((2 / 3) * 100);
  });

  it("hides profit when the viewer may not see it", () => {
    const p = computeKpis(all, range, FX, { profit: false }).find((x) => x.id === "profit")!;
    expect(p.restricted).toBe(true);
    expect(p.value).toBeNull();
    expect(p.series).toEqual([]);
    expect(p.money).toBeUndefined();
  });

  it("pipeline and pending responses reflect open quotations only", () => {
    const k = computeKpis(all, range, NO_FX, { profit: true });
    expect(k.find((x) => x.id === "pipeline")!.value).toBe(700);
    expect(k.find((x) => x.id === "pending")!.value).toBe(1);
  });

  it("wasOpenAt reconstructs history", () => {
    expect(wasOpenAt(won, Date.parse(ago(10)))).toBe(true);
    expect(wasOpenAt(won, Date.parse(ago(1)))).toBe(false);
    expect(wasOpenAt(draft, NOW.getTime())).toBe(false);
  });
});

describe("computePipeline", () => {
  it("splits sent into not opened / opened and keeps values per currency", () => {
    const p = computePipeline([
      q({ status: "draft", sent_at: null }),
      q({ status: "sent", view_count: 0, sent_at: ago(2) }),
      q({ status: "viewed", view_count: 1, sent_at: ago(4), first_viewed_at: ago(3), currency: "THB", total: 35000 }),
      q({ status: "accepted", sent_at: ago(10), first_viewed_at: ago(9), responded_at: ago(6) }),
    ], NO_FX);
    const by = Object.fromEntries(p.stages.map((s) => [s.id, s]));
    expect(by.draft!.count).toBe(1);
    expect(by.not_opened!.count).toBe(1);
    expect(by.opened!.count).toBe(1);
    expect(by.opened!.unconverted).toEqual(["THB"]);
    expect(by.accepted!.pct).toBeCloseTo((1 / 3) * 100);
    expect(by.accepted!.avgDays).toBeCloseTo(4, 0);
  });
});

describe("buildActionCenter", () => {
  const can = { tracking: true, followUps: true, viewedDays: 2, unopenedDays: 3 };
  it("classifies urgency and includes follow-ups, payments, departures and incomplete drafts", () => {
    const dep = q({ status: "accepted", responded_at: ago(20), start_date: day(2) });
    const incomplete = q({ status: "draft", sent_at: null, customer_id: null, customer: null, start_date: null, total: 0 });
    const items = buildActionCenter({
      quotes: [dep, incomplete, q({ valid_until: day(1) })],
      changeRequests: new Map(),
      followUps: [{ id: "f1", due_date: day(-1), note: "Call back", quote_id: dep.id, customer_id: null }, { id: "f2", due_date: day(30), note: null, quote_id: null, customer_id: "c1" }],
      payments: [{ id: "p1", quote_id: dep.id, label: "Deposit", amount: 500, currency: "USD", due_date: day(-2) }],
      now: NOW, can,
    });
    const kinds = Object.fromEntries(items.map((i) => [i.kind, i]));
    expect(kinds.follow_up!.urgency).toBe("now");
    expect(kinds.payment!.urgency).toBe("now");
    expect(kinds.departure!.urgency).toBe("now");
    expect(kinds.expiring!.urgency).toBe("now");
    expect(kinds.incomplete!.detail).toContain("customer");
    expect(items.some((i) => i.followUpId === "f2")).toBe(false); // > 7 days away
    expect(items[0]!.urgency).toBe("now");
  });
  it("change requests the agent already handled are not repeated", () => {
    const handled = q({ status: "viewed", updated_at: ago(1) });
    const items = buildActionCenter({ quotes: [handled], changeRequests: new Map([[handled.id, { created_at: ago(2), note: "x" }]]), followUps: [], payments: [], now: NOW, can });
    expect(items.find((i) => i.kind === "changes")).toBeUndefined();
  });
});

describe("buildBriefing", () => {
  it("reports real counts and needs two requests before naming a top destination", () => {
    const quotes = [q({ valid_until: day(1), created_at: ago(0) }), q({ destination: "Phuket, Thailand", created_at: ago(0) })];
    const range = resolveRange("30d", NOW);
    const kpis = computeKpis(quotes, range, NO_FX, { profit: true });
    const ins = buildBriefing({ quotes, actions: [], range, kpis, now: NOW });
    expect(ins.find((i) => i.id === "expiring")?.text).toBe("1 quotation expires by tomorrow.");
    expect(ins.find((i) => i.id === "destination")?.text).toContain("Thailand");
    expect(ins.find((i) => i.id === "silent")?.text).toBe("1 customer hasn't responded in over 5 days.");
  });
});

describe("buildAgenda", () => {
  it("lists events inside the window and moves overdue items to today when asked", () => {
    const dep = q({ status: "accepted", responded_at: ago(5), start_date: day(3), end_date: day(10) });
    const ev = buildAgenda({ quotes: [dep], followUps: [{ id: "f", due_date: day(-3), note: null, quote_id: dep.id, customer_id: null }], payments: [], from: TODAY, to: day(7), today: TODAY, includeOverdue: true });
    expect(ev.map((e) => e.kind)).toEqual(["follow_up", "departure"]);
    expect(ev[0]!.overdue).toBe(true);
    expect(ev[0]!.date).toBe(TODAY);
  });
});

describe("dashboard prefs", () => {
  it("normalizes untrusted JSON", () => {
    const p = normalizePrefs({ layout: [{ id: "kpis", size: "narrow" }, { id: "evil", size: "full" }, { id: "kpis", size: "full" }, { id: "actions", size: "half" }], density: "compact", range: "7d", quick: { order: ["ai", "nope"], pinned: ["ai"] }, dismissed: { old: day(-1), keep: day(3), bad: "x" } });
    // A v1 layout gains the Command Center widgets once (health right after the Action Center).
    expect(p.layout).toEqual([{ id: "kpis", size: "full" }, { id: "actions", size: "half" }, { id: "health", size: "narrow" }, { id: "opportunities", size: "wide" }, { id: "radar", size: "narrow" }]);
    expect(normalizePrefs({ ...p }).layout).toEqual(p.layout);
    expect(normalizePrefs({ v: 2, layout: [{ id: "kpis", size: "full" }] }).layout).toEqual([{ id: "kpis", size: "full" }]);
    expect(p.density).toBe("compact");
    expect(p.range).toBe("7d");
    expect(p.quick.order[0]).toBe("ai");
    expect(p.quick.order).toHaveLength(7);
    expect(p.dismissed).toEqual({ keep: day(3) });
  });
  it("falls back to the default layout", () => {
    expect(normalizePrefs(null).layout).toEqual(DEFAULT_PREFS.layout);
    expect(normalizePrefs({ layout: [] }).preset).toBe("sales");
  });
  it("presets hide what they don't show", () => {
    const m = presetPrefs("minimal");
    expect(m.hidden).toContain("kpis");
    expect(m.layout.map((e) => e.id)).not.toContain("kpis");
  });
});

describe("sidebar fit", () => {
  const groups = [[0, 0, 0, 3, 5], [2, 7], [4, 6], [8]];
  it("counts the fixed chat block, so showing chats never changes the chosen level", () => {
    const exact = navHeight(groups, "comfortable", 0);
    expect(pickNavLevel(groups, exact, "auto").density).toBe("comfortable");
    expect(pickNavLevel(groups, exact, "auto", CHAT_BASE).density).toBe("compact");
    expect(pickNavLevel(groups, exact + CHAT_BASE, "auto", CHAT_BASE).density).toBe("comfortable");
  });
  it("a folded section keeps only its header (plus the page you are on)", () => {
    const open = navHeight([[0, 0], [3, 5]], "comfortable", 0);
    const folded = navHeight([[0, 0], { items: [], folded: true }], "comfortable", 0);
    expect(open - folded).toBe(2 * 32 + 1);
    expect(navHeight([[0, 0], { items: [5], folded: true }], "comfortable", 0)).toBe(folded + 32);
  });
  it("headerless blocks (the AI item) add no header height", () => {
    expect(navHeight([{ items: [0], header: false }], "compact", 0)).toBe(28 + 12);
  });
  it("moves the highest priority numbers first and never priority 0 (pinned)", () => {
    expect([...movedKeys([[0, 3], [5, 0]], 1)]).toEqual(["1:0"]);
    expect([...movedKeys([[0, 3], [5, 0]], 9)].sort()).toEqual(["0:1", "1:0"]);
  });
  it("parses saved nav preferences defensively", () => {
    expect(parseNavPrefs(encodeURIComponent(JSON.stringify({ pins: ["/dashboard/quotes", "/dashboard/quotes", 7], folded: ["tools"] })))).toEqual({ pins: ["/dashboard/quotes"], folded: ["tools"] });
    expect(parseNavPrefs("not json")).toEqual({ pins: [], folded: [] });
    expect(parseNavPrefs(undefined)).toEqual({ pins: [], folded: [] });
    expect(parseNavPrefs(JSON.stringify({ pins: ["<script>"] })).pins).toEqual([]);
    expect(parseNavPrefs(JSON.stringify({ pins: Array.from({ length: 20 }, (_, i) => "/p" + i) })).pins.length).toBe(MAX_PINS);
  });
  it("shows recent chats only with spare room, up to three", () => {
    const comfy = { density: "comfortable" as const, moved: 0, scroll: false };
    const need = navHeight(groups, "comfortable", 0) + CHAT_BASE;
    expect(recentChatSlots(groups, comfy, need, CHAT_BASE)).toBe(0);
    expect(recentChatSlots(groups, comfy, need + 2 * CHAT_ROW, CHAT_BASE)).toBe(2);
    expect(recentChatSlots(groups, comfy, need + 50 * CHAT_ROW, CHAT_BASE)).toBe(3);
    expect(recentChatSlots(groups, { ...comfy, density: "compact" }, 2000, CHAT_BASE)).toBe(0);
  });
  it("prefers comfortable, then compact, then the More menu, then scrolling", () => {
    expect(pickNavLevel(groups, 1000, "auto")).toEqual({ density: "comfortable", moved: 0, scroll: false });
    expect(pickNavLevel(groups, navHeight(groups, "compact", 0), "auto")).toEqual({ density: "compact", moved: 0, scroll: false });
    const tight = pickNavLevel(groups, 200, "auto");
    expect(tight.density).toBe("compact");
    expect(tight.moved).toBeGreaterThan(0);
    expect(tight.scroll).toBe(false);
    expect(pickNavLevel(groups, 40, "auto")).toEqual({ density: "compact", moved: 7, scroll: true });
  });
  it("respects a fixed density preference", () => {
    expect(pickNavLevel(groups, 1000, "compact").density).toBe("compact");
    expect(pickNavLevel(groups, 300, "comfortable").density).toBe("comfortable");
  });
});
