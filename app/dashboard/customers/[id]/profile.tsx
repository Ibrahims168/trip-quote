"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft, BellRing, Check, Eye, FilePlus2, FilePen, Globe2, Mail, MessageCircle, MessageSquareText, PartyPopper, Pencil, Phone, Send, StickyNote,
  ThumbsDown, Timer, Trash2, UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/app/bits";
import { LANGUAGES, SEGMENTS, stageOf } from "@/lib/crm";
import { HOTEL_CLASSES, MEAL_PLAN_LABELS, PACKAGE_TYPES, type HotelClass, type MealPlan, type PackageType } from "@/lib/trip-profile";
import { formatDate, formatMoney } from "@/lib/currency";
import { effectiveStatus } from "@/lib/stats";
import { cn, initials, timeAgo, whatsappNumber } from "@/lib/utils";
import type { Customer, FollowUp, Note } from "@/lib/types";
import type { QuoteStatus } from "@/lib/quote-config";
import type { CustomerFacts } from "@/lib/customer-stats";
import { customerInsights } from "@/lib/customer-stats";
import { addFollowUp, addNote, deleteNote, setFollowUpDone } from "@/app/dashboard/quotes/workspace-actions";
import { CustomerForm } from "../customer-form";
import { SegmentBadge } from "../workspace";
import type { CustomerQuote } from "../actions";
import { rememberRecent } from "@/lib/recent";
import { CustomerIntegrations } from "@/components/integrations/inline-panels";
import type { InlineIntegrations } from "@/lib/integrations/types";

