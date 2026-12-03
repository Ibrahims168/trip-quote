import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { BellRing, Circle, Eye, FilePen, FilePlus2, MessageSquareText, PartyPopper, Send, ThumbsDown, Timer } from "lucide-react";
import { canManageAgency, requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { effectiveStatus } from "@/lib/stats";
import { weeklySeries, type InsightQuote } from "@/lib/insights";
import { appUrl, cn, timeAgo } from "@/lib/utils";
import { getExtensions } from "@/lib/extensions/server";
import { followUpConfig } from "@/lib/extensions/state";
import { buildActionCenter, buildAgenda, buildBriefing, computeKpis, computePipeline, isRangeKey, resolveRange, type DashQuote } from "@/lib/dashboard/metrics";
import { calendarConnection, loadDashboardPrefs, loadDashQuotes, loadFollowUps, loadFx, loadPayments } from "@/lib/dashboard/server";
import { DashboardWorkspace, type RecentRow } from "@/components/dashboard/workspace";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const supabase = await createClient();
  const cur = ctx.agency.default_currency;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const in30 = new Date(now.getTime() + 30 * DAY).toISOString().slice(0, 10);

  const [quotes, followUps, payments, saved, ext, calendar, eventsRes, changeRes, customersRes] = await Promise.all([
    loadDashQuotes(),
    loadFollowUps(in30),
    loadPayments(in30),
    loadDashboardPrefs(ctx.userId),
    getExtensions(),
    calendarConnection(),
    supabase.from("quote_events").select("id, type, meta, created_at, quote:quotes(id, reference, title)").order("created_at", { ascending: false }).limit(16),
    supabase.from("quote_events").select("quote_id, meta, created_at").eq("type", "change_requested").order("created_at", { ascending: false }).limit(300),
    supabase.from("customers").select("id", { count: "exact", head: true }),
  ]);

  const rangeParam = Array.isArray(sp.range) ? sp.range[0] : sp.range;
  const rangeKey = isRangeKey(rangeParam) ? rangeParam : saved.prefs?.range ?? "30d";
  const range = resolveRange(rangeKey, now);

  // Profit is private business data: owners/admins only, and only while the Profit Manager extension is on.
  const showProfit = canManageAgency(ctx.role) && ext.map["profit-manager"].on;
  const fu = followUpConfig(ext.map);
  const tracking = ctx.plan.can.tracking && fu.tracking;
  const fx = await loadFx(cur, [...quotes.map((q) => q.currency), ...payments.map((p) => p.currency)]);

  const requests = new Map<string, { created_at: string; note: string }>();
  for (const e of changeRes.data ?? []) if (!requests.has(e.quote_id)) requests.set(e.quote_id, { created_at: e.created_at, note: String((e.meta as { note?: string })?.note ?? "") });

  const kpis = computeKpis(quotes, range, fx, { profit: showProfit });
  const cohort = quotes.filter((q) => Date.parse(q.created_at) >= range.from);
  const pipeline = { range: computePipeline(cohort, fx), all: computePipeline(quotes, fx) };
  const actions = buildActionCenter({ quotes, changeRequests: requests, followUps, payments, now, can: { tracking, followUps: fu.followUps, viewedDays: fu.viewedDays, unopenedDays: fu.unopenedDays } });
  const briefing = buildBriefing({ quotes, actions, range, kpis, now });
  const agenda = buildAgenda({ quotes, followUps, payments, from: today, to: new Date(now.getTime() + 21 * DAY).toISOString().slice(0, 10), today, includeOverdue: true });
  const chart = { series12: weeklySeries(quotes as unknown as InsightQuote[], now, 12, cur), series26: weeklySeries(quotes as unknown as InsightQuote[], now, 26, cur) };

  const recent: RecentRow[] = quotes.slice(0, 60).map((q) => ({
    id: q.id, reference: q.reference, title: q.title, destination: q.destination, status: effectiveStatus(q), total: q.total, currency: q.currency,
    customer: q.customer?.full_name ?? null, valid_until: q.valid_until, start_date: q.start_date, ...lastActivity(q),
    link: q.status === "draft" ? null : appUrl(`/q/${q.public_token}`),
  }));

  const checklist = [
    { done: Boolean(ctx.agency.logo_url || ctx.agency.phone || ctx.agency.whatsapp), label: "Add your logo & contact details", href: "/dashboard/settings" },
    { done: (customersRes.count ?? 0) > 0, label: "Add your first customer", href: "/dashboard/customers?new=1" },
    { done: quotes.length > 0, label: "Create your first quotation", href: "/dashboard/quotes/new" },
    { done: quotes.some((q) => q.status !== "draft"), label: "Send a quotation to a client", href: "/dashboard/quotes" },
  ];

  const feed = ((eventsRes.data ?? []) as unknown as FeedEvent[]).filter((e) => tracking || e.type !== "viewed");

  return (
    <DashboardWorkspace
      user={{ firstName: ctx.fullName ? ctx.fullName.split(" ")[0]! : "", agencyName: ctx.agency.name }}
      currency={cur}
      fx={{ date: fx.date, converted: Object.keys(fx.rates).length > 0 }}
      range={{ key: range.key, label: range.label, buckets: range.buckets.map((b) => new Date(b).toISOString()) }}
      savedPrefs={saved.prefs}
      prefsSynced={saved.synced}
      kpis={kpis}
      pipeline={pipeline}
      actions={actions}
      briefing={briefing}
      agenda={agenda}
      calendar={calendar}
      chart={chart}
      recent={recent}
      checklist={checklist}
      can={{
        ai: ctx.plan.can.ai && ext.map["ai-assistant"].on,
        aiUpsell: !ctx.plan.can.ai,
        messages: fu.messages,
        whatsapp: fu.whatsapp,
        profit: showProfit,
      }}
      activity={<ActivityFeed events={feed} />}
    />
  );
}

