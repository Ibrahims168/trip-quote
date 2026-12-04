"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  AlarmClock, ArrowRight, ClipboardCheck, BellRing, CalendarClock, Check, CheckCircle2, Clock, Copy, CreditCard, Eye, FilePen, Inbox, Mail, MailQuestion, MessageCircle,
  MessageSquareText, MoreHorizontal, PartyPopper, PlaneTakeoff, Send, BellOff, XCircle,
} from "lucide-react";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { addFollowUp, setFollowUpDone } from "@/app/dashboard/quotes/workspace-actions";
import { setBooking, setPaymentStatus } from "@/app/dashboard/quotes/booking-actions";
import { formatMoney } from "@/lib/currency";
import { appUrl, cn, whatsappNumber } from "@/lib/utils";
import { BUCKET_LABEL, actionBucket, type ActionBucket, type ActionItem, type ActionKind } from "@/lib/dashboard/metrics";
import type { WidgetSize } from "@/lib/dashboard/layout";
import { EmptyState, Pills, WidgetCard } from "./frame";
import type { DashboardCan } from "./workspace";
import { notifySuccess } from "@/components/motion/celebrate";

const KIND: Record<ActionKind, { icon: LucideIcon; tone: string; label: string }> = {
  changes: { icon: MessageSquareText, tone: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300", label: "Change request" },
  expiring: { icon: Clock, tone: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300", label: "Expiring" },
  viewed_no_reply: { icon: Eye, tone: "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300", label: "Awaiting decision" },
  not_opened: { icon: MailQuestion, tone: "bg-muted text-muted-foreground", label: "No response" },
  follow_up: { icon: BellRing, tone: "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300", label: "Follow-up" },
  payment: { icon: CreditCard, tone: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300", label: "Payment" },
  departure: { icon: PlaneTakeoff, tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", label: "Departure" },
  incomplete: { icon: FilePen, tone: "bg-muted text-muted-foreground", label: "Incomplete" },
  unsent: { icon: Send, tone: "bg-muted text-muted-foreground", label: "Ready to send" },
  missing_dates: { icon: CalendarClock, tone: "bg-muted text-muted-foreground", label: "Dates missing" },
  unconfirmed: { icon: ClipboardCheck, tone: "bg-orange-50 text-orange-700 dark:bg-orange-950/50 dark:text-orange-300", label: "Confirm booking" },
  accepted: { icon: PartyPopper, tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", label: "Accepted" },
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const plusDays = (n: number) => iso(new Date(Date.now() + n * 86_400_000));

function message(a: ActionItem, agency: string) {
  const q = a.quote;
  if (!q) return "";
  const first = q.customer?.full_name.split(" ")[0] ?? "";
  const hi = `Hi${first ? ` ${first}` : ""}`;
  const link = appUrl(`/q/${q.public_token}`);
  switch (a.kind) {
    case "expiring": return `${hi}, a quick reminder that your "${q.title}" proposal is valid until ${q.valid_until}. Any questions? ${link}`;
    case "not_opened": return `${hi}, I sent you the "${q.title}" proposal — here is the link in case it got lost: ${link}`;
    case "departure": return `${hi}, your trip is coming up soon! Let me know if you need anything before you leave. — ${agency}`;
    case "payment": return `${hi}, a friendly reminder about the upcoming payment for "${q.title}". ${link}`;
    default: return `${hi}, did you have a chance to look at the "${q.title}" proposal? Happy to adjust anything. ${link}`;
  }
}

export function ActionCenter({ items, can, agencyName, onDismiss, size }: { items: ActionItem[]; can: DashboardCan; agencyName: string; onDismiss: (key: string, until: string, label?: string) => void; size: WidgetSize }) {
  const [filter, setFilter] = useState<"all" | ActionBucket>("all");
  const [expanded, setExpanded] = useState(false);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const today = iso(new Date());
  // Prioritised automatically: bucket first (urgent → later), then the item's own rank.
  const live = useMemo(() => {
    const order: Record<ActionBucket, number> = { urgent: 0, today: 1, week: 2, later: 3 };
    return items.filter((i) => !gone.has(i.key)).map((i) => ({ ...i, bucket: actionBucket(i, today) })).sort((a, b) => order[a.bucket] - order[b.bucket] || a.rank - b.rank);
  }, [items, gone, today]);
  const counts: Record<ActionBucket, number> = { urgent: 0, today: 0, week: 0, later: 0 };
  for (const i of live) counts[i.bucket]++;
  const list = filter === "all" ? live : live.filter((i) => i.bucket === filter);
  const limit = expanded ? list.length : size === "full" ? 10 : 7;
  const shown = list.slice(0, limit);
  const hide = (key: string) => setGone((s) => new Set(s).add(key));

  let lastGroup: ActionBucket | null = null;
  return (
    <WidgetCard
      title="Action Center"
      icon={Inbox}
      labelledBy="w-actions"
      subtitle={live.length ? `${live.length} open item${live.length === 1 ? "" : "s"}` : undefined}
      actions={
        <Pills label="Filter by urgency" value={filter} onChange={(v) => { setFilter(v); setExpanded(false); }} options={[
          { value: "all", label: "All", count: live.length },
          { value: "urgent", label: "Urgent", count: counts.urgent },
          { value: "today", label: "Today", count: counts.today },
          { value: "week", label: "This week", count: counts.week },
          { value: "later", label: "Later", count: counts.later },
        ]} />
      }
      bodyClassName={cn("scroll-thin overflow-y-auto", expanded ? "max-h-[640px]" : "max-h-[520px]")}
      footer={list.length > limit || expanded ? (
        <button type="button" onClick={() => setExpanded(!expanded)} className="text-xs font-medium text-muted-foreground hover:text-foreground">
          {expanded ? "Show less" : `Show all ${list.length}`}
        </button>
      ) : undefined}
    >
      {list.length === 0 ? (
        <EmptyState icon={CheckCircle2} title={live.length ? "Nothing in this group" : "You're all caught up"}>
          {live.length ? "Pick another filter to see the rest." : "Change requests, expiring offers, follow-ups, payments and departures will appear here automatically."}
        </EmptyState>
      ) : (
        <ul>
          {shown.map((a) => {
            const header = filter === "all" && a.bucket !== lastGroup ? BUCKET_LABEL[a.bucket] : null;
            lastGroup = a.bucket;
            return (
              <li key={a.key}>
                {header && (
                  <p className={cn("sticky top-0 z-[1] flex items-center gap-1.5 border-b bg-card/95 px-[var(--pad)] py-1.5 text-[10.5px] font-semibold uppercase tracking-wider backdrop-blur", a.bucket === "urgent" ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>
                    {a.bucket === "urgent" && <span className="size-1.5 rounded-full bg-rose-500" aria-hidden />}
                    {header} <span className="font-normal tabular-nums opacity-70">{counts[a.bucket]}</span>
                  </p>
                )}
                <Row a={a} can={can} agencyName={agencyName} onResolved={() => hide(a.key)} onDismiss={onDismiss} />
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}

function Row({ a, can, agencyName, onResolved, onDismiss }: { a: ActionItem; can: DashboardCan; agencyName: string; onResolved: () => void; onDismiss: (key: string, until: string, label?: string) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const meta = KIND[a.kind];
  const q = a.quote;
  const msg = message(a, agencyName);
  const wa = can.whatsapp ? whatsappNumber(q?.customer?.phone) : "";
  const email = q?.customer?.email;
  const canMessage = can.messages && q && q.status !== "draft" && ["expiring", "viewed_no_reply", "not_opened", "departure", "payment", "follow_up", "accepted"].includes(a.kind);

  const primary: { label: string; href: string } | null = q
    ? { label: a.kind === "changes" ? "Revise" : a.kind === "incomplete" ? "Finish" : a.kind === "unsent" ? "Send" : a.kind === "accepted" ? "Confirm" : "Open", href: `/dashboard/quotes/${q.id}` }
    : null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => {
    const r = await fn();
    if (!r.ok) { toast.error(r.error ?? "Something went wrong."); return; }
    onResolved();
    notifySuccess("task_completed", done);
    router.refresh();
  });

  const remind = (days: number, label: string) => {
    if (a.followUpId) {
      // Reschedule: close the current reminder and create one on the new date.
      return run(async () => {
        const r = await addFollowUp({ quote_id: q?.id ?? null, due_date: plusDays(days), note: a.note });
        if (!r.ok) return r;
        return setFollowUpDone(a.followUpId!, true);
      }, `Reminder moved to ${label}`);
    }
    if (!q) return;
    run(async () => {
      const r = await addFollowUp({ quote_id: q.id, due_date: plusDays(days), note: a.title });
      if (r.ok) onDismiss(a.key, plusDays(days));
      return r;
    }, `Follow-up reminder set for ${label}`);
  };

  const complete = () => {
    if (a.followUpId) return run(() => setFollowUpDone(a.followUpId!, true), "Follow-up marked as done");
    if (a.paymentId) return run(() => setPaymentStatus(a.paymentId!, "paid"), "Payment recorded as received");
    onResolved();
    onDismiss(a.key, plusDays(90), "Marked as done");
  };

  const markBooked = () => q && run(() => setBooking(q.id, { status: "confirmed" }), "Booking marked as confirmed");

  const menu: MenuEntry[] = [
    { type: "label", label: "Snooze (hide until)" },
    { label: "Tomorrow", icon: BellOff, onSelect: () => { onResolved(); onDismiss(a.key, plusDays(1), "Snoozed until tomorrow"); } },
    { label: "Next week", icon: BellOff, onSelect: () => { onResolved(); onDismiss(a.key, plusDays(7), "Snoozed for a week"); } },
    { type: "separator" },
    { type: "label", label: "Remind me (creates a follow-up)" },
    { label: "Tomorrow", icon: AlarmClock, onSelect: () => remind(1, "tomorrow") },
    { label: "In 3 days", icon: AlarmClock, onSelect: () => remind(3, "in 3 days") },
    { label: "Next week", icon: CalendarClock, onSelect: () => remind(7, "next week") },
    { type: "separator" },
    ...(q ? [{ label: "Edit quotation", icon: FilePen, onSelect: () => router.push(`/dashboard/quotes/${q.id}`) }] : []),
    ...(q && q.status !== "draft" ? [{ label: "Copy customer link", icon: Copy, onSelect: async () => { await navigator.clipboard.writeText(appUrl(`/q/${q.public_token}`)); toast.success("Customer link copied"); } }] : []),
    ...(canMessage && email && wa ? [{ label: "Send email instead", icon: Mail, onSelect: () => { window.location.href = `mailto:${email}?subject=${encodeURIComponent(q!.title)}&body=${encodeURIComponent(msg)}`; } }] : []),
    ...(a.kind === "unconfirmed" && q ? [{ label: "Mark booking confirmed", icon: ClipboardCheck, onSelect: markBooked }] : []),
    { label: a.paymentId ? "Mark payment received" : "Complete", icon: Check, onSelect: complete },
    { label: "Dismiss", icon: XCircle, onSelect: () => { onResolved(); onDismiss(a.key, plusDays(180), "Dismissed"); } },
  ];

  return (
    <div className={cn("group flex items-start gap-3 border-b px-[var(--pad)] py-2.5 transition-[background,opacity] last:border-b-0 hover:bg-muted/40", pending && "opacity-50")}>
      <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", meta.tone)} title={meta.label}><meta.icon className="size-3.5" /></span>
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 text-[13px] font-medium">
          <span className="truncate">{a.title}</span>
          {a.amount && <span className="shrink-0 tabular-nums text-muted-foreground">{formatMoney(a.amount.value, a.amount.currency)}</span>}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {q ? <Link href={`/dashboard/quotes/${q.id}`} className="hover:text-foreground hover:underline">{a.detail}</Link> : a.detail}
        </p>
        {a.note && <p className="mt-1 line-clamp-2 rounded-md bg-muted/70 px-2 py-1 text-xs text-foreground/80">“{a.note}”</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {canMessage && wa && (
          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" title={`WhatsApp ${q!.customer?.full_name ?? "the customer"} with a ready-made message`} aria-label="Send a WhatsApp message" className="inline-flex size-7 items-center justify-center gap-1 rounded-md border bg-card text-muted-foreground transition-colors hover:text-foreground @lg:w-auto @lg:px-2 @lg:text-xs @lg:font-medium">
            <MessageCircle className="size-3.5" /><span className="hidden @lg:inline">WhatsApp</span>
          </a>
        )}
        {canMessage && !wa && email && (
          <a href={`mailto:${email}?subject=${encodeURIComponent(q!.title)}&body=${encodeURIComponent(msg)}`} title="Email the customer with a ready-made message" aria-label="Send an email" className="inline-flex size-7 items-center justify-center gap-1 rounded-md border bg-card text-muted-foreground transition-colors hover:text-foreground @lg:w-auto @lg:px-2 @lg:text-xs @lg:font-medium">
            <Mail className="size-3.5" /><span className="hidden @lg:inline">Email</span>
          </a>
        )}
        {a.kind === "unconfirmed" && q ? (
          <button type="button" onClick={markBooked} disabled={pending} className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background transition-colors hover:bg-foreground/85 disabled:opacity-60" title="Mark this trip as booked with suppliers">
            <ClipboardCheck className="size-3" /> Booked
          </button>
        ) : (a.followUpId || a.paymentId) ? (
          <button type="button" onClick={complete} disabled={pending} className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background transition-colors hover:bg-foreground/85 disabled:opacity-60">
            <Check className="size-3" /> {a.paymentId ? "Paid" : "Done"}
          </button>
        ) : primary && (
          <Link href={primary.href} className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background transition-colors hover:bg-foreground/85">
            {primary.label} <ArrowRight className="size-3" />
          </Link>
        )}
        <Menu
          label={`More actions for ${a.title}`}
          items={menu}
          trigger={({ ref, props, open }) => (
            <button ref={ref} type="button" {...props} disabled={pending} className={cn("grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", open && "bg-muted text-foreground")}>
              <MoreHorizontal className="size-4" />
            </button>
          )}
        />
      </div>
    </div>
  );
}
