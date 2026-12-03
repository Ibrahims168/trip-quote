"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, BookOpen, Bot, Clock, LifeBuoy, MessageSquarePlus, Search, Send, Sparkles, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { HELP_CATEGORIES, HELP_ORDER, PRIORITIES, TICKET_CATEGORIES, TICKET_STATUS, searchArticles, type ArticleLite, type HelpCategory, type Priority, type SupportRule, type TicketStatus } from "@/lib/support";
import type { ComponentStatus } from "@/lib/status-meta";
import { formatDate } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { TicketDrawer } from "./ticket-drawer";
import { StatusPanel } from "./status-panel";
import { LearnBanner } from "@/components/onboarding/learn-banner";

export interface TicketRow { id: string; reference: string; subject: string; category: string; status: TicketStatus; priority: Priority; created_at: string; last_message_at: string | null; customer_unread: boolean }
export interface Incident { id: string; title: string; body: string; kind: "incident" | "maintenance"; status: string; impact: string; components: string[]; starts_at: string; resolved_at: string | null }
type Article = ArticleLite & { id: string; updated_at: string };

const RECENT_KEY = "tq-help-recent";
const TABS: { key: "all" | "open" | "awaiting_reply" | "in_progress" | "resolved" | "closed"; label: string }[] = [
  { key: "all", label: "All" }, { key: "open", label: "Open" }, { key: "awaiting_reply", label: "Awaiting reply" }, { key: "in_progress", label: "In progress" }, { key: "resolved", label: "Resolved" }, { key: "closed", label: "Closed" },
];
const PAGE = 10;

