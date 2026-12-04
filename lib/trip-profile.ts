/**
 * Trip presets used by Quick Create, the advanced editor and the customer
 * page. Pure data + pure functions — no prices or availability are ever
 * invented here: every generated text is a neutral, editable template.
 */
import type { LucideIcon } from "lucide-react";
import { Briefcase, Building2, Gem, Heart, Mountain, PiggyBank, Sun, Users } from "lucide-react";

// ── Catalogs ────────────────────────────────────────────────────────
export const DURATION_PRESETS = [3, 5, 7, 10, 14] as const;

export type TravelerType = "solo" | "couple" | "family" | "group" | "custom";
export const TRAVELER_PRESETS: Record<Exclude<TravelerType, "custom">, { label: string; adults: number; children: number }> = {
  solo: { label: "Solo", adults: 1, children: 0 },
  couple: { label: "Couple", adults: 2, children: 0 },
  family: { label: "Family", adults: 2, children: 2 },
  group: { label: "Group", adults: 6, children: 0 },
};

export type PackageType = "honeymoon" | "family" | "luxury" | "budget" | "adventure" | "business" | "city_break" | "all_inclusive";
export const PACKAGE_TYPES: Record<PackageType, { label: string; icon: LucideIcon; title: string; intro: string }> = {
  honeymoon: { label: "Honeymoon", icon: Heart, title: "Honeymoon in {dest}", intro: "Thank you for letting us plan this special trip. We have put together a romantic escape to {dest} — take a look and tell us what you would like to adjust." },
  family: { label: "Family vacation", icon: Users, title: "Family holiday in {dest}", intro: "Here is the family holiday to {dest} we prepared for you, designed to be easy and enjoyable for every age. Let us know if you would like any changes." },
  luxury: { label: "Luxury", icon: Gem, title: "Luxury escape to {dest}", intro: "We have prepared a refined stay in {dest} with every detail taken care of. Review the proposal below and we will tailor anything you wish." },
  budget: { label: "Budget", icon: PiggyBank, title: "{dest} getaway", intro: "Here is a great-value trip to {dest} that keeps the essentials covered. Have a look and let us know your thoughts." },
  adventure: { label: "Adventure", icon: Mountain, title: "Adventure in {dest}", intro: "Get ready to explore {dest}. Below is the trip we prepared — we are happy to add activities or adjust the pace." },
  business: { label: "Business trip", icon: Briefcase, title: "Business trip to {dest}", intro: "Please find the travel arrangements for your trip to {dest} below. Contact us with any changes to your schedule." },
  city_break: { label: "City break", icon: Building2, title: "City break in {dest}", intro: "Here is your city break to {dest}. Review the details and let us know if you would like to add tours or dining." },
  all_inclusive: { label: "All-inclusive", icon: Sun, title: "All-inclusive holiday in {dest}", intro: "Relax and let everything be taken care of. Here is the all-inclusive holiday to {dest} we prepared for you." },
};
export const PACKAGE_ORDER = Object.keys(PACKAGE_TYPES) as PackageType[];

export type HotelClass = "3" | "4" | "5" | "boutique" | "resort" | "apartment";
export const HOTEL_CLASSES: Record<HotelClass, { label: string; short: string }> = {
  "3": { label: "3★ hotel", short: "3★" },
  "4": { label: "4★ hotel", short: "4★" },
  "5": { label: "5★ hotel", short: "5★" },
  boutique: { label: "Boutique hotel", short: "Boutique" },
  resort: { label: "Resort", short: "Resort" },
  apartment: { label: "Apartment", short: "Apartment" },
};

export type MealPlan = "RO" | "BB" | "HB" | "FB" | "AI";
export const MEAL_PLAN_LABELS: Record<MealPlan, string> = {
  RO: "Room only",
  BB: "Breakfast included",
  HB: "Half board",
  FB: "Full board",
  AI: "All-inclusive",
};

export type TransferDirection = "round_trip" | "pickup" | "dropoff" | "none";
export type TransferType = "private" | "shared";
export const TRANSFER_DIRECTIONS: Record<TransferDirection, string> = {
  round_trip: "Round trip",
  pickup: "Airport pickup",
  dropoff: "Airport drop-off",
  none: "Not included",
};
export const TRANSFER_TYPES: Record<TransferType, string> = { private: "Private", shared: "Shared" };

