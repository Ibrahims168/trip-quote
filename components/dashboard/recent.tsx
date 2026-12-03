"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDownUp, Columns2, Copy, CopyPlus, ExternalLink, FileText, MoreHorizontal, Pencil, Search, X } from "lucide-react";
import { Menu } from "@/components/ui/menu";
import { StatusBadge } from "@/components/app/bits";
import { RelativeTime } from "@/components/ui/relative-time";
import { duplicateQuote } from "@/app/dashboard/quotes/actions";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { EmptyState, Pills, WidgetCard } from "./frame";
import type { RecentRow } from "./workspace";

type Filter = "all" | "draft" | "open" | "accepted" | "expiring";
type Sort = "activity" | "total" | "expires";
const PAGE = 8;

const FILTERS: { value: Filter; label: string; match: (r: RecentRow, today: string, soon: string) => boolean }[] = [
  { value: "all", label: "All", match: () => true },
  { value: "draft", label: "Drafts", match: (r) => r.status === "draft" },
  { value: "open", label: "Awaiting", match: (r) => r.status === "sent" || r.status === "viewed" },
  { value: "expiring", label: "Expiring", match: (r, t, s) => (r.status === "sent" || r.status === "viewed") && !!r.valid_until && r.valid_until >= t && r.valid_until <= s },
  { value: "accepted", label: "Won", match: (r) => r.status === "accepted" },
];

