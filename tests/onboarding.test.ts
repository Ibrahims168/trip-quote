import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { emptyState, isNewcomer, mergeStates, normalizeState, resetState, type OnboardingState } from "@/lib/onboarding/state";
import { NEXT_TOUR, TOURS, TOUR_BY_ID, placeCard, resolveRoute, routeMatches, stepsFor, type Caps } from "@/lib/onboarding/tours";
import { buildChecklist, checklistProgress, type ChecklistFacts } from "@/lib/onboarding/checklist";
import { GUIDES, GUIDE_ORDER, guideDone, searchGuides } from "@/lib/onboarding/guides";
import { ANNOUNCEMENTS, FEATURE_INTROS, introFor, pendingAnnouncements } from "@/lib/onboarding/tips";

const T0 = "2026-12-01T10:00:00.000Z";
const T1 = "2026-12-02T10:00:00.000Z";
const T2 = "2026-12-03T10:00:00.000Z";

const OWNER: Caps = { role: "owner", canManage: true, plan: "Business", branding: true, analytics: true, ai: "on", tracking: "on", profit: true };
const AGENT: Caps = { ...OWNER, role: "agent", canManage: false };
const FREE: Caps = { ...OWNER, plan: "Free", branding: false, analytics: false, ai: "upsell", tracking: "upsell", profit: false };

const withState = (patch: Partial<OnboardingState>): OnboardingState => ({ ...emptyState(), ...patch });

describe("onboarding state", () => {
  it("normalizes junk into a safe default", () => {
    const s = normalizeState({ epoch: -3, wizard: { status: "hacked", step: 99 }, tours: { "bad id!": { status: "completed", at: T0 }, home: { status: "nope", at: T0 }, customers: { status: "completed", at: T0 } }, tips: ["ok", 5, "<script>"], extra: 1 });
    expect(s.epoch).toBe(0);
    expect(s.wizard).toEqual({ status: "pending", step: 0, completed: [], at: null });
    expect(Object.keys(s.tours)).toEqual(["customers"]);
    expect(s.tips).toEqual(["ok"]);
    expect("extra" in s).toBe(false);
  });

  it("keeps recently viewed guides unique, newest first, capped", () => {
    const viewed = Array.from({ length: 12 }, (_, i) => ({ slug: `g${i}`, at: new Date(Date.parse(T0) + i * 1000).toISOString() }));
    const s = normalizeState({ learn: { viewed: [...viewed, { slug: "g3", at: T0 }] } });
    expect(s.learn.viewed).toHaveLength(8);
    expect(s.learn.viewed[0]!.slug).toBe("g11");
  });

  it("merges progress from two devices without losing any", () => {
    const a = withState({ tours: { home: { status: "completed", at: T0 } }, tips: ["intro:ai"], seen: ["ai"] });
    const b = withState({ tours: { home: { status: "dismissed", at: T1, step: 2 }, customers: { status: "dismissed", at: T1, step: 1 } }, tips: ["intro:library"] });
    const m = mergeStates(a, b);
    expect(m.tours.home!.status).toBe("completed"); // completed beats a later dismissal
    expect(m.tours.customers!.status).toBe("dismissed");
    expect(m.tips.sort()).toEqual(["intro:ai", "intro:library"]);
    expect(m.seen).toEqual(["ai"]);
  });

  it("moves the wizard forward only, except resuming a skipped one", () => {
    const done = withState({ wizard: { status: "completed", step: 6, completed: [], at: T1 } });
    const older = withState({ wizard: { status: "in_progress", step: 2, completed: [], at: T2 } });
    expect(mergeStates(done, older).wizard.status).toBe("completed");
    const skipped = withState({ wizard: { status: "skipped", step: 3, completed: [], at: T1 } });
    expect(mergeStates(skipped, older).wizard.status).toBe("in_progress");
    const staleResume = withState({ wizard: { status: "in_progress", step: 1, completed: [], at: T0 } });
    expect(mergeStates(skipped, staleResume).wizard.status).toBe("skipped");
  });

  it("a restart (newer epoch) wins and older saves are discarded", () => {
    const progressed = withState({ tours: { home: { status: "completed", at: T0 } }, seen: ["ai"], confirmed: ["currency"], wizard: { status: "completed", step: 6, completed: ["welcome"], at: T0 } });
    const restarted = resetState(progressed, "all", T1);
    expect(restarted.epoch).toBe(1);
    expect(restarted.tours).toEqual({});
    expect(restarted.wizard.status).toBe("pending");
    // Facts about real usage survive a restart.
    expect(restarted.seen).toEqual(["ai"]);
    expect(restarted.confirmed).toEqual(["currency"]);
    // A stale device still on epoch 0 can't bring the old progress back.
    expect(mergeStates(restarted, progressed)).toBe(restarted);
    expect(mergeStates(progressed, restarted)).toBe(restarted);
  });

  it("narrow resets only touch their part", () => {
    const s = withState({ tours: { home: { status: "completed", at: T0 } }, tips: ["intro:ai"], checklist: { dismissed: true, minimized: true, completedAt: null } });
    const r = resetState(s, "tips", T1);
    expect(r.tips).toEqual([]);
    expect(r.tours.home).toBeDefined();
    expect(r.checklist.dismissed).toBe(true);
  });

  it("only treats genuinely new people as newcomers", () => {
    const now = new Date(T2);
    expect(isNewcomer({ hasSavedState: false, quotes: 0, joinedAt: T1, now })).toBe(true);
    expect(isNewcomer({ hasSavedState: false, quotes: 3, joinedAt: T1, now })).toBe(false);
    expect(isNewcomer({ hasSavedState: false, quotes: 0, joinedAt: "2026-10-01T00:00:00Z", now })).toBe(false);
    expect(isNewcomer({ hasSavedState: true, quotes: 0, joinedAt: T1, now })).toBe(false);
  });
});

