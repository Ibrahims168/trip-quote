"use server";
import { revalidatePath } from "next/cache";
import { kickAutomations } from "@/lib/integrations/server/kick";
import { getAgencyContext, requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { calculateQuote } from "@/lib/pricing";
import { firstError, quoteSchema, type QuoteInput } from "@/lib/validation";
import { emails, sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/utils";
import { rateLimit } from "@/lib/rate-limit";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type SaveQuoteResult =
  | { ok: true; id: string; customer_id: string | null; revision: number | null }
  | { ok: false; error: string; conflict?: boolean; sessionExpired?: boolean };

function friendly(msg: string) {
  if (msg.includes("PLAN_LIMIT_REACHED")) return "You've used all 3 free quotations this month. Upgrade to Professional for unlimited quotations.";
  if (msg.includes("trip_profile")) return "The database needs the latest update (Phase 1 migration) before quotations can be saved.";
  if (msg.includes("CUSTOMER_NOT_IN_AGENCY")) return "That customer isn't part of your agency.";
  if (msg.includes("NOT_FOUND")) return "This quotation no longer exists — it may have been deleted.";
  return "Could not save. Please try again.";
}

/** True when the database hasn't been given the atomic save_quote() function yet. */
const missingRpc = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || /save_quote|schema cache/i.test(e.message ?? ""));

// ── Content comparison (used to tell real conflicts from harmless ones) ──
const CONTENT_FIELDS = [
  "customer_id", "title", "destination", "start_date", "end_date", "adults", "children", "currency", "cover_image_url", "intro",
  "included", "excluded", "cancellation_policy", "payment_terms", "terms", "notes_internal", "notes_customer", "show_item_prices",
  "valid_until", "discount_type", "discount_value", "tax_rate", "trip_profile",
] as const;
const ITEM_FIELDS = ["category", "title", "description", "details", "image_url", "quantity", "unit_cost", "unit_price"] as const;
const DAY_FIELDS = ["title", "location", "description", "image_url", "accommodation", "transport", "activities"] as const;

const pick = (o: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
/** Stable JSON: sorted keys, numeric strings as numbers, empty strings as null. */
function canon(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (x === "" || x === undefined) return null;
    if (typeof x === "string" && /^-?\d+(\.\d+)?$/.test(x)) return Number(x);
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])]));
    return x;
  };
  return JSON.stringify(norm(v));
}
function contentOf(quote: Record<string, unknown>, items: Record<string, unknown>[], days: Record<string, unknown>[]) {
  return { quote: pick(quote, CONTENT_FIELDS), items: items.map((i) => pick(i, ITEM_FIELDS)), days: days.map((d) => pick(d, DAY_FIELDS)) };
}
async function currentContent(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase.from("quotes").select(`revision, ${CONTENT_FIELDS.join(", ")}, quote_items(${ITEM_FIELDS.join(", ")}, sort_order), itinerary_days(${DAY_FIELDS.join(", ")}, sort_order)`).eq("id", id).maybeSingle();
  if (!data) return null;
  const q = data as unknown as Record<string, unknown> & { revision: number; quote_items: (Record<string, unknown> & { sort_order: number })[]; itinerary_days: (Record<string, unknown> & { sort_order: number })[] };
  const bySort = <T extends { sort_order: number }>(a: T[]) => [...a].sort((x, y) => x.sort_order - y.sort_order);
  return { revision: q.revision, content: contentOf(q, bySort(q.quote_items), bySort(q.itinerary_days)) };
}

