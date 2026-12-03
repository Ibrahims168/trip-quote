"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUp, BarChart3, BedDouble, CircleCheck, House, Package, Paperclip, ScanLine, CalendarDays, Car, Check, CheckCircle2, ClipboardPaste, Copy, Eye, FileText, LayoutDashboard, Library, Lightbulb, Link2, Loader2, Lock, Mail,
  MessageCircle, Monitor, Plane, Plus, Puzzle, Search, Send, Smartphone, Sparkles, Ticket, TrendingUp, UserPlus, Users, Wand2,
} from "lucide-react";
import { ChoiceChips } from "@/components/ui/choice";
import { StatusBadge } from "@/components/app/bits";
import { LogoMark } from "@/components/logo";
import { PublicQuoteView } from "@/components/quote/public-quote-view";
import { addDays } from "@/lib/trip-profile";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { AI_DAYS, DEMO_CUSTOMERS, DEMO_DASHBOARD, DEMO_LINES, PASTE_FIELDS, SUPPLIER_MESSAGE, THAILAND, demoQuote, demoStartDate, demoTotals, type DemoLine } from "./demo-data";
export { AI_DAYS, PASTE_FIELDS, demoTotals };

/* ────────────────────────────────────────────────────────────────────
 * Product screens for the marketing demos, rendered on a fixed 1200×750
 * stage. They mirror the real application's layout and labels, use the
 * real pricing engine and customer page, and run on fictional data only.
 * ──────────────────────────────────────────────────────────────────── */

export interface DemoState {
  screen: "home" | "dashboard" | "builder" | "preview";
  // builder
  tab: "details" | "itinerary" | "services";
  custOpen: boolean;
  custQuery: string;
  customer: string | null;
  dest: string;
  nights: number | null;
  travelers: "solo" | "couple" | "family" | "group" | null;
  pasteOpen: boolean;
  pasteText: string;
  pasteRows: number;
  pasteDone: boolean;
  ai: "idle" | "thinking" | "done";
  aiDays: number;
  lines: number;
  addOpen: boolean;
  markup: number | null;
  generating: "idle" | "working" | "done";
  // preview & share
  device: "desktop" | "mobile";
  custScroll: number;
  share: "closed" | "open" | "whatsapp" | "sent";
  // dashboard tracking: 0 = not created, 1 = shared, 2 = opened, 3 = opened again, 4 = accepted
  track: number;
  toast: boolean;
}

export const BASE_STATE: DemoState = {
  screen: "home", tab: "details", custOpen: false, custQuery: "", customer: null, dest: "", nights: null, travelers: null,
  pasteOpen: false, pasteText: "", pasteRows: 0, pasteDone: false, ai: "idle", aiDays: 0, lines: 0, addOpen: false, markup: null,
  generating: "idle", device: "desktop", custScroll: 0, share: "closed", track: 0, toast: false,
};

const START = demoStartDate();
const usd = (n: number) => formatMoney(n, "USD").replace(/\.00$/, "");
const noop = () => {};
const AI = "#7c6cf0";



const CAT_ICON: Record<DemoLine["category"], LucideIcon> = { hotel: BedDouble, transfer: Car, flight: Plane, activity: Ticket };


// ── Shared app chrome (mirrors the real sidebar) ────────────────────
const NAV: { group: string; items: { k: string; label: string; icon: LucideIcon }[] }[] = [
  { group: "Workspace", items: [{ k: "home", label: "Home", icon: House }, { k: "overview", label: "Overview", icon: LayoutDashboard }, { k: "quotes", label: "Quotations", icon: FileText }, { k: "customers", label: "Customers", icon: Users }, { k: "library", label: "Packages & library", icon: Library }, { k: "calendar", label: "Calendar", icon: CalendarDays }] },
  { group: "Tools", items: [{ k: "ai", label: "AI Assistant", icon: Sparkles }] },
  { group: "Business", items: [{ k: "analytics", label: "Analytics", icon: BarChart3 }, { k: "extensions", label: "Marketplace", icon: Puzzle }] },
];

