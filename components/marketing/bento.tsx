"use client";
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { ArrowRight, BarChart3, Bell, Check, ClipboardPaste, Eye, FileText, KanbanSquare, Library, ListTodo, MessageCircle, MonitorSmartphone, Palette, Percent, Phone, Puzzle, Send, Sparkles, Users, Workflow, Zap } from "lucide-react";
import { EXTENSIONS } from "@/lib/extensions/registry";
import { cn } from "@/lib/utils";
import { IMG } from "./demo/demo-data";

const IN = "animate-[fade-up_380ms_cubic-bezier(0.2,0.7,0.2,1)_both]";

/* ─── Shared helpers ──────────────────────────────────────────────── */

/** Steps through 0..n-1 every `ms` while visible; stops on user interaction; static final step for reduced motion. */
function useSteps(n: number, ms: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [manual, setManual] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => { setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e!.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || reduced || manual) return;
    const t = setInterval(() => setStep((s) => (s + 1) % n), ms);
    return () => clearInterval(t);
  }, [visible, reduced, manual, n, ms]);
  return { ref, step: reduced && !manual ? n - 1 : step, setStep: (s: number) => { setManual(true); setStep(s); } };
}

/** Smoothly counts to `value`. */
function useCount(value: number, ms = 600) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - t, 3);
      setV(a + (value - a) * e);
      if (t < 1) raf = requestAnimationFrame(tick); else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value, ms]);
  return v;
}
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Card with a cursor-following spotlight. */
function Card({ className, icon: Icon, title, body, children, label }: { className?: string; icon: LucideIcon; title: string; body: string; children: React.ReactNode; label?: string }) {
  const el = useRef<HTMLElement>(null);
  return (
    <article
      ref={el}
      data-reveal
      onPointerMove={(e) => {
        const r = el.current!.getBoundingClientRect();
        el.current!.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.current!.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border bg-card transition-[border-color,box-shadow] duration-300 hover:border-primary/30 hover:shadow-[0_24px_60px_-34px_rgba(51,85,214,0.45)]",
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ background: "radial-gradient(420px circle at var(--mx) var(--my), color-mix(in srgb, var(--primary) 9%, transparent), transparent 60%)" }} aria-hidden />
      <header className="relative px-6 pt-6">
        <div className="flex items-center gap-2 text-[13px] font-medium text-primary"><Icon className="size-4" />{title}{label && <span className="ms-auto rounded-full border px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">{label}</span>}</div>
        <p className="mt-2 max-w-md text-[15px] leading-snug text-muted-foreground"><span className="text-foreground">{body.split(".")[0]}.</span>{body.slice(body.indexOf(".") + 1)}</p>
      </header>
      <div className="relative mt-5 flex-1 px-6 pb-6">{children}</div>
    </article>
  );
}

const Mini = ({ className, children }: { className?: string; children: React.ReactNode }) => (
  <div className={cn("h-full overflow-hidden rounded-xl border bg-background/70 text-[12.5px] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]", className)}>{children}</div>
);

/* ─── 1. Smart Paste ─────────────────────────────────────────────── */
const RAW = [
  { text: "Hi! Confirmed for your clients:", tag: null },
  { text: "Anantara Riverside, Bangkok — Deluxe River View", tag: "Hotel" },
  { text: "Check-in 12 Mar, 7 nights", tag: "Dates" },
  { text: "2 adults", tag: "Travelers" },
  { text: "Breakfast daily", tag: "Meals" },
  { text: "Private airport transfers both ways", tag: "Transfers" },
  { text: "Net rate USD 2,400 total", tag: "Cost" },
];
const FIELDS = [["Hotel", "Anantara Riverside"], ["Dates", "12 Mar → 19 Mar"], ["Travelers", "2 adults"], ["Meals", "Breakfast"], ["Transfers", "Private, round trip"], ["Cost", "$2,400"]] as const;

