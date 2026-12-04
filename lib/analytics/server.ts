import "server-only";
import { cache } from "react";
import { canManageAgency, requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getExtensions } from "@/lib/extensions/server";
import { followUpConfig } from "@/lib/extensions/state";
import { loadFollowUps, loadFx, loadPayments } from "@/lib/dashboard/server";
import type { FollowUpRow, Fx, PaymentRow } from "@/lib/dashboard/metrics";
import { redactPrivate, type ACustomer, type AItem, type AMember, type APayment, type AQuote } from "./model";

/**
 * One loader for every analytics surface (Overview, Analytics, AI analyst).
 * All reads go through the signed-in user's Supabase client, so row-level
 * security keeps them inside the user's workspace. Private financial fields
 * are removed HERE — before any calculation — for users who may not see them,
 * so no profit-derived number can leak into a page or an AI prompt.
 */
const BASE_COLS = "id, reference, title, status, currency, total, profit, subtotal, discount_amount, tax_amount, total_cost, destination, created_at, updated_at, sent_at, first_viewed_at, last_viewed_at, responded_at, valid_until, view_count, start_date, end_date, public_token, customer_id, created_by, customer:customers(full_name, phone, email)";
const OPTIONAL_COLS = ["booking_status", "assigned_to", "in_negotiation"] as const;

export interface AnalyticsAccess {
  /** Owner/admin with the Profit Manager extension on. */
  profit: boolean;
  /** View tracking available (plan + extension). */
  tracking: boolean;
  /** Business plan analytics. */
  advanced: boolean;
  ai: boolean;
  aiUpsell: boolean;
  followUps: boolean;
  viewedDays: number;
  unopenedDays: number;
  messages: boolean;
  whatsapp: boolean;
}

export const analyticsAccess = cache(async (): Promise<AnalyticsAccess> => {
  const ctx = await requireAgency();
  const ext = await getExtensions();
  const fu = followUpConfig(ext.map);
  return {
    profit: canManageAgency(ctx.role) && ext.map["profit-manager"].on,
    tracking: ctx.plan.can.tracking && fu.tracking,
    advanced: ctx.plan.can.analytics,
    ai: ctx.plan.can.ai && ext.map["ai-assistant"].on,
    aiUpsell: !ctx.plan.can.ai,
    followUps: fu.followUps,
    viewedDays: fu.viewedDays,
    unopenedDays: fu.unopenedDays,
    messages: fu.messages,
    whatsapp: fu.whatsapp,
  };
});

async function loadQuotes(limit: number): Promise<Omit<AQuote, "items">[]> {
  const supabase = await createClient();
  let cols = [BASE_COLS, ...OPTIONAL_COLS].join(", ");
  let archived = true;
  for (let attempt = 0; attempt < 4; attempt++) {
    let qb = supabase.from("quotes").select(cols).order("created_at", { ascending: false }).limit(limit);
    if (archived) qb = qb.is("archived_at", null);
    const { data, error } = await qb;
    if (!error) {
      return ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({
        ...(r as unknown as AQuote),
        total: Number(r.total) || 0, profit: Number(r.profit) || 0, subtotal: Number(r.subtotal) || 0, discount_amount: Number(r.discount_amount) || 0,
        tax_amount: Number(r.tax_amount) || 0, total_cost: Number(r.total_cost) || 0, view_count: Number(r.view_count) || 0,
        booking_status: (r.booking_status as AQuote["booking_status"]) ?? "none", assigned_to: (r.assigned_to as string | null) ?? null, in_negotiation: Boolean(r.in_negotiation),
      }));
    }
    // Older databases: drop whichever optional column is missing and retry.
    if (/archived_at/.test(error.message)) { archived = false; continue; }
    const missing = OPTIONAL_COLS.find((c) => error.message.includes(c));
    if (!missing) break;
    cols = cols.replace(`, ${missing}`, "");
  }
  return [];
}

