"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { BookOpen, Info, Lightbulb } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { PRIORITIES, TICKET_CATEGORIES, searchArticles, suggestTicketMeta, type ArticleLite, type Priority, type SupportRule, type TicketCategory } from "@/lib/support";
import { AttachmentPicker, type Attachment } from "./attachments";
import { createTicket } from "./actions";

export function TicketDrawer({ open, initialSubject, onClose, articles, rules, quotes, agencyId }: {
  open: boolean; initialSubject?: string; onClose: () => void; articles: ArticleLite[]; rules: SupportRule[]; quotes: { id: string; reference: string; title: string }[]; agencyId: string;
}) {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState<TicketCategory>("other");
  const [priority, setPriority] = useState<Priority>("normal");
  const [touched, setTouched] = useState({ category: false, priority: false });
  const [quote, setQuote] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [pending, start] = useTransition();
  const [page, setPage] = useState("");
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubject(initialSubject ?? ""); setMessage(""); setCategory("other"); setPriority("normal"); setTouched({ category: false, priority: false }); setQuote(""); setFiles([]);
    try { const ref = document.referrer ? new URL(document.referrer) : null; setPage(ref && ref.origin === location.origin ? ref.pathname : location.pathname); } catch { setPage(location.pathname); }
  }, [open, initialSubject]);

  // Rule-based suggestions (admin configurable); the customer can always override
  const text = `${subject} ${message}`;
  useEffect(() => {
    const s = suggestTicketMeta(text, rules);
    if (!s) return;
    if (!touched.category) setCategory(s.category);
    if (!touched.priority) setPriority(s.priority);
  }, [text, rules, touched]);

  const suggestions = useMemo(() => (text.trim().length > 4 ? searchArticles(articles, text, 3) : []), [articles, text]);

  function submit() {
    start(async () => {
      const r = await createTicket({ subject, message, category, priority, related_quote_id: quote || null, attachments: files, page, userAgent: navigator.userAgent });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Request ${r.reference} created — we'll reply here and by email.`);
      onClose();
      router.push(`/dashboard/support/tickets/${r.id}`);
    });
  }

  return (
    <Drawer open={open} onClose={onClose} title="Contact support" description="Describe the problem — the more detail, the faster we can help." width="max-w-[540px]"
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={submit} loading={pending} disabled={uploading || subject.trim().length < 3 || message.trim().length < 5}>{uploading ? "Uploading…" : "Send request"}</Button></>}>
      <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); if (!uploading) submit(); }}>
        <Field label="Subject"><Input autoFocus value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} placeholder="e.g. PDF is missing images" /></Field>
        <Field label="Describe the issue"><Textarea value={message} onChange={(e) => setMessage(e.target.value)} className="min-h-[140px]" maxLength={5000} placeholder="What were you trying to do, what happened, and what did you expect?" /></Field>

        {suggestions.length > 0 && (
          <div className="rounded-lg border bg-muted/30 p-3" role="note">
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"><Lightbulb className="size-3.5 text-amber-500" /> These articles might help</p>
            <ul className="space-y-1">{suggestions.map((a) => <li key={a.slug}><Link href={`/dashboard/support/articles/${a.slug}`} target="_blank" className="flex items-center gap-1.5 text-sm text-primary hover:underline"><BookOpen className="size-3.5" />{a.title}</Link></li>)}</ul>
            <p className="mt-1.5 text-[11px] text-muted-foreground">You can still send your request if these don&apos;t solve it.</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Category"><Select value={category} onChange={(e) => { setCategory(e.target.value as TicketCategory); setTouched((t) => ({ ...t, category: true })); }}>{Object.entries(TICKET_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Priority"><Select value={priority} onChange={(e) => { setPriority(e.target.value as Priority); setTouched((t) => ({ ...t, priority: true })); }}>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        </div>
        <Field label="Related quotation (optional)">
          <Select value={quote} onChange={(e) => setQuote(e.target.value)}><option value="">None</option>{quotes.map((q) => <option key={q.id} value={q.id}>{q.reference} · {q.title}</option>)}</Select>
        </Field>
        <AttachmentPicker agencyId={agencyId} value={files} onChange={setFiles} onBusyChange={setUploading} />
        <p className="flex items-start gap-1.5 rounded-md bg-muted/50 px-3 py-2 text-[11.5px] text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" /> To help us, we include the page you came from{page ? ` (${page})` : ""}, the app version and your browser. Never passwords, keys or payment details.</p>
      </form>
    </Drawer>
  );
}
