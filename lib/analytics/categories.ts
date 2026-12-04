import type { ItemCategory } from "@/lib/quote-config";

/** Service categories in display order (labels mirror CATEGORIES in quote-config, without its icon imports). */
export const CATEGORY_ORDER: { id: ItemCategory; label: string }[] = [
  { id: "flight", label: "Flights" },
  { id: "hotel", label: "Hotels" },
  { id: "transfer", label: "Transfers" },
  { id: "activity", label: "Activities" },
  { id: "insurance", label: "Insurance" },
  { id: "service", label: "Services" },
  { id: "other", label: "Other" },
];
