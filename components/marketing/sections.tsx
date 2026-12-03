"use client";
import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { BedDouble, Calculator, ClipboardPaste, FileSpreadsheet, FileText, FolderOpen, Library, MessageCircle, Palette, Plane, Repeat, Send, Sparkles, Users, Wand2, X } from "lucide-react";
import { Segmented } from "@/components/ui/choice";
import { cn } from "@/lib/utils";

/* ─── Before / after ─────────────────────────────────────────────── */
const PAIRS: { before: [LucideIcon, string, string]; after: [LucideIcon, string, string] }[] = [
  { before: [FileSpreadsheet, "Multiple spreadsheets", "pricing_v7_FINAL.xlsx, hotels_2026.xlsx…"], after: [FolderOpen, "One centralized workspace", "Quotations, customers and packages together"] },
  { before: [MessageCircle, "Unorganized supplier messages", "Rates buried in email and WhatsApp threads"], after: [ClipboardPaste, "Intelligent supplier data processing", "Smart Paste and Smart Import turn them into fields"] },
  { before: [Calculator, "Manual calculations", "Re-adding totals and margins by hand"], after: [Sparkles, "Automatic calculations", "Price, profit and margin update as you edit"] },
  { before: [Repeat, "Repetitive data entry", "Retyping the same hotels and itineraries"], after: [Library, "Reusable travel packages", "Start from a saved package or library item"] },
  { before: [FileText, "Inconsistent quotation designs", "A different Word file for every agent"], after: [Palette, "Professional branded quotations", "Your logo, colours and template on every page"] },
  { before: [Send, "Difficult customer follow-ups", "No idea who opened what, or when"], after: [Users, "Organized customer management", "Profiles, history, tracking and follow-up suggestions"] },
];