const FACTS: ChecklistFacts = {
  agency: { name: "Horizon", email: "a@b.co", phone: null, whatsapp: null, address: null, website: null, logo_url: null, default_currency: "USD" },
  customers: 0, quotes: 0, shared: 0, aiUsed: false, latestDraftId: null,
};

describe("getting started checklist", () => {
  it("derives every task from real data", () => {
    const tasks = buildChecklist(FACTS, emptyState(), OWNER);
    expect(tasks.map((t) => t.id)).toEqual(["profile", "logo", "currency", "customer", "quote", "share", "ai"]);
    expect(tasks.every((t) => !t.done)).toBe(true);
    const later = buildChecklist({ ...FACTS, agency: { ...FACTS.agency, phone: "+1", logo_url: "https://x/logo.png", default_currency: "EUR" }, customers: 1, quotes: 2, shared: 1, aiUsed: true, latestDraftId: "q1" }, emptyState(), OWNER);
    expect(checklistProgress(later)).toEqual({ done: 7, total: 7, percent: 100, complete: true });
  });

  it("counts an explicitly confirmed USD currency and an opened AI page", () => {
    const tasks = buildChecklist(FACTS, { confirmed: ["currency"], seen: ["ai"] }, OWNER);
    expect(tasks.find((t) => t.id === "currency")!.done).toBe(true);
    expect(tasks.find((t) => t.id === "ai")!.done).toBe(true);
  });

  it("adapts to role and plan", () => {
    expect(buildChecklist(FACTS, emptyState(), AGENT).map((t) => t.id)).toEqual(["customer", "quote", "share", "ai"]);
    expect(buildChecklist(FACTS, emptyState(), FREE).map((t) => t.id)).not.toContain("logo");
    expect(buildChecklist(FACTS, emptyState(), { ...OWNER, ai: "off" }).map((t) => t.id)).not.toContain("ai");
  });

  it("points 'share' at the latest draft when there is one", () => {
    expect(buildChecklist({ ...FACTS, latestDraftId: "abc" }, emptyState(), OWNER).find((t) => t.id === "share")!.href).toBe("/dashboard/quotes/abc");
  });
});

