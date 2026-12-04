import { describe, expect, it } from "vitest";
import { normalizeRows, rowsCurrency, rowsFromImport, rowsToItems, type ImportRow } from "@/lib/ai/import-rows";
import { applyPricing, compareVerdict, convertRows, parseFollowUp, removalTargets, sellingPrice, summarizeOffers } from "@/lib/home/followups";
import { routeCommand } from "@/lib/home/intent";
import type { ImportResult } from "@/lib/ai/schemas";

const svc = (o: Partial<ImportResult["services"][number]>): ImportResult["services"][number] => ({
  category: "hotel", title: "Hotel", description: "", details: [], quantity: null, supplier_price: null, price_is_total: null,
  confirmation_ref: null, source_file: 0, confidence: "high", uncertain_fields: [], evidence: "", ...o,
});
const result = (services: ImportResult["services"], currency: string | null = "EUR"): ImportResult => ({
  document_types: ["supplier_offer"], summary: "", trip: { destination: "Dubai", start_date: null, end_date: null, adults: 2, children: null },
  currency, services, missing: [], warnings: [], instructions_detected: false,
});
const rows = (): ImportRow[] => rowsFromImport(result([
  svc({ category: "flight", title: "TLV → DXB", supplier_price: 400, price_is_total: false, quantity: 2 }),
  svc({ category: "hotel", title: "Atlantis", supplier_price: 1000, price_is_total: true, quantity: 1 }),
  svc({ category: "hotel", title: "Address Downtown", supplier_price: null }),
  svc({ category: "transfer", title: "Airport transfer", supplier_price: 60, source_file: 1 }),
]));

describe("import rows", () => {
  it("gives each service a stable id, the document currency and no invented price", () => {
    const r = rows();
    expect(new Set(r.map((x) => x.id)).size).toBe(4);
    expect(r.every((x) => x.currency === "EUR" && !x.approved && x.unit_price === "")).toBe(true);
    expect(r[2]!.unit_cost).toBe("");
    expect(rowsToItems(r)[2]!.unit_cost).toBeNull();
  });
  it("upgrades rows saved before ids and currency existed", () => {
    const old = normalizeRows([{ title: "X", category: "hotel", include: true, unit_cost: "10" }], "USD");
    expect(old[0]!.id).toMatch(/^r/);
    expect(old[0]!.currency).toBe("USD");
    expect(old[0]!.approved).toBe(false);
  });
  it("reports mixed currencies", () => {
    const r = rows();
    expect(rowsCurrency(r)).toBe("EUR");
    r[0]!.currency = "USD";
    expect(rowsCurrency(r)).toBe("mixed");
  });
});

