"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Building2, FileText, Headphones, Info, Lock, Send, Star, StickyNote, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/input";
import { PRIORITIES, TICKET_CATEGORIES, TICKET_STATUS, type Priority, type TicketStatus } from "@/lib/support";
import { formatDate } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { markTicketRead, staffReply, updateTicket } from "../ops-actions";

export interface InboxMessage { id: string; author_type: "customer" | "staff" | "system"; body: string; internal: boolean; created_at: string; staffEmail: string | null; attachments: { path: string; name: string; type: string; size: number; url: string | null }[] }
export interface InboxTicket {
  id: string; reference: string; subject: string; email: string | null; status: TicketStatus; priority: Priority; category: string; assigned_to: string | null; staff_unread: boolean; created_at: string;
  context: { page?: string | null; app_version?: string | null; browser?: string | null } | null;
  satisfaction: number | null; satisfaction_comment: string | null; related_quote_id: string | null; quote: { reference: string; title: string } | null;
  agency: { id: string; name: string; planName: string; subscription_status: string; created_at: string; suspended: boolean; quoteCount: number; ticketCount: number } | null;
}

export function InboxWorkspace({ ticket: t, messages, team, templates, me }: { ticket: InboxTicket; messages: InboxMessage[]; team: { id: string; email: string }[]; templates: { name: string; body: string }[]; me: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [after, setAfter] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { if (t.staff_unread) void markTicketRead(t.id); }, [t.id, t.staff_unread]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const patch = (p: Parameters<typeof updateTicket>[1], msg: string) => start(async () => {
    const r = await updateTicket(t.id, p);
    if (r.ok) { toast.success(msg); router.refresh(); } else toast.error(r.error);
  });
  const send = () => start(async () => {
    const r = await staffReply({ ticketId: t.id, body, internal, status: after || undefined });
    if (!r.ok) return void toast.error(r.error);
    toast.success(internal ? "Internal note added" : "Reply sent to the customer");
    setBody(""); setAfter("");
    router.refresh();
  });

  return (
    <div className="grid h-full xl:grid-cols-[1fr_280px]">
      <div className="flex min-w-0 flex-col">
        <header className="border-b px-5 py-4">
          <p className="font-mono text-xs text-muted-foreground">{t.reference} · opened <RelativeTime iso={t.created_at} /></p>
          <h2 className="mt-0.5 text-lg font-semibold tracking-tight">{t.subject}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <Select aria-label="Status" value={t.status} disabled={pending} onChange={(e) => patch({ status: e.target.value as TicketStatus }, "Status updated")} className="h-8 w-44 text-xs">
              {Object.entries(TICKET_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
            <Select aria-label="Priority" value={t.priority} disabled={pending} onChange={(e) => patch({ priority: e.target.value as Priority }, "Priority updated")} className="h-8 w-32 text-xs">
              {Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
            <Select aria-label="Category" value={t.category} disabled={pending} onChange={(e) => patch({ category: e.target.value as "other" }, "Category updated")} className="h-8 w-44 text-xs">
              {Object.entries(TICKET_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            <Select aria-label="Assignee" value={t.assigned_to ?? ""} disabled={pending} onChange={(e) => patch({ assigned_to: e.target.value || null }, "Assignment updated")} className="h-8 w-52 text-xs">
              <option value="">Unassigned</option>
              {team.map((m) => <option key={m.id} value={m.id}>{m.id === me ? `Me (${m.email})` : m.email}</option>)}
            </Select>
          </div>
        </header>

        <ol className="scroll-thin flex-1 space-y-4 overflow-y-auto px-5 py-5 xl:max-h-[560px]" aria-label="Conversation">
          {messages.map((m) => m.author_type === "system" ? (
            <li key={m.id} className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" /><Info className="size-3" />{m.body} · <RelativeTime iso={m.created_at} /><span className="h-px flex-1 bg-border" /></li>
          ) : (
            <li key={m.id} className={cn("flex gap-3", m.author_type === "staff" && "flex-row-reverse")}>
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", m.internal ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200" : m.author_type === "staff" ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>
                {m.internal ? <StickyNote className="size-4" /> : m.author_type === "staff" ? <Headphones className="size-4" /> : <User className="size-4" />}
              </span>
              <div className={cn("max-w-[85%] rounded-xl border px-4 py-3 text-sm", m.internal ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40" : m.author_type === "staff" ? "bg-primary-soft/50" : "bg-card")}>
                <p className="mb-1 text-xs text-muted-foreground">
                  <b className="font-medium text-foreground">{m.author_type === "staff" ? (m.staffEmail ?? "Support") : (t.email ?? "Customer")}</b>
                  {m.internal && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-amber-200/70 px-1 text-[10px] font-semibold uppercase text-amber-900 dark:bg-amber-800 dark:text-amber-100"><Lock className="size-2.5" /> Internal</span>}
                  {" · "}<RelativeTime iso={m.created_at} />
                </p>
                <p className="whitespace-pre-line">{m.body}</p>
                {m.attachments.length > 0 && (
                  <ul className="mt-2.5 flex flex-wrap gap-2">
                    {m.attachments.map((a) => (
                      <li key={a.path}>
                        {a.url && a.type.startsWith("image/")
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <a href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.name} className="h-24 rounded-md border object-cover" /></a>
                          : <a href={a.url ?? "#"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 text-xs hover:bg-muted"><FileText className="size-3.5" />{a.name}</a>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
          <div ref={end} />
        </ol>

        <div className={cn("border-t p-4", internal && "bg-amber-50/60 dark:bg-amber-950/20")}>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border p-0.5 text-xs" role="radiogroup" aria-label="Message type">
              <button type="button" role="radio" aria-checked={!internal} onClick={() => setInternal(false)} className={cn("rounded px-2.5 py-1", !internal && "bg-foreground text-background")}>Reply to customer</button>
              <button type="button" role="radio" aria-checked={internal} onClick={() => setInternal(true)} className={cn("inline-flex items-center gap-1 rounded px-2.5 py-1", internal && "bg-amber-500 text-white")}><Lock className="size-3" /> Internal note</button>
            </div>
            {templates.length > 0 && !internal && (
              <Select aria-label="Insert saved reply" value="" onChange={(e) => { const tp = templates[Number(e.target.value)]; if (tp) setBody((b) => (b ? `${b}\n\n${tp.body}` : tp.body)); }} className="h-8 w-48 text-xs">
                <option value="">Insert saved reply…</option>
                {templates.map((tp, i) => <option key={i} value={i}>{tp.name}</option>)}
              </Select>
            )}
          </div>
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={internal ? "Private note for the team — customers never see this" : "Write a reply… (emailed to the customer)"} className="min-h-[110px]" maxLength={10000} aria-label="Message"
            onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim()) send(); }} />
          <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
            <Select aria-label="Status after sending" value={after} onChange={(e) => setAfter(e.target.value)} className="h-9 w-56 text-xs">
              <option value="">{internal ? "Keep status" : "Then: awaiting customer (default)"}</option>
              <option value="in_progress">Then: in progress</option>
              <option value="resolved">Then: mark resolved</option>
              <option value="closed">Then: close</option>
            </Select>
            <Button onClick={send} loading={pending} disabled={!body.trim()} className={internal ? "bg-amber-600 hover:bg-amber-700" : undefined}>
              {internal ? <><StickyNote className="size-4" /> Add note</> : <><Send className="size-4" /> Send reply</>}
            </Button>
          </div>
        </div>
      </div>

      <aside className="space-y-5 border-t p-5 text-sm xl:border-l xl:border-t-0">
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Building2 className="size-3.5" /> Customer</h3>
          <p className="font-medium">{t.agency?.name ?? "No agency"}</p>
          <p className="break-all text-muted-foreground">{t.email ?? "—"}</p>
          {t.agency && (
            <dl className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-xs">
              <dt className="text-muted-foreground">Plan</dt><dd>{t.agency.planName}{t.agency.subscription_status === "manual" ? " (comp)" : ""}</dd>
              <dt className="text-muted-foreground">Customer since</dt><dd>{formatDate(t.agency.created_at, "en", { month: "short", year: "numeric" })}</dd>
              <dt className="text-muted-foreground">Quotations</dt><dd>{t.agency.quoteCount}</dd>
              <dt className="text-muted-foreground">Tickets</dt><dd>{t.agency.ticketCount}</dd>
              {t.agency.suspended && <><dt className="text-muted-foreground">Account</dt><dd className="text-danger">Suspended</dd></>}
            </dl>
          )}
          {t.agency && <Link href={`/admin/agencies?q=${encodeURIComponent(t.agency.name)}`} className="mt-2 inline-block text-xs text-primary hover:underline">View agency →</Link>}
        </div>
        {t.quote && <div><h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Related quotation</h3><p>{t.quote.reference} · {t.quote.title}</p></div>}
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Context (shared by customer)</h3>
          <dl className="space-y-1 text-xs">
            <div><dt className="inline text-muted-foreground">Page: </dt><dd className="inline font-mono">{t.context?.page ?? "—"}</dd></div>
            <div><dt className="inline text-muted-foreground">App version: </dt><dd className="inline">{t.context?.app_version ?? "—"}</dd></div>
            <div><dt className="text-muted-foreground">Browser:</dt><dd className="break-words text-[11px]">{t.context?.browser ?? "—"}</dd></div>
          </dl>
        </div>
        {t.satisfaction && (
          <div>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Satisfaction</h3>
            <p className="flex gap-0.5" aria-label={`${t.satisfaction} of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cn("size-4", n <= t.satisfaction! ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />)}</p>
            {t.satisfaction_comment && <p className="mt-1 text-xs italic text-muted-foreground">&ldquo;{t.satisfaction_comment}&rdquo;</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
