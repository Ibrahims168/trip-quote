"use server";
import { revalidatePath } from "next/cache";
import { kickAutomations } from "@/lib/integrations/server/kick";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { firstError } from "@/lib/validation";
import { findDuplicates, isEmail, normEmail, normPhone, SEGMENT_ORDER, type Segment } from "@/lib/crm";
import { CURRENCY_CODES } from "@/lib/currency";
import type { FollowUp, Note } from "@/lib/types";
import type { QuoteStatus } from "@/lib/quote-config";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Dup = { id: string; full_name: string; email: string | null; phone: string | null; reason: "email" | "phone" };

const PLAN_MSG = "Customer management is available on Professional.";
const MIGRATION_HINT = "This needs the latest database update (migration 20261204).";
const friendly = (msg?: string) => (msg && /does not exist|schema cache/.test(msg) ? MIGRATION_HINT : "Something went wrong. Please try again.");
const ids = z.array(z.guid()).min(1).max(2000);
const str = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));

const prefsSchema = z.object({
  destinations: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  hotel_classes: z.array(z.string().max(20)).max(10).optional(),
  meal_plans: z.array(z.string().max(5)).max(5).optional(),
  budget_min: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
  budget_max: z.coerce.number().min(0).max(10_000_000).nullable().optional(),
  budget_currency: z.enum(CURRENCY_CODES).nullable().optional(),
  travelers: z.string().trim().max(120).nullable().optional(),
  styles: z.array(z.string().max(30)).max(10).optional(),
}).strip().default({});

const customerInput = z.object({
  id: z.guid().optional().nullable(),
  full_name: z.string().trim().min(1, "Name is required").max(160),
  email: z.string().trim().max(200).optional().nullable().transform((v) => (v ? v.toLowerCase() : null)).refine((v) => v === null || isEmail(v), "That email address doesn't look right"),
  phone: str(50),
  country: str(80),
  notes: str(5000),
  status: z.enum(SEGMENT_ORDER as [Segment, ...Segment[]]).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  preferred_language: str(10),
  preferred_currency: z.enum(CURRENCY_CODES).nullable().optional(),
  preferences: prefsSchema,
});
export type CustomerInput = z.input<typeof customerInput>;

async function guard() {
  const ctx = await requireAgency();
  if (!ctx.plan.can.customers) return { ctx, error: PLAN_MSG };
  return { ctx, error: null as string | null };
}
function refresh(id?: string) {
  revalidatePath("/dashboard/customers");
  if (id) revalidatePath(`/dashboard/customers/${id}`);
}

/** Existing customers sharing the email or phone number (normalised). */
export async function findCustomerDuplicates(input: { id?: string | null; email?: string | null; phone?: string | null }): Promise<Dup[]> {
  const { error } = await guard();
  if (error) return [];
  const e = normEmail(input.email);
  const p = normPhone(input.phone);
  if (!e && p.length < 7) return [];
  const supabase = await createClient();
  const ors = [e && `email.ilike.${e.replace(/[%,()*\\]/g, "")}`, p.length >= 7 && `phone.ilike.%${p.slice(-6)}%`].filter(Boolean).join(",");
  const { data } = await supabase.from("customers").select("id, full_name, email, phone").or(ors).limit(20);
  return findDuplicates({ id: input.id ?? undefined, full_name: "", email: input.email, phone: input.phone }, (data ?? []) as Dup[]).map((d) => ({ ...d.match, reason: d.reason }));
}