function expiryLabel(d: string | null, today: string) {
  if (!d) return "—";
  const n = Math.round((Date.parse(d + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
  if (n < 0) return new Date(d + "T00:00:00").toLocaleDateString("en", { day: "numeric", month: "short" });
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n <= 7) return `In ${n} days`;
  return new Date(d + "T00:00:00").toLocaleDateString("en", { day: "numeric", month: "short" });
}

export function RecentQuotes({ rows }: { rows: RecentRow[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("activity");
  const [limit, setLimit] = useState(PAGE);
  const [busy, start] = useTransition();
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const def = FILTERS.find((f) => f.value === filter)!;
    const out = rows.filter((r) => def.match(r, today, soon) && (!term || [r.title, r.reference, r.customer ?? "", r.destination].some((s) => s.toLowerCase().includes(term))));
    if (sort === "total") out.sort((a, b) => b.total - a.total);
    else if (sort === "expires") out.sort((a, b) => (a.valid_until ?? "9999").localeCompare(b.valid_until ?? "9999"));
    else out.sort((a, b) => b.activity_at.localeCompare(a.activity_at));
    return out;
  }, [rows, q, filter, sort, today, soon]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.value, rows.filter((r) => f.match(r, today, soon)).length])) as Record<Filter, number>, [rows, today, soon]);

  const duplicate = (id: string) => start(async () => {
    const r = await duplicateQuote(id);
    if (!r.ok) { toast.error(r.error); return; }
    toast.success("Quotation duplicated — opening the copy");
    router.push(`/dashboard/quotes/${r.id}`);
  });

  const sortLabel = { activity: "Last activity", total: "Highest value", expires: "Expiring first" }[sort];

  return (
    <WidgetCard
      title="Recent quotations"
      icon={FileText}
      labelledBy="w-recent"
      actions={
        <Menu
          label="Sort quotations"
          items={[
            { label: "Last activity", onSelect: () => setSort("activity") },
            { label: "Highest value", onSelect: () => setSort("total") },
            { label: "Expiring first", onSelect: () => setSort("expires") },
          ]}
          trigger={({ ref, props }) => (
            <button ref={ref} type="button" {...props} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ArrowDownUp className="size-3.5" /> <span className="hidden @md:inline">{sortLabel}</span>
            </button>
          )}
        />
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          <Link href="/dashboard/quotes" className="text-xs font-medium text-muted-foreground hover:text-foreground">View all quotations →</Link>
          {list.length > limit && <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="text-xs font-medium text-muted-foreground hover:text-foreground">Show more ({list.length - limit})</button>}
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b px-[var(--pad)] py-2">
        <label className="relative flex min-w-[160px] flex-1 items-center">
          <span className="sr-only">Search recent quotations</span>
          <Search className="pointer-events-none absolute start-2 size-3.5 text-muted-foreground" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search customer, destination, reference…" className="h-7 w-full rounded-md border bg-background ps-7 pe-7 text-xs outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/20" />
          {q && <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute end-1.5 grid size-4 place-items-center rounded text-muted-foreground hover:text-foreground"><X className="size-3" /></button>}
        </label>
        <Pills label="Filter quotations" value={filter} onChange={(v) => { setFilter(v); setLimit(PAGE); }} options={FILTERS.map((f) => ({ value: f.value, label: f.label, count: f.value === "all" ? undefined : counts[f.value] }))} />
      </div>

      {list.length === 0 ? (
        rows.length === 0
          ? <EmptyState icon={FileText} title="No quotations yet"><Link href="/dashboard/quotes/new" className="font-medium text-primary hover:underline">Create your first one</Link> — it takes about a minute.</EmptyState>
          : <EmptyState icon={Search} title="No matches">Try a different search or filter.</EmptyState>
      ) : (
        <div role="table" aria-label="Recent quotations" className={cn("transition-opacity", busy && "opacity-60")}>
          <div role="row" className="hidden grid-cols-[minmax(0,1fr)_96px_92px] gap-3 border-b bg-muted/30 px-[var(--pad)] py-1.5 text-[11px] font-medium text-muted-foreground @2xl:grid @2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_96px_110px_92px_28px] @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_96px_120px_84px_100px_28px]">
            <span role="columnheader">Quotation</span>
            <span role="columnheader">Destination</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Last activity</span>
            <span role="columnheader" className="hidden @4xl:block">Expires</span>
            <span role="columnheader" className="text-end">Total</span>
            <span role="columnheader"><span className="sr-only">Actions</span></span>
          </div>
          {list.slice(0, limit).map((r) => (
            <div key={r.id} role="row" className="group relative grid grid-cols-[minmax(0,1fr)_auto_28px] items-center gap-x-3 border-b px-[var(--pad)] py-2 transition-colors last:border-b-0 hover:bg-muted/40 @2xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_96px_110px_92px_28px] @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_96px_120px_84px_100px_28px]">
              <Link href={`/dashboard/quotes/${r.id}`} className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`Open ${r.title}`} />
              <div role="cell" className="min-w-0">
                <p className="truncate text-[13px] font-medium">{r.customer ?? <span className="text-muted-foreground">No customer</span>}</p>
                <p className="truncate text-xs text-muted-foreground">{r.reference} · {r.title}<span className="@2xl:hidden">{r.destination ? ` · ${r.destination}` : ""}</span></p>
              </div>
              <p role="cell" className="hidden truncate text-[13px] text-muted-foreground @2xl:block">{r.destination || "—"}</p>
              <div role="cell" className="hidden @2xl:block"><StatusBadge status={r.status} /></div>
              <p role="cell" className="hidden min-w-0 text-xs @2xl:block"><span className="block truncate text-[11px] text-muted-foreground">{r.activity_label}</span><RelativeTime iso={r.activity_at} className="block truncate" /></p>
              <p role="cell" className={cn("hidden text-xs @4xl:block", r.valid_until && r.valid_until >= today && r.valid_until <= soon && (r.status === "sent" || r.status === "viewed") ? "font-medium text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{r.status === "draft" || r.status === "accepted" ? "—" : expiryLabel(r.valid_until, today)}</p>
              <div role="cell" className="text-end">
                <p className="text-[13px] font-medium tabular-nums">{formatMoney(r.total, r.currency)}</p>
                <div className="flex justify-end @2xl:hidden"><StatusBadge status={r.status} /></div>
              </div>
              <div role="cell" className="relative z-[1]">
                <Menu
                  label={`Actions for ${r.reference}`}
                  items={[
                    { label: "Edit", icon: Pencil, onSelect: () => router.push(`/dashboard/quotes/${r.id}`) },
                    ...(r.link ? [
                      { label: "Preview customer page", icon: ExternalLink, onSelect: () => window.open(r.link!, "_blank", "noopener,noreferrer") },
                      { label: "Copy customer link", icon: Copy, onSelect: async () => { await navigator.clipboard.writeText(r.link!); toast.success("Customer link copied"); } },
                    ] : []),
                    { label: "Duplicate", icon: CopyPlus, onSelect: () => duplicate(r.id) },
                    { label: "Compare with…", icon: Columns2, onSelect: () => router.push(`/dashboard/quotes/compare?ids=${r.id}`) },
                  ]}
                  trigger={({ ref, props, open }) => (
                    <button ref={ref} type="button" {...props} className={cn("grid size-7 place-items-center rounded-md text-muted-foreground opacity-70 transition hover:bg-card hover:text-foreground hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100", open && "bg-card opacity-100")}>
                      <MoreHorizontal className="size-4" />
                    </button>
                  )}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </WidgetCard>
  );
}
