"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  BellRing, Check, CheckCircle2, Copy, ExternalLink, Eye, FileDown, FilePen, FilePlus2, Lock, Mail, MessageCircle, MessageSquareText, PartyPopper, Pencil,
  Send, StickyNote, Tag, ThumbsDown, Timer, Trash2, User, X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/app/bits";
import { SendQuotePanel } from "@/components/quote/send-quote-panel";
import { CATEGORIES } from "@/lib/quote-config";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn, timeAgo, whatsappNumber } from "@/lib/utils";
import type { QuoteStatus } from "@/lib/quote-config";
import { addFollowUp, addNote, deleteNote, getQuoteDetail, setFollowUpDone, tagQuotes, type QuoteDetail } from "./workspace-actions";

const EVENT: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  created: { label: "Created", icon: FilePlus2, tone: "text-muted-foreground" },
  updated: { label: "Updated", icon: FilePen, tone: "text-muted-foreground" },
  sent: { label: "Sent to the customer", icon: Send, tone: "text-primary" },
  viewed: { label: "Opened by the customer", icon: Eye, tone: "text-violet-600 dark:text-violet-400" },
  accepted: { label: "Accepted", icon: PartyPopper, tone: "text-success" },
  rejected: { label: "Declined", icon: ThumbsDown, tone: "text-danger" },
  expired: { label: "Expired", icon: Timer, tone: "text-amber-600" },
  reminder_sent: { label: "Expiry reminder sent to you", icon: BellRing, tone: "text-muted-foreground" },
  change_requested: { label: "Customer requested changes", icon: MessageSquareText, tone: "text-sky-600 dark:text-sky-400" },
};

