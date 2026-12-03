import { z } from "zod";
import { CURRENCY_CODES } from "@/lib/currency";
import { tripProfileSchema } from "@/lib/trip-profile-schema";

const optText = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null));

const url = z
  .string()
  .max(2000)
  .optional()
  .nullable()
  .transform((v) => (v && v.trim() ? v.trim() : null))
  .refine((v) => v === null || /^https?:\/\//i.test(v), "Must be an http(s) URL");

const date = z
  .string()
  .optional()
  .nullable()
  .transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null));

const money = z.coerce.number().min(0).max(100_000_000);

export const itemSchema = z.object({
  category: z.enum(["flight", "hotel", "transfer", "activity", "insurance", "service", "other"]),
  title: z.string().trim().min(1, "Every service needs a title").max(200),
  description: optText(2000),
  details: z
    .record(z.string().max(60), z.string().max(300))
    .refine((d) => Object.keys(d).length <= 40, "Too many service details")
    .default({}),
  image_url: url,
  quantity: z.coerce.number().min(0).max(10_000),
  unit_cost: money,
  unit_price: money,
});

export const daySchema = z.object({
  title: z.string().trim().max(200).default(""),
  location: optText(200),
  description: optText(5000),
  image_url: url,
  accommodation: optText(200),
  transport: optText(200),
  activities: z.array(z.string().trim().max(200)).max(30).default([]),
});

export const quoteSchema = z
  .object({
    id: z.guid().optional().nullable(),
    /** Content revision the editor started from; a mismatch means someone else saved first. */
    expected_revision: z.number().int().min(0).optional().nullable(),
    customer_id: z.guid().optional().nullable(),
    new_customer: z
      .object({
        full_name: z.string().trim().max(160),
        email: z.string().trim().max(200).optional().nullable(),
        phone: z.string().trim().max(50).optional().nullable(),
        country: z.string().trim().max(80).optional().nullable(),
      })
      .optional()
      .nullable(),
    title: z.string().trim().min(1, "Give the quotation a title").max(200),
    destination: z.string().trim().max(200).default(""),
    start_date: date,
    end_date: date,
    adults: z.coerce.number().int().min(0).max(500),
    children: z.coerce.number().int().min(0).max(500),
    currency: z.enum(CURRENCY_CODES),
    cover_image_url: url,
    intro: optText(5000),
    included: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
    excluded: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
    cancellation_policy: optText(5000),
    payment_terms: optText(5000),
    terms: optText(10000),
    notes_internal: optText(5000),
    notes_customer: optText(5000),
    show_item_prices: z.boolean().default(false),
    valid_until: date,
    discount_type: z.enum(["amount", "percent"]),
    discount_value: money,
    tax_rate: z.coerce.number().min(0).max(100),
    items: z.array(itemSchema).max(200),
    days: z.array(daySchema).max(120),
    trip_profile: tripProfileSchema,
  })
  .refine((q) => !q.start_date || !q.end_date || q.end_date >= q.start_date, {
    message: "Return date must be after the departure date",
    path: ["end_date"],
  })
  .refine((q) => q.adults + q.children > 0, { message: "Add at least one traveler", path: ["adults"] });

export type QuoteInput = z.input<typeof quoteSchema>;
export type QuoteData = z.output<typeof quoteSchema>;

export const customerSchema = z.object({
  id: z.guid().optional().nullable(),
  full_name: z.string().trim().min(1, "Name is required").max(160),
  email: z
    .string()
    .trim()
    .max(200)
    .optional()
    .nullable()
    .transform((v) => v || null)
    .refine((v) => v === null || z.string().email().safeParse(v).success, "Invalid email"),
  phone: optText(50),
  country: optText(80),
  notes: optText(5000),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex color like #1d4ed8");

export const brandingSchema = z.object({
  name: z.string().trim().min(1).max(120),
  logo_url: url,
  brand_color: hex,
  accent_color: hex,
  email: optText(200),
  phone: optText(50),
  whatsapp: optText(50),
  website: url,
  address: optText(500),
  social: z.object({
    instagram: url,
    facebook: url,
    linkedin: url,
    tiktok: url,
  }),
  default_currency: z.enum(CURRENCY_CODES),
  quote_language: z.enum(["en", "ar", "he"]),
  quote_template: z.enum(["classic", "editorial", "minimal"]),
  default_terms: optText(10000),
  default_payment_terms: optText(5000),
  default_cancellation_policy: optText(5000),
  default_tax_rate: z.coerce.number().min(0).max(100),
  default_markup: z.coerce.number().min(0).max(1000),
  default_valid_days: z.coerce.number().int().min(1, "Validity must be at least 1 day").max(365).optional(),
  min_margin: z.coerce.number().min(0).max(100).optional(),
  default_show_item_prices: z.boolean().optional(),
  quote_prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{1,6}$/, "Prefix: 1–6 letters or digits, e.g. HJ")
    .optional(),
  custom_domain: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .optional()
    .nullable()
    .transform((v) => v || null)
    .refine((v) => v === null || /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v), "Enter a domain like quotes.youragency.com"),
});

export const ticketSchema = z.object({
  subject: z.string().trim().min(3, "Subject is too short").max(200),
  message: z.string().trim().min(5, "Please describe the issue").max(5000),
});

export function firstError(err: z.ZodError) {
  const i = err.issues[0];
  return i ? i.message : "Invalid input";
}