export type ServiceKey = "flights" | "excursions" | "insurance" | "visa" | "car";
export const EXTRA_SERVICES: Record<ServiceKey, string> = {
  flights: "Flights",
  excursions: "Excursions",
  insurance: "Travel insurance",
  visa: "Visa assistance",
  car: "Car rental",
};

// ── Stored shape (quotes.trip_profile) ──────────────────────────────
export type TripProfile = {
  nights?: number;
  traveler_type?: TravelerType;
  package_type?: PackageType;
  hotel_class?: HotelClass;
  meal_plan?: MealPlan;
  transfer?: TransferDirection;
  transfer_type?: TransferType;
  rooms?: string;
};

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined => (typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);

/**
 * Loose, dependency-free parse for data read back from the database (runs in
 * the browser too). Unknown keys and invalid values are dropped.
 * Server-side writes are validated by tripProfileSchema (lib/trip-profile-schema).
 */
export const readTripProfile = (v: unknown): TripProfile => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const o = v as Record<string, unknown>;
  const out: TripProfile = {};
  const nights = typeof o.nights === "string" && o.nights.trim() !== "" ? Number(o.nights) : o.nights;
  if (typeof nights === "number" && Number.isInteger(nights) && nights >= 1 && nights <= 365) out.nights = nights;
  const tt = pick(o.traveler_type, ["solo", "couple", "family", "group", "custom"] as const); if (tt) out.traveler_type = tt;
  const pt = pick(o.package_type, PACKAGE_ORDER); if (pt) out.package_type = pt;
  const hc = pick(o.hotel_class, Object.keys(HOTEL_CLASSES) as HotelClass[]); if (hc) out.hotel_class = hc;
  const mp = pick(o.meal_plan, Object.keys(MEAL_PLAN_LABELS) as MealPlan[]); if (mp) out.meal_plan = mp;
  const tr = pick(o.transfer, Object.keys(TRANSFER_DIRECTIONS) as TransferDirection[]); if (tr) out.transfer = tr;
  const ty = pick(o.transfer_type, Object.keys(TRANSFER_TYPES) as TransferType[]); if (ty) out.transfer_type = ty;
  if (typeof o.rooms === "string" && o.rooms.trim() && o.rooms.trim().length <= 120) out.rooms = o.rooms.trim();
  return out;
};

