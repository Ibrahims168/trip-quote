import { NextResponse } from "next/server";
import { getAgencyContext, canManageAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";

/** GDPR data portability: download all of the agency's data as JSON. */
export async function GET() {
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageAgency(ctx.role)) return NextResponse.json({ error: "Only owners and admins can export agency data." }, { status: 403 });
  if (!rateLimit(`export:${ctx.agency.id}`, 5, 60 * 60_000).ok) return NextResponse.json({ error: "Export limit reached. Try again later." }, { status: 429 });

  const supabase = await createClient();
  const [customers, quotes, items, days, events] = await Promise.all([
    supabase.from("customers").select("*"),
    supabase.from("quotes").select("*"),
    supabase.from("quote_items").select("*"),
    supabase.from("itinerary_days").select("*"),
    supabase.from("quote_events").select("*"),
  ]);

  const payload = {
    exported_at: new Date().toISOString(),
    agency: ctx.agency,
    customers: customers.data ?? [],
    quotes: quotes.data ?? [],
    quote_items: items.data ?? [],
    itinerary_days: days.data ?? [],
    quote_events: events.data ?? [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="tripquote-export-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
