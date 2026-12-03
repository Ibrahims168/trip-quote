/**
 * Fictional, isolated data for the marketing demos. Nothing here touches the
 * database or any account: quotations are built in memory with the same
 * generator and pricing engine the real product uses.
 */
import { buildQuickQuote, type QuickInput } from "@/lib/trip-profile";
import { calculateQuote, priceFromMarkup } from "@/lib/pricing";
import type { PublicQuote } from "@/lib/types";

export const IMG = {
  bangkok: "https://images.unsplash.com/photo-1528181304800-259b08848526?w=1600&q=75",
  beach: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&q=75",
  bali: "https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=1600&q=75",
  dubai: "https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1600&q=75",
  paris: "https://images.unsplash.com/photo-1499856871958-5b9627545d1a?w=1600&q=75",
  alps: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1600&q=75",
  hotel: "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=75",
  hotel2: "https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=75",
  plane: "https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1200&q=75",
};

export const DEMO_AGENCY: PublicQuote["agency"] = {
  name: "Lumen Travel Co.",
  logo_url: null,
  brand_color: "#3355d6",
  accent_color: "#0f1117",
  email: "hello@lumentravel.example",
  phone: "+44 20 0000 0000",
  whatsapp: null,
  website: "https://lumentravel.example",
  address: null,
  social: {},
  plan: "professional",
  quote_language: "en",
  quote_template: "editorial",
};

export const DEMO_CUSTOMER = "Emma Clarke";

/** Upcoming arrival date so the demo always looks current. */
export function demoStartDate(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 14));
  return d.toISOString().slice(0, 10);
}

export interface DemoTrip {
  destination: string;
  cover: string;
  nights: number;
  adults: number;
  children: number;
  package_type: QuickInput["package_type"];
  hotel_class: QuickInput["hotel_class"];
  hotel_name: string;
  meal_plan: QuickInput["meal_plan"];
  transfer: QuickInput["transfer"];
  services: QuickInput["services"];
  cost: number;
  markup: number;
  /** Optional extra line (e.g. an upgrade) added to the selling price. */
  extra?: { title: string; cost: number; price: number } | null;
  /** Display-only service lines (flights, activities…) shown on the customer page. Priced inside the package line. */
  lines?: DemoLine[];
  title?: string;
  status?: PublicQuote["quote"]["status"];
  /** Selling price entered directly (sandbox); otherwise cost + markup. */
  price?: number;
  /** Use the scripted Thailand day descriptions. */
  scripted?: boolean;
  days?: number;
}

export interface DemoLine { category: "flight" | "hotel" | "transfer" | "activity"; title: string; details: Record<string, string>; cost: number; qty: number }

/** The services an agent adds in the product demo. Costs are private and never reach the customer page. */
export const DEMO_LINES: DemoLine[] = [
  { category: "hotel", title: "Riverside Grand Bangkok", details: { room_type: "Deluxe River View", meal_plan: "BB", nights: "7" }, cost: 2180, qty: 1 },
  { category: "transfer", title: "Private airport transfers", details: { pickup: "Airport", dropoff: "Hotel", vehicle: "Private vehicle" }, cost: 220, qty: 1 },
  { category: "flight", title: "Return flights London – Bangkok", details: { route: "LHR → BKK → LHR", class: "Economy" }, cost: 620, qty: 2 },
  { category: "activity", title: "Ayutthaya day trip with private guide", details: { duration: "Full day" }, cost: 90, qty: 2 },
];
export const DEMO_COST = DEMO_LINES.reduce((t, l) => t + l.cost * l.qty, 0);

export const THAILAND: DemoTrip = {
  destination: "Bangkok, Thailand",
  cover: IMG.bangkok,
  nights: 7,
  adults: 2,
  children: 0,
  package_type: "luxury",
  hotel_class: "5",
  hotel_name: "Riverside Grand Bangkok",
  meal_plan: "BB",
  transfer: "round_trip",
  services: [],
  cost: DEMO_COST,
  markup: 20,
  title: "Thailand Luxury Escape",
  scripted: true,
  lines: DEMO_LINES.filter((l) => l.category === "flight" || l.category === "activity"),
};

