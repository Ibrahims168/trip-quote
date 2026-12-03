import { z } from "zod";

/**
 * Structured outputs for TripQuote AI.
 *
 * Every schema is both the instruction to the provider (converted to strict
 * JSON Schema) and the validator for its answer. Unknown values are `null`,
 * never guessed; long text is trimmed instead of rejected so a slightly
 * verbose answer still works. Nothing here carries a selling price — prices
 * only ever come from the agent or from a supplier document.
 */
const txt = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
const ntxt = (max: number) => z.string().nullable().transform((s) => (s && s.trim() ? s.trim().slice(0, max) : null));
const list = <T extends z.ZodType>(item: T, max: number) => z.array(item).transform((a) => a.slice(0, max));
const isoDate = z.string().nullable().transform((s) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s.trim()) ? s.trim() : null));
const count = z.number().nullable().transform((n) => (n === null || !Number.isFinite(n) || n < 0 ? null : Math.min(500, Math.round(n))));
const money = z.number().nullable().transform((n) => (n === null || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100) / 100));

export const CATEGORY = z.enum(["flight", "hotel", "transfer", "activity", "insurance", "service", "other"]);
const detail = z.object({ key: txt(40), value: txt(300) });

export const TRIP_PROFILE_WIRE = z.object({
  package_type: z.enum(["honeymoon", "family", "luxury", "budget", "adventure", "business", "city_break", "all_inclusive"]).nullable(),
  hotel_class: z.enum(["3", "4", "5", "boutique", "resort", "apartment"]).nullable(),
  meal_plan: z.enum(["RO", "BB", "HB", "FB", "AI"]).nullable(),
  transfer: z.enum(["round_trip", "pickup", "dropoff", "none"]).nullable(),
  transfer_type: z.enum(["private", "shared"]).nullable(),
});

// ── Quotation builder ────────────────────────────────────────────────
export const DRAFT_FIELDS = ["title", "destination", "start_date", "end_date", "nights", "adults", "children", "budget", "trip_profile"] as const;

export const quoteDraftSchema = z.object({
  title: txt(200),
  destination: txt(200),
  start_date: isoDate,
  end_date: isoDate,
  nights: count,
  adults: count,
  children: count,
  children_ages: list(z.number().transform((n) => Math.max(0, Math.min(17, Math.round(n)))), 12),
  budget_amount: money,
  budget_currency: ntxt(3),
  budget_per_person: z.boolean().nullable(),
  trip_profile: TRIP_PROFILE_WIRE,
  services: list(z.object({
    category: CATEGORY,
    title: txt(200),
    description: txt(600),
    details: list(detail, 12),
    quantity: count,
    origin: z.enum(["requested", "suggested"]),
  }), 30),
  special_requirements: list(txt(300), 15),
  included: list(txt(200), 20),
  intro: txt(1500),
  missing: list(z.object({ field: txt(60), question: txt(300) }), 15),
  assumptions: list(txt(300), 10),
  uncertain_fields: list(z.enum(DRAFT_FIELDS), DRAFT_FIELDS.length),
});
export type QuoteDraft = z.output<typeof quoteDraftSchema>;

// ── Smart import ─────────────────────────────────────────────────────
export const importSchema = z.object({
  document_types: list(z.enum(["flight_confirmation", "hotel_reservation", "supplier_offer", "travel_package", "transfer_voucher", "activity_booking", "insurance", "invoice", "other"]), 10),
  summary: txt(600),
  trip: z.object({
    destination: ntxt(200),
    start_date: isoDate,
    end_date: isoDate,
    adults: count,
    children: count,
  }),
  currency: ntxt(3),
  services: list(z.object({
    category: CATEGORY,
    title: txt(200),
    description: txt(600),
    details: list(detail, 14),
    quantity: count,
    supplier_price: money,
    price_is_total: z.boolean().nullable(),
    confirmation_ref: ntxt(60),
    source_file: z.number().transform((n) => Math.max(0, Math.round(n))),
    confidence: z.enum(["high", "medium", "low"]),
    uncertain_fields: list(txt(40), 10),
    evidence: txt(240),
  }), 40),
  missing: list(txt(300), 15),
  warnings: list(txt(300), 10),
  instructions_detected: z.boolean(),
});
export type ImportResult = z.output<typeof importSchema>;

// ── Itinerary ────────────────────────────────────────────────────────
export const itineraryDaySchema = z.object({
  title: txt(200),
  location: txt(200),
  description: txt(2000),
  accommodation: txt(200),
  transport: txt(200),
  activities: list(txt(200), 8),
});
export const itinerarySchema = z.object({ days: list(itineraryDaySchema, 30) });
export type AiDay = z.output<typeof itineraryDaySchema>;

// ── Review ───────────────────────────────────────────────────────────
export const aiReviewSchema = z.object({
  findings: list(z.object({
    severity: z.enum(["warning", "suggestion"]),
    area: z.enum(["dates", "travelers", "services", "pricing", "itinerary", "content", "terms"]),
    title: txt(140),
    detail: txt(500),
  }), 10),
  summary: txt(400),
});
export type AiReview = z.output<typeof aiReviewSchema>;
