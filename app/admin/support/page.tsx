import Link from "next/link";
import { Clock, Inbox, MessageSquareWarning, Settings2, Smile, UserX } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader, StatCard } from "@/components/app/bits";
import { Card } from "@/components/ui/card";
import { PRIORITIES, TICKET_STATUS, type Priority, type TicketStatus } from "@/lib/support";
import { PLANS, type PlanTier } from "@/lib/plans";
import { cn, timeAgo } from "@/lib/utils";
import { InboxWorkspace, type InboxMessage, type InboxTicket } from "./inbox";

export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "open", label: "Needs reply" },
  { key: "unassigned", label: "Unassigned" },
  { key: "mine", label: "Assigned to me" },
  { key: "awaiting", label: "Awaiting customer" },
  { key: "done", label: "Resolved & closed" },
  { key: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["key"];
const ACTIVE: TicketStatus[] = ["open", "in_progress", "awaiting_reply"];
const DAY = 86_400_000;

export default async function AdminSupport({ searchParams }: { searchParams: Promise<{ view?: string; priority?: string; q?: string; t?: string }> }) {
  const admin = await requirePlatformAdmin();
  const sp = await searchParams;
  const db = createAdminClient();
  const view = (VIEWS.find((v) => v.key === sp.view)?.key ?? "open") as View;
  const priority = sp.priority && sp.priority in PRIORITIES ? (sp.priority as Priority) : null;
  const q = (sp.q ?? "").trim();

  const { data: all, error } = await db
    .from("support_tickets")
    .select("id, reference, subject, email, status, priority, category, assigned_to, staff_unread, last_message_at, created_at, first_response_at, satisfaction, closed_at, agency:agencies(name)")
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1000);
  if (error) {
    return (<><PageHeader title="Support inbox" /><Card className="p-6 text-sm">The support inbox needs the latest database update (migration 20261205). <span className="text-muted-foreground">({error.message})</span></Card></>);
  }
  const tickets = all ?? [];

  const inView = (t: (typeof tickets)[number]) => {
    const st = t.status as TicketStatus;
    switch (view) {
      case "open": return st === "open" || st === "in_progress";
      case "unassigned": return ACTIVE.includes(st) && !t.assigned_to;
      case "mine": return ACTIVE.includes(st) && t.assigned_to === admin.userId;
      case "awaiting": return st === "awaiting_reply";
      case "done": return st === "resolved" || st === "closed";
      default: return true;
    }
  };
  const ql = q.toLowerCase();
  const list = tickets.filter((t) => inView(t) && (!priority || t.priority === priority) && (!ql || [t.reference, t.subject, t.email, (t.agency as { name?: string } | null)?.name].some((s) => (s ?? "").toLowerCase().includes(ql))));
  const counts = Object.fromEntries(VIEWS.map((v) => [v.key, 0])) as Record<View, number>;
  for (const t of tickets) {
    const st = t.status as TicketStatus;
    counts.all++;
    if (st === "open" || st === "in_progress") counts.open++;
    if (ACTIVE.includes(st) && !t.assigned_to) counts.unassigned++;
    if (ACTIVE.includes(st) && t.assigned_to === admin.userId) counts.mine++;
    if (st === "awaiting_reply") counts.awaiting++;
    if (st === "resolved" || st === "closed") counts.done++;
  }

  // Analytics (last 30 days, from ticket records only)
  const since = Date.now() - 30 * DAY;
  const recent = tickets.filter((t) => new Date(t.created_at).getTime() >= since);
  const firstResp = recent.filter((t) => t.first_response_at).map((t) => (new Date(t.first_response_at!).getTime() - new Date(t.created_at).getTime()) / 3_600_000).sort((a, b) => a - b);
  const median = firstResp.length ? firstResp[Math.floor(firstResp.length / 2)]! : null;
  const rated = tickets.filter((t) => t.satisfaction && t.closed_at && new Date(t.closed_at).getTime() >= since);
  const csat = rated.length ? (rated.filter((t) => (t.satisfaction ?? 0) >= 4).length / rated.length) * 100 : null;

  // Admin team (for assignment)
  const { data: admins } = await db.from("platform_admins").select("user_id");
  const team = await Promise.all((admins ?? []).map(async (a) => {
    const { data } = await db.auth.admin.getUserById(a.user_id);
    return { id: a.user_id, email: data.user?.email ?? "Admin" };
  }));
  const { data: tpl } = await db.from("platform_settings").select("value").eq("key", "support_templates").maybeSingle();
  const templates = (Array.isArray(tpl?.value) ? tpl.value : []) as { name: string; body: string }[];

  // Selected conversation
  const selectedId = sp.t && /^[0-9a-f-]{36}$/i.test(sp.t) ? sp.t : list[0]?.id;
  let selected: InboxTicket | null = null;
  let messages: InboxMessage[] = [];
  if (selectedId) {
    const [{ data: t }, { data: msgs }] = await Promise.all([
      db.from("support_tickets").select("id, reference, subject, email, status, priority, category, assigned_to, staff_unread, created_at, context, satisfaction, satisfaction_comment, related_quote_id, agency_id, quote:quotes(reference, title), agency:agencies(id, name, plan, subscription_status, created_at, suspended)").eq("id", selectedId).maybeSingle(),
      db.from("ticket_messages").select("id, author_type, author_id, body, internal, attachments, created_at").eq("ticket_id", selectedId).order("created_at"),
    ]);
    if (t) {
      const paths = (msgs ?? []).flatMap((m) => ((m.attachments ?? []) as { path: string }[]).map((a) => a.path));
      const signed = new Map<string, string>();
      if (paths.length) {
        const { data } = await db.storage.from("support-attachments").createSignedUrls(paths, 3600);
        for (const s of data ?? []) if (s.signedUrl && s.path) signed.set(s.path, s.signedUrl);
      }
      const [{ count: quoteCount }, { count: ticketCount }] = t.agency_id
        ? await Promise.all([
            db.from("quotes").select("id", { count: "exact", head: true }).eq("agency_id", t.agency_id),
            db.from("support_tickets").select("id", { count: "exact", head: true }).eq("agency_id", t.agency_id),
          ])
        : [{ count: 0 }, { count: 0 }];
      const ag = t.agency as unknown as { id: string; name: string; plan: string; subscription_status: string; created_at: string; suspended: boolean } | null;
      selected = {
        ...(t as unknown as InboxTicket),
        agency: ag ? { ...ag, planName: PLANS[ag.plan as PlanTier]?.name ?? ag.plan, quoteCount: quoteCount ?? 0, ticketCount: ticketCount ?? 0 } : null,
      };
      const emailOf = new Map(team.map((m) => [m.id, m.email]));
      messages = (msgs ?? []).map((m) => ({
        ...m,
        staffEmail: m.author_type === "staff" && m.author_id ? emailOf.get(m.author_id) ?? null : null,
        attachments: ((m.attachments ?? []) as { path: string; name: string; type: string; size: number }[]).map((a) => ({ ...a, url: signed.get(a.path) ?? null })),
      })) as InboxMessage[];
    }
  }

  const link = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams({ view, ...(priority ? { priority } : {}), ...(q ? { q } : {}) });
    for (const [k, v] of Object.entries(patch)) if (v === null) p.delete(k); else p.set(k, v);
    return `/admin/support?${p}`;
  };

  return (
    <>
      <PageHeader title="Support inbox" description="Customer conversations. Internal notes are never shown to customers; tickets are only resolved by a person."
        actions={<Link href="/admin/support/automation" className="inline-flex items-center gap-1.5 rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted"><Settings2 className="size-4" /> Rules & saved replies</Link>} />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Needs reply" value={String(counts.open)} hint={`${counts.awaiting} awaiting customer`} icon={Inbox} />
        <StatCard label="Unassigned" value={String(counts.unassigned)} icon={UserX} />
        <StatCard label="Median first response" value={median == null ? "—" : median < 1 ? `${Math.max(1, Math.round(median * 60))} min` : `${median.toFixed(1)} h`} hint={median == null ? "No replies in the last 30 days" : `Last 30 days · ${firstResp.length} tickets`} icon={Clock} />
        <StatCard label="CSAT" value={csat == null ? "—" : `${Math.round(csat)}%`} hint={csat == null ? "No ratings yet" : `${rated.length} rating${rated.length === 1 ? "" : "s"} · 4–5 stars = satisfied`} icon={Smile} />
      </div>

      <div className="grid min-h-[640px] overflow-hidden rounded-xl border bg-card lg:grid-cols-[360px_1fr]">
        <aside className="flex min-h-0 flex-col border-b lg:border-b-0 lg:border-r">
          <div className="space-y-2.5 border-b p-3">
            <nav className="flex flex-wrap gap-1 text-[12.5px]" aria-label="Views">
              {VIEWS.map((v) => <Link key={v.key} href={link({ view: v.key, t: null })} className={cn("rounded-md px-2 py-1", view === v.key ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>{v.label} <span className="opacity-60">{counts[v.key]}</span></Link>)}
            </nav>
            <form className="flex gap-2">
              <input type="hidden" name="view" value={view} />
              <input name="q" defaultValue={q} placeholder="Search reference, subject, email…" className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2.5 text-sm" aria-label="Search tickets" />
              <select name="priority" defaultValue={priority ?? ""} className="h-8 rounded-md border bg-background px-1.5 text-xs" aria-label="Priority"><option value="">Any priority</option>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
              <button className="h-8 rounded-md border px-2 text-xs hover:bg-muted">Go</button>
            </form>
          </div>
          <ul className="scroll-thin max-h-[560px] flex-1 divide-y overflow-y-auto lg:max-h-none">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={link({ t: t.id })} className={cn("block px-4 py-3 hover:bg-muted/60", t.id === selectedId && "bg-primary-soft/60")}>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="font-mono">{t.reference}</span>
                    <span>{timeAgo(t.last_message_at ?? t.created_at)}</span>
                  </div>
                  <p className={cn("mt-0.5 truncate text-sm", t.staff_unread && "font-semibold")}>{t.staff_unread && <span className="mr-1.5 inline-block size-2 rounded-full bg-primary align-middle" aria-label="Unread" />}{t.subject}</p>
                  <p className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className={cn("rounded-full px-1.5 py-px font-medium", TICKET_STATUS[t.status as TicketStatus]?.tone)}>{TICKET_STATUS[t.status as TicketStatus]?.label ?? t.status}</span>
                    <span className={PRIORITIES[t.priority as Priority]?.tone}>{PRIORITIES[t.priority as Priority]?.label}</span>
                    <span className="truncate">{(t.agency as { name?: string } | null)?.name ?? t.email}</span>
                    {!t.assigned_to && ACTIVE.includes(t.status as TicketStatus) && <MessageSquareWarning className="size-3 shrink-0 text-amber-600" aria-label="Unassigned" />}
                  </p>
                </Link>
              </li>
            ))}
            {!list.length && <li className="px-4 py-12 text-center text-sm text-muted-foreground">No tickets in this view.</li>}
          </ul>
        </aside>
        <section className="min-w-0">
          {selected ? <InboxWorkspace key={selected.id} ticket={selected} messages={messages} team={team} templates={templates} me={admin.userId} /> : <p className="grid h-full place-items-center p-10 text-sm text-muted-foreground">Select a ticket.</p>}
        </section>
      </div>
    </>
  );
}
