import "server-only";
import { appUrl } from "@/lib/utils";
import type { Subject, WorkflowContext } from "../workflow";
import { db } from "./connections";

/**
 * Loads the data an automation or inline action may use. Every query is
 * filtered by the agency id from the trusted event/session, never by an id
 * alone. Supplier costs, profit and internal notes are never selected.
 */
const QUOTE_COLS = "id, agency_id, customer_id, reference, title, destination, status, total, currency, start_date, end_date, adults, children, valid_until, public_token, booking_reference, tags";
const CUSTOMER_COLS = "id, full_name, email, phone, country, tags";

type QuoteRow = {
  id: string; customer_id: string | null; reference: string; title: string; destination: string; status: string; total: number | string;
  currency: string; start_date: string | null; end_date: string | null; adults: number; children: number; valid_until: string | null;
  public_token: string; booking_reference: string | null; tags: string[] | null;
};
type CustomerRow = { id: string; full_name: string; email: string | null; phone: string | null; country: string | null; tags: string[] | null };

const toQuote = (q: QuoteRow): NonNullable<WorkflowContext["quote"]> => ({
  id: q.id, reference: q.reference, title: q.title, destination: q.destination ?? "", status: q.status,
  total: Number(q.total) || 0, currency: q.currency, start_date: q.start_date ?? "", end_date: q.end_date ?? "",
  travelers: (q.adults ?? 0) + (q.children ?? 0), valid_until: q.valid_until ?? "", link: appUrl(`/q/${q.public_token}`),
  booking_reference: q.booking_reference ?? "", tags: q.tags ?? [],
});
const toCustomer = (c: CustomerRow): NonNullable<WorkflowContext["customer"]> => ({
  id: c.id, name: c.full_name, first_name: c.full_name.trim().split(/\s+/)[0] ?? "", email: c.email ?? "", phone: c.phone ?? "", country: c.country ?? "", tags: c.tags ?? [],
});

async function loadAgency(agencyId: string) {
  const { data } = await db().from("agencies").select("name, email, phone, plan, suspended").eq("id", agencyId).maybeSingle();
  return data as { name: string; email: string | null; phone: string | null; plan: string; suspended: boolean } | null;
}

async function loadQuote(agencyId: string, id: string) {
  const { data } = await db().from("quotes").select(QUOTE_COLS).eq("agency_id", agencyId).eq("id", id).maybeSingle();
  return data as QuoteRow | null;
}

async function loadCustomer(agencyId: string, id: string | null) {
  if (!id) return null;
  const { data } = await db().from("customers").select(CUSTOMER_COLS).eq("agency_id", agencyId).eq("id", id).maybeSingle();
  return data as CustomerRow | null;
}

export interface LoadedContext { ctx: WorkflowContext; plan: string; suspended: boolean }

export async function buildContext(agencyId: string, subject: Subject, subjectId: string, payload: Record<string, unknown> = {}): Promise<LoadedContext | null> {
  const agency = await loadAgency(agencyId);
  if (!agency) return null;
  const ctx: WorkflowContext = { agency: { name: agency.name, email: agency.email ?? "", phone: agency.phone ?? "" } };

  if (subject === "quote") {
    const q = await loadQuote(agencyId, subjectId);
    if (!q) return null;
    ctx.quote = toQuote(q);
    const c = await loadCustomer(agencyId, q.customer_id);
    if (c) ctx.customer = toCustomer(c);
    if (typeof payload.days_until === "number") ctx.days_until = payload.days_until;
    else if (q.start_date) ctx.days_until = Math.round((new Date(`${q.start_date}T00:00:00Z`).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 86_400_000);
  } else if (subject === "payment") {
    const { data: p } = await db().from("quote_payments").select("id, quote_id, label, amount, currency, due_date, status").eq("agency_id", agencyId).eq("id", subjectId).maybeSingle();
    if (!p) return null;
    const due = (p.due_date as string | null) ?? "";
    ctx.payment = {
      id: p.id as string, label: p.label as string, amount: Number(p.amount), currency: p.currency as string, due_date: due, status: p.status as string,
      days_overdue: due ? Math.max(0, Math.round((Date.now() - new Date(`${due}T00:00:00Z`).getTime()) / 86_400_000)) : 0,
    };
    const q = await loadQuote(agencyId, p.quote_id as string);
    if (q) {
      ctx.quote = toQuote(q);
      const c = await loadCustomer(agencyId, q.customer_id);
      if (c) ctx.customer = toCustomer(c);
    }
  } else {
    const c = await loadCustomer(agencyId, subjectId);
    if (!c) return null;
    ctx.customer = toCustomer(c);
  }
  return { ctx, plan: agency.plan, suspended: agency.suspended };
}

/** Messaging fields for a customer (chat link, consent), agency-scoped. */
export async function customerMessaging(agencyId: string, customerId: string) {
  const { data } = await db().from("customers")
    .select("id, full_name, phone, email, telegram_chat_id, whatsapp_consent_at, whatsapp_opted_out_at, whatsapp_last_inbound_at")
    .eq("agency_id", agencyId).eq("id", customerId).maybeSingle();
  return data as {
    id: string; full_name: string; phone: string | null; email: string | null; telegram_chat_id: string | null;
    whatsapp_consent_at: string | null; whatsapp_opted_out_at: string | null; whatsapp_last_inbound_at: string | null;
  } | null;
}

/** Client-facing quotation content for document exports. No costs, profit or internal notes. */
export async function quoteDocument(agencyId: string, quoteId: string) {
  const { data } = await db().from("quotes")
    .select("reference, title, destination, start_date, end_date, adults, children, currency, intro, included, excluded, cancellation_policy, payment_terms, terms, notes_customer, show_item_prices, valid_until, subtotal, discount_amount, tax_amount, total, customer:customers(full_name), quote_items(title, description, category, quantity, unit_price, sort_order), itinerary_days(title, location, description, accommodation, sort_order)")
    .eq("agency_id", agencyId).eq("id", quoteId).maybeSingle();
  return data as unknown as {
    reference: string; title: string; destination: string; start_date: string | null; end_date: string | null; adults: number; children: number; currency: string;
    intro: string | null; included: string[]; excluded: string[]; cancellation_policy: string | null; payment_terms: string | null; terms: string | null; notes_customer: string | null;
    show_item_prices: boolean; valid_until: string | null; subtotal: number; discount_amount: number; tax_amount: number; total: number;
    customer: { full_name: string } | null;
    quote_items: { title: string; description: string | null; category: string; quantity: number; unit_price: number; sort_order: number }[];
    itinerary_days: { title: string; location: string | null; description: string | null; accommodation: string | null; sort_order: number }[];
  } | null;
}