function SmartPaste() {
  const { ref, step } = useSteps(9, 650);
  const shown = Math.max(0, step - 1);
  return (
    <div ref={ref} className="grid h-full gap-3 sm:grid-cols-[1.1fr_auto_1fr] sm:items-center">
      <Mini className="p-3.5 font-mono text-[11.5px] leading-[1.9]">
        <p className="mb-1.5 flex items-center gap-1.5 font-sans text-[11px] text-muted-foreground"><ClipboardPaste className="size-3" /> Supplier message</p>
        {RAW.map((l, i) => {
          const fi = FIELDS.findIndex(([k]) => k === l.tag);
          const on = fi >= 0 && fi < shown;
          return <p key={i} className={cn("truncate rounded px-1 transition-colors duration-300", on && "bg-primary/12 text-foreground")}>{l.text}</p>;
        })}
      </Mini>
      <div className="hidden flex-col items-center gap-1 text-primary sm:flex" aria-hidden>
        <span className={cn("grid size-8 place-items-center rounded-full border bg-card transition-transform duration-300", step > 0 && step < 8 && "scale-110 animate-[pulse-ring_1.2s_ease-out_infinite]")}><Sparkles className="size-3.5" /></span>
      </div>
      <Mini className="p-3.5">
        <p className="mb-2 text-[11px] text-muted-foreground">Extracted fields <span className="tabular-nums">· {Math.min(shown, 6)}/6</span></p>
        <ul className="space-y-1.5">
          {FIELDS.map(([k, v], i) => (
            <li key={k} className={cn("flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 transition-all duration-500", i < shown ? "border-border bg-card opacity-100" : "translate-x-2 border-dashed opacity-35")}>
              <span className="text-muted-foreground">{k}</span>
              <span className={cn("truncate font-medium transition-opacity", i < shown ? "opacity-100" : "opacity-0")}>{v}</span>
            </li>
          ))}
        </ul>
      </Mini>
    </div>
  );
}

