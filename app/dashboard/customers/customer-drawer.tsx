"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { BellRing, Check, FilePlus2, Mail, MessageCircle, Pencil, Phone, StickyNote, UserRound } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { StatusBadge } from "@/components/app/bits";
import { SEGMENTS, stageOf } from "@/lib/crm";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn, initials, timeAgo, whatsappNumber } from "@/lib/utils";
import { effectiveStatus } from "@/lib/stats";
import type { QuoteStatus } from "@/lib/quote-config";
import type { Customer, FollowUp, Note } from "@/lib/types";
import { addFollowUp, addNote, setFollowUpDone } from "@/app/dashboard/quotes/workspace-actions";
import { getCustomerDetail, type CustomerQuote } from "./actions";
import type { CustomerRow } from "./workspace";

const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export function CustomerDrawer({ row, focus, onClose, onEdit, onChanged }: { row: CustomerRow | null; focus?: "note" | "followup"; onClose: () => void; onEdit: (c: Customer) => void; onChanged: () => void }) {
  const [d, setD] = useState<{ quotes: CustomerQuote[]; notes: Note[]; followUps: FollowUp[] } | null>(null);
  const [note, setNote] = useState("");
  const [fu, setFu] = useState({ date: plusDays(3), note: "" });
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!row) return;
    setD(null);
    getCustomerDetail(row.id).then((r) => { if (r.ok) setD({ quotes: r.quotes, notes: r.notes, followUps: r.followUps }); else toast.error(r.error); });
  }, [row]);

  useEffect(() => {
    if (!d || !focus) return;
    setTimeout(() => document.getElementById(focus === "note" ? "cd-note" : "cd-followup")?.focus(), 250);
  }, [d, focus]);

  const c = row;
  const wa = whatsappNumber(c?.phone);
  const seg = c ? SEGMENTS[c.facts.segment] : null;

  return (
    <Drawer
      open={Boolean(row)}
      onClose={onClose}
      width="max-w-[520px]"
      title={c ? <span className="flex items-center gap-2.5"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">{initials(c.full_name)}</span>{c.full_name}</span> : ""}
      description={c && <span className="flex flex-wrap items-center gap-1.5">{seg && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", seg.tone)}>{seg.label}</span>}{c.country && <span>{c.country}</span>}{c.tags.map((t) => <span key={t} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{t}</span>)}</span>}
      headerExtra={c && <Button asChild size="sm" variant="outline"><Link href={`/dashboard/customers/${c.id}`}><UserRound className="size-3.5" /> Full profile</Link></Button>}
    >
      {c && (
        <div className="divide-y">
          <div className="flex flex-wrap gap-1.5 px-5 py-3">
            <Button size="sm" asChild><Link href={`/dashboard/quotes/new?customer=${c.id}`}><FilePlus2 className="size-3.5" /> New quotation</Link></Button>
            {wa && <Button size="sm" variant="outline" asChild><a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle className="size-3.5" /> WhatsApp</a></Button>}
            {c.email && <Button size="sm" variant="outline" asChild><a href={`mailto:${c.email}`}><Mail className="size-3.5" /> Email</a></Button>}
            {c.phone && <Button size="sm" variant="outline" asChild><a href={`tel:${c.phone.replace(/\s/g, "")}`}><Phone className="size-3.5" /> Call</a></Button>}
            <Button size="sm" variant="ghost" onClick={() => onEdit(c)}><Pencil className="size-3.5" /> Edit</Button>
          </div>

          <section className="grid grid-cols-3 gap-px bg-border text-center">
            <Fact label="Quotations" value={String(c.facts.quotes)} />
            <Fact label="Accepted" value={String(c.facts.accepted)} />
            <Fact label="Accepted value" value={Object.entries(c.facts.acceptedValue).map(([cur, v]) => formatMoney(v, cur).replace(/\.00$/, "")).join(" · ") || "—"} />
          </section>

          <section className="px-5 py-4 text-sm">
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="truncate">{c.email ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Phone</dt><dd>{c.phone ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Last activity</dt><dd><RelativeTime iso={c.facts.lastActivity} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Customer since</dt><dd>{formatDate(c.created_at, "en", { month: "short", year: "numeric" })}</dd></div>
            </dl>
            {c.notes && <p className="mt-3 rounded-md bg-amber-50/60 px-3 py-2 whitespace-pre-line dark:bg-amber-950/20">{c.notes}</p>}
          </section>

          <section className="px-5 py-4">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Recent quotations</p>
            {!d ? <div className="h-20 animate-pulse rounded-lg bg-muted" /> : d.quotes.length === 0 ? <p className="text-sm text-muted-foreground">No quotations yet.</p> : (
              <ul className="divide-y rounded-lg border">
                {d.quotes.slice(0, 5).map((q) => (
                  <li key={q.id}>
                    <Link href={`/dashboard/quotes/${q.id}`} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{q.title}</span><span className="text-xs text-muted-foreground">{q.reference} · <RelativeTime iso={q.updated_at} /></span></span>
                      {stageOf(q as never) === "negotiation" ? <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">Negotiation</span> : <StatusBadge status={effectiveStatus(q as never) as QuoteStatus} />}
                      <span className="w-24 text-end tabular-nums">{formatMoney(q.total, q.currency)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="px-5 py-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><BellRing className="size-3" /> Follow-ups</p>
            <ul className="mb-2 space-y-1.5">
              {(d?.followUps ?? []).filter((f) => !f.done_at).map((f) => (
                <li key={f.id} className="flex items-start gap-2.5 rounded-md border px-3 py-2 text-sm">
                  <button type="button" role="checkbox" aria-checked={false} aria-label="Mark done" onClick={() => start(async () => { const r = await setFollowUpDone(f.id, true); if (r.ok) { setD((x) => x && { ...x, followUps: x.followUps.map((y) => (y.id === f.id ? { ...y, done_at: new Date().toISOString() } : y)) }); onChanged(); } else toast.error(r.error); })} className="mt-0.5 grid size-4 shrink-0 place-items-center rounded border" />
                  <span><b className={cn("font-medium", f.due_date < new Date().toISOString().slice(0, 10) && "text-danger")}>{formatDate(f.due_date, "en", { weekday: "short", day: "numeric", month: "short" })}</b>{f.note && <span className="block text-muted-foreground">{f.note}</span>}</span>
                </li>
              ))}
            </ul>
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addFollowUp({ customer_id: c.id, due_date: fu.date, note: fu.note }); if (r.ok) { setD((x) => x && { ...x, followUps: [...x.followUps, r.followUp] }); setFu({ date: plusDays(3), note: "" }); toast.success("Reminder added"); onChanged(); } else toast.error(r.error); }); }}>
              <Input id="cd-followup" type="date" value={fu.date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setFu({ ...fu, date: e.target.value })} className="h-8 w-[150px] text-sm" aria-label="Reminder date" />
              <Input value={fu.note} onChange={(e) => setFu({ ...fu, note: e.target.value })} placeholder="What to do" className="h-8 min-w-[140px] flex-1 text-sm" aria-label="Reminder note" />
              <Button size="sm" type="submit" disabled={pending}><Check className="size-3.5" /> Add</Button>
            </form>
          </section>

          <section className="px-5 py-4">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><StickyNote className="size-3" /> Notes</p>
            <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addNote({ customer_id: c.id, body: note }); if (r.ok) { setD((x) => x && { ...x, notes: [r.note, ...x.notes] }); setNote(""); onChanged(); } else toast.error(r.error); }); }}>
              <Textarea id="cd-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Log a call, preference or request…" className="min-h-[60px] text-sm" aria-label="New note" />
              {note.trim() && <div className="mt-1.5 flex justify-end"><Button size="sm" type="submit" disabled={pending}>Add note</Button></div>}
            </form>
            <ul className="mt-2 space-y-2">
              {(d?.notes ?? []).slice(0, 5).map((n) => <li key={n.id} className="rounded-md border px-3 py-2 text-sm"><p className="whitespace-pre-line">{n.body}</p><p className="mt-1 text-[11px] text-muted-foreground"><RelativeTime iso={n.created_at} /></p></li>)}
            </ul>
          </section>
        </div>
      )}
    </Drawer>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div className="bg-background px-3 py-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="mt-0.5 truncate text-sm font-semibold tabular-nums">{value}</p></div>;
}
