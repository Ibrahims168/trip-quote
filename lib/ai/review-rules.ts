import { calculateQuote } from "@/lib/pricing";

/**
 * Deterministic quotation checks. These are application rules, not AI:
 * they run instantly, never guess, and every number comes from the pricing
 * engine. The AI review (optional) only adds qualitative suggestions on top.
 */
export interface OutlineItem {
  category: string;
  title: string;
  description: string;
  details: Record<string, string>;
  quantity: number;
  unit_cost: number;
  unit_price: number;
}

export interface QuoteOutline {
  title: string;
  destination: string;
  start_date: string | null;
  end_date: string | null;
  adults: number;
  children: number;
  currency: string;
  has_customer: boolean;
  valid_until: string | null;
  intro: string;
  included: string[];
  excluded: string[];
  cancellation_policy: string;
  payment_terms: string;
  discount_type: "amount" | "percent";
  discount_value: number;
  tax_rate: number;
  trip_profile: { nights?: number; transfer?: string; meal_plan?: string; hotel_class?: string; package_type?: string };
  items: OutlineItem[];
  days: { title: string; location: string; description: string; accommodation: string; transport: string; activities: string[] }[];
}

export type ReviewFix =
  | { type: "add_item"; category: "transfer" | "insurance"; title: string; quantity: number }
  | { type: "set_quantity"; index: number; quantity: number }
  | { type: "set_valid_until"; date: string };

