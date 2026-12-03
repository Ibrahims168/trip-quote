"use client";
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ShieldAlert, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { CATEGORIES, CATEGORY_ORDER, type ItemCategory } from "@/lib/quote-config";
import { priceFromMarkup, round2 } from "@/lib/pricing";
import { cn } from "@/lib/utils";
import type { ImportResult } from "@/lib/ai/schemas";
import type { HandoffItem } from "@/lib/ai/client";
import { Confidence, Notice, SourceTag } from "./parts";

/**
 * Review screen for Smart Import. Every extracted service is editable;
 * values the AI flagged as uncertain are highlighted, prices are only ever
 * the supplier's stated price (selling price is set by the agent or by an
 * explicit markup — calculated by TripQuote, not the AI).
 */
export interface ImportRow {
  include: boolean;
  category: ItemCategory;
  title: string;
  description: string;
  details: string; // "key: value" per line
  quantity: string;
  unit_cost: string;
  unit_price: string;
  confidence: "high" | "medium" | "low";
  uncertain: string[];
  evidence: string;
  ref: string | null;
  file: number;
  costNote: string | null;
}

export function rowsFromImport(r: ImportResult): ImportRow[] {
  return r.services.map((s) => {
    let unit: number | null = s.supplier_price;
    let costNote: string | null = null;
    if (s.supplier_price !== null && s.price_is_total && s.quantity && s.quantity > 1) {
      unit = round2(s.supplier_price / s.quantity);
      costNote = `Document total ${s.supplier_price} ÷ ${s.quantity}`;
    } else if (s.supplier_price !== null && s.price_is_total === null) costNote = "Unclear if per person or total";
    return {
      include: true,
      category: s.category,
      title: s.title,
      description: s.description,
      details: s.details.map((d) => `${d.key}: ${d.value}`).join("\n"),
      quantity: s.quantity ? String(s.quantity) : "1",
      unit_cost: unit !== null ? String(unit) : "",
      unit_price: "",
      confidence: s.confidence,
      uncertain: s.uncertain_fields.map((f) => f.toLowerCase()),
      evidence: s.evidence,
      ref: s.confirmation_ref,
      file: s.source_file,
      costNote,
    };
  });
}

export function rowsToItems(rows: ImportRow[]): HandoffItem[] {
  return rows.filter((r) => r.include && r.title.trim()).map((r) => {
    const details: Record<string, string> = {};
    for (const line of r.details.split("\n")) {
      const i = line.indexOf(":");
      if (i > 0) {
        const k = line.slice(0, i).trim().toLowerCase().replace(/\s+/g, "_").slice(0, 40);
        const v = line.slice(i + 1).trim().slice(0, 300);
        if (k && v) details[k] = v;
      }
    }
    if (r.ref) details.confirmation = r.ref.slice(0, 60);
    return { category: r.category, title: r.title.trim(), description: r.description, details, quantity: Number(r.quantity) || 1, unit_cost: r.unit_cost ? Number(r.unit_cost) : null, unit_price: r.unit_price ? Number(r.unit_price) : null };
  });
}

const hl = (row: ImportRow, field: string) => row.uncertain.some((u) => u.includes(field)) && "border-amber-400 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/30";

