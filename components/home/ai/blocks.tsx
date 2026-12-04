"use client";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle, ArrowRight, BarChart3, CalendarClock, CalendarDays, Copy, CreditCard, FilePen, FilePlus2, FileText, HelpCircle, Library, MapPin, PanelRight,
  ScanLine, Sparkles, TrendingDown, TrendingUp, User, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/app/bits";
import { Markdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { formatDate, formatMoney } from "@/lib/currency";
import { CATEGORIES } from "@/lib/quote-config";
import { change, type TripBrief } from "@/lib/home/workspace";
import type { Suggestion } from "@/lib/home/intent";
import type { HomeResult } from "@/app/dashboard/home/actions";
import type { HomeAi } from "./model";
import type { Block, PreviewTarget } from "./model";
import { useElapsed } from "@/components/motion/hooks";
import { CompareBlock, ImportBlock, NoteBlock, type ImportHandlers } from "./import-block";

export interface BlockHandlers {
  onPreview: (t: PreviewTarget) => void;
  onConfirm: (t: PreviewTarget, yes: boolean, remember: boolean, alternative?: Suggestion) => void;
  onItinerary: (t: PreviewTarget, brief: TripBrief) => void;
  onRetry: (t: PreviewTarget) => void;
  previewing: PreviewTarget | null;
  ai: HomeAi;
  imports: ImportHandlers;
  /** Runs text as if the agent had typed it (follow-up choices). */
  onCommand: (text: string) => void;
  onUndo: (t: PreviewTarget) => void;
}

const card = "overflow-hidden rounded-2xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)] animate-[fade-up_260ms_cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none";
const head = "flex items-center justify-between gap-2 border-b px-4 py-2.5";
const title = "flex min-w-0 items-center gap-2 text-[13.5px] font-semibold";

function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul className="space-y-1 p-2" aria-hidden>
      {Array.from({ length: rows }, (_, i) => <li key={i} className="flex items-center gap-3 px-2 py-2"><span className="size-8 animate-pulse rounded-lg bg-muted" /><span className="flex-1 space-y-1.5"><span className="block h-3 w-1/2 animate-pulse rounded bg-muted" /><span className="block h-2.5 w-1/3 animate-pulse rounded bg-muted" /></span></li>)}
    </ul>
  );
}
const Failed = ({ error, onRetry }: { error: string; onRetry?: () => void }) => (
  <div className="flex items-center justify-between gap-3 px-4 py-4 text-[13px]">
    <span className="flex items-center gap-2 text-danger"><AlertTriangle className="size-4 shrink-0" />{error}</span>
    {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
  </div>
);
/** "Free" for live cards; "As of 3:42 PM · Refresh" for cards restored from history. */
function Freshness({ snapshot, onRefresh }: { snapshot?: string; onRefresh: () => void }) {
  if (!snapshot) return <span className="text-[11px] font-medium text-success">Free</span>;
  const d = new Date(snapshot);
  const when = Number.isNaN(d.getTime()) ? "earlier" : d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return <button type="button" onClick={onRefresh} title="Reload with live data (free)" className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground">As of {when} · <span className="font-medium text-primary">Refresh</span></button>;
}
const isPreview = (h: BlockHandlers, t: PreviewTarget) => h.previewing?.turnId === t.turnId && h.previewing.index === t.index;

export function BlockView({ block, at, h }: { block: Block; at: PreviewTarget; h: BlockHandlers }) {
  switch (block.type) {
    case "text": return <TextBlock block={block} />;
    case "results": return <ResultsBlock block={block} onRetry={() => h.onRetry(at)} />;
    case "revenue": return <RevenueBlock block={block} onRetry={() => h.onRetry(at)} />;
    case "payments": return <PaymentsBlock block={block} onRetry={() => h.onRetry(at)} />;
    case "continue": return <ContinueBlock block={block} onRetry={() => h.onRetry(at)} />;
    case "confirm": return <ConfirmBlock block={block} at={at} h={h} />;
    case "quote_draft": return <QuoteDraftCard block={block} at={at} h={h} />;
    case "itinerary": return <ItineraryCard block={block} at={at} h={h} />;
    case "import": return <ImportBlock block={block} at={at} h={{ ...h.imports, previewing: isPreview(h, at) }} />;
    case "note": return <NoteBlock block={block} onUndo={() => h.onUndo(at)} onCommand={h.onCommand} />;
    case "compare": return <CompareBlock block={block} />;
    case "write": return (
      <div className={cn(card, "flex items-center justify-between gap-3 px-4 py-3")}>
        <span className={title}><Sparkles className="size-4 text-[#7c6cf0]" /> Writing assistant</span>
        <Button size="sm" variant={isPreview(h, at) ? "secondary" : "outline"} onClick={() => h.onPreview(at)}><PanelRight className="size-3.5" /> {isPreview(h, at) ? "Open" : "Open beside chat"}</Button>
      </div>
    );
  }
}

// ── Text (streamed answers) ──────────────────────────────────────────
function TextBlock({ block }: { block: Extract<Block, { type: "text" }> }) {
  return (
    <div className="group/text">
      {block.text ? <div className="prose-chat text-[14.5px] leading-[1.65]"><Markdown source={block.text} /></div> : block.streaming ? (
        <p className="flex items-center gap-2 text-[13.5px] text-muted-foreground"><span className="ai-dots" aria-hidden><i /><i /><i /></span> Thinking…</p>
      ) : null}
      {block.streaming && block.text && <span className="ms-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-[caret-blink_1s_steps(2)_infinite] bg-primary align-middle" aria-hidden />}
      {block.error && <p className="mt-2 flex items-center gap-1.5 text-[13px] text-danger"><AlertTriangle className="size-3.5" />{block.error}</p>}
      {!block.streaming && block.text && (
        <button type="button" onClick={async () => { await navigator.clipboard.writeText(block.text); toast.success("Copied"); }} className="mt-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11.5px] text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover/text:opacity-100">
          <Copy className="size-3" /> Copy
        </button>
      )}
    </div>
  );
}

// ── Search & lists ───────────────────────────────────────────────────
const RESULT_ICON: Record<HomeResult["type"], LucideIcon> = { quote: FileText, customer: User, package: Library };

function ResultsBlock({ block, onRetry }: { block: Extract<Block, { type: "results" }>; onRetry: () => void }) {
  const d = block.data;
  return (
    <section className={card} aria-label={block.title} aria-busy={d.state === "loading"}>
      <div className={head}>
        <h3 className={title}><span className="truncate">{block.title}</span>{d.state === "done" && <span className="rounded-full bg-muted px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums">{d.data.length}</span>}</h3>
        <Freshness snapshot={block.snapshot} onRefresh={onRetry} />
      </div>
      {d.state === "loading" ? <Skeleton /> : d.state === "error" ? <Failed error={d.error} onRetry={onRetry} /> : d.data.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">{block.empty}</p>
      ) : (
        <ul className="divide-y">
          {d.data.map((r) => {
            const Icon = RESULT_ICON[r.type];
            return (
              <li key={`${r.type}-${r.id}`} className="group flex items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/40">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-foreground/70"><Icon className="size-4" /></span>
                <Link href={r.href} prefetch={false} className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium group-hover:text-primary">{r.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.subtitle}</span>
                </Link>
                {r.date && <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:inline">{formatDate(r.date, "en", { day: "numeric", month: "short" })}</span>}
                {r.status && <StatusBadge status={r.status} />}
                {r.type === "customer" && <Button asChild size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-[12px]"><Link href={`/dashboard/quotes/new?customer=${r.id}`}><FilePlus2 className="size-3.5" /> Quote</Link></Button>}
                {r.type === "package" && block.packages && <Button asChild size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-[12px] text-primary"><Link href={r.href}>Use</Link></Button>}
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
              </li>
            );
          })}
        </ul>
      )}
      {block.more && d.state === "done" && <div className="border-t px-4 py-2 text-end"><Link href={block.more.href} className="text-xs font-medium text-primary hover:underline">{block.more.label} →</Link></div>}
    </section>
  );
}

// ── Revenue (figures calculated by TripQuote) ────────────────────────
function RevenueBlock({ block, onRetry }: { block: Extract<Block, { type: "revenue" }>; onRetry: () => void }) {
  const d = block.data;
  if (d.state === "loading") return <section className={card}><div className={head}><span className={title}><BarChart3 className="size-4 text-muted-foreground" /> Revenue</span></div><Skeleton rows={2} /></section>;
  if (d.state === "error") return <section className={card}><Failed error={d.error} onRetry={onRetry} /></section>;
  const r = d.data;
  if (!r) return <section className={card}><p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Couldn't read that period.</p></section>;
  const pct = change(r.total.value, r.previous.value);
  const max = Math.max(1, ...r.daily.map((x) => x.value));
  const others = Object.entries(r.total.byCurrency).filter(([c]) => r.total.unconverted.includes(c));
  return (
    <section className={card} aria-label={`Revenue ${r.label}`}>
      <div className={head}>
        <h3 className={title}><BarChart3 className="size-4 text-muted-foreground" /> Revenue {r.label}</h3>
        <span className="text-[11px] text-muted-foreground">{formatDate(r.from, "en", { day: "numeric", month: "short" })} – {formatDate(r.to, "en", { day: "numeric", month: "short" })} · </span><Freshness snapshot={block.snapshot} onRefresh={onRetry} />
      </div>
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div>
          <p className="text-[28px] font-semibold tracking-tight tabular-nums">{formatMoney(r.total.value, r.base)}</p>
          {others.map(([c, v]) => <p key={c} className="text-[13px] text-muted-foreground tabular-nums">+ {formatMoney(v, c)} <span className="text-[11px]">(no exchange rate)</span></p>)}
          <p className="mt-1 text-[13px] text-muted-foreground">{r.count} accepted quotation{r.count === 1 ? "" : "s"}</p>
          {pct !== null ? (
            <p className={cn("mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium", pct >= 0 ? "bg-success/10 text-success" : "bg-danger/10 text-danger")}>
              {pct >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}{pct >= 0 ? "+" : ""}{pct.toFixed(0)}% vs previous {r.daily.length} days
            </p>
          ) : <p className="mt-2 text-[12px] text-muted-foreground">Nothing accepted in the previous {r.daily.length} days to compare.</p>}
          {r.total.converted && <p className="mt-2 text-[11px] text-muted-foreground">Other currencies converted at today&apos;s ECB rates.</p>}
        </div>
        <div className="flex h-28 items-end gap-[3px]" role="img" aria-label={`Daily revenue, highest ${formatMoney(max, r.base)}`}>
          {r.daily.map((x) => (
            <span key={x.date} title={`${formatDate(x.date, "en", { day: "numeric", month: "short" })}: ${formatMoney(x.value, r.base)}`}
              className={cn("min-w-[3px] flex-1 rounded-t-[3px] transition-[height] duration-500", x.value > 0 ? "bg-primary/80 hover:bg-primary" : "bg-muted")}
              style={{ height: `${Math.max(4, (x.value / max) * 100)}%` }} />
          ))}
        </div>
      </div>
      {r.top.length > 0 && (
        <ul className="divide-y border-t">
          {r.top.map((t) => (
            <li key={t.id}><Link href={`/dashboard/quotes/${t.id}`} className="flex items-center gap-3 px-4 py-2 text-[13px] hover:bg-muted/40">
              <span className="min-w-0 flex-1 truncate">{t.title}{t.customer && <span className="text-muted-foreground"> · {t.customer}</span>}</span>
              <span className="shrink-0 font-medium tabular-nums">{formatMoney(t.amount, t.currency)}</span>
            </Link></li>
          ))}
        </ul>
      )}
      <div className="border-t px-4 py-2 text-end"><Link href="/dashboard/analytics" className="text-xs font-medium text-primary hover:underline">Open analytics →</Link></div>
    </section>
  );
}

// ── Payments ─────────────────────────────────────────────────────────
function PaymentsBlock({ block, onRetry }: { block: Extract<Block, { type: "payments" }>; onRetry: () => void }) {
  const d = block.data;
  return (
    <section className={card} aria-label="Unpaid payments">
      <div className={head}><h3 className={title}><CreditCard className="size-4 text-muted-foreground" /> Unpaid payments</h3><Freshness snapshot={block.snapshot} onRefresh={onRetry} /></div>
      {d.state === "loading" ? <Skeleton /> : d.state === "error" ? <Failed error={d.error} /> : !d.data.ready ? (
        <p className="px-4 py-5 text-[13px] text-muted-foreground">Payment schedules aren&apos;t set up yet. Add one from a quotation&apos;s <b>Booking &amp; payments</b> card.</p>
      ) : d.data.rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Nothing is waiting to be paid. 🎉</p>
      ) : (
        <ul className="divide-y">
          {d.data.rows.map((p) => (
            <li key={p.id}>
              <Link href={p.quote ? `/dashboard/quotes/${p.quote.id}` : "/dashboard/quotes"} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", p.overdue ? "bg-danger/10 text-danger" : "bg-muted text-foreground/70")}><CalendarClock className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{p.quote?.title ?? "Quotation"} · {p.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[p.quote?.customer, p.due_date ? `${p.overdue ? "Overdue since" : "Due"} ${formatDate(p.due_date, "en", { day: "numeric", month: "short" })}` : "No due date"].filter(Boolean).join(" · ")}</span>
                </span>
                <span className={cn("shrink-0 text-[13px] font-semibold tabular-nums", p.overdue && "text-danger")}>{formatMoney(p.amount, p.currency)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t px-4 py-2 text-[11.5px] text-muted-foreground">Marking payments as paid stays on each quotation — nothing changes from here.</p>
    </section>
  );
}

function ContinueBlock({ block, onRetry }: { block: Extract<Block, { type: "continue" }>; onRetry: () => void }) {
  const d = block.data;
  if (d.state === "loading") return <section className={card}><Skeleton rows={1} /></section>;
  if (d.state === "error") return <section className={card}><Failed error={d.error} /></section>;
  if (!d.data) return <section className={cn(card, "px-4 py-4 text-[13px] text-muted-foreground")}>No drafts in progress — every quotation has been sent. <Link href="/dashboard/quotes/new" className="font-medium text-primary hover:underline">Start a new one</Link>.</section>;
  const q = d.data;
  return (
    <section className={cn(card, "flex flex-col gap-3 p-4 sm:flex-row sm:items-center")}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><FilePen className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[14px] font-semibold">{q.title}</p>
        <p className="truncate text-[12.5px] text-muted-foreground">{q.subtitle}</p>
        {q.missing.length > 0 && <p className="mt-0.5 text-[12px] text-amber-700 dark:text-amber-400">Still missing: {q.missing.join(", ")}</p>}
      </div>
      {block.snapshot && <Freshness snapshot={block.snapshot} onRefresh={onRetry} />}
      <Button asChild><Link href={`/dashboard/quotes/${q.id}`}>Resume <ArrowRight className="size-4" /></Link></Button>
    </section>
  );
}

// ── AI confirmation (credits) ────────────────────────────────────────
function ConfirmBlock({ block, at, h }: { block: Extract<Block, { type: "confirm" }>; at: PreviewTarget; h: BlockHandlers }) {
  const [remember, setRemember] = useState(true);
  const s = block.suggestion;
  const left = Math.max(0, h.ai.limit - h.ai.used);
  if (block.resolved === "no") return <p className="text-[13px] text-muted-foreground">Cancelled — no AI request used.</p>;
  if (block.resolved === "yes") return null;
  const what = block.purpose?.startsWith("regen:") ? "Smart Import reads the document again for this one service. The other services stay as they are."
    : s.intent.kind === "ai_import" ? "Smart Import reads the documents and shows each service for you to check, edit and approve. Nothing is added to a quotation until you choose."
    : s.intent.kind === "ai_quote" ? "TripQuote AI drafts the trip, services and itinerary. Prices are never invented and nothing is saved until you choose to."
      : s.intent.kind === "ai_itinerary" ? "TripQuote AI drafts a day-by-day plan you can edit and insert into a quotation."
        : "TripQuote AI answers using your workspace data. It can't change or send anything on its own.";
  return (
    <section className={cn(card, "p-4")} aria-label="Confirm AI request">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] text-[#7c6cf0]"><Sparkles className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{s.label}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{what}</p>
          {h.ai.available
            ? <p className="mt-2 text-xs"><b className="font-medium">Uses 1 AI request.</b>{h.ai.limit > 0 && <span className="text-muted-foreground"> {left.toLocaleString()} of {h.ai.limit.toLocaleString()} left this month.</span>}</p>
            : <p className="mt-2 text-xs text-danger">{h.ai.reason ?? "TripQuote AI isn't available for this workspace."}</p>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {h.ai.available && <label className="me-auto flex items-center gap-2 text-[12px] text-muted-foreground"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[var(--primary)]" /> Don&apos;t ask again in this chat</label>}
        {block.alternatives[0] && <Button size="sm" variant="ghost" onClick={() => h.onConfirm(at, false, false, block.alternatives[0])} className="text-muted-foreground">{block.alternatives[0].label} · free</Button>}
        <Button size="sm" variant="outline" onClick={() => h.onConfirm(at, false, false)}>Cancel</Button>
        {h.ai.available ? <Button size="sm" onClick={() => h.onConfirm(at, true, remember)} autoFocus><Sparkles className="size-3.5" /> Continue</Button>
          : h.ai.planAllows && h.ai.canManage ? <Button size="sm" asChild><Link href="/dashboard/ai/settings">AI settings</Link></Button>
            : !h.ai.planAllows ? <Button size="sm" asChild><Link href="/dashboard/billing">See plans</Link></Button> : null}
      </div>
    </section>
  );
}

// ── AI tool results ──────────────────────────────────────────────────
function Working({ label }: { label: string }) {
  const elapsed = useElapsed(true);
  return (
    <div className="flex items-center gap-3 px-4 py-4" role="status">
      <span className="ai-orb" aria-hidden />
      <span className="min-w-0 flex-1 text-[13.5px] text-muted-foreground">{label}</span>
      {elapsed >= 2 && <span className="text-[11.5px] tabular-nums text-muted-foreground/80" aria-hidden>{elapsed}s</span>}
    </div>
  );
}

function QuoteDraftCard({ block, at, h }: { block: Extract<Block, { type: "quote_draft" }>; at: PreviewTarget; h: BlockHandlers }) {
  const d = block.data;
  if (d.state === "loading") return <section className={card}><Working label="Reading the request and structuring the trip…" /></section>;
  if (d.state === "error") return <section className={card}><Failed error={d.error} onRetry={() => h.onRetry(at)} /></section>;
  const q = d.data.draft;
  const travellers = [q.adults ? `${q.adults} adult${q.adults === 1 ? "" : "s"}` : null, q.children ? `${q.children} child${q.children === 1 ? "" : "ren"}` : null].filter(Boolean).join(", ");
  const on = isPreview(h, at);
  return (
    <section className={card} aria-label="Quotation draft">
      <div className={head}>
        <h3 className={title}><FileText className="size-4 text-primary" /><span className="truncate">{q.title || "Quotation draft"}</span></h3>
        <span className="rounded-full bg-[color-mix(in_srgb,#7c6cf0_10%,transparent)] px-2 py-0.5 text-[10.5px] font-semibold text-[#6d5ce6] dark:text-[#b3a8ff]">AI draft</span>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
          {q.destination && <span className="flex items-center gap-1.5"><MapPin className="size-3.5" />{q.destination}</span>}
          {(q.start_date || q.nights) && <span className="flex items-center gap-1.5"><CalendarDays className="size-3.5" />{q.start_date ? `${formatDate(q.start_date, "en", { day: "numeric", month: "short" })}${q.end_date ? ` – ${formatDate(q.end_date, "en", { day: "numeric", month: "short", year: "numeric" })}` : ""}` : `${q.nights} nights`}</span>}
          {travellers && <span className="flex items-center gap-1.5"><Users className="size-3.5" />{travellers}</span>}
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {q.services.slice(0, 6).map((s, i) => {
            const C = CATEGORIES[s.category];
            return <li key={i} className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[12.5px]"><C.icon className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{s.title}</span></li>;
          })}
        </ul>
        {q.services.length > 6 && <p className="text-[12px] text-muted-foreground">+ {q.services.length - 6} more services</p>}
        {q.missing.length > 0 && <p className="flex items-start gap-1.5 text-[12.5px] text-amber-700 dark:text-amber-400"><HelpCircle className="mt-0.5 size-3.5 shrink-0" />{q.missing.length} question{q.missing.length === 1 ? "" : "s"} to ask the customer — listed in the review.</p>}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" onClick={() => h.onPreview(at)} variant={on ? "secondary" : "default"}><PanelRight className="size-3.5" /> {on ? "Open in preview" : "Review & edit"}</Button>
          <span className="text-[11.5px] text-muted-foreground">Prices are added by you · nothing is saved yet</span>
        </div>
      </div>
    </section>
  );
}

function ItineraryCard({ block, at, h }: { block: Extract<Block, { type: "itinerary" }>; at: PreviewTarget; h: BlockHandlers }) {
  const [dest, setDest] = useState(block.brief.destination);
  const [days, setDays] = useState(String(block.brief.days ?? 7));
  const d = block.data;
  if (d.state === "needs_input") {
    return (
      <section className={cn(card, "p-4")}>
        <p className="text-[13.5px] font-medium">Where should the itinerary go?</p>
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (dest.trim().length >= 2) h.onItinerary(at, { ...block.brief, destination: dest.trim(), days: Math.max(1, Math.min(30, Number(days) || 7)) }); }}>
          <Input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="Destination, e.g. Japan" className="h-9 min-w-[180px] flex-1" autoFocus aria-label="Destination" />
          <Input value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" className="h-9 w-20" aria-label="Days" />
          <span className="text-[12.5px] text-muted-foreground">days</span>
          <Button size="sm" type="submit" disabled={dest.trim().length < 2}><Sparkles className="size-3.5" /> Build itinerary</Button>
        </form>
      </section>
    );
  }
  if (d.state === "loading") return <section className={card}><Working label={`Planning ${block.brief.days ? `${block.brief.days} days in ` : ""}${block.brief.destination || "your trip"}…`} /></section>;
  if (d.state === "error") return <section className={card}><Failed error={d.error} onRetry={() => h.onRetry(at)} /></section>;
  const on = isPreview(h, at);
  return (
    <section className={card} aria-label="Itinerary">
      <div className={head}>
        <h3 className={title}><CalendarDays className="size-4 text-primary" />{d.data.length}-day itinerary · {block.brief.destination}</h3>
        <span className="rounded-full bg-[color-mix(in_srgb,#7c6cf0_10%,transparent)] px-2 py-0.5 text-[10.5px] font-semibold text-[#6d5ce6] dark:text-[#b3a8ff]">AI draft</span>
      </div>
      <ol className="relative px-4 py-3">
        <span className="absolute inset-y-4 start-[27px] w-px bg-border" aria-hidden />
        {d.data.slice(0, 8).map((day, i) => (
          <li key={i} className="relative flex gap-3 py-1.5">
            <span className="z-10 grid size-6 shrink-0 place-items-center rounded-full border bg-card text-[11px] font-semibold tabular-nums text-primary">{i + 1}</span>
            <span className="min-w-0 pt-0.5">
              <span className="block truncate text-[13px] font-medium">{day.title}</span>
              {day.location && <span className="block truncate text-[12px] text-muted-foreground">{day.location}</span>}
            </span>
          </li>
        ))}
        {d.data.length > 8 && <li className="ps-9 text-[12px] text-muted-foreground">+ {d.data.length - 8} more days</li>}
      </ol>
      <div className="flex flex-wrap items-center gap-2 border-t px-4 py-2.5">
        <Button size="sm" onClick={() => h.onPreview(at)} variant={on ? "secondary" : "default"}><PanelRight className="size-3.5" /> {on ? "Open in preview" : "Edit & insert"}</Button>
        <span className="text-[11.5px] text-muted-foreground">Check travel times and opening days before sending</span>
      </div>
    </section>
  );
}