// ── Dates ───────────────────────────────────────────────────────────
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function nightsBetweenIso(start: string, end: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return null;
  const diff = Math.round((Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86_400_000);
  return diff > 0 ? diff : null;
}

const shortDate = (iso: string) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en", { day: "numeric", month: "short", timeZone: "UTC" });

// ── Room suggestions ────────────────────────────────────────────────
export function suggestRooms(adults: number, children: number): string {
  const a = Math.max(0, Math.floor(adults));
  const c = Math.max(0, Math.floor(children));
  if (a + c === 0) return "";
  if (c === 0) {
    if (a === 1) return "1 single room";
    const doubles = Math.floor(a / 2);
    const singles = a % 2;
    return [doubles ? `${doubles} double room${doubles > 1 ? "s" : ""}` : "", singles ? "1 single room" : ""].filter(Boolean).join(" + ");
  }
  if (a <= 2 && c <= 2) return `1 family room (${a} adult${a > 1 ? "s" : ""} + ${c} child${c > 1 ? "ren" : ""})`;
  const rooms = Math.max(Math.ceil(a / 2), Math.ceil((a + c) / 4));
  return `${rooms} rooms (family or connecting)`;
}

export function travelerTypeFor(adults: number, children: number): TravelerType {
  for (const [k, v] of Object.entries(TRAVELER_PRESETS)) if (v.adults === adults && v.children === children) return k as TravelerType;
  return "custom";
}

// ── Quick Create generator ──────────────────────────────────────────
export interface QuickInput {
  destination: string;
  start_date: string | null;
  nights: number;
  adults: number;
  children: number;
  package_type: PackageType | null;
  hotel_class: HotelClass | null;
  hotel_name: string;
  room_type: string;
  meal_plan: MealPlan | null;
  transfer: TransferDirection;
  transfer_type: TransferType;
  services: ServiceKey[];
  /** Selling price entered by the agent. Null = add later. */
  price: number | null;
  price_basis: "total" | "per_person";
  /** Optional private supplier cost, same basis as price. */
  cost: number | null;
  customer_first_name?: string;
  title?: string;
}

export interface GeneratedItem {
  category: "flight" | "hotel" | "transfer" | "activity" | "insurance" | "service" | "other";
  title: string;
  description: string;
  details: Record<string, string>;
  quantity: number;
  unit_cost: number;
  unit_price: number;
}

export interface GeneratedDay {
  title: string;
  location: string;
  description: string;
  accommodation: string;
  transport: string;
  activities: string[];
}

export interface GeneratedQuote {
  title: string;
  destination: string;
  start_date: string | null;
  end_date: string | null;
  intro: string;
  included: string[];
  excluded: string[];
  items: GeneratedItem[];
  days: GeneratedDay[];
  trip_profile: TripProfile;
}

const fill = (tpl: string, dest: string) => tpl.replaceAll("{dest}", dest);
const MAX_DAYS = 31;

export function buildQuickQuote(i: QuickInput): GeneratedQuote {
  const dest = i.destination.trim() || "your destination";
  const nights = Math.max(1, Math.min(365, Math.floor(i.nights) || 1));
  const travelers = Math.max(1, i.adults + i.children);
  const end = i.start_date ? addDays(i.start_date, nights) : null;
  const pkg = i.package_type ? PACKAGE_TYPES[i.package_type] : null;
  const rooms = suggestRooms(i.adults, i.children);
  const hasTransfer = i.transfer !== "none";
  const transferKind = i.transfer_type === "private" ? "private" : "shared";

  const title = i.title?.trim() || (pkg ? fill(pkg.title, dest) : `Trip to ${dest}`);
  const greeting = i.customer_first_name?.trim() ? `Dear ${i.customer_first_name.trim()},\n\n` : "";
  const intro = greeting + fill(pkg?.intro ?? "Thank you for your enquiry. Here is the trip to {dest} we prepared for you — review the details and let us know if you would like any changes.", dest);

  // ── Services (prices live on one package line so totals stay exact) ─
  const items: GeneratedItem[] = [];
  if (i.services.includes("flights")) {
    items.push({ category: "flight", title: `Return flights to ${dest}`, description: "", details: {}, quantity: travelers, unit_cost: 0, unit_price: 0 });
  }
  const hotelTitle = i.hotel_name.trim() || (i.hotel_class ? `${HOTEL_CLASSES[i.hotel_class].label} in ${dest}` : `Accommodation in ${dest}`);
  const hotelDetails: Record<string, string> = { nights: String(nights) };
  if (i.meal_plan) hotelDetails.meal_plan = i.meal_plan;
  if (i.hotel_class && ["3", "4", "5"].includes(i.hotel_class)) hotelDetails.stars = i.hotel_class;
  if (i.room_type.trim() || rooms) hotelDetails.room_type = i.room_type.trim() || rooms;
  if (i.start_date && end) {
    hotelDetails.check_in = shortDate(i.start_date);
    hotelDetails.check_out = shortDate(end);
    // Machine dates let the editor's calendar pickers open on this stay (never shown to customers).
    hotelDetails._in = i.start_date;
    hotelDetails._out = end;
  }
  items.push({ category: "hotel", title: hotelTitle, description: "", details: hotelDetails, quantity: 1, unit_cost: 0, unit_price: 0 });

  if (hasTransfer) {
    const dirLabel = i.transfer === "round_trip" ? "airport transfers (arrival & departure)" : i.transfer === "pickup" ? "airport pickup" : "airport drop-off";
    items.push({
      category: "transfer",
      title: `${transferKind === "private" ? "Private" : "Shared"} ${dirLabel}`,
      description: "",
      details: {
        pickup: i.transfer === "dropoff" ? "Hotel" : "Airport",
        dropoff: i.transfer === "dropoff" ? "Airport" : "Hotel",
        vehicle: transferKind === "private" ? "Private vehicle" : "Shared shuttle",
      },
      quantity: 1,
      unit_cost: 0,
      unit_price: 0,
    });
  }
  if (i.services.includes("insurance")) {
    items.push({ category: "insurance", title: "Travel insurance", description: "", details: {}, quantity: travelers, unit_cost: 0, unit_price: 0 });
  }

  if (i.price !== null && i.price > 0) {
    const perPerson = i.price_basis === "per_person";
    items.push({
      category: "service",
      title: pkg ? `${pkg.label} package — ${nights} night${nights > 1 ? "s" : ""}` : `Travel package — ${nights} night${nights > 1 ? "s" : ""}`,
      description: perPerson ? "Price per traveler" : "",
      details: {},
      quantity: perPerson ? travelers : 1,
      unit_cost: Math.max(0, i.cost ?? 0),
      unit_price: Math.max(0, i.price),
    });
  }

  // ── Inclusions ──
  const included: string[] = [];
  if (i.services.includes("flights")) included.push("Return flights");
  included.push(`${nights} night${nights > 1 ? "s" : ""} accommodation${i.hotel_class ? ` (${HOTEL_CLASSES[i.hotel_class].label})` : ""}`);
  if (i.meal_plan && i.meal_plan !== "RO") included.push(MEAL_PLAN_LABELS[i.meal_plan]);
  if (hasTransfer) {
    const what = i.transfer === "round_trip" ? "airport transfers (round trip)" : i.transfer === "pickup" ? "airport pickup" : "airport drop-off";
    included.push(`${transferKind === "private" ? "Private" : "Shared"} ${what}`);
  }
  if (i.services.includes("excursions")) included.push("Excursions as listed in the itinerary");
  if (i.services.includes("insurance")) included.push("Travel insurance");
  if (i.services.includes("visa")) included.push("Visa assistance");
  if (i.services.includes("car")) included.push("Car rental");

  const excluded: string[] = [];
  if (!i.services.includes("flights")) excluded.push("International flights");
  if (!hasTransfer) excluded.push("Airport transfers");
  if (!i.services.includes("insurance")) excluded.push("Travel insurance");
  if (i.meal_plan !== "AI" && i.meal_plan !== "FB") excluded.push("Meals not mentioned above");
  excluded.push("Personal expenses");

  // ── Itinerary skeleton ──
  const dayCount = Math.min(nights + 1, MAX_DAYS);
  const days: GeneratedDay[] = [];
  for (let d = 0; d < dayCount; d++) {
    const first = d === 0;
    const last = d === dayCount - 1;
    if (first) {
      days.push({
        title: `Arrival in ${dest}`,
        location: dest,
        description: i.transfer === "round_trip" || i.transfer === "pickup"
          ? `Welcome to ${dest}! You will be met at the airport and transferred to your hotel.`
          : `Welcome to ${dest}! Check in at your hotel and settle in.`,
        accommodation: hotelTitle,
        transport: i.transfer === "round_trip" || i.transfer === "pickup" ? `${transferKind === "private" ? "Private" : "Shared"} airport transfer` : "",
        activities: [],
      });
    } else if (last) {
      days.push({
        title: `Departure from ${dest}`,
        location: dest,
        description: i.transfer === "round_trip" || i.transfer === "dropoff"
          ? "Check out and transfer to the airport for your flight home."
          : "Check out of your hotel. Have a safe journey home!",
        accommodation: "",
        transport: i.transfer === "round_trip" || i.transfer === "dropoff" ? `${transferKind === "private" ? "Private" : "Shared"} airport transfer` : "",
        activities: [],
      });
    } else {
      days.push({
        title: `Day at leisure in ${dest}`,
        location: dest,
        description: "Enjoy the day at your own pace. Ask us about optional excursions and experiences.",
        accommodation: hotelTitle,
        transport: "",
        activities: [],
      });
    }
  }

  return {
    title: title.slice(0, 200),
    destination: i.destination.trim(),
    start_date: i.start_date,
    end_date: end,
    intro,
    included,
    excluded,
    items,
    days,
    trip_profile: {
      nights,
      traveler_type: travelerTypeFor(i.adults, i.children),
      ...(i.package_type ? { package_type: i.package_type } : {}),
      ...(i.hotel_class ? { hotel_class: i.hotel_class } : {}),
      ...(i.meal_plan ? { meal_plan: i.meal_plan } : {}),
      transfer: i.transfer,
      ...(hasTransfer ? { transfer_type: i.transfer_type } : {}),
      ...(rooms ? { rooms: rooms.slice(0, 120) } : {}),
    },
  };
}