type Tab = "overview" | "quotes" | "preferences" | "activity" | "notes" | "tasks";
const EV: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  created: { label: "Quotation created", icon: FilePen, tone: "text-muted-foreground" },
  sent: { label: "Quotation sent", icon: Send, tone: "text-primary" },
  viewed: { label: "Opened the quotation", icon: Eye, tone: "text-violet-600 dark:text-violet-400" },
  accepted: { label: "Accepted", icon: PartyPopper, tone: "text-success" },
  rejected: { label: "Declined", icon: ThumbsDown, tone: "text-danger" },
  expired: { label: "Quotation expired", icon: Timer, tone: "text-amber-600" },
  change_requested: { label: "Requested changes", icon: MessageSquareText, tone: "text-sky-600 dark:text-sky-400" },
};
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export function CustomerProfile({ customer: c, quotes, notes: initialNotes, followUps: initialFU, events, facts, insights, allTags, defaultCurrency, tracking, integrations }: {
  customer: Customer & { tags: string[] }; quotes: CustomerQuote[]; notes: Note[]; followUps: FollowUp[];
  events: { id: number; quote_id: string; type: string; meta: Record<string, unknown>; created_at: string }[];
  facts: CustomerFacts; insights: ReturnType<typeof customerInsights>; allTags: string[]; defaultCurrency: string; tracking: boolean; integrations?: InlineIntegrations;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState(false);
  const [notes, setNotes] = useState(initialNotes);
  const [fus, setFus] = useState(initialFU);
  const [note, setNote] = useState("");
  const [fu, setFu] = useState({ date: plusDays(3), note: "" });
  const [pending, start] = useTransition();
  useEffect(() => { setNotes(initialNotes); setFus(initialFU); }, [initialNotes, initialFU]);
  useEffect(() => { rememberRecent({ type: "customer", id: c.id, title: c.full_name, subtitle: [c.email, c.country].filter(Boolean).join(" · ") || "Customer", href: `/dashboard/customers/${c.id}` }); }, [c]);
  useEffect(() => {
    const h = () => setEditing(true);
    window.addEventListener("tq:new-customer", h);
    return () => window.removeEventListener("tq:new-customer", h);
  }, []);

  const wa = whatsappNumber(c.phone);
  const p = c.preferences ?? {};
  const qById = new Map(quotes.map((q) => [q.id, q]));
  const openFus = fus.filter((f) => !f.done_at);
  const today = new Date().toISOString().slice(0, 10);

  // Activity timeline = quotation events + notes + customer created (all recorded facts)
  const timeline = [
    ...events.filter((e) => tracking || e.type !== "viewed").map((e) => ({ at: e.created_at, kind: "event" as const, e, q: qById.get(e.quote_id) })),
    ...notes.map((n) => ({ at: n.created_at, kind: "note" as const, n })),
    { at: c.created_at, kind: "created" as const },
  ].sort((a, b) => b.at.localeCompare(a.at));

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "overview", label: "Overview" }, { key: "quotes", label: "Quotations", count: quotes.length }, { key: "preferences", label: "Travel preferences" },
    { key: "activity", label: "Activity" }, { key: "notes", label: "Notes", count: notes.length }, { key: "tasks", label: "Tasks", count: openFus.length },
  ];

  const addN = (e: React.FormEvent) => { e.preventDefault(); start(async () => { const r = await addNote({ customer_id: c.id, body: note }); if (r.ok) { setNotes([r.note, ...notes]); setNote(""); } else toast.error(r.error); }); };
  const addF = (e: React.FormEvent) => { e.preventDefault(); start(async () => { const r = await addFollowUp({ customer_id: c.id, due_date: fu.date, note: fu.note }); if (r.ok) { setFus([...fus, r.followUp].sort((a, b) => a.due_date.localeCompare(b.due_date))); setFu({ date: plusDays(3), note: "" }); toast.success("Reminder added"); } else toast.error(r.error); }); };
  const toggleF = (f: FollowUp) => start(async () => { const r = await setFollowUpDone(f.id, !f.done_at); if (r.ok) setFus(fus.map((x) => (x.id === f.id ? { ...x, done_at: x.done_at ? null : new Date().toISOString() } : x))); else toast.error(r.error); });

  return (
    <div>
      <Link href="/dashboard/customers" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Customers</Link>

      {/* Header */}
      <header className="mb-6 flex flex-col gap-4 rounded-xl border bg-card p-5 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-muted text-lg font-semibold">{initials(c.full_name)}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold tracking-tight">{c.full_name}</h1>
              <SegmentBadge s={facts.segment} manual={Boolean(c.status)} />
              {c.archived_at && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">Archived</span>}
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {c.country && <span className="inline-flex items-center gap-1"><Globe2 className="size-3.5" />{c.country}</span>}
              {c.email && <a href={`mailto:${c.email}`} className="hover:text-foreground">{c.email}</a>}
              {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="hover:text-foreground">{c.phone}</a>}
            </p>
            {c.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{c.tags.map((t) => <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{t}</span>)}</div>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {wa && <Button variant="outline" size="sm" asChild><a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle className="size-3.5" /> WhatsApp</a></Button>}
          {c.email && <Button variant="outline" size="sm" asChild><a href={`mailto:${c.email}`}><Mail className="size-3.5" /> Email</a></Button>}
          {c.phone && <Button variant="outline" size="sm" asChild><a href={`tel:${c.phone.replace(/\s/g, "")}`}><Phone className="size-3.5" /> Call</a></Button>}
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="size-3.5" /> Edit</Button>
          <Button size="sm" asChild><Link href={`/dashboard/quotes/new?customer=${c.id}`}><FilePlus2 className="size-3.5" /> New quotation</Link></Button>
        </div>
      </header>

      {/* Tabs */}
      <div className="scroll-thin mb-5 flex gap-1 overflow-x-auto border-b" role="tablist" aria-label="Customer sections">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} type="button" onClick={() => setTab(t.key)} className={cn("relative inline-flex h-9 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {t.label}{t.count !== undefined && <span className="rounded bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{t.count}</span>}
            {tab === t.key && <span className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-foreground" aria-hidden />}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === "overview" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border md:grid-cols-4">
                <Stat label="Quotations" value={String(facts.quotes)} sub={`${facts.open} open`} />
                <Stat label="Accepted" value={String(facts.accepted)} sub={insights.conversion ? `${insights.conversion.rate}% of sent` : "—"} />
                <Stat label="Accepted value" value={Object.entries(facts.acceptedValue).map(([cur, v]) => formatMoney(v, cur).replace(/\.00$/, "")).join(" · ") || "—"} sub="quoted, not collected" />
                <Stat label="Average quotation" value={insights.averageValue.map((a) => formatMoney(a.value, a.currency).replace(/\.\d+$/, "")).join(" · ") || "—"} sub="per currency" />
              </div>
              <Card title="What we know from their history">
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <Info label="Destinations quoted" value={insights.destinations.map((d) => `${d.name}${d.count > 1 ? ` (${d.count})` : ""}`).join(", ") || "None yet"} />
                  <Info label="Package types chosen" value={insights.packageTypes.map((d) => `${d.name}${d.count > 1 ? ` (${d.count})` : ""}`).join(", ") || "None recorded"} />
                  <Info label="Repeat history" value={facts.accepted > 1 ? `${facts.accepted} accepted trips — returning customer` : facts.accepted === 1 ? "1 accepted trip" : "No accepted trips yet"} />
                  <Info label="Last communication" value={`$<RelativeTime iso={facts.lastActivity} /> (${formatDate(facts.lastActivity, "en", { day: "numeric", month: "short", year: "numeric" })})`} />
                  <Info label="Conversion history" value={insights.conversion ? `${insights.conversion.accepted} of ${insights.conversion.sent} sent quotations accepted` : "No quotations sent yet"} />
                  <Info label="Outstanding follow-ups" value={openFus.length ? `${openFus.length} — next ${formatDate(openFus[0]!.due_date, "en", { day: "numeric", month: "short" })}` : "None"} />
                </dl>
                <p className="mt-4 text-[11.5px] text-muted-foreground">Based only on recorded quotations, notes and activity.</p>
              </Card>
              <Card title="Recent activity" action={<button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setTab("activity")}>View all</button>}>
                <Timeline items={timeline.slice(0, 6)} />
              </Card>
            </div>
            <div className="space-y-5">
              <Card title="Details">
                <dl className="space-y-3 text-sm">
                  <Info label="Customer type" value={`${SEGMENTS[facts.segment].label}${c.status ? " (set manually)" : " (automatic)"}`} />
                  <Info label="Preferred language" value={LANGUAGES.find((l) => l.code === c.preferred_language)?.label ?? "—"} />
                  <Info label="Preferred currency" value={c.preferred_currency ?? "—"} />
                  <Info label="Customer since" value={formatDate(c.created_at, "en", { day: "numeric", month: "long", year: "numeric" })} />
                </dl>
                {c.notes && <p className="mt-3 rounded-md bg-amber-50/60 px-3 py-2 text-sm whitespace-pre-line dark:bg-amber-950/20">{c.notes}</p>}
              </Card>
              {integrations && <CustomerIntegrations customerId={c.id} inline={integrations} hasPhone={Boolean(c.phone)} hasEmail={Boolean(c.email)} />}
              <Card title="Next follow-ups" action={<button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setTab("tasks")}>Manage</button>}>
                {openFus.length === 0 ? <p className="text-sm text-muted-foreground">No reminders scheduled.</p> : (
                  <ul className="space-y-2 text-sm">{openFus.slice(0, 4).map((f) => <li key={f.id}><b className={cn("font-medium", f.due_date < today && "text-danger")}>{formatDate(f.due_date, "en", { weekday: "short", day: "numeric", month: "short" })}</b>{f.note && <span className="text-muted-foreground"> — {f.note}</span>}</li>)}</ul>
                )}
              </Card>
            </div>
          </div>
        )}

        {tab === "quotes" && (
          quotes.length === 0 ? <EmptyBlock text="No quotations for this customer yet." action={<Button size="sm" asChild><Link href={`/dashboard/quotes/new?customer=${c.id}`}><FilePlus2 className="size-3.5" /> Create the first one</Link></Button>} /> : (
            <div className="overflow-hidden rounded-xl border bg-card">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2.5 font-medium">Quotation</th><th className="px-3 py-2.5 font-medium">Departure</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-3 py-2.5 font-medium">Last update</th><th className="px-4 py-2.5 text-end font-medium">Total</th></tr></thead>
                <tbody className="divide-y">
                  {quotes.map((q) => (
                    <tr key={q.id} className="cursor-pointer hover:bg-muted/40" onClick={() => router.push(`/dashboard/quotes/${q.id}`)}>
                      <td className="px-4 py-2.5"><p className="font-medium">{q.title}</p><p className="text-xs text-muted-foreground">{q.reference}{q.destination ? ` · ${q.destination}` : ""}</p></td>
                      <td className="px-3 py-2.5 text-muted-foreground">{q.start_date ? formatDate(q.start_date, "en", { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                      <td className="px-3 py-2.5">{stageOf(q as never) === "negotiation" ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11.5px] font-medium text-sky-700">Negotiation</span> : <StatusBadge status={effectiveStatus(q as never) as QuoteStatus} />}</td>
                      <td className="px-3 py-2.5 text-muted-foreground"><RelativeTime iso={q.updated_at} /></td>
                      <td className="px-4 py-2.5 text-end font-medium tabular-nums">{formatMoney(q.total, q.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">Duplicated or revised quotations appear here as separate quotations. Version history is not tracked yet.</p>
            </div>
          )
        )}

        {tab === "preferences" && (
          <Card title="Travel preferences" action={<Button variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="size-3.5" /> Edit</Button>}>
            <dl className="grid gap-5 text-sm sm:grid-cols-2">
              <Info label="Preferred destinations" value={(p.destinations ?? []).join(", ") || "—"} />
              <Info label="Travel style" value={(p.styles ?? []).map((s) => PACKAGE_TYPES[s as PackageType]?.label ?? s).join(", ") || "—"} />
              <Info label="Accommodation" value={(p.hotel_classes ?? []).map((h) => HOTEL_CLASSES[h as HotelClass]?.label ?? h).join(", ") || "—"} />
              <Info label="Meal plans" value={(p.meal_plans ?? []).map((m) => MEAL_PLAN_LABELS[m as MealPlan] ?? m).join(", ") || "—"} />
              <Info label="Budget range" value={p.budget_min || p.budget_max ? `${p.budget_min ? formatMoney(p.budget_min, p.budget_currency ?? defaultCurrency) : "…"} – ${p.budget_max ? formatMoney(p.budget_max, p.budget_currency ?? defaultCurrency) : "…"}` : "—"} />
              <Info label="Usually travels as" value={p.travelers || "—"} />
            </dl>
            {insights.destinations.length > 0 && <p className="mt-5 border-t pt-4 text-[13px] text-muted-foreground">From their quotation history: {insights.destinations.map((d) => d.name).join(", ")}.</p>}
          </Card>
        )}

        {tab === "activity" && <Card title="Activity"><Timeline items={timeline} /></Card>}

        {tab === "notes" && (
          <Card title="Private notes">
            <form onSubmit={addN} className="mb-4">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Log a call, a preference, a request…" className="min-h-[80px]" maxLength={5000} aria-label="New note" />
              <div className="mt-2 flex justify-end"><Button size="sm" type="submit" disabled={!note.trim() || pending}><StickyNote className="size-3.5" /> Add note</Button></div>
            </form>
            {notes.length === 0 ? <p className="text-sm text-muted-foreground">No notes yet.</p> : (
              <ul className="space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="group rounded-lg border px-4 py-3 text-sm">
                    <p className="whitespace-pre-line">{n.body}</p>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                      <span>{formatDate(n.created_at, "en", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}{n.quote_id && qById.get(n.quote_id) ? ` · ${qById.get(n.quote_id)!.reference}` : ""}</span>
                      <button type="button" aria-label="Delete note" className="opacity-0 transition group-hover:opacity-100 hover:text-danger focus-visible:opacity-100" onClick={() => { if (!confirm("Delete this note?")) return; start(async () => { const r = await deleteNote(n.id); if (r.ok) setNotes(notes.filter((x) => x.id !== n.id)); else toast.error(r.error); }); }}><Trash2 className="size-3.5" /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {tab === "tasks" && (
          <Card title="Follow-ups & tasks">
            <form onSubmit={addF} className="mb-4 flex flex-wrap gap-2">
              <Input type="date" value={fu.date} min={today} onChange={(e) => setFu({ ...fu, date: e.target.value })} className="w-[160px]" aria-label="Due date" />
              <Input value={fu.note} onChange={(e) => setFu({ ...fu, note: e.target.value })} placeholder="e.g. Call about the Bali dates" className="min-w-[200px] flex-1" maxLength={1000} aria-label="Task" />
              <Button type="submit" disabled={pending}><BellRing className="size-4" /> Add reminder</Button>
            </form>
            {fus.length === 0 ? <p className="text-sm text-muted-foreground">No tasks yet.</p> : (
              <ul className="space-y-2">
                {fus.map((f) => (
                  <li key={f.id} className={cn("flex items-start gap-3 rounded-lg border px-4 py-3 text-sm", f.done_at && "opacity-60")}>
                    <button type="button" role="checkbox" aria-checked={Boolean(f.done_at)} aria-label={f.done_at ? "Mark not done" : "Mark done"} onClick={() => toggleF(f)} className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded border", f.done_at && "border-primary bg-primary text-white")}>{f.done_at && <Check className="size-3" />}</button>
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-medium", !f.done_at && f.due_date < today && "text-danger")}>{formatDate(f.due_date, "en", { weekday: "long", day: "numeric", month: "long" })}{!f.done_at && f.due_date < today && " · overdue"}</p>
                      {f.note && <p className={cn("text-muted-foreground", f.done_at && "line-through")}>{f.note}</p>}
                      {f.quote_id && qById.get(f.quote_id) && <Link href={`/dashboard/quotes/${f.quote_id}`} className="text-xs text-primary hover:underline">{qById.get(f.quote_id)!.reference} · {qById.get(f.quote_id)!.title}</Link>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>

      <CustomerForm open={editing} customer={c} onClose={() => setEditing(false)} allTags={allTags} defaultCurrency={defaultCurrency} />
    </div>
  );
}

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-5 py-3"><h2 className="text-[14px] font-semibold tracking-tight">{title}</h2>{action}</div>
      <div className="p-5">{children}</div>
    </section>
  );
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="bg-card px-4 py-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-0.5 truncate text-lg font-semibold tabular-nums">{value}</p>{sub && <p className="truncate text-[11px] text-muted-foreground">{sub}</p>}</div>;
}
function Info({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5">{value}</dd></div>;
}
function EmptyBlock({ text, action }: { text: string; action?: React.ReactNode }) {
  return <div className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center"><p className="text-sm text-muted-foreground">{text}</p>{action && <div className="mt-4">{action}</div>}</div>;
}

type TItem =
  | { at: string; kind: "event"; e: { id: number; type: string; meta: Record<string, unknown> }; q?: CustomerQuote }
  | { at: string; kind: "note"; n: Note }
  | { at: string; kind: "created" };
function Timeline({ items }: { items: TItem[] }) {
  return (
    <ol className="space-y-3.5">
      {items.map((it, i) => {
        const m = it.kind === "event" ? EV[it.e.type] ?? { label: it.e.type, icon: Check, tone: "text-muted-foreground" } : it.kind === "note" ? { label: "Note added", icon: StickyNote, tone: "text-amber-600" } : { label: "Added as a customer", icon: UserPlus, tone: "text-muted-foreground" };
        const manual = it.kind === "event" && Boolean((it.e.meta as { manual?: boolean }).manual);
        const evNote = it.kind === "event" ? (it.e.meta as { note?: string }).note : null;
        return (
          <li key={i} className="flex gap-3 text-sm">
            <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border bg-card", m.tone)}><m.icon className="size-3" /></span>
            <div className="min-w-0">
              <p>{m.label}{manual && <span className="text-xs text-muted-foreground"> (recorded by you)</span>}{it.kind === "event" && it.q && <> · <Link href={`/dashboard/quotes/${it.q.id}`} className="font-medium hover:underline">{it.q.reference}</Link></>}</p>
              <p className="text-xs text-muted-foreground">{formatDate(it.at, "en", { day: "numeric", month: "short", year: "numeric" })} · <RelativeTime iso={it.at} /></p>
              {it.kind === "note" && <p className="mt-1 line-clamp-3 text-[13px] text-foreground/80">{it.n.body}</p>}
              {evNote && <p className="mt-1 rounded-md bg-muted/70 px-2.5 py-1.5 text-[13px] italic">“{evNote}”</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
