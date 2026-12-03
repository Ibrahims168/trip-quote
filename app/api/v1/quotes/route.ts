import { NextResponse } from "next/server";
import { authenticate } from "@/lib/integrations/server/api-keys";
import { apiError, authError, clampLimit, decodeCursor, encodeCursor, QUOTE_FIELDS } from "@/lib/integrations/server/api-response";
import { db } from "@/lib/integrations/server/connections";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = ["draft", "sent", "viewed", "accepted", "rejected", "expired"];

/** GET /api/v1/quotes?status=accepted&limit=25&cursor=… */
export async function GET(req: Request) {
  const auth = await authenticate(req, "quotes:read");
  if (!auth.ok) return authError(auth);
  const url = new URL(req.url);
  const limit = clampLimit(url.searchParams.get("limit"));
  const status = url.searchParams.get("status");
  if (status && !STATUSES.includes(status)) return apiError(400, `status must be one of ${STATUSES.join(", ")}.`);
  const since = url.searchParams.get("updated_since");
  if (since && Number.isNaN(Date.parse(since))) return apiError(400, "updated_since must be an ISO 8601 date.");
  const cursor = decodeCursor(url.searchParams.get("cursor"));
  if (url.searchParams.get("cursor") && !cursor) return apiError(400, "Invalid cursor.");

  let q = db().from("quotes").select(QUOTE_FIELDS).eq("agency_id", auth.caller.agencyId).is("archived_at", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (status) q = q.eq("status", status);
  if (since) q = q.gte("updated_at", new Date(since).toISOString());
  if (cursor) q = q.or(`created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`);

  const { data, error } = await q;
  if (error) return apiError(500, "Couldn't load quotations.");
  const rows = (data ?? []) as unknown as { id: string; created_at: string }[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return NextResponse.json({ data: page, next_cursor: rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null });
}
