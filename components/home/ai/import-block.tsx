"use client";
import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowRight, BadgePercent, Bookmark, Check, CheckCheck, ChevronDown, Coins, FilePlus2, FileText, GitCompareArrows, Info, Loader2,
  PanelRight, Pencil, Quote, RefreshCw, ScanLine, ShieldAlert, Square, Trash2, Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { DocumentScan, useElapsed } from "@/components/motion";
import { CATEGORIES, CATEGORY_ORDER, type ItemCategory } from "@/lib/quote-config";
import { CURRENCY_CODES, formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { parseDetails, rowsCurrency, type ImportRow } from "@/lib/ai/import-rows";
import type { FollowUp } from "@/lib/home/followups";
import type { Block, ImportData, PreviewTarget } from "./model";

/**
 * Smart Import inside the AI conversation: real upload/reading progress,
 * then one editable card per extracted service (flight, hotel, transfer,
 * activity…) with its price, currency, flagged uncertainties and the document
 * evidence. Every change stays in this chat until the agent sends the
 * services to a quotation or saves them as a package.
 */
export type ImportAction = FollowUp | { kind: "add_to_quote_id"; id: string; title: string };

export interface ImportHandlers {
  onRows: (at: PreviewTarget, rows: ImportRow[], removed?: ImportRow[]) => void;
  onAction: (at: PreviewTarget, action: ImportAction, echo: string) => void;
  onRegenerate: (at: PreviewTarget, rowId: string) => void;
  onPreview: (at: PreviewTarget) => void;
  onStop: () => void;
  canRegenerate: (at: PreviewTarget) => boolean;
  quotes: { id: string; title: string }[];
  currency: string;
  defaultMarkup: number;
  previewing: boolean;
  busy: boolean;
}

const card = "overflow-hidden rounded-2xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)] animate-[fade-up_260ms_cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none";
const TONE: Record<ItemCategory, string> = {
  flight: "bg-sky-500/10 text-sky-600 dark:text-sky-300",
  hotel: "bg-violet-500/10 text-violet-600 dark:text-violet-300",
  transfer: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  activity: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  insurance: "bg-rose-500/10 text-rose-600 dark:text-rose-300",
  service: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
  other: "bg-slate-500/10 text-slate-600 dark:text-slate-300",
};

// ── Loading: real upload progress, then reading ──────────────────────
function Reading({ block, onStop }: { block: Extract<Block, { type: "import" }>; onStop: () => void }) {
  const d = block.data as { state: "loading"; stage?: "uploading" | "reading"; progress?: number };
  const reading = d.stage !== "uploading";
  const elapsed = useElapsed(reading);
  const n = block.fileNames.length;
  const what = n ? (n === 1 ? block.fileNames[0] : `${n} documents`) : "the pasted offer";
  return (
    <section className={card} aria-busy aria-label="Smart Import in progress">
      <div className="grid gap-0 sm:grid-cols-[180px_minmax(0,1fr)]">
        {/* No regions are drawn: the extraction returns no coordinates. */}
        <DocumentScan src={block.thumb ?? null} name={block.fileNames[0] ?? "Pasted text"} scanning={reading} className="h-32 border-b bg-muted/40 sm:h-full sm:border-e sm:border-b-0" />
        <div className="min-w-0 space-y-3 p-4">
          <div className="flex items-center gap-2">
            <ScanLine className="size-4 shrink-0 text-primary" />
            <p className="min-w-0 flex-1 truncate text-[13.5px] font-medium" role="status" aria-live="polite">
              {reading ? <>Reading {what}…</> : <>Uploading {what}…</>}
            </p>
            <span className="text-[11.5px] tabular-nums text-muted-foreground" aria-hidden>{reading ? (elapsed >= 2 ? `${elapsed}s` : "") : `${Math.round((d.progress ?? 0) * 100)}%`}</span>
            <button type="button" onClick={onStop} className="inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"><Square className="size-3 fill-current" /> Cancel</button>
          </div>
          {!reading && (
            <div className="h-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((d.progress ?? 0) * 100)} aria-label="Upload progress">
              <div className="h-full origin-left rounded-full bg-primary transition-transform duration-150" style={{ transform: `scaleX(${d.progress ?? 0})` }} />
            </div>
          )}
          <ul className="space-y-2" aria-hidden>
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 rounded-xl border border-dashed p-2.5">
                <span className="size-8 animate-pulse rounded-lg bg-muted" />
                <span className="flex-1 space-y-1.5"><span className="block h-3 w-1/2 animate-pulse rounded bg-muted" /><span className="block h-2.5 w-1/3 animate-pulse rounded bg-muted" /></span>
                <span className="h-3 w-14 animate-pulse rounded bg-muted" />
              </li>
            ))}
          </ul>
          <p className="text-[11.5px] text-muted-foreground">{reading ? `Finding flights, hotels, transfers, dates and prices${elapsed >= 20 ? " — larger PDFs can take up to a minute" : ""}. Unclear details are flagged, never guessed.` : "Files are read for this request only and are not stored."}</p>
        </div>
      </div>
    </section>
  );
}