/** Builds a customer-facing quotation (no costs) exactly like the product does. */
export function demoQuote(t: DemoTrip, start = demoStartDate()): { quote: PublicQuote; totals: ReturnType<typeof calculateQuote> } {
  const price = t.price ?? priceFromMarkup(t.cost, t.markup);
  const g = buildQuickQuote({
    destination: t.destination,
    start_date: start,
    nights: t.nights,
    adults: t.adults,
    children: t.children,
    package_type: t.package_type,
    hotel_class: t.hotel_class,
    hotel_name: t.hotel_name,
    room_type: "",
    meal_plan: t.meal_plan,
    transfer: t.transfer,
    transfer_type: "private",
    services: t.services,
    price,
    price_basis: "total",
    cost: t.cost,
    customer_first_name: DEMO_CUSTOMER.split(" ")[0],
    title: t.title,
  });
  const items = [...g.items];
  for (const l of t.lines ?? []) items.unshift({ category: l.category, title: l.title, description: "", details: l.details, quantity: l.qty, unit_cost: 0, unit_price: 0 });
  if (t.extra) items.push({ category: "service", title: t.extra.title, description: "", details: {}, quantity: 1, unit_cost: t.extra.cost, unit_price: t.extra.price });
  const totals = calculateQuote({ items, discount_type: "amount", discount_value: 0, tax_rate: 0, adults: t.adults, children: t.children });

  const dayImages = [t.cover, null, t.scripted ? IMG.beach : null, null];
  const sc = Boolean(t.scripted);
  return {
    totals,
    quote: {
      is_preview: false,
      quote: {
        reference: "Q-2048",
        title: g.title,
        destination: g.destination,
        start_date: g.start_date,
        end_date: g.end_date,
        adults: t.adults,
        children: t.children,
        currency: "USD",
        status: t.status ?? "viewed",
        cover_image_url: t.cover,
        intro: g.intro,
        included: g.included,
        excluded: g.excluded,
        cancellation_policy: "Free cancellation up to 30 days before departure. 50% within 30–15 days, 100% within 14 days.",
        payment_terms: "30% deposit to confirm, balance 45 days before departure.",
        terms: null,
        notes_customer: null,
        show_item_prices: false,
        valid_until: g.start_date,
        subtotal: totals.subtotal,
        discount_amount: 0,
        tax_rate: 0,
        tax_amount: 0,
        total: totals.total,
        responded_at: null,
        created_at: "",
        trip_profile: g.trip_profile,
      },
      customer: { full_name: DEMO_CUSTOMER },
      agency: DEMO_AGENCY,
      items: items
        .filter((i) => i.category !== "service" || i.title === t.extra?.title)
        .map((i) => ({ category: i.category, title: i.title, description: i.description || null, details: i.details, image_url: i.category === "hotel" ? IMG.hotel : null, quantity: i.quantity, line_total: null })),
      days: g.days.slice(0, t.days ?? 4).map((d, i) => ({
        title: sc && i === 1 ? "Temples & the Grand Palace" : sc && i === 2 ? "Ayutthaya with a private guide" : d.title,
        location: sc ? (i === 2 ? "Ayutthaya" : "Bangkok") : d.location || null,
        description: sc && i === 1 ? "A private guide takes you through Wat Pho and the Grand Palace before lunch by the river." : sc && i === 2 ? "A full day among the temple ruins of the old royal capital, returning by river boat at sunset." : d.description,
        image_url: dayImages[i] ?? null,
        accommodation: d.accommodation || null,
        transport: d.transport || null,
        activities: sc && i === 1 ? ["Wat Pho", "Grand Palace", "Long-tail boat ride"] : sc && i === 2 ? ["Wat Mahathat", "River boat to Bangkok"] : [],
      })),
    },
  };
}

export const DEMO_DASHBOARD = [
  { ref: "Q-2048", title: "Thailand Luxury Escape", customer: "Emma Clarke", total: 4584, status: "draft" as const },
  { ref: "Q-2047", title: "Dubai Family Adventure", customer: "The Okafor family", total: 6240, status: "accepted" as const },
  { ref: "Q-2046", title: "Bali Honeymoon", customer: "Lucas & Mia", total: 5310, status: "viewed" as const },
  { ref: "Q-2045", title: "Paris Long Weekend", customer: "Daniel Roy", total: 1490, status: "sent" as const },
];

export const DEMO_CUSTOMERS = [
  { name: "Emma Clarke", meta: "emma.clarke@example.com · 2 past trips", initials: "EC" },
  { name: "Emil Jansen", meta: "Added last week", initials: "EJ" },
  { name: "Daniel Roy", meta: "1 open quotation", initials: "DR" },
];

export const SUPPLIER_MESSAGE = `Hi! Confirmed for your clients:
Riverside Grand Bangkok, Deluxe River View
14–21 Mar, 2 adults, breakfast incl.
Net USD 2,180
Pvt airport transfers both ways — USD 220`;

export const PASTE_FIELDS: [string, string][] = [
  ["Hotel", "Riverside Grand Bangkok"], ["Room", "Deluxe River View"], ["Dates", "14–21 Mar · 7 nights"], ["Travelers", "2 adults"],
  ["Meals", "Breakfast included"], ["Hotel cost", "USD 2,180"], ["Transfers", "Private, both ways"], ["Transfer cost", "USD 220"],
];

export const AI_DAYS: [string, string][] = [
  ["Arrival & sunset river cruise", "Bangkok"], ["Temples & the Grand Palace", "Bangkok"], ["Ayutthaya with a private guide", "Ayutthaya"],
  ["Street-food walk in Chinatown", "Bangkok"], ["Floating markets & free afternoon", "Bangkok"], ["Thai cooking class", "Bangkok"], ["Spa & rooftop dinner", "Bangkok"], ["Departure", "Bangkok"],
];

/** Totals for the lines added so far — computed with the product's pricing engine. */
export function demoTotals(s: { lines: number; markup: number | null }) {
  const cost = DEMO_LINES.slice(0, s.lines).reduce((t, l) => t + l.cost * l.qty, 0);
  const price = s.markup !== null && cost > 0 ? priceFromMarkup(cost, s.markup) : null;
  const profit = price !== null ? price - cost : null;
  const margin = price && profit !== null ? (profit / price) * 100 : null;
  return { cost, price, profit, margin };
}
