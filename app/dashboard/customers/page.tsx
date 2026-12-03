import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, UpgradeNotice } from "@/components/app/bits";
import { customerFacts, type CQuote } from "@/lib/customer-stats";
import { computeAttention, type InsightQuote } from "@/lib/insights";
import { CustomersWorkspace, type CustomerRow } from "./workspace";
import type { Customer } from "@/lib/types";

export const metadata: Metadata = { title: "Customers" };
export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const ctx = await requireAgency();
  if (!ctx.plan.can.customers) {
    return (
      <>
        <PageHeader title="Customers" description="Keep every traveler, their contact details and quotation history in one place." />
        <UpgradeNotice feature="Customer management" />
      </>
    );
  }

  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: customers, error }, { data: quotes }, { data: followUps, error: fuError }, { data: notes }, { data: changeEvents }] = await Promise.all([
    supabase.from("customers").select("*").order("created_at", { ascending: false }).limit(5000),
    supabase.from("quotes").select("id, reference, title, customer_id, status, valid_until, currency, total, profit, destination, created_at, updated_at, sent_at, responded_at, last_viewed_at, view_count, public_token, trip_profile").is("archived_at", null).not("customer_id", "is", null).limit(20000),
    supabase.from("follow_ups").select("customer_id, due_date").is("done_at", null).not("customer_id", "is", null).limit(5000),
    supabase.from("notes").select("customer_id, created_at").not("customer_id", "is", null).order("created_at", { ascending: false }).limit(5000),
    supabase.from("quote_events").select("quote_id, meta, created_at").eq("type", "change_requested").order("created_at", { ascending: false }).limit(300),
  ]);

  // follow_ups only exists after migration 20261204 — use it to detect a missing update
  if (error || fuError || !customers) {
    return (
      <>
        <PageHeader title="Customers" />
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>The new CRM (segments, tags, notes, reminders and import) needs the latest database update. Run <code>supabase/migrations/20261204000000_crm.sql</code> in the Supabase SQL editor, then reload this page.</p>
        </div>
      </>
    );
  }

  const byCustomer = new Map<string, CQuote[]>();
  for (const q of (quotes ?? []) as CQuote[]) if (q.customer_id) (byCustomer.get(q.customer_id) ?? byCustomer.set(q.customer_id, []).get(q.customer_id)!).push(q);
  const fuBy = new Map<string, { due_date: string }[]>();
  for (const f of followUps ?? []) (fuBy.get(f.customer_id!) ?? fuBy.set(f.customer_id!, []).get(f.customer_id!)!).push(f);
  const lastNote = new Map<string, string>();
  for (const n of notes ?? []) if (!lastNote.has(n.customer_id!)) lastNote.set(n.customer_id!, n.created_at);

  // Customers with an open quotation that needs attention (real activity only)
  const requests = new Map<string, { created_at: string; note: string }>();
  for (const e of changeEvents ?? []) if (!requests.has(e.quote_id)) requests.set(e.quote_id, { created_at: e.created_at, note: String((e.meta as { note?: string })?.note ?? "") });
  const attention = computeAttention(((quotes ?? []) as unknown as InsightQuote[]).map((q) => ({ ...q, customer: null })), requests, new Date(), { tracking: ctx.plan.can.tracking }).filter((a) => a.kind !== "accepted" && a.kind !== "stale_draft");
  const attentionByCustomer = new Map<string, string>();
  for (const a of attention) {
    const cid = (quotes ?? []).find((q) => q.id === a.quote.id)?.customer_id;
    if (cid && !attentionByCustomer.has(cid)) attentionByCustomer.set(cid, `${a.reason} · ${a.quote.reference}`);
  }

  const rows: CustomerRow[] = (customers as Customer[]).map((c) => {
    const facts = customerFacts(c, byCustomer.get(c.id) ?? [], fuBy.get(c.id) ?? [], lastNote.get(c.id) ?? null);
    const reason = facts.overdue ? `Follow-up due ${facts.nextFollowUp! < today ? "(overdue)" : "today"}` : attentionByCustomer.get(c.id) ?? null;
    return { ...c, tags: c.tags ?? [], facts, attention: reason };
  });

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const active = rows.filter((r) => !r.archived_at);
  const stats = {
    total: active.length,
    newThisMonth: active.filter((r) => r.created_at >= monthStart).length,
    activeLeads: active.filter((r) => r.facts.segment === "active_lead").length,
    returning: active.filter((r) => r.facts.segment === "returning").length,
    followUp: active.filter((r) => r.attention).length,
    withAccepted: active.filter((r) => r.facts.accepted > 0).length,
  };
  const tags = [...new Set(rows.flatMap((r) => r.tags))].sort();
  const countries = [...new Set(rows.map((r) => r.country).filter(Boolean) as string[])].sort();

  return <CustomersWorkspace rows={rows} stats={stats} tags={tags} countries={countries} defaultCurrency={ctx.agency.default_currency} />;
}
