/**
 * Quotation list filters — one parser + one query builder shared by the
 * Quotations page and CSV export, so a filter always means the same thing.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type QuoteTab = "all" | "attention" | "open" | "draft" | "sent" | "viewed" | "negotiation" | "accepted" | "rejected" | "expired" | "archived";
export const QUOTE_TABS: QuoteTab[] = ["all", "attention", "open", "draft", "sent", "viewed", "negotiation", "accepted", "rejected", "expired", "archived"];
export type QuoteSort = "updated" | "created" | "total" | "profit" | "start" | "valid" | "reference" | "views";
export const PAGE_SIZES = [25, 50, 100] as const;

export interface QuoteFilters {
  q: string;
  tab: QuoteTab;
  customer: string;
  destination: string;
  currency: string;
  tag: string;
  assignee: string;
  createdFrom: string; createdTo: string;
  departFrom: string; departTo: string;
  expiresFrom: string; expiresTo: string;
  sort: QuoteSort;
  dir: "asc" | "desc";
  page: number;
  size: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const clean = (s: string) => s.replace(/[%,()*\\"'.:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseQuoteFilters(sp: Record<string, string | string[] | undefined>): QuoteFilters {
  const g = (k: string) => one(sp[k]);
  const d = (k: string) => (DATE.test(g(k)) ? g(k) : "");
  const tab = g("tab") as QuoteTab;
  const sort = g("sort") as QuoteSort;
  const size = Number(g("size"));
  return {
    q: clean(g("q")),
    tab: QUOTE_TABS.includes(tab) ? tab : "all",
    customer: UUID.test(g("customer")) ? g("customer") : "",
    destination: clean(g("destination")),
    currency: /^[A-Z]{3}$/.test(g("currency")) ? g("currency") : "",
    tag: clean(g("tag")).slice(0, 40),
    assignee: UUID.test(g("assignee")) ? g("assignee") : g("assignee") === "none" ? "none" : "",
    createdFrom: d("created_from"), createdTo: d("created_to"),
    departFrom: d("depart_from"), departTo: d("depart_to"),
    expiresFrom: d("expires_from"), expiresTo: d("expires_to"),
    sort: ["updated", "created", "total", "profit", "start", "valid", "reference", "views"].includes(sort) ? sort : "updated",
    dir: g("dir") === "asc" ? "asc" : "desc",
    page: Math.max(1, Math.floor(Number(g("page")) || 1)),
    size: (PAGE_SIZES as readonly number[]).includes(size) ? size : 25,
  };
}

/** Number of non-default filters (for the "Filters · 3" badge). */
export const activeFilterCount = (f: QuoteFilters) =>
  [f.customer, f.destination, f.currency, f.tag, f.assignee, f.createdFrom || f.createdTo, f.departFrom || f.departTo, f.expiresFrom || f.expiresTo].filter(Boolean).length;

const SORT_COLUMN: Record<QuoteSort, string> = {
  updated: "updated_at", created: "created_at", total: "total", profit: "profit", start: "start_date", valid: "valid_until", reference: "reference", views: "view_count",
};

export const LIST_COLUMNS =
  "id, reference, title, destination, status, currency, total, profit, start_date, end_date, valid_until, view_count, created_at, updated_at, sent_at, responded_at, last_viewed_at, public_token, cover_image_url, tags, assigned_to, in_negotiation, archived_at, customer_id, customer:customers(id, full_name, phone, email)";

/**
 * Applies filters to a Supabase query on `quotes` and returns it (unexecuted) as `{ query }`. `attentionIds` is required
 * for the "attention" tab (computed from real activity by the caller).
 */
