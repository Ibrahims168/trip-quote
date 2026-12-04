"use server";
import { revalidatePath } from "next/cache";
import { kickAutomations } from "@/lib/integrations/server/kick";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canMove, stageOf, type Stage } from "@/lib/crm";
import { LIST_COLUMNS, applyQuoteFilters, parseQuoteFilters, sortColumn } from "@/lib/quote-query";
import { toCsv } from "@/lib/crm";
import { effectiveStatus } from "@/lib/stats";
import type { FollowUp, Note, QuoteItem } from "@/lib/types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const ids = z.array(z.guid()).min(1).max(500);
const tag = z.string().trim().min(1).max(40);
const MIGRATION_HINT = "This needs the latest database update (migration 20261204).";
const friendly = (msg?: string) => (msg && /archived_at|in_negotiation|assigned_to|tags|notes|follow_ups/.test(msg) && /does not exist|schema cache/.test(msg) ? MIGRATION_HINT : "Something went wrong. Please try again.");

function refresh() {
  revalidatePath("/dashboard/quotes");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/tasks");
}

// ── Detail drawer ───────────────────────────────────────────────────
export interface QuoteDetail {
  quote: {
    id: string; reference: string; title: string; destination: string; status: string; stage: Stage; currency: string;
    start_date: string | null; end_date: string | null; adults: number; children: number; valid_until: string | null;
    subtotal: number; discount_amount: number; tax_amount: number; tax_rate: number; total: number; total_cost: number; profit: number;
    notes_internal: string | null; public_token: string; cover_image_url: string | null; view_count: number; tags: string[];
    sent_at: string | null; first_viewed_at: string | null; last_viewed_at: string | null; responded_at: string | null; response_note: string | null;
    archived_at: string | null; in_negotiation: boolean; assigned_to: string | null; created_at: string; updated_at: string;
  };
  customer: { id: string; full_name: string; email: string | null; phone: string | null; country: string | null } | null;
  items: Pick<QuoteItem, "category" | "title" | "quantity" | "unit_cost" | "unit_price">[];
  dayCount: number;
  events: { id: number; type: string; meta: Record<string, unknown>; created_at: string }[];
  notes: Note[];
  followUps: FollowUp[];
}