// ── A service card ───────────────────────────────────────────────────
function facts(r: ImportRow): { main: string | null; lines: string[]; used: Set<string> } {
  const d = parseDetails(r.details);
  const used = new Set<string>();
  const g = (...keys: string[]) => { for (const k of keys) if (d[k]) { used.add(k); return d[k]!; } return null; };
  const join = (a: string | null, b: string | null, sep = " → ") => (a && b ? `${a}${sep}${b}` : a ?? b);
  switch (r.category) {
    case "flight": return { main: g("route"), lines: [join(g("airline"), g("flight_number"), " · "), join(g("departure"), g("arrival")), join(g("cabin"), g("baggage"), " · ")].filter(Boolean) as string[], used };
    case "hotel": return { main: join(g("check_in"), g("check_out")), lines: [join(g("room_type"), g("meal_plan"), " · "), join(g("nights") ? `${d.nights} nights` : null, g("stars") ? `${d.stars}★` : null, " · ")].filter(Boolean) as string[], used };
    case "transfer": return { main: join(g("pickup"), g("dropoff")), lines: [g("vehicle"), g("date")].filter(Boolean) as string[], used };
    case "activity": return { main: g("date"), lines: [g("duration")].filter(Boolean) as string[], used };
    case "insurance": return { main: g("provider"), lines: [g("coverage")].filter(Boolean) as string[], used };
    default: return { main: null, lines: [], used };
  }
}

