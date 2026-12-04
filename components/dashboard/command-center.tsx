"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight, BedDouble, BellRing, CalendarCheck, ChevronDown, ClipboardCheck, Copy, CreditCard, Gauge, HeartPulse, Info, LogOut, Plane, PlaneLanding,
  PlaneTakeoff, Radar, RotateCcw, Sparkles, Target, TrendingUp, Users,
} from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Writer } from "@/components/ai/writer";
import { formatMoney } from "@/lib/currency";
import { appUrl, cn } from "@/lib/utils";
import type { HealthScore } from "@/lib/analytics/health";
import { OPPORTUNITY_LABEL, RADAR_SOURCES, type Opportunity, type OpportunityKind, type RadarEvent, type RadarKind } from "@/lib/analytics/operations";
import { EmptyState, Pills, WidgetCard } from "./frame";
import { useTween } from "./primitives";
import type { DashboardCan } from "./workspace";

// ── Agency Health Score ─────────────────────────────────────────────
const GRADE: Record<NonNullable<HealthScore["grade"]>, { label: string; ring: string; text: string }> = {
  excellent: { label: "Excellent", ring: "stroke-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
  good: { label: "Good", ring: "stroke-sky-500", text: "text-sky-700 dark:text-sky-400" },
  fair: { label: "Fair", ring: "stroke-amber-500", text: "text-amber-700 dark:text-amber-400" },
  attention: { label: "Needs attention", ring: "stroke-rose-500", text: "text-rose-700 dark:text-rose-400" },
};

function Ring({ score, grade }: { score: number | null; grade: HealthScore["grade"] }) {
  const v = useTween(score ?? 0, 700);
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="relative size-[92px] shrink-0">
      <svg viewBox="0 0 80 80" className="size-full -rotate-90" aria-hidden>
        <circle cx="40" cy="40" r={r} className="fill-none stroke-muted" strokeWidth="7" />
        {score !== null && grade && <circle cx="40" cy="40" r={r} className={cn("fill-none transition-[stroke-dashoffset] duration-700", GRADE[grade].ring)} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        {score === null ? <span className="text-xs text-muted-foreground">Not enough<br />data</span> : <span className="text-[26px] font-semibold tabular-nums leading-none tracking-tight">{Math.round(v)}<span className="block text-[10px] font-normal text-muted-foreground">of 100</span></span>}
      </div>
    </div>
  );
}

export function HealthWidget({ health }: { health: HealthScore }) {
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const weakest = health.factors.filter((f) => f.score !== null).sort((a, b) => a.score! - b.score!)[0];
  return (
    <WidgetCard title="Agency health" icon={HeartPulse} labelledBy="w-health" subtitle="Transparent score from your own records">
      <div className="flex items-center gap-4 px-[var(--pad)] py-3">
        <Ring score={health.score} grade={health.grade} />
        <div className="min-w-0 flex-1">
          {health.score !== null && health.grade ? (
            <>
              <p className={cn("text-sm font-semibold", GRADE[health.grade].text)}>{GRADE[health.grade].label}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Weighted average of {health.factors.filter((f) => f.score !== null).length} measured factors.{weakest && weakest.score! < 70 ? <> Biggest lever: <b className="font-medium text-foreground">{weakest.label.toLowerCase()}</b>.</> : null}</p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">No score yet</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{health.reason} We never show a score that isn&apos;t backed by data.</p>
            </>
          )}
        </div>
      </div>
      <ul className="border-t">
        {(showAll ? health.factors : health.factors.slice(0, 5)).map((f) => {
          const isOpen = open === f.id;
          return (
            <li key={f.id} className="border-b last:border-b-0">
              <button type="button" onClick={() => setOpen(isOpen ? null : f.id)} aria-expanded={isOpen} className="grid w-full grid-cols-[1fr_72px_30px_14px] items-center gap-2 px-[var(--pad)] py-2 text-start hover:bg-muted/40">
                <span className="truncate text-[12.5px]">{f.label} <span className="text-[11px] text-muted-foreground">· {f.weight}%</span></span>
                <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  {f.score !== null && <span className={cn("block h-full rounded-full", f.score >= 70 ? "bg-emerald-500" : f.score >= 45 ? "bg-amber-500" : "bg-rose-500")} style={{ width: `${f.score}%` }} />}
                </span>
                <span className="text-end text-xs font-semibold tabular-nums">{f.score ?? "—"}</span>
                <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", isOpen && "rotate-180")} aria-hidden />
              </button>
              {isOpen && (
                <div className="animate-[tip-in_140ms_ease-out] space-y-1 px-[var(--pad)] pb-2.5 text-xs leading-relaxed text-muted-foreground">
                  <p><b className="font-medium text-foreground">Now:</b> {f.value}</p>
                  <p><b className="font-medium text-foreground">Target:</b> {f.target}</p>
                  <p>{f.explain}</p>
                  {f.missing && <p className="flex items-start gap-1"><Info className="mt-0.5 size-3 shrink-0" />{f.missing}</p>}
                  <Link href={f.improve.href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">{f.improve.label} <ArrowRight className="size-3" /></Link>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {health.factors.length > 5 && <button type="button" onClick={() => setShowAll(!showAll)} className="px-[var(--pad)] py-1.5 text-xs text-muted-foreground hover:text-foreground">{showAll ? "Show less" : "Show all factors"}</button>}
    </WidgetCard>
  );
}

// ── Travel Operations Radar ─────────────────────────────────────────
const RADAR: Record<RadarKind, { icon: LucideIcon; tone: string }> = {
  departure: { icon: PlaneTakeoff, tone: "text-emerald-600 dark:text-emerald-400" },
  return: { icon: PlaneLanding, tone: "text-sky-600 dark:text-sky-400" },
  flight: { icon: Plane, tone: "text-indigo-600 dark:text-indigo-400" },
  check_in: { icon: BedDouble, tone: "text-violet-600 dark:text-violet-400" },
  check_out: { icon: LogOut, tone: "text-violet-600 dark:text-violet-400" },
  unconfirmed: { icon: ClipboardCheck, tone: "text-orange-600 dark:text-orange-400" },
  payment: { icon: CreditCard, tone: "text-rose-600 dark:text-rose-400" },
  follow_up: { icon: BellRing, tone: "text-muted-foreground" },
};

const dayLabel = (iso: string, today: string) => {
  const diff = Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

export function RadarWidget({ events }: { events: RadarEvent[] }) {
  const [filter, setFilter] = useState<"all" | "trips" | "admin">("all");
  const [showSources, setShowSources] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const trips: RadarKind[] = ["departure", "return", "flight", "check_in", "check_out"];
  const list = events.filter((e) => filter === "all" || (filter === "trips" ? trips.includes(e.kind) : !trips.includes(e.kind)));
  const alerts = events.filter((e) => e.alert).length;
  let last = "";
  return (
    <WidgetCard
      title="Operations radar"
      icon={Radar}
      labelledBy="w-radar"
      subtitle={alerts ? `${alerts} need${alerts === 1 ? "s" : ""} attention · next 21 days` : "Next 21 days"}
      actions={<Pills label="Show" value={filter} onChange={setFilter} options={[{ value: "all", label: "All", count: events.length }, { value: "trips", label: "Trips" }, { value: "admin", label: "Tasks" }]} />}
      bodyClassName="scroll-thin max-h-[440px] overflow-y-auto"
      footer={
        <div>
          <button type="button" onClick={() => setShowSources(!showSources)} aria-expanded={showSources} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><Info className="size-3" /> What&apos;s tracked</button>
          {showSources && (
            <ul className="mt-1.5 grid gap-x-4 gap-y-0.5 text-[11px] text-muted-foreground sm:grid-cols-2">
              {RADAR_SOURCES.map((s) => <li key={s.kind}><b className="font-medium text-foreground">{s.label}:</b> {s.source}</li>)}
              <li className="sm:col-span-2">Travel documents aren&apos;t tracked in TripQuote yet, so they don&apos;t appear here.</li>
            </ul>
          )}
        </div>
      }
    >
      {list.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="Nothing on the radar">Departures, check-ins, flights, unconfirmed bookings, payments and reminders for accepted trips appear here.</EmptyState>
      ) : (
        <ol className="py-1">
          {list.map((e) => {
            const m = RADAR[e.kind];
            const head = e.date !== last ? dayLabel(e.date, today) : null;
            last = e.date;
            return (
              <li key={e.id}>
                {head && <p className="sticky top-0 z-[1] bg-card/95 px-[var(--pad)] pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur">{head}</p>}
                <Link href={e.href} className="flex items-start gap-2.5 px-[var(--pad)] py-1.5 hover:bg-muted/40">
                  <m.icon className={cn("mt-0.5 size-3.5 shrink-0", m.tone)} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[12.5px] font-medium", e.alert && "text-orange-700 dark:text-orange-400")}>{e.time && <span className="me-1.5 tabular-nums text-muted-foreground">{e.time}</span>}{e.title}{e.overdue && <span className="ms-1.5 rounded bg-rose-100 px-1 text-[10px] font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300">Overdue</span>}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{e.sub}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </WidgetCard>
  );
}

// ── Opportunity Center ──────────────────────────────────────────────
const OPP: Record<OpportunityKind, { icon: LucideIcon; tone: string }> = {
  negotiating: { icon: Target, tone: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300" },
  returning: { icon: Users, tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" },
  viewed_no_reply: { icon: TrendingUp, tone: "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300" },
  recoverable: { icon: RotateCcw, tone: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300" },
  rebook: { icon: Gauge, tone: "bg-muted text-muted-foreground" },
};

export function OpportunityWidget({ items, currency, can }: { items: Opportunity[]; currency: string; can: DashboardCan }) {
  const [filter, setFilter] = useState<"all" | OpportunityKind>("all");
  const [draft, setDraft] = useState<Opportunity | null>(null);
  const kinds = useMemo(() => [...new Set(items.map((i) => i.kind))], [items]);
  const list = filter === "all" ? items : items.filter((i) => i.kind === filter);
  const total = items.reduce((a, i) => a + (i.base ?? 0), 0);
  return (
    <WidgetCard
      title="Opportunity center"
      icon={Sparkles}
      labelledBy="w-opportunities"
      subtitle={items.length ? `${items.length} opportunit${items.length === 1 ? "y" : "ies"}${total > 0 ? ` · ${formatMoney(total, currency)} in play` : ""}` : undefined}
      actions={kinds.length > 1 ? <Pills label="Type" value={filter} onChange={setFilter} options={[{ value: "all", label: "All" }, ...kinds.map((k) => ({ value: k, label: OPPORTUNITY_LABEL[k], count: items.filter((i) => i.kind === k).length }))]} /> : undefined}
      bodyClassName="scroll-thin max-h-[460px] overflow-y-auto"
      footer={can.ai ? <p className="flex items-center gap-1 text-[11px] text-muted-foreground"><Sparkles className="size-3 text-[#7c6cf0]" /> AI drafts are suggestions — nothing is sent until you copy or send it yourself.</p> : undefined}
    >
      {list.length === 0 ? (
        <EmptyState icon={Sparkles} title="No open opportunities">Viewed quotations without an answer, returning customers, recoverable expired offers and customers back from a trip show up here.</EmptyState>
      ) : (
        <ul>
          {list.map((o) => {
            const m = OPP[o.kind];
            return (
              <li key={o.id} className="flex items-start gap-3 border-b px-[var(--pad)] py-2.5 last:border-b-0">
                <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg", m.tone)} title={OPPORTUNITY_LABEL[o.kind]}><m.icon className="size-3.5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-[13px] font-medium"><span className="truncate">{o.title}</span>{o.value && <span className="shrink-0 tabular-nums text-muted-foreground">{formatMoney(o.value.amount, o.value.currency)}</span>}</p>
                  <p className="text-xs leading-snug text-muted-foreground">{o.reason}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {can.ai && o.draft && (
                    <button type="button" onClick={() => setDraft(o)} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium text-[#6d5ce8] hover:bg-[#7c6cf0]/10 dark:text-[#a99cff]" title="Draft a message with AI — you review it before sending">
                      <Sparkles className="size-3" /> Draft
                    </button>
                  )}
                  {!can.ai && o.quote && (
                    <button type="button" onClick={async () => { await navigator.clipboard.writeText(appUrl(`/q/${o.quote!.publicToken}`)); toast.success("Customer link copied"); }} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" title="Copy customer link" aria-label="Copy customer link"><Copy className="size-3.5" /></button>
                  )}
                  <Link href={o.action.href} className="inline-flex h-7 items-center gap-1 rounded-md bg-foreground px-2.5 text-xs font-medium text-background hover:bg-foreground/85">{o.action.label} <ArrowRight className="size-3" /></Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={!!draft} onClose={() => setDraft(null)} title={draft ? `Draft for ${draft.customer ?? "the customer"}` : ""} description="Review and edit the AI draft. Nothing is sent automatically — copy it or open WhatsApp when you're happy with it." wide>
        {draft && <Writer key={draft.id} quoteId={draft.kind === "rebook" ? null : draft.quote?.id ?? null} customerId={draft.kind === "rebook" ? draft.customerId : null} defaultKind={draft.draft ?? "follow_up"} kinds={["follow_up", "customer_message", "whatsapp", "email"]} compact autoStart />}
      </Dialog>
    </WidgetCard>
  );
}
