import { z } from "zod";
import type { TripProfile } from "@/lib/trip-profile";

/**
 * Server-side validation for quotes.trip_profile. Kept apart from
 * lib/trip-profile so browser bundles that only need labels and helpers
 * don't ship the validation library.
 */
export const tripProfileSchema = z
  .object({
    nights: z.coerce.number().int().min(1).max(365).optional(),
    traveler_type: z.enum(["solo", "couple", "family", "group", "custom"]).optional(),
    package_type: z.enum(["honeymoon", "family", "luxury", "budget", "adventure", "business", "city_break", "all_inclusive"]).optional(),
    hotel_class: z.enum(["3", "4", "5", "boutique", "resort", "apartment"]).optional(),
    meal_plan: z.enum(["RO", "BB", "HB", "FB", "AI"]).optional(),
    transfer: z.enum(["round_trip", "pickup", "dropoff", "none"]).optional(),
    transfer_type: z.enum(["private", "shared"]).optional(),
    rooms: z.string().trim().max(120).optional(),
  })
  .strip()
  .default({});

// Compile-time guard: the schema's output must stay identical to TripProfile.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const _check: Same<z.output<typeof tripProfileSchema>, TripProfile> = true;
void _check;