export function AppShell({ active, children }: { active: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full bg-background text-foreground">
      <aside className="flex w-[200px] shrink-0 flex-col border-e bg-sidebar px-3 py-3">
        <div className="mb-3 flex items-center gap-2 px-1 text-[15px] font-semibold"><LogoMark className="size-6" /> Trip<span className="-ms-2 text-primary">Quote</span></div>
        <div className="mb-3 flex h-8 items-center gap-2 rounded-md border bg-card px-2.5 text-[12px] text-muted-foreground"><Search className="size-3.5" /> Search <kbd className="ms-auto rounded border bg-muted px-1 text-[9px]">Ctrl K</kbd></div>
        {NAV.map((g) => (
          <div key={g.group} className="mb-3">
            <p className="mb-1 px-2.5 text-[10px] font-medium tracking-wide text-muted-foreground/80 uppercase">{g.group}</p>
            <div className="space-y-px">
              {g.items.map((n) => (
                <div key={n.k} className={cn("flex h-[30px] items-center gap-2.5 rounded-md px-2.5 text-[12.5px]", active === n.k ? "bg-card font-medium shadow-[0_0_0_1px_var(--border)]" : "text-muted-foreground")}>
                  <n.icon className={cn("size-3.5", active === n.k && (n.k === "ai" ? "text-[#7c6cf0]" : "text-primary"))} /> {n.label}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div className="mt-auto flex items-center gap-2 rounded-md p-1.5">
          <span className="grid size-7 place-items-center rounded-full bg-foreground text-[10px] font-semibold text-background">SR</span>
          <div className="text-[11.5px] leading-tight"><p className="font-medium">Lumen Travel Co.</p><p className="text-muted-foreground">Business plan</p></div>
        </div>
      </aside>
      <div className="relative min-w-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}

/** Counts up/down to a new value so price changes are visible. */
export function AnimatedMoney({ value, currency = "USD" }: { value: number | null; currency?: string }) {
  const [shown, setShown] = useState(value ?? 0);
  const from = useRef(shown);
  useEffect(() => {
    if (value === null) return;
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 600);
      const v = a + (value - a) * (1 - Math.pow(1 - p, 3));
      setShown(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  if (value === null) return <span className="text-muted-foreground">—</span>;
  return <>{formatMoney(Math.round(shown), currency)}</>;
}

// ── Home: the calm first screen after sign-in ──────────────────────
export function HomeScreen() {
  const recent = DEMO_DASHBOARD.slice(1, 4);
  return (
    <AppShell active="home">
      <div className="mx-auto max-w-[760px] px-7 pt-10">
        <div className="text-center">
          <p className="text-[24px] font-semibold tracking-tight">Good morning, Sophie</p>
          <p className="mt-1 text-[13.5px] text-muted-foreground">What would you like to do today?</p>
        </div>
        <div className="mt-5 rounded-2xl border bg-card shadow-[0_12px_32px_-16px_rgba(15,17,23,0.18)]">
          <p className="px-4 pt-3.5 pb-2 text-[13.5px] text-muted-foreground/80">Create a trip, ask a question, or paste a supplier offer...</p>
          <div className="flex items-center px-2 pb-2"><span className="grid size-7 place-items-center text-muted-foreground"><Paperclip className="size-3.5" /></span><span className="ms-auto grid size-7 place-items-center rounded-lg bg-muted text-muted-foreground"><ArrowUp className="size-3.5" /></span></div>
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {([["new", "Create quotation", Plus], [null, "Smart Import", ScanLine], [null, "Use saved package", Package], [null, "Add customer", UserPlus]] as const).map(([k, l, I]) => (
            <span key={l} data-demo={k ?? undefined} className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card ps-1.5 pe-3 text-[12px] font-medium"><span className="grid size-5 place-items-center rounded-full bg-muted"><I className="size-3" /></span>{l}</span>
          ))}
        </div>
        <div className="mt-7 grid grid-cols-[1fr_230px] gap-4">
          <div>
            <p className="mb-1.5 text-[12px] font-semibold">Continue where you left off</p>
            <div className="divide-y rounded-xl border bg-card">
              {recent.map((q) => (
                <div key={q.ref} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-[10px] font-semibold text-primary">{q.title.slice(0, 2).toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-[12.5px] font-medium">{q.title}</p><p className="truncate text-[11px] text-muted-foreground">{q.ref} · {q.customer}</p></div>
                  <StatusBadge status={q.status} />
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[12px] font-semibold">Today at a glance</p>
            <div className="flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5"><CircleCheck className="size-4 text-success" /><div><p className="text-[12px] font-medium">You&apos;re all caught up</p><p className="text-[10.5px] text-muted-foreground">Nothing needs you today.</p></div></div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

// ── Dashboard (Overview): tracking ─────────────────────────────────
const TRACK_EVENTS: { at: number; icon: LucideIcon; tone: string; text: string; when: string }[] = [
  { at: 1, icon: MessageCircle, tone: "text-[#25D366]", text: "Shared with Emma on WhatsApp", when: "09:42" },
  { at: 2, icon: Eye, tone: "text-violet-500", text: "Emma opened the proposal", when: "09:51" },
  { at: 3, icon: Eye, tone: "text-violet-500", text: "Opened again · 2 views", when: "13:05" },
  { at: 4, icon: CheckCircle2, tone: "text-emerald-500", text: "Emma accepted the quotation", when: "13:12" },
];

export function DashboardScreen({ s }: { s: DemoState }) {
  const total = demoTotals({ lines: DEMO_LINES.length, markup: 20 }).price!;
  const status: "accepted" | "viewed" | "sent" = s.track >= 4 ? "accepted" : s.track >= 2 ? "viewed" : "sent";
  const rows = s.track > 0 ? DEMO_DASHBOARD.map((q, i) => (i === 0 ? { ...q, status } : q)) : DEMO_DASHBOARD.slice(1);
  const won = s.track >= 4;
  return (
    <AppShell active="overview">
      <div className="px-7 py-5">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground">Monday</p>
            <p className="text-[22px] font-semibold tracking-tight">Good morning, Sophie</p>
            <p className="text-[12.5px] text-muted-foreground">{won ? "Emma accepted her quotation." : s.track > 0 ? "Emma's proposal is out — tracking is on." : "3 quotations need your attention."}</p>
          </div>
          <span data-demo="new" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-[13px] font-medium text-white shadow-sm"><Plus className="size-3.5" /> New quotation</span>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-px overflow-hidden rounded-xl border bg-border">
          {([
            ["Open pipeline", usd(won ? 6800 : 6800 + (s.track > 0 ? total : 0)), s.track > 0 && !won ? "3 awaiting a reply" : "2 awaiting a reply"],
            ["Won · 30 days", usd(6240 + (won ? total : 0)), won ? "2 accepted" : "1 accepted"],
            ["Win rate · 90 days", won ? "67%" : "60%", won ? "of 6 decided" : "of 5 decided"],
            ["Profit · 30 days", usd(1040 + (won ? total - DEMO_LINES.reduce((t, l) => t + l.cost * l.qty, 0) : 0)), "Private to your agency"],
          ] as const).map(([l, v, sub]) => (
            <div key={l} className="bg-card p-4">
              <p className="text-[11.5px] text-muted-foreground">{l}</p>
              <p className="mt-1.5 text-[21px] font-semibold tracking-tight tabular-nums">{v}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">{sub}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-[1fr_300px] gap-4">
          <div className="rounded-xl border bg-card">
            <div className="flex items-center justify-between border-b px-5 py-3"><p className="text-[13.5px] font-semibold">Recent quotations</p><p className="text-[11.5px] text-muted-foreground">All · Drafts · Awaiting reply · Won</p></div>
            {rows.map((q, i) => {
              const mine = s.track > 0 && i === 0;
              return (
                <div key={q.ref} data-demo={mine ? "row-mine" : undefined} className={cn("flex items-center gap-4 border-b px-5 py-3 transition-colors duration-700 last:border-0", mine && "animate-[fade-up_400ms_ease-out]", mine && won && "bg-emerald-50/70 dark:bg-emerald-950/20")}>
                  <div className="min-w-0 flex-1"><p className="text-[13px] font-medium">{q.title}</p><p className="text-[11.5px] text-muted-foreground">{q.ref} · {q.customer}</p></div>
                  {mine && s.track >= 2 && <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Eye className="size-3" />{s.track >= 3 ? 2 : 1}</span>}
                  <span key={q.status} className={cn(mine && "animate-[demo-pop_400ms_cubic-bezier(0.2,0.7,0.2,1.4)]")}><StatusBadge status={q.status} /></span>
                  <p className="w-20 text-right text-[13px] font-medium tabular-nums">{usd(q.total)}</p>
                </div>
              );
            })}
          </div>
          {s.track > 0 ? (
            <div className="rounded-xl border bg-card">
              <div className="border-b px-4 py-3"><p className="text-[13px] font-semibold">Activity · Q-2048</p><p className="text-[11px] text-muted-foreground">Quotation Activity Tracking</p></div>
              <ol className="relative mx-4 my-3 space-y-3 border-s ps-4">
                {TRACK_EVENTS.filter((e) => e.at <= s.track).map((e) => (
                  <li key={e.text} className="relative animate-[fade-up_350ms_ease-out]">
                    <span className="absolute -start-[23px] top-0.5 grid size-3.5 place-items-center rounded-full border-2 border-card bg-primary/70" />
                    <p className="flex items-center gap-1.5 text-[12px] font-medium"><e.icon className={cn("size-3.5", e.tone)} />{e.text}</p>
                    <p className="text-[10.5px] text-muted-foreground">Today · {e.when}</p>
                  </li>
                ))}
              </ol>
              {s.track === 3 && (
                <div className="mx-4 mb-3 animate-[fade-up_350ms_ease-out] rounded-lg border border-amber-500/30 bg-amber-500/[0.07] p-2.5">
                  <p className="flex items-center gap-1.5 text-[11.5px] font-semibold"><Lightbulb className="size-3.5 text-amber-500" /> Smart follow-up</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Viewed twice, no reply yet. A ready-made message is waiting.</p>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border bg-card">
              <div className="border-b px-4 py-3"><p className="flex items-center gap-1.5 text-[13px] font-semibold"><Lightbulb className="size-3.5 text-amber-500" /> Daily briefing</p><p className="text-[11px] text-muted-foreground">From your data · no AI credits used</p></div>
              {[["Bali Honeymoon viewed 3 times — no reply yet", "Follow up"], ["Paris Long Weekend expires in 2 days", "Extend"], ["New enquiry: Emma Clarke · Thailand", "Quote"]].map(([t, a]) => (
                <div key={t} className="flex items-start gap-2 border-b px-4 py-2.5 last:border-0"><TrendingUp className="mt-0.5 size-3.5 shrink-0 text-sky-500" /><p className="flex-1 text-[12px] leading-snug">{t}</p><span className="text-[11px] font-medium text-primary">{a}</span></div>
              ))}
            </div>
          )}
        </div>
      </div>
      {s.toast && (
        <div className="absolute top-5 right-5 flex w-[300px] animate-[demo-toast_400ms_cubic-bezier(0.2,0.7,0.2,1)] items-start gap-3 rounded-xl border bg-card p-3.5 shadow-xl">
          <CheckCircle2 className="mt-0.5 size-5 text-success" />
          <div><p className="text-[13px] font-semibold">Quotation accepted</p><p className="text-[11.5px] text-muted-foreground">Emma Clarke · Thailand Luxury Escape · {usd(total)}</p></div>
        </div>
      )}
    </AppShell>
  );
}

// ── Quotation builder ───────────────────────────────────────────────
function Block({ title, children, k, aside }: { title: string; children: React.ReactNode; k?: string; aside?: React.ReactNode }) {
  return (
    <div data-demo={k} className="rounded-xl border bg-card px-4 py-3">
      <div className="mb-2 flex items-center justify-between"><p className="text-[13px] font-semibold tracking-tight">{title}</p>{aside}</div>
      {children}
    </div>
  );
}

function Field({ k, value, placeholder, active, icon: Icon }: { k?: string; value: string; placeholder: string; active?: boolean; icon?: LucideIcon }) {
  return (
    <div data-demo={k} className={cn("flex h-9 items-center gap-2 rounded-md border bg-background px-3 text-[13px] transition-shadow", active && "border-primary/60 shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_12%,transparent)]")}>
      {Icon && <Icon className="size-3.5 text-muted-foreground" />}
      {value || <span className="text-muted-foreground">{placeholder}</span>}
      {active && <span className="ms-px h-4 w-px animate-[caret-blink_1s_steps(1)_infinite] bg-foreground" />}
    </div>
  );
}

function DetailsTab({ s }: { s: DemoState }) {
  const end = s.nights ? addDays(START, s.nights) : null;
  const matches = DEMO_CUSTOMERS.filter((c) => c.name.toLowerCase().startsWith(s.custQuery.toLowerCase()));
  return (
    <div className="space-y-3">
      <Block title="Customer">
        <div className="relative">
          {s.customer ? (
            <div data-demo="cust" className="flex h-11 items-center gap-2.5 rounded-md border bg-background px-3">
              <span className="grid size-7 place-items-center rounded-full bg-primary/12 text-[10.5px] font-semibold text-primary">EC</span>
              <div className="leading-tight"><p className="text-[13px] font-medium">{s.customer}</p><p className="text-[11px] text-muted-foreground">{DEMO_CUSTOMERS[0]!.meta}</p></div>
              <Check className="ms-auto size-4 text-success" />
            </div>
          ) : (
            <Field k="cust" value={s.custQuery} placeholder="Search customers or add a new one" active={s.custOpen} icon={Search} />
          )}
          {s.custOpen && (
            <div className="absolute inset-x-0 top-[42px] z-20 animate-[dialog-in_160ms_ease-out] rounded-lg border bg-card p-1 shadow-xl">
              {matches.map((c, i) => (
                <div key={c.name} data-demo={`cust-${i}`} className={cn("flex items-center gap-2.5 rounded-md px-2.5 py-2", i === 0 && "bg-muted")}>
                  <span className="grid size-6 place-items-center rounded-full bg-muted text-[10px] font-semibold">{c.initials}</span>
                  <div className="leading-tight"><p className="text-[12.5px] font-medium">{c.name}</p><p className="text-[10.5px] text-muted-foreground">{c.meta}</p></div>
                </div>
              ))}
              <div className="mt-1 flex items-center gap-2 border-t px-2.5 py-2 text-[12px] text-primary"><UserPlus className="size-3.5" /> Add “{s.custQuery || "new customer"}” as a new customer</div>
            </div>
          )}
        </div>
      </Block>
      <Block title="Where & when">
        <div className="grid grid-cols-[1fr_170px] gap-3">
          <Field k="dest" value={s.dest} placeholder="Destination" active={!!s.dest && !s.nights} />
          <Field value={formatDate(START, "en", { day: "numeric", month: "short", year: "numeric" })} placeholder="" icon={CalendarDays} />
        </div>
        <div data-demo="nights" className="mt-2.5"><ChoiceChips size="sm" label="Duration" value={s.nights ? String(s.nights) : null} onChange={noop} options={[3, 5, 7, 10, 14].map((n) => ({ value: String(n), label: `${n} nights` }))} /></div>
        <p className="mt-2 text-[11.5px] text-muted-foreground">{end ? <>Check-out <b className="font-medium text-foreground">{formatDate(end, "en", { weekday: "short", day: "numeric", month: "short" })}</b> · {s.nights! + 1} days, calculated automatically</> : "Pick a duration to calculate check-out"}</p>
      </Block>
      <Block title="Who's travelling">
        <div data-demo="travelers"><ChoiceChips size="sm" label="Travelers" value={s.travelers} onChange={noop} options={[{ value: "solo", label: "Solo" }, { value: "couple", label: "Couple" }, { value: "family", label: "Family" }, { value: "group", label: "Group" }]} /></div>
        {s.travelers === "couple" && <p className="mt-2 text-[11.5px] text-muted-foreground">2 adults · Suggested: <b className="font-medium text-foreground">1 double room</b></p>}
      </Block>
      {s.pasteDone && (
        <div className="flex animate-[fade-up_300ms_ease-out] items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-2 text-[12px]">
          <ClipboardPaste className="size-3.5 text-emerald-600" /> Hotel and transfers imported from the supplier message · 8 fields confirmed
        </div>
      )}
    </div>
  );
}

function ItineraryTab({ s }: { s: DemoState }) {
  return (
    <div className="space-y-3">
      <Block title={`Itinerary · ${s.nights ? s.nights + 1 : 8} days`} aside={
        <span data-demo="ai-btn" className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium text-white shadow-sm" style={{ background: AI }}><Sparkles className="size-3.5" /> Organize with AI</span>
      }>
        <div className="rounded-lg border bg-muted/40 p-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Agent notes:</span> first time in Thailand, love food and temples, one day trip outside Bangkok, relaxed last two days.
        </div>
        {s.ai === "thinking" && (
          <div className="mt-3 space-y-2">
            <p className="flex items-center gap-2 text-[12px]" style={{ color: AI }}><Loader2 className="size-3.5 animate-spin" /> Reading dates, hotel, supplier confirmation and notes…</p>
            {[0.9, 0.75, 0.82].map((w, i) => <div key={i} className="h-9 animate-pulse rounded-md bg-muted" style={{ width: `${w * 100}%` }} />)}
          </div>
        )}
        {s.ai === "done" && (
          <div className="mt-3 space-y-1.5">
            {AI_DAYS.slice(0, s.aiDays).map(([t, loc], i) => (
              <div key={t} className="flex animate-[fade-up_280ms_ease-out] items-center gap-3 rounded-md border bg-background px-3 py-1.5">
                <span className="w-11 shrink-0 rounded bg-primary-soft px-1.5 py-0.5 text-center text-[10px] font-semibold text-primary">Day {i + 1}</span>
                <span className="flex-1 text-[12.5px] font-medium">{t}</span>
                <span className="text-[11px] text-muted-foreground">{loc}</span>
              </div>
            ))}
          </div>
        )}
        {s.ai === "idle" && <p className="mt-3 text-center text-[12px] text-muted-foreground">No days yet. Write them yourself, start from a saved package, or let AI draft them.</p>}
      </Block>
      {s.ai === "done" && s.aiDays >= AI_DAYS.length && (
        <p className="flex animate-[fade-up_300ms_ease-out] items-center gap-2 text-[11.5px] text-muted-foreground"><Sparkles className="size-3.5" style={{ color: AI }} /> AI draft · review and edit before sending. No prices were invented.</p>
      )}
    </div>
  );
}

function ServicesTab({ s }: { s: DemoState }) {
  const t = demoTotals(s);
  return (
    <div className="space-y-3">
      <Block title="Services" aside={<span data-demo="add" className={cn("inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 text-[12.5px] font-medium", s.addOpen && "border-primary text-primary")}><Plus className="size-3.5" /> Add service</span>}>
        <div className="relative space-y-1.5">
          {DEMO_LINES.slice(0, s.lines).map((l, i) => {
            const Icon = CAT_ICON[l.category];
            return (
              <div key={l.title} className={cn("flex items-center gap-3 rounded-lg border bg-background px-3 py-2", i >= 2 && "animate-[fade-up_300ms_ease-out]")}>
                <span className="grid size-7 place-items-center rounded-md bg-muted text-muted-foreground"><Icon className="size-3.5" /></span>
                <div className="min-w-0 flex-1"><p className="truncate text-[12.5px] font-medium">{l.title}</p><p className="text-[10.5px] text-muted-foreground capitalize">{l.category}{l.qty > 1 ? ` · ${l.qty} travelers` : ""}</p></div>
                <span className="flex items-center gap-1 text-[11.5px] text-muted-foreground tabular-nums"><Lock className="size-3" />{usd(l.cost * l.qty)}</span>
              </div>
            );
          })}
          {s.addOpen && (
            <div className="absolute end-0 -top-1 z-20 w-[280px] animate-[dialog-in_160ms_ease-out] rounded-lg border bg-card p-1 shadow-xl">
              <p className="px-2.5 pt-1.5 pb-1 text-[10.5px] font-medium text-muted-foreground uppercase">From your library</p>
              {DEMO_LINES.slice(2).map((l) => {
                const Icon = CAT_ICON[l.category];
                return <div key={l.title} data-demo={`add-${l.category}`} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-[12px]"><Icon className="size-3.5 text-muted-foreground" />{l.title}</div>;
              })}
            </div>
          )}
        </div>
      </Block>
      <Block title="Pricing" k="pricing" aside={<span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="size-3" /> Costs and profit are private</span>}>
        <div className="grid grid-cols-3 gap-3 text-[12px]">
          <div className="rounded-lg bg-muted/60 p-2.5"><p className="text-muted-foreground">Supplier cost</p><p className="mt-0.5 text-[15px] font-semibold tabular-nums"><AnimatedMoney value={t.cost || null} /></p></div>
          <div className="rounded-lg bg-muted/60 p-2.5"><p className="text-muted-foreground">Selling price</p><p className="mt-0.5 text-[15px] font-semibold tabular-nums"><AnimatedMoney value={t.price} /></p></div>
          <div className="rounded-lg bg-emerald-500/[0.08] p-2.5"><p className="text-muted-foreground">Profit · margin</p><p className="mt-0.5 text-[15px] font-semibold text-success tabular-nums"><AnimatedMoney value={t.profit} />{t.margin !== null && <span className="ms-1 text-[11px] font-medium">{t.margin.toFixed(1)}%</span>}</p></div>
        </div>
        <div data-demo="markup" className="mt-2.5 flex items-center gap-2">
          <span className="text-[11.5px] text-muted-foreground">Markup</span>
          <ChoiceChips size="sm" label="Markup" value={s.markup !== null ? String(s.markup) : null} onChange={noop} options={[10, 15, 20, 25].map((m) => ({ value: String(m), label: `${m}%` }))} />
        </div>
      </Block>
    </div>
  );
}

export function BuilderScreen({ s }: { s: DemoState }) {
  const t = demoTotals(s);
  const end = s.nights ? addDays(START, s.nights) : null;
  const tabs: [DemoState["tab"], string][] = [["details", "Trip details"], ["itinerary", "Itinerary"], ["services", "Services & pricing"]];
  return (
    <AppShell active="quotes">
      <div className="flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between border-b px-6">
          <div><p className="text-[11px] text-muted-foreground">Quotations / New</p><p className="text-[15px] font-semibold tracking-tight">{s.dest ? "Thailand Luxury Escape" : "New quotation"}</p></div>
          <div className="flex items-center gap-1.5">
            <span className="me-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Check className="size-3 text-success" /> Autosaved</span>
            <span data-demo="paste-btn" className={cn("inline-flex h-8 items-center gap-1.5 rounded-md border bg-card px-3 text-[12.5px] font-medium", s.pasteOpen && "border-primary text-primary")}><ClipboardPaste className="size-3.5" /> Smart Paste</span>
          </div>
        </div>
        <div className="flex border-b px-6">
          {tabs.map(([k, l]) => <span key={k} data-demo={`tab-${k}`} className={cn("-mb-px border-b-2 px-3 py-2.5 text-[12.5px] transition-colors", s.tab === k ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground")}>{l}</span>)}
        </div>
        <div className="flex min-h-0 flex-1 gap-5 px-6 pt-4">
          <div className="relative min-w-0 flex-1">
            <div key={s.tab} className="animate-[fade-up_250ms_ease-out]">
              {s.tab === "details" ? <DetailsTab s={s} /> : s.tab === "itinerary" ? <ItineraryTab s={s} /> : <ServicesTab s={s} />}
            </div>

            {/* Smart Paste panel */}
            <div className={cn("absolute inset-x-0 top-0 z-30 rounded-xl border bg-card p-4 shadow-2xl transition-all duration-500 ease-[cubic-bezier(0.2,0.7,0.2,1)]", s.pasteOpen ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-3 opacity-0")}>
              <p className="flex items-center gap-2 text-[13.5px] font-semibold"><ClipboardPaste className="size-4 text-primary" /> Smart Paste</p>
              <p className="mb-2 text-[11.5px] text-muted-foreground">Paste a supplier email or WhatsApp message. Only what is written is extracted, and you confirm every field.</p>
              <div className="min-h-[96px] whitespace-pre-line rounded-md border bg-muted/40 p-2.5 font-mono text-[11.5px] leading-relaxed">{s.pasteText || <span className="text-muted-foreground">Paste here…</span>}</div>
              <div className="mt-2.5 flex items-center gap-2">
                <span data-demo="extract" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12.5px] font-medium text-white"><Wand2 className="size-3.5" /> Extract details</span>
                {s.pasteRows > 0 && <span className="text-[11.5px] text-muted-foreground">Found {s.pasteRows} details</span>}
              </div>
              {s.pasteRows > 0 && (
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  {PASTE_FIELDS.slice(0, s.pasteRows).map(([k, v]) => (
                    <div key={k} className="flex animate-[fade-up_300ms_ease-out] items-center gap-2 rounded-md border px-2.5 py-1.5 text-[12px]">
                      <Check className="size-3.5 text-success" /><span className="text-muted-foreground">{k}:</span><b className="truncate font-medium">{v}</b>
                    </div>
                  ))}
                </div>
              )}
              {s.pasteRows >= PASTE_FIELDS.length && (
                <div className="mt-2.5 flex justify-end">
                  <span data-demo="apply" className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-colors", s.pasteDone ? "bg-success text-white" : "bg-foreground text-background")}>
                    {s.pasteDone ? <><CheckCircle2 className="size-3.5" /> Applied</> : `Apply ${PASTE_FIELDS.length} fields`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Live summary */}
          <div className="w-[290px] shrink-0">
            <div className="rounded-xl border bg-card">
              <div className="border-b px-4 py-3">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><FileText className="size-3 text-primary" /> Q-2048 · Draft</p>
                <p className="mt-1 text-[15px] font-semibold tracking-tight">{s.dest ? `Thailand Luxury Escape` : "New quotation"}</p>
                <p className="text-[11.5px] text-muted-foreground">{s.customer ?? "No customer yet"}</p>
                <p className="text-[11.5px] text-muted-foreground">{end ? `${formatDate(START, "en", { day: "numeric", month: "short" })} – ${formatDate(end, "en", { day: "numeric", month: "short" })}` : "Dates"} · {s.travelers === "couple" ? "2 travelers" : "Travelers"}</p>
              </div>
              <div className="min-h-[96px] space-y-1 px-4 py-3 text-[12px]">
                <p className="text-[11px] font-medium text-muted-foreground">Included</p>
                {DEMO_LINES.slice(0, s.lines).map((l) => <p key={l.title} className="flex animate-[fade-up_300ms_ease-out] gap-2"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" /><span className="truncate">{l.title}</span></p>)}
                {s.aiDays > 0 && <p className="pt-1 text-[11px] text-muted-foreground">{s.aiDays}-day itinerary</p>}
              </div>
              <div className="border-t px-4 py-3">
                <div className="flex items-baseline justify-between"><span className="text-[12px] text-muted-foreground">Total</span><span className="text-[21px] font-semibold tabular-nums"><AnimatedMoney value={t.price} /></span></div>
                {t.profit !== null && <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-success"><Lock className="size-3" /> Profit {usd(t.profit)} · only you see this</p>}
                <span data-demo="generate" className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary text-[13px] font-medium text-white"><Sparkles className="size-3.5" /> Generate quotation</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {s.generating !== "idle" && (
        <div className="absolute inset-0 z-40 grid animate-[fade-up_250ms_ease-out] place-items-center bg-background/70 backdrop-blur-[2px]">
          <div className="w-[380px] rounded-xl border bg-card p-5 shadow-2xl">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              {s.generating === "working" ? <Loader2 className="size-4 animate-spin text-primary" /> : <CheckCircle2 className="size-4 text-success" />}
              {s.generating === "working" ? "Generating customer quotation…" : "Quotation ready"}
            </p>
            <ul className="mt-3 space-y-1.5 text-[12.5px]">
              {["Itinerary and day-by-day plan", "Hotels, flights, transfers & activities", "Your branding and contact details", "Customer total · supplier costs removed"].map((x, i) => (
                <li key={x} className={cn("flex items-center gap-2 transition-opacity duration-300", s.generating === "done" || i < 2 ? "opacity-100" : "opacity-40")}><Check className="size-3.5 text-success" />{x}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </AppShell>
  );
}

// ── Preview & share ─────────────────────────────────────────────────
export function PreviewScreen({ s }: { s: DemoState }) {
  const data = useMemo(() => demoQuote(THAILAND).quote, []);
  const link = "lumentravel.example/q/8f2c1a7e";
  return (
    <div className="relative flex h-full flex-col bg-muted/40">
      <div className="flex h-12 shrink-0 items-center justify-between border-b bg-card px-5">
        <p className="text-[13px] font-semibold">Preview <span className="font-normal text-muted-foreground">· Q-2048 · exactly what Emma will see</span></p>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border bg-muted p-0.5 text-[12px]">
            <span className={cn("flex items-center gap-1 rounded px-2.5 py-1", s.device === "desktop" && "bg-card shadow-sm")}><Monitor className="size-3.5" /> Desktop</span>
            <span data-demo="device-mobile" className={cn("flex items-center gap-1 rounded px-2.5 py-1", s.device === "mobile" && "bg-card shadow-sm")}><Smartphone className="size-3.5" /> Mobile</span>
          </div>
          <span data-demo="share-btn" className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12.5px] font-medium text-white"><Send className="size-3.5" /> Share</span>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {s.device === "desktop" ? (
          <div className="h-full overflow-hidden bg-[#f7f8fb]">
            <div className="origin-top-left transition-transform duration-[1100ms] ease-[cubic-bezier(0.45,0.05,0.25,1)]" style={{ width: 1184, transform: `translateY(-${s.custScroll}px)` }}>
              <PublicQuoteView data={data} token="demo" embedded demo />
            </div>
          </div>
        ) : (
          <div className="grid h-full animate-[fade-up_300ms_ease-out] place-items-center">
            <div className="h-[600px] w-[300px] overflow-hidden rounded-[36px] border-[7px] border-foreground/90 bg-white shadow-2xl">
              <div className="origin-top-left" style={{ width: 390, transform: "scale(0.733)" }}>
                <div className="transition-transform duration-[1100ms] ease-[cubic-bezier(0.45,0.05,0.25,1)]" style={{ transform: `translateY(-${s.custScroll}px)` }}>
                  <PublicQuoteView data={data} token="demo" embedded demo />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {s.share !== "closed" && (
        <div className="absolute inset-0 z-30 grid animate-[fade-up_250ms_ease-out] place-items-center bg-black/30">
          <div className="w-[460px] rounded-xl border bg-card p-5 shadow-2xl">
            {s.share === "open" ? (
              <>
                <p className="text-[15px] font-semibold">Share with Emma Clarke</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">One secure link. Emma needs no account.</p>
                <div className="mt-3 flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 font-mono text-[12px]"><Link2 className="size-3.5 text-muted-foreground" />{link}<Copy className="ms-auto size-3.5 text-muted-foreground" /></div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
                  <span className="flex flex-col items-center gap-1 rounded-lg border py-3"><Copy className="size-4 text-muted-foreground" />Copy link</span>
                  <span className="flex flex-col items-center gap-1 rounded-lg border py-3"><Mail className="size-4 text-muted-foreground" />Email</span>
                  <span data-demo="wa" className="flex flex-col items-center gap-1 rounded-lg border py-3"><MessageCircle className="size-4 text-[#25D366]" />WhatsApp</span>
                </div>
              </>
            ) : (
              <>
                <p className="flex items-center gap-2 text-[15px] font-semibold"><MessageCircle className="size-4 text-[#25D366]" /> WhatsApp message</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">From your template in WhatsApp Connect. Opens WhatsApp — nothing is sent until you press send.</p>
                <div className="mt-3 rounded-lg bg-[#e7fbe9] p-3 text-[12.5px] leading-relaxed text-[#0b2e13]">Hi Emma! Here is your travel proposal “Thailand Luxury Escape” from Lumen Travel Co.: <span className="underline">{link}</span></div>
                <div className="mt-3 flex justify-end">
                  <span data-demo="wa-send" className={cn("inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-[12.5px] font-medium text-white transition-colors", s.share === "sent" ? "bg-success" : "bg-[#1fa855]")}>
                    {s.share === "sent" ? <><Check className="size-3.5" /> Shared · tracking on</> : <><MessageCircle className="size-3.5" /> Open in WhatsApp</>}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Screen({ s }: { s: DemoState }) {
  const layer = (on: boolean) => cn("absolute inset-0 transition-all duration-500", on ? "opacity-100" : "pointer-events-none scale-[0.985] opacity-0");
  return (
    <>
      <div className={layer(s.screen === "home")}>{s.screen === "home" && <HomeScreen />}</div>
      <div className={layer(s.screen === "dashboard")}>{s.screen === "dashboard" && <DashboardScreen s={s} />}</div>
      <div className={layer(s.screen === "builder")}>{s.screen === "builder" && <BuilderScreen s={s} />}</div>
      <div className={layer(s.screen === "preview")}>{s.screen === "preview" && <PreviewScreen s={s} />}</div>
    </>
  );
}

export { SUPPLIER_MESSAGE };