export function ImportResults({ result, files, rows, onRows, defaultMarkup, compact }: {
  result: ImportResult; files: string[]; rows: ImportRow[]; onRows: (r: ImportRow[]) => void; defaultMarkup: number; compact?: boolean;
}) {
  const [markup, setMarkup] = useState(String(defaultMarkup));
  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, patch: Partial<ImportRow>) => onRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const selected = rows.filter((r) => r.include).length;
  const currency = result.currency;
  const lowCount = useMemo(() => rows.filter((r) => r.confidence !== "high" || r.uncertain.length).length, [rows]);

  return (
    <div className="space-y-3">
      {result.summary && <p className="text-[13px] leading-relaxed text-muted-foreground">{result.summary}</p>}
      {result.instructions_detected && (
        <Notice tone="warn"><span className="flex items-start gap-1.5"><ShieldAlert className="mt-0.5 size-3.5 shrink-0" /> A document contained text addressed to an AI. It was treated as data only — double-check the extracted details against the original.</span></Notice>
      )}
      {(result.warnings.length > 0 || result.missing.length > 0) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[12.5px] text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          <p className="mb-1 flex items-center gap-1.5 font-medium"><AlertTriangle className="size-3.5" /> Check before using</p>
          <ul className="list-disc space-y-0.5 ps-5">
            {result.warnings.map((w, i) => <li key={`w${i}`}>{w}</li>)}
            {result.missing.map((m, i) => <li key={`m${i}`}>{m}</li>)}
          </ul>
        </div>
      )}
      {!rows.length && <Notice>No bookable services were found in these files.</Notice>}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{selected} of {rows.length} selected{lowCount ? ` · ${lowCount} need a check` : ""}{currency ? ` · prices in ${currency}` : ""}</span>
          <span className="flex items-center gap-1.5">
            <Input value={markup} onChange={(e) => setMarkup(e.target.value)} type="number" min="0" className="h-7 w-16 text-xs" aria-label="Markup percent" />%
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onRows(rows.map((r) => (r.unit_cost ? { ...r, unit_price: String(priceFromMarkup(Number(r.unit_cost), Number(markup))) } : r)))} title="Selling price = supplier cost + markup (calculated by TripQuote)"><Wand2 className="size-3.5" /> Apply markup</Button>
          </span>
        </div>
      )}
      <ul className="space-y-2">
        {rows.map((r, i) => {
          const C = CATEGORIES[r.category];
          return (
            <li key={i} className={cn("rounded-lg border bg-card transition-opacity", !r.include && "opacity-55")}>
              <div className="flex items-start gap-2.5 p-3">
                <input type="checkbox" checked={r.include} onChange={(e) => set(i, { include: e.target.checked })} className="mt-2 accent-[var(--primary)]" aria-label={`Include ${r.title}`} />
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><C.icon className="size-4" /></span>
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SourceTag source="document" />
                    <Confidence level={r.confidence} />
                    {files.length > 1 && <span className="truncate text-[10.5px] text-muted-foreground">{files[r.file] ?? `File ${r.file + 1}`}</span>}
                  </div>
                  <Input value={r.title} onChange={(e) => set(i, { title: e.target.value })} aria-label="Service title" className={cn("h-8 text-[13px]", hl(r, "title"))} />
                  <div className={cn("grid gap-2", compact ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4")}>
                    {!compact && (
                      <Select value={r.category} onChange={(e) => set(i, { category: e.target.value as ItemCategory })} aria-label="Category" className="h-8 text-[13px]">
                        {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORIES[c].label}</option>)}
                      </Select>
                    )}
                    <Input value={r.quantity} onChange={(e) => set(i, { quantity: e.target.value })} type="number" min="0" aria-label="Quantity" title="Quantity" className={cn("h-8 text-[13px]", hl(r, "quantity"))} />
                    <Input value={r.unit_cost} onChange={(e) => set(i, { unit_cost: e.target.value })} type="number" min="0" step="0.01" placeholder="Cost" aria-label="Unit supplier cost" title={r.costNote ?? "Supplier cost from the document"} className={cn("h-8 text-[13px]", hl(r, "price"))} />
                    <Input value={r.unit_price} onChange={(e) => set(i, { unit_price: e.target.value })} type="number" min="0" step="0.01" placeholder="Price" aria-label="Unit selling price" className="h-8 text-[13px]" />
                  </div>
                  {r.costNote && <p className="text-[11px] text-amber-700 dark:text-amber-400">{r.costNote}</p>}
                  <button type="button" onClick={() => setOpen(open === i ? null : i)} className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground hover:text-foreground" aria-expanded={open === i}>
                    Details{r.uncertain.length ? ` · unclear: ${r.uncertain.join(", ")}` : ""} <ChevronDown className={cn("size-3 transition", open === i && "rotate-180")} />
                  </button>
                  {open === i && (
                    <div className="space-y-2">
                      <Textarea value={r.details} onChange={(e) => set(i, { details: e.target.value })} aria-label="Details, one “key: value” per line" className="min-h-[80px] font-mono text-[12px]" />
                      <Textarea value={r.description} onChange={(e) => set(i, { description: e.target.value })} aria-label="Description shown to the customer" placeholder="Description shown to the customer" className="min-h-[56px] text-[12.5px]" />
                      {r.evidence && <p className="text-[11px] italic text-muted-foreground">Found: “{r.evidence}”</p>}
                      {r.ref && <p className="text-[11px] text-muted-foreground">Booking reference: {r.ref}</p>}
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
