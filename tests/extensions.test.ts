import { describe, expect, it } from "vitest";
import { EXTENSIONS, EXTENSION_IDS, getExtension } from "@/lib/extensions/registry";
import { builderExtensions, extensionAccess, fillTemplate, followUpConfig, resolveAll, sanitizeSettings, type ExtensionRow } from "@/lib/extensions/state";
import { computeAttention, type InsightQuote } from "@/lib/insights";

describe("extension catalog", () => {
  it("has the 15 launch extensions with unique, kebab-case ids", () => {
    expect(EXTENSIONS).toHaveLength(15);
    expect(new Set(EXTENSION_IDS).size).toBe(15);
    for (const id of EXTENSION_IDS) expect(id).toMatch(/^[a-z0-9][a-z0-9-]{1,63}$/);
  });

  it("never marks an extension available while all its capabilities are unbuilt", () => {
    for (const e of EXTENSIONS) {
      if (e.availability === "coming_soon") {
        expect(e.defaultEnabled, e.id).toBe(false);
        expect(e.capabilities.every((c) => !c.live), e.id).toBe(true);
      } else {
        expect(e.capabilities.some((c) => c.live), e.id).toBe(true);
      }
    }
  });

  it("setting defaults are valid for their own field definitions", () => {
    for (const e of EXTENSIONS) {
      const defaults = Object.fromEntries(e.settings.map((f) => [f.key, f.default]));
      expect(sanitizeSettings(e, defaults), e.id).toEqual(defaults);
    }
  });
});

describe("resolving state", () => {
  it("keeps pre-existing features on when nothing is stored", () => {
    const m = resolveAll([], "business");
    expect(m["ai-assistant"].on).toBe(true);
    expect(m.whatsapp.on).toBe(true);
    expect(m["trip-maps"].status).toBe("coming_soon");
    expect(m["trip-maps"].on).toBe(false);
  });

  it("respects a stored choice", () => {
    const rows: ExtensionRow[] = [{ extension_id: "whatsapp", enabled: false, settings: {} }];
    expect(resolveAll(rows, "free").whatsapp.status).toBe("disabled");
  });

  it("locks extensions above the plan and never turns them on", () => {
    const m = resolveAll([{ extension_id: "ai-assistant", enabled: true, settings: {} }], "professional");
    expect(m["ai-assistant"].status).toBe("locked");
    expect(m["ai-assistant"].on).toBe(false);
    expect(builderExtensions(m).ai).toBe("upsell");
  });

  it("a coming-soon extension can't be switched on from the database", () => {
    const m = resolveAll([{ extension_id: "smart-payments", enabled: true, settings: {}, early_access_requested_at: "2026-12-03T00:00:00Z" }], "business");
    expect(m["smart-payments"].on).toBe(false);
    expect(m["smart-payments"].earlyAccess).toBe(true);
  });

  it("ignores unknown stored extensions", () => {
    const m = resolveAll([{ extension_id: "removed-thing", enabled: true, settings: {} }], "business");
    expect(Object.keys(m)).toHaveLength(15);
  });
});

describe("settings sanitising", () => {
  const fu = getExtension("smart-follow-ups")!;
  it("clamps numbers, coerces strings and drops unknown keys", () => {
    expect(sanitizeSettings(fu, { viewed_days: 99, unopened_days: "4", messages: "yes", evil: "<script>" })).toEqual({ viewed_days: 14, unopened_days: 4, messages: true });
  });
  it("rejects select values that aren't options", () => {
    expect(sanitizeSettings(getExtension("multi-language")!, { language: "xx" })).toEqual({ language: "en" });
  });
  it("truncates long text", () => {
    const s = sanitizeSettings(getExtension("whatsapp")!, { template: "a".repeat(5000) });
    expect(String(s.template)).toHaveLength(600);
  });
  it("treats garbage as defaults", () => {
    expect(sanitizeSettings(fu, null)).toEqual({ viewed_days: 2, unopened_days: 3, messages: true });
    expect(sanitizeSettings(fu, [1, 2])).toEqual({ viewed_days: 2, unopened_days: 3, messages: true });
  });
});

describe("integration helpers", () => {
  it("fills templates and tidies an empty first name", () => {
    expect(fillTemplate("Hi {first_name}! See {link} {unknown}", { first_name: "", link: "x.co" })).toBe("Hi! See x.co {unknown}");
  });

  it("hides WhatsApp sharing when the extension is off", () => {
    const m = resolveAll([{ extension_id: "whatsapp", enabled: false, settings: {} }], "free");
    expect(builderExtensions(m).whatsappTemplate).toBeNull();
    expect(followUpConfig(m).whatsapp).toBe(false);
  });

  it("access helper reads flags and settings", () => {
    const ext = extensionAccess(resolveAll([{ extension_id: "ai-assistant", enabled: true, settings: { days_cap: 7 } }], "business"));
    expect(ext.on("ai-assistant")).toBe(true);
    expect(ext.settings("ai-assistant").days_cap).toBe(7);
  });

  it("follow-up thresholds come from Smart Follow-ups settings", () => {
    const NOW = new Date("2026-12-03T12:00:00Z");
    const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
    const quote: InsightQuote = {
      id: "q1", reference: "Q-1", title: "Trip", status: "sent", currency: "USD", total: 1000, profit: 100,
      created_at: ago(10), updated_at: ago(10), sent_at: ago(2), responded_at: null, valid_until: null, last_viewed_at: null, view_count: 0,
      public_token: "t".repeat(36), customer: null,
    };
    expect(computeAttention([quote], new Map(), NOW, { tracking: true })).toHaveLength(0); // default: 3 days
    expect(computeAttention([quote], new Map(), NOW, { tracking: true, unopenedDays: 1 })).toHaveLength(1);
    expect(computeAttention([quote], new Map(), NOW, { tracking: true, unopenedDays: 1, followUps: false })).toHaveLength(0);
  });
});
