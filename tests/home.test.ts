import { describe, expect, it } from "vitest";
import { exampleCommands, looksLikeSupplierText, resolvePeriod, routeCommand } from "@/lib/home/intent";
import { DEFAULT_HOME_PREFS, MAX_SHORTCUTS, greetingFor, mergeWorkspacePrefs, normalizeHomePrefs, pickWorkspacePrefs } from "@/lib/home/prefs";
import { continueItems, glanceItems, homeStage, initialsOf, onboardingSteps, orderContinue, reminderItems } from "@/lib/home/model";
import { buildActionCenter, type DashQuote } from "@/lib/dashboard/metrics";
import { safeNextPath } from "@/lib/safe-redirect";

const NOW = new Date();
const DAY = 86_400_000;
const ago = (d: number) => new Date(NOW.getTime() - d * DAY).toISOString();
const day = (d: number) => new Date(NOW.getTime() + d * DAY).toISOString().slice(0, 10);
let n = 0;
const q = (p: Partial<DashQuote>): DashQuote => ({
  id: `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`, reference: `Q-${n}`, title: `Trip ${n}`, status: "sent", currency: "USD", total: 1000, profit: 200,
  destination: "Bali", created_at: ago(20), updated_at: ago(20), sent_at: ago(20), first_viewed_at: null, last_viewed_at: null, responded_at: null,
  valid_until: day(30), view_count: 0, start_date: null, end_date: null, public_token: "t".repeat(36), customer_id: "c1",
  customer: { full_name: "Sam Lee", phone: null, email: "sam@example.com" }, ...p,
});
const first = (s: string, files = 0) => routeCommand(s, { files, now: new Date(2026, 11, 3) })[0]!; // Thursday 3 Dec 2026

describe("home command router", () => {
  it("routes the brief's example commands to the right workflows", () => {
    const trip = routeCommand("Create a 7-day Thailand package for two adults.");
    expect(trip[0]!.intent.kind).toBe("ai_quote");
    expect(trip[0]!.ai).toBe(true);
    expect(trip.some((s) => s.intent.kind === "smart_paste" && !s.ai)).toBe(true); // free alternative

    expect(first("Find my recent quotations.").intent).toEqual({ kind: "quotes", filter: "recent" });
    expect(first("Import this hotel supplier offer.").intent.kind).toBe("attach");
    expect(first("Show customers traveling next week").intent).toMatchObject({ kind: "departures", from: "2026-12-07", to: "2026-12-13" });
    expect(first("Create a quotation from an existing package").intent).toEqual({ kind: "package_quote", term: "" });
  });

  it("keeps search and navigation free of AI", () => {
    for (const s of ["settings", "go to calendar", "open the library", "find Dana", "search customers cohen", "show drafts", "add customer Dana Levi", "billing"]) {
      for (const sug of routeCommand(s)) if (sug === routeCommand(s)[0]) expect(sug.ai, s).toBe(false);
    }
    expect(first("go to calendar").intent).toMatchObject({ kind: "navigate", href: "/dashboard/calendar" });
    expect(first("search customers cohen").intent).toEqual({ kind: "search", scope: "customers", term: "cohen" });
    expect(first("find Bali packages").intent).toEqual({ kind: "search", scope: "packages", term: "bali" });
    expect(first("add customer Dana Levi").intent).toEqual({ kind: "add_customer", name: "Dana Levi" });
    expect(first("show drafts").intent).toEqual({ kind: "quotes", filter: "draft" });
    expect(first("quotations expiring soon").intent).toEqual({ kind: "quotes", filter: "expiring" });
    expect(first("use the Maldives honeymoon package").intent).toEqual({ kind: "package_quote", term: "maldives honeymoon" });
  });

  it("sends pasted supplier offers to Smart Paste (free) and attachments to Smart Import (AI)", () => {
    const offer = "Hilton Pattaya\nCheck-in 12 Jan 2027, check-out 19 Jan 2027\nDeluxe sea view room, BB\n2 adults\nNet rate USD 1,240 total";
    expect(looksLikeSupplierText(offer)).toBe(true);
    expect(first(offer).intent.kind).toBe("smart_paste");
    expect(first(offer).ai).toBe(false);
    const withFile = first("hotel voucher", 2);
    expect(withFile.intent).toEqual({ kind: "ai_import", note: "hotel voucher" });
    expect(withFile.ai).toBe(true);
    expect(looksLikeSupplierText("find my recent quotations")).toBe(false);
  });

  it("offers AI for questions and falls back to free search for unknown text", () => {
    const q1 = routeCommand("How do I set up WhatsApp?");
    expect(q1[0]!.intent.kind).toBe("ask_ai");
    expect(q1.some((s) => !s.ai)).toBe(true);
    const other = routeCommand("Cohen family");
    expect(other[0]!.intent).toEqual({ kind: "search", scope: "all", term: "Cohen family" });
    expect(other[1]!.ai).toBe(true);
    expect(routeCommand("   ")).toEqual([]);
  });

  it("resolves time periods in local calendar days", () => {
    const thu = new Date(2026, 11, 3);
    expect(resolvePeriod("today", thu)).toMatchObject({ from: "2026-12-03", to: "2026-12-03" });
    expect(resolvePeriod("this week", thu)).toMatchObject({ from: "2026-12-03", to: "2026-12-06" });
    expect(resolvePeriod("next month", thu)).toMatchObject({ from: "2027-01-01", to: "2027-01-31" });
    expect(resolvePeriod("in the next 10 days", thu)).toMatchObject({ from: "2026-12-03", to: "2026-12-13" });
    expect(resolvePeriod("whenever", thu)).toBeNull();
  });

  it("personalises examples with the agency's destinations", () => {
    expect(exampleCommands(["Santorini"])[0]).toContain("Santorini");
    expect(exampleCommands([])[0]).toContain("Thailand");
  });
});