async function loadItems(quoteIds: string[], withCost: boolean): Promise<Map<string, AItem[]>> {
  const supabase = await createClient();
  const map = new Map<string, AItem[]>();
  if (!quoteIds.length) return map;
  const cols = `quote_id, category, title, quantity, unit_price, details${withCost ? ", unit_cost" : ""}`;
  // Chunk the id list so URLs stay short.
  for (let i = 0; i < quoteIds.length; i += 200) {
    const { data } = await supabase.from("quote_items").select(cols).in("quote_id", quoteIds.slice(i, i + 200)).limit(10_000);
    for (const r of (data ?? []) as unknown as Record<string, unknown>[]) {
      const id = r.quote_id as string;
      const item: AItem = { category: r.category as AItem["category"], title: String(r.title ?? ""), quantity: Number(r.quantity) || 0, unit_price: Number(r.unit_price) || 0, unit_cost: withCost ? Number(r.unit_cost) || 0 : 0, details: (r.details as Record<string, string>) ?? {} };
      const l = map.get(id); if (l) l.push(item); else map.set(id, [item]);
    }
  }
  return map;
}

async function loadAllPayments(): Promise<APayment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("quote_payments").select("id, quote_id, label, amount, currency, status, due_date, paid_at").limit(5000);
  return error ? [] : ((data ?? []) as APayment[]).map((p) => ({ ...p, amount: Number(p.amount) || 0 }));
}

async function loadCustomers(): Promise<ACustomer[]> {
  const supabase = await createClient();
  const first = await supabase.from("customers").select("id, full_name, country, created_at, status").is("archived_at", null).limit(5000);
  if (!first.error) return (first.data ?? []) as ACustomer[];
  const { data } = await supabase.from("customers").select("id, full_name, country, created_at").limit(5000);
  return (data ?? []) as ACustomer[];
}

async function loadMembers(agencyId: string): Promise<AMember[]> {
  const supabase = await createClient();
  const { data: members } = await supabase.from("agency_members").select("user_id").eq("agency_id", agencyId);
  const ids = (members ?? []).map((m) => m.user_id as string);
  if (!ids.length) return [];
  const { data: profiles } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
  return ids.map((id) => {
    const p = (profiles ?? []).find((x) => x.id === id);
    return { id, name: (p?.full_name as string) || (p?.email as string)?.split("@")[0] || "Team member" };
  });
}

export async function loadChangeRequests(): Promise<Map<string, { created_at: string; note: string }>> {
  const supabase = await createClient();
  const { data } = await supabase.from("quote_events").select("quote_id, meta, created_at").eq("type", "change_requested").order("created_at", { ascending: false }).limit(300);
  const m = new Map<string, { created_at: string; note: string }>();
  for (const e of data ?? []) if (!m.has(e.quote_id)) m.set(e.quote_id, { created_at: e.created_at, note: String((e.meta as { note?: string })?.note ?? "") });
  return m;
}

export interface AnalyticsData {
  quotes: AQuote[];
  payments: APayment[];
  /** Pending payment milestones due within 30 days (and overdue). */
  duePayments: PaymentRow[];
  followUps: FollowUpRow[];
  customers: ACustomer[];
  members: AMember[];
  changeRequests: Map<string, { created_at: string; note: string }>;
  fx: Fx;
  access: AnalyticsAccess;
  currency: string;
  minMargin: number;
}

export async function loadAnalyticsData(opts: { customers?: boolean; members?: boolean; limit?: number } = {}): Promise<AnalyticsData> {
  const ctx = await requireAgency();
  const access = await analyticsAccess();
  const in30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const [rawQuotes, payments, duePayments, followUps, customers, members, changeRequests] = await Promise.all([
    loadQuotes(opts.limit ?? 3000),
    loadAllPayments(),
    loadPayments(in30),
    loadFollowUps(in30),
    opts.customers ? loadCustomers() : Promise.resolve([]),
    opts.members ? loadMembers(ctx.agency.id) : Promise.resolve([]),
    loadChangeRequests(),
  ]);
  const items = await loadItems(rawQuotes.map((q) => q.id), access.profit);
  let quotes: AQuote[] = rawQuotes.map((q) => ({ ...q, items: items.get(q.id) ?? [] }));
  if (!access.profit) quotes = quotes.map(redactPrivate);
  const currency = ctx.agency.default_currency;
  const fx = await loadFx(currency, [...quotes.map((q) => q.currency), ...payments.map((p) => p.currency)]);
  return { quotes, payments, duePayments, followUps, customers, members, changeRequests, fx, access, currency, minMargin: Number(ctx.agency.min_margin ?? 5) || 5 };
}