/* ─── 3. Smart Pricing ───────────────────────────────────────────── */
const MARKUPS = [10, 15, 20, 25];
function SmartPricing() {
  const { ref, step, setStep } = useSteps(MARKUPS.length, 1500);
  const m = MARKUPS[step]!;
  const cost = 2400;
  const price = useCount(cost * (1 + m / 100));
  const profit = useCount(cost * (m / 100));
  return (
    <Mini className="p-4">
      <div ref={ref} className="flex items-center justify-between text-muted-foreground"><span>Supplier cost</span><span className="font-medium text-foreground tabular-nums">{usd(cost)}</span></div>
      <div className="mt-3 flex gap-1.5" role="radiogroup" aria-label="Markup">
        {MARKUPS.map((x, i) => (
          <button key={x} type="button" role="radio" aria-checked={i === step} onClick={() => setStep(i)} className={cn("flex-1 rounded-md border py-1 text-[11.5px] transition-all duration-200 active:scale-95", i === step ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:text-foreground")}>{x}%</button>
        ))}
      </div>
      <div className="mt-4 space-y-1.5 border-t pt-3">
        <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Selling price</span><span className="text-xl font-semibold tracking-tight tabular-nums">{usd(price)}</span></div>
        <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Your profit</span><span className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">+{usd(profit)}</span></div>
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">Costs & margins are never shown to customers.</p>
    </Mini>
  );
}

/* ─── 4. Pipeline ────────────────────────────────────────────────── */
const STAGES = ["Draft", "Sent", "Viewed", "Accepted"];
const STATIC_CARDS: [number, string, string][] = [[0, "Lisbon city break", "$1,240"], [1, "Safari, Kenya", "$6,900"], [2, "Bali family trip", "$4,310"], [3, "Paris weekend", "$980"]];
function Pipeline() {
  const { ref, step } = useSteps(STAGES.length + 1, 1100);
  const col = Math.min(step, STAGES.length - 1);
  return (
    <div ref={ref} className="grid h-full grid-cols-4 gap-2">
      {STAGES.map((s, ci) => (
        <div key={s} className={cn("rounded-xl border bg-background/60 p-2 transition-colors duration-500", ci === col && "border-primary/30 bg-primary/[0.04]")}>
          <p className="mb-2 flex items-center justify-between px-1 text-[11px] font-medium text-muted-foreground"><span>{s}</span><span className="tabular-nums">{STATIC_CARDS.filter(([c]) => c === ci).length + (ci === col ? 1 : 0)}</span></p>
          <div className="space-y-1.5">
            {ci === col && (
              <div key={`${ci}-${step}`} className={cn("animate-[float-card-in_420ms_cubic-bezier(0.2,0.7,0.2,1)_both] rounded-lg border bg-card p-2 shadow-sm", ci === 3 && "border-emerald-500/40")}>
                <p className="truncate text-[11.5px] font-medium">Thailand Luxury Escape</p>
                <p className="mt-0.5 flex items-center justify-between text-[10.5px] text-muted-foreground"><span>Emma C.</span><span className="tabular-nums">$2,880</span></p>
                {ci === 3 && <p className="mt-1 flex items-center gap-1 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400"><Check className="size-3" /> Accepted</p>}
              </div>
            )}
            {STATIC_CARDS.filter(([c]) => c === ci).map(([, t, v]) => (
              <div key={t} className="rounded-lg border bg-card/70 p-2"><p className="truncate text-[11.5px] text-muted-foreground">{t}</p><p className="text-[10.5px] tabular-nums text-muted-foreground/80">{v}</p></div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─── 5. Customer CRM ────────────────────────────────────────────── */
const ACTIVITY: { icon: LucideIcon; text: string; when: string }[] = [
  { icon: FileText, text: "Quotation Q-2048 sent", when: "Mon" },
  { icon: Eye, text: "Viewed the proposal twice", when: "Tue" },
  { icon: Phone, text: "Follow-up call logged", when: "Wed" },
  { icon: Check, text: "Accepted Thailand Luxury Escape", when: "Thu" },
];
function Crm() {
  const { ref, step } = useSteps(ACTIVITY.length + 2, 1000);
  return (
    <Mini className="p-4">
      <div ref={ref} className="flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-full bg-primary/12 text-[12px] font-semibold text-primary">EC</span>
        <div className="min-w-0 flex-1"><p className="font-medium">Emma Clarke</p><p className="text-[11px] text-muted-foreground">Honeymoon · prefers boutique hotels</p></div>
        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">VIP</span>
      </div>
      <ol className="relative mt-4 space-y-2.5 border-s ps-4">
        {ACTIVITY.map((a, i) => (
          <li key={a.text} className={cn("relative flex items-center gap-2 transition-all duration-500", i < step ? "opacity-100" : "translate-y-1 opacity-0")}>
            <span className={cn("absolute -start-[23px] grid size-3.5 place-items-center rounded-full border-2 border-background", i === ACTIVITY.length - 1 ? "bg-emerald-500" : "bg-primary/70")} />
            <a.icon className="size-3.5 text-muted-foreground" />
            <span className="flex-1 truncate">{a.text}</span>
            <span className="text-[10.5px] text-muted-foreground">{a.when}</span>
          </li>
        ))}
      </ol>
    </Mini>
  );
}

/* ─── 6. Live preview ────────────────────────────────────────────── */
const TITLE = "Thailand Luxury Escape";
function LivePreview() {
  const { ref, step } = useSteps(TITLE.length + 10, 110);
  const typed = TITLE.slice(0, Math.min(step, TITLE.length));
  return (
    <div ref={ref} className="grid h-full grid-cols-2 gap-3">
      <Mini className="p-3.5">
        <p className="text-[11px] text-muted-foreground">Title</p>
        <p className="mt-1 rounded-md border bg-card px-2.5 py-1.5 font-medium">{typed}<span className="ms-px inline-block h-3.5 w-px translate-y-0.5 animate-[caret-blink_1s_steps(1)_infinite] bg-primary" /></p>
        <p className="mt-3 text-[11px] text-muted-foreground">Day 1</p>
        <p className="mt-1 rounded-md border bg-card px-2.5 py-1.5 text-muted-foreground">Arrival & river cruise</p>
      </Mini>
      <Mini className="relative">
        <div className="h-16 bg-cover bg-center" style={{ backgroundImage: `url(${IMG.bangkok.replace("w=1600", "w=480")})` }} />
        <div className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Customer preview</p>
          <p key={typed.length} className="mt-0.5 truncate text-[14px] font-semibold tracking-tight">{typed || " "}</p>
          <p className="text-[11px] text-muted-foreground">7 nights · 2 travelers</p>
        </div>
        <span className={cn("absolute end-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white transition-opacity", step > 0 && step <= TITLE.length ? "opacity-100" : "opacity-0")}>Updating live</span>
      </Mini>
    </div>
  );
}

/* ─── 7. Branding ────────────────────────────────────────────────── */
const THEMES = [
  { name: "Lumen Travel", color: "#3355d6", font: "font-sans", radius: "rounded-lg" },
  { name: "Atlas & Co.", color: "#0f766e", font: "font-display", radius: "rounded-none" },
  { name: "Sunset Journeys", color: "#c2410c", font: "font-sans", radius: "rounded-2xl" },
  { name: "Noir Voyages", color: "#18181b", font: "font-display", radius: "rounded-md" },
];
function Branding() {
  const { ref, step, setStep } = useSteps(THEMES.length, 1800);
  const t = THEMES[step]!;
  return (
    <div ref={ref} className="flex h-full flex-col gap-3">
      <div className="flex gap-2" role="radiogroup" aria-label="Brand theme">
        {THEMES.map((x, i) => (
          <button key={x.name} type="button" role="radio" aria-checked={i === step} aria-label={x.name} onClick={() => setStep(i)} className={cn("size-7 rounded-full border-2 transition-transform duration-200 hover:scale-110", i === step ? "scale-110 border-foreground" : "border-transparent")} style={{ background: x.color }} />
        ))}
      </div>
      <Mini className="flex-1 p-4 transition-colors duration-500">
        <div className="flex items-center gap-2">
          <span className={cn("grid size-7 place-items-center text-[11px] font-bold text-white transition-all duration-500", t.radius)} style={{ background: t.color }}>{t.name[0]}</span>
          <span className={cn("font-semibold transition-all duration-500", t.font)}>{t.name}</span>
        </div>
        <p className={cn("mt-3 text-[17px] font-semibold tracking-tight transition-all duration-500", t.font)}>Your Thailand Escape</p>
        <div className="mt-3 h-1.5 w-2/3 rounded-full bg-muted" /><div className="mt-1.5 h-1.5 w-1/2 rounded-full bg-muted" />
        <span className={cn("mt-4 inline-block px-3 py-1.5 text-[11.5px] font-medium text-white transition-all duration-500", t.radius)} style={{ background: t.color }}>Accept proposal</span>
      </Mini>
    </div>
  );
}

/* ─── 8. Analytics (sample data) ─────────────────────────────────── */
const WEEKS = [6, 9, 7, 11, 10, 14, 12, 17];
function Analytics() {
  const { ref, step } = useSteps(3, 1800);
  const grow = step > 0;
  const max = Math.max(...WEEKS);
  return (
    <Mini className="p-4">
      <div ref={ref} className="grid grid-cols-3 gap-3">
        {[["Quotations", "86"], ["Acceptance", "38%"], ["Avg. value", "$3,140"]].map(([k, v]) => (
          <div key={k}><p className="text-[11px] text-muted-foreground">{k}</p><p className="text-[17px] font-semibold tracking-tight tabular-nums">{v}</p></div>
        ))}
      </div>
      <p className="mt-4 mb-1.5 text-[11px] text-muted-foreground">Quotations created per week</p>
      <div className="relative flex h-24 items-end gap-1.5 border-b">
        {[0.33, 0.66].map((g) => <span key={g} className="absolute inset-x-0 border-t border-dashed border-border/70" style={{ bottom: `${g * 100}%` }} aria-hidden />)}
        {WEEKS.map((w, i) => (
          <span key={i} title={`Week ${i + 1}: ${w} quotations`} className="relative flex-1 origin-bottom rounded-t-[4px] bg-primary/80 transition-[height] duration-700 ease-out hover:bg-primary" style={{ height: grow ? `${(w / max) * 100}%` : "6%", transitionDelay: `${i * 60}ms` }} />
        ))}
      </div>
    </Mini>
  );
}

/* ─── 9. Automated workflows ─────────────────────────────────────── */
const FLOW: { icon: typeof Zap; t: string; d: string; trigger?: boolean }[] = [
  { icon: Zap, t: "Quotation accepted", d: "Trigger", trigger: true },
  { icon: Bell, t: "Notify the team", d: "In-app notification" },
  { icon: ListTodo, t: "Create follow-up", d: "Collect the deposit · tomorrow" },
  { icon: MessageCircle, t: "Send WhatsApp", d: "Via WhatsApp Business" },
];
function Workflows() {
  const { ref, step } = useSteps(FLOW.length + 2, 900);
  return (
    <div ref={ref} className="relative">
      {FLOW.map((f, i) => (
        <div key={f.t}>
          {i > 0 && <div className={cn("ms-[19px] h-4 w-0.5 transition-opacity duration-300", step >= i ? "flow-line opacity-100" : "bg-border opacity-60")} aria-hidden />}
          <div className={cn("flex items-center gap-3 rounded-xl border bg-background/70 px-3 py-2 transition-all duration-500", step >= i ? "opacity-100" : "opacity-45", step === i && "border-primary/40 shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_10%,transparent)]")}>
            <span className={cn("grid size-[26px] place-items-center rounded-lg", f.trigger ? "bg-amber-500/15 text-amber-600 dark:text-amber-400" : "bg-primary/10 text-primary")}><f.icon className="size-3.5" /></span>
            <span className="min-w-0 flex-1"><b className="block text-[12.5px] font-medium">{f.t}</b><span className="block truncate text-[11px] text-muted-foreground">{f.d}</span></span>
            {step > i && <Check className="size-3.5 text-emerald-500" />}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ─── 10. Saved packages ─────────────────────────────────────────── */
const PKGS: [string, string, string][] = [["Bali Honeymoon", "9 days", IMG.bali], ["Dubai Family Fun", "6 days", IMG.dubai], ["Swiss Alps Escape", "7 days", IMG.alps]];
function Packages() {
  const { ref, step } = useSteps(PKGS.length * 2, 1100);
  const pick = Math.floor(step / 2);
  const used = step % 2 === 1;
  return (
    <div ref={ref} className="space-y-2">
      {PKGS.map(([t, d, img], i) => (
        <div key={t} className={cn("flex items-center gap-3 rounded-xl border bg-background/70 p-2 transition-all duration-300", pick === i && "border-primary/40")}>
          <span className="size-10 shrink-0 rounded-lg bg-muted bg-cover bg-center" style={{ backgroundImage: `url(${img.replace("w=1600", "w=160")})` }} />
          <span className="min-w-0 flex-1"><b className="block truncate text-[12.5px] font-medium">{t}</b><span className="text-[11px] text-muted-foreground">{d} · saved package</span></span>
          <span className={cn("rounded-md px-2 py-1 text-[11px] font-medium transition-colors", pick === i && used ? "bg-emerald-500 text-white" : pick === i ? "bg-primary text-white" : "border text-muted-foreground")}>{pick === i && used ? "Added" : "Use"}</span>
        </div>
      ))}
    </div>
  );
}

/* ─── 11. Quotation tracking ─────────────────────────────────────── */
const TRACK: [typeof Eye, string, string][] = [[Send, "Sent to Emma", "09:42"], [Eye, "First opened", "09:51"], [Eye, "Opened again", "13:05"], [Check, "Accepted", "13:12"]];
function Tracking() {
  const { ref, step } = useSteps(TRACK.length + 1, 1000);
  const views = Math.max(0, Math.min(step, 3) - 1);
  return (
    <Mini className="p-4">
      <div ref={ref} className="flex items-center justify-between">
        <div><p className="text-[11px] text-muted-foreground">Views</p><p className="text-[26px] leading-none font-semibold tabular-nums">{views}</p></div>
        <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors", step >= 4 ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400" : views ? "bg-violet-500/12 text-violet-700 dark:text-violet-300" : "bg-blue-500/12 text-blue-700 dark:text-blue-300")}>{step >= 4 ? "Accepted" : views ? "Viewed" : "Sent"}</span>
      </div>
      <ol className="mt-3 space-y-1.5">
        {TRACK.map(([I, t, w], i) => <li key={t} className={cn("flex items-center gap-2 text-[12px] transition-all duration-500", i < step ? "opacity-100" : "translate-y-1 opacity-0")}><I className="size-3.5 text-muted-foreground" /><span className="flex-1">{t}</span><span className="text-[10.5px] text-muted-foreground tabular-nums">{w}</span></li>)}
      </ol>
    </Mini>
  );
}

/* ─── 12. Follow-up management ───────────────────────────────────── */
const ATTN: [string, string, string][] = [["Bali Honeymoon viewed 3 times, no reply", "Follow up", "Hi Lucas, did you have a chance to look at the Bali proposal?"], ["Paris Long Weekend not opened · sent 4 days ago", "Resend", "Hi Daniel, resending your Paris proposal in case it got lost."], ["Iceland Northern Lights expires in 2 days", "Remind", "Hi Priya, a quick reminder that your Iceland offer is valid until Friday."]];
function FollowUps() {
  const { ref, step, setStep } = useSteps(ATTN.length, 2200);
  return (
    <div ref={ref} className="grid gap-3 sm:grid-cols-[1.1fr_1fr]">
      <ul className="space-y-1.5">
        {ATTN.map(([t, a], i) => (
          <li key={t}>
            <button type="button" onClick={() => setStep(i)} className={cn("flex w-full items-center gap-2.5 rounded-xl border bg-background/70 px-3 py-2 text-start transition-all duration-300", step === i && "border-amber-500/40 bg-amber-500/[0.06]")}>
              <span className={cn("size-1.5 shrink-0 rounded-full", step === i ? "bg-amber-500" : "bg-muted-foreground/40")} />
              <span className="min-w-0 flex-1 truncate text-[12px]">{t}</span>
              <span className="text-[11px] font-medium text-primary">{a}</span>
            </button>
          </li>
        ))}
      </ul>
      <Mini className="p-3">
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><MessageCircle className="size-3.5 text-[#25D366]" /> Ready-made message</p>
        <p key={step} className={cn("mt-2 rounded-lg bg-[#e7fbe9] p-2.5 text-[12px] leading-relaxed text-[#0b2e13]", IN)}>{ATTN[step]![2]}</p>
      </Mini>
    </div>
  );
}

/* ─── Extensions strip ───────────────────────────────────────────── */
function ExtensionsStrip() {
  const list = [...EXTENSIONS, ...EXTENSIONS];
  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
      <ul className="flex w-max gap-2.5 motion-safe:animate-[globe-spin_60s_linear_infinite] hover:[animation-play-state:paused]">
        {list.map((e, i) => (
          <li key={`${e.id}-${i}`} aria-hidden={i >= EXTENSIONS.length} className="flex items-center gap-2.5 rounded-xl border bg-background/70 py-2 ps-2 pe-3.5">
            <span className="grid size-8 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${e.accent} 14%, transparent)`, color: e.accent }}><e.icon className="size-4" /></span>
            <span className="text-[12.5px] font-medium whitespace-nowrap">{e.name}</span>
            {e.availability === "coming_soon" && <span className="rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Soon</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ─── Grid ───────────────────────────────────────────────────────── */
export function BentoGrid() {
  const live = EXTENSIONS.filter((e) => e.availability !== "coming_soon").length;
  return (
    <div className="grid gap-4 lg:grid-cols-12">
      <Card className="lg:col-span-7" icon={ClipboardPaste} title="Smart Paste" body="Paste a supplier message. Hotels, dates, travelers, meals and prices become structured fields — nothing guessed."><SmartPaste /></Card>
      <Card className="lg:col-span-5" icon={MonitorSmartphone} title="Quotation builder" body="See exactly what your client sees. A split-screen editor with a live customer preview as you type."><LivePreview /></Card>
      <Card className="lg:col-span-4" icon={Workflow} title="Automated workflows" body="Let the busywork run itself. Triggers and actions for notifications, follow-ups and messages — plus AI drafts on Business."><Workflows /></Card>
      <Card className="lg:col-span-8" icon={KanbanSquare} title="Sales pipeline" body="Know where every deal stands. Quotations move from draft to accepted as customers respond."><Pipeline /></Card>
      <Card className="lg:col-span-5" icon={Users} title="Customer management" body="Every client, every trip. Preferences, history, consent and follow-ups in one profile."><Crm /></Card>
      <Card className="lg:col-span-7" icon={BarChart3} title="Business analytics" label="Sample data" body="Decide with numbers. Quotation volume, acceptance rate and average value at a glance."><Analytics /></Card>
      <Card className="lg:col-span-4" icon={Percent} title="Profit & margins" body="Profit you can see. Pick a markup — price, margin and profit update instantly, and stay private."><SmartPricing /></Card>
      <Card className="lg:col-span-4" icon={Library} title="Saved packages" body="Build once, reuse forever. Start any quotation from a package in your library."><Packages /></Card>
      <Card className="lg:col-span-4" icon={Eye} title="Quotation tracking" body="Know when they look. Views, first and last opened, and every response."><Tracking /></Card>
      <Card className="lg:col-span-7" icon={Sparkles} title="Follow-up management" body="No warm lead goes quiet. Suggestions for viewed, unopened and expiring proposals, with a message ready to send."><FollowUps /></Card>
      <Card className="lg:col-span-5" icon={Palette} title="Custom branding" body="Your brand, not ours. Logo, colours and templates on every proposal — pick a theme."><Branding /></Card>
      <Card className="lg:col-span-12" icon={Puzzle} title="Extensions marketplace" body={`Add what your agency needs. ${live} extensions available today, with more clearly marked as coming soon.`}>
        <ExtensionsStrip />
        <Link href="/integrations" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline">Explore extensions & integrations <ArrowRight className="size-3.5" /></Link>
      </Card>
    </div>
  );
}