export function SupportCenter({ articles, tickets, rules, quotes, status, incidents, aiEnabled, agencyId }: {
  articles: Article[]; tickets: TicketRow[]; rules: SupportRule[]; quotes: { id: string; reference: string; title: string }[];
  status: ComponentStatus[]; incidents: Incident[]; aiEnabled: boolean; agencyId: string;
}) {
  const [q, setQ] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [drawer, setDrawer] = useState<{ open: boolean; subject?: string }>({ open: false });
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [tq, setTq] = useState("");
  const [sort, setSort] = useState<"recent" | "created" | "priority">("recent");
  const [page, setPage] = useState(1);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { try { setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")); } catch { /* ignore */ } }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "/" && !(document.activeElement instanceof HTMLInputElement) && !(document.activeElement instanceof HTMLTextAreaElement)) { e.preventDefault(); searchRef.current?.focus(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const results = useMemo(() => searchArticles(articles, q, 6), [articles, q]);
  const bySlug = useMemo(() => new Map(articles.map((a) => [a.slug, a])), [articles]);
  const recentArticles = recent.map((s) => bySlug.get(s)).filter(Boolean) as Article[];
  const popular = articles.slice(0, 6);
  const recentlyUpdated = [...articles].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 4);
  const counts = useMemo(() => Object.fromEntries(HELP_ORDER.map((c) => [c, articles.filter((a) => a.category === c).length])) as Record<HelpCategory, number>, [articles]);

  const unread = tickets.filter((t) => t.customer_unread).length;
  const filteredTickets = useMemo(() => {
    const term = tq.trim().toLowerCase();
    const rank: Record<Priority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
    return tickets
      .filter((t) => (tab === "all" || t.status === tab) && (!term || t.subject.toLowerCase().includes(term) || t.reference.toLowerCase().includes(term)))
      .sort((a, b) => sort === "created" ? b.created_at.localeCompare(a.created_at) : sort === "priority" ? rank[a.priority] - rank[b.priority] : (b.last_message_at ?? b.created_at).localeCompare(a.last_message_at ?? a.created_at));
  }, [tickets, tab, tq, sort]);
  useEffect(() => setPage(1), [tab, tq, sort]);
  const pages = Math.max(1, Math.ceil(filteredTickets.length / PAGE));
  const shown = filteredTickets.slice((page - 1) * PAGE, page * PAGE);

  return (
    <div className="space-y-8 pb-10">
      {/* Hero */}
      <section className="rounded-2xl border bg-card px-6 py-10 text-center sm:px-10">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-primary-soft text-primary"><LifeBuoy className="size-5" /></span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">How can we help you?</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Search the help center, ask the assistant, or contact our team.</p>
        <div className="relative mx-auto mt-6 max-w-xl text-start">
          <Search className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. download a PDF, change my logo, Smart Paste…" className="h-12 rounded-xl ps-11 pe-10 text-[15px] shadow-sm" aria-label="Search help articles" role="combobox" aria-expanded={Boolean(q)} aria-controls="help-results" />
          {q && <button type="button" onClick={() => setQ("")} className="absolute end-3 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" aria-label="Clear search"><X className="size-4" /></button>}
          {q.trim().length > 1 && (
            <div id="help-results" className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-xl border bg-card shadow-xl">
              {results.length ? (
                <ul role="listbox">{results.map((a) => (
                  <li key={a.slug}><Link href={`/dashboard/support/articles/${a.slug}`} className="flex items-start gap-3 px-4 py-3 hover:bg-muted/60"><BookOpen className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span><span className="block text-sm font-medium">{a.title}</span><span className="block text-xs text-muted-foreground">{HELP_CATEGORIES[a.category].label} · {a.summary}</span></span></Link></li>
                ))}</ul>
              ) : <p className="px-4 py-4 text-sm text-muted-foreground">No articles match “{q}”.</p>}
              <button type="button" onClick={() => setDrawer({ open: true, subject: q })} className="flex w-full items-center justify-between border-t px-4 py-3 text-sm font-medium text-primary hover:bg-muted/60">Still stuck? Contact support about “{q.slice(0, 40)}” <ArrowRight className="size-4" /></button>
            </div>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button onClick={() => setDrawer({ open: true })}><MessageSquarePlus className="size-4" /> Create a ticket</Button>
          <Button variant="outline" asChild><a href="#tickets">My tickets{unread > 0 && <span className="ms-1 rounded-full bg-primary px-1.5 text-[10px] text-white">{unread} new</span>}</a></Button>
        </div>
      </section>

      {aiEnabled && <Assistant onTicket={(s) => setDrawer({ open: true, subject: s })} />}

      {/* Categories */}
      <LearnBanner />

      <section aria-labelledby="cat-title">
        <h2 id="cat-title" className="mb-3 text-lg font-semibold tracking-tight">Browse by topic</h2>
        <div className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {HELP_ORDER.map((c) => {
            const m = HELP_CATEGORIES[c];
            const first = articles.find((a) => a.category === c);
            return (
              <Link key={c} href={first ? `/dashboard/support/articles/${first.slug}` : "#"} aria-disabled={!first} className={cn("flex items-start gap-3 bg-card p-4 transition-colors hover:bg-muted/40", !first && "pointer-events-none opacity-50")}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><m.icon className="size-4" /></span>
                <span className="min-w-0"><span className="block text-sm font-medium">{m.label}</span><span className="block text-xs text-muted-foreground">{m.blurb} · {counts[c]} article{counts[c] === 1 ? "" : "s"}</span></span>
              </Link>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <ArticleList title="Popular articles" items={popular} />
        <ArticleList title="Recently viewed" items={recentArticles} empty="Articles you open will appear here." icon={Clock} />
        <ArticleList title="Recently updated" items={recentlyUpdated} meta={(a) => `Updated ${formatDate(a.updated_at, "en", { day: "numeric", month: "short" })}`} />
      </div>

      {/* Tickets */}
      <section id="tickets" className="scroll-mt-6 rounded-xl border bg-card" aria-labelledby="tickets-title">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div><h2 id="tickets-title" className="text-[15px] font-semibold tracking-tight">My support tickets</h2><p className="text-[13px] text-muted-foreground">We reply in the conversation and by email.</p></div>
          <Button size="sm" onClick={() => setDrawer({ open: true })}><MessageSquarePlus className="size-3.5" /> New ticket</Button>
        </header>
        <div className="scroll-thin flex gap-1 overflow-x-auto border-b px-4" role="tablist" aria-label="Ticket status">
          {TABS.map((t) => {
            const n = t.key === "all" ? tickets.length : tickets.filter((x) => x.status === t.key).length;
            return (
              <button key={t.key} role="tab" aria-selected={tab === t.key} type="button" onClick={() => setTab(t.key)} className={cn("relative inline-flex h-9 shrink-0 items-center gap-1.5 px-2.5 text-[13px] font-medium", tab === t.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {t.label}<span className="rounded bg-muted px-1.5 text-[11px] tabular-nums text-muted-foreground">{n}</span>
                {tab === t.key && <span className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-foreground" aria-hidden />}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={tq} onChange={(e) => setTq(e.target.value)} placeholder="Search tickets…" className="h-9 ps-9" aria-label="Search tickets" /></div>
          <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-9 w-[160px] text-[13px]" aria-label="Sort tickets"><option value="recent">Latest activity</option><option value="created">Newest</option><option value="priority">Priority</option></Select>
        </div>
        {shown.length === 0 ? (
          <div className="px-5 pb-10 pt-6 text-center text-sm text-muted-foreground">{tickets.length ? "No tickets match." : "You haven't contacted support yet. We're here if you need us."}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-y bg-muted/30 text-left text-xs text-muted-foreground"><tr><th className="px-5 py-2 font-medium">Ticket</th><th className="px-3 py-2 font-medium">Category</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Priority</th><th className="px-3 py-2 font-medium">Created</th><th className="px-5 py-2 font-medium">Last activity</th></tr></thead>
              <tbody className="divide-y">
                {shown.map((t) => (
                  <tr key={t.id} className="group">
                    <td className="px-5 py-2.5">
                      <Link href={`/dashboard/support/tickets/${t.id}`} className="flex items-center gap-2">
                        {t.customer_unread && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="New reply" />}
                        <span className="min-w-0"><span className={cn("block truncate group-hover:underline", t.customer_unread && "font-semibold")}>{t.subject}</span><span className="font-mono text-[11px] text-muted-foreground">{t.reference}</span></span>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}</td>
                    <td className="px-3 py-2.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", TICKET_STATUS[t.status]?.tone)}>{TICKET_STATUS[t.status]?.customerLabel ?? t.status}</span></td>
                    <td className={cn("px-3 py-2.5", PRIORITIES[t.priority]?.tone)}>{PRIORITIES[t.priority]?.label}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{formatDate(t.created_at, "en", { day: "numeric", month: "short" })}</td>
                    <td className="px-5 py-2.5 text-muted-foreground"><RelativeTime iso={t.last_message_at ?? t.created_at} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pages > 1 && (
              <div className="flex items-center justify-between border-t px-5 py-2.5 text-xs text-muted-foreground">
                <span>Page {page} of {pages}</span>
                <div className="flex gap-1"><Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button></div>
              </div>
            )}
          </div>
        )}
      </section>

      <StatusPanel status={status} incidents={incidents} />

      <TicketDrawer open={drawer.open} initialSubject={drawer.subject} onClose={() => setDrawer({ open: false })} articles={articles} rules={rules} quotes={quotes} agencyId={agencyId} />
    </div>
  );
}

function ArticleList({ title, items, empty, icon: Icon = BookOpen, meta }: { title: string; items: Article[]; empty?: string; icon?: typeof BookOpen; meta?: (a: Article) => string }) {
  return (
    <section className="rounded-xl border bg-card">
      <h2 className="border-b px-5 py-3 text-[14px] font-semibold tracking-tight">{title}</h2>
      {items.length === 0 ? <p className="px-5 py-5 text-sm text-muted-foreground">{empty}</p> : (
        <ul className="divide-y">{items.map((a) => (
          <li key={a.slug}><Link href={`/dashboard/support/articles/${a.slug}`} className="flex items-start gap-3 px-5 py-2.5 text-sm hover:bg-muted/40"><Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" /><span className="min-w-0"><span className="block truncate">{a.title}</span>{meta && <span className="text-[11px] text-muted-foreground">{meta(a)}</span>}</span></Link></li>
        ))}</ul>
      )}
    </section>
  );
}

function Assistant({ onTicket }: { onTicket: (subject: string) => void }) {
  const [msgs, setMsgs] = useState<{ role: "user" | "assistant"; content: string; sources?: { slug: string; title: string }[]; grounded?: boolean }[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (question.length < 3 || busy) return;
    setQ(""); setError(""); setBusy(true);
    const history = msgs.map(({ role, content }) => ({ role, content })).slice(-6);
    setMsgs((m) => [...m, { role: "user", content: question }]);
    try {
      const res = await fetch("/api/support/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMsgs((m) => [...m, { role: "assistant", content: data.answer, sources: data.sources, grounded: data.grounded }]);
    } catch (err) { setError((err as Error).message || "The assistant couldn't answer right now."); }
    finally { setBusy(false); }
  }
  return (
    <section className="rounded-xl border bg-card" aria-labelledby="ai-title">
      <header className="flex items-center justify-between border-b px-5 py-3">
        <h2 id="ai-title" className="flex items-center gap-2 text-[14px] font-semibold tracking-tight"><Bot className="size-4 text-primary" /> Ask the assistant</h2>
        <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"><Sparkles className="size-3" /> AI-generated answers from our help articles</span>
      </header>
      <div className="space-y-3 p-5">
        {msgs.map((m, i) => (
          <div key={i} className={cn("max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-line", m.role === "user" ? "ms-auto bg-primary text-white" : "bg-muted")}>
            {m.role === "assistant" && <p className="mb-1 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground"><Sparkles className="size-3" /> AI answer{m.grounded === false && " · no matching article"}</p>}
            {m.content}
            {m.sources && m.sources.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{m.sources.map((s) => <button key={s.slug} type="button" onClick={() => router.push(`/dashboard/support/articles/${s.slug}`)} className="rounded-full border bg-card px-2 py-0.5 text-[11px] text-foreground hover:bg-background">{s.title}</button>)}</div>}
            {m.role === "assistant" && <button type="button" onClick={() => onTicket(msgs[i - 1]?.content ?? "")} className="mt-2 block text-[11px] font-medium text-primary hover:underline">Didn&apos;t help? Create a ticket</button>}
          </div>
        ))}
        {busy && <p className="text-sm text-muted-foreground">Thinking…</p>}
        {error && <p className="text-sm text-danger">{error}</p>}
        <form onSubmit={ask} className="flex gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. How do I show prices per service?" maxLength={1000} aria-label="Ask a question" />
          <Button type="submit" disabled={busy || q.trim().length < 3}><Send className="size-4" /> Ask</Button>
        </form>
        <p className="text-[11px] text-muted-foreground">The assistant can&apos;t see or change your account. Answers may be imperfect — check the linked articles.</p>
      </div>
    </section>
  );
}