export async function saveCustomer(input: CustomerInput, opts: { allowDuplicate?: boolean } = {}): Promise<Result<{ id: string }> | { ok: false; error: string; duplicates: Dup[] }> {
  const { ctx, error: gate } = await guard();
  if (gate) return { ok: false, error: gate };
  const parsed = customerInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const { id, ...data } = parsed.data;
  if (!opts.allowDuplicate) {
    const dups = await findCustomerDuplicates({ id, email: data.email, phone: data.phone });
    if (dups.length) return { ok: false, error: "A customer with this contact already exists.", duplicates: dups };
  }
  const supabase = await createClient();
  const row = { ...data, tags: [...new Set(data.tags)] };
  const { data: saved, error } = id
    ? await supabase.from("customers").update(row).eq("id", id).select("id").single()
    : await supabase.from("customers").insert({ ...row, agency_id: ctx.agency.id }).select("id").single();
  if (error || !saved) return { ok: false, error: friendly(error?.message) };
  refresh(saved.id);
  if (!id) kickAutomations();
  return { ok: true, id: saved.id };
}

export async function tagCustomers(input: string[], add: string[], remove: string[] = []): Promise<Result<{ count: number }>> {
  const { error: gate } = await guard();
  if (gate) return { ok: false, error: gate };
  const p = ids.safeParse(input);
  if (!p.success) return { ok: false, error: "Nothing selected." };
  const clean = (l: string[]) => l.map((t) => t.trim().slice(0, 40)).filter(Boolean);
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("customers").select("id, tags").in("id", p.data);
  if (error) return { ok: false, error: friendly(error.message) };
  for (const r of rows ?? []) {
    const next = [...new Set([...(r.tags ?? []), ...clean(add)])].filter((t) => !clean(remove).includes(t)).slice(0, 20);
    await supabase.from("customers").update({ tags: next }).eq("id", r.id);
  }
  refresh();
  return { ok: true, count: rows?.length ?? 0 };
}

export async function setCustomerStatus(input: string[], status: Segment | null): Promise<Result<{ count: number }>> {
  const { error: gate } = await guard();
  if (gate) return { ok: false, error: gate };
  const p = ids.safeParse(input);
  if (!p.success || (status !== null && !SEGMENT_ORDER.includes(status))) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").update({ status }).in("id", p.data).select("id");
  if (error) return { ok: false, error: friendly(error.message) };
  refresh();
  return { ok: true, count: data?.length ?? 0 };
}

export async function archiveCustomers(input: string[], archive: boolean): Promise<Result<{ count: number }>> {
  const { error: gate } = await guard();
  if (gate) return { ok: false, error: gate };
  const p = ids.safeParse(input);
  if (!p.success) return { ok: false, error: "Nothing selected." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").update({ archived_at: archive ? new Date().toISOString() : null }).in("id", p.data).select("id");
  if (error) return { ok: false, error: friendly(error.message) };
  refresh();
  return { ok: true, count: data?.length ?? 0 };
}

/**
 * GDPR erasure. Customers linked to quotations are protected: the caller must
 * explicitly confirm unlinking (quotations are kept, without the customer).
 */
export async function deleteCustomers(input: string[], opts: { unlinkQuotes?: boolean } = {}): Promise<Result<{ deleted: number }> | { ok: false; error: string; linked: number }> {
  const { error: gate } = await guard();
  if (gate) return { ok: false, error: gate };
  const p = ids.safeParse(input);
  if (!p.success) return { ok: false, error: "Nothing selected." };
  const supabase = await createClient();
  const { count } = await supabase.from("quotes").select("id", { count: "exact", head: true }).in("customer_id", p.data);
  if ((count ?? 0) > 0 && !opts.unlinkQuotes) return { ok: false, error: "Linked to quotations.", linked: count ?? 0 };
  const { data, error } = await supabase.from("customers").delete().in("id", p.data).select("id");
  if (error) return { ok: false, error: friendly(error.message) };
  refresh();
  revalidatePath("/dashboard/quotes");
  return { ok: true, deleted: data?.length ?? 0 };
}

// ── Import ──────────────────────────────────────────────────────────
const importRow = z.object({
  full_name: z.string().trim().min(1).max(160),
  email: z.string().trim().max(200).nullable().transform((v) => (v ? v.toLowerCase() : null)).refine((v) => v === null || isEmail(v)),
  phone: z.string().trim().max(50).nullable(),
  country: z.string().trim().max(80).nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10),
  notes: z.string().trim().max(5000).nullable(),
});

