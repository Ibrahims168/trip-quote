import { z } from "zod";
import type { QuoteOutline } from "./review-rules";

/** Validates a quotation outline sent by the editor (for review / Copilot context). */
const s = (max: number) => z.string().default("").transform((v) => v.slice(0, max)); // request size is capped by readJson
const d = z.string().nullable().default(null).transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null));
const n = (max: number) => z.coerce.number().min(0).max(max).catch(0);

export const outlineSchema = z.object({
  title: s(200),
  destination: s(200),
  start_date: d,
  end_date: d,
  adults: n(500),
  children: n(500),
  currency: s(3),
  has_customer: z.boolean().default(false),
  valid_until: d,
  intro: s(5000),
  included: z.array(z.string().max(300)).max(50).default([]),
  excluded: z.array(z.string().max(300)).max(50).default([]),
  cancellation_policy: s(5000),
  payment_terms: s(5000),
  discount_type: z.enum(["amount", "percent"]).default("amount"),
  discount_value: n(100_000_000),
  tax_rate: n(100),
  trip_profile: z.object({
    nights: z.coerce.number().int().min(1).max(365).optional().catch(undefined),
    transfer: z.string().max(20).optional(),
    meal_plan: z.string().max(4).optional(),
    hotel_class: z.string().max(20).optional(),
    package_type: z.string().max(20).optional(),
  }).default({}),
  items: z.array(z.object({
    category: z.enum(["flight", "hotel", "transfer", "activity", "insurance", "service", "other"]),
    title: s(200),
    description: s(2000),
    details: z.record(z.string().max(60), z.string().max(300)).default({}),
    quantity: n(10_000),
    unit_cost: n(100_000_000),
    unit_price: n(100_000_000),
  })).max(200).default([]),
  days: z.array(z.object({
    title: s(200),
    location: s(200),
    description: s(5000),
    accommodation: s(200),
    transport: s(200),
    activities: z.array(z.string().max(200)).max(30).default([]),
  })).max(120).default([]),
}) satisfies z.ZodType<QuoteOutline, unknown>;

/** Compact, customer-PII-free text rendering for prompts. Supplier costs only when `costs` is true. */
export function outlineToText(q: QuoteOutline, costs = false): string {
  const lines = [
    `Title: ${q.title || "(none)"}`,
    `Destination: ${q.destination || "(none)"}`,
    `Dates: ${q.start_date ?? "?"} → ${q.end_date ?? "?"}`,
    `Travelers: ${q.adults} adults, ${q.children} children`,
    `Currency: ${q.currency}`,
    `Valid until: ${q.valid_until ?? "(none)"}`,
    `Trip style: ${Object.entries(q.trip_profile).map(([k, v]) => `${k}=${v}`).join(", ") || "(none)"}`,
    "Services:",
    ...(q.items.length ? q.items.map((i, idx) => `  ${idx + 1}. [${i.category}] ${i.title || "(untitled)"} · qty ${i.quantity} · price ${i.unit_price}${costs ? ` · cost ${i.unit_cost}` : ""}${Object.keys(i.details).length ? ` · ${Object.entries(i.details).map(([k, v]) => `${k}: ${v}`).join("; ")}` : ""}`) : ["  (none)"]),
    "Itinerary:",
    ...(q.days.length ? q.days.map((d, idx) => `  Day ${idx + 1}: ${d.title}${d.location ? ` (${d.location})` : ""}${d.description ? ` — ${d.description.slice(0, 240)}` : ""}`) : ["  (none)"]),
    `Included: ${q.included.join("; ") || "(none)"}`,
    `Not included: ${q.excluded.join("; ") || "(none)"}`,
    `Intro: ${q.intro.slice(0, 600) || "(none)"}`,
    `Cancellation policy: ${q.cancellation_policy ? "present" : "(none)"} · Payment terms: ${q.payment_terms ? "present" : "(none)"}`,
  ];
  return lines.join("\n");
}
