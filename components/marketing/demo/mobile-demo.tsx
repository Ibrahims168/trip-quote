"use client";
import { useEffect, useRef, useState } from "react";
import { BedDouble, CalendarDays, Car, Check, CheckCircle2, ClipboardPaste, Eye, Lightbulb, Loader2, Lock, MessageCircle, Plane, Plus, Search, Send, Sparkles, Ticket } from "lucide-react";
import { LogoMark } from "@/components/logo";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { AI_DAYS, DEMO_CUSTOMERS, DEMO_DASHBOARD, DEMO_LINES, IMG, PASTE_FIELDS, SUPPLIER_MESSAGE, demoTotals } from "./demo-data";
import { STEPS } from "./steps";
import { DemoControls } from "./controls";

const STEP_MS = 3800;
const usd = (n: number) => formatMoney(n, "USD").replace(/\.00$/, "");
const ICON = { hotel: BedDouble, transfer: Car, flight: Plane, activity: Ticket } as const;

function Row({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-[13px]", className)}>{children}</div>;
}

/** One readable, phone-native view per demo step. */
function View({ i }: { i: number }) {
  const id = STEPS[i]!.id;
  const totals = demoTotals({ lines: DEMO_LINES.length, markup: 20 });
  switch (id) {
    case "workspace":
    case "new":
      return (
        <div className="space-y-2.5">
          <p className="text-[18px] font-semibold tracking-tight">Good morning, Sophie</p>
          <div className="grid grid-cols-2 gap-2">
            {[["Open pipeline", "$6,800"], ["Won · 30 days", "$6,240"]].map(([k, v]) => <div key={k} className="rounded-xl border bg-card p-3"><p className="text-[11px] text-muted-foreground">{k}</p><p className="text-[17px] font-semibold tabular-nums">{v}</p></div>)}
          </div>
          <Row><Lightbulb className="size-4 text-amber-500" /><span className="flex-1">New enquiry: Emma Clarke · Thailand</span></Row>
          <div className={cn("flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary text-[14px] font-medium text-white transition-shadow", id === "new" && "animate-[pulse-ring_1.4s_ease-out_infinite]")}><Plus className="size-4" /> New quotation</div>
        </div>
      );
    case "click":
      return (
        <div className="space-y-2.5">
          <p className="text-[11px] text-muted-foreground">Quotations / New</p>
          <p className="text-[18px] font-semibold tracking-tight">New quotation</p>
          {["Trip details", "Itinerary", "Services & pricing"].map((t, k) => <Row key={t} className={k === 0 ? "border-primary/50" : "opacity-60"}><span className="grid size-6 place-items-center rounded-full bg-muted text-[11px] font-semibold">{k + 1}</span>{t}</Row>)}
          <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><Check className="size-3.5 text-success" /> Autosaves as you work</p>
        </div>
      );
    case "customer":
      return (
        <div className="space-y-2">
          <p className="text-[13px] font-semibold">Customer</p>
          <Row className="border-primary/50"><Search className="size-4 text-muted-foreground" />Emm<span className="h-4 w-px animate-[caret-blink_1s_steps(1)_infinite] bg-foreground" /></Row>
          {DEMO_CUSTOMERS.slice(0, 2).map((c, k) => (
            <Row key={c.name} className={k === 0 ? "bg-primary-soft/60 border-primary/40" : ""}>
              <span className="grid size-7 place-items-center rounded-full bg-muted text-[10.5px] font-semibold">{c.initials}</span>
              <span className="min-w-0 flex-1"><span className="block font-medium">{c.name}</span><span className="block truncate text-[11px] text-muted-foreground">{c.meta}</span></span>
              {k === 0 && <Check className="size-4 text-success" />}
            </Row>
          ))}
        </div>
      );
    case "trip":
      return (
        <div className="space-y-2.5">
          <p className="text-[13px] font-semibold">Where & when</p>
          <Row>Bangkok, Thailand</Row>
          <Row><CalendarDays className="size-4 text-muted-foreground" />14 Mar → 21 Mar · 8 days</Row>
          <div className="flex flex-wrap gap-1.5">{["5 nights", "7 nights", "10 nights"].map((n) => <span key={n} className={cn("rounded-full border px-3 py-1 text-[12px]", n === "7 nights" ? "border-primary bg-primary text-white" : "text-muted-foreground")}>{n}</span>)}</div>
          <div className="flex flex-wrap gap-1.5">{["Solo", "Couple", "Family"].map((n) => <span key={n} className={cn("rounded-full border px-3 py-1 text-[12px]", n === "Couple" ? "border-primary bg-primary text-white" : "text-muted-foreground")}>{n}</span>)}</div>
          <p className="text-[12px] text-muted-foreground">2 adults · Suggested: 1 double room</p>
        </div>
      );
    case "paste":
      return (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold"><ClipboardPaste className="size-4 text-primary" /> Smart Paste</p>
          <div className="whitespace-pre-line rounded-xl border bg-muted/50 p-2.5 font-mono text-[11px] leading-relaxed">{SUPPLIER_MESSAGE}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {PASTE_FIELDS.slice(0, 6).map(([k, v], n) => <div key={k} className="animate-[fade-up_300ms_ease-out_both] rounded-lg border bg-card px-2 py-1.5 text-[11px]" style={{ animationDelay: `${n * 120}ms` }}><span className="text-muted-foreground">{k}</span><b className="block truncate font-medium">{v}</b></div>)}
          </div>
        </div>
      );
    case "ai":
      return (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold"><Sparkles className="size-4 text-[#7c6cf0]" /> Itinerary · AI draft</p>
          {AI_DAYS.slice(0, 6).map(([t], n) => (
            <Row key={t} className="animate-[fade-up_300ms_ease-out_both] py-2" ><span className="w-11 shrink-0 rounded bg-primary-soft px-1 text-center text-[10px] font-semibold text-primary">Day {n + 1}</span><span className="truncate">{t}</span></Row>
          ))}
          <p className="text-[11.5px] text-muted-foreground">Review and edit before sending.</p>
        </div>
      );
    case "services":
      return (
        <div className="space-y-1.5">
          <p className="text-[13px] font-semibold">Services</p>
          {DEMO_LINES.map((l) => { const I = ICON[l.category]; return <Row key={l.title} className="py-2"><I className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{l.title}</span><span className="text-[11.5px] text-muted-foreground tabular-nums">{usd(l.cost * l.qty)}</span></Row>; })}
          <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground"><Lock className="size-3" /> Supplier costs stay private</p>
        </div>
      );
    case "pricing":
      return (
        <div className="space-y-2">
          <p className="text-[13px] font-semibold">Pricing</p>
          <div className="flex gap-1.5">{[10, 15, 20, 25].map((m) => <span key={m} className={cn("flex-1 rounded-lg border py-1.5 text-center text-[12px]", m === 20 ? "border-primary bg-primary/10 font-medium text-primary" : "text-muted-foreground")}>{m}%</span>)}</div>
          <Row className="justify-between"><span className="text-muted-foreground">Supplier cost</span><b className="tabular-nums">{usd(totals.cost)}</b></Row>
          <Row className="justify-between"><span className="text-muted-foreground">Selling price</span><b className="text-[16px] tabular-nums">{usd(totals.price!)}</b></Row>
          <Row className="justify-between bg-emerald-500/[0.07]"><span className="text-muted-foreground">Profit · margin</span><b className="text-success tabular-nums">{usd(totals.profit!)} · {totals.margin!.toFixed(1)}%</b></Row>
        </div>
      );
    case "generate":
      return (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-[14px] font-semibold"><Loader2 className="size-4 animate-spin text-primary" /> Generating quotation…</p>
          {["Itinerary and day-by-day plan", "Hotels, flights, transfers & activities", "Your branding", "Customer total · costs removed"].map((x, n) => <Row key={x} className="animate-[fade-up_300ms_ease-out_both]"><Check className="size-4 text-success" /><span style={{ animationDelay: `${n * 200}ms` }}>{x}</span></Row>)}
        </div>
      );
    case "preview":
      return (
        <div className="overflow-hidden rounded-2xl border bg-white text-[#0b1b33]">
          <div className="relative h-32 bg-cover bg-center" style={{ backgroundImage: `url(${IMG.bangkok.replace("w=1600", "w=640")})` }}>
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
            <p className="absolute bottom-2.5 left-3 text-[17px] font-semibold text-white">Thailand Luxury Escape</p>
          </div>
          <div className="space-y-1.5 p-3 text-[12px]">
            <p className="text-slate-500">Prepared for Emma Clarke · 8 days · 2 travelers</p>
            {[["Day 1", "Arrival & sunset river cruise"], ["Day 2", "Temples & the Grand Palace"], ["Day 3", "Ayutthaya with a private guide"]].map(([d, t]) => <p key={d} className="flex gap-2"><b className="text-[#3355d6]">{d}</b>{t}</p>)}
            <div className="flex items-center justify-between border-t pt-2"><span className="text-slate-500">Total</span><b className="text-[16px]">{usd(totals.price!)}</b></div>
            <span className="block rounded-lg bg-[#3355d6] py-2 text-center font-medium text-white">Accept proposal</span>
          </div>
        </div>
      );
    case "share":
      return (
        <div className="space-y-2.5">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold"><Send className="size-4 text-primary" /> Share with Emma</p>
          <div className="grid grid-cols-3 gap-1.5 text-[11.5px]">{["Copy link", "Email", "WhatsApp"].map((c) => <span key={c} className={cn("rounded-lg border py-2 text-center", c === "WhatsApp" && "border-[#25D366] bg-[#25D366]/10 font-medium")}>{c}</span>)}</div>
          <div className="rounded-xl bg-[#e7fbe9] p-3 text-[12.5px] leading-relaxed text-[#0b2e13]">Hi Emma! Here is your travel proposal “Thailand Luxury Escape” from Lumen Travel Co.: <u>lumentravel.example/q/8f2c…</u></div>
          <p className="text-[11.5px] text-muted-foreground">Opens WhatsApp — nothing is sent until you press send.</p>
        </div>
      );
    default:
      return (
        <div className="space-y-2">
          <Row className="justify-between"><span><b className="block font-medium">Thailand Luxury Escape</b><span className="text-[11px] text-muted-foreground">{DEMO_DASHBOARD[0]!.ref} · Emma Clarke</span></span><span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">Accepted</span></Row>
          {[[MessageCircle, "Shared on WhatsApp", "09:42"], [Eye, "Emma opened the proposal", "09:51"], [Eye, "Opened again · 2 views", "13:05"], [CheckCircle2, "Emma accepted the quotation", "13:12"]].map(([I, t, w], n) => {
            const Icon = I as typeof Eye;
            return <Row key={String(t)} className="animate-[fade-up_300ms_ease-out_both] py-2"><Icon className={cn("size-4", n === 3 ? "text-success" : "text-violet-500")} /><span className="flex-1">{String(t)}</span><span className="text-[11px] text-muted-foreground">{String(w)}</span></Row>;
          })}
        </div>
      );
  }
}

export function MobileDemo() {
  const [pos, setPos] = useState({ i: 0, p: 0 });
  const [playing, setPlaying] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const visible = useRef(true);
  const last = STEPS.length - 1;
  const { i, p } = pos;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { visible.current = e!.isIntersecting; }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      if (!visible.current || document.hidden) return;
      setPos(({ i, p }) => {
        const next = p + 100 / STEP_MS;
        if (next < 1) return { i, p: next };
        return i >= last ? { i, p: 1 } : { i: i + 1, p: 0 };
      });
    }, 100);
    return () => clearInterval(t);
  }, [playing, last]);
  useEffect(() => { if (i === last && p >= 1) setPlaying(false); }, [i, p, last]);

  const go = (k: number) => setPos({ i: Math.max(0, Math.min(last, k)), p: 0 });
  const done = i === last && p >= 1;

  return (
    <div ref={ref}>
      <div className="mx-auto max-w-[420px] overflow-hidden rounded-[28px] border bg-background shadow-[0_40px_90px_-40px_rgba(15,23,42,0.5)]">
        <div className="flex items-center gap-2 border-b bg-sidebar px-4 py-3">
          <LogoMark className="size-5" />
          <span className="text-[13px] font-semibold">TripQuote</span>
          <span className="ms-auto rounded-full bg-foreground/80 px-2 py-0.5 text-[10px] font-medium text-background">Demo · sample data</span>
        </div>
        <div className="h-[372px] overflow-hidden p-4" role="img" aria-label={`Step ${i + 1} of ${STEPS.length}: ${STEPS[i]!.label}. ${STEPS[i]!.caption}`}>
          <div key={i} className="animate-[fade-up_350ms_cubic-bezier(0.2,0.7,0.2,1)]" aria-hidden><View i={i} /></div>
        </div>
      </div>
      <DemoControls
        compact
        playing={playing}
        done={done}
        index={i}
        onToggle={() => { if (done) { go(0); setPlaying(true); } else setPlaying(!playing); }}
        onPrev={() => go(i - 1)}
        onNext={() => go(i + 1)}
        onReplay={() => { go(0); setPlaying(true); }}
        onJump={go}
        segProgress={(k) => (k < i ? 1 : k > i ? 0 : p)}
      />
    </div>
  );
}