const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export function QuoteDrawer({ id, focus, onClose, onChanged, agency, tags }: {
  id: string | null; focus?: "send" | "followup"; onClose: () => void; onChanged: () => void;
  agency: { name: string; currency: string; tracking: boolean }; tags: string[];
}) {
  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [fu, setFu] = useState({ date: plusDays(2), note: "" });
  const [newTag, setNewTag] = useState("");
  const [pending, start] = useTransition();
  const sendRef = useRef<HTMLDivElement>(null);
  const followRef = useRef<HTMLDivElement>(null);

  const load = (qid: string) => getQuoteDetail(qid).then((r) => { if (r.ok) setDetail(r.detail); else setError(r.error); });

  useEffect(() => {
    if (!id) return;
    setDetail(null);
    setError("");
    void load(id);
  }, [id]);

  useEffect(() => {
    if (!detail || !focus) return;
    const el = focus === "send" ? sendRef.current : followRef.current;
    setTimeout(() => el?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  }, [detail, focus]);

  const q = detail?.quote;
  const c = detail?.customer;
  const first = c?.full_name.split(" ")[0] ?? "";
  const link = q && typeof window !== "undefined" ? `${window.location.origin}/q/${q.public_token}` : "";
  const nights = q?.start_date && q.end_date ? Math.round((Date.parse(q.end_date) - Date.parse(q.start_date)) / 86_400_000) : null;
  const daysLeft = q?.valid_until ? Math.ceil((Date.parse(q.valid_until + "T23:59:59") - Date.now()) / 86_400_000) : null;
  const margin = q && q.total - q.tax_amount > 0 ? (q.profit / (q.total - q.tax_amount)) * 100 : 0;
  const wa = whatsappNumber(c?.phone);

  const followUpMessage = !q ? "" :
    q.stage === "draft" ? "" :
    daysLeft !== null && daysLeft >= 0 && daysLeft <= 3 ? `Hi${first ? ` ${first}` : ""}, a quick reminder that your "${q.title}" proposal is valid until ${formatDate(q.valid_until!, "en", { day: "numeric", month: "long" })}. Happy to answer any questions. ${link}`
    : q.view_count > 0 ? `Hi${first ? ` ${first}` : ""}, did you have a chance to look at the "${q.title}" proposal? I'm happy to adjust anything — dates, hotel or budget. ${link}`
    : `Hi${first ? ` ${first}` : ""}, I sent you the "${q.title}" proposal — here is the link again in case it got lost: ${link}`;

  const copy = async (text: string, msg: string) => { await navigator.clipboard.writeText(text); toast.success(msg); };

  return (
    <Drawer
      open={Boolean(id)}
      onClose={onClose}
      width="max-w-[620px]"
      title={q ? q.title : "Loading…"}
      description={q ? <span className="flex flex-wrap items-center gap-2">{q.reference}{q.stage === "negotiation" ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11.5px] font-medium text-sky-700 dark:bg-sky-950 dark:text-sky-300">Negotiation</span> : <StatusBadge status={q.status as QuoteStatus} />}{q.archived_at && <span className="text-xs">Archived</span>}</span> : undefined}
      headerExtra={q && <Button asChild size="sm"><Link href={`/dashboard/quotes/${q.id}`}><Pencil className="size-3.5" /> Open full editor</Link></Button>}
    >
      {error && <p className="m-5 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {!detail && !error && <DrawerSkeleton />}
      {q && detail && (
        <div className="divide-y">
          {/* Quick actions */}
          <div className="flex flex-wrap gap-1.5 px-5 py-3">
            <Button variant="outline" size="sm" asChild><a href={`/q/${q.public_token}`} target="_blank" rel="noreferrer"><ExternalLink className="size-3.5" /> Customer page</a></Button>
            <Button variant="outline" size="sm" onClick={() => void copy(link, q.status === "draft" ? "Link copied — customers can open it once it's sent." : "Link copied")}><Copy className="size-3.5" /> Copy link</Button>
            <Button variant="outline" size="sm" asChild><a href={`/q/${q.public_token}?print=1`} target="_blank" rel="noreferrer"><FileDown className="size-3.5" /> PDF</a></Button>
            <Button variant="outline" size="sm" onClick={() => sendRef.current?.scrollIntoView({ behavior: "smooth" })}><Send className="size-3.5" /> {q.status === "draft" ? "Send" : "Share again"}</Button>
          </div>

          {/* Summary */}
          <section className="grid gap-4 px-5 py-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Customer</p>
              {c ? (
                <div className="space-y-1 text-sm">
                  <Link href={`/dashboard/customers/${c.id}`} className="flex items-center gap-1.5 font-medium hover:underline"><User className="size-3.5 text-muted-foreground" />{c.full_name}</Link>
                  {c.email && <a href={`mailto:${c.email}`} className="block truncate text-muted-foreground hover:text-foreground">{c.email}</a>}
                  {c.phone && <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="block text-muted-foreground hover:text-foreground">{c.phone}</a>}
                  {c.country && <p className="text-muted-foreground">{c.country}</p>}
                </div>
              ) : <p className="text-sm text-muted-foreground">No customer linked. <Link href={`/dashboard/quotes/${q.id}`} className="text-primary hover:underline">Add one in the editor</Link>.</p>}
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Trip</p>
              <div className="space-y-1 text-sm">
                <p className="font-medium">{q.destination || "—"}</p>
                <p className="text-muted-foreground">{q.start_date ? `${formatDate(q.start_date, "en", { day: "numeric", month: "short" })}${q.end_date ? ` – ${formatDate(q.end_date, "en", { day: "numeric", month: "short", year: "numeric" })}` : ""}` : "Dates not set"}{nights !== null && ` · ${nights} nights`}</p>
                <p className="text-muted-foreground">{q.adults} adult{q.adults === 1 ? "" : "s"}{q.children ? `, ${q.children} child${q.children === 1 ? "" : "ren"}` : ""} · {detail.dayCount}-day itinerary</p>
                {q.valid_until && <p className={cn(daysLeft !== null && daysLeft <= 3 && daysLeft >= 0 && ["sent", "viewed"].includes(q.status) ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>Valid until {formatDate(q.valid_until, "en", { day: "numeric", month: "short" })}{daysLeft !== null && daysLeft >= 0 && ["sent", "viewed"].includes(q.status) && ` (${daysLeft === 0 ? "today" : `${daysLeft} days left`})`}</p>}
              </div>
            </div>
          </section>

          {/* Price */}
          <section className="px-5 py-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Price</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <dl className="space-y-1 text-sm">
                <Row k="Subtotal" v={formatMoney(q.subtotal, q.currency)} />
                {q.discount_amount > 0 && <Row k="Discount" v={`−${formatMoney(q.discount_amount, q.currency)}`} />}
                {q.tax_amount > 0 && <Row k={`Tax (${q.tax_rate}%)`} v={formatMoney(q.tax_amount, q.currency)} />}
                <div className="flex justify-between border-t pt-1.5 font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(q.total, q.currency)}</dd></div>
              </dl>
              <div className="rounded-lg bg-muted/60 p-3 text-sm">
                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><Lock className="size-3" /> Private — agency only</p>
                <Row k="Supplier cost" v={formatMoney(q.total_cost, q.currency)} />
                <div className="flex justify-between"><span className="text-muted-foreground">Profit</span><span className={cn("font-semibold tabular-nums", q.profit < 0 ? "text-danger" : "text-success")}>{formatMoney(q.profit, q.currency)}</span></div>
                <Row k="Margin" v={`${margin.toFixed(1)}%`} />
              </div>
            </div>
          </section>

          {/* Package */}
          {detail.items.length > 0 && (
            <section className="px-5 py-4">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Package · {detail.items.length} service{detail.items.length === 1 ? "" : "s"}</p>
              <ul className="space-y-1.5 text-sm">
                {detail.items.map((it, i) => {
                  const Icon = CATEGORIES[it.category]?.icon;
                  return (
                    <li key={i} className="flex items-center gap-2.5">
                      {Icon && <Icon className="size-3.5 shrink-0 text-muted-foreground" />}
                      <span className="min-w-0 flex-1 truncate">{it.title}{Number(it.quantity) !== 1 && <span className="text-muted-foreground"> × {Number(it.quantity)}</span>}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">{formatMoney(Number(it.quantity) * Number(it.unit_price), q.currency)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Tags */}
          <section className="px-5 py-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Tag className="size-3" /> Tags</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {q.tags.map((t) => (
                <span key={t} className="inline-flex items-center gap-1 rounded-full border py-0.5 ps-2.5 pe-1 text-xs">{t}
                  <button type="button" aria-label={`Remove tag ${t}`} className="rounded-full p-0.5 text-muted-foreground hover:bg-muted" onClick={() => start(async () => { const r = await tagQuotes([q.id], [], [t]); if (r.ok) { setDetail({ ...detail, quote: { ...q, tags: q.tags.filter((x) => x !== t) } }); onChanged(); } else toast.error(r.error); })}><X className="size-3" /></button>
                </span>
              ))}
              <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); const t = newTag.trim(); if (!t) return; start(async () => { const r = await tagQuotes([q.id], [t]); if (r.ok) { setDetail({ ...detail, quote: { ...q, tags: [...new Set([...q.tags, t])] } }); setNewTag(""); onChanged(); } else toast.error(r.error); }); }}>
                <Input value={newTag} onChange={(e) => setNewTag(e.target.value)} placeholder="Add tag" list="tq-tag-list" className="h-7 w-28 text-xs" maxLength={40} aria-label="Add tag" />
                <datalist id="tq-tag-list">{tags.map((t) => <option key={t} value={t} />)}</datalist>
              </form>
            </div>
          </section>

          {/* Follow-up */}
          <section ref={followRef} className="scroll-mt-4 px-5 py-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><BellRing className="size-3" /> Follow-up</p>
            {followUpMessage && (
              <div className="mb-3 rounded-lg border p-3">
                <p className="mb-2 text-[11px] font-medium text-muted-foreground">Prepared message — edit before sending</p>
                <p className="text-sm">{followUpMessage}</p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {wa && <Button size="sm" variant="outline" asChild><a href={`https://wa.me/${wa}?text=${encodeURIComponent(followUpMessage)}`} target="_blank" rel="noreferrer"><MessageCircle className="size-3.5" /> WhatsApp</a></Button>}
                  {c?.email && <Button size="sm" variant="outline" asChild><a href={`mailto:${c.email}?subject=${encodeURIComponent(q.title)}&body=${encodeURIComponent(followUpMessage)}`}><Mail className="size-3.5" /> Email</a></Button>}
                  <Button size="sm" variant="ghost" onClick={() => void copy(followUpMessage, "Message copied")}><Copy className="size-3.5" /> Copy</Button>
                </div>
              </div>
            )}
            <ul className="mb-2 space-y-1.5">
              {detail.followUps.map((f) => (
                <li key={f.id} className={cn("flex items-start gap-2.5 rounded-md border px-3 py-2 text-sm", f.done_at && "opacity-60")}>
                  <button type="button" role="checkbox" aria-checked={Boolean(f.done_at)} aria-label="Mark done" onClick={() => start(async () => { const r = await setFollowUpDone(f.id, !f.done_at); if (r.ok) { setDetail({ ...detail, followUps: detail.followUps.map((x) => (x.id === f.id ? { ...x, done_at: x.done_at ? null : new Date().toISOString() } : x)) }); onChanged(); } else toast.error(r.error); })} className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded border", f.done_at && "border-primary bg-primary text-white")}>{f.done_at && <Check className="size-3" />}</button>
                  <div className="min-w-0 flex-1">
                    <p className={cn("font-medium", !f.done_at && f.due_date < new Date().toISOString().slice(0, 10) && "text-danger")}>{formatDate(f.due_date, "en", { weekday: "short", day: "numeric", month: "short" })}</p>
                    {f.note && <p className={cn("text-muted-foreground", f.done_at && "line-through")}>{f.note}</p>}
                  </div>
                </li>
              ))}
            </ul>
            <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addFollowUp({ quote_id: q.id, customer_id: c?.id ?? null, due_date: fu.date, note: fu.note }); if (r.ok) { setDetail({ ...detail, followUps: [...detail.followUps, r.followUp].sort((a, b) => a.due_date.localeCompare(b.due_date)) }); setFu({ date: plusDays(2), note: "" }); toast.success("Reminder added"); onChanged(); } else toast.error(r.error); }); }}>
              <Input type="date" value={fu.date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setFu({ ...fu, date: e.target.value })} className="h-8 w-[150px] text-sm" aria-label="Reminder date" />
              <Input value={fu.note} onChange={(e) => setFu({ ...fu, note: e.target.value })} placeholder="What to do (optional)" className="h-8 min-w-[160px] flex-1 text-sm" maxLength={1000} aria-label="Reminder note" />
              <Button size="sm" type="submit" disabled={pending}><BellRing className="size-3.5" /> Remind me</Button>
            </form>
          </section>

          {/* Send */}
          <section ref={sendRef} className="scroll-mt-4 px-5 py-4">
            <SendQuotePanel quoteId={q.id} status={q.status as QuoteStatus} token={q.public_token} title={q.title} agencyName={agency.name} customerEmail={c?.email ?? null} customerPhone={c?.phone ?? null} customerName={c?.full_name ?? ""} beforeSend={async () => { setTimeout(() => { void load(q.id); onChanged(); }, 600); return true; }} />
          </section>

          {/* Notes */}
          <section className="px-5 py-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><StickyNote className="size-3" /> Internal notes · private</p>
            {q.notes_internal && <p className="mb-2 rounded-md bg-amber-50/60 px-3 py-2 text-sm whitespace-pre-line dark:bg-amber-950/20">{q.notes_internal}</p>}
            <form className="mb-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addNote({ quote_id: q.id, body: note }); if (r.ok) { setDetail({ ...detail, notes: [r.note, ...detail.notes] }); setNote(""); } else toast.error(r.error); }); }}>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note — calls, supplier updates, customer preferences…" className="min-h-[64px] text-sm" maxLength={5000} aria-label="New note" />
              {note.trim() && <div className="mt-1.5 flex justify-end"><Button size="sm" type="submit" disabled={pending}>Add note</Button></div>}
            </form>
            <ul className="space-y-2">
              {detail.notes.map((n) => (
                <li key={n.id} className="group rounded-md border px-3 py-2 text-sm">
                  <p className="whitespace-pre-line">{n.body}</p>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span><RelativeTime iso={n.created_at} /></span>
                    <button type="button" className="opacity-0 transition group-hover:opacity-100 hover:text-danger focus-visible:opacity-100" onClick={() => { if (!confirm("Delete this note?")) return; start(async () => { const r = await deleteNote(n.id); if (r.ok) setDetail({ ...detail, notes: detail.notes.filter((x) => x.id !== n.id) }); else toast.error(r.error); }); }} aria-label="Delete note"><Trash2 className="size-3" /></button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Activity */}
          <section className="px-5 py-4">
            <p className="mb-3 text-xs font-medium text-muted-foreground">Activity</p>
            <ol className="space-y-3">
              {detail.events.filter((e) => agency.tracking || e.type !== "viewed").map((e) => {
                const m = EVENT[e.type] ?? { label: e.type, icon: CheckCircle2, tone: "text-muted-foreground" };
                const manual = Boolean((e.meta as { manual?: boolean }).manual);
                const evNote = (e.meta as { note?: string }).note;
                return (
                  <li key={e.id} className="flex gap-3 text-sm">
                    <span className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border bg-card", m.tone)}><m.icon className="size-3" /></span>
                    <div className="min-w-0">
                      <p>{m.label}{manual && <span className="ms-1 text-xs text-muted-foreground">(recorded by you)</span>}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(e.created_at, "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · <RelativeTime iso={e.created_at} /></p>
                      {evNote && <p className="mt-1 rounded-md bg-muted/70 px-2.5 py-1.5 text-[13px] italic">“{evNote}”</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
    </Drawer>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{v}</dd></div>;
}

function DrawerSkeleton() {
  return (
    <div className="space-y-5 p-5" aria-label="Loading" aria-busy>
      {[40, 120, 90, 160].map((h, i) => <div key={i} className="animate-pulse rounded-lg bg-muted" style={{ height: h }} />)}
    </div>
  );
}
