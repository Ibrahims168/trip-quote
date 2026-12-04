"use client";
import { ServiceDetailsEditor } from "@/components/quote/service-details-editor";
import { TourButton } from "@/components/onboarding/tour-button";
import { RelativeTime } from "@/components/ui/relative-time";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  ArrowDownUp, CalendarClock, Check, Clock, Copy, Eye, FileText, Library, Lock, Mail, MapPin, Package, Pencil, Phone, Plus, Search, Star, Trash2, Users, X,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/app/bits";
import { SafeImage } from "@/components/safe-image";
import { CATEGORIES, MEAL_PLANS } from "@/lib/quote-config";
import { HOTEL_CLASSES, MEAL_PLAN_LABELS, PACKAGE_TYPES, TRANSFER_DIRECTIONS, readTripProfile } from "@/lib/trip-profile";
import { LIBRARY_KINDS, LIBRARY_ORDER, searchLibrary, type LibraryItem, type LibraryKind, type PackageData, type ServiceData } from "@/lib/library";
import { deleteLibraryItem, saveLibraryItem, toggleLibraryFavorite } from "./actions";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn, timeAgo } from "@/lib/utils";

type Draft = { id?: string; kind: LibraryKind; title: string; summary: string; favorite: boolean; data: Record<string, unknown> };
type Filter = LibraryKind | "all" | "favorites" | "recent";
type Sort = "recent" | "used" | "name";

const blank = (kind: LibraryKind): Draft => {
  const k = LIBRARY_KINDS[kind];
  const data: Record<string, unknown> =
    k.shape === "service" ? { category: k.category, description: "", details: {}, image_url: null, unit_cost: "", unit_price: "", per_person: false }
    : k.shape === "text" ? { text: "" }
    : k.shape === "destination" ? { destination: "", cover_image_url: "", intro: "" }
    : k.shape === "supplier" ? { contact: "", email: "", phone: "", notes: "" }
    : {};
  return { kind, title: "", summary: "", favorite: false, data };
};

/** Compact relative time for tight table cells: "2d", "3w", "5mo". */
function shortAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 14) return `${Math.round(s / 86400)}d`;
  if (s < 86400 * 60) return `${Math.round(s / 604800)}w`;
  return `${Math.round(s / 2592000)}mo`;
}

const priceOf = (it: LibraryItem) => (LIBRARY_KINDS[it.kind].shape === "service" ? Number((it.data as { unit_price?: number }).unit_price ?? 0) : 0);
const imageOf = (it: LibraryItem) => {
  const d = it.data as { image_url?: string | null; cover_image_url?: string | null };
  return d.image_url || d.cover_image_url || null;
};

function useIsDesktop() {
  const [v, setV] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 1024px)");
    const on = () => setV(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return v;
}

/**
 * "packages": complete reusable travel offers (saved from a quotation).
 * "resources": hotels, flights, transfers, activities, texts and templates — everything else.
 */
export type LibraryScope = "packages" | "resources";

