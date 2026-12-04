"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import {
  AlertCircle, Archive, ArchiveRestore, ArrowDown, ArrowUp, BellRing, Bookmark, Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink,
  Eye, FileDown, FileText, Filter, GripVertical, Kanban, LayoutGrid, ListFilter, MoreHorizontal, Pencil, Plus, Rows3, Search, Send, SlidersHorizontal,
  Tag, Trash2, UserPlus, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { Drawer } from "@/components/ui/drawer";
import { StatusBadge } from "@/components/app/bits";
import { SafeImage } from "@/components/safe-image";
import { CURRENCIES, formatDate, formatMoney } from "@/lib/currency";
import { STAGES, canMove, type Stage } from "@/lib/crm";
import { filtersToParams, type QuoteFilters, type QuoteTab, type QuotesView, QUOTES_VIEW_COOKIE } from "@/lib/quote-query";
import { cn, initials, timeAgo } from "@/lib/utils";
import type { QuoteStatus } from "@/lib/quote-config";
import { duplicateQuote } from "./actions";
import { archiveQuotes, assignQuotes, deleteDraftQuotes, exportQuotesCsv, moveQuote, tagQuotes } from "./workspace-actions";
import { QuoteDrawer } from "./quote-drawer";
import { rememberRecent } from "@/lib/recent";
import { notifySuccess } from "@/components/motion/celebrate";

export interface WorkspaceRow {
  id: string; reference: string; title: string; destination: string; status: QuoteStatus; stage: Stage; currency: string; total: number; profit: number;
  start_date: string | null; end_date: string | null; valid_until: string | null; view_count: number; created_at: string; updated_at: string;
  sent_at: string | null; responded_at: string | null; last_viewed_at: string | null; public_token: string; cover_image_url: string | null;
  tags: string[]; assigned_to: string | null; in_negotiation: boolean; archived_at: string | null; customer_id: string | null;
  customer: { id: string; full_name: string; phone: string | null; email: string | null } | null;
  reason: string | null;
}
export interface WorkspaceStats { counts: Record<string, number>; awaiting: number; conversion: number | null; potentialMain: number; potentialOther: string[]; currency: string }

type ColKey = "quote" | "customer" | "dates" | "status" | "activity" | "views" | "total" | "profit" | "expires" | "tags" | "assignee";
const COLS: { key: ColKey; label: string; width: number; sort?: QuoteFilters["sort"]; align?: "end"; required?: boolean }[] = [
  { key: "quote", label: "Quotation", width: 290, sort: "reference", required: true },
  { key: "customer", label: "Customer", width: 180 },
  { key: "dates", label: "Travel dates", width: 170, sort: "start" },
  { key: "status", label: "Status", width: 130 },
  { key: "activity", label: "Last activity", width: 150, sort: "updated" },
  { key: "views", label: "Views", width: 76, sort: "views", align: "end" },
  { key: "total", label: "Total", width: 120, sort: "total", align: "end" },
  { key: "profit", label: "Profit", width: 110, sort: "profit", align: "end" },
  { key: "expires", label: "Expires", width: 110, sort: "valid" },
  { key: "tags", label: "Tags", width: 150 },
  { key: "assignee", label: "Assigned", width: 140 },
];
const DEFAULT_HIDDEN: ColKey[] = ["tags"];
const TABS: { key: QuoteTab; label: string }[] = [
  { key: "all", label: "All" }, { key: "attention", label: "Needs attention" }, { key: "open", label: "Awaiting reply" }, { key: "draft", label: "Drafts" }, { key: "sent", label: "Sent" },
  { key: "viewed", label: "Viewed" }, { key: "negotiation", label: "Negotiation" }, { key: "accepted", label: "Accepted" }, { key: "rejected", label: "Declined" },
  { key: "expired", label: "Expired" }, { key: "archived", label: "Archived" },
];

function usePref<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try { const s = localStorage.getItem(key); if (s) setV(JSON.parse(s) as T); } catch { /* ignore */ }
  }, [key]);
  const set = useCallback((next: T) => { setV(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ } }, [key]);
  return [v, set] as const;
}

const nights = (a: string | null, b: string | null) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) : null);
function lastActivity(r: WorkspaceRow): { label: string; at: string } {
  const c = [
    r.responded_at && { label: r.status === "accepted" ? "Accepted" : r.status === "rejected" ? "Declined" : "Responded", at: r.responded_at },
    r.last_viewed_at && { label: "Viewed", at: r.last_viewed_at },
    r.sent_at && { label: "Sent", at: r.sent_at },
    { label: r.status === "draft" ? "Edited" : "Updated", at: r.updated_at },
  ].filter(Boolean) as { label: string; at: string }[];
  return c.sort((a, b) => b.at.localeCompare(a.at))[0]!;
}
function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