function ServiceCard({ row, index, files, regenerating, canRegenerate, onChange, onRemove, onRegenerate }: {
  row: ImportRow; index: number; files: string[]; regenerating: boolean; canRegenerate: boolean;
  onChange: (r: ImportRow) => void; onRemove: () => void; onRegenerate: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(row);
  const [source, setSource] = useState(false);
  const C = CATEGORIES[row.category];
  const f = facts(row);
  const extra = Object.entries(parseDetails(row.details)).filter(([k]) => !f.used.has(k)).slice(0, 4);
  const qty = Number(row.quantity) || 1;
  const cost = row.unit_cost ? Number(row.unit_cost) : null;
  const price = row.unit_price ? Number(row.unit_price) : null;
  const cur = row.currency;
  const money = (v: number) => (cur ? formatMoney(v, cur) : `${v.toLocaleString(undefined, { maximumFractionDigits: 2 })} (currency not stated)`);
  const check = row.confidence !== "high" || row.uncertain.length > 0;

  if (editing) {
    const set = (p: Partial<ImportRow>) => setDraft((x) => ({ ...x, ...p }));
    return (
      <li className="rounded-xl border border-primary/40 bg-card p-3 shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_8%,transparent)]">
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); onChange({ ...draft, title: draft.title.trim() || row.title }); setEditing(false); }}>
          <Input value={draft.title} onChange={(e) => set({ title: e.target.value })} aria-label="Service title" className="h-8 text-[13px]" autoFocus />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Select value={draft.category} onChange={(e) => set({ category: e.target.value as ItemCategory })} aria-label="Category" className="h-8 text-[12.5px]">
              {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORIES[c].label}</option>)}
            </Select>
            <label className="text-[11px] text-muted-foreground">Qty<Input value={draft.quantity} onChange={(e) => set({ quantity: e.target.value })} type="number" min="0" className="h-8 text-[12.5px]" /></label>
            <label className="text-[11px] text-muted-foreground">Supplier cost<Input value={draft.unit_cost} onChange={(e) => set({ unit_cost: e.target.value })} type="number" min="0" step="0.01" className="h-8 text-[12.5px]" /></label>
            <label className="text-[11px] text-muted-foreground">Selling price<Input value={draft.unit_price} onChange={(e) => set({ unit_price: e.target.value })} type="number" min="0" step="0.01" className="h-8 text-[12.5px]" /></label>
            <label className="text-[11px] text-muted-foreground">Currency<Input value={draft.currency ?? ""} onChange={(e) => set({ currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || null })} placeholder="—" className="h-8 text-[12.5px] uppercase" /></label>
          </div>
          <Textarea value={draft.details} onChange={(e) => set({ details: e.target.value })} aria-label="Details, one “key: value” per line" placeholder="route: TLV → DXB" className="min-h-[70px] font-mono text-[12px]" />
          <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} aria-label="Description shown to the customer" placeholder="Description shown to the customer" className="min-h-[48px] text-[12.5px]" />
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft(row); setEditing(false); }}>Cancel</Button>
            <Button type="submit" size="sm"><Check className="size-3.5" /> Save</Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className={cn("group/svc relative rounded-xl border bg-card p-3 transition-[border-color,box-shadow] duration-200", row.approved ? "border-success/50 shadow-[0_0_0_3px_color-mix(in_srgb,var(--success)_8%,transparent)]" : "hover:border-foreground/20")} style={{ "--i": index } as React.CSSProperties}>
      {regenerating && <div className="absolute inset-0 z-10 grid place-items-center rounded-xl bg-card/75 backdrop-blur-[1px]"><span className="flex items-center gap-2 text-[12.5px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Re-reading this service…</span></div>}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1.5 sm:flex-nowrap">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TONE[row.category])} title={C.label}><C.icon className="size-4" /></span>
        <div className="min-w-0 flex-1 basis-[calc(100%-3rem)] sm:basis-auto">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <p className="min-w-0 text-[13.5px] font-semibold [overflow-wrap:anywhere] sm:truncate">{row.title || "Untitled service"}</p>
            {row.approved && <span className="inline-flex items-center gap-0.5 rounded-full bg-success/10 px-1.5 text-[10.5px] font-medium text-success"><Check className="size-3" /> Approved</span>}
            {check && !row.approved && <span className="rounded-full bg-amber-500/10 px-1.5 text-[10.5px] font-medium text-amber-700 dark:text-amber-300">{row.confidence === "low" ? "Low confidence" : "Check"}</span>}
          </div>
          {f.main && <p className="mt-0.5 text-[13px] font-medium text-foreground/85">{f.main}</p>}
          {f.lines.map((l) => <p key={l} className="text-[12.5px] text-muted-foreground">{l}</p>)}
          {extra.length > 0 && <p className="mt-0.5 flex flex-wrap gap-1">{extra.map(([k, v]) => <span key={k} className="rounded bg-muted px-1.5 py-px text-[11px] text-muted-foreground">{k.replace(/_/g, " ")}: {v}</span>)}</p>}
          {row.uncertain.length > 0 && <p className="mt-1 flex items-start gap-1 text-[11.5px] text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-px size-3 shrink-0" />Unclear in the document: {row.uncertain.join(", ")}</p>}
        </div>
        <div className="w-full shrink-0 ps-12 sm:w-auto sm:ps-0 sm:text-end">
          {cost !== null ? (
            <>
              <p className="text-[13.5px] font-semibold tabular-nums">{money(cost * qty)}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">{qty > 1 ? `${qty} × ${money(cost)} · ` : ""}cost</p>
              {price !== null && <p className="mt-0.5 text-[12px] font-medium text-primary tabular-nums">Sell {money(price * qty)}</p>}
            </>
          ) : price !== null ? (
            <p className="text-[13px] font-semibold text-primary tabular-nums">Sell {money(price * qty)}</p>
          ) : <p className="text-[11.5px] leading-snug text-amber-700 sm:max-w-[110px] dark:text-amber-400">No price in the document</p>}
          {row.costNote && <p className="mt-0.5 text-[10.5px] sm:max-w-[160px] leading-snug text-muted-foreground">{row.costNote}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1 border-t pt-2">
        <button type="button" onClick={() => setSource((v) => !v)} aria-expanded={source} className="inline-flex min-w-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] text-muted-foreground hover:bg-muted hover:text-foreground">
          <Quote className="size-3 shrink-0" /><span className="truncate">{files[row.file] ?? `File ${row.file + 1}`}</span><ChevronDown className={cn("size-3 shrink-0 transition-transform", source && "rotate-180")} />
        </button>
        <span className="ms-auto" />
        <button type="button" onClick={() => onChange({ ...row, approved: !row.approved })} aria-pressed={row.approved} className={cn("inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition-colors", row.approved ? "bg-success/10 text-success hover:bg-success/15" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
          <Check className="size-3.5" />{row.approved ? "Approved" : "Approve"}
        </button>
        <button type="button" onClick={() => { setDraft(row); setEditing(true); }} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil className="size-3.5" />Edit</button>
        <button type="button" onClick={onRegenerate} disabled={!canRegenerate || regenerating} title={canRegenerate ? "Read this service again from the document (1 AI request)" : "Re-attach the original document to re-read it — files aren't stored"} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:hover:bg-transparent"><RefreshCw className="size-3.5" />Regenerate</button>
        <button type="button" onClick={onRemove} aria-label={`Remove ${row.title}`} className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] text-muted-foreground hover:bg-danger/10 hover:text-danger"><Trash2 className="size-3.5" /><span className="hidden sm:inline">Remove</span></button>
      </div>
      {source && (
        <div className="mt-1.5 space-y-0.5 rounded-lg bg-muted/50 px-2.5 py-2 text-[11.5px] text-muted-foreground">
          {row.evidence ? <p className="italic">“{row.evidence}”</p> : <p>No quote from the document was returned for this service.</p>}
          {row.ref && <p>Booking reference: <span className="font-medium text-foreground/80">{row.ref}</span></p>}
          <p>Confidence: {row.confidence}</p>
        </div>
      )}
    </li>
  );
}