describe("home preferences", () => {
  it("normalizes junk and caps shortcuts", () => {
    expect(normalizeHomePrefs(null)).toEqual(DEFAULT_HOME_PREFS);
    const p = normalizeHomePrefs({ shortcuts: ["create", "create", "nope", "ai", "calendar", "template", "extensions", "customer", "package"], hidden: ["glance", "x"], density: "compact", landing: "overview", onboardingDismissed: true, evil: 1 });
    expect(p.shortcuts).toHaveLength(MAX_SHORTCUTS);
    expect(p.shortcuts[0]).toBe("create");
    expect(p.hidden).toEqual(["glance"]);
    expect(p).toMatchObject({ density: "compact", landing: "overview", onboardingDismissed: true });
    expect("evil" in p).toBe(false);
  });

  it("stores prefs per workspace", () => {
    const a = "11111111-1111-1111-1111-111111111111", b = "22222222-2222-2222-2222-222222222222";
    const col = mergeWorkspacePrefs({ [b]: { density: "compact" }, junk: 1 }, a, { ...DEFAULT_HOME_PREFS, landing: "overview" });
    expect(Object.keys(col).sort()).toEqual([a, b]);
    expect(pickWorkspacePrefs(col, a)!.landing).toBe("overview");
    expect(pickWorkspacePrefs(col, b)!.density).toBe("compact");
    expect(pickWorkspacePrefs(col, "33333333-3333-3333-3333-333333333333")).toBeNull();
  });

  it("greets by local time", () => {
    expect(greetingFor(8)).toBe("Good morning");
    expect(greetingFor(14)).toBe("Good afternoon");
    expect(greetingFor(21)).toBe("Good evening");
  });

  it("defaults post-login redirects to the landing resolver", () => {
    expect(safeNextPath(undefined)).toBe("/dashboard/start");
    expect(safeNextPath("//evil.com")).toBe("/dashboard/start");
    expect(safeNextPath("/dashboard/quotes/abc?tab=1")).toBe("/dashboard/quotes/abc?tab=1");
  });
});