export async function getQuoteDetail(id: string): Promise<Result<{ detail: QuoteDetail }>> {
  await requireAgency();
  if (!z.guid().safeParse(id).success) return { ok: false, error: "Not found" };
  const supabase = await createClient();
  const [{ data: q, error }, { data: events }, { data: notes }, { data: followUps }, { count: dayCount }] = await Promise.all([
    supabase.from("quotes").select("*, customer:customers(id, full_name, email, phone, country), quote_items(category, title, quantity, unit_cost, unit_price, sort_order)").eq("id", id).maybeSingle(),
    supabase.from("quote_events").select("id, type, meta, created_at").eq("quote_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("notes").select("id, body, created_at, created_by, customer_id, quote_id").eq("quote_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("follow_ups").select("id, due_date, note, done_at, customer_id, quote_id, created_at").eq("quote_id", id).order("due_date").limit(50),
    supabase.from("itinerary_days").select("id", { count: "exact", head: true }).eq("quote_id", id),
  ]);
  if (error) return { ok: false, error: friendly(error.message) };
  if (!q) return { ok: false, error: "Quotation not found." };
  const items = ((q.quote_items ?? []) as (QuoteItem & { sort_order: number })[]).sort((a, b) => a.sort_order - b.sort_order);
  return {
    ok: true,
    detail: {
      quote: { ...q, status: effectiveStatus(q), stage: stageOf(q), tags: q.tags ?? [], in_negotiation: Boolean(q.in_negotiation) },
      customer: q.customer ?? null,
      items: items.map(({ category, title, quantity, unit_cost, unit_price }) => ({ category, title, quantity, unit_cost, unit_price })),
      dayCount: dayCount ?? 0,
      events: (events ?? []) as QuoteDetail["events"],
      notes: (notes ?? []) as Note[],
      followUps: (followUps ?? []) as FollowUp[],
    },
  };
}

// ── Bulk & quick actions ────────────────────────────────────────────
export async function archiveQuotes(input: string[], archive: boolean): Promise<Result<{ count: number }>> {
  await requireAgency();
  const p = ids.safeParse(input);
  if (!p.success) return { ok: false, error: "Nothing selected." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("quotes").update({ archived_at: archive ? new Date().toISOString() : null }).in("id", p.data).select("id");
  if (error) return { ok: false, error: friendly(error.message) };
  refresh();
  return { ok: true, count: data?.length ?? 0 };
}

export async function tagQuotes(input: string[], add: string[], remove: string[] = []): Promise<Result<{ count: number }>> {
  await requireAgency();
  const p = ids.safeParse(input);
  const a = z.array(tag).max(10).safeParse(add);
  const r = z.array(tag).max(10).safeParse(remove);
  if (!p.success || !a.success || !r.success) return { ok: false, error: "Invalid tags." };
  const supabase = await createClient();
  const { data: rows, error } = await supabase.from("quotes").select("id, tags").in("id", p.data);
  if (error) return { ok: false, error: friendly(error.message) };
  for (const row of rows ?? []) {
    const next = [...new Set([...(row.tags ?? []), ...a.data])].filter((t) => !r.data.includes(t)).slice(0, 20);
    await supabase.from("quotes").update({ tags: next }).eq("id", row.id);
  }
  refresh();
  return { ok: true, count: rows?.length ?? 0 };
}

export async function assignQuotes(input: string[], userId: string | null): Promise<Result<{ count: number }>> {
  const ctx = await requireAgency();
  const p = ids.safeParse(input);
  if (!p.success) return { ok: false, error: "Nothing selected." };
  if (userId !== null && !z.guid().safeParse(userId).success) return { ok: false, error: "Invalid team member." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("quotes").update({ assigned_to: userId }).in("id", p.data).eq("agency_id", ctx.agency.id).select("id");
  if (error) return { ok: false, error: /ASSIGNEE_NOT_MEMBER/.test(error.message) ? "That person isn't a member of your agency." : friendly(error.message) };
  refresh();
  return { ok: true, count: data?.length ?? 0 };
}

/** Deletes drafts only. Sent quotations hold customer history and must be archived instead. */
export async function deleteDraftQuotes(input: string[]): Promise<Result<{ deleted: number; skipped: number }>> {
  await requireAgency();
  const p = ids.safeParse(input);
  if (!p.success) return { ok: false, error: "Nothing selected." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("quotes").delete().in("id", p.data).eq("status", "draft").select("id");
  if (error) return { ok: false, error: friendly(error.message) };
  refresh();
  return { ok: true, deleted: data?.length ?? 0, skipped: p.data.length - (data?.length ?? 0) };
}

/** Pipeline move. Only honest transitions are allowed; nothing fabricates customer actions. */
export async function moveQuote(id: string, to: Stage): Promise<Result<{ stage: Stage }>> {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data: q, error } = await supabase.from("quotes").select("id, status, valid_until, in_negotiation").eq("id", id).maybeSingle();
  if (error) return { ok: false, error: friendly(error.message) };
  if (!q) return { ok: false, error: "Quotation not found." };
  const from = stageOf(q);
  const rule = canMove(from, to);
  if (!rule.ok) return { ok: false, error: rule.reason || "No change." };

  if (to === "negotiation") {
    const { error: e } = await supabase.from("quotes").update({ in_negotiation: true }).eq("id", id);
    if (e) return { ok: false, error: friendly(e.message) };
  } else if (to === "sent") {
    await supabase.from("quotes").update({ in_negotiation: false }).eq("id", id);
  } else if (to === "accepted" || to === "rejected") {
    const { error: e } = await supabase.from("quotes").update({ status: to, responded_at: new Date().toISOString(), in_negotiation: false }).eq("id", id);
    if (e) return { ok: false, error: friendly(e.message) };
    // Recorded as the agent's action, never as the customer's.
    await supabase.from("quote_events").insert({ quote_id: id, agency_id: ctx.agency.id, type: to, meta: { manual: true, via: "pipeline" } });
    kickAutomations();
  }
  refresh();
  return { ok: true, stage: to };
}

// ── Notes & follow-ups (shared with the CRM) ────────────────────────
const target = z.object({ quote_id: z.guid().nullable().optional(), customer_id: z.guid().nullable().optional() }).refine((t) => t.quote_id || t.customer_id, "Missing record");

export async function addNote(input: { quote_id?: string | null; customer_id?: string | null; body: string }): Promise<Result<{ note: Note }>> {
  const ctx = await requireAgency();
  const t = target.safeParse(input);
  const body = z.string().trim().min(1, "Write something first").max(5000).safeParse(input.body);
  if (!t.success || !body.success) return { ok: false, error: body.success ? "Missing record" : body.error.issues[0]!.message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("notes").insert({ agency_id: ctx.agency.id, quote_id: t.data.quote_id ?? null, customer_id: t.data.customer_id ?? null, body: body.data, created_by: ctx.userId }).select("id, body, created_at, created_by, customer_id, quote_id").single();
  if (error || !data) return { ok: false, error: friendly(error?.message) };
  if (t.data.customer_id) revalidatePath(`/dashboard/customers/${t.data.customer_id}`);
  return { ok: true, note: data as Note };
}

export async function deleteNote(id: string): Promise<Result> {
  await requireAgency();
  const supabase = await createClient();
  const { error } = await supabase.from("notes").delete().eq("id", id);
  return error ? { ok: false, error: friendly(error.message) } : { ok: true };
}

export async function addFollowUp(input: { quote_id?: string | null; customer_id?: string | null; due_date: string; note?: string }): Promise<Result<{ followUp: FollowUp }>> {
  const ctx = await requireAgency();
  const t = target.safeParse(input);
  if (!t.success) return { ok: false, error: "Missing record" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.due_date)) return { ok: false, error: "Pick a date." };
  const note = (input.note ?? "").trim().slice(0, 1000) || null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("follow_ups").insert({ agency_id: ctx.agency.id, quote_id: t.data.quote_id ?? null, customer_id: t.data.customer_id ?? null, due_date: input.due_date, note, created_by: ctx.userId }).select("id, due_date, note, done_at, customer_id, quote_id, created_at").single();
  if (error || !data) return { ok: false, error: friendly(error?.message) };
  refresh();
  if (t.data.customer_id) revalidatePath(`/dashboard/customers/${t.data.customer_id}`);
  return { ok: true, followUp: data as FollowUp };
}

export async function setFollowUpDone(id: string, done: boolean): Promise<Result> {
  await requireAgency();
  const supabase = await createClient();
  const { error } = await supabase.from("follow_ups").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id);
  if (error) return { ok: false, error: friendly(error.message) };
  refresh();
  return { ok: true };
}

// ── Export ──────────────────────────────────────────────────────────
/** CSV of the selected quotations, or of everything matching the current filters (max 5,000). */
export async function exportQuotesCsv(input: { ids?: string[]; params?: Record<string, string> }): Promise<Result<{ csv: string; count: number }>> {
  await requireAgency();
  const supabase = await createClient();
  let query = supabase.from("quotes").select(LIST_COLUMNS).limit(5000);
  if (input.ids?.length) {
    const p = ids.safeParse(input.ids);
    if (!p.success) return { ok: false, error: "Invalid selection." };
    query = query.in("id", p.data);
  } else {
    const f = parseQuoteFilters(input.params ?? {});
    query = (await applyQuoteFilters(query, { ...f, tab: f.tab === "attention" ? "all" : f.tab }, supabase)).query.order(sortColumn(f.sort), { ascending: f.dir === "asc" });
  }
  const { data, error } = await query;
  if (error) return { ok: false, error: friendly(error.message) };
  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const csv = toCsv([
    ["Reference", "Title", "Customer", "Destination", "Status", "Departure", "Return", "Valid until", "Currency", "Total", "Profit (private)", "Views", "Tags", "Created", "Last updated"],
    ...rows.map((q) => [
      q.reference as string, q.title as string, (q.customer as { full_name?: string } | null)?.full_name ?? "", q.destination as string,
      effectiveStatus(q as { status: never; valid_until: string | null }), (q.start_date as string) ?? "", (q.end_date as string) ?? "", (q.valid_until as string) ?? "",
      q.currency as string, Number(q.total).toFixed(2), Number(q.profit).toFixed(2), q.view_count as number, ((q.tags as string[]) ?? []).join("|"),
      String(q.created_at).slice(0, 10), String(q.updated_at).slice(0, 10),
    ]),
  ]);
  return { ok: true, csv, count: rows.length };
}
