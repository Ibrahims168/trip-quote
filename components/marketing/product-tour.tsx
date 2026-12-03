"use client";
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3, Check, CheckCircle2, ClipboardPaste, Eye, FileText, Fingerprint, Globe2, Library, Lock, Palette, Plus, Puzzle, Search,
  ShieldCheck, Sparkles, Users, Wand2,
} from "lucide-react";
import { EXTENSIONS } from "@/lib/extensions/registry";
import { cn } from "@/lib/utils";
import { IMG } from "./demo/demo-data";

/* ────────────────────────────────────────────────────────────────────
 * Interactive product tour. Each panel is a small, responsive rendition of
 * the real screen (fictional sample data), so it stays readable on phones.
 * ──────────────────────────────────────────────────────────────────── */

const AI = "#7c6cf0";

function Pill({ tone, children }: { tone: "draft" | "sent" | "viewed" | "accepted"; children: React.ReactNode }) {
  const t = { draft: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300", sent: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300", viewed: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300", accepted: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" }[tone];
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium", t)}>{children}</span>;
}
const stagger = (i: number, base = 60) => ({ animationDelay: `${i * base}ms` });
const IN = "animate-[fade-up_420ms_cubic-bezier(0.2,0.7,0.2,1)_both]";

/* 1 · Quotations */
function Quotations() {
  const [k, setK] = useState(0);
  useEffect(() => { const t = setInterval(() => setK((x) => (x + 1) % 3), 1600); return () => clearInterval(t); }, []);
  const rows: [string, string, string, "draft" | "sent" | "viewed" | "accepted", string][] = [
    ["Q-2048", "Thailand Luxury Escape", "Emma Clarke", (["sent", "viewed", "accepted"] as const)[k], "$4,584"],
    ["Q-2047", "Dubai Family Adventure", "The Okafor family", "accepted", "$6,240"],
    ["Q-2046", "Bali Honeymoon", "Lucas & Mia", "viewed", "$5,310"],
    ["Q-2045", "Paris Long Weekend", "Daniel Roy", "sent", "$1,490"],
    ["Q-2044", "Iceland Northern Lights", "Priya Shah", "draft", "$3,960"],
  ];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border bg-background px-2.5 text-[12px] text-muted-foreground"><Search className="size-3.5" /> Search quotations</div>
        <span className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-[12px] font-medium text-white"><Plus className="size-3.5" /> New quotation</span>
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto text-[11.5px]">{["All", "Drafts", "Awaiting reply", "Won", "Expiring"].map((f, i) => <span key={f} className={cn("shrink-0 rounded-full border px-2.5 py-1", i === 0 ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}>{f}</span>)}</div>
      <div className="mt-3 divide-y rounded-xl border bg-card">
        {rows.map(([ref, t, c, st, v], i) => (
          <div key={ref} className={cn("flex items-center gap-3 px-3.5 py-2.5", IN)} style={stagger(i)}>
            <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{t}</p><p className="truncate text-[11.5px] text-muted-foreground">{ref} · {c}</p></div>
            <span key={i === 0 ? st : undefined} className={cn(i === 0 && "animate-[demo-pop_350ms_ease-out]")}><Pill tone={st}>{st[0]!.toUpperCase() + st.slice(1)}</Pill></span>
            <span className="hidden w-16 text-right text-[12.5px] font-medium tabular-nums sm:block">{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* 2 · AI Assistant */
const ANSWER = ["Day 1 · Arrival, Gion at dusk", "Day 2 · Fushimi Inari & Nishiki market", "Day 3 · Arashiyama bamboo grove", "Day 4 · Tea ceremony & cooking class", "Day 5 · Nara day trip, departure"];
function Assistant() {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => (x >= ANSWER.length + 3 ? 0 : x + 1)), 650); return () => clearInterval(t); }, []);
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="ms-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-[13px] text-white">Draft a 5-day Kyoto itinerary for a couple who love food and gardens.</div>
      <div className="max-w-[92%] rounded-2xl rounded-bl-md border bg-card p-3.5">
        <p className="mb-2 flex items-center gap-1.5 text-[11.5px] font-medium" style={{ color: AI }}><Sparkles className="size-3.5" /> TripQuote AI · draft</p>
        {n === 0 ? <p className="flex gap-1 py-1">{[0, 1, 2].map((d) => <span key={d} className="size-1.5 animate-pulse rounded-full bg-muted-foreground/50" style={{ animationDelay: `${d * 150}ms` }} />)}</p> : (
          <ul className="space-y-1.5 text-[13px]">{ANSWER.slice(0, n).map((a) => <li key={a} className={cn("flex gap-2", IN)}><span className="mt-1.5 size-1.5 shrink-0 rounded-full" style={{ background: AI }} />{a}</li>)}</ul>
        )}
        {n > ANSWER.length && <div className={cn("mt-3 flex flex-wrap gap-1.5", IN)}>{["Insert into quotation", "Shorten", "Make it more luxurious"].map((b, i) => <span key={b} className={cn("rounded-md border px-2.5 py-1 text-[11.5px]", i === 0 && "border-transparent text-white")} style={i === 0 ? { background: AI } : undefined}>{b}</span>)}</div>}
      </div>
      <p className="text-center text-[11.5px] text-muted-foreground">Drafts only — nothing is priced, saved or sent without you.</p>
    </div>
  );
}