export function BeforeAfter() {
  const [side, setSide] = useState<"before" | "after">("after");
  return (
    <div>
      <div className="mb-6 flex justify-center md:hidden">
        <Segmented label="Workflow" value={side} onChange={setSide} options={[{ value: "before", label: "Traditional" }, { value: "after", label: "With TripQuote" }]} className="[&_button]:h-8 [&_button]:px-4 [&_button]:text-[13px]" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className={cn("rounded-3xl border border-dashed bg-muted/40 p-5 sm:p-6", side === "after" && "max-md:hidden")}>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-muted-foreground"><X className="size-4" /> The traditional way</p>
          <ul className="mt-4 space-y-2">
            {PAIRS.map(({ before: [Icon, t, d] }, i) => (
              <li key={t} data-reveal style={{ "--reveal-delay": `${i * 50}ms` } as React.CSSProperties} className={cn("flex items-start gap-3 rounded-xl border bg-card/70 px-4 py-3 opacity-90", i % 2 ? "md:-rotate-[0.4deg]" : "md:rotate-[0.5deg]")}>
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span><span className="block text-[14px] font-medium text-muted-foreground line-through decoration-muted-foreground/40">{t}</span><span className="block text-[12.5px] text-muted-foreground/80">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <div className={cn("relative rounded-3xl border bg-card p-5 shadow-[0_30px_80px_-50px_rgba(51,85,214,0.5)] sm:p-6", side === "before" && "max-md:hidden")}>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-primary"><Wand2 className="size-4" /> With TripQuote</p>
          <ul className="mt-4 space-y-2">
            {PAIRS.map(({ after: [Icon, t, d] }, i) => (
              <li key={t} data-reveal style={{ "--reveal-delay": `${150 + i * 60}ms` } as React.CSSProperties} className="flex items-start gap-3 rounded-xl border bg-background px-4 py-3">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><Icon className="size-3.5" /></span>
                <span><span className="block text-[14px] font-medium">{t}</span><span className="block text-[12.5px] text-muted-foreground">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ─── How it works ───────────────────────────────────────────────── */
function useInView<T extends HTMLElement>(threshold = 0.3) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setSeen(true);
    const io = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold });
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return { ref, seen };
}

function StepImport({ on }: { on: boolean }) {
  return (
    <div className="space-y-1.5 text-[12px]">
      {[[Sparkles, "Start from scratch", "Blank or Quick Create"], [Library, "Use a saved package", "Bali honeymoon · 9 days"], [ClipboardPaste, "Import a supplier offer", "Smart Paste or Smart Import"]].map(([I, t, d], i) => {
        const Icon = I as LucideIcon;
        return (
          <div key={String(t)} className={cn("flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2 transition-all duration-500", i === 2 && on && "border-primary/40 bg-primary-soft/50")} style={{ transitionDelay: `${300 + i * 120}ms` }}>
            <Icon className={cn("size-3.5", i === 2 && on ? "text-primary" : "text-muted-foreground")} />
            <span className="flex-1"><b className="block font-medium">{String(t)}</b><span className="text-[11px] text-muted-foreground">{String(d)}</span></span>
          </div>
        );
      })}
    </div>
  );
}
function StepPersonalize({ on }: { on: boolean }) {
  return (
    <div className="space-y-2 text-[12px]">
      <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2"><Plane className="size-3.5 text-muted-foreground" /><span className="flex-1">Return flights LHR – BKK</span><span className="text-muted-foreground">×2</span></div>
      <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2"><BedDouble className="size-3.5 text-muted-foreground" /><span className="flex-1">Riverside Grand · 7 nights</span></div>
      <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2">
        <span className="text-muted-foreground">Brand</span>
        <span className="flex gap-1">{["#3355d6", "#0f766e", "#b45309"].map((c, i) => <span key={c} className={cn("size-4 rounded-full transition-transform duration-500", on && i === 0 && "scale-125 ring-2 ring-offset-1 ring-offset-background")} style={{ background: c, ["--tw-ring-color" as string]: c }} />)}</span>
      </div>
      <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3 py-2"><span className="text-muted-foreground">Total</span><b className="tabular-nums">$4,584</b></div>
    </div>
  );
}
function StepShare({ on }: { on: boolean }) {
  const statuses = ["Sent", "Viewed", "Accepted"];
  const [k, setK] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setK((x) => Math.min(x + 1, statuses.length - 1)), 900);
    return () => clearInterval(t);
  }, [on, statuses.length]);
  return (
    <div className="space-y-2 text-[12px]">
      <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2"><MessageCircle className="size-3.5 text-[#25D366]" /><span className="flex-1 truncate">lumentravel.example/q/8f2c…</span></div>
      <div className="rounded-lg border bg-background px-3 py-2.5">
        <p className="flex items-center justify-between"><span className="font-medium">Thailand Luxury Escape</span><span key={k} className={cn("animate-[demo-pop_350ms_ease-out] rounded-full px-2 py-0.5 text-[10.5px] font-medium", k === 2 ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : k === 1 ? "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" : "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300")}>{statuses[k]}</span></p>
        <div className="mt-2 flex gap-1">{statuses.map((s, i) => <span key={s} className={cn("h-1 flex-1 rounded-full transition-colors duration-500", i <= k ? "bg-primary" : "bg-border")} />)}</div>
      </div>
    </div>
  );
}

const HOW = [
  { n: "01", title: "Import or create", body: "Start from scratch, use a saved package, or import a supplier offer.", Mini: StepImport },
  { n: "02", title: "Personalize", body: "Customize the itinerary, services, pricing, branding and customer information.", Mini: StepPersonalize },
  { n: "03", title: "Share and track", body: "Send a professional quotation and manage customer responses from the workspace.", Mini: StepShare },
];

export function HowItWorks() {
  const { ref, seen } = useInView<HTMLOListElement>(0.25);
  return (
    <ol ref={ref} className="relative grid gap-5 md:grid-cols-3 md:gap-6">
      {/* Route line connecting the stops */}
      <div className="pointer-events-none absolute top-[27px] right-[16.6%] left-[16.6%] hidden h-0.5 md:block" aria-hidden>
        <div className="absolute inset-0 border-t-2 border-dashed border-border" />
        <div className="absolute inset-y-0 left-0 bg-primary transition-[width] duration-[1600ms] ease-[cubic-bezier(0.65,0,0.35,1)]" style={{ width: seen ? "100%" : "0%", transitionDelay: "200ms" }} />
      </div>
      {HOW.map((s, i) => (
        <li key={s.n} className="relative">
          <div className="flex justify-center">
            <span className={cn("relative z-10 grid size-14 place-items-center rounded-full border bg-background font-mono text-[13px] font-medium transition-colors duration-500", seen && "border-primary text-primary")} style={{ transitionDelay: `${300 + i * 500}ms` }}>{s.n}</span>
          </div>
          <div className={cn("mt-5 rounded-2xl border bg-card p-5 transition-all duration-700", seen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0")} style={{ transitionDelay: `${200 + i * 450}ms` }}>
            <h3 className="text-[17px] font-semibold tracking-tight">{s.title}</h3>
            <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">{s.body}</p>
            <div className="mt-4"><s.Mini on={seen} /></div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ─── Final CTA: compact animated preview ────────────────────────── */
const LOOP = [
  { k: "Draft", cls: "bg-slate-100 text-slate-700", note: "Built with Smart Paste" },
  { k: "Sent", cls: "bg-blue-50 text-blue-700", note: "Shared on WhatsApp" },
  { k: "Viewed", cls: "bg-violet-50 text-violet-700", note: "Opened twice by Emma" },
  { k: "Accepted", cls: "bg-emerald-50 text-emerald-700", note: "Accepted online" },
];
export function MiniQuoteLoop() {
  const [k, setK] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setK(LOOP.length - 1);
    let visible = false;
    const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; }, { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    const t = setInterval(() => { if (visible) setK((x) => (x + 1) % LOOP.length); }, 1700);
    return () => { clearInterval(t); io.disconnect(); };
  }, []);
  const s = LOOP[k]!;
  return (
    <div ref={ref} className="mx-auto w-full max-w-[360px] rotate-[1.5deg] text-[#0b1b33]" aria-hidden>
      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_40px_80px_-30px_rgba(0,0,0,0.8)]">
        <div className="h-28 bg-cover bg-center" style={{ backgroundImage: "url(https://images.unsplash.com/photo-1528181304800-259b08848526?w=720&q=70)" }} />
        <div className="p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[15px] font-semibold tracking-tight">Thailand Luxury Escape</p>
            <span key={s.k} className={cn("animate-[demo-pop_350ms_ease-out] rounded-full px-2 py-0.5 text-[11px] font-medium", s.cls)}>{s.k}</span>
          </div>
          <p className="text-[12px] text-slate-500">Emma Clarke · 8 days · 2 travelers</p>
          <div className="mt-3 flex gap-1">{LOOP.map((x, i) => <span key={x.k} className={cn("h-1 flex-1 rounded-full transition-colors duration-500", i <= k ? "bg-[#3355d6]" : "bg-slate-200")} />)}</div>
          <div className="mt-3 flex items-center justify-between border-t pt-3"><span className="text-[12px] text-slate-500">Total</span><b className="text-[18px] tabular-nums">$4,584</b></div>
        </div>
      </div>
      <p key={s.note} className="mx-auto mt-4 w-fit animate-[fade-up_400ms_ease-out] rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[12px] text-white/75">{s.note}</p>
    </div>
  );
}
