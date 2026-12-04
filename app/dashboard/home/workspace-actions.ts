"use server";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadDashQuotes, loadFx } from "@/lib/dashboard/server";
import { missingFields } from "@/lib/dashboard/metrics";
import { revenueReport, type RevenueReport } from "@/lib/home/workspace";
import { missingAiTable } from "@/lib/ai/config";
import type { HomeResult } from "./actions";

/**
 * Free data for the AI workspace. None of these call a language model or
 * spend AI requests — figures come straight from the agency's records (RLS).
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function homeRevenue(from: string, to: string, label: string): Promise<RevenueReport | null> {
  const ctx = await requireAgency();
  if (!DATE.test(from) || !DATE.test(to) || from > to) return null;
  const quotes = await loadDashQuotes();
  const fx = await loadFx(ctx.agency.default_currency, quotes.filter((q) => q.status === "accepted").map((q) => q.currency));
  return revenueReport(quotes, from, to, label.slice(0, 40), fx);
}

export interface PaymentLine { id: string; label: string; amount: number; currency: string; due_date: string | null; overdue: boolean; quote: { id: string; title: string; customer: string | null } | null }

export async function homePayments(): Promise<{ ready: boolean; rows: PaymentLine[] }> {
  await requireAgency();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quote_payments")
    .select("id, label, amount, currency, due_date, quote:quotes(id, title, reference, customer:customers(full_name))")
    .eq("status", "pending")
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(40);
  if (error) return { ready: false, rows: [] };
  const today = new Date().toISOString().slice(0, 10);
  type Row = { id: string; label: string; amount: number; currency: string; due_date: string | null; quote: { id: string; title: string; reference: string; customer: { full_name: string } | null } | null };
  return {
    ready: true,
    rows: ((data ?? []) as unknown as Row[]).map((p) => ({
      id: p.id, label: p.label, amount: Number(p.amount), currency: p.currency, due_date: p.due_date, overdue: Boolean(p.due_date && p.due_date < today),
      quote: p.quote ? { id: p.quote.id, title: p.quote.title || p.quote.reference, customer: p.quote.customer?.full_name ?? null } : null,
    })),
  };
}

const QUOTE_COLS = "id, reference, title, destination, status, valid_until, start_date, end_date, updated_at, customer:customers(full_name)";
type QRow = { id: string; reference: string; title: string; destination: string | null; status: HomeResult["status"]; valid_until: string | null; start_date: string | null; end_date: string | null; updated_at: string; customer: { full_name: string } | null };

/** Sent quotations whose validity ends within the range. */
export async function homeExpiring(from: string, to: string): Promise<HomeResult[]> {
  await requireAgency();
  if (!DATE.test(from) || !DATE.test(to)) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("quotes").select(QUOTE_COLS).in("status", ["sent", "viewed"]).gte("valid_until", from).lte("valid_until", to).order("valid_until").limit(30);
  return ((data ?? []) as unknown as QRow[]).map((q) => ({
    type: "quote", id: q.id, title: q.title || q.reference, subtitle: [q.reference, q.customer?.full_name, q.destination].filter(Boolean).join(" · "),
    href: `/dashboard/quotes/${q.id}`, status: q.status, date: q.valid_until,
  }));
}

/** The draft edited most recently — what "continue my last quotation" opens. */
export async function homeLastDraft(): Promise<{ id: string; title: string; subtitle: string; updated_at: string; missing: string[] } | null> {
  await requireAgency();
  const quotes = await loadDashQuotes(200);
  const d = quotes.find((q) => q.status === "draft");
  if (!d) return null;
  return { id: d.id, title: d.title || d.reference, subtitle: [d.reference, d.customer?.full_name, d.destination].filter(Boolean).join(" · "), updated_at: d.updated_at, missing: missingFields(d) };
}

// ── Conversation turns that didn't go through the chat endpoint ──────
const turnInput = z.object({
  conversation_id: z.guid().nullable(),
  user: z.string().trim().min(1).max(4000),
  assistant: z.string().trim().min(1).max(4000),
  meta: z.record(z.string(), z.unknown()).default({}),
});

/**
 * Saves a free command or AI-tool turn into the user's conversation history,
 * creating the conversation if needed. Meta (≤ 7.5 KB) lets the card be
 * rebuilt when the conversation is reopened.
 */
export async function saveTurn(input: z.input<typeof turnInput>): Promise<{ ok: true; conversationId: string | null }> {
  const ctx = await requireAgency();
  const p = turnInput.safeParse(input);
  if (!p.success) return { ok: true, conversationId: input.conversation_id ?? null };
  const supabase = await createClient();
  let id = p.data.conversation_id;
  if (!id) {
    const { data, error } = await supabase.from("ai_conversations")
      .insert({ agency_id: ctx.agency.id, user_id: ctx.userId, title: p.data.user.replace(/\s+/g, " ").slice(0, 80), context: { kind: "home", label: "Home" } })
      .select("id").single();
    if (error) return { ok: true, conversationId: null }; // migration missing or offline: the chat still works in the page
    id = data.id as string;
  }
  let meta = p.data.meta;
  if (JSON.stringify(meta).length > 7500) meta = { kind: meta.kind, truncated: true };
  // Explicit, increasing timestamps keep the pair in order when the conversation is reloaded.
  const now = Date.now();
  const rows = [
    { conversation_id: id, agency_id: ctx.agency.id, user_id: ctx.userId, role: "user", content: p.data.user, meta: { page: "home" }, created_at: new Date(now).toISOString() },
    { conversation_id: id, agency_id: ctx.agency.id, user_id: ctx.userId, role: "assistant", content: p.data.assistant, meta, created_at: new Date(now + 1).toISOString() },
  ];
  const { error } = await supabase.from("ai_messages").insert(rows);
  if (!error) await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", id);
  else if (!missingAiTable(error.message)) console.warn("[workspace] saveTurn failed", error.code);
  return { ok: true, conversationId: id };
}