export function QuotesWorkspace({ rows: initialRows, total, filters, view, stats, tags, destinations, customers, team, agency }: {
  rows: WorkspaceRow[]; total: number; filters: QuoteFilters; view: QuotesView; stats: WorkspaceStats; tags: string[]; destinations: string[];
  customers: { id: string; full_name: string }[]; team: { id: string; name: string }[];
  agency: { name: string; currency: string; tracking: boolean; userId: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rows, setRows] = useState(initialRows);
  useEffect(() => setRows(initialRows), [initialRows]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => setSelected(new Set()), [initialRows]);
  const [search, setSearch] = useState(filters.q);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [drawer, setDrawer] = useState<{ id: string; focus?: "send" | "followup" } | null>(null);
  const [hidden, setHidden] = usePref<ColKey[]>("tq-quote-cols", DEFAULT_HIDDEN);
  const [widths, setWidths] = usePref<Partial<Record<ColKey, number>>>("tq-quote-col-widths", {});
  const [density, setDensity] = usePref<"comfortable" | "compact">("tq-quote-density", "comfortable");
  const [saved, setSaved] = usePref<{ name: string; query: string }[]>("tq-quote-views", []);
  const hasTeam = team.length > 1;
  const teamName = (id: string | null) => team.find((t) => t.id === id)?.name ?? null;

  const navigate = useCallback((patch: Partial<QuoteFilters>, keepPage = false) => {
    const next = filtersToParams({ ...filters, ...patch, page: keepPage ? (patch.page ?? filters.page) : (patch.page ?? 1) });
    start(() => router.push(`/dashboard/quotes${next.toString() ? `?${next}` : ""}`, { scroll: false }));
  }, [filters, router]);

  // Debounced search
  useEffect(() => {
    if (search === filters.q) return;
    const t = setTimeout(() => navigate({ q: search }), 300);
    return () => clearTimeout(t);
  }, [search, filters.q, navigate]);

  // "/" focuses search
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "/" && !isTyping(document.activeElement) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const setView = (v: QuotesView) => {
    document.cookie = `${QUOTES_VIEW_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
    start(() => router.refresh());
  };

  const open = (r: WorkspaceRow, focus?: "send" | "followup") => {
    setDrawer({ id: r.id, focus });
    rememberRecent({ type: "quote", id: r.id, title: r.title, subtitle: `${r.reference}${r.customer ? ` · ${r.customer.full_name}` : ""}`, href: `/dashboard/quotes/${r.id}` });
  };
  const refresh = () => start(() => router.refresh());

  // ── Actions ──
  const copyLink = async (r: WorkspaceRow) => {
    await navigator.clipboard.writeText(`${location.origin}/q/${r.public_token}`);
    toast.success(r.status === "draft" ? "Link copied — note: customers can open it once the quotation is sent." : "Customer link copied");
  };
  const run = async (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, success: string | ((r: Record<string, unknown>) => string)) => {
    const res = await fn();
    if (!res.ok) return void toast.error(res.error ?? "Something went wrong.");
    toast.success(typeof success === "string" ? success : success(res));
    refresh();
  };
  const move = async (r: WorkspaceRow, to: Stage) => {
    const rule = canMove(r.stage, to);
    if (!rule.ok) { if (rule.reason) toast.error(rule.reason); return; }
    setRows((list) => list.map((x) => (x.id === r.id ? { ...x, stage: to, status: to === "accepted" || to === "rejected" ? to : x.status } : x)));
    const res = await moveQuote(r.id, to);
    if (!res.ok) { toast.error(res.error); setRows(initialRows); return; }
    if (to === "accepted") notifySuccess("quote_accepted", "Quotation accepted", { description: r.title || undefined });
    else toast.success(to === "negotiation" ? "Moved to negotiation" : to === "sent" ? "Moved back to awaiting reply" : "Recorded as declined by you");
    refresh();
  };
  const remove = async (list: WorkspaceRow[]) => {
    const drafts = list.filter((r) => r.status === "draft");
    if (!drafts.length) return void toast.error("Only drafts can be deleted. Archive sent quotations instead — they hold customer history.");
    const skipped = list.length - drafts.length;
    if (!confirm(`Delete ${drafts.length} draft${drafts.length > 1 ? "s" : ""} permanently?${skipped ? `\n\n${skipped} sent quotation${skipped > 1 ? "s" : ""} will be kept.` : ""}`)) return;
    await run(() => deleteDraftQuotes(drafts.map((d) => d.id)), (r) => `Deleted ${r.deleted} draft${r.deleted === 1 ? "" : "s"}`);
  };
  const addTag = async (idsToTag: string[]) => {
    const t = window.prompt("Tag name (e.g. Honeymoon, Europe, VIP)")?.trim();
    if (!t) return;
    await run(() => tagQuotes(idsToTag, [t.slice(0, 40)]), `Tagged ${idsToTag.length} quotation${idsToTag.length > 1 ? "s" : ""} “${t}”`);
  };
  const exportCsv = async (sel?: string[]) => {
    const params = Object.fromEntries(filtersToParams(filters).entries());
    const res = await exportQuotesCsv(sel?.length ? { ids: sel } : { params });
    if (!res.ok) return void toast.error(res.error);
    download(`quotations-${new Date().toISOString().slice(0, 10)}.csv`, res.csv);
    toast.success(`Exported ${res.count} quotation${res.count === 1 ? "" : "s"}`);
  };

  const rowMenu = (r: WorkspaceRow): MenuEntry[] => {
    const archived = Boolean(r.archived_at);
    const status = (to: Stage, label: string): MenuEntry => {
      const rule = canMove(r.stage, to);
      return { label, onSelect: () => void move(r, to), disabled: !rule.ok, hint: !rule.ok && r.stage === to ? "Current" : undefined };
    };
    return [
      { label: "Open details", icon: Eye, onSelect: () => open(r) },
      { label: "Edit in full editor", icon: Pencil, onSelect: () => router.push(`/dashboard/quotes/${r.id}`) },
      { label: "Preview customer page", icon: ExternalLink, onSelect: () => window.open(`/q/${r.public_token}`, "_blank", "noopener") },
      { label: "Copy shareable link", icon: Copy, onSelect: () => void copyLink(r) },
      { label: "Download PDF", icon: FileDown, onSelect: () => window.open(`/q/${r.public_token}?print=1`, "_blank", "noopener") },
      { type: "separator" },
      { label: r.status === "draft" ? "Send to customer" : "Send again", icon: Send, onSelect: () => open(r, "send") },
      { label: "Add follow-up reminder", icon: BellRing, onSelect: () => open(r, "followup") },
      { label: "Duplicate", icon: Copy, onSelect: async () => { const res = await duplicateQuote(r.id); if (res.ok) { toast.success("Duplicated"); router.push(`/dashboard/quotes/${res.id}`); } else toast.error(res.error); } },
      { type: "submenu", label: "Change status", icon: Kanban, items: [status("negotiation", "In negotiation"), status("sent", "Awaiting reply"), status("accepted", "Accepted (by you)"), status("rejected", "Declined (by you)")] },
      { label: "Add tag…", icon: Tag, onSelect: () => void addTag([r.id]) },
      { type: "separator" },
      { label: archived ? "Restore from archive" : "Archive", icon: archived ? ArchiveRestore : Archive, onSelect: () => void run(() => archiveQuotes([r.id], !archived), archived ? "Restored" : "Archived") },
      { label: r.status === "draft" ? "Delete draft" : "Delete (drafts only)", icon: Trash2, danger: true, disabled: r.status !== "draft", onSelect: () => void remove([r]) },
    ];
  };

  // ── Stats strip ──
  const statItems: { label: string; value: string; sub?: string; tab: QuoteTab; tone?: string }[] = [
    { label: "Total", value: String(stats.counts.all ?? 0), tab: "all" },
    { label: "Awaiting response", value: String(stats.awaiting), tab: "open" },
    { label: "Accepted", value: String(stats.counts.accepted ?? 0), tab: "accepted", tone: "text-success" },
    { label: "Needs follow-up", value: String(stats.counts.attention ?? 0), tab: "attention", tone: (stats.counts.attention ?? 0) > 0 ? "text-amber-600 dark:text-amber-400" : undefined },
    { label: "Conversion", value: stats.conversion === null ? "—" : `${stats.conversion}%`, sub: "of sent quotations", tab: "accepted" },
    { label: "Potential profit", value: formatMoney(stats.potentialMain, stats.currency), sub: stats.potentialOther.length ? `+ ${stats.potentialOther.join(" · ")}` : "open quotations · private", tab: "sent" },
  ];

  const visibleCols = COLS.filter((c) => !hidden.includes(c.key) && (c.key !== "assignee" || hasTeam) && (c.key !== "views" || agency.tracking));
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const filterCount = [filters.customer, filters.destination, filters.currency, filters.tag, filters.assignee, filters.createdFrom || filters.createdTo, filters.departFrom || filters.departTo, filters.expiresFrom || filters.expiresTo].filter(Boolean).length;
  const firstRow = (filters.page - 1) * filters.size + 1;
  const pages = Math.max(1, Math.ceil(total / filters.size));

  return (
    <div className="relative">
      {pending && <div className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-primary" aria-hidden />}

      {/* Header */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Quotations</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your sales pipeline — every proposal, its status and what to do next.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => void exportCsv()}><Download className="size-3.5" /> Export</Button>
          <Button asChild size="sm"><Link href="/dashboard/quotes/new"><Plus className="size-3.5" /> New quotation <kbd className="ms-1 hidden rounded bg-white/20 px-1 text-[10px] sm:inline">N</kbd></Link></Button>
        </div>
      </div>

      {/* Stats */}
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6">
        {statItems.map((s) => (
          <button key={s.label} type="button" onClick={() => navigate({ tab: s.tab })} className={cn("bg-card px-4 py-3 text-start transition-colors hover:bg-muted/50", filters.tab === s.tab && s.label !== "Conversion" && s.label !== "Potential profit" && "bg-muted/60")}>
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className={cn("mt-0.5 truncate text-lg font-semibold tracking-tight tabular-nums", s.tone)}>{s.value}</p>
            {s.sub && <p className="truncate text-[11px] text-muted-foreground">{s.sub}</p>}
          </button>
        ))}
      </div>

      {/* Tabs */}
      <div className="scroll-thin -mx-1 mb-3 flex gap-1 overflow-x-auto border-b px-1" role="tablist" aria-label="Quotation status">
        {TABS.map((t) => {
          const n = stats.counts[t.key] ?? 0;
          const on = filters.tab === t.key;
          return (
            <button key={t.key} role="tab" aria-selected={on} type="button" onClick={() => navigate({ tab: t.key })} className={cn("relative inline-flex h-9 shrink-0 items-center gap-1.5 px-2.5 text-[13px] font-medium transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t.key === "attention" && n > 0 && <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />}
              {t.label}
              <span className="rounded bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{n}</span>
              {on && <span className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-foreground" aria-hidden />}
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={searchRef} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, reference, destination or customer…" className="h-9 ps-9 pe-8" aria-label="Search quotations" />
          {search ? <button type="button" onClick={() => setSearch("")} className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search"><X className="size-3.5" /></button>
            : <kbd className="pointer-events-none absolute end-2.5 top-1/2 hidden -translate-y-1/2 rounded border bg-muted px-1 font-mono text-[10px] text-muted-foreground sm:block">/</kbd>}
        </div>
        <Button variant={filterCount ? "secondary" : "outline"} size="sm" className="h-9" onClick={() => setFiltersOpen(true)}><ListFilter className="size-3.5" /> Filters{filterCount > 0 && <span className="rounded-full bg-foreground px-1.5 text-[10px] text-background">{filterCount}</span>}</Button>
        <Menu
          label="Saved views"
          trigger={({ ref, props }) => <Button ref={ref} {...props} variant="outline" size="sm" className="h-9"><Bookmark className="size-3.5" /> Views</Button>}
          items={[
            ...(saved.length ? [{ type: "label" as const, label: "Saved on this device" }, ...saved.map((v) => ({ label: v.name, onSelect: () => start(() => router.push(`/dashboard/quotes${v.query ? `?${v.query}` : ""}`)) }))] : [{ type: "label" as const, label: "No saved views yet" }]),
            { type: "separator" },
            { label: "Save current view…", icon: Plus, onSelect: () => {
              const name = window.prompt("Name this view", TABS.find((t) => t.key === filters.tab)?.label ?? "My view")?.trim();
              if (!name) return;
              const q = filtersToParams({ ...filters, page: 1 }).toString();
              setSaved([...saved.filter((v) => v.name !== name), { name: name.slice(0, 40), query: q }]);
              toast.success(`Saved view “${name}”`);
            } },
            ...(saved.length ? [{ type: "submenu" as const, label: "Delete a view", icon: Trash2, items: saved.map((v) => ({ label: v.name, danger: true, onSelect: () => setSaved(saved.filter((x) => x.name !== v.name)) })) }] : []),
          ]}
        />
        <div className="ms-auto flex items-center gap-2">
          {view === "table" && (
            <Menu
              label="Table settings"
              trigger={({ ref, props }) => <Button ref={ref} {...props} variant="outline" size="sm" className="h-9"><SlidersHorizontal className="size-3.5" /><span className="sr-only sm:not-sr-only">Display</span></Button>}
              items={[
                { type: "label", label: "Density" },
                { label: "Comfortable", icon: density === "comfortable" ? Check : Rows3, onSelect: () => setDensity("comfortable") },
                { label: "Compact", icon: density === "compact" ? Check : Rows3, onSelect: () => setDensity("compact") },
                { type: "separator" },
                { type: "label", label: "Columns" },
                ...COLS.filter((c) => !c.required && (c.key !== "assignee" || hasTeam) && (c.key !== "views" || agency.tracking)).map((c) => ({
                  label: c.label, icon: hidden.includes(c.key) ? undefined : Check,
                  onSelect: () => setHidden(hidden.includes(c.key) ? hidden.filter((k) => k !== c.key) : [...hidden, c.key]),
                })),
                { type: "separator" },
                { label: "Reset column widths", onSelect: () => setWidths({}) },
              ]}
            />
          )}
          <div className="inline-flex rounded-lg border bg-muted p-0.5" role="radiogroup" aria-label="View">
            {([["table", Rows3, "Table"], ["board", Kanban, "Pipeline"], ["cards", LayoutGrid, "Cards"]] as const).map(([v, Icon, label]) => (
              <button key={v} type="button" role="radio" aria-checked={view === v} title={label} onClick={() => setView(v)} className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition", view === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                <Icon className="size-3.5" /><span className="hidden md:inline">{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active filter chips */}
      {filterCount > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          {filters.customer && <Chip onRemove={() => navigate({ customer: "" })}>Customer: {customers.find((c) => c.id === filters.customer)?.full_name ?? "Selected"}</Chip>}
          {filters.destination && <Chip onRemove={() => navigate({ destination: "" })}>Destination: {filters.destination}</Chip>}
          {filters.currency && <Chip onRemove={() => navigate({ currency: "" })}>Currency: {filters.currency}</Chip>}
          {filters.tag && <Chip onRemove={() => navigate({ tag: "" })}>Tag: {filters.tag}</Chip>}
          {filters.assignee && <Chip onRemove={() => navigate({ assignee: "" })}>Assigned: {filters.assignee === "none" ? "Nobody" : teamName(filters.assignee)}</Chip>}
          {(filters.createdFrom || filters.createdTo) && <Chip onRemove={() => navigate({ createdFrom: "", createdTo: "" })}>Created {filters.createdFrom || "…"} → {filters.createdTo || "…"}</Chip>}
          {(filters.departFrom || filters.departTo) && <Chip onRemove={() => navigate({ departFrom: "", departTo: "" })}>Departs {filters.departFrom || "…"} → {filters.departTo || "…"}</Chip>}
          {(filters.expiresFrom || filters.expiresTo) && <Chip onRemove={() => navigate({ expiresFrom: "", expiresTo: "" })}>Expires {filters.expiresFrom || "…"} → {filters.expiresTo || "…"}</Chip>}
          <button type="button" className="ms-1 text-muted-foreground hover:text-foreground" onClick={() => navigate({ customer: "", destination: "", currency: "", tag: "", assignee: "", createdFrom: "", createdTo: "", departFrom: "", departTo: "", expiresFrom: "", expiresTo: "" })}>Clear all</button>
        </div>
      )}

      {/* Content */}
      <div className={cn("transition-opacity", pending && "opacity-60")}>
        {rows.length === 0 ? (
          <Empty tab={filters.tab} filtered={Boolean(filters.q || filterCount)} onClear={() => { setSearch(""); navigate({ q: "", tab: "all", customer: "", destination: "", currency: "", tag: "", assignee: "", createdFrom: "", createdTo: "", departFrom: "", departTo: "", expiresFrom: "", expiresTo: "" }); }} />
        ) : view === "board" ? (
          <Board rows={rows} onOpen={open} onMove={move} menu={rowMenu} currency={agency.currency} />
        ) : view === "cards" ? (
          <CardsGrid rows={rows} onOpen={open} menu={rowMenu} />
        ) : (
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="scroll-thin max-h-[calc(100dvh-220px)] overflow-auto">
              <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
                <colgroup>
                  <col style={{ width: 44 }} />
                  {visibleCols.map((c) => <col key={c.key} style={{ width: widths[c.key] ?? c.width }} />)}
                  <col style={{ width: 52 }} />
                </colgroup>
                <thead className="sticky top-0 z-10 bg-card text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="border-b px-3 py-2.5">
                      <input type="checkbox" checked={allSelected} aria-label="Select all on this page" onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))} className="size-3.5 accent-[var(--primary)]" />
                    </th>
                    {visibleCols.map((c) => (
                      <th key={c.key} className={cn("group relative border-b px-3 py-2.5 font-medium", c.align === "end" && "text-end")} aria-sort={c.sort && filters.sort === c.sort ? (filters.dir === "asc" ? "ascending" : "descending") : undefined}>
                        {c.sort ? (
                          <button type="button" onClick={() => navigate({ sort: c.sort, dir: filters.sort === c.sort && filters.dir === "desc" ? "asc" : "desc" }, false)} className={cn("inline-flex items-center gap-1 hover:text-foreground", filters.sort === c.sort && "text-foreground")}>
                            {c.label}
                            {filters.sort === c.sort ? (filters.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowDown className="size-3 opacity-0 group-hover:opacity-40" />}
                          </button>
                        ) : c.label}
                        <Resizer onResize={(dx) => setWidths({ ...widths, [c.key]: Math.max(70, Math.min(600, (widths[c.key] ?? c.width) + dx)) })} label={`Resize ${c.label} column`} value={widths[c.key] ?? c.width} />
                      </th>
                    ))}
                    <th className="border-b px-2 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const sel = selected.has(r.id);
                    const act = lastActivity(r);
                    const n = nights(r.start_date, r.end_date);
                    const py = density === "compact" ? "py-1.5" : "py-2.5";
                    const daysLeft = r.valid_until ? Math.ceil((Date.parse(r.valid_until + "T23:59:59") - Date.now()) / 86_400_000) : null;
                    return (
                      <tr key={r.id} onClick={() => open(r)} className={cn("group cursor-pointer transition-colors", sel ? "bg-primary-soft/50" : "hover:bg-muted/40")}>
                        <td className={cn("border-b px-3", py)} onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={sel} aria-label={`Select ${r.title}`} onChange={() => { const s = new Set(selected); if (sel) s.delete(r.id); else s.add(r.id); setSelected(s); }} className="size-3.5 accent-[var(--primary)]" />
                        </td>
                        {visibleCols.map((c) => (
                          <td key={c.key} className={cn("truncate border-b px-3", py, c.align === "end" && "text-end tabular-nums")}>
                            {c.key === "quote" && (
                              <div className="flex min-w-0 items-center gap-2.5">
                                {density === "comfortable" && (r.cover_image_url ? <SafeImage src={r.cover_image_url} alt="" className="size-9 shrink-0 rounded-md" /> : <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><FileText className="size-4" /></span>)}
                                <div className="min-w-0">
                                  <p className="truncate font-medium">{r.title}</p>
                                  <p className="truncate text-xs text-muted-foreground">{r.reference}{r.destination ? ` · ${r.destination}` : ""}</p>
                                  {r.reason && filters.tab === "attention" && <p className="truncate text-[11px] font-medium text-amber-700 dark:text-amber-400">{r.reason}</p>}
                                </div>
                              </div>
                            )}
                            {c.key === "customer" && (r.customer ? <span className="flex min-w-0 items-center gap-2"><Avatar name={r.customer.full_name} /><span className="truncate">{r.customer.full_name}</span></span> : <span className="text-muted-foreground">—</span>)}
                            {c.key === "dates" && (r.start_date ? <span className="block truncate"><span>{formatDate(r.start_date, "en", { day: "numeric", month: "short" })}{r.end_date && ` – ${formatDate(r.end_date, "en", { day: "numeric", month: "short", year: "2-digit" })}`}</span>{n !== null && <span className="block text-xs text-muted-foreground">{n} nights</span>}</span> : <span className="text-muted-foreground">—</span>)}
                            {c.key === "status" && <span className="inline-flex items-center gap-1.5">{r.stage === "negotiation" ? <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-[11.5px] font-medium text-sky-700 dark:bg-sky-950 dark:text-sky-300">Negotiation</span> : <StatusBadge status={r.status} />}{r.archived_at && <Archive className="size-3 text-muted-foreground" aria-label="Archived" />}</span>}
                            {c.key === "activity" && <span className="block truncate"><span>{act.label}</span><span className="block text-xs text-muted-foreground"><RelativeTime iso={act.at} /></span></span>}
                            {c.key === "views" && <span className="text-muted-foreground">{r.view_count}</span>}
                            {c.key === "total" && <span className="font-medium">{formatMoney(r.total, r.currency)}</span>}
                            {c.key === "profit" && <span className={r.profit < 0 ? "text-danger" : "text-success"}>{formatMoney(r.profit, r.currency)}</span>}
                            {c.key === "expires" && (r.valid_until ? <span className={cn(daysLeft !== null && daysLeft <= 3 && daysLeft >= 0 && ["sent", "viewed"].includes(r.status) && "font-medium text-amber-700 dark:text-amber-400")}>{formatDate(r.valid_until, "en", { day: "numeric", month: "short" })}{daysLeft !== null && daysLeft >= 0 && daysLeft <= 7 && ["sent", "viewed"].includes(r.status) && <span className="block text-xs">in {daysLeft}d</span>}</span> : <span className="text-muted-foreground">—</span>)}
                            {c.key === "tags" && <span className="flex gap-1 overflow-hidden">{r.tags.map((t) => <span key={t} className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px]">{t}</span>)}</span>}
                            {c.key === "assignee" && <span className="truncate text-muted-foreground">{teamName(r.assigned_to) ?? "—"}</span>}
                          </td>
                        ))}
                        <td className={cn("border-b px-2", py)} onClick={(e) => e.stopPropagation()}>
                          <Menu label={`Actions for ${r.title}`} items={rowMenu(r)} trigger={({ ref, props }) => (
                            <button ref={ref} {...props} type="button" className="grid size-8 place-items-center rounded-md text-muted-foreground opacity-60 transition hover:bg-muted hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"><MoreHorizontal className="size-4" /></button>
                          )} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-2.5 text-xs text-muted-foreground">
              <span>{total ? `${firstRow}–${Math.min(total, firstRow + rows.length - 1)} of ${total}` : "0 results"}</span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5">Rows
                  <Select value={String(filters.size)} onChange={(e) => navigate({ size: Number(e.target.value) })} className="h-7 w-[68px] text-xs" aria-label="Rows per page">
                    {[25, 50, 100].map((s) => <option key={s} value={s}>{s}</option>)}
                  </Select>
                </label>
                <span className="tabular-nums">Page {filters.page} / {pages}</span>
                <Button variant="outline" size="icon" className="size-7" disabled={filters.page <= 1} onClick={() => navigate({ page: filters.page - 1 }, true)} aria-label="Previous page"><ChevronLeft className="size-3.5" /></Button>
                <Button variant="outline" size="icon" className="size-7" disabled={filters.page >= pages} onClick={() => navigate({ page: filters.page + 1 }, true)} aria-label="Next page"><ChevronRight className="size-3.5" /></Button>
              </div>
            </div>
          </div>
        )}
        {view !== "table" && total > rows.length && <p className="mt-3 text-center text-xs text-muted-foreground">Showing the {rows.length} most recently updated of {total}. Use filters or the table view for the rest.</p>}
      </div>

      {/* Bulk bar */}
      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 lg:start-[var(--sidebar-w,240px)]" role="region" aria-label="Bulk actions">
          <div className="flex animate-[fade-up_160ms_ease-out] flex-wrap items-center gap-1 rounded-xl border bg-card p-1.5 shadow-2xl">
            <span className="px-2.5 text-sm font-medium tabular-nums">{selected.size} selected</span>
            <Button variant="ghost" size="sm" onClick={() => void exportCsv([...selected])}><Download className="size-3.5" /> Export</Button>
            <Button variant="ghost" size="sm" onClick={() => void addTag([...selected])}><Tag className="size-3.5" /> Tag</Button>
            {hasTeam && (
              <Menu label="Assign" trigger={({ ref, props }) => <Button ref={ref} {...props} variant="ghost" size="sm"><UserPlus className="size-3.5" /> Assign</Button>}
                items={[...team.map((t) => ({ label: t.name, onSelect: () => void run(() => assignQuotes([...selected], t.id), `Assigned to ${t.name}`) })), { type: "separator" as const }, { label: "Unassign", onSelect: () => void run(() => assignQuotes([...selected], null), "Unassigned") }]} />
            )}
            {filters.tab === "archived"
              ? <Button variant="ghost" size="sm" onClick={() => void run(() => archiveQuotes([...selected], false), (r) => `Restored ${r.count}`)}><ArchiveRestore className="size-3.5" /> Restore</Button>
              : <Button variant="ghost" size="sm" onClick={() => void run(() => archiveQuotes([...selected], true), (r) => `Archived ${r.count}`)}><Archive className="size-3.5" /> Archive</Button>}
            <Button variant="ghost" size="sm" className="text-danger hover:text-danger" onClick={() => void remove(selectedRows)} disabled={!selectedRows.some((r) => r.status === "draft")} title="Only drafts can be deleted"><Trash2 className="size-3.5" /> Delete drafts</Button>
            <Button variant="ghost" size="icon" className="size-8" onClick={() => setSelected(new Set())} aria-label="Clear selection"><X className="size-4" /></Button>
          </div>
        </div>
      )}

      <FilterDrawer open={filtersOpen} onClose={() => setFiltersOpen(false)} filters={filters} customers={customers} destinations={destinations} tags={tags} team={hasTeam ? team : []} onApply={(p) => { setFiltersOpen(false); navigate(p); }} />

      <QuoteDrawer
        id={drawer?.id ?? null}
        focus={drawer?.focus}
        onClose={() => setDrawer(null)}
        onChanged={refresh}
        agency={agency}
        tags={tags}
      />
    </div>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────
function Avatar({ name, size = "size-6" }: { name: string; size?: string }) {
  return <span className={cn("grid shrink-0 place-items-center rounded-full bg-muted text-[10px] font-semibold text-foreground/70", size)} aria-hidden>{initials(name)}</span>;
}

function Chip({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border bg-card py-0.5 ps-2.5 pe-1">
      {children}
      <button type="button" onClick={onRemove} className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Remove filter"><X className="size-3" /></button>
    </span>
  );
}

function Resizer({ onResize, label, value }: { onResize: (dx: number) => void; label: string; value: number }) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={70}
      aria-valuemax={600}
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") onResize(-16); if (e.key === "ArrowRight") onResize(16); }}
      onMouseDown={(e) => {
        e.preventDefault();
        let last = e.clientX;
        const mv = (ev: MouseEvent) => { onResize(ev.clientX - last); last = ev.clientX; };
        const up = () => { window.removeEventListener("mousemove", mv); window.removeEventListener("mouseup", up); document.body.style.cursor = ""; };
        document.body.style.cursor = "col-resize";
        window.addEventListener("mousemove", mv);
        window.addEventListener("mouseup", up);
      }}
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-y-1.5 end-0 w-1.5 cursor-col-resize rounded-full opacity-0 transition-opacity group-hover:bg-border group-hover:opacity-100 focus-visible:bg-primary focus-visible:opacity-100"
    />
  );
}

function Empty({ tab, filtered, onClear }: { tab: QuoteTab; filtered: boolean; onClear: () => void }) {
  const msg = filtered ? "No quotations match these filters." : tab === "attention" ? "Nothing needs attention right now — nicely done." : tab === "archived" ? "No archived quotations." : tab === "all" ? "No quotations yet." : "No quotations in this stage.";
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Filter className="size-5" /></span>
      <p className="mt-4 font-medium">{msg}</p>
      <div className="mt-4 flex gap-2">
        {(filtered || tab !== "all") && <Button variant="outline" size="sm" onClick={onClear}>Show all quotations</Button>}
        {tab === "all" && !filtered && <Button asChild size="sm"><Link href="/dashboard/quotes/new"><Plus className="size-3.5" /> Create your first quotation</Link></Button>}
      </div>
    </div>
  );
}

function FilterDrawer({ open, onClose, filters, customers, destinations, tags, team, onApply }: {
  open: boolean; onClose: () => void; filters: QuoteFilters; customers: { id: string; full_name: string }[]; destinations: string[]; tags: string[];
  team: { id: string; name: string }[]; onApply: (p: Partial<QuoteFilters>) => void;
}) {
  const [d, setD] = useState(filters);
  useEffect(() => { if (open) setD(filters); }, [open, filters]);
  const set = (p: Partial<QuoteFilters>) => setD((x) => ({ ...x, ...p }));
  const range = (label: string, a: keyof QuoteFilters, b: keyof QuoteFilters) => (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-foreground/80">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" value={String(d[a] ?? "")} onChange={(e) => set({ [a]: e.target.value })} aria-label={`${label} from`} />
        <Input type="date" value={String(d[b] ?? "")} onChange={(e) => set({ [b]: e.target.value })} aria-label={`${label} to`} />
      </div>
    </div>
  );
  return (
    <Drawer open={open} onClose={onClose} title="Filters" description="Combine any filters, then save the result as a view." width="max-w-[420px]"
      footer={<><Button variant="ghost" onClick={() => onApply({ customer: "", destination: "", currency: "", tag: "", assignee: "", createdFrom: "", createdTo: "", departFrom: "", departTo: "", expiresFrom: "", expiresTo: "" })}>Reset</Button><Button onClick={() => onApply(d)}>Apply filters</Button></>}>
      <div className="space-y-5 p-5">
        <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-foreground/80">Customer</span>
          <Select value={d.customer} onChange={(e) => set({ customer: e.target.value })}><option value="">Any customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</Select>
        </label>
        <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-foreground/80">Destination</span>
          <Input value={d.destination} onChange={(e) => set({ destination: e.target.value })} list="tq-dest-filter" placeholder="e.g. Bali" />
          <datalist id="tq-dest-filter">{destinations.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-foreground/80">Currency</span>
            <Select value={d.currency} onChange={(e) => set({ currency: e.target.value })}><option value="">Any</option>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</Select>
          </label>
          <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-foreground/80">Tag</span>
            <Select value={d.tag} onChange={(e) => set({ tag: e.target.value })}><option value="">Any</option>{tags.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
          </label>
        </div>
        {team.length > 0 && (
          <label className="block"><span className="mb-1.5 block text-[13px] font-medium text-foreground/80">Assigned agent</span>
            <Select value={d.assignee} onChange={(e) => set({ assignee: e.target.value })}><option value="">Anyone</option><option value="none">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          </label>
        )}
        {range("Created", "createdFrom", "createdTo")}
        {range("Departure date", "departFrom", "departTo")}
        {range("Expiration date", "expiresFrom", "expiresTo")}
      </div>
    </Drawer>
  );
}

// ── Pipeline (Kanban) ───────────────────────────────────────────────
function Board({ rows, onOpen, onMove, menu, currency }: { rows: WorkspaceRow[]; onOpen: (r: WorkspaceRow) => void; onMove: (r: WorkspaceRow, to: Stage) => void; menu: (r: WorkspaceRow) => MenuEntry[]; currency: string }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [dragging, setDragging] = useState<WorkspaceRow | null>(null);
  const byStage = useMemo(() => Object.fromEntries(STAGES.map((s) => [s.key, rows.filter((r) => r.stage === s.key)])) as Record<Stage, WorkspaceRow[]>, [rows]);
  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const r = rows.find((x) => x.id === e.active.id);
    const to = e.over?.id as Stage | undefined;
    if (r && to && to !== r.stage) onMove(r, to);
  };
  return (
    <DndContext sensors={sensors} onDragStart={(e) => setDragging(rows.find((x) => x.id === e.active.id) ?? null)} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
      <div className="scroll-thin -mx-4 flex gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" aria-label="Sales pipeline">
        {STAGES.map((s) => {
          const list = byStage[s.key] ?? [];
          const main = list.filter((r) => r.currency === currency).reduce((a, r) => a + Number(r.total), 0);
          const others = new Set(list.filter((r) => r.currency !== currency).map((r) => r.currency)).size;
          const allowed = dragging ? canMove(dragging.stage, s.key) : null;
          return (
            <Column key={s.key} id={s.key} dim={Boolean(dragging && dragging.stage !== s.key && !allowed?.ok)} hint={dragging && dragging.stage !== s.key && allowed && !allowed.ok ? allowed.reason : undefined}>
              <div className="flex items-center justify-between px-1 pb-2">
                <p className="flex items-center gap-2 text-[13px] font-medium"><span className={cn("size-2 rounded-full", s.dot)} />{s.label}<span className="text-xs font-normal text-muted-foreground tabular-nums">{list.length}</span></p>
                <p className="text-[11px] text-muted-foreground tabular-nums">{main ? formatMoney(main, currency).replace(/\.00$/, "") : ""}{others ? ` +${others}` : ""}</p>
              </div>
              <div className="space-y-2">
                {list.map((r) => <BoardCard key={r.id} r={r} onOpen={onOpen} menu={menu} />)}
                {!list.length && <p className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">{s.key === "viewed" || s.key === "expired" ? "Updates automatically" : "Drop here"}</p>}
              </div>
            </Column>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">Drag cards to Negotiation, Accepted or Declined. “Viewed” and “Expired” update automatically from real customer activity and dates.</p>
    </DndContext>
  );
}

function Column({ id, children, dim, hint }: { id: Stage; children: React.ReactNode; dim: boolean; hint?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} aria-label={`${STAGES.find((s) => s.key === id)?.label} column`} title={hint} className={cn("w-[270px] shrink-0 rounded-xl border bg-sidebar p-2 transition-[opacity,box-shadow]", dim && "opacity-40", isOver && !dim && "shadow-[0_0_0_2px_var(--primary)]")}>
      {children}
    </section>
  );
}

function BoardCard({ r, onOpen, menu }: { r: WorkspaceRow; onOpen: (r: WorkspaceRow) => void; menu: (r: WorkspaceRow) => MenuEntry[] }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: r.id });
  const act = lastActivity(r);
  return (
    <article
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn("group relative rounded-lg border bg-card p-3 text-[13px] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-shadow hover:shadow-md", isDragging && "z-50 rotate-1 shadow-xl ring-2 ring-primary/30")}
    >
      <button type="button" onClick={() => onOpen(r)} className="block w-full text-start">
        <p className="truncate pe-6 font-medium">{r.title}</p>
        <p className="truncate text-xs text-muted-foreground">{r.customer?.full_name ?? "No customer"}{r.destination ? ` · ${r.destination}` : ""}</p>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <span className="font-semibold tabular-nums">{formatMoney(r.total, r.currency)}</span>
          <span className={cn("text-xs tabular-nums", r.profit < 0 ? "text-danger" : "text-success")}>{formatMoney(r.profit, r.currency)}</span>
        </div>
        <p className="mt-1.5 text-[11px] text-muted-foreground">{act.label} <RelativeTime iso={act.at} />{r.view_count > 0 && ` · ${r.view_count} view${r.view_count > 1 ? "s" : ""}`}</p>
        {r.reason && <p className="mt-1 truncate text-[11px] font-medium text-amber-700 dark:text-amber-400"><AlertCircle className="me-1 inline size-3" />{r.reason}</p>}
      </button>
      <div className="absolute end-1.5 top-1.5 flex items-center">
        <span {...listeners} {...attributes} aria-label={`Drag ${r.title}`} className="grid size-6 cursor-grab touch-none place-items-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 active:cursor-grabbing"><GripVertical className="size-3.5" /></span>
        <Menu label={`Actions for ${r.title}`} items={menu(r)} trigger={({ ref, props }) => <button ref={ref} {...props} type="button" className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-3.5" /></button>} />
      </div>
    </article>
  );
}

// ── Cards ───────────────────────────────────────────────────────────
function CardsGrid({ rows, onOpen, menu }: { rows: WorkspaceRow[]; onOpen: (r: WorkspaceRow) => void; menu: (r: WorkspaceRow) => MenuEntry[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {rows.map((r) => {
        const n = nights(r.start_date, r.end_date);
        return (
          <article key={r.id} className="group relative overflow-hidden rounded-xl border bg-card transition-shadow hover:shadow-lg">
            <button type="button" onClick={() => onOpen(r)} className="block w-full text-start">
              <div className="relative aspect-[16/9] bg-muted">
                {r.cover_image_url ? <SafeImage src={r.cover_image_url} alt="" className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" /> : <div className="absolute inset-0 grid place-items-center text-muted-foreground"><FileText className="size-6" /></div>}
                <span className="absolute start-2.5 top-2.5">{r.stage === "negotiation" ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11.5px] font-medium text-sky-700">Negotiation</span> : <StatusBadge status={r.status} />}</span>
              </div>
              <div className="p-4">
                <p className="truncate font-medium">{r.title}</p>
                <p className="truncate text-xs text-muted-foreground">{r.reference} · {r.customer?.full_name ?? "No customer"}</p>
                <p className="mt-2 truncate text-xs text-muted-foreground">{r.destination || "—"}{r.start_date && ` · ${formatDate(r.start_date, "en", { day: "numeric", month: "short" })}`}{n !== null && ` · ${n} nights`}</p>
                <div className="mt-3 flex items-baseline justify-between border-t pt-3">
                  <span className="font-semibold tabular-nums">{formatMoney(r.total, r.currency)}</span>
                  <span className={cn("text-xs tabular-nums", r.profit < 0 ? "text-danger" : "text-success")}>profit {formatMoney(r.profit, r.currency)}</span>
                </div>
              </div>
            </button>
            <div className="absolute end-2 top-2">
              <Menu label={`Actions for ${r.title}`} items={menu(r)} trigger={({ ref, props }) => <button ref={ref} {...props} type="button" className="grid size-8 place-items-center rounded-md bg-card/90 text-muted-foreground shadow-sm backdrop-blur hover:text-foreground"><MoreHorizontal className="size-4" /></button>} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