export async function importCustomers(rows: unknown[], opts: { skipDuplicates: boolean }): Promise<Result<{ imported: number; duplicates: number; invalid: number }>> {
  const { ctx, error: gate } = await guard();
  if (gate) return { ok: false, error: gate };
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "Nothing to import." };
  if (rows.length > 5000) return { ok: false, error: "Import up to 5,000 customers at a time." };
  const supabase = await createClient();
  const { data: existing, error } = await supabase.from("customers").select("id, full_name, email, phone").limit(20000);
  if (error) return { ok: false, error: friendly(error.message) };

  const pool = [...(existing ?? [])] as { id?: string; full_name: string; email: string | null; phone: string | null }[];
  const valid: z.output<typeof importRow>[] = [];
  let invalid = 0, duplicates = 0;
  for (const r of rows) {
    const p = importRow.safeParse(r);
    if (!p.success) { invalid++; continue; }
    if (opts.skipDuplicates && findDuplicates(p.data, pool).length) { duplicates++; continue; }
    valid.push(p.data);
    pool.push(p.data);
  }
  for (let i = 0; i < valid.length; i += 500) {
    const { error: e } = await supabase.from("customers").insert(valid.slice(i, i + 500).map((v) => ({ ...v, agency_id: ctx.agency.id })));
    if (e) return { ok: false, error: `Imported ${i} before an error: ${friendly(e.message)}` };
  }
  refresh();
  if (valid.length) kickAutomations();
  return { ok: true, imported: valid.length, duplicates, invalid };
}

// ── Detail (drawer & profile) ───────────────────────────────────────
export interface CustomerQuote { id: string; reference: string; title: string; destination: string; status: QuoteStatus; in_negotiation: boolean; currency: string; total: number; profit: number; valid_until: string | null; start_date: string | null; created_at: string; updated_at: string; sent_at: string | null; responded_at: string | null; last_viewed_at: string | null; view_count: number; trip_profile: Record<string, unknown> | null; public_token: string }

export async function getCustomerDetail(id: string) {
  const { error: gate } = await guard();
  if (gate) return { ok: false as const, error: gate };
  if (!z.guid().safeParse(id).success) return { ok: false as const, error: "Not found" };
  const supabase = await createClient();
  const [{ data: customer, error }, { data: quotes }, { data: notes }, { data: followUps }] = await Promise.all([
    supabase.from("customers").select("*").eq("id", id).maybeSingle(),
    supabase.from("quotes").select("id, reference, title, destination, status, in_negotiation, currency, total, profit, valid_until, start_date, created_at, updated_at, sent_at, responded_at, last_viewed_at, view_count, trip_profile, public_token").eq("customer_id", id).order("created_at", { ascending: false }).limit(200),
    supabase.from("notes").select("id, body, created_at, created_by, customer_id, quote_id").eq("customer_id", id).order("created_at", { ascending: false }).limit(100),
    supabase.from("follow_ups").select("id, due_date, note, done_at, customer_id, quote_id, created_at").eq("customer_id", id).order("due_date").limit(100),
  ]);
  if (error) return { ok: false as const, error: friendly(error.message) };
  if (!customer) return { ok: false as const, error: "Customer not found." };
  const qids = (quotes ?? []).map((q) => q.id);
  const { data: events } = qids.length
    ? await supabase.from("quote_events").select("id, quote_id, type, meta, created_at").in("quote_id", qids).order("created_at", { ascending: false }).limit(100)
    : { data: [] };
  return {
    ok: true as const,
    customer,
    quotes: (quotes ?? []) as CustomerQuote[],
    notes: (notes ?? []) as Note[],
    followUps: (followUps ?? []) as FollowUp[],
    events: (events ?? []) as { id: number; quote_id: string; type: string; meta: Record<string, unknown>; created_at: string }[],
  };
}