/* 3 · Smart Paste */
const RAW: [string, string | null][] = [["Dear agent, pls find below:", null], ["Hotel Riad Yasmine Marrakech", "Hotel"], ["Superior double, half board", "Room & meals"], ["Arr 12/04 dep 16/04 (4n)", "Dates"], ["2 pax", "Travelers"], ["Net EUR 980 total", "Cost"]];
function Paste() {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => (x >= 7 ? 0 : x + 1)), 700); return () => clearInterval(t); }, []);
  const found = RAW.filter(([, k]) => k);
  return (
    <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center">
      <div className="rounded-xl border bg-muted/40 p-3.5 font-mono text-[12px] leading-[1.9]">
        <p className="mb-1 flex items-center gap-1.5 font-sans text-[11px] text-muted-foreground"><ClipboardPaste className="size-3" /> Supplier email</p>
        {RAW.map(([l, k]) => { const fi = found.findIndex(([, x]) => x === k); return <p key={l} className={cn("truncate rounded px-1 transition-colors duration-300", k && fi < n && "bg-primary/12 text-foreground")}>{l}</p>; })}
      </div>
      <Wand2 className="mx-auto hidden size-5 text-primary md:block" />
      <div className="rounded-xl border bg-card p-3.5">
        <p className="mb-2 text-[11px] text-muted-foreground">Extracted · {Math.min(n, found.length)}/{found.length} — confirm before applying</p>
        <ul className="space-y-1.5 text-[12.5px]">
          {found.map(([l, k], i) => (
            <li key={k} className={cn("flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 transition-all duration-500", i < n ? "opacity-100" : "translate-x-2 border-dashed opacity-30")}>
              <span className="text-muted-foreground">{k}</span><b className="truncate font-medium">{i < n ? l.replace(/^(Hotel|Arr|Net) /, "") : ""}</b>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* 4 · Customers */
function Customers() {
  const people: [string, string, string][] = [["EC", "Emma Clarke", "2 trips · VIP"], ["OF", "The Okafor family", "Family · Dubai"], ["LM", "Lucas & Mia", "Honeymoon"], ["DR", "Daniel Roy", "City breaks"]];
  return (
    <div className="grid gap-3 md:grid-cols-[220px_1fr]">
      <div className="hidden divide-y rounded-xl border bg-card md:block">
        {people.map(([i, n, m], k) => <div key={n} className={cn("flex items-center gap-2.5 px-3 py-2.5", k === 0 && "bg-muted/60", IN)} style={stagger(k)}><span className="grid size-7 place-items-center rounded-full bg-primary/12 text-[10.5px] font-semibold text-primary">{i}</span><div className="min-w-0"><p className="truncate text-[12.5px] font-medium">{n}</p><p className="truncate text-[11px] text-muted-foreground">{m}</p></div></div>)}
      </div>
      <div className="rounded-xl border bg-card p-4">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-full bg-primary/12 text-[13px] font-semibold text-primary">EC</span><div><p className="font-medium">Emma Clarke</p><p className="text-[12px] text-muted-foreground">Prefers boutique hotels · travels in spring</p></div></div>
        <div className="mt-3 flex flex-wrap gap-1.5">{["VIP", "Honeymoon", "Asia", "WhatsApp opted in"].map((t) => <span key={t} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{t}</span>)}</div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">{[["Quotations", "4"], ["Accepted", "2"], ["Lifetime value", "$9,320"]].map(([k, v]) => <div key={k} className="rounded-lg bg-muted/60 p-2"><p className="text-[15px] font-semibold tabular-nums">{v}</p><p className="text-[10.5px] text-muted-foreground">{k}</p></div>)}</div>
        <ol className="mt-4 space-y-2 border-s ps-4 text-[12.5px]">
          {[[FileText, "Quotation Q-2048 sent"], [Eye, "Opened the proposal twice"], [CheckCircle2, "Accepted Thailand Luxury Escape"]].map(([I, t], k) => { const Icon = I as LucideIcon; return <li key={String(t)} className={cn("relative flex items-center gap-2", IN)} style={stagger(k + 2, 120)}><span className="absolute -start-[21px] size-2.5 rounded-full border-2 border-card bg-primary/70" /><Icon className="size-3.5 text-muted-foreground" />{String(t)}</li>; })}
        </ol>
      </div>
    </div>
  );
}

/* 5 · Analytics */
const WEEKS = [6, 9, 7, 11, 10, 14, 12, 17, 15, 19];
function Analytics() {
  const [grow, setGrow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setGrow(true), 80); return () => clearTimeout(t); }, []);
  const max = Math.max(...WEEKS);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Quotations", "86"], ["Acceptance rate", "38%"], ["Avg. value", "$3,140"], ["Profit", "$11,820"]].map(([k, v], i) => <div key={k} className={cn("rounded-xl border bg-card p-3", IN)} style={stagger(i)}><p className="text-[11px] text-muted-foreground">{k}</p><p className="mt-0.5 text-[18px] font-semibold tracking-tight tabular-nums">{v}</p></div>)}</div>
      <div className="grid gap-3 md:grid-cols-[1.4fr_1fr]">
        <div className="rounded-xl border bg-card p-3.5">
          <p className="mb-2 text-[12px] font-medium">Quotations per week</p>
          <div className="flex h-28 items-end gap-1.5 border-b">{WEEKS.map((w, i) => <span key={i} className="flex-1 rounded-t-[3px] bg-primary/80 transition-[height] duration-700 ease-out" style={{ height: grow ? `${(w / max) * 100}%` : "4%", transitionDelay: `${i * 45}ms` }} />)}</div>
        </div>
        <div className="rounded-xl border bg-card p-3.5">
          <p className="mb-2 text-[12px] font-medium">Top destinations</p>
          {[["Thailand", 82], ["Dubai", 64], ["Bali", 51], ["Paris", 33]].map(([d, v]) => <div key={d} className="mb-2 last:mb-0"><p className="flex justify-between text-[11.5px]"><span>{d}</span><span className="text-muted-foreground tabular-nums">{v}%</span></p><span className="mt-1 block h-1.5 rounded-full bg-muted"><span className="block h-full rounded-full bg-primary transition-[width] duration-700" style={{ width: grow ? `${v}%` : "0%" }} /></span></div>)}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">Sample data. Your analytics are calculated from your own quotations.</p>
    </div>
  );
}

/* 6 · Packages */
function Packages() {
  const pk: [string, string, string, string][] = [["Bali Honeymoon", "9 days · Honeymoon", IMG.bali, "Used 14×"], ["Dubai Family Fun", "6 days · Family", IMG.dubai, "Used 9×"], ["Swiss Alps Escape", "7 days · Adventure", IMG.alps, "Used 6×"]];
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 text-[11.5px]">{["Packages", "Hotels", "Services", "Policies"].map((f, i) => <span key={f} className={cn("rounded-full border px-2.5 py-1", i === 0 ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}>{f}</span>)}</div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {pk.map(([t, d, img, u], i) => (
          <div key={t} className={cn("overflow-hidden rounded-xl border bg-card", IN)} style={stagger(i, 90)}>
            <div className="h-24 bg-muted bg-cover bg-center" style={{ backgroundImage: `url(${img.replace("w=1600", "w=480")})` }} />
            <div className="p-3"><p className="text-[13px] font-medium">{t}</p><p className="text-[11.5px] text-muted-foreground">{d} · {u}</p>
              <span className={cn("mt-2.5 flex h-7 items-center justify-center rounded-md text-[11.5px] font-medium", i === 0 ? "bg-primary text-white" : "border")}>Use package</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* 7 · Extensions (from the real registry) */
function Extensions() {
  const list = [...EXTENSIONS].sort((a, b) => Number(a.availability === "coming_soon") - Number(b.availability === "coming_soon")).slice(0, 6);
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      {list.map((e, i) => (
        <div key={e.id} className={cn("flex items-start gap-3 rounded-xl border bg-card p-3", IN)} style={stagger(i)}>
          <span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${e.accent} 14%, transparent)`, color: e.accent }}><e.icon className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[13px] font-medium">{e.name}</p>
            <p className="line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">{e.tagline}</p>
          </div>
          {e.availability === "coming_soon" ? <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10.5px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Soon</span> : <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">{e.plan === "free" ? "All plans" : e.plan === "professional" ? "Pro+" : "Business"}</span>}
        </div>
      ))}
    </div>
  );
}

/* 8 · Workspace */
function Workspace() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className={cn("rounded-xl border bg-card p-4", IN)}>
        <p className="flex items-center gap-1.5 text-[13px] font-medium"><Palette className="size-4 text-primary" /> Branding</p>
        <div className="mt-3 flex items-center gap-3"><span className="grid size-10 place-items-center rounded-lg bg-[#3355d6] text-[12px] font-bold text-white">LT</span><div className="text-[12px]"><p className="font-medium">Lumen Travel Co.</p><p className="text-muted-foreground">Editorial template</p></div></div>
        <div className="mt-3 flex gap-1.5">{["#3355d6", "#0f1117", "#0f766e", "#b45309"].map((c) => <span key={c} className="size-6 rounded-full border-2 border-background shadow-[0_0_0_1px_var(--border)]" style={{ background: c }} />)}</div>
      </div>
      <div className={cn("rounded-xl border bg-card p-4", IN)} style={stagger(1)}>
        <p className="flex items-center gap-1.5 text-[13px] font-medium"><ShieldCheck className="size-4 text-primary" /> Sign-in security</p>
        <div className="mt-3 space-y-2 text-[12.5px]">
          <p className="flex items-center justify-between"><span className="flex items-center gap-2"><Fingerprint className="size-3.5 text-muted-foreground" /> Two-factor authentication</span><span className="text-success">On</span></p>
          <p className="flex items-center justify-between"><span className="flex items-center gap-2"><Lock className="size-3.5 text-muted-foreground" /> Costs & margins</span><span className="text-muted-foreground">Agency only</span></p>
        </div>
      </div>
      <div className={cn("rounded-xl border bg-card p-4", IN)} style={stagger(2)}>
        <p className="flex items-center gap-1.5 text-[13px] font-medium"><Users className="size-4 text-primary" /> Roles</p>
        <div className="mt-3 space-y-1.5 text-[12.5px]">{[["Owner", "Billing, settings, everything"], ["Admin", "Settings and extensions"], ["Agent", "Quotations and customers"]].map(([r, d]) => <p key={r} className="flex justify-between gap-2"><b className="font-medium">{r}</b><span className="truncate text-muted-foreground">{d}</span></p>)}</div>
        <p className="mt-2.5 text-[11px] text-amber-700 dark:text-amber-300">Inviting multiple team members — coming soon</p>
      </div>
      <div className={cn("rounded-xl border bg-card p-4", IN)} style={stagger(3)}>
        <p className="flex items-center gap-1.5 text-[13px] font-medium"><Globe2 className="size-4 text-primary" /> Currencies & languages</p>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">{["USD", "EUR", "GBP", "ILS", "AED", "THB"].map((c) => <span key={c} className="rounded-md border px-2 py-0.5 font-mono">{c}</span>)}</div>
        <p className="mt-2 text-[12px] text-muted-foreground">Customer pages in English, العربية and עברית</p>
      </div>
    </div>
  );
}

interface Tab { key: string; label: string; icon: LucideIcon; crumb: string; title: string; body: string; points: string[]; Panel: () => React.ReactNode }

const TABS: Tab[] = [
  { key: "quotes", label: "Quotations", icon: FileText, crumb: "Quotations", Panel: Quotations, title: "Every quotation, one clear list.", body: "Drafts, sent, viewed, accepted — filtered and searchable, with status that updates itself as customers respond.", points: ["Quick Create, blank or from a package", "Autosave, undo and redo", "Status updates from customer activity"] },
  { key: "ai", label: "AI Assistant", icon: Sparkles, crumb: "AI Assistant", Panel: Assistant, title: "An assistant that knows your workspace.", body: "Ask for an itinerary, a quotation draft from a customer's request, a review before you send, or a message in English, Hebrew or Arabic.", points: ["Drafts you review — never sent on its own", "No prices invented", "Business plan, with a monthly allowance"] },
  { key: "paste", label: "Smart Paste", icon: ClipboardPaste, crumb: "Quotations / New", Panel: Paste, title: "Supplier messages, structured.", body: "Paste an email or WhatsApp message from a supplier. Hotel, room, meals, dates, travelers and net cost become fields you confirm.", points: ["Runs in your browser", "Only extracts what is written", "You approve every field"] },
  { key: "customers", label: "Customers", icon: Users, crumb: "Customers", Panel: Customers, title: "Every client, with their whole history.", body: "Profiles with preferences, tags, consent and every quotation and response — so follow-ups are never guesswork.", points: ["Activity timeline per customer", "Import customers from a file", "Messaging consent recorded"] },
  { key: "analytics", label: "Analytics", icon: BarChart3, crumb: "Analytics", Panel: Analytics, title: "Know what is working.", body: "Quotation volume, acceptance rate, average value, profit and top destinations — from your own data.", points: ["Win rate and pipeline", "Profit kept private", "Advanced analytics on Business"] },
  { key: "packages", label: "Packages", icon: Library, crumb: "Packages & library", Panel: Packages, title: "Build it once. Reuse it forever.", body: "Save packages, hotels, services and policies to your agency library and drop them into any quotation.", points: ["Saved day-by-day packages", "Hotels and services library", "Policies inserted in one click"] },
  { key: "extensions", label: "Extensions", icon: Puzzle, crumb: "Marketplace", Panel: Extensions, title: "Turn on what your agency needs.", body: "Extensions add capabilities such as WhatsApp sharing, profit management and activity tracking. Planned extensions are clearly marked.", points: ["Owners and admins control what is on", "Clear data-access permissions", "Integrations for messaging, payments and automation"] },
  { key: "workspace", label: "Workspace", icon: Palette, crumb: "Settings", Panel: Workspace, title: "Your agency, your way.", body: "Branding, templates, currencies, languages, roles and sign-in security for the whole workspace.", points: ["Logo, colours and templates", "Two-factor authentication", "Six currencies, three customer languages"] },
];

export function ProductTour() {
  const [i, setI] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const t = TABS[i]!;
  const onKey = (e: React.KeyboardEvent) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const n = e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : (i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setI(n);
    tabs.current[n]?.focus();
  };
  return (
    <div>
      <div className="scroll-thin -mx-5 overflow-x-auto px-5 pb-1 lg:mx-0 lg:px-0">
        <div role="tablist" aria-label="Product areas" onKeyDown={onKey} className="mx-auto flex w-max gap-1 rounded-full border bg-card p-1">
          {TABS.map((x, k) => (
            <button key={x.key} ref={(el) => { tabs.current[k] = el; }} id={`tour-tab-${x.key}`} type="button" role="tab" aria-selected={i === k} aria-controls="tour-panel" tabIndex={i === k ? 0 : -1} onClick={() => setI(k)}
              className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors", i === k ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}>
              <x.icon className={cn("size-3.5", i === k && x.key === "ai" && "text-[#a99cff]")} /> {x.label}
            </button>
          ))}
        </div>
      </div>

      <div id="tour-panel" role="tabpanel" aria-labelledby={`tour-tab-${t.key}`} className="mt-8 grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-12">
        <div key={t.key} className="animate-[fade-up_400ms_cubic-bezier(0.2,0.7,0.2,1)] lg:pt-6">
          <h3 className="text-[1.6rem] leading-tight font-semibold tracking-[-0.02em]">{t.title}</h3>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{t.body}</p>
          <ul className="mt-5 space-y-2.5">{t.points.map((p) => <li key={p} className="flex gap-2.5 text-[14px]"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{p}</li>)}</ul>
        </div>
        <div className="min-w-0 overflow-hidden rounded-2xl border bg-sidebar shadow-[0_40px_100px_-50px_rgba(15,23,42,0.45)]">
          <div className="flex h-10 items-center gap-2 border-b bg-card px-4">
            <span className="flex gap-1.5" aria-hidden><span className="size-2.5 rounded-full bg-border" /><span className="size-2.5 rounded-full bg-border" /><span className="size-2.5 rounded-full bg-border" /></span>
            <p className="ms-2 truncate text-[12px] text-muted-foreground">Lumen Travel Co. <span className="mx-1 opacity-50">/</span> <span className="text-foreground">{t.crumb}</span></p>
            <span className="ms-auto hidden rounded-full border px-2 py-0.5 text-[10.5px] text-muted-foreground sm:inline">Sample data</span>
          </div>
          <div key={t.key} className="min-h-[380px] p-4 sm:p-5" aria-hidden><t.Panel /></div>
        </div>
      </div>
    </div>
  );
}

