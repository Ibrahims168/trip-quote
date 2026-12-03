"use client";
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle, BedDouble, CalendarDays, Car, Compass, FileText, Lightbulb, LineChart, Loader2, MessageSquareText, Plane, RotateCcw, Route, Sparkles, Ticket, Users, Wand2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const AI = "#a99cff";

interface Sample {
  key: string;
  label: string;
  raw: string;
  title: string;
  meta: [LucideIcon, string][];
  services: [LucideIcon, string, string][];
  days: string[];
  flags: string[];
}

const SAMPLES: Sample[] = [
  {
    key: "supplier", label: "Supplier WhatsApp",
    raw: `hi!! for ur clients the smiths
2 adlts + 1 chd (8y)
lisbon 3n then porto 2n
hotel avenida palace lisboa - dbl+extra bed BB
porto: pestana vintage, family rm, BB
train lis-opo 1st class incl
pvt transfer apt->htl only
total net eur 2,640 ok?`,
    title: "Lisbon & Porto Family Discovery",
    meta: [[Users, "2 adults · 1 child (8)"], [CalendarDays, "5 nights · 6 days"], [Route, "Lisbon → Porto"]],
    services: [[BedDouble, "Avenida Palace, Lisbon", "Double + extra bed · Breakfast · 3 nights"], [BedDouble, "Pestana Vintage, Porto", "Family room · Breakfast · 2 nights"], [Ticket, "Train Lisbon → Porto", "First class"], [Car, "Private transfer", "Airport → hotel (arrival only)"]],
    days: ["Arrival & Alfama by tram", "Belém & riverside", "Sintra palaces", "Train to Porto", "Ribeira & port cellars", "Departure"],
    flags: ["Supplier total is net — set your markup", "No departure transfer mentioned"],
  },
  {
    key: "customer", label: "Customer email",
    raw: `Hello! My husband and I want to celebrate our 10th anniversary in Japan, probably mid-October for about 10 days. We love food, quiet places and design hotels. Not too much rushing around please. Flying from London. Budget is flexible but not crazy. Thank you!! – Hannah`,
    title: "Japan Anniversary Journey",
    meta: [[Users, "2 adults · anniversary"], [CalendarDays, "Mid-October · ~10 days"], [Plane, "From London"]],
    services: [[Plane, "Return flights London – Tokyo", "Dates to confirm"], [BedDouble, "Design hotel, Tokyo", "4 nights"], [BedDouble, "Ryokan, Hakone", "1 night · onsen"], [BedDouble, "Boutique hotel, Kyoto", "4 nights"]],
    days: ["Arrival in Tokyo", "Tsukiji & Ginza food walk", "Design & architecture day", "Free day", "Hakone onsen", "Kyoto by bullet train"],
    flags: ["Exact dates needed before pricing", "Budget not specified — no prices drafted"],
  },
];

const CAPS: { icon: LucideIcon; t: string; b: string; tag: string }[] = [
  { icon: FileText, t: "AI quotation creation", b: "A structured quotation draft from a customer's request.", tag: "AI" },
  { icon: Wand2, t: "Supplier message interpretation", b: "Smart Paste reads text in your browser; Smart Import reads screenshots and PDFs.", tag: "AI + rules" },
  { icon: Route, t: "Itinerary organization", b: "Day-by-day plans you can regenerate, shorten or restyle.", tag: "AI" },
  { icon: MessageSquareText, t: "Customer communication", b: "Messages, emails and WhatsApp texts in English, Hebrew or Arabic.", tag: "AI" },
  { icon: Compass, t: "Destination ideas", b: "Ask the Copilot for destinations that fit a customer's brief.", tag: "Copilot" },
  { icon: Lightbulb, t: "Daily briefings", b: "What needs attention today, from your own data. A deeper AI analysis is one click away.", tag: "No AI requests" },
  { icon: LineChart, t: "Business insights", b: "On the Analytics page the Copilot can explain your numbers and trends.", tag: "Copilot" },
  { icon: Sparkles, t: "Smart follow-up suggestions", b: "Nudges for viewed-but-silent and unopened proposals, with ready-made messages.", tag: "No AI requests" },
];

