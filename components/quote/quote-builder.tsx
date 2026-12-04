"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle, ArrowLeft, Bookmark, Check, ChevronDown, CloudOff, Copy, History, ExternalLink, Library, Loader2, Lock, MessageSquareText, MoreHorizontal, PanelRight,
  Plus, Redo2, Save, Send, Sparkles, Trash2, Undo2, Wand2,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ChoiceChips, Segmented, SubLabel } from "@/components/ui/choice";
import { StatusBadge } from "@/components/app/bits";
import { ImageField } from "./image-field";
import { ItineraryEditor, newDay, type DayDraft } from "./itinerary-editor";
import { SendQuotePanel } from "./send-quote-panel";
import { BookingPayments, QuoteIntegrations } from "@/components/integrations/inline-panels";
import type { InlineIntegrations } from "@/lib/integrations/types";
import dynamic from "next/dynamic";
import { ServiceDetailsEditor, type TripDates } from "./service-details-editor";
import { publicDetails } from "@/lib/service-details";
// Loaded on first use: the live preview carries the whole customer-page renderer.
const LivePreview = dynamic(() => import("./live-preview").then((m) => m.LivePreview), { ssr: false, loading: () => <div className="h-full animate-pulse bg-muted/40" aria-hidden /> });
const LibraryPicker = dynamic(() => import("./library-picker").then((m) => m.LibraryPicker), { ssr: false });
import { CATEGORIES, CATEGORY_ORDER, type ItemCategory, type QuoteStatus } from "@/lib/quote-config";
import { calculateQuote, priceFromMarkup, round2 } from "@/lib/pricing";
import { CURRENCIES, formatDate, formatMoney } from "@/lib/currency";
import { cn, timeAgo } from "@/lib/utils";
import { deleteQuote, duplicateQuote, saveQuote, setQuoteStatus } from "@/app/dashboard/quotes/actions";
import { markLibraryUsed, saveLibraryItem } from "@/app/dashboard/library/actions";
import type { QuoteInput } from "@/lib/validation";
import { clearDraft, draftKey, pruneDrafts, readDraft, writeDraft, type StoredDraft } from "@/lib/draft-store";
import type { PublicQuote } from "@/lib/types";
import type { BuilderAgency } from "@/lib/public-agency";
import type { BuilderExtensions } from "@/lib/extensions/state";
import { useOptionalCopilot } from "@/components/ai/copilot-context";
import { takeHandoff, type AiHandoff, type HandoffDay, type HandoffItem } from "@/lib/ai/client";
import type { QuoteOutline, ReviewFix } from "@/lib/ai/review-rules";
import { DEFAULT_WHATSAPP_TEMPLATE } from "@/lib/extensions/registry";
import { LIBRARY_KINDS, type LibraryItem, type LibraryKind, type PackageData, type ServiceData } from "@/lib/library";
import {
  DURATION_PRESETS, HOTEL_CLASSES, MEAL_PLAN_LABELS, PACKAGE_ORDER, PACKAGE_TYPES, TRANSFER_DIRECTIONS, TRANSFER_TYPES,
  addDays, nightsBetweenIso, suggestRooms,
  type HotelClass, type MealPlan, type PackageType, type TransferDirection, type TransferType, type TripProfile,
} from "@/lib/trip-profile";
import { notifySuccess } from "@/components/motion/celebrate";
import { Swap } from "@/components/motion/primitives";

export interface ItemDraft {
  key: string;
  category: ItemCategory;
  title: string;
  description: string;
  details: Record<string, string>;
  image_url: string | null;
  quantity: string;
  unit_cost: string;
  unit_price: string;
}

export interface BuilderState {
  id?: string;
  customer_id: string | null;
  newCustomer: { full_name: string; email: string; phone: string; country: string };
  title: string;
  destination: string;
  start_date: string;
  end_date: string;
  adults: string;
  children: string;
  currency: string;
  cover_image_url: string | null;
  intro: string;
  included: string;
  excluded: string;
  cancellation_policy: string;
  payment_terms: string;
  terms: string;
  notes_internal: string;
  notes_customer: string;
  show_item_prices: boolean;
  valid_until: string;
  discount_type: "amount" | "percent";
  discount_value: string;
  tax_rate: string;
  trip_profile: TripProfile;
  items: ItemDraft[];
  days: DayDraft[];
}

export interface BuilderMeta {
  reference: string;
  status: QuoteStatus;
  public_token: string;
  view_count: number;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  sent_at: string | null;
  responded_at: string | null;
  response_note: string | null;
  change_requests?: { note: string; created_at: string }[];
  /** Content revision loaded from the server (null before the hardening migration). */
  revision?: number | null;
}

export interface BuilderProps {
  initial: BuilderState;
  meta?: BuilderMeta;
  customers: { id: string; full_name: string; email: string | null; phone: string | null }[];
  agency: BuilderAgency;
  can: { ai: boolean; tracking: boolean };
  /** Which extensions are active. Omitted = behave as before Extensions existed. */
  ext?: BuilderExtensions;
  /** Connected integrations this member may use (inline actions, booking & payments). */
  integrations?: InlineIntegrations;
  /** A saved package to insert once when a new quotation opens (?package=…). */
  startPackage?: LibraryItem | null;
}

export const newItem = (category: ItemCategory, partial: Partial<ItemDraft> = {}): ItemDraft => ({
  key: crypto.randomUUID(),
  category,
  title: "",
  description: "",
  details: {},
  image_url: null,
  quantity: "1",
  unit_cost: "",
  unit_price: "",
  ...partial,
});

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);
const n = (s: string) => Number(s) || 0;
const mergeLines = (a: string, b: string[]) => [...new Set([...lines(a), ...b.map((x) => x.trim()).filter(Boolean)])].join("\n");

function toPayload(s: BuilderState): QuoteInput {
  return {
    id: s.id ?? null,
    customer_id: s.customer_id,
    new_customer: !s.customer_id && s.newCustomer.full_name.trim() ? s.newCustomer : null,
    title: s.title,
    destination: s.destination,
    start_date: s.start_date || null,
    end_date: s.end_date || null,
    adults: n(s.adults),
    children: n(s.children),
    currency: s.currency as QuoteInput["currency"],
    cover_image_url: s.cover_image_url,
    intro: s.intro,
    included: lines(s.included),
    excluded: lines(s.excluded),
    cancellation_policy: s.cancellation_policy,
    payment_terms: s.payment_terms,
    terms: s.terms,
    notes_internal: s.notes_internal,
    notes_customer: s.notes_customer,
    show_item_prices: s.show_item_prices,
    valid_until: s.valid_until || null,
    discount_type: s.discount_type,
    discount_value: n(s.discount_value),
    tax_rate: n(s.tax_rate),
    trip_profile: s.trip_profile,
    items: s.items.map((i) => ({
      category: i.category,
      title: i.title,
      description: i.description,
      details: Object.fromEntries(Object.entries(i.details).filter(([, v]) => v?.trim())),
      image_url: i.image_url,
      quantity: n(i.quantity),
      unit_cost: n(i.unit_cost),
      unit_price: n(i.unit_price),
    })),
    days: s.days.map((d) => ({
      title: d.title,
      location: d.location,
      description: d.description,
      image_url: d.image_url,
      accommodation: d.accommodation,
      transport: d.transport,
      activities: lines(d.activities),
    })),
  };
}

/** Plain outline of the editor state for TripQuote AI (review, Copilot context). */
function toOutline(s: BuilderState): QuoteOutline {
  const p = toPayload(s);
  return {
    title: p.title, destination: p.destination ?? "", start_date: p.start_date ?? null, end_date: p.end_date ?? null,
    adults: n(s.adults), children: n(s.children), currency: s.currency, has_customer: Boolean(s.customer_id || s.newCustomer.full_name.trim()),
    valid_until: p.valid_until ?? null, intro: s.intro, included: lines(s.included), excluded: lines(s.excluded),
    cancellation_policy: s.cancellation_policy, payment_terms: s.payment_terms, discount_type: s.discount_type, discount_value: n(s.discount_value), tax_rate: n(s.tax_rate),
    trip_profile: { nights: s.trip_profile.nights, transfer: s.trip_profile.transfer, meal_plan: s.trip_profile.meal_plan, hotel_class: s.trip_profile.hotel_class, package_type: s.trip_profile.package_type },
    items: s.items.map((i) => ({ category: i.category, title: i.title, description: i.description, details: i.details, quantity: n(i.quantity), unit_cost: n(i.unit_cost), unit_price: n(i.unit_price) })),
    days: s.days.map((d) => ({ title: d.title, location: d.location, description: d.description, accommodation: d.accommodation, transport: d.transport, activities: lines(d.activities) })),
  };
}