describe("tour routes and placement", () => {
  it("matches routes, placeholders and query requirements", () => {
    const id = "0b9f1c6e-8a3c-4c41-9a51-6d2a1f7e2b10";
    expect(routeMatches("/dashboard/quotes/:quote", `/dashboard/quotes/${id}`, "?preview=1")).toBe(true);
    expect(routeMatches("/dashboard/quotes/:quote", "/dashboard/quotes/new", "")).toBe(false);
    expect(routeMatches("/dashboard/quotes/new", "/dashboard/quotes/new", "?practice=1")).toBe(false);
    expect(routeMatches("/dashboard/quotes/new?practice=1", "/dashboard/quotes/new", "?practice=1&tour=x")).toBe(true);
    expect(routeMatches("/dashboard/quotes/new", "/dashboard/quotes/new", "?mode=advanced")).toBe(false);
    expect(routeMatches("/dashboard/quotes/new?mode=advanced", "/dashboard/quotes/new", "?mode=advanced")).toBe(true);
    expect(resolveRoute("/dashboard/quotes/:quote", { quote: id })).toBe(`/dashboard/quotes/${id}`);
    expect(resolveRoute("/dashboard/quotes/:quote", {})).toBeNull();
    expect(resolveRoute("/dashboard/quotes/:quote", { quote: "../admin" })).toBeNull();
  });

  it("places the card next to the target and always inside the viewport", () => {
    const view = { width: 1280, height: 800 };
    const card = { width: 360, height: 220 };
    const top = placeCard({ top: 100, left: 500, width: 200, height: 40 }, card, view);
    expect(top.side).toBe("bottom");
    const low = placeCard({ top: 700, left: 500, width: 200, height: 40 }, card, view);
    expect(low.side).toBe("top");
    const tall = placeCard({ top: 20, left: 0, width: 300, height: 760 }, card, view);
    expect(tall.side).toBe("end");
    for (const p of [top, low, tall, placeCard({ top: 0, left: 1270, width: 10, height: 10 }, card, view)]) {
      expect(p.left).toBeGreaterThanOrEqual(12);
      expect(p.left + card.width).toBeLessThanOrEqual(view.width - 12);
      expect(p.top).toBeGreaterThanOrEqual(12);
      expect(p.top + card.height).toBeLessThanOrEqual(view.height - 12);
    }
  });

  it("filters steps by what the person can do", () => {
    const si = TOUR_BY_ID.get("smart-import")!;
    expect(stepsFor(si, OWNER).map((s) => s.id)).not.toContain("unavailable");
    expect(stepsFor(si, FREE).map((s) => s.id)).toContain("unavailable");
    expect(stepsFor(si, FREE).map((s) => s.id)).not.toContain("drop");
    expect(stepsFor(TOUR_BY_ID.get("settings")!, AGENT).map((s) => s.id)).toContain("readonly");
    expect(TOUR_BY_ID.get("ai-assistant")!.unavailable!({ ...OWNER, ai: "off" })).toBeTruthy();
  });
});

