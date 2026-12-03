import { NextResponse } from "next/server";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getConnection, readSecrets, recordFailure, recordSuccess } from "@/lib/integrations/server/connections";
import { asIntegrationError } from "@/lib/integrations/server/http";
import { geocodeGoogle, staticRouteMap } from "@/lib/integrations/server/providers/travel-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Route map image for a quotation. The Google key is used here, on the
 * server, and never sent to the browser. The quotation is read with the
 * member's own session, so row-level security applies.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const quoteId = url.searchParams.get("quote") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(quoteId)) return NextResponse.json({ error: "Invalid quotation." }, { status: 400 });
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!rateLimit(`maps:${ctx.userId}`, 30, 60_000).ok) return NextResponse.json({ error: "Too many requests." }, { status: 429 });

  const conn = await getConnection(ctx.agency.id, "google-maps");
  if (!conn || !conn.allowed_roles.includes(ctx.role)) return NextResponse.json({ error: "Google Maps isn't connected." }, { status: 404 });

  const supabase = await createClient();
  const { data: q } = await supabase.from("quotes").select("destination, itinerary_days(location, sort_order)").eq("id", quoteId).maybeSingle();
  if (!q) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const days = ((q.itinerary_days as { location: string | null; sort_order: number }[]) ?? []).sort((a, b) => a.sort_order - b.sort_order);
  const places: string[] = [];
  for (const d of days) {
    const loc = d.location?.trim();
    if (loc && places.at(-1)?.toLowerCase() !== loc.toLowerCase()) places.push(loc);
  }
  if (!places.length && q.destination) places.push(String(q.destination));
  if (!places.length) return NextResponse.json({ error: "Add a destination or day locations first." }, { status: 422 });

  try {
    const { api_key } = await readSecrets<{ api_key: string }>(conn);
    const points = (await Promise.all(places.slice(0, 12).map((p) => geocodeGoogle(api_key, p).catch(() => null)))).filter((p): p is { lat: number; lng: number } => p !== null);
    if (!points.length) return NextResponse.json({ error: "Couldn't find these places on the map." }, { status: 422 });
    const img = await staticRouteMap(api_key, points, url.searchParams.get("theme") === "dark");
    await recordSuccess(conn);
    return new NextResponse(img.bytes, { headers: { "Content-Type": img.type, "Cache-Control": "private, max-age=3600" } });
  } catch (e) {
    const err = asIntegrationError(e);
    await recordFailure(conn, err);
    return NextResponse.json({ error: err.message }, { status: 502 });
  }
}