describe("follow-up commands", () => {
  it.each([
    ["Add a 15% profit margin", { kind: "price", pct: 15, mode: "margin" }],
    ["apply 20 percent markup", { kind: "price", pct: 20, mode: "markup" }],
    ["Convert all prices to USD", { kind: "convert", currency: "USD" }],
    ["show everything in euros", { kind: "convert", currency: "EUR" }],
    ["Remove the second hotel", { kind: "remove", category: "hotel", ordinal: 2, all: false, term: "" }],
    ["delete the flights", { kind: "remove", category: "flight", ordinal: null, all: true, term: "" }],
    ["remove the last one", { kind: "remove", category: null, ordinal: -1, all: false, term: "" }],
    ["Remove Atlantis", { kind: "remove", category: null, ordinal: null, all: false, term: "atlantis" }],
    ["Create a quotation from these services", { kind: "create_quote" }],
    ["Add these services to my existing quotation", { kind: "add_to_quote", term: "" }],
    ["add them to the Bali honeymoon quote", { kind: "add_to_quote", term: "bali honeymoon" }],
    ["Save this as a reusable package", { kind: "save_package", name: "" }],
    ["Compare these two supplier offers", { kind: "compare" }],
    ["approve all", { kind: "approve_all" }],
  ])("reads “%s”", (text, want) => {
    expect(parseFollowUp(text)).toEqual(want);
  });
  it("leaves ordinary requests alone", () => {
    expect(parseFollowUp("Create a 7-day Thailand package for two adults")).toBeNull();
    expect(parseFollowUp("Show my revenue this month")).toBeNull();
    expect(parseFollowUp("convert to XYZ")).toBeNull();
    expect(parseFollowUp("add a 150% margin")).toBeNull(); // margins must stay below 100%
  });

  it("prices from supplier cost and skips services without one", () => {
    expect(sellingPrice(100, 20, "markup")).toBe(120);
    expect(sellingPrice(100, 20, "margin")).toBe(125);
    const r = applyPricing(rows(), 15, "margin");
    expect(r.changed).toBe(3);
    expect(r.skipped).toEqual(["Address Downtown"]);
    expect(r.rows[1]!.unit_price).toBe(String(sellingPrice(1000, 15, "margin")));
    expect(r.rows[2]!.unit_price).toBe("");
  });

  it("converts only with a real rate and a stated currency", () => {
    const base = rows();
    base[3]!.currency = null;
    const r = convertRows(base, "USD", { EUR: 0.9 }); // 0.9 EUR per 1 USD
    expect(r.rows[1]!.unit_cost).toBe(String(Math.round((1000 / 0.9) * 100) / 100));
    expect(r.rows[1]!.currency).toBe("USD");
    expect(r.skipped).toEqual([{ title: "Airport transfer", why: "no currency in the document" }]);
    const none = convertRows(rows(), "USD", {});
    expect(none.changed).toBe(0);
    expect(none.skipped.every((s) => s.why === "no exchange rate for EUR")).toBe(true);
  });

  it("finds what to remove — or asks when it can't tell", () => {
    const r = rows();
    expect(removalTargets(r, { kind: "remove", category: "hotel", ordinal: 2, all: false, term: "" }).ids).toEqual([r[2]!.id]);
    expect(removalTargets(r, { kind: "remove", category: "hotel", ordinal: null, all: false, term: "" }).ambiguous).toHaveLength(2);
    expect(removalTargets(r, { kind: "remove", category: "flight", ordinal: null, all: false, term: "" }).ids).toEqual([r[0]!.id]);
    expect(removalTargets(r, { kind: "remove", category: null, ordinal: null, all: false, term: "atlantis" }).ids).toEqual([r[1]!.id]);
    expect(removalTargets(r, { kind: "remove", category: "activity", ordinal: 1, all: false, term: "" }).ids).toEqual([]);
  });

  it("compares offers only on stated prices", () => {
    const r = rows();
    const offers = summarizeOffers([{ label: "A", rows: r.filter((x) => x.file === 0) }, { label: "B", rows: r.filter((x) => x.file === 1) }], "EUR", {});
    expect(offers[0]!.unpriced).toBe(1);
    expect(offers[0]!.cost.EUR).toBe(400 * 2 + 1000);
    expect(compareVerdict(offers, "EUR")).toMatch(/can't be compared fairly/);
    const priced = summarizeOffers([{ label: "A", rows: [r[1]!] }, { label: "B", rows: [{ ...r[1]!, unit_cost: "900" }] }], "EUR", {});
    expect(compareVerdict(priced, "EUR")).toMatch(/^B is €100 lower/);
  });
});

describe("router", () => {
  it("sends attachments to Smart Import and mentions comparing", () => {
    expect(routeCommand("", { files: 1 })[0]!.intent.kind).toBe("ai_import");
    expect(routeCommand("compare these offers", { files: 2 })[0]!.label).toMatch(/compare 2 offers/);
  });
  it("offers in-chat Smart Import for pasted supplier text, after the free option", () => {
    const s = routeCommand("Hotel Atlantis\nCheck-in 12 May, check-out 16 May\nDeluxe room BB\nEUR 1,200 total");
    expect(s[0]!.intent.kind).toBe("smart_paste");
    expect(s[1]!.intent).toMatchObject({ kind: "ai_import", text: expect.stringContaining("Atlantis") });
  });
  it("switches to Smart Import mode instead of opening a page", () => {
    expect(routeCommand("smart import")[0]!.intent.kind).toBe("smart_import");
    expect(routeCommand("import")[0]!.intent.kind).toBe("attach");
  });
});