const fromHandoffItem = (i: HandoffItem): ItemDraft => newItem(i.category, {
  title: i.title.slice(0, 200), description: i.description ?? "", details: i.details ?? {},
  quantity: String(i.quantity && i.quantity > 0 ? i.quantity : 1),
  unit_cost: i.unit_cost != null && i.unit_cost > 0 ? String(i.unit_cost) : "",
  unit_price: i.unit_price != null && i.unit_price > 0 ? String(i.unit_price) : "",
});
const fromHandoffDay = (d: HandoffDay): DayDraft => newDay({ title: d.title ?? "", location: d.location ?? "", description: d.description ?? "", accommodation: d.accommodation ?? "", transport: d.transport ?? "", activities: (d.activities ?? []).join("\n") });

/** Customer-safe view of the editor state — same shape as get_public_quote(), never includes costs. */
function toPublic(s: BuilderState, agency: BuilderAgency, meta: BuilderMeta | undefined, customerName: string, totals: ReturnType<typeof calculateQuote>): PublicQuote {
  return {
    is_preview: true,
    quote: {
      reference: meta?.reference ?? "Draft",
      title: s.title || "Untitled quotation",
      destination: s.destination,
      start_date: s.start_date || null,
      end_date: s.end_date || null,
      adults: n(s.adults),
      children: n(s.children),
      currency: s.currency,
      status: meta?.status ?? "draft",
      cover_image_url: s.cover_image_url,
      intro: s.intro || null,
      included: lines(s.included),
      excluded: lines(s.excluded),
      cancellation_policy: s.cancellation_policy || null,
      payment_terms: s.payment_terms || null,
      terms: s.terms || null,
      notes_customer: s.notes_customer || null,
      show_item_prices: s.show_item_prices,
      valid_until: s.valid_until || null,
      subtotal: totals.subtotal,
      discount_amount: totals.discount_amount,
      tax_rate: n(s.tax_rate),
      tax_amount: totals.tax_amount,
      total: totals.total,
      responded_at: meta?.responded_at ?? null,
      created_at: "",
      trip_profile: s.trip_profile,
    },
    customer: customerName ? { full_name: customerName } : null,
    agency: agency.public,
    items: s.items.filter((i) => i.title.trim()).map((i) => ({
      category: i.category,
      title: i.title,
      description: i.description || null,
      // Customer-safe: drops the pickers' internal "_" keys.
      details: publicDetails(i.details),
      image_url: i.image_url,
      quantity: n(i.quantity),
      line_total: s.show_item_prices ? round2(n(i.quantity) * n(i.unit_price)) : null,
    })),
    days: s.days.map((d) => ({
      title: d.title,
      location: d.location || null,
      description: d.description || null,
      image_url: d.image_url,
      accommodation: d.accommodation || null,
      transport: d.transport || null,
      activities: lines(d.activities),
    })),
  };
}

const LIBRARY_KIND_FOR: Partial<Record<ItemCategory, LibraryKind>> = { hotel: "hotel", transfer: "transfer", activity: "activity", flight: "flight" };