function lastActivity(q: DashQuote): { activity_at: string; activity_label: string } {
  const c: { at: string | null; label: string }[] = [
    { at: q.updated_at, label: "Updated" },
    { at: q.sent_at, label: "Sent" },
    { at: q.last_viewed_at, label: "Opened" },
    { at: q.responded_at, label: q.status === "accepted" ? "Accepted" : q.status === "rejected" ? "Declined" : "Answered" },
  ];
  const best = c.filter((x): x is { at: string; label: string } => !!x.at).sort((a, b) => b.at.localeCompare(a.at))[0]!;
  return { activity_at: best.at, activity_label: best.label };
}

// ── Activity feed (server-rendered, placed by the client workspace) ──
const EVENT: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  created: { label: "created", icon: FilePlus2, tone: "text-muted-foreground" },
  updated: { label: "updated", icon: FilePen, tone: "text-muted-foreground" },
  sent: { label: "sent to the customer", icon: Send, tone: "text-primary" },
  viewed: { label: "opened by the customer", icon: Eye, tone: "text-violet-600 dark:text-violet-400" },
  accepted: { label: "accepted", icon: PartyPopper, tone: "text-success" },
  rejected: { label: "declined", icon: ThumbsDown, tone: "text-danger" },
  expired: { label: "expired", icon: Timer, tone: "text-amber-600 dark:text-amber-400" },
  reminder_sent: { label: "expiry reminder sent", icon: BellRing, tone: "text-muted-foreground" },
  change_requested: { label: "— customer requested changes", icon: MessageSquareText, tone: "text-sky-600 dark:text-sky-400" },
};

interface FeedEvent { id: number; type: string; meta: { note?: string } | null; created_at: string; quote: { id: string; reference: string; title: string } | null }

function ActivityFeed({ events }: { events: FeedEvent[] }) {
  if (!events.length) return <p className="px-4 py-8 text-sm text-muted-foreground">Activity appears here once you create and send quotations.</p>;
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - DAY).toDateString();
  const groupOf = (iso: string) => { const d = new Date(iso).toDateString(); return d === today ? "Today" : d === yesterday ? "Yesterday" : "Earlier"; };
  let last = "";
  return (
    <ol className="px-4 py-3">
      {events.map((e, i) => {
        const m = EVENT[e.type] ?? { label: e.type, icon: Circle, tone: "text-muted-foreground" };
        const g = groupOf(e.created_at);
        const header = g !== last ? g : null;
        last = g;
        return (
          <li key={e.id}>
            {header && <p className={cn("mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground", i > 0 && "mt-3")}>{header}</p>}
            <div className="relative flex gap-3 pb-3">
              {i < events.length - 1 && groupOf(events[i + 1]!.created_at) === g && <span className="absolute start-[11px] top-6 bottom-0 w-px bg-border" aria-hidden />}
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full border bg-card", m.tone)}><m.icon className="size-3" /></span>
              <div className="min-w-0 pt-0.5 text-[13px]">
                <p>
                  {e.quote ? <Link href={`/dashboard/quotes/${e.quote.id}`} className="font-medium hover:underline">{e.quote.reference}</Link> : "Quotation"}{" "}
                  <span className="text-muted-foreground">{m.label}</span>
                </p>
                {e.quote && <p className="truncate text-xs text-muted-foreground">{e.quote.title} · {timeAgo(e.created_at)}</p>}
                {e.type === "change_requested" && e.meta?.note && <p className="mt-1 line-clamp-2 text-xs italic text-foreground/70">“{e.meta.note}”</p>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