export function AiShowcase({ allowance, planName, ownKeyCeiling }: { allowance: number; planName: string; ownKeyCeiling: number }) {
  const [sample, setSample] = useState(0);
  const [phase, setPhase] = useState<"raw" | "thinking" | "done">("raw");
  const [shown, setShown] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const s = SAMPLES[sample]!;

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clear, []);

  const run = () => {
    clear();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setPhase("done"); setShown(99); return; }
    setPhase("thinking");
    setShown(0);
    timers.current.push(setTimeout(() => setPhase("done"), 1300));
    for (let k = 1; k <= 14; k++) timers.current.push(setTimeout(() => setShown(k), 1300 + k * 120));
  };
  const pick = (k: number) => { clear(); setSample(k); setPhase("raw"); setShown(0); };

  let n = 0;
  const vis = () => ++n <= shown;

  return (
    <div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* Input */}
        <div className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Example message">
            {SAMPLES.map((x, k) => (
              <button key={x.key} type="button" role="radio" aria-checked={sample === k} onClick={() => pick(k)} className={cn("rounded-full border px-3 py-1 text-[12.5px] transition-colors", sample === k ? "border-white/80 bg-white text-[#0b0c0f]" : "border-white/15 text-white/60 hover:text-white")}>{x.label}</button>
            ))}
          </div>
          <pre className={cn("mt-4 flex-1 overflow-hidden rounded-xl border border-white/10 bg-black/30 p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-white/75 transition-opacity duration-500", phase === "thinking" && "animate-pulse")}>{s.raw}</pre>
          <div className="mt-4 flex items-center gap-3">
            <button type="button" onClick={run} disabled={phase === "thinking"} className="inline-flex h-10 items-center gap-2 rounded-lg px-4 text-[14px] font-medium text-[#0b0c0f] transition hover:brightness-105 active:scale-[0.98] disabled:opacity-70" style={{ background: AI }}>
              {phase === "thinking" ? <Loader2 className="size-4 animate-spin" /> : phase === "done" ? <RotateCcw className="size-4" /> : <Sparkles className="size-4" />}
              {phase === "thinking" ? "Organizing…" : phase === "done" ? "Run again" : "Organize with AI"}
            </button>
            <span className="text-[12px] text-white/45">Illustrative example · sample data</span>
          </div>
        </div>

        {/* Output */}
        <div className="relative min-h-[420px] overflow-hidden rounded-2xl border border-white/10 bg-[#f7f8fb] p-5 text-[#0b1b33] sm:p-6" aria-live="polite">
          {phase === "raw" && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <span className="mx-auto grid size-11 place-items-center rounded-full bg-white shadow-sm"><Sparkles className="size-5 text-[#7c6cf0]" /></span>
                <p className="mt-3 text-[15px] font-medium">A structured quotation draft appears here</p>
                <p className="mx-auto mt-1 max-w-xs text-[13px] text-slate-500">Press “Organize with AI” to see how a messy message becomes something you can send.</p>
              </div>
            </div>
          )}
          {phase === "thinking" && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-[13px] text-[#7c6cf0]"><Loader2 className="size-4 animate-spin" /> Reading travelers, dates, places and services…</p>
              {[0.7, 0.5, 0.9, 0.8, 0.6].map((w, k) => <div key={k} className="h-8 animate-pulse rounded-md bg-slate-200/70" style={{ width: `${w * 100}%` }} />)}
            </div>
          )}
          {phase === "done" && (
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-[#7c6cf0] uppercase"><Sparkles className="size-3.5" /> Quotation draft</p>
              <h3 className={cn("mt-1.5 text-[22px] font-semibold tracking-tight transition-all duration-500", vis() ? "opacity-100" : "translate-y-1 opacity-0")}>{s.title}</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {s.meta.map(([I, t]) => <span key={t} className={cn("inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[12px] shadow-sm transition-all duration-500", vis() ? "opacity-100" : "translate-y-1 opacity-0")}><I className="size-3.5 text-slate-500" />{t}</span>)}
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-[11.5px] font-medium text-slate-500">Services</p>
                  <ul className="space-y-1.5">
                    {s.services.map(([I, t, d]) => <li key={t} className={cn("flex items-start gap-2.5 rounded-lg bg-white px-3 py-2 shadow-sm transition-all duration-500", vis() ? "opacity-100" : "translate-x-2 opacity-0")}><I className="mt-0.5 size-3.5 shrink-0 text-[#3355d6]" /><span><b className="block text-[12.5px] font-medium">{t}</b><span className="text-[11.5px] text-slate-500">{d}</span></span></li>)}
                  </ul>
                </div>
                <div>
                  <p className="mb-1.5 text-[11.5px] font-medium text-slate-500">Day by day</p>
                  <ol className="space-y-1">
                    {s.days.map((d, k) => <li key={d} className={cn("flex items-center gap-2 text-[12.5px] transition-all duration-500", vis() ? "opacity-100" : "opacity-0")}><span className="w-11 shrink-0 rounded bg-[#eef1fc] px-1 text-center text-[10px] font-semibold text-[#3355d6]">Day {k + 1}</span>{d}</li>)}
                  </ol>
                </div>
              </div>
              <div className={cn("mt-4 rounded-lg border border-amber-300/60 bg-amber-50 p-3 transition-all duration-500", vis() ? "opacity-100" : "opacity-0")}>
                <p className="flex items-center gap-1.5 text-[12px] font-semibold text-amber-900"><AlertTriangle className="size-3.5" /> Needs your review</p>
                <ul className="mt-1 list-inside list-disc text-[12px] text-amber-900/80">{s.flags.map((f) => <li key={f}>{f}</li>)}</ul>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Capabilities */}
      <ul className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
        {CAPS.map((c, k) => (
          <li key={c.t} data-reveal style={{ "--reveal-delay": `${k * 50}ms` } as React.CSSProperties} className="bg-[#0d0e12] p-5 transition-colors hover:bg-[#121319]">
            <div className="flex items-center justify-between gap-2"><c.icon className="size-[18px]" style={{ color: AI }} /><span className="rounded-full border border-white/10 px-2 py-0.5 text-[10.5px] text-white/55">{c.tag}</span></div>
            <h3 className="mt-3.5 text-[14.5px] font-medium">{c.t}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-white/55">{c.b}</p>
          </li>
        ))}
      </ul>

      {/* Allowance — from the live plan configuration */}
      <div className="mt-6 grid gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 md:grid-cols-3">
        <div>
          <p className="text-[12px] text-white/50">Included with {planName}</p>
          <p className="mt-1 text-[26px] font-semibold tracking-tight tabular-nums">{allowance.toLocaleString("en-US")}<span className="ms-1.5 text-[14px] font-normal text-white/55">AI requests / month</span></p>
        </div>
        <p className="text-[13.5px] leading-relaxed text-white/60">Each AI action — a draft, a review, a message, a Copilot answer — uses one request. The allowance resets on the 1st. Owners see usage and can set a lower limit.</p>
        <p className="text-[13.5px] leading-relaxed text-white/60">Prefer your own provider? Connect an Anthropic, OpenAI or Gemini key; usage is capped at {ownKeyCeiling.toLocaleString("en-US")} requests a month unless you set your own limit. Smart Paste, briefings and follow-up suggestions never use requests.</p>
      </div>
    </div>
  );
}