describe("home adaptive model", () => {
  const agency = { name: "Horizon", email: "a@b.co", phone: "+1", whatsapp: null, address: null, website: null, logo_url: null, brand_color: "#000" };

  it("detects new, returning and established workspaces", () => {
    const steps0 = onboardingSteps({ agency, quotes: 0, customers: 0, integrations: false });
    expect(steps0.filter((s) => s.done).map((s) => s.id)).toEqual(["profile"]);
    expect(homeStage({ quotes: [], steps: steps0, now: NOW })).toBe("new");
    const steps = onboardingSteps({ agency: { ...agency, logo_url: "x" }, quotes: 3, customers: 2, integrations: false });
    expect(homeStage({ quotes: [q({ status: "draft", updated_at: ago(2) })], steps, now: NOW })).toBe("returning");
    expect(homeStage({ quotes: [q({ status: "sent" }), q({ status: "draft", updated_at: ago(40) })], steps, now: NOW })).toBe("established");
  });

  it("builds continue items with resume actions and puts drafts first for returning users", () => {
    const items = continueItems({
      quotes: [q({ status: "sent", updated_at: ago(1) }), q({ status: "draft", updated_at: ago(3), start_date: null })],
      packages: [{ id: "p1", title: "Bali week", summary: null, updated_at: ago(5), last_used_at: null, data: { destination: "Bali" } }],
      customers: [{ id: "c9", full_name: "Dana Levi", email: null, phone: null, updated_at: ago(2) }],
      now: NOW,
    });
    const draft = items.find((i) => i.type === "draft")!;
    expect(draft.action).toBe("Resume");
    expect(draft.status).toMatch(/Missing travel dates/);
    expect(items.find((i) => i.type === "package")!.href).toBe("/dashboard/quotes/new?mode=advanced&package=p1");
    expect(orderContinue(items, "returning")[0]!.type).toBe("draft");
    expect(orderContinue(items, "established")[0]!.type).toBe("quote");
  });

  it("shows only today's important items at a glance", () => {
    const actions = buildActionCenter({
      quotes: [
        q({ valid_until: day(1) }), // expiring tomorrow
        q({ status: "accepted", start_date: day(2), responded_at: ago(10) }), // departs in 2 days
        q({ status: "draft", destination: "" }), // incomplete → stays on Overview
      ],
      changeRequests: new Map(), followUps: [{ id: "f1", due_date: day(5), note: null, quote_id: null, customer_id: null }],
      payments: [{ id: "p1", quote_id: "x", label: "Deposit", amount: 100, currency: "USD", due_date: day(-1) }],
      now: NOW, can: { tracking: true, followUps: true, viewedDays: 3, unopenedDays: 3 },
    });
    const g = glanceItems(actions, {});
    expect(g.items.map((i) => i.kind).sort()).toEqual(["departure", "expiring"]);
    expect(glanceItems(actions, { [g.items[0]!.key]: day(1) }).items).toHaveLength(1);
  });

  it("keeps reminders to decisions, leaving dated items to the agenda", () => {
    const today = day(0);
    const actions = buildActionCenter({
      quotes: [q({ valid_until: day(2) }), q({ status: "accepted", responded_at: ago(1), start_date: day(40) })],
      changeRequests: new Map(),
      followUps: [{ id: "late", due_date: day(-2), note: null, quote_id: null, customer_id: null }, { id: "today", due_date: today, note: null, quote_id: null, customer_id: null }],
      payments: [], now: NOW, can: { tracking: true, followUps: true, viewedDays: 3, unopenedDays: 3 },
    });
    const r = reminderItems(actions, {}, today);
    expect(r.items.map((i) => i.kind).sort()).toEqual(["accepted", "follow_up"]);
    expect(r.items.find((i) => i.kind === "follow_up")!.key).toBe("followup:late");
  });

  it("makes clean initials for thumbnails", () => {
    expect(initialsOf("Bangkok, Thailand")).toBe("BT");
    expect(initialsOf("Bali")).toBe("BA");
    expect(initialsOf("—")).toBe("·");
  });
});

describe("server-side greeting", () => {
  it("reads the hour in the remembered timezone and rejects junk", async () => {
    const { hourIn } = await import("@/lib/home/prefs");
    const at = new Date("2026-12-03T06:30:00Z");
    expect(hourIn("Asia/Jerusalem", at)).toBe(8);
    expect(hourIn("America/New_York", at)).toBe(1);
    expect(hourIn("not a zone; drop", at)).toBeNull();
    expect(hourIn(undefined, at)).toBeNull();
  });
});
