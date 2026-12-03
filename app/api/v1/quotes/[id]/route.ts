import { NextResponse } from "next/server";
import { authenticate } from "@/lib/integrations/server/api-keys";
import { apiError, authError, QUOTE_FIELDS } from "@/lib/integrations/server/api-response";
import { db } from "@/lib/integrations/server/connections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/quotes/:id — one quotation with its services (selling prices only) and itinerary. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticate(req, "quotes:read");
  if (!auth.ok) return authError(auth);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return apiError(404, "Quotation not found.");
  const { data, error } = await db().from("quotes")
    .select(`${QUOTE_FIELDS}, items:quote_items(title, category, description, quantity, unit_price, sort_order), itinerary:itinerary_days(title, location, description, sort_order), payments:quote_payments(id, label, amount, currency, due_date, status, paid_at)`)
    .eq("agency_id", auth.caller.agencyId).eq("id", id).maybeSingle();
  if (error) return apiError(500, "Couldn't load the quotation.");
  if (!data) return apiError(404, "Quotation not found.");
  const d = data as Record<string, unknown> & { items: { sort_order: number }[]; itinerary: { sort_order: number }[] };
  d.items.sort((a, b) => a.sort_order - b.sort_order);
  d.itinerary.sort((a, b) => a.sort_order - b.sort_order);
  return NextResponse.json({ data: d });
}