// ── Registry integrity: every tour points at something that really exists ──
const ROOT = path.resolve(__dirname, "..");
function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}
const SOURCE = [...walk(path.join(ROOT, "app")), ...walk(path.join(ROOT, "components"))].map((f) => fs.readFileSync(f, "utf8")).join("\n");
const ANCHORS = new Set([
  ...[...SOURCE.matchAll(/data-tour="([^"]+)"/g)].map((m) => m[1]!),
  ...[...SOURCE.matchAll(/\btour="([a-z0-9-]+)"/g)].map((m) => m[1]!), // <Section tour="…">
  ...[...SOURCE.matchAll(/<Card id="([a-z0-9-]+)"/g)].map((m) => m[1]!), // Home cards expose their id
]);
const SIDEBAR = fs.readFileSync(path.join(ROOT, "components/app/sidebar.tsx"), "utf8");
const NAV = new Set([...SIDEBAR.matchAll(/href: "(\/dashboard[^"]*)"/g)].map((m) => `nav:${m[1] === "/dashboard" ? "overview" : m[1]!.split("/").pop()}`));
const pageExists = (route: string) => {
  const p = route.split(/[?#]/)[0]!.replace(/^\//, "");
  const dir = path.join(ROOT, "app", p.replace(/:[a-z]+/g, "[id]"));
  return fs.existsSync(path.join(dir, "page.tsx"));
};

describe("tour and guide registry", () => {
  it("has unique ids", () => {
    expect(new Set(TOURS.map((t) => t.id)).size).toBe(TOURS.length);
    for (const t of TOURS) expect(new Set(t.steps.map((s) => s.id)).size).toBe(t.steps.length);
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
  });

  it("every step target exists in the app", () => {
    const missing: string[] = [];
    for (const t of TOURS) for (const s of t.steps) {
      if (!s.target) continue;
      const ok = s.target.startsWith("#") ? SOURCE.includes(`id="${s.target.slice(1)}"`) : s.target.startsWith("nav:") ? NAV.has(s.target) : ANCHORS.has(s.target);
      if (!ok) missing.push(`${t.id}/${s.id} → ${s.target}`);
    }
    expect(missing).toEqual([]);
  });

  it("every tour route and guide link is a real page", () => {
    for (const t of TOURS) {
      expect(pageExists(t.start), t.start).toBe(true);
      for (const s of t.steps) if (s.route) expect(pageExists(s.route), s.route).toBe(true);
    }
    for (const g of GUIDES) if (g.href) expect(pageExists(g.href), g.href).toBe(true);
  });

  it("cross-references resolve", () => {
    for (const g of GUIDES) if (g.tour) expect(TOUR_BY_ID.has(g.tour), g.slug).toBe(true);
    for (const [a, b] of Object.entries(NEXT_TOUR)) { expect(TOUR_BY_ID.has(a)).toBe(true); expect(TOUR_BY_ID.has(b)).toBe(true); }
    const slugs = new Set(GUIDES.map((g) => g.slug));
    for (const i of FEATURE_INTROS) {
      if (i.tour) expect(TOUR_BY_ID.has(i.tour), i.id).toBe(true);
      if (i.guide) expect(slugs.has(i.guide), i.id).toBe(true);
    }
    for (const a of ANNOUNCEMENTS) expect(pageExists(a.href), a.href).toBe(true);
  });

  it("covers every Learning Center category and the ten requested tours", () => {
    for (const c of GUIDE_ORDER) expect(GUIDES.some((g) => g.category === c), c).toBe(true);
    for (const id of ["home", "quote-builder", "smart-import", "ai-assistant", "customers", "library", "calendar", "analytics", "marketplace", "settings"]) expect(TOUR_BY_ID.has(id), id).toBe(true);
  });

  it("the practice walkthrough never routes to real record pages", () => {
    const practice = TOUR_BY_ID.get("first-quote-practice")!;
    for (const s of practice.steps) if (s.route) expect(s.route).toContain("practice=1");
  });
});

describe("guides, tips and announcements", () => {
  it("searches by title, keywords and steps", () => {
    expect(searchGuides("smart paste")[0]!.slug).toBe("smart-paste");
    expect(searchGuides("logo").map((g) => g.slug)).toContain("branding");
    expect(searchGuides("zzzz-nothing")).toEqual([]);
    expect(searchGuides("")).toHaveLength(GUIDES.length);
  });

  it("marks a guide done via its tour or by hand", () => {
    const g = GUIDES.find((x) => x.slug === "customers")!;
    expect(guideDone(g, { tours: { customers: { status: "completed" } }, learn: { completed: [] } })).toBe(true);
    expect(guideDone(g, { tours: { customers: { status: "dismissed" } }, learn: { completed: [] } })).toBe(false);
    expect(guideDone(g, { tours: {}, learn: { completed: ["customers"] } })).toBe(true);
  });

  it("picks the right first-visit intro", () => {
    expect(introFor("/dashboard/home", "?tool=import", OWNER)!.id).toBe("intro:smart-import");
    expect(introFor("/dashboard/home", "", OWNER)).toBeNull();
    // The old AI page now redirects to Home, whose composer explains itself — no extra popup.
    expect(introFor("/dashboard/ai", "", OWNER)).toBeNull();
    expect(introFor("/dashboard/quotes/new", "?practice=1", OWNER)).toBeNull();
    expect(introFor("/dashboard/home", "", OWNER)).toBeNull();
  });

  it("shows announcements only to people who were here before the release", () => {
    expect(pendingAnnouncements({ startedAt: null, existingUser: true, dismissed: [] })).toHaveLength(ANNOUNCEMENTS.length);
    expect(pendingAnnouncements({ startedAt: "2026-12-05T00:00:00Z", existingUser: false, dismissed: [] })).toHaveLength(0);
    expect(pendingAnnouncements({ startedAt: null, existingUser: true, dismissed: ANNOUNCEMENTS.map((a) => a.id) })).toHaveLength(0);
  });
});