/** Create or update a quotation. All totals are recomputed here — client numbers are never trusted. */
export async function saveQuote(input: QuoteInput): Promise<SaveQuoteResult> {
  // No redirect from an autosave: report it so the editor keeps the work and retries after sign-in.
  const ctx = await getAgencyContext();
  if (!ctx) return { ok: false, error: "Your session expired — sign in again in another tab. Your changes are kept on this device.", sessionExpired: true };
  if (ctx.agency.suspended) return { ok: false, error: "This agency account is suspended." };
  if (!rateLimit(`save:${ctx.userId}`, 60, 60_000).ok) return { ok: false, error: "Too many saves — slow down a little." };

  const parsed = quoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const supabase = await createClient();
  const agencyId = ctx.agency.id;

  // Resolve customer (existing → RLS guarantees same agency; new → create)
  let customerId = d.customer_id ?? null;
  if (customerId) {
    const { data } = await supabase.from("customers").select("id").eq("id", customerId).maybeSingle();
    if (!data) return { ok: false, error: "Customer not found." };
  } else if (d.new_customer?.full_name) {
    const { data, error } = await supabase
      .from("customers")
      .insert({ agency_id: agencyId, full_name: d.new_customer.full_name, email: d.new_customer.email || null, phone: d.new_customer.phone || null, country: d.new_customer.country || null })
      .select("id")
      .single();
    if (error) return { ok: false, error: "Could not create the customer." };
    customerId = data.id;
  }

  const totals = calculateQuote({ items: d.items, discount_type: d.discount_type, discount_value: d.discount_value, tax_rate: d.tax_rate, adults: d.adults, children: d.children });

  const row = {
    agency_id: agencyId,
    customer_id: customerId,
    title: d.title,
    destination: d.destination,
    start_date: d.start_date,
    end_date: d.end_date,
    adults: d.adults,
    children: d.children,
    currency: d.currency,
    cover_image_url: d.cover_image_url,
    intro: d.intro,
    included: d.included,
    excluded: d.excluded,
    cancellation_policy: d.cancellation_policy,
    payment_terms: d.payment_terms,
    terms: d.terms,
    notes_internal: d.notes_internal,
    notes_customer: d.notes_customer,
    show_item_prices: d.show_item_prices,
    valid_until: d.valid_until,
    discount_type: d.discount_type,
    discount_value: d.discount_value,
    tax_rate: d.tax_rate,
    total_cost: totals.total_cost,
    subtotal: totals.subtotal,
    discount_amount: totals.discount_amount,
    tax_amount: totals.tax_amount,
    total: totals.total,
    profit: totals.profit,
    trip_profile: d.trip_profile,
  };

  // Preferred path: one database transaction (quote + services + days) with
  // conflict detection. If anything fails, nothing is changed.
  const rpc = await supabase.rpc("save_quote", {
    p_id: d.id ?? null,
    p_expected_revision: d.id ? (d.expected_revision ?? null) : null,
    p_quote: row,
    p_items: d.items,
    p_days: d.days,
  });
  if (!rpc.error) {
    const out = rpc.data as { id: string; revision: number };
    revalidatePath("/dashboard/quotes");
    revalidatePath("/dashboard");
    kickAutomations();
    return { ok: true, id: out.id, customer_id: customerId, revision: out.revision };
  }
  if (!missingRpc(rpc.error)) {
    if (rpc.error.message.includes("CONFLICT")) {
      // A newer revision exists. If it already holds exactly this content (e.g. the
      // same edit saved by this browser just before a refresh), nothing would be
      // lost — accept it. Only a genuinely different version is a conflict.
      const current = await currentContent(supabase, d.id!);
      if (current && canon(current.content) === canon(contentOf(row, d.items, d.days))) {
        return { ok: true, id: d.id!, customer_id: customerId, revision: current.revision };
      }
      return { ok: false, conflict: true, error: "Someone else saved this quotation since you opened it." };
    }
    console.error("[quotes] save failed", rpc.error.code, rpc.error.message);
    return { ok: false, error: friendly(rpc.error.message) };
  }

  // Fallback (database not yet migrated): never delete before the
  // replacement rows are safely stored, so a failure can't lose services.
  let id = d.id ?? null;
  if (id) {
    const { data, error } = await supabase.from("quotes").update(row).eq("id", id).select("id");
    if (error) return { ok: false, error: friendly(error.message) };
    if (!data?.length) return { ok: false, error: friendly("NOT_FOUND") };
  } else {
    const { data, error } = await supabase.from("quotes").insert({ ...row, created_by: ctx.userId, reference: "pending" }).select("id").single();
    if (error) return { ok: false, error: friendly(error.message) };
    id = data.id as string;
    await supabase.from("quote_events").insert({ quote_id: id, agency_id: agencyId, type: "created" });
  }

  const [{ data: oldItems }, { data: oldDays }] = await Promise.all([
    supabase.from("quote_items").select("id").eq("quote_id", id),
    supabase.from("itinerary_days").select("id").eq("quote_id", id),
  ]);
  if (d.items.length) {
    const { error } = await supabase.from("quote_items").insert(d.items.map((it, i) => ({ ...it, quote_id: id, agency_id: agencyId, sort_order: i })));
    if (error) return { ok: false, error: "Some services couldn't be saved. Your previous version is intact — please retry." };
  }
  if (d.days.length) {
    const { error } = await supabase.from("itinerary_days").insert(d.days.map((day, i) => ({ ...day, quote_id: id, agency_id: agencyId, sort_order: i })));
    if (error) return { ok: false, error: "The itinerary couldn't be saved. Your previous version is intact — please retry." };
  }
  if (oldItems?.length) await supabase.from("quote_items").delete().in("id", oldItems.map((r) => r.id));
  if (oldDays?.length) await supabase.from("itinerary_days").delete().in("id", oldDays.map((r) => r.id));

  revalidatePath("/dashboard/quotes");
  revalidatePath("/dashboard");
  kickAutomations();
  return { ok: true, id, customer_id: customerId, revision: null };
}

