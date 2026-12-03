import { describe, expect, it, beforeEach } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";
import { redact } from "@/lib/logger";
import { quoteSchema, itemSchema } from "@/lib/validation";

describe("safeNextPath (open-redirect protection)", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/dashboard/quotes?x=1#top")).toBe("/dashboard/quotes?x=1#top");
    expect(safeNextPath("/admin")).toBe("/admin");
  });
  it.each(["//evil.com", "/\\evil.com", "\\\\evil.com", "https://evil.com", "javascript:alert(1)", "/\t/evil.com", "", null, 42, "dashboard"])(
    "rejects %s",
    (bad) => expect(safeNextPath(bad)).toBe("/dashboard/start"),
  );
});

describe("log redaction", () => {
  it("removes secrets by key", () => {
    const out = redact({ password: "hunter2", nested: { api_key: "x", Authorization: "Bearer abc" }, ok: "fine" }) as Record<string, unknown>;
    expect(out.password).toBe("[redacted]");
    expect((out.nested as Record<string, unknown>).api_key).toBe("[redacted]");
    expect((out.nested as Record<string, unknown>).Authorization).toBe("[redacted]");
    expect(out.ok).toBe("fine");
  });
  it("scrubs tokens inside strings", () => {
    const s = redact("GET /q/0123456789abcdef0123456789abcdef with sk_live_ABCDEFGHijkl and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.abcdefghijklmnop") as string;
    expect(s).not.toMatch(/0123456789abcdef0123/);
    expect(s).not.toMatch(/sk_live_/);
    expect(s).not.toMatch(/eyJhbGci/);
  });
  it("handles errors and deep objects without throwing", () => {
    const deep: Record<string, unknown> = {};
    let cur = deep;
    for (let i = 0; i < 20; i++) { cur.next = {}; cur = cur.next as Record<string, unknown>; }
    expect(() => redact(deep)).not.toThrow();
    expect(redact(new Error("boom token=1"))).toMatchObject({ name: "Error" });
  });
});

describe("validation bounds", () => {
  it("rejects services with too many detail fields", () => {
    const details = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`k${i}`, "v"]));
    expect(itemSchema.safeParse({ category: "hotel", title: "x", details, quantity: 1, unit_cost: 0, unit_price: 0 }).success).toBe(false);
  });
  it("accepts an expected revision for conflict detection", () => {
    const base = { title: "T", adults: 2, children: 0, currency: "USD", discount_type: "amount", discount_value: 0, tax_rate: 0, items: [], days: [], trip_profile: {} };
    expect(quoteSchema.safeParse({ ...base, expected_revision: 3 }).success).toBe(true);
    expect(quoteSchema.safeParse({ ...base, expected_revision: -1 }).success).toBe(false);
  });
  it("accepts database-generated ids", () => {
    const base = { title: "T", adults: 2, children: 0, currency: "USD", discount_type: "amount", discount_value: 0, tax_rate: 0, items: [], days: [], trip_profile: {} };
    expect(quoteSchema.safeParse({ ...base, id: "11111111-1111-4111-8111-111111111111" }).success).toBe(true);
    expect(quoteSchema.safeParse({ ...base, id: "not-a-uuid" }).success).toBe(false);
  });
});

describe("draft store", () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, v),
        removeItem: (k: string) => void mem.delete(k),
        key: (i: number) => [...mem.keys()][i] ?? null,
        get length() { return mem.size; },
      },
    };
  });
  it("round-trips, clears and expires drafts", async () => {
    const { writeDraft, readDraft, clearDraft, draftKey, pruneDrafts } = await import("@/lib/draft-store");
    const k = draftKey("abc");
    writeDraft(k, { title: "Bali" }, 4);
    expect(readDraft<{ title: string }>(k)).toMatchObject({ baseRevision: 4, state: { title: "Bali" } });
    clearDraft(k);
    expect(readDraft(k)).toBeNull();
    mem.set(draftKey("old"), JSON.stringify({ v: 1, savedAt: Date.now() - 30 * 86_400_000, baseRevision: null, state: {} }));
    pruneDrafts();
    expect(mem.has(draftKey("old"))).toBe(false);
    mem.set(draftKey("bad"), "{not json");
    expect(readDraft(draftKey("bad"))).toBeNull();
  });
});

describe("readTripProfile (browser-safe parser)", () => {
  it("matches the server schema for valid profiles and drops invalid fields", async () => {
    const { readTripProfile } = await import("@/lib/trip-profile");
    const { tripProfileSchema } = await import("@/lib/trip-profile-schema");
    const valid = { nights: 7, traveler_type: "couple", package_type: "honeymoon", hotel_class: "5", meal_plan: "HB", transfer: "round_trip", transfer_type: "private", rooms: "1 double" };
    expect(readTripProfile(valid)).toEqual(tripProfileSchema.parse(valid));
    expect(readTripProfile({ ...valid, nights: "7" })).toEqual(tripProfileSchema.parse({ ...valid, nights: "7" }));
    expect(readTripProfile({ nights: 0, meal_plan: "XX", extra: 1, rooms: "  2 twin " })).toEqual({ rooms: "2 twin" });
    expect(readTripProfile(null)).toEqual({});
    expect(readTripProfile([1, 2])).toEqual({});
  });
});
