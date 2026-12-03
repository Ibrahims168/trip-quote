import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { db, firstReceipt, getConnectionById, logActivity, readSecrets } from "@/lib/integrations/server/connections";
import { isOptIn, isOptOut, verifyMetaSignature, type WhatsAppCreds } from "@/lib/integrations/server/providers/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Meta's subscription handshake: echo hub.challenge when the verify token matches. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(req.url);
  const conn = await getConnectionById(id);
  if (!conn || conn.integration_id !== "whatsapp-business") return new NextResponse("not found", { status: 404 });
  let s: WhatsAppCreds;
  try { s = await readSecrets<WhatsAppCreds>(conn); } catch { return new NextResponse("unavailable", { status: 410 }); }
  const token = url.searchParams.get("hub.verify_token") ?? "";
  if (url.searchParams.get("hub.mode") === "subscribe" && safeEqual(token, s.verify_token)) {
    await logActivity({ agencyId: conn.agency_id, kind: "webhook", integrationId: conn.integration_id, connectionId: conn.id, message: "Meta webhook subscription verified" });
    return new NextResponse((url.searchParams.get("hub.challenge") ?? "").slice(0, 200), { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new NextResponse("forbidden", { status: 403 });
}

interface WaPayload {
  entry?: { changes?: { value?: {
    metadata?: { phone_number_id?: string };
    messages?: { id: string; from: string; type: string; text?: { body?: string }; button?: { text?: string } }[];
    statuses?: { id: string; status: string; recipient_id?: string; errors?: { title?: string; message?: string }[] }[];
  } }[] }[];
}

const last = (digits: string) => digits.replace(/\D/g, "").slice(-9);

/** Inbound messages and delivery statuses, verified with X-Hub-Signature-256. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!rateLimit(`wa-hook:${id}`, 600, 60_000).ok) return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const conn = await getConnectionById(id);
  if (!conn || conn.integration_id !== "whatsapp-business") return NextResponse.json({ error: "not found" }, { status: 404 });
  let s: WhatsAppCreds;
  try { s = await readSecrets<WhatsAppCreds>(conn); } catch { return NextResponse.json({ error: "unavailable" }, { status: 410 }); }

  const raw = await req.text();
  if (raw.length > 256_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), s.app_secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let body: WaPayload;
  try { body = JSON.parse(raw) as WaPayload; } catch { return NextResponse.json({ ok: true }); }

  const agency = conn.agency_id;
  for (const change of body.entry?.flatMap((e) => e.changes ?? []) ?? []) {
    const v = change.value;
    if (!v || (v.metadata?.phone_number_id && v.metadata.phone_number_id !== s.phone_number_id)) continue;

    for (const m of v.messages ?? []) {
      if (!(await firstReceipt(conn.id, `m:${m.id}`))) continue;
      // Match the sender to a customer of THIS workspace by phone number.
      const { data: candidates } = await db().from("customers").select("id, full_name, phone").eq("agency_id", agency).not("phone", "is", null).ilike("phone", `%${last(m.from).slice(-4)}%`).limit(50);
      const customer = (candidates ?? []).find((c) => last(String(c.phone)) === last(m.from));
      if (!customer) continue;
      const text = m.text?.body ?? m.button?.text ?? "";
      const now = new Date().toISOString();
      const patch: Record<string, unknown> = { whatsapp_last_inbound_at: now };
      if (isOptOut(text)) patch.whatsapp_opted_out_at = now;
      else if (isOptIn(text)) Object.assign(patch, { whatsapp_consent_at: now, whatsapp_consent_source: "Replied START on WhatsApp" });
      await db().from("customers").update(patch).eq("id", customer.id).eq("agency_id", agency);
      if (patch.whatsapp_opted_out_at) await logActivity({ agencyId: agency, kind: "consent", integrationId: conn.integration_id, connectionId: conn.id, message: `${customer.full_name} opted out of WhatsApp messages (replied “${text.slice(0, 20)}”)` });
      if (patch.whatsapp_consent_at) await logActivity({ agencyId: agency, kind: "consent", integrationId: conn.integration_id, connectionId: conn.id, message: `${customer.full_name} opted in to WhatsApp messages` });
    }

    for (const st of v.statuses ?? []) {
      if (st.status !== "failed") continue;
      if (!(await firstReceipt(conn.id, `s:${st.id}:failed`))) continue;
      const reason = st.errors?.[0]?.message ?? st.errors?.[0]?.title ?? "unknown reason";
      await logActivity({ agencyId: agency, kind: "webhook", level: "warn", integrationId: conn.integration_id, connectionId: conn.id, message: `A WhatsApp message couldn't be delivered: ${reason}`.slice(0, 500) });
    }
  }
  return NextResponse.json({ ok: true });
}
