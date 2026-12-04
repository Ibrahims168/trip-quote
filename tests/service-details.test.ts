import { describe, expect, it } from "vitest";
import {
  baggageLabel, decodeBaggage, detailIssues, flightMinutes, formatDateTimeDisplay, formatDay, isValidDate, isValidDateTime, nightsBetween, publicDetails,
  withBaggage, withFlightTime, withMoment, withStay, zonedToUtc,
} from "@/lib/service-details";
import { buildQuickQuote } from "@/lib/trip-profile";
import { CATEGORIES, MEAL_PLANS } from "@/lib/quote-config";
import { getDictionary } from "@/lib/i18n";

describe("dates", () => {
  it("rejects impossible dates and times", () => {
    expect(isValidDate("2026-02-28")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("12 Mar")).toBe(false);
    expect(isValidDateTime("2026-03-12T09:40")).toBe(true);
    expect(isValidDateTime("2026-03-12T24:10")).toBe(false);
    expect(isValidDateTime("2026-03-12")).toBe(true);
  });

  it("counts nights and formats days the same everywhere", () => {
    expect(nightsBetween("2026-03-12", "2026-03-19")).toBe(7);
    expect(nightsBetween("2026-03-19", "2026-03-12")).toBe(-7);
    expect(nightsBetween("2026-03-12", "")).toBeNull();
    expect(formatDay("2026-03-12")).toBe("Thu, 12 Mar 2026");
  });
});

describe("flights and time zones", () => {
  it("converts wall-clock times in different zones", () => {
    // 09:40 in Dubai (GMT+4) is 05:40 UTC.
    expect(new Date(zonedToUtc("2026-03-12T09:40", "Asia/Dubai")!).toISOString()).toBe("2026-03-12T05:40:00.000Z");
    // New York in summer is GMT-4.
    expect(new Date(zonedToUtc("2026-07-01T12:00", "America/New_York")!).toISOString()).toBe("2026-07-01T16:00:00.000Z");
  });

  it("writes readable departure/arrival, flags overnight and computes flight time", () => {
    let d: Record<string, string> = { airline: "Emirates" };
    d = withFlightTime(d, "dep", "2026-03-12T21:30", "Europe/London");
    d = withFlightTime(d, "arr", "2026-03-13T07:45", "Asia/Dubai");
    expect(d.departure).toBe("Thu, 12 Mar 2026 · 21:30 (London, GMT)");
    expect(d.arrival).toBe("Fri, 13 Mar 2026 · 07:45 (Dubai, GMT+4) (+1 day)");
    expect(flightMinutes(d)).toBe(6 * 60 + 15);
    expect(detailIssues("flight", d)).toEqual([]);
  });

  it("refreshes the arrival's +day marker when the departure changes", () => {
    let d = withFlightTime({}, "arr", "2026-03-13T07:45", "");
    expect(d.arrival).toBe("Fri, 13 Mar 2026 · 07:45");
    d = withFlightTime(d, "dep", "2026-03-12T21:30", "");
    expect(d.arrival).toContain("(+1 day)");
  });

  it("catches arrivals before departure, including across zones", () => {
    let d = withFlightTime({}, "dep", "2026-03-12T10:00", "Asia/Dubai");
    d = withFlightTime(d, "arr", "2026-03-12T07:00", "Europe/London"); // 07:00 London = 11:00 Dubai → fine, 1h
    expect(detailIssues("flight", d)).toEqual([]);
    d = withFlightTime(d, "arr", "2026-03-12T05:00", "Europe/London"); // 09:00 Dubai → before departure
    expect(detailIssues("flight", d).map((i) => i.severity)).toContain("error");
  });

  it("clearing a picker removes both the machine and readable values", () => {
    let d = withFlightTime({}, "dep", "2026-03-12T21:30", "");
    d = withFlightTime(d, "dep", "", "");
    expect(d).toEqual({});
  });
});

describe("hotel stays", () => {
  it("calculates nights and readable dates", () => {
    const d = withStay({ nights: "2" }, "2026-03-12", "2026-03-17");
    expect(d).toMatchObject({ _in: "2026-03-12", _out: "2026-03-17", check_in: "Thu, 12 Mar 2026", check_out: "Tue, 17 Mar 2026", nights: "5" });
  });

  it("flags check-out on or before check-in and dates outside the trip", () => {
    expect(detailIssues("hotel", withStay({}, "2026-03-17", "2026-03-12")).some((i) => i.key === "check_out" && i.severity === "error")).toBe(true);
    const w = detailIssues("hotel", withStay({}, "2026-04-01", "2026-04-05"), { start: "2026-03-12", end: "2026-03-19" });
    expect(w.every((i) => i.severity === "warning")).toBe(true);
    expect(w.length).toBe(2);
  });

  it("validates stars", () => {
    expect(detailIssues("hotel", { stars: "6" }).length).toBe(1);
    expect(detailIssues("hotel", { stars: "4" })).toEqual([]);
  });
});

describe("baggage", () => {
  it("round-trips multiple options with a readable label", () => {
    const d = withBaggage({}, { personal: true, cabin: true, checkedKg: 23, checkedPieces: 2, custom: "Ski bag" });
    expect(d.baggage).toBe("Personal item · Cabin bag · 2 × 23 kg checked · Ski bag");
    expect(decodeBaggage(d)).toEqual({ personal: true, cabin: true, checkedKg: 23, checkedPieces: 2, custom: "Ski bag" });
    expect(baggageLabel(decodeBaggage({}))).toBe("");
    expect(withBaggage(d, decodeBaggage({}))).toEqual({});
  });
});

describe("customer safety and compatibility", () => {
  it("never shows internal keys to customers", () => {
    const d = withMoment(withFlightTime({ cabin: "Economy" }, "dep", "2026-03-12T09:40", "Asia/Dubai"), "date", "2026-03-12");
    const shown = publicDetails(d);
    expect(Object.keys(shown).some((k) => k.startsWith("_"))).toBe(false);
    expect(shown.departure).toBe(formatDateTimeDisplay("2026-03-12T09:40", "Asia/Dubai"));
    expect(shown.cabin).toBe("Economy");
  });

  it("leaves typed (legacy) text untouched and valid", () => {
    expect(detailIssues("flight", { departure: "12 Mar, 09:40", arrival: "12 Mar, 19:55" })).toEqual([]);
    expect(publicDetails({ departure: "12 Mar, 09:40", empty: " " })).toEqual({ departure: "12 Mar, 09:40" });
  });

  it("quick create stores machine stay dates the editor can open", () => {
    const q = buildQuickQuote({ destination: "Bangkok", start_date: "2026-03-12", nights: 7, adults: 2, children: 0, package_type: null, hotel_class: "4", hotel_name: "", room_type: "", meal_plan: "BB", transfer: "none", transfer_type: "private", services: [], price: null, price_basis: "total", cost: null, customer_first_name: "", title: "" });
    const hotel = q.items.find((i) => i.category === "hotel")!;
    expect(hotel.details).toMatchObject({ _in: "2026-03-12", _out: "2026-03-19", nights: "7" });
    expect(nightsBetween(hotel.details._in, hotel.details._out)).toBe(7);
  });

  it("meal plans are labelled in every customer language", () => {
    for (const lang of ["en", "ar", "he"] as const) for (const m of MEAL_PLANS) expect(getDictionary(lang).meal[m.value], `${lang}:${m.value}`).toBeTruthy();
    expect(CATEGORIES.hotel.fields.map((f) => f.key)).toEqual(["check_in", "check_out", "nights", "stars", "room_type", "meal_plan"]);
  });
});
