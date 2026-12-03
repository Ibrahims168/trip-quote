"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, FileText, Headphones, Info, Lock, RotateCcw, Send, Star, User, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { PRIORITIES, TICKET_CATEGORIES, TICKET_STATUS, type Priority, type TicketStatus } from "@/lib/support";
import { formatDate } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { AttachmentPicker, type Attachment } from "../../attachments";
import { replyToTicket, ticketAction } from "../../actions";

export interface Message { id: string; author_type: "customer" | "staff" | "system"; body: string; created_at: string; attachments: (Attachment & { url: string | null })[] }
interface Ticket { id: string; reference: string; subject: string; category: string; status: TicketStatus; priority: Priority; created_at: string; related_quote_id: string | null; satisfaction: number | null; satisfaction_comment: string | null; customer_unread: boolean; quote: { reference: string; title: string } | null }

export function TicketConversation({ ticket: t, messages, agencyId }: { ticket: Ticket; messages: Message[]; agencyId: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [pending, start] = useTransition();
  const [score, setScore] = useState(t.satisfaction ?? 0);
  const [comment, setComment] = useState(t.satisfaction_comment ?? "");
  const [uploading, setUploading] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const closed = t.status === "closed" || t.status === "resolved";

  useEffect(() => { if (t.customer_unread) void ticketAction(t.id, "read"); }, [t.id, t.customer_unread]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const send = () => start(async () => {
    const r = await replyToTicket({ ticketId: t.id, body, attachments: files });
    if (!r.ok) return void toast.error(r.error);
    setBody("");
    setFiles([]);
    toast.success(closed ? "Reply sent — the request has been reopened." : "Reply sent");
    router.refresh();
  });
  const act = (a: "close" | "reopen") => start(async () => {
    const r = await ticketAction(t.id, a);
    if (r.ok) { toast.success(a === "close" ? "Request closed" : "Request reopened"); router.refresh(); } else toast.error(r.error);
  });
  const rate = () => start(async () => {
    const r = await ticketAction(t.id, "rate", score, comment);
    if (r.ok) toast.success("Thanks for rating our support"); else toast.error(r.error);
  });

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/dashboard/support#tickets" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Support</Link>
      <header className="mb-5 flex flex-col gap-3 rounded-xl border bg-card p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="font-mono text-xs text-muted-foreground">{t.reference}</p>
          <h1 className="mt-0.5 text-xl font-semibold tracking-tight">{t.subject}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", TICKET_STATUS[t.status].tone)}>{TICKET_STATUS[t.status].customerLabel}</span>
            <span>{TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}</span>
            <span className={PRIORITIES[t.priority].tone}>{PRIORITIES[t.priority].label} priority</span>
            <span>Opened {formatDate(t.created_at, "en", { day: "numeric", month: "short", year: "numeric" })}</span>
            {t.quote && t.related_quote_id && <Link href={`/dashboard/quotes/${t.related_quote_id}`} className="text-primary hover:underline">{t.quote.reference} · {t.quote.title}</Link>}
          </p>
        </div>
        {t.status === "closed"
          ? <Button variant="outline" size="sm" onClick={() => act("reopen")} disabled={pending}><RotateCcw className="size-3.5" /> Reopen</Button>
          : <Button variant="outline" size="sm" onClick={() => { if (confirm("Close this request? You can reopen it any time.")) act("close"); }} disabled={pending}><XCircle className="size-3.5" /> Close request</Button>}
      </header>

      <ol className="space-y-4" aria-label="Conversation">
        {messages.map((m) => m.author_type === "system" ? (
          <li key={m.id} className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" /><Info className="size-3" />{m.body} · <RelativeTime iso={m.created_at} /><span className="h-px flex-1 bg-border" /></li>
        ) : (
          <li key={m.id} className={cn("flex gap-3", m.author_type === "customer" && "flex-row-reverse")}>
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", m.author_type === "staff" ? "bg-primary text-white" : "bg-muted text-muted-foreground")}>{m.author_type === "staff" ? <Headphones className="size-4" /> : <User className="size-4" />}</span>
            <div className={cn("max-w-[85%] rounded-xl border px-4 py-3 text-sm", m.author_type === "staff" ? "bg-card" : "bg-primary-soft/50")}>
              <p className="mb-1 text-xs text-muted-foreground"><b className="font-medium text-foreground">{m.author_type === "staff" ? "TripQuote Support" : "You"}</b> · <RelativeTime iso={m.created_at} /></p>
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
      </ol>
      <div ref={end} />

      {closed && (
        <section id="rate" className="mt-6 scroll-mt-6 rounded-xl border bg-card p-5" aria-label="Rate our support">
          <p className="text-sm font-medium">How satisfied are you with our help?</p>
          <div className="mt-2 flex gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={score === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => setScore(n)} className="rounded p-1 hover:bg-muted"><Star className={cn("size-6", n <= score ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} /></button>
            ))}
          </div>
          {score > 0 && (
            <div className="mt-3 space-y-2">
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything we could do better? (optional)" className="min-h-[60px]" maxLength={1000} aria-label="Comment" />
              <Button size="sm" onClick={rate} disabled={pending}>{t.satisfaction ? "Update rating" : "Send rating"}</Button>
            </div>
          )}
        </section>
      )}

      <section className="mt-6 rounded-xl border bg-card p-4" aria-label="Reply">
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={closed ? "Reply to reopen this request…" : "Write a reply…"} className="min-h-[110px] border-0 p-1 shadow-none focus-visible:ring-0" maxLength={10000} aria-label="Your reply" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && body.trim() && !uploading) send(); }} />
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3 border-t pt-3">
          <AttachmentPicker agencyId={agencyId} value={files} onChange={setFiles} onBusyChange={setUploading} />
          <Button onClick={send} loading={pending} disabled={!body.trim() || uploading}><Send className="size-4" /> {uploading ? "Uploading…" : "Send"}</Button>
        </div>
        <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="size-3" /> Visible only to your agency and the TripQuote support team.</p>
      </section>
    </div>
  );
}
