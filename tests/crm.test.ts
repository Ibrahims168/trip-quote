import { describe, expect, it } from "vitest";
import { autoSegment, buildImportRows, canMove, findDuplicates, guessMapping, joinPhone, parseCsv, segmentOf, stageOf, toCsv } from "@/lib/crm";

const NOW = new Date("2026-12-02T12:00:00Z");
const ago = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const q = (status: "draft" | "sent" | "viewed" | "accepted" | "rejected" | "expired", days = 5) => ({ status, valid_until: "2099-01-01", updated_at: ago(days), created_at: ago(days) });

describe("customer segments", () => {
  it("derives segments from real quotation history", () => {
    expect(autoSegment([], ago(3), NOW)).toBe("new_lead");
    expect(autoSegment([q("sent")], ago(30), NOW)).toBe("active_lead");
    expect(autoSegment([q("accepted")], ago(30), NOW)).toBe("existing");
    expect(autoSegment([q("accepted"), q("accepted")], ago(300), NOW)).toBe("returning");
    expect(autoSegment([q("rejected", 400)], ago(500), NOW)).toBe("inactive");
  });
  it("lets a manual status win", () => {
    expect(segmentOf("vip", "new_lead")).toBe("vip");
    expect(segmentOf(null, "existing")).toBe("existing");
  });
});

describe("duplicates", () => {
  const existing = [{ id: "1", full_name: "Sarah Mitchell", email: "Sarah@Example.com", phone: "+44 7700 900123" }, { id: "2", full_name: "Tom", email: null, phone: null }];
  it("matches email case-insensitively", () => {
    expect(findDuplicates({ full_name: "S M", email: " sarah@example.com " }, existing).map((d) => d.reason)).toEqual(["email"]);
  });
  it("matches phone numbers written differently", () => {
    expect(findDuplicates({ full_name: "x", phone: "0044 7700-900-123" }, existing)[0]?.match.id).toBe("1");
  });
  it("ignores the record being edited and empty values", () => {
    expect(findDuplicates({ id: "1", full_name: "x", email: "sarah@example.com" }, existing)).toHaveLength(0);
    expect(findDuplicates({ full_name: "x" }, existing)).toHaveLength(0);
  });
  it("prefixes country codes", () => {
    expect(joinPhone("44", "07700 900123")).toBe("+44 7700 900123");
    expect(joinPhone("44", "+1 555")).toBe("+1 555");
  });
});

describe("CSV", () => {
  it("parses quoted cells, commas and newlines", () => {
    const rows = parseCsv('Name,Email,Notes\r\n"Doe, Jane",jane@x.com,"line1\nline2"\nBob,"",""Hi""\n');
    expect(rows[1]).toEqual(["Doe, Jane", "jane@x.com", "line1\nline2"]);
    expect(rows).toHaveLength(3);
  });
  it("detects semicolon-separated files", () => {
    expect(parseCsv("Name;Phone\nAna;123")[1]).toEqual(["Ana", "123"]);
  });
  it("maps columns and validates rows", () => {
    const rows = parseCsv("First name,Last name,E-mail,Mobile,Tags\nJane,Doe,jane@x.com,+1 555,VIP|Europe\n,,bad-email,,");
    const map = guessMapping(rows[0]!);
    const built = buildImportRows(rows.slice(1), map);
    expect(built[0]!.row).toMatchObject({ full_name: "Jane Doe", email: "jane@x.com", phone: "+1 555", tags: ["VIP", "Europe"] });
    expect(built[0]!.errors).toEqual([]);
    expect(built[1]!.errors).toEqual(["Missing name", "Invalid email"]);
  });
  it("writes CSV that Excel opens safely", () => {
    const csv = toCsv([["Name", "Note"], ["Ana, B", "=HYPERLINK()"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Ana, B"');
    expect(csv).toContain("'=HYPERLINK()");
  });
});

describe("pipeline", () => {
  it("shows negotiation only for open quotations", () => {
    expect(stageOf({ status: "viewed", valid_until: "2099-01-01", in_negotiation: true })).toBe("negotiation");
    expect(stageOf({ status: "accepted", valid_until: null, in_negotiation: true })).toBe("accepted");
  });
  it("never lets a drag fabricate customer activity", () => {
    expect(canMove("sent", "viewed").ok).toBe(false);
    expect(canMove("viewed", "expired").ok).toBe(false);
    expect(canMove("draft", "sent").ok).toBe(false);
    expect(canMove("draft", "accepted").ok).toBe(false);
    expect(canMove("accepted", "rejected").ok).toBe(false);
  });
  it("allows honest manual moves", () => {
    expect(canMove("viewed", "negotiation").ok).toBe(true);
    expect(canMove("negotiation", "sent").ok).toBe(true);
    expect(canMove("negotiation", "accepted").ok).toBe(true);
    expect(canMove("sent", "rejected").ok).toBe(true);
  });
});

import { customerFacts, customerInsights } from "@/lib/customer-stats";

describe("customer facts", () => {
  const base = { customer_id: "c", valid_until: "2099-01-01", destination: "Bangkok, Thailand", sent_at: null, responded_at: null, last_viewed_at: null };
  const qs = [
    { ...base, status: "accepted" as const, currency: "USD", total: 1000, created_at: ago(40), updated_at: ago(40), trip_profile: { package_type: "honeymoon" } },
    { ...base, status: "accepted" as const, currency: "EUR", total: 500, created_at: ago(20), updated_at: ago(20) },
    { ...base, status: "viewed" as const, currency: "USD", total: 800, created_at: ago(2), updated_at: ago(2), last_viewed_at: ago(1), destination: "Phuket" },
  ];
  it("keeps accepted value per currency and counts real activity", () => {
    const f = customerFacts({ id: "c", created_at: ago(90) }, qs, [{ due_date: "2026-12-01" }], null, NOW);
    expect(f.acceptedValue).toEqual({ USD: 1000, EUR: 500 });
    expect(f).toMatchObject({ quotes: 3, accepted: 2, open: 1, segment: "returning", overdue: true, nextFollowUp: "2026-12-01" });
    expect(f.lastActivity).toBe(ago(1));
  });
  it("summarises history without predictions", () => {
    const i = customerInsights(qs);
    expect(i.destinations[0]).toEqual({ name: "Bangkok", count: 2 });
    expect(i.packageTypes).toEqual([{ name: "Honeymoon", count: 1 }]);
    expect(i.conversion).toEqual({ accepted: 2, sent: 3, rate: 67 });
    expect(i.averageValue.find((v) => v.currency === "USD")?.value).toBe(900);
  });
});
