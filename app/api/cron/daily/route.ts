import { safeEqual } from "@/lib/http";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { emails, sendEmail } from "@/lib/email";
import { processPendingEvents, retryDueRuns } from "@/lib/integrations/server/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily automation (Vercel Cron, see vercel.json):
 *  1. Expiry reminders to agents for quotes expiring within 2 days.
 *  2. Mark overdue sent/viewed quotes as expired.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

  // 1) Reminders
  const { data: expiring } = await db
    .from("quotes")
    .select("id, agency_id, reference, title, valid_until, customer:customers(full_name), agency:agencies(email, suspended)")
    .in("status", ["sent", "viewed"])
    .gte("valid_until", today)
    .lte("valid_until", soon)
    .is("reminder_sent_at", null)
    .limit(500);

  let reminders = 0;
  for (const q of expiring ?? []) {
    const agency = q.agency as unknown as { email: string | null; suspended: boolean } | null;
    const customer = q.customer as unknown as { full_name: string } | null;
    if (!agency?.email || agency.suspended) continue;
    const tpl = emails.quoteExpiring({ customerName: customer?.full_name ?? "", reference: q.reference, title: q.title, validUntil: q.valid_until!, quoteId: q.id });
    const res = await sendEmail({ to: agency.email, ...tpl });
    if (res.ok) {
      await db.from("quotes").update({ reminder_sent_at: new Date().toISOString() }).eq("id", q.id);
      await db.from("quote_events").insert({ quote_id: q.id, agency_id: q.agency_id, type: "reminder_sent" });
      reminders++;
    }
  }

  // 2) Expire overdue quotes (fires "Quotation expired" automations via the outbox)
  const { data: expired, error } = await db.rpc("expire_overdue_quotes");
  if (error) console.error("[cron] expire failed", error);

  // 3) Automations: time-based triggers, queued events, deferred retries
  const automations = { queued: 0, processed: 0, retried: 0 };
  try {
    const { data: queued, error: scanErr } = await db.rpc("scan_time_based_automation_events");
    if (scanErr && !/does not exist|schema cache/.test(scanErr.message)) console.error("[cron] automation scan failed", scanErr.message);
    automations.queued = (queued as number | null) ?? 0;
    automations.processed = await processPendingEvents({ budgetMs: 40_000, limit: 50 });
    automations.retried = await retryDueRuns(50);

    // 4) Retention: activity 90 days, runs 180 days, processed events 30 days, webhook receipts 14 days
    const ago = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
    await Promise.all([
      db.from("integration_activity").delete().lt("created_at", ago(90)),
      db.from("automation_runs").delete().lt("started_at", ago(180)),
      db.from("automation_events").delete().in("status", ["done", "failed"]).lt("created_at", ago(30)),
      db.from("integration_webhook_receipts").delete().lt("received_at", ago(14)),
    ]);
  } catch (e) {
    console.error("[cron] automations failed", e instanceof Error ? e.message : e);
  }

  return NextResponse.json({ ok: true, reminders, expired: expired ?? 0, automations });
}