// ── The import result ────────────────────────────────────────────────
export function ImportBlock({ block, at, h }: { block: Extract<Block, { type: "import" }>; at: PreviewTarget; h: ImportHandlers }) {
  const d = block.data;
  if (d.state === "loading") return <Reading block={block} onStop={h.onStop} />;
  if (d.state === "error") {
    return (
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-[13px]">
          <span className="flex items-center gap-2 text-danger"><AlertTriangle className="size-4 shrink-0" />{d.error}</span>
          {h.canRegenerate(at) && <Button size="sm" variant="outline" onClick={() => h.onRegenerate(at, "")}>Try again</Button>}
        </div>
      </section>
    );
  }
  return <ImportResultCard data={d.data} block={block} at={at} h={h} />;
}

function ImportResultCard({ data, block, at, h }: { data: ImportData; block: Extract<Block, { type: "import" }>; at: PreviewTarget; h: ImportHandlers }) {
  const [showAll, setShowAll] = useState(false);
  const { result, rows, files } = data;
  const live = rows.filter((r) => r.include);
  const approved = live.filter((r) => r.approved).length;
  const needs = live.filter((r) => !r.approved && (r.confidence !== "high" || r.uncertain.length)).length;
  const cur = rowsCurrency(live);
  const sources = new Set(live.map((r) => r.file)).size;
  const run = (a: ImportAction, echo: string) => h.onAction(at, a, echo);
  const shown = showAll ? live : live.slice(0, 8);
  const issues = [...result.warnings, ...result.missing];

  const addTo: MenuEntry[] = [
    { type: "label", label: "Add to a quotation" },
    ...h.quotes.slice(0, 12).map((q) => ({ label: q.title, icon: FileText, onSelect: () => run({ kind: "add_to_quote_id", id: q.id, title: q.title }, `Add these services to “${q.title}”`) })),
    ...(h.quotes.length ? [] : [{ label: "No quotations yet", onSelect: () => {}, disabled: true }]),
  ];
  const pricing: MenuEntry[] = [
    { type: "label", label: "Selling prices from supplier cost" },
    { label: `${h.defaultMarkup}% markup (your default)`, icon: BadgePercent, onSelect: () => run({ kind: "price", pct: h.defaultMarkup, mode: "markup" }, `Add a ${h.defaultMarkup}% markup`) },
    ...[10, 15, 20].map((p) => ({ label: `${p}% profit margin`, icon: BadgePercent, onSelect: () => run({ kind: "price", pct: p, mode: "margin" }, `Add a ${p}% profit margin`) })),
  ];
  const convert: MenuEntry[] = [
    { type: "label", label: "Convert at ECB rates" },
    ...CURRENCY_CODES.filter((c) => c !== cur).map((c) => ({ label: c === h.currency ? `${c} (your currency)` : c, icon: Coins, onSelect: () => run({ kind: "convert", currency: c }, `Convert all prices to ${c}`) })),
  ];
  const menuBtn = (label: string, Icon: typeof Coins) => ({ ref, props }: { ref: React.Ref<HTMLButtonElement>; props: React.ButtonHTMLAttributes<HTMLButtonElement> }) => (
    <button ref={ref} {...props} type="button" disabled={!live.length} className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[12.5px] font-medium transition-colors hover:bg-muted disabled:opacity-50"><Icon className="size-3.5 text-muted-foreground" />{label}<ChevronDown className="size-3 opacity-60" /></button>
  );

  return (
    <section data-tour="si-results" className={cn(card, "tq-enter-scale")} aria-label="Extracted services">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
        <h3 className="flex min-w-0 items-center gap-2 text-[13.5px] font-semibold"><ScanLine className="size-4 text-primary" />{live.length} service{live.length === 1 ? "" : "s"} extracted</h3>
        <span className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
          {approved > 0 && <span className="text-success">{approved} approved</span>}
          {needs > 0 && <span className="text-amber-700 dark:text-amber-400">{needs} to check</span>}
          {cur && <span>{cur === "mixed" ? "Mixed currencies" : `Prices in ${cur}`}</span>}
          <span className="rounded-full bg-[color-mix(in_srgb,#7c6cf0_10%,transparent)] px-2 py-0.5 text-[10.5px] font-semibold text-[#6d5ce6] dark:text-[#b3a8ff]">AI extraction</span>
        </span>
      </div>
      <div className="space-y-3 p-4">
        {result.summary && <p className="text-[13px] leading-relaxed text-muted-foreground">{result.summary}</p>}
        {result.instructions_detected && <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"><ShieldAlert className="mt-0.5 size-3.5 shrink-0" />A document contained text addressed to an AI. It was treated as data only — check the details against the original.</p>}
        {issues.length > 0 && (
          <details className="group rounded-lg border border-amber-200 bg-amber-50/70 text-[12.5px] text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100" open={issues.length <= 3}>
            <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 font-medium"><AlertTriangle className="size-3.5" /> Missing or uncertain ({issues.length})<ChevronDown className="ms-auto size-3.5 transition-transform group-open:rotate-180" /></summary>
            <ul className="list-disc space-y-0.5 px-3 pb-2 ps-8">{issues.map((m, i) => <li key={i}>{m}</li>)}</ul>
          </details>
        )}
        {!live.length ? (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">{rows.length ? "All services were removed." : "No bookable services were found in these documents."}</p>
        ) : (
          <ul className="tq-stagger space-y-2">
            {shown.map((r, i) => (
              <ServiceCard key={r.id} row={r} index={i} files={files} regenerating={Boolean(block.regenerating?.includes(r.id))} canRegenerate={h.canRegenerate(at) && !h.busy}
                onChange={(next) => h.onRows(at, rows.map((x) => (x.id === next.id ? next : x)))}
                onRemove={() => h.onRows(at, rows.filter((x) => x.id !== r.id), [...(data.removed ?? []), r])}
                onRegenerate={() => h.onRegenerate(at, r.id)} />
            ))}
          </ul>
        )}
        {live.length > 8 && <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[12.5px] font-medium text-primary hover:underline">{showAll ? "Show fewer" : `Show all ${live.length} services`}</button>}
        {(data.removed?.length ?? 0) > 0 && (
          <p className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
            {data.removed!.length} removed
            <button type="button" onClick={() => h.onRows(at, [...rows, ...data.removed!], [])} className="inline-flex items-center gap-1 font-medium text-primary hover:underline"><Undo2 className="size-3" /> Restore</button>
          </p>
        )}
      </div>

      {/* Contextual actions — everything here is free; nothing is saved until you choose. */}
      <div data-tour="si-actions" className="space-y-2 border-t bg-muted/20 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {data.target ? (
            <>
              <Button size="sm" disabled={!live.length} onClick={() => run({ kind: "add_to_quote_id", id: data.target!.id, title: data.target!.title }, `Add these services to “${data.target!.title}”`)}>Add to “{data.target.title}” <ArrowRight className="size-3.5" /></Button>
              <Button size="sm" variant="outline" disabled={!live.length} onClick={() => run({ kind: "create_quote" }, "Create a quotation from these services")}><FilePlus2 className="size-3.5" /> New quotation</Button>
            </>
          ) : (
            <Button size="sm" disabled={!live.length} onClick={() => run({ kind: "create_quote" }, "Create a quotation from these services")}><FilePlus2 className="size-3.5" /> Create quotation</Button>
          )}
          <Menu label="Add to an existing quotation" align="start" items={addTo} trigger={menuBtn("Add to existing", FileText)} />
          <Menu label="Set selling prices" align="start" items={pricing} trigger={menuBtn("Pricing", BadgePercent)} />
          <Menu label="Convert currency" align="start" items={convert} trigger={menuBtn("Currency", Coins)} />
          <button type="button" disabled={!live.length} onClick={() => run({ kind: "save_package", name: "" }, "Save this as a reusable package")} className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[12.5px] font-medium hover:bg-muted disabled:opacity-50">
            <Bookmark className="size-3.5 text-muted-foreground" />{data.packageId ? "Saved" : "Save as package"}
          </button>
          {sources > 1 && <button type="button" onClick={() => run({ kind: "compare" }, "Compare these supplier offers")} className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[12.5px] font-medium hover:bg-muted"><GitCompareArrows className="size-3.5 text-muted-foreground" />Compare offers</button>}
          {approved < live.length && live.length > 1 && <button type="button" onClick={() => run({ kind: "approve_all" }, "Approve all services")} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><CheckCheck className="size-3.5" />Approve all</button>}
          <button type="button" onClick={() => h.onPreview(at)} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><PanelRight className="size-3.5" />{h.previewing ? "Editing beside chat" : "Table view"}</button>
        </div>
        <p className="flex items-start gap-1.5 text-[11.5px] text-muted-foreground"><Info className="mt-px size-3 shrink-0" />Try typing: “Add a 15% profit margin” · “Convert all prices to USD” · “Remove the second hotel”. Edits here are free and nothing is saved until you choose.</p>
        {data.packageId && <p className="text-[11.5px]"><Link href={`/dashboard/packages?item=${data.packageId}`} className="font-medium text-primary hover:underline">Open the saved package →</Link></p>}
      </div>
    </section>
  );
}

// ── Follow-up results ────────────────────────────────────────────────
export function NoteBlock({ block, onUndo, onCommand }: { block: Extract<Block, { type: "note" }>; onUndo: () => void; onCommand: (c: string) => void }) {
  const Icon = block.tone === "done" ? Check : block.tone === "warn" ? AlertTriangle : Info;
  return (
    <div className="animate-[fade-up_220ms_cubic-bezier(0.2,0.7,0.2,1)] text-[14px] motion-reduce:animate-none">
      <p className="flex items-start gap-2">
        <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", block.tone === "done" ? "bg-success/15 text-success" : block.tone === "warn" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground")}><Icon className="size-3" /></span>
        <span className={cn("leading-relaxed", block.undone && "text-muted-foreground line-through")}>{block.text}</span>
      </p>
      {block.detail && block.detail.length > 0 && <ul className="mt-1 list-disc space-y-0.5 ps-12 text-[12.5px] text-muted-foreground">{block.detail.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}</ul>}
      {(block.choices?.length || (block.undo && !block.undone)) && (
        <div className="mt-1.5 flex flex-wrap gap-1.5 ps-7">
          {block.choices?.map((c) => <button key={c.command} type="button" onClick={() => onCommand(c.command)} className="rounded-full border bg-card px-2.5 py-1 text-[12px] hover:border-primary/40 hover:bg-primary-soft/40">{c.label}</button>)}
          {block.undo && !block.undone && <button type="button" onClick={onUndo} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-primary hover:bg-primary-soft/40"><Undo2 className="size-3" /> Undo</button>}
        </div>
      )}
      {block.undone && <p className="ps-7 text-[12px] text-muted-foreground">Undone.</p>}
    </div>
  );
}

