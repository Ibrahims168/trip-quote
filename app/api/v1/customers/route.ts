import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/http";
import { authenticate } from "@/lib/integrations/server/api-keys";
import { apiError, authError, clampLimit, decodeCursor, encodeCursor } from "@/lib/integrations/server/api-response";
import { db, logActivity } from "@/lib/integrations/server/connections";
import { kickAutomations } from "@/lib/integrations/server/kick";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FIELDS = "id, full_name, email, phone, country, tags, created_at, updated_at";

/** GET /api/v1/customers?q=sara&limit=25&cursor=… */
export async function GET(req: Request) {
  const auth = await authenticate(req, "customers:read");
  if (!auth.ok) return authError(auth);
  const url = new URL(req.url);
  const limit = clampLimit(url.searchParams.get("limit"));
  const cursor = decodeCursor(url.searchParams.get("cursor"));
  if (url.searchParams.get("cursor") && !cursor) return apiError(400, "Invalid cursor.");
  const search = (url.searchParams.get("q") ?? "").trim().slice(0, 80).replace(/[%_,()*\\]/g, "");

  let q = db().from("customers").select(FIELDS).eq("agency_id", auth.caller.agencyId)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(limit + 1);
  if (search) q = q.or(`full_name.ilike.%${search}%,email.ilike.%${search}%`);
  if (cursor) q = q.or(`created_at.lt."${cursor.createdAt}",and(created_at.eq."${cursor.createdAt}",id.lt.${cursor.id})`);
  const { data, error } = await q;
  if (error) return apiError(500, "Couldn't load customers.");
  const rows = (data ?? []) as { id: string; created_at: string }[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return NextResponse.json({ data: page, next_cursor: rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null });
}

const createSchema = z.object({
  full_name: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254).optional().nullable(),
  phone: z.string().trim().max(40).regex(/^[+\d\s().-]*$/, "phone may contain digits, spaces and + ( ) - . only").optional().nullable(),
  country: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
}).strict();

/** POST /api/v1/customers — creates a customer (fires "Customer added" automations). */
export async function POST(req: Request) {
  const auth = await authenticate(req, "customers:write");
  if (!auth.ok) return authError(auth);
  const body = await readJson(req, 16_000);
  if (!body) return apiError(400, "Send a JSON body.");
  const p = createSchema.safeParse(body);
  if (!p.success) {
    const i = p.error.issues[0];
    return apiError(422, `${i?.path.join(".") || "body"}: ${i?.message ?? "invalid"}`);
  }
  const row = { ...p.data, email: p.data.email?.toLowerCase() || null, phone: p.data.phone || null, country: p.data.country || null, notes: p.data.notes || null, agency_id: auth.caller.agencyId };
  const { data, error } = await db().from("customers").insert(row).select(FIELDS).single();
  if (error) return apiError(500, "Couldn't create the customer.");
  await logActivity({ agencyId: auth.caller.agencyId, kind: "api_key", message: `Customer “${p.data.full_name}” created through the API`, meta: { key: auth.caller.keyId } });
  kickAutomations();
  return NextResponse.json({ data }, { status: 201 });
}