export function LibraryManager({ initial, currency, scope = "resources", initialId }: { initial: LibraryItem[]; currency: string; scope?: LibraryScope; initialId?: string | null }) {
  const packages = scope === "packages";
  const KINDS = packages ? [] : LIBRARY_ORDER.filter((k) => k !== "package");
  const [items, setItems] = useState(initial);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [selected, setSelected] = useState<string | null>(initial.some((i) => i.id === initialId) ? initialId! : initial[0]?.id ?? null);
  const [mobileView, setMobileView] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, start] = useTransition();
  const desktop = useIsDesktop();

  const counts = useMemo(() => Object.fromEntries(LIBRARY_ORDER.map((k) => [k, items.filter((i) => i.kind === k).length])) as Record<LibraryKind, number>, [items]);
  const visible = useMemo(() => {
    let base = items;
    if (filter === "favorites") base = items.filter((i) => i.favorite);
    else if (filter === "recent") base = items.filter((i) => i.last_used_at);
    else if (filter !== "all") base = items.filter((i) => i.kind === filter);
    const found = searchLibrary(base, term);
    if (term) return found;
    return [...found].sort((a, b) =>
      sort === "name" ? a.title.localeCompare(b.title)
      : sort === "used" ? b.use_count - a.use_count
      : (b.last_used_at ?? b.updated_at).localeCompare(a.last_used_at ?? a.updated_at),
    );
  }, [items, filter, term, sort]);

  const current = items.find((i) => i.id === selected) ?? null;

  function view(id: string) {
    setSelected(id);
    if (!desktop) setMobileView(true);
  }

  function save() {
    if (!draft) return;
    const shape = LIBRARY_KINDS[draft.kind].shape;
    const data = { ...draft.data };
    if (shape === "service") {
      data.unit_cost = Number(data.unit_cost) || 0;
      data.unit_price = Number(data.unit_price) || 0;
      data.image_url = (data.image_url as string) || null;
    }
    if (shape === "destination") data.cover_image_url = (data.cover_image_url as string) || null;
    start(async () => {
      const res = await saveLibraryItem({ id: draft.id ?? null, kind: draft.kind, title: draft.title, summary: draft.summary || null, favorite: draft.favorite, data });
      if (!res.ok) return void toast.error(res.error);
      setItems((list) => (draft.id ? list.map((i) => (i.id === res.item.id ? res.item : i)) : [res.item, ...list]));
      setSelected(res.item.id);
      toast.success(draft.id ? "Saved" : "Added to your library");
      setDraft(null);
    });
  }

  async function star(it: LibraryItem) {
    setItems((list) => list.map((i) => (i.id === it.id ? { ...i, favorite: !it.favorite } : i)));
    const r = await toggleLibraryFavorite(it.id, !it.favorite);
    if (!r.ok) {
      toast.error(r.error);
      setItems((list) => list.map((i) => (i.id === it.id ? { ...i, favorite: it.favorite } : i)));
    }
  }

  async function remove(it: LibraryItem) {
    if (!confirm(`Delete “${it.title}” from your library? Quotations that already use it are not affected.`)) return;
    const r = await deleteLibraryItem(it.id);
    if (!r.ok) return void toast.error(r.error);
    setItems((list) => list.filter((i) => i.id !== it.id));
    if (selected === it.id) { setSelected(null); setMobileView(false); }
    toast.success("Deleted");
  }

  const edit = (it: LibraryItem) => { setMobileView(false); setDraft({ id: it.id, kind: it.kind, title: it.title, summary: it.summary ?? "", favorite: it.favorite, data: { ...it.data } }); };
  const setData = (patch: Record<string, unknown>) => setDraft((d) => (d ? { ...d, data: { ...d.data, ...patch } } : d));
  const filterLabel = filter === "all" ? (packages ? "All packages" : "All items") : filter === "favorites" ? "Favorites" : filter === "recent" ? "Recently used" : LIBRARY_KINDS[filter].plural;

  if (!items.length && packages) {
    return (
      <EmptyState
        icon={Package}
        title="No travel packages yet"
        body="A package is a complete trip you sell again and again. Open any quotation and choose “Save as reusable package” from its menu — it appears here, ready to start a new quotation in one click."
        action={<Button asChild><Link href="/dashboard/quotes"><FileText className="size-4" /> Open a quotation</Link></Button>}
      />
    );
  }

  if (!items.length) {
    return (
      <>
        <div data-tour="lib-empty">
        <EmptyState
          icon={Library}
          title="Build your library once, reuse it forever"
          body="Save hotels, transfers, activities and policies you sell often. In any quotation, click “From library” to insert them — or save services straight from a quotation."
          action={<div className="flex flex-wrap justify-center gap-2"><Button onClick={() => setDraft(blank("hotel"))}><Plus className="size-4" /> Add your first hotel</Button><TourButton tour="library" /></div>}
        />
        </div>
        {editor()}
      </>
    );
  }

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[210px_minmax(0,1fr)_400px]">
        {/* Type navigation (desktop XL) */}
        <nav data-tour="lib-types" className="hidden xl:block" aria-label={packages ? "Package filters" : "Library types"}>
          <div className="sticky top-6 space-y-4">
            <div className="space-y-px">
              <NavItem active={filter === "all"} onClick={() => setFilter("all")} icon={packages ? Package : Library} label={packages ? "All packages" : "All items"} count={items.length} />
              <NavItem active={filter === "favorites"} onClick={() => setFilter("favorites")} icon={Star} label="Favorites" count={items.filter((i) => i.favorite).length} />
              <NavItem active={filter === "recent"} onClick={() => setFilter("recent")} icon={Clock} label="Recently used" count={items.filter((i) => i.last_used_at).length} />
            </div>
            {KINDS.length > 0 && <div>
              <p className="mb-1 px-2.5 text-[11px] font-medium text-muted-foreground">Types</p>
              <div className="space-y-px">
                {KINDS.map((k) => <NavItem key={k} active={filter === k} onClick={() => setFilter(k)} icon={LIBRARY_KINDS[k].icon} label={LIBRARY_KINDS[k].plural} count={counts[k]} />)}
              </div>
            </div>}
          </div>
        </nav>

        {/* List */}
        <section className="min-w-0" aria-label={filterLabel}>
          <div data-tour="lib-search" className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder={`Search ${filterLabel.toLowerCase()}…`} className="h-9 ps-9" aria-label="Search the library" />
              {term && <button type="button" onClick={() => setTerm("")} className="absolute end-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search"><X className="size-3.5" /></button>}
            </div>
            <label className="relative">
              <span className="sr-only">Sort</span>
              <ArrowDownUp className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 w-[124px] ps-8 text-[13px]" aria-label="Sort">
                <option value="recent">Recent</option>
                <option value="used">Most used</option>
                <option value="name">A–Z</option>
              </Select>
            </label>
            {packages ? (
              <Button asChild size="sm" className="h-9"><Link href="/dashboard/quotes/new?mode=advanced"><Plus className="size-4" /> New quotation</Link></Button>
            ) : (
              <Select aria-label="Add to library" className="h-9 w-[96px] border-primary bg-primary text-[13px] font-medium text-white" value="" onChange={(e) => e.target.value && setDraft(blank(e.target.value as LibraryKind))}>
                <option value="">+ Add</option>
                {KINDS.map((k) => <option key={k} value={k}>{LIBRARY_KINDS[k].label}</option>)}
              </Select>
            )}
          </div>

          {/* Type chips (below XL) */}
          <div className="scroll-thin -mx-1 mb-3 flex gap-1 overflow-x-auto px-1 pb-1 xl:hidden">
            <Chip active={filter === "all"} onClick={() => setFilter("all")}>All <span className="opacity-60">{items.length}</span></Chip>
            <Chip active={filter === "favorites"} onClick={() => setFilter("favorites")}><Star className="size-3" /> Favorites</Chip>
            <Chip active={filter === "recent"} onClick={() => setFilter("recent")}><Clock className="size-3" /> Recent</Chip>
            {KINDS.filter((k) => counts[k] > 0).map((k) => <Chip key={k} active={filter === k} onClick={() => setFilter(k)}>{LIBRARY_KINDS[k].plural} <span className="opacity-60">{counts[k]}</span></Chip>)}
          </div>

          {!visible.length ? (
            <div className="rounded-xl border border-dashed px-6 py-14 text-center text-sm text-muted-foreground">
              Nothing here yet.{" "}
              {filter !== "all" || term ? <button className="font-medium text-primary hover:underline" onClick={() => { setFilter("all"); setTerm(""); }}>Show everything</button>
                : !packages && <button className="font-medium text-primary hover:underline" onClick={() => setDraft(blank("hotel"))}>Add an item</button>}
            </div>
          ) : (
            <ul data-tour="lib-list" className="overflow-hidden rounded-xl border bg-card" role="listbox" aria-label={packages ? "Travel packages" : "Library items"}>
              {visible.map((it) => {
                const k = LIBRARY_KINDS[it.kind];
                const price = priceOf(it);
                const img = imageOf(it);
                const isSel = it.id === selected && desktop;
                return (
                  <li key={it.id} role="option" aria-selected={isSel} className={cn("group relative flex items-center gap-3 border-b px-3.5 py-2.5 transition-colors last:border-0", isSel ? "bg-primary-soft/60" : "hover:bg-muted/50")}>
                    {isSel && <span className="absolute inset-y-0 start-0 w-0.5 bg-primary" aria-hidden />}
                    <button type="button" onClick={() => view(it.id)} className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-label={`View ${it.title}`}>
                      {img ? (
                        <SafeImage src={img} alt="" className="size-10 shrink-0 rounded-lg" />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-lg border bg-background text-muted-foreground"><k.icon className="size-4" /></span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-medium">{it.title}</span>
                          {it.favorite && <Star className="size-3 shrink-0 fill-amber-400 text-amber-400" aria-label="Favorite" />}
                        </span>
                        <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                          <span className="rounded bg-muted px-1.5 py-px text-[10.5px] font-medium">{k.label}</span>
                          {it.summary && <span className="truncate">{it.summary}</span>}
                        </span>
                      </span>
                      <span className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
                        {price > 0 && <span className="text-[13px] font-medium tabular-nums">{formatMoney(price, currency)}</span>}
                        <span className="whitespace-nowrap text-[11px] text-muted-foreground" title={it.use_count ? `Used ${it.use_count} times, last $<RelativeTime iso={it.last_used_at ?? it.updated_at} />` : "Not used in a quotation yet"}>
                          {it.use_count ? `${it.use_count}× · ${shortAgo(it.last_used_at ?? it.updated_at)} ago` : "Unused"}
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
                      <IconBtn label={`View ${it.title}`} onClick={() => view(it.id)}><Eye className="size-3.5" /></IconBtn>
                      <IconBtn label={it.favorite ? "Remove from favorites" : "Add to favorites"} pressed={it.favorite} onClick={() => void star(it)}><Star className={cn("size-3.5", it.favorite && "fill-amber-400 text-amber-400")} /></IconBtn>
                      <IconBtn label={`Edit ${it.title}`} onClick={() => edit(it)}><Pencil className="size-3.5" /></IconBtn>
                      <IconBtn label={`Delete ${it.title}`} danger onClick={() => void remove(it)}><Trash2 className="size-3.5" /></IconBtn>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-2 px-1 text-xs text-muted-foreground">{visible.length} of {items.length} {packages ? "packages · Start a new quotation from any package with one click." : "items · Insert any item into a quotation with “From library” in the editor."}</p>
        </section>

        {/* Detail panel (desktop) */}
        <aside className="hidden lg:block" aria-label="Selected item">
          <div className="sticky top-6">
            {current ? (
              <LibraryDetail key={current.id} item={current} currency={currency} onEdit={() => edit(current)} onDelete={() => void remove(current)} onStar={() => void star(current)} />
            ) : (
              <div className="grid h-64 place-items-center rounded-xl border border-dashed text-center text-sm text-muted-foreground">
                <div><Eye className="mx-auto mb-2 size-5" />Select an item to see its details</div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Detail (mobile / tablet) */}
      <Dialog open={mobileView && !desktop && Boolean(current)} onClose={() => setMobileView(false)} title={current?.title ?? ""} description={current ? LIBRARY_KINDS[current.kind].label : undefined} wide>
        {current && <LibraryDetail item={current} currency={currency} bare onEdit={() => edit(current)} onDelete={() => void remove(current)} onStar={() => void star(current)} />}
      </Dialog>

      {editor()}
    </>
  );

  function editor() {
    return (
      <Dialog
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={draft?.id ? `Edit ${LIBRARY_KINDS[draft.kind].label.toLowerCase()}` : `New ${draft ? LIBRARY_KINDS[draft.kind].label.toLowerCase() : ""}`}
        description={draft ? LIBRARY_KINDS[draft.kind].hint : undefined}
        wide
        footer={<><Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button><Button onClick={save} loading={saving}>Save</Button></>}
      >
        {draft && <DraftForm draft={draft} setDraft={setDraft} setData={setData} currency={currency} />}
      </Dialog>
    );
  }
}

// ── Read-only detail view ───────────────────────────────────────────
function LibraryDetail({ item, currency, onEdit, onDelete, onStar, bare }: { item: LibraryItem; currency: string; onEdit: () => void; onDelete: () => void; onStar: () => void; bare?: boolean }) {
  const k = LIBRARY_KINDS[item.kind];
  const img = imageOf(item);
  const body = (
    <>
      {img && <SafeImage src={img} alt={item.title} className={cn("aspect-[16/9] w-full", bare ? "mb-4 rounded-lg" : "rounded-t-xl")} />}
      <div className={cn(!bare && "p-5")}>
        {!bare && (
          <div className="mb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><k.icon className="size-3.5" /> {k.label}</p>
                <h2 className="mt-1 text-lg leading-snug font-semibold tracking-tight">{item.title}</h2>
              </div>
              <button type="button" onClick={onStar} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" aria-label={item.favorite ? "Remove from favorites" : "Add to favorites"} aria-pressed={item.favorite}>
                <Star className={cn("size-4", item.favorite && "fill-amber-400 text-amber-400")} />
              </button>
            </div>
            {item.summary && <p className="mt-1 text-sm text-muted-foreground">{item.summary}</p>}
          </div>
        )}

        <DetailBody item={item} currency={currency} />

        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Check className="size-3" /> {item.use_count ? `Used in ${item.use_count} quotation${item.use_count === 1 ? "" : "s"}` : "Not used yet"}</span>
          {item.last_used_at && <span className="inline-flex items-center gap-1"><Clock className="size-3" /> Last used <RelativeTime iso={item.last_used_at} /></span>}
          <span className="inline-flex items-center gap-1"><CalendarClock className="size-3" /> Updated {formatDate(item.updated_at, "en", { day: "numeric", month: "short", year: "numeric" })}</span>
        </div>
        {item.kind === "package" && (
          <Button asChild size="sm" className="mt-4 w-full"><Link href={`/dashboard/quotes/new?mode=advanced&package=${item.id}`}><FileText className="size-3.5" /> Start a quotation from this package</Link></Button>
        )}
        <div className={cn("flex gap-2", item.kind === "package" ? "mt-2" : "mt-4")}>
          <Button size="sm" variant={item.kind === "package" ? "outline" : "default"} onClick={onEdit} className="flex-1"><Pencil className="size-3.5" /> Edit</Button>
          <Button size="sm" variant="outline" onClick={onDelete} aria-label="Delete" className="text-danger hover:text-danger"><Trash2 className="size-3.5" /></Button>
        </div>
      </div>
    </>
  );
  return bare ? <div>{body}</div> : <div className="animate-[fade-up_200ms_ease-out] overflow-hidden rounded-xl border bg-card">{body}</div>;
}

function DetailBody({ item, currency }: { item: LibraryItem; currency: string }) {
  const shape = LIBRARY_KINDS[item.kind].shape;

  if (shape === "service") {
    const d = item.data as ServiceData;
    const cost = Number(d.unit_cost ?? 0);
    const price = Number(d.unit_price ?? 0);
    const fields = d.category ? CATEGORIES[d.category].fields : [];
    const shown = fields.filter((f) => d.details?.[f.key]);
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border text-center">
          <Metric label="Selling price" value={price ? formatMoney(price, currency) : "—"} />
          <Metric label="Supplier cost" value={cost ? formatMoney(cost, currency) : "—"} icon={<Lock className="size-3" />} />
          <Metric label="Margin" value={cost && price ? `${(((price - cost) / price) * 100).toFixed(0)}%` : "—"} tone={price && cost && price < cost ? "text-danger" : "text-success"} />
        </div>
        {d.per_person && <p className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs"><Users className="size-3" /> Priced per person — quantity follows the travelers</p>}
        {shown.length > 0 && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {shown.map((f) => (
              <div key={f.key}>
                <dt className="text-xs text-muted-foreground">{f.label}</dt>
                <dd className="font-medium">{f.key === "meal_plan" ? (MEAL_PLANS.find((m) => m.value === d.details[f.key])?.label ?? d.details[f.key]) : d.details[f.key]}</dd>
              </div>
            ))}
          </dl>
        )}
        {d.description && <Block title="Shown to customers">{d.description}</Block>}
        <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground"><Lock className="size-3" /> Cost and margin are private and never shown to customers.</p>
      </div>
    );
  }

  if (shape === "text") {
    const text = String((item.data as { text?: string }).text ?? "");
    return (
      <div>
        <div className="scroll-thin max-h-[360px] overflow-y-auto rounded-lg border bg-muted/40 p-3.5 text-sm leading-relaxed whitespace-pre-line">{text}</div>
        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>{text.trim().split(/\s+/).filter(Boolean).length} words</span>
          <button type="button" onClick={async () => { await navigator.clipboard.writeText(text); toast.success("Copied"); }} className="inline-flex items-center gap-1 font-medium hover:text-foreground"><Copy className="size-3" /> Copy text</button>
        </div>
      </div>
    );
  }

  if (shape === "destination") {
    const d = item.data as { destination?: string; intro?: string };
    return (
      <div className="space-y-3">
        {d.destination && <p className="flex items-center gap-1.5 text-sm font-medium"><MapPin className="size-4 text-muted-foreground" /> {d.destination}</p>}
        {d.intro && <Block title="Introduction">{d.intro}</Block>}
      </div>
    );
  }

  if (shape === "supplier") {
    const d = item.data as { contact?: string; email?: string; phone?: string; notes?: string };
    return (
      <div className="space-y-3 text-sm">
        {d.contact && <p className="flex items-center gap-2"><Users className="size-4 text-muted-foreground" /> {d.contact}</p>}
        {d.email && <a href={`mailto:${d.email}`} className="flex items-center gap-2 text-primary hover:underline"><Mail className="size-4" /> {d.email}</a>}
        {d.phone && <a href={`tel:${d.phone.replace(/\s/g, "")}`} className="flex items-center gap-2 text-primary hover:underline"><Phone className="size-4" /> {d.phone}</a>}
        {d.notes && <Block title="Notes">{d.notes}</Block>}
        <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground"><Lock className="size-3" /> Supplier details are internal only.</p>
      </div>
    );
  }

  // package
  const p = item.data as PackageData;
  const tp = readTripProfile(p.trip_profile);
  const chips = [
    tp.nights && `${tp.nights} nights`,
    tp.package_type && PACKAGE_TYPES[tp.package_type].label,
    tp.hotel_class && HOTEL_CLASSES[tp.hotel_class].label,
    tp.meal_plan && MEAL_PLAN_LABELS[tp.meal_plan],
    tp.transfer && tp.transfer !== "none" && TRANSFER_DIRECTIONS[tp.transfer],
  ].filter(Boolean) as string[];
  const total = (p.items ?? []).reduce((a, i) => a + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);
  return (
    <div className="space-y-4">
      {p.destination && <p className="flex items-center gap-1.5 text-sm font-medium"><MapPin className="size-4 text-muted-foreground" /> {p.destination}</p>}
      {chips.length > 0 && <div className="flex flex-wrap gap-1.5">{chips.map((c) => <span key={c} className="rounded-full border px-2.5 py-0.5 text-xs">{c}</span>)}</div>}
      {(p.items ?? []).length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Services</p>
          <ul className="divide-y rounded-lg border text-sm">
            {p.items.map((i, n) => (
              <li key={n} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">{i.title}{Number(i.quantity) > 1 && <span className="text-muted-foreground"> × {i.quantity}</span>}</span>
                {Number(i.unit_price) > 0 && <span className="shrink-0 tabular-nums text-muted-foreground">{formatMoney(Number(i.quantity) * Number(i.unit_price), currency)}</span>}
              </li>
            ))}
          </ul>
          {total > 0 && <p className="mt-1.5 text-end text-sm">Package value <b className="tabular-nums">{formatMoney(total, currency)}</b></p>}
        </div>
      )}
      {(p.days ?? []).length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Itinerary · {p.days.length} days</p>
          <ol className="space-y-1.5 text-sm">
            {p.days.slice(0, 6).map((d, n) => <li key={n} className="flex gap-2"><span className="shrink-0 rounded bg-primary-soft px-1.5 text-[11px] leading-5 font-semibold text-primary">Day {n + 1}</span><span className="truncate">{d.title || "Untitled day"}</span></li>)}
            {p.days.length > 6 && <li className="text-xs text-muted-foreground">+ {p.days.length - 6} more days</li>}
          </ol>
        </div>
      )}
      {(p.included ?? []).length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Included</p>
          <ul className="space-y-1 text-sm">{p.included.map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-success" />{x}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, icon, tone }: { label: string; value: string; icon?: React.ReactNode; tone?: string }) {
  return (
    <div className="bg-card px-2 py-2.5">
      <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">{icon}{label}</p>
      <p className={cn("mt-0.5 text-[15px] font-semibold tabular-nums", value !== "—" && tone)}>{value}</p>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{title}</p>
      <p className="text-sm leading-relaxed whitespace-pre-line">{children}</p>
    </div>
  );
}

function NavItem({ active, onClick, icon: Icon, label, count }: { active: boolean; onClick: () => void; icon: typeof Library; label: string; count: number }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? "true" : undefined} className={cn("flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors", active ? "bg-card font-medium text-foreground shadow-[0_0_0_1px_var(--border)]" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
      <Icon className={cn("size-3.5", active && "text-primary")} />
      <span className="truncate">{label}</span>
      <span className="ms-auto text-[11px] tabular-nums opacity-70">{count || ""}</span>
    </button>
  );
}

function IconBtn({ label, onClick, children, danger, pressed }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean; pressed?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={pressed} className={cn("grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground", danger && "hover:text-danger")}>
      {children}
    </button>
  );
}

function DraftForm({ draft, setDraft, setData, currency }: { draft: Draft; setDraft: (d: Draft) => void; setData: (p: Record<string, unknown>) => void; currency: string }) {
  const k = LIBRARY_KINDS[draft.kind];
  const d = draft.data as Record<string, string>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {!draft.id && (
        <Field label="Type" className="sm:col-span-2">
          <Select value={draft.kind} onChange={(e) => setDraft({ ...blank(e.target.value as LibraryKind), title: draft.title })}>
            {LIBRARY_ORDER.filter((x) => x !== "package").map((x) => <option key={x} value={x}>{LIBRARY_KINDS[x].label}</option>)}
          </Select>
        </Field>
      )}
      <Field label={k.shape === "supplier" ? "Supplier name" : "Name"} className="sm:col-span-2">
        <Input autoFocus value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={k.shape === "service" ? `${k.label} name` : k.label} />
      </Field>

      {k.shape === "service" && k.category && (
        <>
          {CATEGORIES[k.category].fields.length > 0 && (
            <div className="sm:col-span-2">
              <ServiceDetailsEditor category={k.category} details={(draft.data.details ?? {}) as Record<string, string>} onChange={(details) => setData({ details })} />
            </div>
          )}
          <Field label={`Supplier cost (${currency}, private)`}><Input type="number" min="0" step="0.01" value={String(d.unit_cost ?? "")} onChange={(e) => setData({ unit_cost: e.target.value })} /></Field>
          <Field label={`Selling price (${currency})`}><Input type="number" min="0" step="0.01" value={String(d.unit_price ?? "")} onChange={(e) => setData({ unit_price: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={Boolean(draft.data.per_person)} onChange={(e) => setData({ per_person: e.target.checked })} className="accent-[var(--primary)]" />
            Price is per person (quantity = number of travelers when inserted)
          </label>
          <Field label="Description (shown to customer)" className="sm:col-span-2"><Textarea value={d.description ?? ""} onChange={(e) => setData({ description: e.target.value })} /></Field>
          <Field label="Image URL" className="sm:col-span-2"><Input value={d.image_url ?? ""} onChange={(e) => setData({ image_url: e.target.value })} placeholder="https://…" /></Field>
        </>
      )}

      {k.shape === "text" && (
        <Field label="Text" className="sm:col-span-2"><Textarea value={d.text ?? ""} onChange={(e) => setData({ text: e.target.value })} className="min-h-[180px]" /></Field>
      )}

      {k.shape === "destination" && (
        <>
          <Field label="Destination shown on quotations"><Input value={d.destination ?? ""} onChange={(e) => setData({ destination: e.target.value })} placeholder="Bangkok, Thailand" /></Field>
          <Field label="Cover image URL"><Input value={d.cover_image_url ?? ""} onChange={(e) => setData({ cover_image_url: e.target.value })} placeholder="https://…" /></Field>
          <Field label="Introduction" className="sm:col-span-2"><Textarea value={d.intro ?? ""} onChange={(e) => setData({ intro: e.target.value })} /></Field>
        </>
      )}

      {k.shape === "supplier" && (
        <>
          <Field label="Contact person"><Input value={d.contact ?? ""} onChange={(e) => setData({ contact: e.target.value })} /></Field>
          <Field label="Email"><Input value={d.email ?? ""} onChange={(e) => setData({ email: e.target.value })} /></Field>
          <Field label="Phone / WhatsApp"><Input value={d.phone ?? ""} onChange={(e) => setData({ phone: e.target.value })} /></Field>
          <Field label="Notes" className="sm:col-span-2"><Textarea value={d.notes ?? ""} onChange={(e) => setData({ notes: e.target.value })} /></Field>
        </>
      )}

      {k.shape === "package" && (
        <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground sm:col-span-2">
          {((draft.data.items as unknown[]) ?? []).length} services · {((draft.data.days as unknown[]) ?? []).length} itinerary days. To change the contents, insert it into a quotation, edit, and save it as a package again.
        </p>
      )}

      <Field label="Short summary (optional)" className="sm:col-span-2"><Input value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} placeholder="Shown in search results" /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={draft.favorite} onChange={(e) => setDraft({ ...draft, favorite: e.target.checked })} className="accent-[var(--primary)]" /> Favorite
      </label>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors", active ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground")}>
      {children}
    </button>
  );
}