/** Marks a quotation as sent and (optionally) emails the customer the secure link. */
export async function sendQuote(id: string, opts: { email: boolean; message?: string }): Promise<Result<{ link: string; emailed: boolean }>> {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotes")
    .select("id, title, total, currency, status, valid_until, public_token, customer:customers(full_name, email)")
    .eq("id", id)
    .maybeSingle();
  if (!q) return { ok: false, error: "Quotation not found." };

  const link = appUrl(`/q/${q.public_token}`);
  const customer = q.customer as unknown as { full_name: string; email: string | null } | null;
  if (opts.email && !customer?.email) return { ok: false, error: "This customer has no email address. Copy the link or use WhatsApp instead." };

  if (q.status === "draft" || q.status === "expired") {
    await supabase.from("quotes").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", id);
  }
  await supabase.from("quote_events").insert({ quote_id: id, agency_id: ctx.agency.id, type: "sent", meta: { email: opts.email } });

  let emailed = false;
  if (opts.email && customer?.email) {
    const tpl = emails.quoteToCustomer({
      agencyName: ctx.agency.name,
      color: ctx.plan.can.branding ? ctx.agency.brand_color : "#1d4ed8",
      customerName: customer.full_name,
      title: q.title,
      total: q.total,
      currency: q.currency,
      link,
      validUntil: q.valid_until,
      message: opts.message?.slice(0, 2000),
      whiteLabel: ctx.plan.can.whiteLabel,
      lang: ctx.agency.quote_language,
    });
    const res = await sendEmail({ to: customer.email, ...tpl, replyTo: ctx.agency.email, fromName: ctx.agency.name });
    emailed = res.ok;
  }

  revalidatePath(`/dashboard/quotes/${id}`);
  revalidatePath("/dashboard/quotes");
  return { ok: true, link, emailed };
}

export async function setQuoteStatus(id: string, status: "accepted" | "rejected" | "draft"): Promise<Result> {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const patch: Record<string, unknown> = { status };
  if (status !== "draft") patch.responded_at = new Date().toISOString();
  const { error } = await supabase.from("quotes").update(patch).eq("id", id);
  if (error) return { ok: false, error: "Could not update status." };
  if (status !== "draft") await supabase.from("quote_events").insert({ quote_id: id, agency_id: ctx.agency.id, type: status, meta: { manual: true } });
  revalidatePath(`/dashboard/quotes/${id}`);
  kickAutomations();
  return { ok: true };
}

export async function duplicateQuote(id: string): Promise<Result<{ id: string }>> {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotes").select("*, quote_items(*), itinerary_days(*)").eq("id", id).maybeSingle();
  if (!q) return { ok: false, error: "Quotation not found." };

  const strip = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  const base = strip(q, ["id", "reference", "public_token", "status", "sent_at", "first_viewed_at", "last_viewed_at", "view_count", "responded_at", "response_note", "reminder_sent_at", "created_at", "updated_at", "quote_items", "itinerary_days", "archived_at", "in_negotiation", "revision"]);
  const { data: copy, error } = await supabase
    .from("quotes")
    .insert({ ...base, title: `${q.title} (copy)`.slice(0, 200), created_by: ctx.userId, reference: "pending" })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendly(error.message) };

  const items = (q.quote_items as Record<string, unknown>[]).map((i) => ({ ...strip(i, ["id"]), quote_id: copy.id }));
  const days = (q.itinerary_days as Record<string, unknown>[]).map((d) => ({ ...strip(d, ["id"]), quote_id: copy.id }));
  const [itemsRes, daysRes] = await Promise.all([
    items.length ? supabase.from("quote_items").insert(items) : Promise.resolve({ error: null }),
    days.length ? supabase.from("itinerary_days").insert(days) : Promise.resolve({ error: null }),
  ]);
  if (itemsRes.error || daysRes.error) {
    // Don't leave a half-copied quotation behind.
    await supabase.from("quotes").delete().eq("id", copy.id);
    return { ok: false, error: "Could not duplicate the quotation. Nothing was changed — please try again." };
  }
  await supabase.from("quote_events").insert({ quote_id: copy.id, agency_id: ctx.agency.id, type: "created", meta: { duplicated_from: id } });

  revalidatePath("/dashboard/quotes");
  return { ok: true, id: copy.id };
}

export async function deleteQuote(id: string): Promise<Result> {
  await requireAgency();
  const supabase = await createClient();
  const { error } = await supabase.from("quotes").delete().eq("id", id);
  if (error) return { ok: false, error: "Could not delete the quotation." };
  revalidatePath("/dashboard/quotes");
  revalidatePath("/dashboard");
  return { ok: true };
}
