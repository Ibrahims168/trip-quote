"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/input";
import type { ImportResult } from "@/lib/ai/schemas";
import { QuoteDraftTool } from "@/components/ai/quote-draft-tool";
import { ItineraryTool } from "@/components/ai/itinerary-tool";
import { Writer } from "@/components/ai/writer";
import { ImportResults } from "@/components/ai/import-results";
import { rowsToItems, type ImportRow } from "@/lib/ai/import-rows";
import type { Block } from "./model";
import type { ImportAction } from "./import-block";

/**
 * The AI workspace's split-screen preview. Loaded on demand (next/dynamic) the
 * first time a result is opened, so the editing tools don't weigh on Home.
 */
// ── Split-screen preview (full screen on smaller devices) ────────────
export function PreviewPane({ block, onClose, currency, quotes, defaultMarkup, leaving, onImportRows, onImportAction }: {
  block: Block; leaving?: boolean; onClose: () => void; currency: string; quotes: { id: string; title: string }[]; defaultMarkup: number;
  /** Smart Import: the pane edits the same services as the cards in the chat. */
  onImportRows: (rows: ImportRow[]) => void; onImportAction: (a: ImportAction, echo: string) => void;
}) {
  const titleFor: Partial<Record<Block["type"], string>> = { quote_draft: "Review quotation draft", itinerary: "Itinerary", import: "Extracted services — table view", write: "Writing assistant" };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]") && !window.matchMedia("(min-width: 1280px)").matches) onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <aside aria-label={titleFor[block.type] ?? "Preview"}
      data-leaving={leaving || undefined}
      className="tq-pane fixed inset-0 z-50 flex flex-col bg-background xl:sticky xl:inset-auto xl:top-4 xl:z-auto xl:h-[calc(100dvh-2rem)] xl:self-start xl:overflow-hidden xl:rounded-2xl xl:border xl:bg-card xl:shadow-[0_24px_60px_-30px_rgba(0,0,0,0.35)]">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <p className="flex items-center gap-2 text-[13.5px] font-semibold"><Sparkles className="size-4 text-[#7c6cf0]" />{titleFor[block.type] ?? "Preview"}</p>
        <button type="button" onClick={onClose} aria-label="Close preview" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
        {block.type === "quote_draft" && block.data.state === "done" && <QuoteDraftTool currency={currency} initial={{ request: block.request, draft: block.data.data.draft, injection: block.data.data.injection }} />}
        {block.type === "itinerary" && block.data.state === "done" && <ItineraryTool quotes={quotes} initial={{ days: block.data.data, destination: block.brief.destination, adults: block.brief.adults, children: block.brief.children, start: block.brief.start, notes: block.request }} />}
        {block.type === "import" && block.data.state === "done" && <ImportPane result={block.data.data.result} files={block.data.data.files} rows={block.data.data.rows} onRows={onImportRows} onAction={onImportAction} quotes={quotes} defaultMarkup={defaultMarkup} />}
        {block.type === "write" && <Writer />}
        {"data" in block && block.data && typeof block.data === "object" && "state" in block.data && block.data.state !== "done" && <p className="py-10 text-center text-sm text-muted-foreground">Nothing to preview yet.</p>}
      </div>
    </aside>
  );
}

function ImportPane({ result, files, rows, onRows, onAction, quotes, defaultMarkup }: {
  result: ImportResult; files: string[]; rows: ImportRow[]; onRows: (r: ImportRow[]) => void; onAction: (a: ImportAction, echo: string) => void; quotes: { id: string; title: string }[]; defaultMarkup: number;
}) {
  const [target, setTarget] = useState("new");
  const items = rowsToItems(rows);
  const apply = () => {
    const q = quotes.find((x) => x.id === target);
    if (q) onAction({ kind: "add_to_quote_id", id: q.id, title: q.title }, `Add these services to “${q.title}”`);
    else onAction({ kind: "create_quote" }, "Create a quotation from these services");
  };
  return (
    <div className="space-y-4">
      <ImportResults result={result} files={files} rows={rows} onRows={onRows} defaultMarkup={defaultMarkup} />
      <div className="flex flex-wrap items-end gap-2 border-t pt-4">
        <Field label="Add to" className="min-w-[220px] flex-1 sm:flex-none">
          <Select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="new">A new quotation</option>
            {quotes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
          </Select>
        </Field>
        <Button onClick={apply} disabled={!items.length}>Add {items.length} service{items.length === 1 ? "" : "s"} <ArrowRight className="size-4" /></Button>
      </div>
    </div>
  );
}
