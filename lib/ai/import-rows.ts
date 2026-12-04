import { round2 } from "@/lib/pricing";
import type { ItemCategory } from "@/lib/quote-config";
import type { ImportResult } from "./schemas";
import type { HandoffItem } from "./client";

/**
 * Smart Import results as editable rows — shared by the Home AI workspace,
 * the Copilot panel and the quotation hand-off. Prices are only ever the
 * supplier's stated price; selling prices come from the agent or from a
 * markup/margin calculated by TripQuote, never from the AI.
 */
export interface ImportRow {
  /** Stable id so edits, removals and regenerations target the right service. */
  id: string;
  include: boolean;
  /** The agent checked this service against the document. */
  approved: boolean;
  category: ItemCategory;
  title: string;
  description: string;
  details: string; // "key: value" per line
  quantity: string;
  unit_cost: string;
  unit_price: string;
  /** ISO currency of unit_cost / unit_price, or null when the document didn't state one. */
  currency: string | null;
  confidence: "high" | "medium" | "low";
  uncertain: string[];
  evidence: string;
  ref: string | null;
  file: number;
  costNote: string | null;
}

let seq = 0;
export const rowId = () => `r${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function rowFromService(s: ImportResult["services"][number], currency: string | null): ImportRow {
  let unit: number | null = s.supplier_price;
  let costNote: string | null = null;
  if (s.supplier_price !== null && s.price_is_total && s.quantity && s.quantity > 1) {
    unit = round2(s.supplier_price / s.quantity);
    costNote = `Document total ${s.supplier_price} ÷ ${s.quantity}`;
  } else if (s.supplier_price !== null && s.price_is_total === null) costNote = "Unclear if per person or total";
  return {
    id: rowId(),
    include: true,
    approved: false,
    category: s.category,
    title: s.title,
    description: s.description,
    details: s.details.map((d) => `${d.key}: ${d.value}`).join("\n"),
    quantity: s.quantity ? String(s.quantity) : "1",
    unit_cost: unit !== null ? String(unit) : "",
    unit_price: "",
    currency: currency ? currency.toUpperCase() : null,
    confidence: s.confidence,
    uncertain: s.uncertain_fields.map((f) => f.toLowerCase()),
    evidence: s.evidence,
    ref: s.confirmation_ref,
    file: s.source_file,
    costNote,
  };
}

export function rowsFromImport(r: ImportResult): ImportRow[] {
  return r.services.map((s) => rowFromService(s, r.currency));
}

/** Older saved rows (before ids/approval/currency existed) get the missing fields. */
export function normalizeRows(rows: unknown, currency: string | null): ImportRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r): r is Partial<ImportRow> => !!r && typeof r === "object").map((r) => ({
    id: typeof r.id === "string" ? r.id : rowId(),
    include: r.include !== false,
    approved: r.approved === true,
    category: (r.category ?? "other") as ItemCategory,
    title: String(r.title ?? ""),
    description: String(r.description ?? ""),
    details: String(r.details ?? ""),
    quantity: String(r.quantity ?? "1"),
    unit_cost: String(r.unit_cost ?? ""),
    unit_price: String(r.unit_price ?? ""),
    currency: r.currency === undefined ? currency : r.currency,
    confidence: r.confidence === "high" || r.confidence === "low" ? r.confidence : "medium",
    uncertain: Array.isArray(r.uncertain) ? r.uncertain.map(String) : [],
    evidence: String(r.evidence ?? ""),
    ref: r.ref ?? null,
    file: Number(r.file) || 0,
    costNote: r.costNote ?? null,
  }));
}

/** "key: value" lines → record (keys normalised like the quotation editor expects). */
export function parseDetails(text: string): Record<string, string> {
  const details: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) {
      const k = line.slice(0, i).trim().toLowerCase().replace(/\s+/g, "_").slice(0, 40);
      const v = line.slice(i + 1).trim().slice(0, 300);
      if (k && v) details[k] = v;
    }
  }
  return details;
}

export function rowsToItems(rows: ImportRow[]): HandoffItem[] {
  return rows.filter((r) => r.include && r.title.trim()).map((r) => {
    const details = parseDetails(r.details);
    if (r.ref) details.confirmation = r.ref.slice(0, 60);
    return { category: r.category, title: r.title.trim(), description: r.description, details, quantity: Number(r.quantity) || 1, unit_cost: r.unit_cost ? Number(r.unit_cost) : null, unit_price: r.unit_price ? Number(r.unit_price) : null };
  });
}

/** The single currency of the included rows, null when none is stated, "mixed" when they differ. */
export function rowsCurrency(rows: ImportRow[]): string | null | "mixed" {
  const set = new Set(rows.filter((r) => r.include && (r.unit_cost || r.unit_price)).map((r) => r.currency));
  if (set.size === 0) return null;
  if (set.size > 1) return "mixed";
  return [...set][0] ?? null;
}
