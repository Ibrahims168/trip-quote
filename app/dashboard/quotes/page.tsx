import Link from "next/link";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AlertTriangle } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatusBadge } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/currency";
import { computeAttention, type InsightQuote } from "@/lib/insights";
import { effectiveStatus } from "@/lib/stats";
import { stageOf } from "@/lib/crm";
import { LIST_COLUMNS, QUOTES_VIEW_COOKIE, applyQuoteFilters, parseQuoteFilters, sortColumn, type QuotesView } from "@/lib/quote-query";
import { QuotesWorkspace, type WorkspaceRow, type WorkspaceStats } from "./workspace";

export const metadata: Metadata = { title: "Quotations" };
export const dynamic = "force-dynamic";


export default async function QuotesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const f = parseQuoteFilters(sp);
  const supabase = await createClient();
  const cookieView = (await cookies()).get(QUOTES_VIEW_COOKIE)?.value;
  const view: QuotesView = cookieView === "board" || cookieView === "cards" ? cookieView : "table";
  const cur = ctx.agency.default_currency;
  const today = new Date().toISOString().slice(0, 10);

  // Main list (server-side filtering, sorting, pagination). Started right away — every query below runs
  // in parallel; only the "Needs attention" tab has to wait for the attention ids.
  const pageSize = view === "table" ? f.size : 500;
  const from = view === "table" ? (f.page - 1) * f.size : 0;
  const loadList = async (attentionIds: string[]) => {
    const { query } = await applyQuoteFilters(supabase.from("quotes").select(LIST_COLUMNS, { count: "exact" }), f, supabase, attentionIds);
    return query.order(sortColumn(f.sort), { ascending: f.dir === "asc", nullsFirst: false }).order("created_at", { ascending: false }).range(from, from + pageSize - 1);
  };
  const earlyList = f.tab === "attention" ? null : loadList([]);

  // Overview dataset: every non-archived quotation (lightweight columns) → stats, tab counts, attention
  const [{ data: all, error: overviewError }, { data: changeEvents }, { data: dueFollowUps }, { count: archivedCount }, { data: profiles }, { data: customers }] = await Promise.all([
    supabase
      .from("quotes")
      .select("id, reference, title, status, currency, total, profit, created_at, updated_at, sent_at, responded_at, valid_until, last_viewed_at, view_count, public_token, in_negotiation, tags, destination, customer:customers(full_name, phone, email)")
      .is("archived_at", null)
      .order("updated_at", { ascending: false })
      .limit(5000),
    supabase.from("quote_events").select("quote_id, meta, created_at").eq("type", "change_requested").order("created_at", { ascending: false }).limit(300),
    supabase.from("follow_ups").select("quote_id, due_date, note").is("done_at", null).not("quote_id", "is", null).lte("due_date", today).limit(500),
    supabase.from("quotes").select("id", { count: "exact", head: true }).not("archived_at", "is", null),
    // Row-level security limits profiles to this agency's members, so no member lookup is needed first.
    supabase.from("profiles").select("id, full_name, email"),
    supabase.from("customers").select("id, full_name").order("full_name").limit(1000),
  ]);

  if (overviewError) return <MigrationNeeded />;
  const overview = (all ?? []) as unknown as (InsightQuote & { in_negotiation: boolean; tags: string[]; destination: string })[];

  const requests = new Map<string, { created_at: string; note: string }>();
  for (const e of changeEvents ?? []) if (!requests.has(e.quote_id)) requests.set(e.quote_id, { created_at: e.created_at, note: String((e.meta as { note?: string })?.note ?? "") });
  const attention = computeAttention(overview, requests, new Date(), { tracking: ctx.plan.can.tracking });
  const reminderIds = new Set((dueFollowUps ?? []).map((r) => r.quote_id as string));
  const attentionIds = [...new Set([...attention.map((a) => a.quote.id), ...reminderIds])];
  const reasons: Record<string, string> = {};
  for (const a of attention) reasons[a.quote.id] = a.reason;
  for (const r of dueFollowUps ?? []) reasons[r.quote_id as string] ??= `Reminder due${r.due_date < today ? " (overdue)" : " today"}${r.note ? ` — ${r.note}` : ""}`;

  // Stats (money in the main currency only; never combined across currencies)
  const counts: Record<string, number> = { all: overview.length, attention: attentionIds.length, open: 0, draft: 0, sent: 0, viewed: 0, negotiation: 0, accepted: 0, rejected: 0, expired: 0, archived: archivedCount ?? 0 };
  const potential: Record<string, number> = {};
  for (const q of overview) {
    const st = stageOf(q);
    counts[st] = (counts[st] ?? 0) + 1;
    if (st === "sent" || st === "viewed" || st === "negotiation") potential[q.currency] = (potential[q.currency] ?? 0) + Number(q.profit || 0);
  }
  counts.open = counts.sent! + counts.viewed! + counts.negotiation!;
  const sentEver = overview.length - counts.draft!;
  const stats: WorkspaceStats = {
    counts,
    awaiting: counts.sent! + counts.viewed! + counts.negotiation!,
    conversion: sentEver ? Math.round((counts.accepted! / sentEver) * 100) : null,
    potentialMain: potential[cur] ?? 0,
    potentialOther: Object.entries(potential).filter(([c, v]) => c !== cur && v).map(([c, v]) => formatMoney(v, c)),
    currency: cur,
  };

  const { data: rows, count } = await (earlyList ?? loadList(attentionIds));
  const team = ((profiles ?? []).length > 1 ? profiles ?? [] : []).map((p) => ({ id: p.id as string, name: (p.full_name as string) || (p.email as string) || "Member" }));

  const list: WorkspaceRow[] = ((rows ?? []) as unknown as (WorkspaceRow & { status: string })[]).map((r) => ({
    ...r,
    status: effectiveStatus(r as never),
    stage: stageOf(r as never),
    tags: r.tags ?? [],
    reason: reasons[r.id] ?? null,
  }));

  const tags = [...new Set(overview.flatMap((q) => q.tags ?? []))].sort();
  const destinations = [...new Set(overview.map((q) => q.destination).filter(Boolean))].slice(0, 200);

  return (
    <QuotesWorkspace
      rows={list}
      total={count ?? list.length}
      filters={f}
      view={view}
      stats={stats}
      tags={tags}
      destinations={destinations}
      customers={(customers ?? []) as { id: string; full_name: string }[]}
      team={team}
      agency={{ name: ctx.agency.name, currency: cur, tracking: ctx.plan.can.tracking, userId: ctx.userId }}
    />
  );
}

async function MigrationNeeded() {
  const supabase = await createClient();
  const { data } = await supabase.from("quotes").select("id, reference, title, status, currency, total, valid_until, customer:customers(full_name)").order("created_at", { ascending: false }).limit(50);
  return (
    <>
      <PageHeader title="Quotations" actions={<Button asChild><Link href="/dashboard/quotes/new">New quotation</Link></Button>} />
      <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p>The new sales workspace (pipeline, tags, archive, reminders and notes) needs the latest database update. Run <code>supabase/migrations/20261204000000_crm.sql</code> in the Supabase SQL editor, then reload. Your quotations are listed below in the meantime.</p>
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {(data ?? []).map((q) => (
          <li key={q.id}>
            <Link href={`/dashboard/quotes/${q.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-muted/40">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{q.title}</span><span className="text-xs text-muted-foreground">{q.reference} · {(q.customer as unknown as { full_name: string } | null)?.full_name ?? "No customer"}</span></span>
              <StatusBadge status={effectiveStatus(q as never)} />
              <span className="w-28 text-end text-sm tabular-nums">{formatMoney(q.total, q.currency)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
