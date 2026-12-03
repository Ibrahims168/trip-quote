import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { db, firstReceipt, getConnectionById, logActivity, readSecrets, recordSuccess } from "@/lib/integrations/server/connections";
import { verifyStripeSignature } from "@/lib/integrations/server/providers/stripe";
import { kickAutomations } from "@/lib/integrations/server/kick";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StripeEvent {
  id: string;
  type: string;
  data: { object: { id: string; payment_status?: string; payment_intent?: string | null; metadata?: Record<string, string>; amount_total?: number; currency?: string } };
}

/**
 * A workspace's own Stripe account → TripQuote. Verified with the
 * workspace's signing secret and a 5-minute timestamp window; each event is
 * processed once. Marks the matching payment paid, which fires
 * "Payment received" automations.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!rateLimit(`stripe-hook:${id}`, 300, 60_000).ok) return NextResponse.json({ error: "rate limited" }, { status: 429 });
  const conn = await getConnectionById(id);
  if (!conn || conn.integration_id !== "stripe") return NextResponse.json({ error: "not found" }, { status: 404 });
  let s: { webhook_secret?: string };
  try { s = await readSecrets(conn); } catch { return NextResponse.json({ error: "unavailable" }, { status: 410 }); }
  if (!s.webhook_secret) return NextResponse.json({ error: "Add the webhook signing secret in TripQuote first." }, { status: 400 });

  const raw = await req.text();
  if (raw.length > 512_000) return NextResponse.json({ error: "too large" }, { status: 413 });
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), s.webhook_secret)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }
  let ev: StripeEvent;
  try { ev = JSON.parse(raw) as StripeEvent; } catch { return NextResponse.json({ error: "bad payload" }, { status: 400 }); }
  if (!(await firstReceipt(conn.id, `e:${ev.id}`))) return NextResponse.json({ received: true, duplicate: true });

  if (ev.type === "checkout.session.completed" || ev.type === "checkout.session.async_payment_succeeded") {
    const o = ev.data.object;
    const paymentId = o.metadata?.tq_payment_id;
    // The payment must belong to the workspace that owns this Stripe connection.
    if (o.payment_status === "paid" && paymentId && /^[0-9a-f-]{36}$/i.test(paymentId) && o.metadata?.tq_agency_id === conn.agency_id) {
      const { data: p } = await db().from("quote_payments")
        .update({ status: "paid", method: "Stripe", external_ref: (o.payment_intent ?? o.id).slice(0, 200) })
        .eq("id", paymentId).eq("agency_id", conn.agency_id).neq("status", "paid")
        .select("label").maybeSingle();
      if (p) {
        await logActivity({ agencyId: conn.agency_id, kind: "webhook", integrationId: "stripe", connectionId: conn.id, message: `Stripe payment received for “${p.label}”` });
        kickAutomations();
      }
    }
  }
  await recordSuccess(conn);
  return NextResponse.json({ received: true });
}