// ── Service row ─────────────────────────────────────────────────────
function ItemRow({ item, currency, agencyId, trip, onChange, onRemove, onDuplicate, onSaveToLibrary }: {
  item: ItemDraft; currency: string; agencyId: string; trip: TripDates; onChange: (i: ItemDraft) => void; onRemove: () => void; onDuplicate: () => void; onSaveToLibrary?: () => void;
}) {
  const [open, setOpen] = useState(!item.title);
  const cat = CATEGORIES[item.category];
  const set = (patch: Partial<ItemDraft>) => onChange({ ...item, ...patch });
  const cost = n(item.unit_cost);
  const price = n(item.unit_price);
  const markup = cost > 0 ? ((price - cost) / cost) * 100 : 0;

  return (
    <div className="rounded-lg border bg-card transition-shadow focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_10%,transparent)]">
      <div className="grid grid-cols-[1fr_auto] items-start gap-2 p-3 md:grid-cols-[1fr_70px_110px_110px_auto]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><cat.icon className="size-4" /></span>
          <Input value={item.title} onChange={(e) => set({ title: e.target.value })} placeholder={`${cat.label} name`} aria-label="Service title" />
        </div>
        <div className="flex items-center gap-1 md:hidden">
          <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label="Details" aria-expanded={open}><ChevronDown className={cn("size-4 transition", open && "rotate-180")} /></Button>
          <Button type="button" variant="ghost" size="icon" onClick={onDuplicate} aria-label="Duplicate service" title="Duplicate"><Copy className="size-3.5" /></Button>
          <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label="Remove service" title="Remove"><Trash2 className="size-3.5" /></Button>
        </div>
        <div className="col-span-2 grid grid-cols-3 gap-2 md:contents">
          <Input type="number" min="0" step="any" value={item.quantity} onChange={(e) => set({ quantity: e.target.value })} aria-label="Quantity" title="Quantity" placeholder="Qty" />
          <div className="relative">
            <Input type="number" min="0" step="0.01" value={item.unit_cost} onChange={(e) => set({ unit_cost: e.target.value })} aria-label="Unit supplier cost" placeholder="Cost" className="pe-6" />
            <Lock className="pointer-events-none absolute end-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
          </div>
          <Input type="number" min="0" step="0.01" value={item.unit_price} onChange={(e) => set({ unit_price: e.target.value })} aria-label="Unit selling price" placeholder="Price" />
        </div>
        <div className="hidden items-center gap-1 md:flex">
          <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label="Details" aria-expanded={open}><ChevronDown className={cn("size-4 transition", open && "rotate-180")} /></Button>
          <Button type="button" variant="ghost" size="icon" onClick={onDuplicate} aria-label="Duplicate service" title="Duplicate"><Copy className="size-3.5" /></Button>
          <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label="Remove service" title="Remove"><Trash2 className="size-3.5" /></Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-3 pb-2.5 text-[11.5px] text-muted-foreground">
        <span>Line: <b className="font-medium text-foreground">{formatMoney(n(item.quantity) * price, currency)}</b></span>
        <span>Cost: {formatMoney(n(item.quantity) * cost, currency)}</span>
        <span className={markup < 0 ? "text-danger" : ""}>Markup: {markup.toFixed(1)}%</span>
      </div>
      {open && (
        <div className="grid gap-3 border-t p-3 sm:grid-cols-2 lg:grid-cols-3">
          {cat.fields.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-3">
              <ServiceDetailsEditor category={item.category} details={item.details} onChange={(details) => set({ details })} trip={trip} />
            </div>
          )}
          <Field label="Description (shown to customer)" className="sm:col-span-2 lg:col-span-3">
            <Textarea value={item.description} onChange={(e) => set({ description: e.target.value })} className="min-h-[60px]" />
          </Field>
          <Field label="Image" className="sm:col-span-2 lg:col-span-3"><ImageField value={item.image_url} onChange={(url) => set({ image_url: url })} agencyId={agencyId} folder="services" /></Field>
          {onSaveToLibrary && (
            <div className="sm:col-span-2 lg:col-span-3">
              <Button type="button" variant="ghost" size="sm" onClick={onSaveToLibrary} disabled={!item.title.trim()}><Bookmark className="size-3.5" /> Save to library</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Save indicator ──────────────────────────────────────────────────
type SaveState = "idle" | "dirty" | "saving" | "saved" | "error" | "conflict";

function SaveIndicator({ state, error, savedAt, isNew, offline }: { state: SaveState; error: string; savedAt: number | null; isNew: boolean; offline: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (state === "conflict") return <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><AlertCircle className="size-3 shrink-0" /> Edited elsewhere — your changes are kept on this device</span>;
  if (offline && (state === "dirty" || state === "error" || state === "saving")) return <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><CloudOff className="size-3 shrink-0" /> Offline — changes kept on this device</span>;
  if (state === "saving") return <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Saving…</span>;
  if (state === "error") return <span className="inline-flex max-w-[260px] items-center gap-1.5 truncate text-xs text-amber-700 dark:text-amber-400" title={error}><AlertCircle className="size-3 shrink-0" /> Not saved — {error}</span>;
  if (state === "dirty") return <span className="text-xs text-muted-foreground">{isNew ? "Not saved yet" : "Unsaved changes…"}</span>;
  if (state === "saved" && savedAt) return <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Check className="size-3 text-success" /> Saved {Date.now() - savedAt < 45_000 ? "just now" : timeAgo(new Date(savedAt))}</span>;
  return <span className="text-xs text-muted-foreground">{isNew ? "Not saved yet" : "All changes saved"}</span>;
}

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

// ── Builder ─────────────────────────────────────────────────────────
export function QuoteBuilder({ initial, meta, customers, agency, can, ext: extProp, integrations, startPackage }: BuilderProps) {
  const ext: BuilderExtensions = extProp ?? { ai: can.ai ? "on" : "upsell", tracking: can.tracking ? "on" : "upsell", profit: true, warnLowMargin: true, whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE };
  const router = useRouter();
  const params = useSearchParams();
  const [s, setS] = useState<BuilderState>(initial);
  const sRef = useRef(s);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const changeSeq = useRef(0);
  const inFlight = useRef<Promise<string | null> | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [markupAll, setMarkupAll] = useState(String(agency.default_markup));
  const [showMore, setShowMore] = useState(false);
  const [preview, setPreview] = useState(false);
  const [picker, setPicker] = useState<null | { kinds?: LibraryKind[] }>(null);
  const copilot = useOptionalCopilot();
  const [aiChecks, setAiChecks] = useState<{ source: AiHandoff["source"]; checks: string[] } | null>(null);

  // Undo / redo history (coalesced so a burst of typing is one step)
  const past = useRef<BuilderState[]>([]);
  const future = useRef<BuilderState[]>([]);
  const lastPush = useRef(0);
  const [historyLen, setHistoryLen] = useState({ past: 0, future: 0 });

  useEffect(() => {
    const pref = params.get("preview") === "1" || window.localStorage.getItem("tq-preview") === "1";
    if (pref) setPreview(true);
  }, [params]);
  const togglePreview = () => {
    setPreview((p) => {
      window.localStorage.setItem("tq-preview", p ? "0" : "1");
      return !p;
    });
  };

  const apply = useCallback((next: BuilderState, record = true) => {
    if (record) {
      const now = Date.now();
      if (now - lastPush.current > 700) {
        past.current.push(sRef.current);
        if (past.current.length > 100) past.current.shift();
      }
      lastPush.current = now;
      future.current = [];
    }
    sRef.current = next;
    setS(next);
    changeSeq.current++;
    setSaveState("dirty");
    setHistoryLen({ past: past.current.length, future: future.current.length });
  }, []);

  const update = useCallback((patch: Partial<BuilderState>) => apply({ ...sRef.current, ...patch }), [apply]);

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(sRef.current);
    lastPush.current = 0;
    apply(prev, false);
  }, [apply]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(sRef.current);
    lastPush.current = 0;
    apply(next, false);
  }, [apply]);

  // ── TripQuote AI: hand-off from AI tools + Copilot bridge ──
  useEffect(() => {
    if (params.get("from") !== "ai") return;
    const h = takeHandoff(initial.id ?? "new");
    if (!h) return;
    const cur = sRef.current;
    const f = h.fields ?? {};
    const next: BuilderState = { ...cur, items: [...cur.items, ...(h.items ?? []).map(fromHandoffItem)], days: [...cur.days, ...(h.days ?? []).map(fromHandoffDay)] };
    if (!initial.id) {
      if (f.title) next.title = f.title.slice(0, 200);
      if (f.destination) next.destination = f.destination.slice(0, 200);
      if (f.start_date) next.start_date = f.start_date;
      if (f.end_date && (!f.start_date || f.end_date >= f.start_date)) next.end_date = f.end_date;
      if (f.adults != null) next.adults = String(f.adults);
      if (f.children != null) next.children = String(f.children);
      if (f.currency && CURRENCIES.some((c) => c.code === f.currency)) next.currency = f.currency;
      if (f.intro) next.intro = f.intro;
      if (f.included?.length) next.included = mergeLines(cur.included, f.included);
      if (f.notes_internal) next.notes_internal = cur.notes_internal.trim() ? `${cur.notes_internal.trim()}\n${f.notes_internal}` : f.notes_internal;
      if (f.trip_profile) next.trip_profile = { ...cur.trip_profile, ...f.trip_profile };
    }
    apply(next);
    setAiChecks({ source: h.source, checks: h.checks ?? [] });
    router.replace(initial.id ? `/dashboard/quotes/${initial.id}` : "/dashboard/quotes/new?mode=advanced", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!copilot) return;
    copilot.registerBridge({
      title: s.title || "New quotation",
      getOutline: () => toOutline(sRef.current),
      addItems: (items) => update({ items: [...sRef.current.items, ...items.map(fromHandoffItem)] }),
      addDays: (days, mode) => update({ days: [...(mode === "replace" ? [] : sRef.current.days), ...days.map(fromHandoffDay)] }),
      applyFix: (fix: ReviewFix) => {
        const cur = sRef.current;
        if (fix.type === "add_item") update({ items: [...cur.items, newItem(fix.category, { title: fix.title, quantity: String(fix.quantity) })] });
        else if (fix.type === "set_quantity") update({ items: cur.items.map((it, i) => (i === fix.index ? { ...it, quantity: String(fix.quantity) } : it)) });
        else if (fix.type === "set_valid_until") update({ valid_until: fix.date });
      },
      setIntro: (text) => update({ intro: text.slice(0, 5000) }),
      undo,
    });
    return () => copilot.registerBridge(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.title, update, undo, copilot?.registerBridge]);

  // ── Reliability: revision tracking, local drafts, retries, offline ──
  const revisionRef = useRef<number | null>(meta?.revision ?? null);
  const dKey = useRef(draftKey(initial.id));
  const saveStateRef = useRef<SaveState>("idle");
  saveStateRef.current = saveState;
  const retryCount = useRef(0);
  const [offline, setOffline] = useState(false);
  const [recovered, setRecovered] = useState<StoredDraft<BuilderState> | null>(null);
  const leaving = useRef(false);

  const persist = useCallback(async (mode: "auto" | "manual"): Promise<string | null> => {
    if (inFlight.current) await inFlight.current;
    const seq = changeSeq.current;
    const run = (async () => {
      setSaveState("saving");
      const cur = sRef.current;
      let res: Awaited<ReturnType<typeof saveQuote>>;
      try {
        res = await saveQuote({ ...toPayload(cur), expected_revision: revisionRef.current });
      } catch {
        // Network failure or the server was unreachable — nothing was saved.
        res = { ok: false, error: navigator.onLine ? "Connection problem — will retry" : "You're offline" };
      }
      if (!res.ok) {
        const conflict = "conflict" in res && res.conflict;
        const expired = "sessionExpired" in res && res.sessionExpired;
        setSaveState(conflict ? "conflict" : "error");
        setSaveError(res.error);
        if (expired) {
          writeDraft(dKey.current, sRef.current, revisionRef.current);
          toast.error(res.error, { id: "session-expired", duration: 15_000, action: { label: "Sign in", onClick: () => window.open("/login", "_blank", "noopener") } });
        } else if (mode === "manual" || conflict) toast.error(res.error);
        return null;
      }
      retryCount.current = 0;
      revisionRef.current = res.revision;
      // Adopt the server's id (and any customer it created) so later saves
      // update this quotation instead of creating duplicates.
      const createdCustomer = !sRef.current.customer_id && !!res.customer_id;
      if (!sRef.current.id || createdCustomer) {
        const next: BuilderState = {
          ...sRef.current,
          id: res.id,
          customer_id: sRef.current.customer_id ?? res.customer_id,
          newCustomer: createdCustomer ? { full_name: "", email: "", phone: "", country: "" } : sRef.current.newCustomer,
        };
        sRef.current = next;
        setS(next);
      }
      setSavedAt(Date.now());
      setSaveError("");
      const clean = changeSeq.current === seq;
      setSaveState(clean ? "saved" : "dirty");
      if (clean) clearDraft(dKey.current);
      if (!cur.id) {
        clearDraft(draftKey(null));
        dKey.current = draftKey(res.id);
        toast.success("Quotation saved");
        router.replace(`/dashboard/quotes/${res.id}`);
      } else if (mode === "manual" || createdCustomer) {
        if (mode === "manual") notifySuccess("changes_saved", "Saved");
        router.refresh();
      }
      return res.id;
    })();
    inFlight.current = run;
    try {
      return await run;
    } finally {
      inFlight.current = null;
    }
  }, [router]);

  // Autosave existing quotations ~1.5s after the last change (paused while offline)
  useEffect(() => {
    if (!s.id || saveState !== "dirty" || offline) return;
    const t = setTimeout(() => void persist("auto"), 1500);
    return () => clearTimeout(t);
  }, [s, saveState, persist, offline]);

  // Retry failed autosaves with backoff (3s, 6s, 12s… up to 5 tries)
  useEffect(() => {
    if (saveState !== "error" || !s.id || offline || retryCount.current >= 5) return;
    const t = setTimeout(() => { retryCount.current++; void persist("auto"); }, Math.min(30_000, 3000 * 2 ** retryCount.current));
    return () => clearTimeout(t);
  }, [saveState, s.id, offline, persist]);

  // Connection status
  useEffect(() => {
    setOffline(!navigator.onLine);
    const down = () => setOffline(true);
    const up = () => {
      setOffline(false);
      if (saveStateRef.current === "error") { retryCount.current = 0; setSaveState("dirty"); }
    };
    // Coming back to the tab (e.g. after signing in again elsewhere) retries a failed save.
    const back = () => {
      if (document.visibilityState === "visible" && saveStateRef.current === "error" && navigator.onLine) { retryCount.current = 0; setSaveState("dirty"); }
    };
    window.addEventListener("offline", down);
    window.addEventListener("online", up);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      window.removeEventListener("offline", down);
      window.removeEventListener("online", up);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, []);

  // Keep a local copy of unsaved work so a refresh, crash or expired session never loses it
  useEffect(() => {
    if (saveState !== "dirty" && saveState !== "error" && saveState !== "conflict") return;
    const t = setTimeout(() => writeDraft(dKey.current, sRef.current, revisionRef.current), 500);
    return () => clearTimeout(t);
  }, [s, saveState]);

  // Offer to restore a draft left behind by an earlier visit
  useEffect(() => {
    pruneDrafts();
    const d = readDraft<BuilderState>(dKey.current);
    if (!d) return;
    if (JSON.stringify(toPayload({ ...d.state, id: initial.id })) === JSON.stringify(toPayload(initial))) {
      clearDraft(dKey.current);
      return;
    }
    setRecovered(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restoreDraft = () => {
    if (!recovered) return;
    apply({ ...recovered.state, id: sRef.current.id });
    setRecovered(null);
    toast.success("Unsaved changes restored");
  };
  const discardDraft = () => {
    clearDraft(dKey.current);
    setRecovered(null);
  };
  const overwriteConflict = () => {
    revisionRef.current = null; // explicit choice: replace the other version
    void persist("manual");
  };

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (leaving.current) return;
      if (saveState === "dirty" || saveState === "saving" || saveState === "error" || saveState === "conflict") {
        writeDraft(dKey.current, sRef.current, revisionRef.current);
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [saveState]);

  // Keyboard shortcuts: ⌘/Ctrl+S save · ⌘/Ctrl+Z undo · ⇧⌘Z / Ctrl+Y redo · ⌘/Ctrl+. preview
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "s") { e.preventDefault(); void persist("manual"); }
      else if (k === "." ) { e.preventDefault(); togglePreview(); }
      else if (!isTyping(document.activeElement) && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (!isTyping(document.activeElement) && k === "y") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [persist, undo, redo]);

  const totals = useMemo(
    () => calculateQuote({
      items: s.items.map((i) => ({ quantity: n(i.quantity), unit_cost: n(i.unit_cost), unit_price: n(i.unit_price) })),
      discount_type: s.discount_type,
      discount_value: n(s.discount_value),
      tax_rate: n(s.tax_rate),
      adults: n(s.adults),
      children: n(s.children),
    }),
    [s.items, s.discount_type, s.discount_value, s.tax_rate, s.adults, s.children],
  );

  const selectedCustomer = customers.find((c) => c.id === s.customer_id);
  const customerName = selectedCustomer?.full_name ?? s.newCustomer.full_name.trim();
  const publicData = useMemo(() => (preview ? toPublic(s, agency, meta, customerName, totals) : null), [preview, s, agency, meta, customerName, totals]);

  const profile = s.trip_profile;
  const setProfile = (patch: Partial<TripProfile>) => {
    const next = { ...profile, ...patch };
    for (const k of Object.keys(next) as (keyof TripProfile)[]) if (next[k] === undefined || next[k] === null) delete next[k];
    update({ trip_profile: next });
  };
  const nights = s.start_date && s.end_date ? nightsBetweenIso(s.start_date, s.end_date) : profile.nights ?? null;

  function setDuration(v: number) {
    const patch: Partial<BuilderState> = { trip_profile: { ...profile, nights: v } };
    if (s.start_date) patch.end_date = addDays(s.start_date, v);
    update(patch);
  }

  async function aiSuggest() {
    if (!s.destination) return toast.error("Add a destination first.");
    setAiBusy(true);
    try {
      const res = await fetch("/api/ai/itinerary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ destination: s.destination, start_date: s.start_date, end_date: s.end_date, adults: n(s.adults), children: n(s.children), title: s.title }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI request failed");
      const days = (data.days as Partial<DayDraft & { activities: string[] }>[]).map((d) =>
        newDay({ title: d.title ?? "", location: d.location ?? "", description: d.description ?? "", accommodation: d.accommodation ?? "", transport: d.transport ?? "", activities: (d.activities ?? []).join("\n") }),
      );
      update({ days: [...sRef.current.days, ...days] });
      toast.success(`Added ${days.length} AI-drafted days — review and edit before sending.`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  }

  // ── Library ──
  // "Use saved package" from Home or the library: insert it once into a brand-new quotation.
  const startedFrom = useRef(false);
  useEffect(() => {
    if (!startPackage || initial.id || startedFrom.current) return;
    startedFrom.current = true;
    insertFromLibrary(startPackage);
    if (!sRef.current.title.trim()) update({ title: startPackage.title });
    void markLibraryUsed(startPackage.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startPackage]);

  function insertFromLibrary(item: LibraryItem) {
    const cur = sRef.current;
    const travelers = Math.max(1, n(cur.adults) + n(cur.children));
    const shape = LIBRARY_KINDS[item.kind].shape;
    if (shape === "service") {
      const d = item.data as ServiceData;
      update({ items: [...cur.items, newItem(d.category, { title: item.title, description: d.description ?? "", details: d.details ?? {}, image_url: d.image_url ?? null, quantity: String(d.per_person ? travelers : 1), unit_cost: d.unit_cost ? String(d.unit_cost) : "", unit_price: d.unit_price ? String(d.unit_price) : "" })] });
    } else if (shape === "text") {
      const text = String((item.data as { text?: string }).text ?? "");
      if (item.kind === "policy") update({ cancellation_policy: text });
      else if (item.kind === "terms") update({ terms: text });
      else update({ intro: cur.intro.trim() ? `${cur.intro.trim()}\n\n${text}` : text });
    } else if (shape === "destination") {
      const d = item.data as { destination?: string; cover_image_url?: string | null; intro?: string };
      update({ destination: d.destination || item.title, cover_image_url: d.cover_image_url || cur.cover_image_url, intro: cur.intro.trim() || !d.intro ? cur.intro : d.intro });
    } else if (shape === "supplier") {
      const d = item.data as { contact?: string; email?: string; phone?: string };
      const line = `Supplier: ${item.title}${[d.contact, d.email, d.phone].filter(Boolean).length ? ` — ${[d.contact, d.email, d.phone].filter(Boolean).join(" · ")}` : ""}`;
      update({ notes_internal: cur.notes_internal.trim() ? `${cur.notes_internal.trim()}\n${line}` : line });
    } else if (shape === "package") {
      const p = item.data as PackageData;
      update({
        destination: cur.destination || p.destination || "",
        intro: cur.intro.trim() ? cur.intro : p.intro || "",
        included: mergeLines(cur.included, p.included ?? []),
        excluded: mergeLines(cur.excluded, p.excluded ?? []),
        trip_profile: Object.keys(cur.trip_profile).length ? cur.trip_profile : p.trip_profile ?? {},
        items: [...cur.items, ...(p.items ?? []).map((i) => newItem(i.category, { title: i.title, description: i.description ?? "", details: i.details ?? {}, image_url: i.image_url ?? null, quantity: String(i.per_person ? travelers : i.quantity || 1), unit_cost: i.unit_cost ? String(i.unit_cost) : "", unit_price: i.unit_price ? String(i.unit_price) : "" }))],
        days: [...cur.days, ...(p.days ?? []).map((d) => newDay({ title: d.title ?? "", location: d.location ?? "", description: d.description ?? "", accommodation: d.accommodation ?? "", transport: d.transport ?? "", activities: (d.activities ?? []).join("\n") }))],
      });
    }
    toast.success(`Inserted “${item.title}”`);
  }

  async function saveItemToLibrary(it: ItemDraft) {
    const kind = LIBRARY_KIND_FOR[it.category];
    if (!kind) return;
    const details = Object.fromEntries(Object.entries(it.details).filter(([, v]) => v?.trim()));
    const res = await saveLibraryItem({
      kind,
      title: it.title,
      summary: [details.room_type, details.meal_plan && MEAL_PLAN_LABELS[details.meal_plan as MealPlan], details.route, details.vehicle, details.duration].filter(Boolean).join(" · ").slice(0, 500) || null,
      data: { category: it.category, description: it.description, details, image_url: it.image_url, unit_cost: n(it.unit_cost), unit_price: n(it.unit_price), per_person: false },
    });
    if (res.ok) toast.success(`Saved “${it.title}” to your library`);
    else toast.error(res.error);
  }

  async function saveTextToLibrary(kind: "policy" | "terms", text: string) {
    if (!text.trim()) return toast.error("Nothing to save yet.");
    const title = window.prompt(`Name this ${LIBRARY_KINDS[kind].label.toLowerCase()}`, kind === "policy" ? "Standard cancellation policy" : "Standard terms");
    if (!title?.trim()) return;
    const res = await saveLibraryItem({ kind, title: title.trim(), data: { text } });
    if (res.ok) toast.success("Saved to your library");
    else toast.error(res.error);
  }

  async function saveAsPackage() {
    setShowMore(false);
    const cur = sRef.current;
    const payload = toPayload(cur);
    const res = await saveLibraryItem({
      kind: "package",
      title: cur.title || "Untitled package",
      summary: [cur.destination, profile.nights ? `${profile.nights} nights` : null, profile.package_type ? PACKAGE_TYPES[profile.package_type].label : null].filter(Boolean).join(" · ") || null,
      data: {
        destination: cur.destination,
        intro: cur.intro,
        included: payload.included,
        excluded: payload.excluded,
        trip_profile: cur.trip_profile,
        items: payload.items.map((i) => ({ ...i, description: i.description ?? "", per_person: false })),
        days: payload.days.map((d) => ({ title: d.title ?? "", location: d.location ?? "", description: d.description ?? "", accommodation: d.accommodation ?? "", transport: d.transport ?? "", activities: d.activities ?? [] })),
      },
    });
    if (res.ok) notifySuccess("package_created", "Saved as a reusable package", { description: "Find it in your library to start future quotations." });
    else toast.error(res.error);
  }

  const grouped = CATEGORY_ORDER.map((c) => ({ cat: c, items: s.items.filter((i) => i.category === c) }));
  const setItem = (item: ItemDraft) => update({ items: sRef.current.items.map((i) => (i.key === item.key ? item : i)) });
  const rooms = suggestRooms(n(s.adults), n(s.children));
  const trip = useMemo<TripDates>(() => ({ start: s.start_date || undefined, end: s.end_date || undefined }), [s.start_date, s.end_date]);

  const sidebar = (
    <>
      <Card data-tour="qb-pricing">
        <CardHeader><CardTitle>Price calculation</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-end gap-2">
            <Field label="Markup for all services (%)" className="flex-1"><Input type="number" min="0" value={markupAll} onChange={(e) => setMarkupAll(e.target.value)} /></Field>
            <Button type="button" variant="outline" onClick={() => { update({ items: sRef.current.items.map((i) => ({ ...i, unit_price: String(priceFromMarkup(n(i.unit_cost), n(markupAll))) })) }); toast.success(`Applied ${markupAll}% markup`); }} title="Set every selling price = cost + markup">
              <Wand2 className="size-4" /> Apply
            </Button>
          </div>
          <div className="grid grid-cols-[1fr_96px] gap-2">
            <Field label="Discount"><Input type="number" min="0" step="0.01" value={s.discount_value} onChange={(e) => update({ discount_value: e.target.value })} /></Field>
            <Field label="Type">
              <Select value={s.discount_type} onChange={(e) => update({ discount_type: e.target.value as "amount" | "percent" })}>
                <option value="amount">{s.currency}</option>
                <option value="percent">%</option>
              </Select>
            </Field>
          </div>
          <Field label="Tax rate (%)"><Input type="number" min="0" max="100" step="0.01" value={s.tax_rate} onChange={(e) => update({ tax_rate: e.target.value })} /></Field>

          <dl className="space-y-1.5 border-t pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular-nums">{formatMoney(totals.subtotal, s.currency)}</dd></div>
            {totals.discount_amount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Discount</dt><dd className="tabular-nums">−{formatMoney(totals.discount_amount, s.currency)}</dd></div>}
            {totals.tax_amount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Tax ({n(s.tax_rate)}%)</dt><dd className="tabular-nums">{formatMoney(totals.tax_amount, s.currency)}</dd></div>}
            <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Total package</dt><dd className="tabular-nums">{formatMoney(totals.total, s.currency)}</dd></div>
            <div className="flex justify-between text-xs text-muted-foreground"><dt>Per traveler ({totals.travelers})</dt><dd className="tabular-nums">{formatMoney(totals.per_traveler, s.currency)}</dd></div>
          </dl>

          {ext.profit && <div className="rounded-lg bg-muted/70 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Lock className="size-3" /> Private — agency only</p>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
              <div><dt className="text-[11px] text-muted-foreground">Supplier cost</dt><dd className="tabular-nums">{formatMoney(totals.total_cost, s.currency)}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">Profit</dt><dd className={cn("font-semibold tabular-nums", totals.profit < 0 ? "text-danger" : "text-success")}>{formatMoney(totals.profit, s.currency)}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">Margin</dt><dd className="tabular-nums">{totals.margin_pct.toFixed(1)}%</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">Markup</dt><dd className="tabular-nums">{totals.markup_pct.toFixed(1)}%</dd></div>
            </dl>
            {totals.total_cost > 0 && totals.profit < 0 && <p className="mt-2 flex items-center gap-1.5 text-xs text-danger"><AlertCircle className="size-3" /> Selling below cost.</p>}
            {ext.warnLowMargin && totals.total_cost > 0 && totals.profit >= 0 && totals.margin_pct < agency.min_margin && <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400"><AlertCircle className="size-3" /> Margin is below your {agency.min_margin}% minimum.</p>}
          </div>}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.show_item_prices} onChange={(e) => update({ show_item_prices: e.target.checked })} className="accent-[var(--primary)]" />
            Show per-service prices to customer
          </label>
        </CardContent>
      </Card>

      <div data-tour="qb-share">
      {meta ? (
        <SendQuotePanel
          quoteId={s.id!}
          status={meta.status}
          token={meta.public_token}
          customerEmail={selectedCustomer?.email ?? null}
          customerPhone={selectedCustomer?.phone ?? null}
          customerName={selectedCustomer?.full_name ?? ""}
          agencyName={agency.name}
          title={s.title}
          whatsappTemplate={ext.whatsappTemplate}
          beforeSend={async () => (saveState === "saved" || saveState === "idle" ? true : Boolean(await persist("manual")))}
        />
      ) : (
        <Card><CardContent className="text-sm text-muted-foreground"><Send className="mb-2 size-4" />Save the quotation to get a shareable customer link.</CardContent></Card>
      )}
      </div>

      {meta && s.id && integrations?.ready && <BookingPayments quoteId={s.id} inline={integrations} />}
      {meta && s.id && integrations && <QuoteIntegrations quoteId={s.id} inline={integrations} intro={s.intro} onUseTranslation={(text) => update({ intro: text.slice(0, 5000) })} />}

      {meta && (
        <Card>
          <CardHeader><CardTitle>Activity</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            {(meta.change_requests?.length ?? 0) > 0 && (
              <div className="mb-3 space-y-2">
                {meta.change_requests!.map((c, i) => (
                  <div key={i} className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-[13px] text-sky-950 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-100">
                    <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide opacity-80"><MessageSquareText className="size-3" /> Change request · <RelativeTime iso={c.created_at} /></p>
                    <p className="whitespace-pre-line">{c.note}</p>
                  </div>
                ))}
              </div>
            )}
            {ext.tracking === "off" ? (
              <>
                <div className="flex justify-between"><span className="text-muted-foreground">Sent</span><span suppressHydrationWarning>{meta.sent_at ? timeAgo(meta.sent_at) : "Not yet"}</span></div>
                {meta.responded_at && <div className="flex justify-between"><span className="text-muted-foreground">Responded</span><span><RelativeTime iso={meta.responded_at} /></span></div>}
                <p className="pt-1 text-xs text-muted-foreground">View tracking is off. Turn on <Link href="/dashboard/extensions?e=activity-tracking" className="text-primary hover:underline">Quotation Activity Tracking</Link> to see opens.</p>
              </>
            ) : ext.tracking === "on" ? (
              <>
                <div className="flex justify-between"><span className="text-muted-foreground">Sent</span><span suppressHydrationWarning>{meta.sent_at ? timeAgo(meta.sent_at) : "Not yet"}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Views</span><span>{meta.view_count}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">First viewed</span><span suppressHydrationWarning>{meta.first_viewed_at ? formatDate(meta.first_viewed_at, "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Last viewed</span><span suppressHydrationWarning>{meta.last_viewed_at ? timeAgo(meta.last_viewed_at) : "—"}</span></div>
                {meta.responded_at && <div className="flex justify-between"><span className="text-muted-foreground">Responded</span><span><RelativeTime iso={meta.responded_at} /></span></div>}
                {meta.response_note && <blockquote className="mt-2 rounded-md border-s-2 border-primary bg-muted/60 px-3 py-2 text-[13px] italic">“{meta.response_note}”</blockquote>}
              </>
            ) : (
              <p className="text-muted-foreground" suppressHydrationWarning>See when customers open and accept quotations on <Link href="/dashboard/billing" className="text-primary hover:underline">Professional</Link>.{meta.responded_at && ` Responded $<RelativeTime iso={meta.responded_at} />.`}</p>
            )}
            <a href={`/q/${meta.public_token}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-primary hover:underline">Open customer page <ExternalLink className="size-3" /></a>
          </CardContent>
        </Card>
      )}
    </>
  );

  return (
    <div className="pb-24">
      {/* Top bar */}
      <div data-tour="qb-header" className="-mx-4 mb-6 border-b bg-background/85 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 lg:sticky lg:top-0 lg:z-20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Button asChild variant="ghost" size="icon"><Link href="/dashboard/quotes" aria-label="Back to quotations"><ArrowLeft className="size-4" /></Link></Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-lg font-semibold tracking-tight">{s.title || "New quotation"}</h1>
                {meta && <StatusBadge status={meta.status} />}
              </div>
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>{meta ? meta.reference : "Draft"}</span>
                <span aria-hidden>·</span>
                <span aria-live="polite"><Swap swapKey={offline ? `off-${saveState}` : saveState}><SaveIndicator state={saveState} error={saveError} savedAt={savedAt} isNew={!s.id} offline={offline} /></Swap></span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center">
              <Button variant="ghost" size="icon" onClick={undo} disabled={!historyLen.past} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 className="size-4" /></Button>
              <Button variant="ghost" size="icon" onClick={redo} disabled={!historyLen.future} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 className="size-4" /></Button>
            </div>
            {copilot && ext.ai !== "off" && (
              <Button data-tour="qb-review" variant="outline" size="sm" onClick={() => (copilot.open ? copilot.setOpen(false) : copilot.launch("review"))} title="Review with TripQuote AI (Ctrl+J opens the Copilot)" aria-pressed={copilot.open}>
                <Sparkles className="size-3.5 text-[#7c6cf0]" /> Review
              </Button>
            )}
            <Button data-tour="qb-preview" variant={preview ? "secondary" : "outline"} size="sm" onClick={togglePreview} className="max-sm:hidden" title="Live preview (Ctrl+.)" aria-pressed={preview}><PanelRight className="size-3.5" /> Preview</Button>
            <Button data-tour="qb-library" variant="outline" size="sm" onClick={() => setPicker({})}><Library className="size-3.5" /> Library</Button>
            <Button data-tour="qb-save" size="sm" className="max-sm:hidden" onClick={() => void persist("manual")} disabled={saveState === "saving"} title="Save (Ctrl+S)">{saveState === "saving" ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save</Button>
            <div className="relative">
              <Button variant="ghost" size="icon" onClick={() => setShowMore(!showMore)} aria-label="More actions" aria-expanded={showMore}><MoreHorizontal className="size-4" /></Button>
              {showMore && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setShowMore(false)} aria-hidden />
                  <div className="absolute end-0 z-30 mt-1 w-56 animate-[fade-up_120ms_ease-out] rounded-lg border bg-card p-1 shadow-lg" role="menu">
                    <MenuItem onClick={saveAsPackage}><Bookmark className="size-4" /> Save as reusable package</MenuItem>
                    {meta && (
                      <>
                        <MenuItem onClick={async () => { setShowMore(false); const r = await duplicateQuote(s.id!); if (r.ok) { toast.success("Duplicated"); router.push(`/dashboard/quotes/${r.id}`); } else toast.error(r.error); }}><Copy className="size-4" /> Duplicate</MenuItem>
                        {meta.status !== "accepted" && <MenuItem onClick={async () => { setShowMore(false); const r = await setQuoteStatus(s.id!, "accepted"); if (r.ok) { notifySuccess("quote_accepted", "Quotation accepted", { description: s.title || undefined }); router.refresh(); } }}><Check className="size-4" /> Mark as accepted</MenuItem>}
                        {meta.status !== "rejected" && <MenuItem onClick={async () => { setShowMore(false); const r = await setQuoteStatus(s.id!, "rejected"); if (r.ok) { toast.success("Marked as rejected"); router.refresh(); } }}><AlertCircle className="size-4" /> Mark as rejected</MenuItem>}
                        <div className="my-1 border-t" />
                        <MenuItem danger onClick={async () => { setShowMore(false); if (!confirm("Delete this quotation permanently?")) return; const r = await deleteQuote(s.id!); if (r.ok) { toast.success("Deleted"); router.push("/dashboard/quotes"); } else toast.error(r.error); }}><Trash2 className="size-4" /> Delete</MenuItem>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {aiChecks && (
        <div role="status" className="mb-4 rounded-lg border border-[#7c6cf0]/30 bg-[color-mix(in_srgb,#7c6cf0_7%,var(--card))] px-4 py-3 text-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="flex items-start gap-2 font-medium"><Sparkles className="mt-0.5 size-4 shrink-0 text-[#7c6cf0]" /> {aiChecks.source === "smart_import" ? "Services imported with Smart Import" : aiChecks.source === "itinerary" ? "AI itinerary inserted" : "AI quotation draft loaded"} — review it, then save. Ctrl+Z undoes it.</p>
            <button type="button" onClick={() => setAiChecks(null)} className="text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          {aiChecks.checks.length > 0 && <ul className="mt-2 list-disc space-y-0.5 ps-10 text-[13px] text-muted-foreground">{aiChecks.checks.map((c, i) => <li key={i}>{c}</li>)}</ul>}
        </div>
      )}
      {recovered && (
        <div role="status" className="mb-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-start gap-2">
            <History className="mt-0.5 size-4 shrink-0" />
            <span>
              You have unsaved changes from <RelativeTime iso={new Date(recovered.savedAt)} />.
              {recovered.baseRevision !== null && revisionRef.current !== null && recovered.baseRevision !== revisionRef.current && " This quotation was updated since then — restoring replaces that version."}
            </span>
          </p>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={restoreDraft}>Restore changes</Button>
            <Button size="sm" variant="ghost" onClick={discardDraft}>Discard</Button>
          </div>
        </div>
      )}
      {saveState === "conflict" && (
        <div role="alert" className="mb-4 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>This quotation was saved from another tab or by a teammate. Your edits are safe on this device — load the latest version (you can restore your edits after), or keep yours.</span>
          </p>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={() => { writeDraft(dKey.current, sRef.current, revisionRef.current); leaving.current = true; window.location.reload(); }}>Load latest</Button>
            <Button size="sm" variant="outline" onClick={overwriteConflict}>Keep mine</Button>
          </div>
        </div>
      )}

      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-6", preview ? "xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]" : "xl:grid-cols-[minmax(0,1fr)_360px]")}>
        <div className="min-w-0 space-y-6">
          {/* Customer */}
          <Card data-tour="qb-customer">
            <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Field label="Choose a customer">
                <Select value={s.customer_id ?? ""} onChange={(e) => update({ customer_id: e.target.value || null })}>
                  <option value="">+ New customer</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.email ? ` — ${c.email}` : ""}</option>)}
                </Select>
              </Field>
              {!s.customer_id && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Full name"><Input value={s.newCustomer.full_name} onChange={(e) => update({ newCustomer: { ...s.newCustomer, full_name: e.target.value } })} placeholder="Sarah Mitchell" /></Field>
                  <Field label="Email"><Input type="email" value={s.newCustomer.email} onChange={(e) => update({ newCustomer: { ...s.newCustomer, email: e.target.value } })} placeholder="sarah@example.com" /></Field>
                  <Field label="Phone / WhatsApp"><Input value={s.newCustomer.phone} onChange={(e) => update({ newCustomer: { ...s.newCustomer, phone: e.target.value } })} placeholder="+1 415 555 0142" /></Field>
                  <Field label="Country"><Input value={s.newCustomer.country} onChange={(e) => update({ newCustomer: { ...s.newCustomer, country: e.target.value } })} placeholder="United States" /></Field>
                </div>
              )}
              {selectedCustomer && <p className="text-sm text-muted-foreground">{[selectedCustomer.email, selectedCustomer.phone].filter(Boolean).join(" · ") || "No contact details on file"}</p>}
            </CardContent>
          </Card>

          {/* Trip */}
          <Card data-tour="qb-trip">
            <CardHeader><CardTitle>Trip details</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Quotation title" className="sm:col-span-2"><Input value={s.title} onChange={(e) => update({ title: e.target.value })} placeholder="Bali Honeymoon Escape" /></Field>
              <Field label="Destination" className="sm:col-span-2"><Input value={s.destination} onChange={(e) => update({ destination: e.target.value })} placeholder="Ubud & Seminyak, Bali" /></Field>
              <Field label="Arrival">
                <Input type="date" value={s.start_date} onChange={(e) => {
                  const start = e.target.value;
                  const keep = s.start_date && s.end_date ? nightsBetweenIso(s.start_date, s.end_date) : profile.nights ?? null;
                  update({ start_date: start, ...(start && keep ? { end_date: addDays(start, keep) } : {}) });
                }} />
              </Field>
              <Field label="Departure"><Input type="date" value={s.end_date} min={s.start_date || undefined} onChange={(e) => update({ end_date: e.target.value, trip_profile: { ...profile, ...(s.start_date && e.target.value ? { nights: nightsBetweenIso(s.start_date, e.target.value) ?? profile.nights } : {}) } })} /></Field>
              <Field label="Adults"><Input type="number" min="0" value={s.adults} onChange={(e) => update({ adults: e.target.value })} /></Field>
              <Field label="Children"><Input type="number" min="0" value={s.children} onChange={(e) => update({ children: e.target.value })} /></Field>
              <div className="sm:col-span-2 lg:col-span-4">
                <SubLabel>Duration</SubLabel>
                <div className="flex flex-wrap items-center gap-3">
                  <ChoiceChips size="sm" label="Duration" value={nights && (DURATION_PRESETS as readonly number[]).includes(nights) ? String(nights) : null} onChange={(v) => v && setDuration(Number(v))} options={DURATION_PRESETS.map((d) => ({ value: String(d), label: `${d} nights` }))} />
                  <span className="text-xs text-muted-foreground">{nights ? `${nights} nights${s.start_date ? ` · check-out ${formatDate(addDays(s.start_date, nights), "en", { weekday: "short", day: "numeric", month: "short" })}` : ""}` : "Pick an arrival date and a duration."}{rooms ? ` · ${rooms}` : ""}</span>
                </div>
              </div>
              <Field label="Currency">
                <Select value={s.currency} onChange={(e) => update({ currency: e.target.value })}>
                  {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}
                </Select>
              </Field>
              <Field label="Quotation valid until"><Input type="date" value={s.valid_until} onChange={(e) => update({ valid_until: e.target.value })} /></Field>
              <Field label="Cover image" className="sm:col-span-2"><ImageField value={s.cover_image_url} onChange={(url) => update({ cover_image_url: url })} agencyId={agency.id} folder="covers" /></Field>
              <Field label="Introduction for the customer" className="sm:col-span-2 lg:col-span-4">
                <Textarea value={s.intro} onChange={(e) => update({ intro: e.target.value })} placeholder="Dear Sarah, thank you for choosing us…" />
              </Field>
            </CardContent>
          </Card>

          {/* Trip style */}
          <TripStyle profile={profile} onChange={setProfile} />

          {/* Services */}
          <Card data-tour="qb-services">
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Services & pricing</CardTitle>
                <CardDescription className="flex items-center gap-1.5"><Lock className="size-3" /> Supplier costs are private and never shown to customers.</CardDescription>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kinds: ["hotel", "transfer", "activity", "flight", "package"] })}><Library className="size-3.5" /> From library</Button>
            </CardHeader>
            <CardContent className="space-y-5">
              {grouped.filter((g) => g.items.length).map((g) => (
                <div key={g.cat}>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{CATEGORIES[g.cat].plural}</p>
                  <div className="hidden grid-cols-[1fr_70px_110px_110px_auto] gap-2 px-3 pb-1 text-[11px] text-muted-foreground md:grid">
                    <span className="ps-10">Service</span><span>Qty</span><span>Unit cost</span><span>Unit price</span><span className="w-[76px]" />
                  </div>
                  <div className="space-y-2">
                    {g.items.map((it) => (
                      <ItemRow
                        key={it.key}
                        item={it}
                        currency={s.currency}
                        agencyId={agency.id}
                        trip={trip}
                        onChange={setItem}
                        onRemove={() => {
                          const list = sRef.current.items;
                          const at = list.findIndex((x) => x.key === it.key);
                          update({ items: list.filter((x) => x.key !== it.key) });
                          // Undo puts back exactly this service at its old position, even after other edits.
                          toast(`Removed “${it.title || CATEGORIES[it.category].label}”`, { action: { label: "Undo", onClick: () => { const cur = sRef.current.items; if (cur.some((x) => x.key === it.key)) return; update({ items: [...cur.slice(0, at), it, ...cur.slice(at)] }); } } });
                        }}
                        onDuplicate={() => {
                          const list = sRef.current.items;
                          const at = list.findIndex((x) => x.key === it.key);
                          const copy = { ...it, key: crypto.randomUUID(), details: { ...it.details } };
                          update({ items: [...list.slice(0, at + 1), copy, ...list.slice(at + 1)] });
                          toast.success("Service duplicated");
                        }}
                        onSaveToLibrary={LIBRARY_KIND_FOR[it.category] ? () => void saveItemToLibrary(it) : undefined}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {!s.items.length && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Add flights, hotels, transfers and more — or insert them from your library.</p>}
              <div className="flex flex-wrap gap-2">
                {CATEGORY_ORDER.map((c) => {
                  const C = CATEGORIES[c];
                  return (
                    <Button key={c} type="button" variant="outline" size="sm" onClick={() => update({ items: [...sRef.current.items, newItem(c, { quantity: c === "flight" || c === "insurance" ? String(n(s.adults) + n(s.children) || 1) : "1" })] })}>
                      <Plus className="size-3.5" /> <C.icon className="size-3.5" /> {C.label}
                    </Button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Itinerary */}
          <Card data-tour="qb-itinerary">
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div>
                <CardTitle>Day-by-day itinerary</CardTitle>
                <CardDescription>Drag days to reorder. Dates follow the arrival date.</CardDescription>
              </div>
              {ext.ai === "on" ? (
                <Button type="button" variant="outline" size="sm" onClick={() => (copilot ? copilot.launch("itinerary") : void aiSuggest())} loading={aiBusy}>{!aiBusy && <Sparkles className="size-3.5" />} Draft with AI</Button>
              ) : ext.ai === "upsell" ? (
                <Button asChild variant="ghost" size="sm"><Link href="/dashboard/billing"><Sparkles className="size-3.5" /> AI drafts · Business</Link></Button>
              ) : null}
            </CardHeader>
            <CardContent>
              <ItineraryEditor days={s.days} onChange={(days) => update({ days })} agencyId={agency.id} startDate={s.start_date} />
            </CardContent>
          </Card>

          {/* Inclusions & terms */}
          <Card data-tour="qb-terms">
            <CardHeader className="flex-row items-start justify-between gap-3">
              <CardTitle>Inclusions, terms & notes</CardTitle>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPicker({ kinds: ["policy", "terms", "description", "supplier"] })}><Library className="size-3.5" /> From library</Button>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field label="Included" hint="One per line"><Textarea value={s.included} onChange={(e) => update({ included: e.target.value })} className="min-h-[120px]" placeholder={"Return flights\n7 nights accommodation\nDaily breakfast"} /></Field>
              <Field label="Not included" hint="One per line"><Textarea value={s.excluded} onChange={(e) => update({ excluded: e.target.value })} className="min-h-[120px]" placeholder={"Visa fees\nPersonal expenses"} /></Field>
              <Field label="Payment terms"><Textarea value={s.payment_terms} onChange={(e) => update({ payment_terms: e.target.value })} /></Field>
              <div>
                <Field label="Cancellation policy"><Textarea value={s.cancellation_policy} onChange={(e) => update({ cancellation_policy: e.target.value })} /></Field>
                <button type="button" onClick={() => void saveTextToLibrary("policy", s.cancellation_policy)} className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Bookmark className="size-3" /> Save to library</button>
              </div>
              <div className="sm:col-span-2">
                <Field label="Terms & conditions"><Textarea value={s.terms} onChange={(e) => update({ terms: e.target.value })} /></Field>
                <button type="button" onClick={() => void saveTextToLibrary("terms", s.terms)} className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Bookmark className="size-3" /> Save to library</button>
              </div>
              <Field label="Note to customer"><Textarea value={s.notes_customer} onChange={(e) => update({ notes_customer: e.target.value })} placeholder="Shown on the quotation" /></Field>
              <Field label="Internal notes" hint="Private — only your team sees this"><Textarea value={s.notes_internal} onChange={(e) => update({ notes_internal: e.target.value })} className="bg-amber-50/40 dark:bg-amber-950/10" placeholder="Supplier refs, follow-ups…" /></Field>
            </CardContent>
          </Card>

          {preview && <div className="min-w-0 space-y-6">{sidebar}</div>}
        </div>

        {/* Right column: live preview or pricing sidebar */}
        {preview && publicData ? (
          <div className="fixed inset-0 z-40 bg-background xl:sticky xl:inset-auto xl:top-[76px] xl:z-auto xl:h-[calc(100dvh-100px)] xl:self-start xl:overflow-hidden xl:rounded-xl xl:border">
            <LivePreview data={publicData} publicUrl={meta ? `/q/${meta.public_token}` : undefined} onClose={togglePreview} />
          </div>
        ) : (
          <div className="min-w-0 space-y-6 xl:sticky xl:top-[76px] xl:self-start">{sidebar}</div>
        )}
      </div>

      {picker !== null && <LibraryPicker open kinds={picker?.kinds} onClose={() => setPicker(null)} onInsert={insertFromLibrary} currency={s.currency} />}

      {/* Sticky save bar on small screens */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 backdrop-blur xl:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div><p className="text-xs text-muted-foreground">Total</p><p className="font-semibold tabular-nums">{formatMoney(totals.total, s.currency)}</p></div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={togglePreview}><PanelRight className="size-4" /> Preview</Button>
            <Button onClick={() => void persist("manual")} loading={saveState === "saving"}>{saveState !== "saving" && <Save className="size-4" />} Save</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MenuItem({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button role="menuitem" type="button" onClick={onClick} className={cn("flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted", danger && "text-danger")}>
      {children}
    </button>
  );
}

function TripStyle({ profile, onChange }: { profile: TripProfile; onChange: (p: Partial<TripProfile>) => void }) {
  const [open, setOpen] = useState(Object.keys(profile).length > 0);
  const summary = [
    profile.package_type && PACKAGE_TYPES[profile.package_type].label,
    profile.hotel_class && HOTEL_CLASSES[profile.hotel_class].label,
    profile.meal_plan && MEAL_PLAN_LABELS[profile.meal_plan],
    profile.transfer && profile.transfer !== "none" && TRANSFER_DIRECTIONS[profile.transfer],
  ].filter(Boolean).join(" · ");

  return (
    <Card>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 border-b px-5 py-4 text-start">
        <div className="min-w-0">
          <CardTitle>Trip style</CardTitle>
          <p className="truncate text-[13px] text-muted-foreground">{summary || "Package type, hotel, meals and transfers — shown to the customer as highlights."}</p>
        </div>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
      </button>
      {open && (
        <CardContent className="space-y-4">
          <div>
            <SubLabel>Package type</SubLabel>
            <ChoiceChips size="sm" clearable label="Package type" value={profile.package_type} onChange={(v) => onChange({ package_type: (v ?? undefined) as PackageType | undefined })} options={PACKAGE_ORDER.map((k) => ({ value: k, label: PACKAGE_TYPES[k].label, icon: PACKAGE_TYPES[k].icon }))} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <SubLabel>Hotel</SubLabel>
              <ChoiceChips size="sm" clearable label="Hotel type" value={profile.hotel_class} onChange={(v) => onChange({ hotel_class: (v ?? undefined) as HotelClass | undefined })} options={(Object.keys(HOTEL_CLASSES) as HotelClass[]).map((k) => ({ value: k, label: HOTEL_CLASSES[k].short }))} />
            </div>
            <div>
              <SubLabel>Meals</SubLabel>
              <ChoiceChips size="sm" clearable label="Meal plan" value={profile.meal_plan} onChange={(v) => onChange({ meal_plan: (v ?? undefined) as MealPlan | undefined })} options={(Object.keys(MEAL_PLAN_LABELS) as MealPlan[]).map((k) => ({ value: k, label: MEAL_PLAN_LABELS[k] }))} />
            </div>
          </div>
          <div>
            <SubLabel>Transfers</SubLabel>
            <div className="flex flex-wrap items-center gap-2">
              <ChoiceChips size="sm" clearable label="Transfers" value={profile.transfer} onChange={(v) => onChange({ transfer: (v ?? undefined) as TransferDirection | undefined, ...(v === "none" || !v ? { transfer_type: undefined } : {}) })} options={(Object.keys(TRANSFER_DIRECTIONS) as TransferDirection[]).map((k) => ({ value: k, label: TRANSFER_DIRECTIONS[k] }))} />
              {profile.transfer && profile.transfer !== "none" && (
                <Segmented label="Transfer type" value={profile.transfer_type ?? "private"} onChange={(v) => onChange({ transfer_type: v as TransferType })} options={(Object.keys(TRANSFER_TYPES) as TransferType[]).map((k) => ({ value: k, label: TRANSFER_TYPES[k] }))} />
              )}
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