export interface ReviewFinding {
  id: string;
  severity: "error" | "warning" | "suggestion";
  area: "customer" | "dates" | "travelers" | "services" | "pricing" | "itinerary" | "content" | "terms";
  title: string;
  detail: string;
  fix?: ReviewFix & { label: string };
  source: "rules" | "ai";
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const nightsBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const num = (s: string | undefined) => {
  const n = Number(String(s ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const names = (xs: { title: string }[]) => xs.slice(0, 3).map((x) => `“${x.title || "Untitled"}”`).join(", ") + (xs.length > 3 ? ` and ${xs.length - 3} more` : "");

export function reviewQuote(q: QuoteOutline, opts: { today?: string; minMargin?: number } = {}): ReviewFinding[] {
  const today = opts.today ?? iso(new Date());
  const out: ReviewFinding[] = [];
  const add = (f: Omit<ReviewFinding, "source">) => out.push({ ...f, source: "rules" });
  const travelers = Math.max(0, q.adults) + Math.max(0, q.children);
  const nights = q.start_date && q.end_date ? nightsBetween(q.start_date, q.end_date) : q.trip_profile.nights ?? null;
  const items = q.items.map((it, index) => ({ ...it, index }));
  const of = (c: string) => items.filter((i) => i.category === c);
  const flights = of("flight"), hotels = of("hotel"), transfers = of("transfer");

  // Basics
  if (!q.title.trim()) add({ id: "no-title", severity: "error", area: "content", title: "The quotation has no title", detail: "Customers see the title first — e.g. “Bali Honeymoon Escape”." });
  if (!q.destination.trim()) add({ id: "no-destination", severity: "warning", area: "content", title: "No destination", detail: "Add the destination so the customer page and itinerary make sense." });
  if (!q.has_customer) add({ id: "no-customer", severity: "warning", area: "customer", title: "No customer selected", detail: "Choose or create the customer before sending, so replies and follow-ups are tracked." });
  if (travelers === 0) add({ id: "no-travelers", severity: "error", area: "travelers", title: "No travelers", detail: "Set the number of adults and children." });

  // Dates
  if (!q.start_date || !q.end_date) add({ id: "no-dates", severity: "warning", area: "dates", title: "Travel dates are incomplete", detail: "Add both the arrival and departure dates." });
  if (q.start_date && q.end_date && q.end_date < q.start_date) add({ id: "dates-reversed", severity: "error", area: "dates", title: "Departure is before arrival", detail: `Arrival ${q.start_date}, departure ${q.end_date}.` });
  if (q.start_date && q.start_date < today) add({ id: "start-past", severity: "warning", area: "dates", title: "The trip starts in the past", detail: `Arrival date ${q.start_date} has already passed.` });
  const in14 = iso(new Date(Date.parse(`${today}T00:00:00Z`) + 14 * DAY));
  if (!q.valid_until) add({ id: "no-validity", severity: "suggestion", area: "terms", title: "No expiry date", detail: "A validity date encourages a decision and protects you from price changes.", fix: { type: "set_valid_until", date: in14, label: "Valid for 14 days" } });
  else if (q.valid_until < today) add({ id: "expired", severity: "warning", area: "terms", title: "This quotation has expired", detail: `It was valid until ${q.valid_until}.`, fix: { type: "set_valid_until", date: in14, label: "Extend 14 days" } });
  else if (q.start_date && q.valid_until > q.start_date) add({ id: "validity-after-start", severity: "suggestion", area: "terms", title: "Valid until is after the arrival date", detail: "The offer stays open past the start of the trip — consider an earlier date." });

  // Services
  if (!items.length) add({ id: "no-services", severity: "error", area: "services", title: "No services yet", detail: "Add flights, hotels, transfers or activities before sending." });
  const untitled = items.filter((i) => !i.title.trim());
  if (untitled.length) add({ id: "untitled-services", severity: "error", area: "services", title: `${untitled.length} service${untitled.length > 1 ? "s have" : " has"} no name`, detail: "Every service needs a title the customer can understand." });
  const unpriced = items.filter((i) => i.title.trim() && i.quantity > 0 && i.unit_price <= 0);
  if (unpriced.length) add({ id: "unpriced", severity: "warning", area: "pricing", title: `${unpriced.length} service${unpriced.length > 1 ? "s have" : " has"} no selling price`, detail: `${names(unpriced)} ${unpriced.length > 1 ? "are" : "is"} included at 0.` });
  const below = items.filter((i) => i.unit_cost > 0 && i.unit_price > 0 && i.unit_price < i.unit_cost);
  if (below.length) add({ id: "below-cost", severity: "error", area: "pricing", title: "Selling below supplier cost", detail: `${names(below)} ${below.length > 1 ? "are" : "is"} priced under cost.` });

  // Travelers vs per-person services
  if (travelers > 0) {
    for (const f of flights) {
      if (f.quantity > 1 && f.quantity !== travelers) add({ id: `flight-qty-${f.index}`, severity: "warning", area: "travelers", title: "Flight seats don't match travelers", detail: `${names([f])} has ${f.quantity} seats for ${travelers} traveler${travelers > 1 ? "s" : ""}.`, fix: { type: "set_quantity", index: f.index, quantity: travelers, label: `Set to ${travelers}` } });
      else if (f.quantity === 1 && travelers > 1 && f.unit_price > 0) add({ id: `flight-qty-${f.index}`, severity: "suggestion", area: "travelers", title: "Check the flight price covers everyone", detail: `${names([f])} is quantity 1 for ${travelers} travelers. If the price is per person, set the quantity to ${travelers}.`, fix: { type: "set_quantity", index: f.index, quantity: travelers, label: `Set to ${travelers}` } });
    }
    for (const ins of of("insurance")) {
      if (ins.quantity > 1 && ins.quantity !== travelers) add({ id: `ins-qty-${ins.index}`, severity: "warning", area: "travelers", title: "Insurance doesn't cover every traveler", detail: `${names([ins])} covers ${ins.quantity} of ${travelers} travelers.`, fix: { type: "set_quantity", index: ins.index, quantity: travelers, label: `Set to ${travelers}` } });
    }
  }

  // Hotel nights vs trip length
  if (nights && nights > 0 && hotels.length) {
    const stated = hotels.map((h) => num(h.details.nights));
    if (stated.every((n) => n !== null)) {
      const total = (stated as number[]).reduce((a, b) => a + b, 0);
      if (total !== nights) add({ id: "hotel-nights", severity: "warning", area: "dates", title: "Hotel nights don't match the trip", detail: `Hotels cover ${total} night${total === 1 ? "" : "s"}, the trip is ${nights} night${nights === 1 ? "" : "s"}.` });
    }
  }

  // Transfers
  const wantsTransfer = q.trip_profile.transfer && q.trip_profile.transfer !== "none";
  if (!transfers.length && wantsTransfer) add({ id: "transfer-promised", severity: "warning", area: "services", title: "Transfers are promised but not priced", detail: "Trip style includes transfers, but there's no transfer service.", fix: { type: "add_item", category: "transfer", title: q.trip_profile.transfer === "round_trip" ? "Airport transfers (round trip)" : "Airport transfer", quantity: 1, label: "Add transfer" } });
  else if (!transfers.length && flights.length && hotels.length && q.trip_profile.transfer !== "none") add({ id: "missing-transfer", severity: "warning", area: "services", title: "No airport transfer", detail: "There are flights and a hotel but no way to get between them. Add a transfer, or set Transfers to “None” in Trip style.", fix: { type: "add_item", category: "transfer", title: "Airport transfers (round trip)", quantity: 1, label: "Add transfer" } });

  // Meal plan consistency
  if (q.trip_profile.meal_plan) {
    const clash = hotels.filter((h) => h.details.meal_plan && h.details.meal_plan !== q.trip_profile.meal_plan);
    if (clash.length) add({ id: "meal-plan", severity: "suggestion", area: "services", title: "Meal plan differs from Trip style", detail: `${names(clash)} uses ${clash[0]!.details.meal_plan}; Trip style says ${q.trip_profile.meal_plan}.` });
  }
  if (items.length && flights.length && !of("insurance").length) add({ id: "no-insurance", severity: "suggestion", area: "services", title: "No travel insurance", detail: "Offering insurance protects the customer and adds revenue.", fix: { type: "add_item", category: "insurance", title: "Travel insurance", quantity: Math.max(1, travelers), label: "Add insurance" } });

  // Pricing totals (deterministic engine)
  const totals = calculateQuote({ items: q.items, discount_type: q.discount_type, discount_value: q.discount_value, tax_rate: q.tax_rate, adults: q.adults, children: q.children });
  if (totals.subtotal > 0 && totals.discount_amount >= totals.subtotal) add({ id: "discount-all", severity: "warning", area: "pricing", title: "The discount wipes out the total", detail: "The discount is equal to or larger than the subtotal." });
  else if (q.discount_type === "percent" && q.discount_value > 30) add({ id: "big-discount", severity: "suggestion", area: "pricing", title: `A ${q.discount_value}% discount is unusually high`, detail: "Double-check this is intended." });
  if (opts.minMargin !== undefined && totals.total_cost > 0 && totals.profit >= 0 && totals.margin_pct < opts.minMargin) add({ id: "low-margin", severity: "warning", area: "pricing", title: "Margin is below your minimum", detail: `Margin is ${totals.margin_pct.toFixed(1)}%; your minimum is ${opts.minMargin}%.` });

  // Itinerary
  if (nights && nights >= 2 && !q.days.length) add({ id: "no-itinerary", severity: "suggestion", area: "itinerary", title: "No day-by-day itinerary", detail: "A short itinerary helps the customer picture the trip." });
  else if (nights && q.days.length && q.days.length !== nights + 1 && q.days.length !== nights) add({ id: "itinerary-length", severity: "suggestion", area: "itinerary", title: "Itinerary length doesn't match the trip", detail: `${q.days.length} itinerary day${q.days.length === 1 ? "" : "s"} for a ${nights}-night trip.` });
  const blankDays = q.days.filter((d) => !d.title.trim() && !d.description.trim());
  if (blankDays.length) add({ id: "blank-days", severity: "warning", area: "itinerary", title: `${blankDays.length} empty itinerary day${blankDays.length > 1 ? "s" : ""}`, detail: "Fill them in or remove them before sending." });

  // Content & terms
  if (!q.intro.trim()) add({ id: "no-intro", severity: "suggestion", area: "content", title: "No introduction", detail: "A short personal welcome makes the proposal feel tailored." });
  if (!q.included.length) add({ id: "no-included", severity: "suggestion", area: "terms", title: "“Included” is empty", detail: "List what the price covers so there are no surprises." });
  if (!q.cancellation_policy.trim()) add({ id: "no-cancellation", severity: "warning", area: "terms", title: "No cancellation policy", detail: "Add one (or insert your standard policy from the library)." });
  if (!q.payment_terms.trim()) add({ id: "no-payment-terms", severity: "suggestion", area: "terms", title: "No payment terms", detail: "Tell the customer how and when to pay." });

  const rank = { error: 0, warning: 1, suggestion: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function reviewVerdict(findings: ReviewFinding[]) {
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return { errors, warnings, suggestions: findings.length - errors - warnings, ready: errors === 0 && warnings === 0 };
}
