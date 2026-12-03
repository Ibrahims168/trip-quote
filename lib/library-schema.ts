import { z } from "zod";
import { LIBRARY_KINDS, LIBRARY_ORDER, type LibraryKind } from "@/lib/library";
import { tripProfileSchema } from "@/lib/trip-profile-schema";

const s = (max: number) => z.string().trim().max(max).optional().default("");
const money = z.coerce.number().min(0).max(100_000_000).optional().default(0);
const httpUrl = z
  .string()
  .max(2000)
  .nullable()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : null))
  .refine((v) => v === null || /^https?:\/\//i.test(v), "Images must be an http(s) link");

const serviceData = z.object({
  category: z.enum(["flight", "hotel", "transfer", "activity", "insurance", "service", "other"]),
  description: s(2000),
  details: z.record(z.string().max(60), z.string().max(300)).default({}),
  image_url: httpUrl,
  unit_cost: money,
  unit_price: money,
  per_person: z.boolean().optional().default(false),
});
const textData = z.object({ text: z.string().trim().min(1, "Add the text").max(10000) });
const destinationData = z.object({ destination: s(200), cover_image_url: httpUrl, intro: s(5000) });
const supplierData = z.object({ contact: s(160), email: s(200), phone: s(60), notes: s(2000) });
const packageData = z.object({
  destination: s(200),
  intro: s(5000),
  included: z.array(z.string().max(300)).max(50).default([]),
  excluded: z.array(z.string().max(300)).max(50).default([]),
  trip_profile: tripProfileSchema,
  items: z.array(serviceData.extend({ title: z.string().trim().min(1).max(200), quantity: z.coerce.number().min(0).max(10000) })).max(100).default([]),
  days: z
    .array(z.object({ title: s(200), location: s(200), description: s(5000), accommodation: s(200), transport: s(200), activities: z.array(z.string().max(200)).max(30).default([]) }))
    .max(60)
    .default([]),
});

const DATA_SCHEMAS = { service: serviceData, text: textData, destination: destinationData, supplier: supplierData, package: packageData } as const;
export type ServiceData = z.infer<typeof serviceData>;
export type PackageData = z.infer<typeof packageData>;

export const libraryItemSchema = z
  .object({
    id: z.guid().optional().nullable(),
    kind: z.enum(LIBRARY_ORDER as [LibraryKind, ...LibraryKind[]]),
    title: z.string().trim().min(1, "Give it a name").max(200),
    summary: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
    favorite: z.boolean().optional().default(false),
    data: z.record(z.string(), z.unknown()),
  })
  .transform((v, ctx) => {
    const shape = LIBRARY_KINDS[v.kind].shape;
    const parsed = DATA_SCHEMAS[shape].safeParse(v.data);
    if (!parsed.success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: parsed.error.issues[0]?.message ?? "Invalid data" });
      return z.NEVER;
    }
    return { ...v, data: parsed.data as Record<string, unknown> };
  });
export type LibraryItemInput = z.input<typeof libraryItemSchema>;

