import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { QuoteBuilder, type BuilderState } from "@/components/quote/quote-builder";
import type { ItineraryDay, Quote, QuoteItem } from "@/lib/types";
import { effectiveStatus } from "@/lib/stats";
import { readTripProfile } from "@/lib/trip-profile";
import { builderAgency } from "@/lib/public-agency";
import { getExtensions } from "@/lib/extensions/server";
import { builderExtensions } from "@/lib/extensions/state";
import { getInlineIntegrations } from "@/lib/integrations/server/views";

export const metadata: Metadata = { title: "Edit quotation" };

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireAgency();
  const supabase = await createClient();

  // Everything the editor needs loads in one parallel batch.
  const [{ data: quote }, { data: customers }, { data: requests }, extensions, integrations] = await Promise.all([
    supabase.from("quotes").select("*, quote_items(*), itinerary_days(*)").eq("id", id).maybeSingle(),
    supabase.from("customers").select("id, full_name, email, phone").order("full_name").limit(1000),
    supabase.from("quote_events").select("meta, created_at").eq("quote_id", id).eq("type", "change_requested").order("created_at", { ascending: false }).limit(10),
    getExtensions(),
    getInlineIntegrations(),
  ]);
  if (!quote) notFound();

  const q = quote as Quote & { quote_items: QuoteItem[]; itinerary_days: ItineraryDay[] };
  const items = [...q.quote_items].sort((a, b) => a.sort_order - b.sort_order);
  const days = [...q.itinerary_days].sort((a, b) => a.sort_order - b.sort_order);

  const initial: BuilderState = {
    id: q.id,
    customer_id: q.customer_id,
    newCustomer: { full_name: "", email: "", phone: "", country: "" },
    title: q.title,
    destination: q.destination,
    start_date: str(q.start_date),
    end_date: str(q.end_date),
    adults: str(q.adults),
    children: str(q.children),
    currency: q.currency,
    cover_image_url: q.cover_image_url,
    intro: str(q.intro),
    included: q.included.join("\n"),
    excluded: q.excluded.join("\n"),
    cancellation_policy: str(q.cancellation_policy),
    payment_terms: str(q.payment_terms),
    terms: str(q.terms),
    notes_internal: str(q.notes_internal),
    notes_customer: str(q.notes_customer),
    show_item_prices: q.show_item_prices,
    valid_until: str(q.valid_until),
    discount_type: q.discount_type,
    discount_value: str(q.discount_value),
    tax_rate: str(q.tax_rate),
    trip_profile: readTripProfile(q.trip_profile),
    items: items.map((i) => ({
      key: i.id,
      category: i.category,
      title: i.title,
      description: str(i.description),
      details: i.details ?? {},
      image_url: i.image_url,
      quantity: str(i.quantity),
      unit_cost: str(i.unit_cost),
      unit_price: str(i.unit_price),
    })),
    days: days.map((d) => ({
      key: d.id,
      title: d.title,
      location: str(d.location),
      description: str(d.description),
      image_url: d.image_url,
      accommodation: str(d.accommodation),
      transport: str(d.transport),
      activities: (d.activities ?? []).join("\n"),
    })),
  };

  return (
    // Keyed by id (not updated_at): autosave must never remount the editor mid-typing.
    <QuoteBuilder
      key={q.id}
      initial={initial}
      meta={{
        reference: q.reference,
        status: effectiveStatus(q),
        public_token: q.public_token,
        view_count: q.view_count,
        first_viewed_at: q.first_viewed_at,
        last_viewed_at: q.last_viewed_at,
        sent_at: q.sent_at,
        responded_at: q.responded_at,
        response_note: q.response_note,
        revision: typeof (q as { revision?: number }).revision === "number" ? (q as { revision?: number }).revision : null,
        change_requests: (requests ?? []).map((r) => ({ note: String((r.meta as { note?: string })?.note ?? ""), created_at: r.created_at as string })),
      }}
      customers={customers ?? []}
      agency={builderAgency(ctx.agency)}
      can={{ ai: ctx.plan.can.ai, tracking: ctx.plan.can.tracking }}
      ext={builderExtensions(extensions.map)}
      integrations={integrations}
    />
  );
}