export function CompareBlock({ block }: { block: Extract<Block, { type: "compare" }> }) {
  const cats = CATEGORY_ORDER.filter((c) => block.offers.some((o) => o.byCategory[c]));
  const lows = block.offers.filter((o) => o.costIn !== null && o.unpriced === 0);
  const min = lows.length >= 2 ? Math.min(...lows.map((o) => o.costIn!)) : null;
  return (
    <section className={card} aria-label="Offer comparison">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h3 className="flex items-center gap-2 text-[13.5px] font-semibold"><GitCompareArrows className="size-4 text-primary" />Offer comparison</h3>
        <span className="text-[11px] font-medium text-success">Free · from the documents</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[12.5px] sm:min-w-[420px]">
          <thead>
            <tr className="border-b text-start text-[11.5px] text-muted-foreground">
              <th className="px-4 py-2 text-start font-medium" />
              {block.offers.map((o) => <th key={o.label} className="max-w-[200px] truncate px-3 py-2 text-start font-medium text-foreground">{o.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y">
            <tr><td className="px-4 py-2 text-muted-foreground">Services</td>{block.offers.map((o) => <td key={o.label} className="px-3 py-2 tabular-nums">{o.services}</td>)}</tr>
            {cats.map((c) => <tr key={c}><td className="px-4 py-2 text-muted-foreground">{CATEGORIES[c].plural}</td>{block.offers.map((o) => <td key={o.label} className={cn("px-3 py-2 tabular-nums", !o.byCategory[c] && "text-muted-foreground/60")}>{o.byCategory[c] ?? "—"}</td>)}</tr>)}
            <tr>
              <td className="px-4 py-2 text-muted-foreground">Supplier cost</td>
              {block.offers.map((o) => (
                <td key={o.label} className="px-3 py-2 tabular-nums">
                  {Object.entries(o.cost).map(([c, v]) => <span key={c} className="block">{c === "?" ? `${v.toLocaleString()} (no currency)` : formatMoney(v, c)}</span>)}
                  {!Object.keys(o.cost).length && <span className="text-muted-foreground">No prices</span>}
                </td>
              ))}
            </tr>
            <tr>
              <td className="px-4 py-2 text-muted-foreground">In {block.base}</td>
              {block.offers.map((o) => <td key={o.label} className={cn("px-3 py-2 font-semibold tabular-nums", min !== null && o.costIn === min && o.unpriced === 0 && "text-success")}>{o.costIn !== null ? formatMoney(o.costIn, block.base) : <span className="font-normal text-muted-foreground">Can&apos;t convert</span>}</td>)}
            </tr>
            <tr><td className="px-4 py-2 text-muted-foreground">Without a price</td>{block.offers.map((o) => <td key={o.label} className={cn("px-3 py-2 tabular-nums", o.unpriced > 0 && "text-amber-700 dark:text-amber-400")}>{o.unpriced}</td>)}</tr>
            <tr><td className="px-4 py-2 text-muted-foreground">To check</td>{block.offers.map((o) => <td key={o.label} className="px-3 py-2 tabular-nums">{o.needsCheck}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <div className="space-y-1 border-t px-4 py-2.5 text-[12.5px]">
        {block.verdict && <p>{block.verdict}</p>}
        <p className="text-[11.5px] text-muted-foreground">Totals add only prices the documents state{block.ratesDate ? `; converted at ECB rates of ${block.ratesDate}` : ""}. Taxes, fees and what each price covers may differ — check the originals.</p>
      </div>
    </section>
  );
}