export async function applyQuoteFilters<T>(query: T, f: QuoteFilters, supabase: SupabaseClient, attentionIds: string[] = []): Promise<{ query: T }> {
  const today = new Date().toISOString().slice(0, 10);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- PostgREST builder generics are not worth re-declaring here
  let q = query as any;

  if (f.tab === "archived") q = q.not("archived_at", "is", null);
  else q = q.is("archived_at", null);

  switch (f.tab) {
    case "draft": q = q.eq("status", "draft"); break;
    case "open": q = q.in("status", ["sent", "viewed"]).or(`valid_until.is.null,valid_until.gte.${today}`); break;
    case "sent": q = q.eq("status", "sent").or(`valid_until.is.null,valid_until.gte.${today}`).eq("in_negotiation", false); break;
    case "viewed": q = q.eq("status", "viewed").or(`valid_until.is.null,valid_until.gte.${today}`).eq("in_negotiation", false); break;
    case "negotiation": q = q.in("status", ["sent", "viewed"]).eq("in_negotiation", true).or(`valid_until.is.null,valid_until.gte.${today}`); break;
    case "accepted": q = q.eq("status", "accepted"); break;
    case "rejected": q = q.eq("status", "rejected"); break;
    case "expired": q = q.or(`status.eq.expired,and(status.in.(sent,viewed),valid_until.lt.${today})`); break;
    case "attention": q = q.in("id", attentionIds.length ? attentionIds : ["00000000-0000-0000-0000-000000000000"]); break;
  }

  if (f.q) {
    const { data: custs } = await supabase.from("customers").select("id").or(`full_name.ilike.%${f.q}%,email.ilike.%${f.q}%`).limit(50);
    const ors = [`title.ilike.%${f.q}%`, `reference.ilike.%${f.q}%`, `destination.ilike.%${f.q}%`];
    const ids = (custs ?? []).map((c) => c.id as string);
    if (ids.length) ors.push(`customer_id.in.(${ids.join(",")})`);
    q = q.or(ors.join(","));
  }
  if (f.customer) q = q.eq("customer_id", f.customer);
  if (f.destination) q = q.ilike("destination", `%${f.destination}%`);
  if (f.currency) q = q.eq("currency", f.currency);
  if (f.tag) q = q.contains("tags", [f.tag]);
  if (f.assignee === "none") q = q.is("assigned_to", null);
  else if (f.assignee) q = q.eq("assigned_to", f.assignee);
  if (f.createdFrom) q = q.gte("created_at", `${f.createdFrom}T00:00:00Z`);
  if (f.createdTo) q = q.lte("created_at", `${f.createdTo}T23:59:59Z`);
  if (f.departFrom) q = q.gte("start_date", f.departFrom);
  if (f.departTo) q = q.lte("start_date", f.departTo);
  if (f.expiresFrom) q = q.gte("valid_until", f.expiresFrom);
  if (f.expiresTo) q = q.lte("valid_until", f.expiresTo);
  // Wrapped: a PostgREST builder is "thenable", so returning it bare from an async function would execute it.
  return { query: q as T };
}

export const sortColumn = (s: QuoteSort) => SORT_COLUMN[s];

/** Serialises filters back to a query string (used by links and saved views). */
export function filtersToParams(f: Partial<QuoteFilters>): URLSearchParams {
  const p = new URLSearchParams();
  const set = (k: string, v: string | number | undefined) => { if (v !== undefined && v !== "" && v !== null) p.set(k, String(v)); };
  if (f.tab && f.tab !== "all") set("tab", f.tab);
  set("q", f.q); set("customer", f.customer); set("destination", f.destination); set("currency", f.currency); set("tag", f.tag); set("assignee", f.assignee);
  set("created_from", f.createdFrom); set("created_to", f.createdTo); set("depart_from", f.departFrom); set("depart_to", f.departTo);
  set("expires_from", f.expiresFrom); set("expires_to", f.expiresTo);
  if (f.sort && f.sort !== "updated") set("sort", f.sort);
  if (f.dir && f.dir !== "desc") set("dir", f.dir);
  if (f.page && f.page > 1) set("page", f.page);
  if (f.size && f.size !== 25) set("size", f.size);
  return p;
}

export type QuotesView = "table" | "board" | "cards";
export const QUOTES_VIEW_COOKIE = "tq-quotes-view";
