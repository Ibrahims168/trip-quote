import type { LucideIcon } from "lucide-react";
import { BedDouble, Car, Compass, Plane, ShieldCheck, Sparkles, Package } from "lucide-react";
import { CABIN_CLASSES, ROOM_TYPES, VEHICLES } from "./service-details";

export type ItemCategory = "flight" | "hotel" | "transfer" | "activity" | "insurance" | "service" | "other";
export type QuoteStatus = "draft" | "sent" | "viewed" | "accepted" | "rejected" | "expired";

/**
 * How a detail is edited. Values are always stored as readable text; picker
 * kinds also keep machine values in "_" keys (see lib/service-details.ts).
 */
export type DetailKind = "text" | "select" | "choice" | "datetime" | "date" | "check_in" | "check_out" | "nights" | "stars" | "baggage";

export interface DetailField {
  key: string;
  label: string;
  placeholder?: string;
  kind?: DetailKind;
  /** select: fixed codes. */
  options?: { value: string; label: string }[];
  /** choice: suggested values plus “Custom…”. */
  choices?: readonly string[];
  /** Wider field in the details grid. */
  wide?: boolean;
}

export const MEAL_PLANS = [
  { value: "RO", label: "Room only" },
  { value: "BB", label: "Bed & breakfast" },
  { value: "HB", label: "Half board" },
  { value: "FB", label: "Full board" },
  { value: "AI", label: "All-inclusive" },
  { value: "UAI", label: "Ultra all-inclusive" },
];

export const CATEGORIES: Record<ItemCategory, { label: string; plural: string; icon: LucideIcon; fields: DetailField[] }> = {
  flight: {
    label: "Flight", plural: "Flights", icon: Plane,
    fields: [
      { key: "airline", label: "Airline", placeholder: "Emirates" },
      { key: "flight_number", label: "Flight no.", placeholder: "EK18 / EK17" },
      { key: "route", label: "Route", placeholder: "LHR → DXB" },
      { key: "cabin", label: "Cabin class", kind: "choice", choices: CABIN_CLASSES },
      { key: "departure", label: "Departure", kind: "datetime", wide: true },
      { key: "arrival", label: "Arrival", kind: "datetime", wide: true },
      { key: "baggage", label: "Baggage", kind: "baggage", wide: true },
    ],
  },
  hotel: {
    label: "Hotel", plural: "Hotels", icon: BedDouble,
    fields: [
      { key: "check_in", label: "Check-in", kind: "check_in" },
      { key: "check_out", label: "Check-out", kind: "check_out" },
      { key: "nights", label: "Nights", kind: "nights" },
      { key: "stars", label: "Hotel stars", kind: "stars" },
      { key: "room_type", label: "Room type", kind: "choice", choices: ROOM_TYPES },
      { key: "meal_plan", label: "Meal plan", kind: "select", options: MEAL_PLANS },
    ],
  },
  transfer: {
    label: "Transfer", plural: "Transfers", icon: Car,
    fields: [
      { key: "pickup", label: "Pick-up", placeholder: "Airport" },
      { key: "dropoff", label: "Drop-off", placeholder: "Hotel" },
      { key: "date", label: "Pick-up time", kind: "datetime", wide: true },
      { key: "vehicle", label: "Vehicle", kind: "choice", choices: VEHICLES },
    ],
  },
  activity: {
    label: "Activity", plural: "Activities & excursions", icon: Compass,
    fields: [
      { key: "date", label: "Date & time", kind: "datetime", wide: true },
      { key: "duration", label: "Duration", placeholder: "4 hours" },
    ],
  },
  insurance: {
    label: "Insurance", plural: "Travel insurance", icon: ShieldCheck,
    fields: [
      { key: "provider", label: "Provider", placeholder: "Allianz" },
      { key: "coverage", label: "Coverage", placeholder: "Medical up to $1M" },
    ],
  },
  service: { label: "Service", plural: "Additional services", icon: Sparkles, fields: [] },
  other: { label: "Other", plural: "Other", icon: Package, fields: [] },
};

export const CATEGORY_ORDER: ItemCategory[] = ["flight", "hotel", "transfer", "activity", "insurance", "service", "other"];

export const STATUS_META: Record<QuoteStatus, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  sent: { label: "Sent", tone: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
  viewed: { label: "Viewed", tone: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  accepted: { label: "Accepted", tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  rejected: { label: "Rejected", tone: "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300" },
  expired: { label: "Expired", tone: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
};
