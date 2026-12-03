import { describe, expect, it } from "vitest";
import { parseTripText, countFound } from "@/lib/smart-paste";
import { addDays, buildQuickQuote, suggestRooms, type QuickInput } from "@/lib/trip-profile";
import { calculateQuote } from "@/lib/pricing";

const TODAY = new Date("2026-12-02T10:00:00Z");

describe("Smart Paste", () => {
  it("parses the short WhatsApp-style example", () => {
    const p = parseTripText("Bangkok, 7 nights, 2 adults, 5-star hotel, breakfast included, airport transfers, total cost $1,200.", TODAY);
    expect(p.destination?.value).toBe("Bangkok");
    expect(p.nights?.value).toBe(7);
    expect(p.adults?.value).toBe(2);
    expect(p.hotel_class?.value).toBe("5");
    expect(p.meal_plan?.value).toBe("BB");
    expect(p.transfer?.value).toBe("round_trip");
    expect(p.amount?.value).toEqual({ value: 1200, currency: "USD", kind: "cost", per_person: false });
  });

  it("parses a supplier hotel confirmation", () => {
    const text = `Dear partner,
Booking confirmation no: HX-88231
Hotel: Anantara Riverside Bangkok Resort
Room type: Deluxe River View King
Check-in: 14 Mar 2027
Check-out: 21 Mar 2027
2 adults, 1 child
Half board
Private transfers in and out
Net rate total: EUR 2,340.50`;
    const p = parseTripText(text, TODAY);
    expect(p.hotel_name?.value).toBe("Anantara Riverside Bangkok Resort");
    expect(p.room_type?.value).toBe("Deluxe River View King");
    expect(p.start_date?.value).toBe("2027-03-14");
    expect(p.end_date?.value).toBe("2027-03-21");
    expect(p.nights?.value).toBe(7);
    expect(p.adults?.value).toBe(2);
    expect(p.children?.value).toBe(1);
    expect(p.meal_plan?.value).toBe("HB");
    expect(p.transfer?.value).toBe("round_trip");
    expect(p.transfer_type?.value).toBe("private");
    expect(p.amount?.value).toMatchObject({ value: 2340.5, currency: "EUR", kind: "cost" });
    expect(p.confirmation?.value).toBe("HX-88231");
  });

  it("reads flights, date ranges and per-person prices", () => {
    const text = `Trip to Dubai 12-17 April
Flight EK 18 LHR → DXB dep 09:40
Flight EK17 DXB-LHR 14:20
Price to client: 1,450 GBP per person`;
    const p = parseTripText(text, TODAY);
    expect(p.destination?.value).toBe("Dubai");
    expect(p.start_date?.value).toBe("2027-04-12");
    expect(p.end_date?.value).toBe("2027-04-17");
    expect(p.nights?.value).toBe(5);
    expect(p.flights.map((f) => f.flight_number)).toEqual(["EK18", "EK17"]);
    expect(p.flights[0]).toMatchObject({ route: "LHR → DXB", departure: "09:40" });
    expect(p.amount?.value).toMatchObject({ value: 1450, currency: "GBP", kind: "price", per_person: true });
  });

  it("never invents fields that are not in the text", () => {
    const p = parseTripText("Hi! Can you send me something nice for our anniversary?", TODAY);
    expect(p.amount).toBeUndefined();
    expect(p.nights).toBeUndefined();
    expect(p.start_date).toBeUndefined();
    expect(p.hotel_class).toBeUndefined();
    expect(p.transfer).toBeUndefined();
    expect(countFound(p)).toBe(0);
  });

  it("does not treat a bank transfer as an airport transfer", () => {
    const p = parseTripText("Payment by bank transfer within 7 days.", TODAY);
    expect(p.transfer).toBeUndefined();
  });

  it("keeps the source line for every field", () => {
    const p = parseTripText("Line one\nPhuket 5 nights all inclusive", TODAY);
    expect(p.meal_plan).toEqual({ value: "AI", source: "Phuket 5 nights all inclusive" });
  });
});

describe("Quick Create generator", () => {
  const base: QuickInput = {
    destination: "Bangkok",
    start_date: "2027-03-14",
    nights: 7,
    adults: 2,
    children: 0,
    package_type: "honeymoon",
    hotel_class: "5",
    hotel_name: "",
    room_type: "",
    meal_plan: "BB",
    transfer: "round_trip",
    transfer_type: "private",
    services: [],
    price: 2400,
    price_basis: "total",
    cost: 1800,
  };

  it("calculates checkout and itinerary days from arrival + nights", () => {
    const g = buildQuickQuote(base);
    expect(g.end_date).toBe("2027-03-21");
    expect(g.days).toHaveLength(8);
    expect(g.days[0]!.title).toBe("Arrival in Bangkok");
    expect(g.days[7]!.title).toBe("Departure from Bangkok");
    expect(g.title).toBe("Honeymoon in Bangkok");
  });

  it("keeps totals exact: price and cost land on one package line", () => {
    const g = buildQuickQuote(base);
    const t = calculateQuote({ items: g.items, discount_type: "amount", discount_value: 0, tax_rate: 0, adults: 2, children: 0 });
    expect(t.total).toBe(2400);
    expect(t.total_cost).toBe(1800);
    expect(t.profit).toBe(600);
  });

  it("multiplies per-person prices by travelers", () => {
    const g = buildQuickQuote({ ...base, adults: 2, children: 2, price: 500, cost: 400, price_basis: "per_person" });
    const t = calculateQuote({ items: g.items, discount_type: "amount", discount_value: 0, tax_rate: 0, adults: 2, children: 2 });
    expect(t.total).toBe(2000);
    expect(t.total_cost).toBe(1600);
  });

  it("adds no priced line when the price is left empty", () => {
    const g = buildQuickQuote({ ...base, price: null, cost: null });
    expect(g.items.every((i) => i.unit_price === 0 && i.unit_cost === 0)).toBe(true);
  });

  it("builds inclusions and exclusions from the selections", () => {
    const g = buildQuickQuote({ ...base, services: ["flights", "insurance"], transfer: "none" });
    expect(g.included).toContain("Return flights");
    expect(g.included).toContain("Breakfast included");
    expect(g.excluded).toContain("Airport transfers");
    expect(g.excluded).not.toContain("International flights");
    expect(g.items.map((i) => i.category)).toEqual(["flight", "hotel", "insurance", "service"]);
  });

  it("stores the trip profile", () => {
    const g = buildQuickQuote(base);
    expect(g.trip_profile).toMatchObject({ nights: 7, traveler_type: "couple", package_type: "honeymoon", hotel_class: "5", meal_plan: "BB", transfer: "round_trip", transfer_type: "private" });
  });
});

describe("helpers", () => {
  it("suggests rooms", () => {
    expect(suggestRooms(1, 0)).toBe("1 single room");
    expect(suggestRooms(2, 0)).toBe("1 double room");
    expect(suggestRooms(5, 0)).toBe("2 double rooms + 1 single room");
    expect(suggestRooms(2, 2)).toBe("1 family room (2 adults + 2 children)");
    expect(suggestRooms(4, 4)).toBe("2 rooms (family or connecting)");
  });
  it("adds days across months", () => {
    expect(addDays("2027-02-25", 7)).toBe("2027-03-04");
  });
});
