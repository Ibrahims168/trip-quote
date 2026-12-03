/**
 * Agency library — reusable building blocks for quotations.
 * Service kinds (hotel, transfer, activity, flight) insert as quote items;
 * text kinds fill a quotation field; packages insert a whole trip.
 */
import type { LucideIcon } from "lucide-react";
import { BedDouble, Building, Car, Compass, FileText, MapPin, Package, Plane, ScrollText, ShieldAlert } from "lucide-react";
import type { ItemCategory } from "@/lib/quote-config";

export type LibraryKind = "hotel" | "destination" | "transfer" | "activity" | "flight" | "supplier" | "description" | "policy" | "terms" | "package";

export const LIBRARY_KINDS: Record<LibraryKind, { label: string; plural: string; icon: LucideIcon; shape: "service" | "text" | "destination" | "supplier" | "package"; category?: ItemCategory; hint: string }> = {
  hotel: { label: "Hotel", plural: "Hotels", icon: BedDouble, shape: "service", category: "hotel", hint: "Inserted as a hotel service with its room, meal plan and prices." },
  destination: { label: "Destination", plural: "Destinations", icon: MapPin, shape: "destination", hint: "Sets the destination, cover image and introduction." },
  transfer: { label: "Transfer", plural: "Transfers", icon: Car, shape: "service", category: "transfer", hint: "Inserted as a transfer service." },
  activity: { label: "Activity", plural: "Activities", icon: Compass, shape: "service", category: "activity", hint: "Inserted as an activity or excursion." },
  flight: { label: "Flight route", plural: "Flight routes", icon: Plane, shape: "service", category: "flight", hint: "Inserted as a flight service." },
  supplier: { label: "Supplier", plural: "Suppliers", icon: Building, shape: "supplier", hint: "Contact details — added to the internal notes, never shown to customers." },
  description: { label: "Description", plural: "Descriptions", icon: FileText, shape: "text", hint: "Inserted into the customer introduction." },
  policy: { label: "Cancellation policy", plural: "Cancellation policies", icon: ShieldAlert, shape: "text", hint: "Replaces the cancellation policy." },
  terms: { label: "Terms & conditions", plural: "Terms & conditions", icon: ScrollText, shape: "text", hint: "Replaces the terms and conditions." },
  package: { label: "Package", plural: "Packages", icon: Package, shape: "package", hint: "Inserts services, itinerary days and inclusions. Save one from any quotation." },
};
export const LIBRARY_ORDER = Object.keys(LIBRARY_KINDS) as LibraryKind[];

// Validation schemas live in lib/library-schema (server-side), so browser
// bundles that only need labels and search don't ship the validation library.
export type { ServiceData, PackageData, LibraryItemInput } from "@/lib/library-schema";

export interface LibraryItem {
  id: string;
  kind: LibraryKind;
  title: string;
  summary: string | null;
  data: Record<string, unknown>;
  favorite: boolean;
  use_count: number;
  last_used_at: string | null;
  updated_at: string;
}

/** Simple ranked search: every word must match title, summary or kind label. */
export function searchLibrary(items: LibraryItem[], term: string): LibraryItem[] {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items
    .map((it) => {
      const hay = `${it.title} ${it.summary ?? ""} ${LIBRARY_KINDS[it.kind].label} ${JSON.stringify(it.data).slice(0, 2000)}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return null;
      const t = it.title.toLowerCase();
      const score = words.reduce((acc, w) => acc + (t.startsWith(w) ? 3 : t.includes(w) ? 2 : 1), 0) + (it.favorite ? 1 : 0);
      return { it, score };
    })
    .filter((x): x is { it: LibraryItem; score: number } => x !== null)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.it);
}
