"use client";
import { TourButton } from "@/components/onboarding/tour-button";
import { RelativeTime } from "@/components/ui/relative-time";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Archive, ArchiveRestore, BellRing, Download, Eye, FilePlus2, LayoutGrid, Mail, MessageCircle, MoreHorizontal, Pencil, Plus, Rows3, Search, StickyNote,
  Tag, Trash2, Upload, UserCheck, UserRound, Users, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { SEGMENTS, SEGMENT_ORDER, toCsv, type Segment } from "@/lib/crm";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn, initials, timeAgo, whatsappNumber } from "@/lib/utils";
import type { Customer } from "@/lib/types";
import type { CustomerFacts } from "@/lib/customer-stats";
import { archiveCustomers, deleteCustomers, setCustomerStatus, tagCustomers } from "./actions";
import { CustomerForm } from "./customer-form";
import { CustomerDrawer } from "./customer-drawer";
import { ImportDialog } from "./import-dialog";
import { rememberRecent } from "@/lib/recent";

export type CustomerRow = Customer & { tags: string[]; facts: CustomerFacts; attention: string | null };
type Tab = "all" | Segment | "followup" | "archived";
type Sort = "activity" | "name" | "created" | "quotes" | "accepted";

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);
const money = (m: Record<string, number>) => Object.entries(m).map(([c, v]) => formatMoney(v, c).replace(/\.00$/, "")).join(" · ");

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function CustomersWorkspace({ rows, stats, tags, countries, defaultCurrency }: {
  rows: CustomerRow[];
  stats: { total: number; newThisMonth: number; activeLeads: number; returning: number; followUp: number; withAccepted: number };
  tags: string[]; countries: string[]; defaultCurrency: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState<Sort>("activity");
  const [view, setView] = useState<"table" | "cards">("table");
  const [newThisMonth, setNewThisMonth] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<{ open: boolean; customer: Customer | null; name?: string }>({ open: false, customer: null });
  const [drawer, setDrawer] = useState<{ row: CustomerRow; focus?: "note" | "followup" } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { try { const v = localStorage.getItem("tq-customers-view"); if (v === "cards") setView("cards"); } catch { /* ignore */ } }, []);
  const changeView = (v: "table" | "cards") => { setView(v); try { localStorage.setItem("tq-customers-view", v); } catch { /* ignore */ } };

  // ?new=1 (from the Home / Overview "Add customer" shortcuts) opens the form once, then cleans the URL. &name= pre-fills the name.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("new") !== "1") return;
    setForm({ open: true, customer: null, name: (url.searchParams.get("name") ?? "").slice(0, 120) });
    url.searchParams.delete("new");
    url.searchParams.delete("name");
    window.history.replaceState(null, "", url.pathname + (url.search || ""));
  }, []);

  // N (via the command menu) opens Add customer; "/" focuses search
  useEffect(() => {
    const add = () => setForm({ open: true, customer: null });
    const key = (e: KeyboardEvent) => { if (e.key === "/" && !isTyping(document.activeElement) && !e.metaKey && !e.ctrlKey) { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener("tq:new-customer", add);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("tq:new-customer", add); window.removeEventListener("keydown", key); };
  }, []);

  // Keep the drawer in sync after refreshes
  useEffect(() => { if (drawer) { const fresh = rows.find((r) => r.id === drawer.row.id); if (fresh && fresh !== drawer.row) setDrawer({ ...drawer, row: fresh }); } }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthStart = useMemo(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(), []);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: 0, followup: 0, archived: 0 };
    for (const r of rows) {
      if (r.archived_at) { c.archived!++; continue; }
      c.all!++;
      c[r.facts.segment] = (c[r.facts.segment] ?? 0) + 1;
      if (r.attention) c.followup!++;
    }
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (tab === "archived" ? !r.archived_at : r.archived_at) return false;
      if (tab === "followup" && !r.attention) return false;
      if (tab !== "all" && tab !== "followup" && tab !== "archived" && r.facts.segment !== tab) return false;
      if (newThisMonth && r.created_at < monthStart) return false;
      if (tag && !r.tags.includes(tag)) return false;
      if (country && r.country !== country) return false;
      if (t && ![r.full_name, r.email, r.phone, r.country, ...r.tags].some((v) => v?.toLowerCase().includes(t))) return false;
      return true;
    });
    return list.sort((a, b) =>
      sort === "name" ? a.full_name.localeCompare(b.full_name)
      : sort === "created" ? b.created_at.localeCompare(a.created_at)
      : sort === "quotes" ? b.facts.quotes - a.facts.quotes
      : sort === "accepted" ? b.facts.accepted - a.facts.accepted
      : b.facts.lastActivity.localeCompare(a.facts.lastActivity),
    );
  }, [rows, tab, q, tag, country, sort, newThisMonth, monthStart]);

  useEffect(() => setSelected(new Set()), [tab, q, tag, country]);

  const refresh = useCallback(() => start(() => router.refresh()), [router]);
  const run = async (fn: () => Promise<{ ok: boolean; error?: string } & Record<string, unknown>>, msg: string) => {
    const r = await fn();
    if (!r.ok) return void toast.error(r.error ?? "Something went wrong.");
    toast.success(msg);
    refresh();
  };
  const open = (r: CustomerRow, focus?: "note" | "followup") => {
    setDrawer({ row: r, focus });
    rememberRecent({ type: "customer", id: r.id, title: r.full_name, subtitle: [r.email, r.country].filter(Boolean).join(" · ") || "Customer", href: `/dashboard/customers/${r.id}` });
  };
  const addTag = async (ids: string[]) => {
    const t = window.prompt("Tag name (e.g. Honeymoon, VIP, Europe)")?.trim();
    if (t) await run(() => tagCustomers(ids, [t]), `Tagged ${ids.length} customer${ids.length > 1 ? "s" : ""} “${t}”`);
  };
  const remove = async (list: CustomerRow[]) => {
    if (!confirm(`Permanently delete ${list.length === 1 ? list[0]!.full_name : `${list.length} customers`}? Their personal data will be erased. This cannot be undone.`)) return;
    const r = await deleteCustomers(list.map((x) => x.id));
    if (r.ok) { toast.success(`Deleted ${r.deleted}`); refresh(); return; }
    if ("linked" in r) {
      if (!confirm(`${r.linked} quotation${r.linked === 1 ? " is" : "s are"} linked to ${list.length === 1 ? "this customer" : "these customers"}.\n\nArchiving keeps everything. Delete anyway? The quotations are kept but will no longer show the customer.`)) return;
      const r2 = await deleteCustomers(list.map((x) => x.id), { unlinkQuotes: true });
      if (r2.ok) { toast.success(`Deleted ${r2.deleted}`); refresh(); } else toast.error(r2.error);
      return;
    }
    toast.error(r.error);
  };
  const exportCsv = (list: CustomerRow[]) => {
    download(`customers-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([
      ["Name", "Email", "Phone", "Country", "Type", "Tags", "Quotations", "Accepted", "Accepted value", "Last activity", "Next follow-up", "Preferred language", "Preferred currency", "Created"],
      ...list.map((r) => [r.full_name, r.email, r.phone, r.country, SEGMENTS[r.facts.segment].label, r.tags.join("|"), r.facts.quotes, r.facts.accepted, money(r.facts.acceptedValue), r.facts.lastActivity.slice(0, 10), r.facts.nextFollowUp ?? "", r.preferred_language, r.preferred_currency, r.created_at.slice(0, 10)]),
    ]));
    toast.success(`Exported ${list.length} customer${list.length === 1 ? "" : "s"}`);
  };

  const rowMenu = (r: CustomerRow): MenuEntry[] => {
    const wa = whatsappNumber(r.phone);
    return [
      { label: "Quick view", icon: Eye, onSelect: () => open(r) },
      { label: "View full profile", icon: UserRound, onSelect: () => router.push(`/dashboard/customers/${r.id}`) },
      { label: "Create quotation", icon: FilePlus2, onSelect: () => router.push(`/dashboard/quotes/new?customer=${r.id}`) },
      { label: "Edit information", icon: Pencil, onSelect: () => setForm({ open: true, customer: r }) },
      { type: "separator" },
      { label: "Open WhatsApp", icon: MessageCircle, disabled: !wa, onSelect: () => window.open(`https://wa.me/${wa}`, "_blank", "noopener") },
      { label: "Send email", icon: Mail, disabled: !r.email, onSelect: () => { window.location.href = `mailto:${r.email}`; } },
      { label: "Add note", icon: StickyNote, onSelect: () => open(r, "note") },
      { label: "Schedule follow-up", icon: BellRing, onSelect: () => open(r, "followup") },
      { label: "Add tag…", icon: Tag, onSelect: () => void addTag([r.id]) },
      { type: "submenu", label: "Set customer type", icon: UserCheck, items: [{ label: "Automatic", onSelect: () => void run(() => setCustomerStatus([r.id], null), "Customer type set to automatic") }, { type: "separator" }, ...SEGMENT_ORDER.map((s) => ({ label: SEGMENTS[s].label, onSelect: () => void run(() => setCustomerStatus([r.id], s), `Marked as ${SEGMENTS[s].label}`) }))] },
      { type: "separator" },
      { label: r.archived_at ? "Restore" : "Archive", icon: r.archived_at ? ArchiveRestore : Archive, onSelect: () => void run(() => archiveCustomers([r.id], !r.archived_at), r.archived_at ? "Restored" : "Archived") },
      { label: "Delete…", icon: Trash2, danger: true, onSelect: () => void remove([r]) },
    ];
  };

  const statItems: { label: string; value: number; onClick: () => void; active: boolean; tone?: string }[] = [
    { label: "Total customers", value: stats.total, onClick: () => { setTab("all"); setNewThisMonth(false); }, active: tab === "all" && !newThisMonth },
    { label: "New this month", value: stats.newThisMonth, onClick: () => { setTab("all"); setNewThisMonth(true); }, active: newThisMonth },
    { label: "Active leads", value: stats.activeLeads, onClick: () => { setTab("active_lead"); setNewThisMonth(false); }, active: tab === "active_lead" },
    { label: "Returning", value: stats.returning, onClick: () => { setTab("returning"); setNewThisMonth(false); }, active: tab === "returning" },
    { label: "Need follow-up", value: stats.followUp, onClick: () => { setTab("followup"); setNewThisMonth(false); }, active: tab === "followup", tone: stats.followUp ? "text-amber-600 dark:text-amber-400" : undefined },
    { label: "With accepted quotes", value: stats.withAccepted, onClick: () => { setTab("all"); setSort("accepted"); setNewThisMonth(false); }, active: false, tone: "text-success" },
  ];
  const tabs: { key: Tab; label: string }[] = [
    { key: "all", label: "All" }, { key: "followup", label: "Needs follow-up" },
    ...SEGMENT_ORDER.map((s) => ({ key: s as Tab, label: SEGMENTS[s].label })),
    { key: "archived", label: "Archived" },
  ];
  const selectedRows = visible.filter((r) => selected.has(r.id));
  const allSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));
  const filtered = Boolean(q || tag || country || newThisMonth);

  return (
    <div className="relative">
      {pending && <div className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-primary" aria-hidden />}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
          <p className="mt-1 text-sm text-muted-foreground">Travelers, their history and what to do next.</p>
        </div>
        <div data-tour="cust-actions" className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}><Upload className="size-3.5" /> Import</Button>
          <Button variant="outline" size="sm" onClick={() => exportCsv(visible)} disabled={!visible.length}><Download className="size-3.5" /> Export</Button>
          <Button size="sm" onClick={() => setForm({ open: true, customer: null })}><Plus className="size-3.5" /> Add customer <kbd className="ms-1 hidden rounded bg-white/20 px-1 text-[10px] sm:inline">N</kbd></Button>
        </div>
      </div>

      <div data-tour="cust-stats" className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6">
        {statItems.map((s) => (
          <button key={s.label} type="button" onClick={s.onClick} className={cn("bg-card px-4 py-3 text-start transition-colors hover:bg-muted/50", s.active && "bg-muted/60")}>
            <p className="text-xs text-muted-foreground">{s.label}</p>
            <p className={cn("mt-0.5 text-lg font-semibold tracking-tight tabular-nums", s.tone)}>{s.value}</p>
          </button>
        ))}
      </div>

      <div className="scroll-thin -mx-1 mb-3 flex gap-1 overflow-x-auto border-b px-1" role="tablist" aria-label="Customer segments" data-tour="cust-segments">
        {tabs.map((t) => {
          const on = tab === t.key;
          return (
            <button key={t.key} role="tab" aria-selected={on} type="button" onClick={() => { setTab(t.key); setNewThisMonth(false); }} className={cn("relative inline-flex h-9 shrink-0 items-center gap-1.5 px-2.5 text-[13px] font-medium", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {t.key === "followup" && (counts.followup ?? 0) > 0 && <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />}
              {t.label}<span className="rounded bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{counts[t.key] ?? 0}</span>
              {on && <span className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-foreground" aria-hidden />}
            </button>
          );
        })}
      </div>

      <div data-tour="cust-search" className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, country or tag…" className="h-9 ps-9 pe-8" aria-label="Search customers" />
          {q && <button type="button" onClick={() => setQ("")} className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search"><X className="size-3.5" /></button>}
        </div>
        <Select value={tag} onChange={(e) => setTag(e.target.value)} className="h-9 w-[140px] text-[13px]" aria-label="Filter by tag"><option value="">All tags</option>{tags.map((t) => <option key={t} value={t}>{t}</option>)}</Select>
        <Select value={country} onChange={(e) => setCountry(e.target.value)} className="h-9 w-[150px] text-[13px]" aria-label="Filter by country"><option value="">All countries</option>{countries.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 w-[150px] text-[13px]" aria-label="Sort">
          <option value="activity">Recent activity</option><option value="name">Name A–Z</option><option value="created">Newest</option><option value="quotes">Most quotations</option><option value="accepted">Most accepted</option>
        </Select>
        <div className="ms-auto inline-flex rounded-lg border bg-muted p-0.5" role="radiogroup" aria-label="View">
          {([["table", Rows3, "Table"], ["cards", LayoutGrid, "Cards"]] as const).map(([v, Icon, label]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => changeView(v)} className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium", view === v ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}><Icon className="size-3.5" /><span className="hidden md:inline">{label}</span></button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div data-tour="cust-list" className="flex flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Users className="size-5" /></span>
          <p className="mt-4 font-medium">{rows.length === 0 ? "No customers yet" : filtered || tab !== "all" ? "No customers match" : "Nothing here"}</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">{rows.length === 0 ? "Add your first traveler, import a CSV from your current CRM, or create one straight from a quotation." : "Try a different search or segment."}</p>
          <div className="mt-4 flex gap-2">
            {rows.length === 0 ? <><Button size="sm" onClick={() => setForm({ open: true, customer: null })}><Plus className="size-3.5" /> Add customer</Button><Button size="sm" variant="outline" onClick={() => setImportOpen(true)}><Upload className="size-3.5" /> Import CSV</Button><TourButton tour="customers">Tour</TourButton></>
              : <Button size="sm" variant="outline" onClick={() => { setTab("all"); setQ(""); setTag(""); setCountry(""); setNewThisMonth(false); }}>Show all customers</Button>}
          </div>
        </div>
      ) : view === "cards" ? (
        <div data-tour="cust-list" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {visible.map((r) => (
            <article key={r.id} className="group relative rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
              <button type="button" onClick={() => open(r)} className="block w-full text-start">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">{initials(r.full_name)}</span>
                  <div className="min-w-0"><p className="truncate font-medium">{r.full_name}</p><p className="truncate text-xs text-muted-foreground">{[r.country, r.email].filter(Boolean).join(" · ") || "No contact details"}</p></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1"><SegmentBadge s={r.facts.segment} />{r.tags.slice(0, 3).map((t) => <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{t}</span>)}</div>
                <div className="mt-3 grid grid-cols-3 border-t pt-3 text-center text-xs">
                  <div><p className="text-muted-foreground">Quotes</p><p className="font-semibold tabular-nums">{r.facts.quotes}</p></div>
                  <div><p className="text-muted-foreground">Accepted</p><p className="font-semibold tabular-nums">{r.facts.accepted}</p></div>
                  <div><p className="text-muted-foreground">Active</p><p className="font-semibold" suppressHydrationWarning>{timeAgo(r.facts.lastActivity).replace(" ago", "")}</p></div>
                </div>
                {r.attention && <p className="mt-2 truncate text-[11px] font-medium text-amber-700 dark:text-amber-400">{r.attention}</p>}
              </button>
              <div className="absolute end-2 top-2"><Menu label={`Actions for ${r.full_name}`} items={rowMenu(r)} trigger={({ ref, props }) => <button ref={ref} {...props} type="button" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-4" /></button>} /></div>
            </article>
          ))}
        </div>
      ) : (
        <div data-tour="cust-list" className="overflow-hidden rounded-xl border bg-card">
          <div className="scroll-thin max-h-[calc(100dvh-220px)] overflow-auto">
            <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-sm">
              <thead className="sticky top-0 z-10 bg-card text-left text-xs text-muted-foreground">
                <tr>
                  <th className="w-10 border-b px-3 py-2.5"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(visible.map((r) => r.id)))} aria-label="Select all" className="size-3.5 accent-[var(--primary)]" /></th>
                  <th className="border-b px-3 py-2.5 font-medium">Customer</th>
                  <th className="border-b px-3 py-2.5 font-medium">Country</th>
                  <th className="border-b px-3 py-2.5 font-medium">Contact</th>
                  <th className="border-b px-3 py-2.5 font-medium">Type</th>
                  <th className="border-b px-3 py-2.5 text-end font-medium">Quotes</th>
                  <th className="border-b px-3 py-2.5 text-end font-medium">Accepted</th>
                  <th className="border-b px-3 py-2.5 text-end font-medium">Accepted value</th>
                  <th className="border-b px-3 py-2.5 font-medium">Last activity</th>
                  <th className="border-b px-3 py-2.5 font-medium">Follow-up</th>
                  <th className="w-12 border-b px-2 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const sel = selected.has(r.id);
                  const wa = whatsappNumber(r.phone);
                  return (
                    <tr key={r.id} onClick={() => open(r)} className={cn("group cursor-pointer transition-colors", sel ? "bg-primary-soft/50" : "hover:bg-muted/40")}>
                      <td className="border-b px-3 py-2.5" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel} onChange={() => { const s = new Set(selected); if (sel) s.delete(r.id); else s.add(r.id); setSelected(s); }} aria-label={`Select ${r.full_name}`} className="size-3.5 accent-[var(--primary)]" /></td>
                      <td className="max-w-[260px] border-b px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold">{initials(r.full_name)}</span>
                          <div className="min-w-0"><p className="truncate font-medium">{r.full_name}</p>{r.tags.length > 0 && <p className="truncate text-[11px] text-muted-foreground">{r.tags.join(" · ")}</p>}</div>
                        </div>
                      </td>
                      <td className="border-b px-3 py-2.5 text-muted-foreground">{r.country ?? "—"}</td>
                      <td className="border-b px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-0.5">
                          {r.email ? <a href={`mailto:${r.email}`} title={r.email} aria-label={`Email ${r.full_name}`} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Mail className="size-3.5" /></a> : <span className="size-7" />}
                          {wa ? <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" title={r.phone ?? ""} aria-label={`WhatsApp ${r.full_name}`} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><MessageCircle className="size-3.5" /></a> : <span className="size-7" />}
                          <span className="ms-1 max-w-[150px] truncate text-xs text-muted-foreground">{r.email ?? r.phone ?? "—"}</span>
                        </div>
                      </td>
                      <td className="border-b px-3 py-2.5"><SegmentBadge s={r.facts.segment} manual={Boolean(r.status)} /></td>
                      <td className="border-b px-3 py-2.5 text-end tabular-nums">{r.facts.quotes}</td>
                      <td className="border-b px-3 py-2.5 text-end tabular-nums">{r.facts.accepted}</td>
                      <td className="border-b px-3 py-2.5 text-end text-[13px] tabular-nums">{money(r.facts.acceptedValue) || <span className="text-muted-foreground">—</span>}</td>
                      <td className="border-b px-3 py-2.5 text-muted-foreground"><RelativeTime iso={r.facts.lastActivity} /></td>
                      <td className="border-b px-3 py-2.5">{r.facts.nextFollowUp ? <span className={cn("text-[13px]", r.facts.overdue && "font-medium text-danger")}>{formatDate(r.facts.nextFollowUp, "en", { day: "numeric", month: "short" })}</span> : r.attention ? <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">{r.attention.split(" · ")[0]}</span> : <span className="text-muted-foreground">—</span>}</td>
                      <td className="border-b px-2 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <Menu label={`Actions for ${r.full_name}`} items={rowMenu(r)} trigger={({ ref, props }) => <button ref={ref} {...props} type="button" className="grid size-8 place-items-center rounded-md text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"><MoreHorizontal className="size-4" /></button>} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">{visible.length} of {counts.all} customers{tab === "archived" ? " (archived)" : ""}</p>
        </div>
      )}

      {selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 lg:start-[var(--sidebar-w,240px)]" role="region" aria-label="Bulk actions">
          <div className="flex animate-[fade-up_160ms_ease-out] flex-wrap items-center gap-1 rounded-xl border bg-card p-1.5 shadow-2xl">
            <span className="px-2.5 text-sm font-medium tabular-nums">{selected.size} selected</span>
            <Button variant="ghost" size="sm" onClick={() => exportCsv(selectedRows)}><Download className="size-3.5" /> Export</Button>
            <Button variant="ghost" size="sm" onClick={() => void addTag([...selected])}><Tag className="size-3.5" /> Tag</Button>
            <Menu label="Set type" trigger={({ ref, props }) => <Button ref={ref} {...props} variant="ghost" size="sm"><UserCheck className="size-3.5" /> Type</Button>}
              items={[{ label: "Automatic", onSelect: () => void run(() => setCustomerStatus([...selected], null), "Set to automatic") }, { type: "separator" }, ...SEGMENT_ORDER.map((s) => ({ label: SEGMENTS[s].label, onSelect: () => void run(() => setCustomerStatus([...selected], s), `Marked as ${SEGMENTS[s].label}`) }))]} />
            {tab === "archived"
              ? <Button variant="ghost" size="sm" onClick={() => void run(() => archiveCustomers([...selected], false), "Restored")}><ArchiveRestore className="size-3.5" /> Restore</Button>
              : <Button variant="ghost" size="sm" onClick={() => void run(() => archiveCustomers([...selected], true), "Archived")}><Archive className="size-3.5" /> Archive</Button>}
            <Button variant="ghost" size="sm" className="text-danger hover:text-danger" onClick={() => void remove(selectedRows)}><Trash2 className="size-3.5" /> Delete</Button>
            <Button variant="ghost" size="icon" className="size-8" onClick={() => setSelected(new Set())} aria-label="Clear selection"><X className="size-4" /></Button>
          </div>
        </div>
      )}

      <CustomerForm open={form.open} customer={form.customer} initialName={form.name} onClose={() => setForm({ open: false, customer: null })} allTags={tags} defaultCurrency={defaultCurrency} />
      <CustomerDrawer row={drawer?.row ?? null} focus={drawer?.focus} onClose={() => setDrawer(null)} onEdit={(c) => { setDrawer(null); setForm({ open: true, customer: c }); }} onChanged={refresh} />
      <ImportDialog open={importOpen} onClose={() => setImportOpen(false)} existing={rows.map((r) => ({ id: r.id, full_name: r.full_name, email: r.email, phone: r.phone }))} />
    </div>
  );
}

export function SegmentBadge({ s, manual }: { s: Segment; manual?: boolean }) {
  const m = SEGMENTS[s];
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium", m.tone)} title={manual ? "Set manually" : `Automatic: ${m.hint}`}>{m.label}</span>;
}
