"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { BedDouble, CheckCircle2, FileText, ListChecks, MessageCircle, MousePointerClick, Palette, Smartphone } from "lucide-react";
import { PublicQuoteView } from "@/components/quote/public-quote-view";
import { cn } from "@/lib/utils";
import { BrowserFrame, Stage } from "./demo/stage";
import { DEMO_AGENCY, THAILAND, demoQuote } from "./demo/demo-data";

/* ─── Customer-facing quotation showcase ─────────────────────────── */
const TEMPLATES = [
  { key: "editorial" as const, label: "Editorial", color: "#3355d6" },
  { key: "classic" as const, label: "Classic", color: "#0f766e" },
  { key: "minimal" as const, label: "Minimal", color: "#b45309" },
];

const SPOTS: { label: string; icon: LucideIcon; heading: RegExp | null; body: string }[] = [
  { label: "Branded cover", icon: Palette, heading: null, body: "Your logo, colours and template — not ours." },
  { label: "Day-by-day itinerary", icon: ListChecks, heading: /journey/i, body: "Photos, places and activities for every day." },
  { label: "Hotels, flights & transfers", icon: BedDouble, heading: /travel services/i, body: "Room type, meals, routes and vehicles, clearly laid out." },
  { label: "Inclusions & price", icon: CheckCircle2, heading: /what's included|price summary/i, body: "What's included, what isn't, and one clear total. Costs never appear." },
];

export function CustomerShowcase() {
  const [tpl, setTpl] = useState<(typeof TEMPLATES)[number]>(TEMPLATES[0]!);
  const [spot, setSpot] = useState(0);
  const [manual, setManual] = useState(false);
  const [offset, setOffset] = useState(0);
  const inner = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const data = useMemo(() => {
    const q = demoQuote(THAILAND).quote;
    return { ...q, agency: { ...DEMO_AGENCY, brand_color: tpl.color, quote_template: tpl.key } };
  }, [tpl]);

  // Scroll the desktop preview to the real section on the customer page
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const want = SPOTS[spot]!.heading;
    if (!want) return setOffset(0);
    const h = [...el.querySelectorAll("h2")].find((x) => want.test(x.textContent ?? ""));
    const scale = el.getBoundingClientRect().width / 1184 || 1;
    setOffset(h ? Math.max(0, (h.getBoundingClientRect().top - el.getBoundingClientRect().top) / scale - 70) : 0);
  }, [spot, tpl]);

  // Gentle auto-tour while visible, until the visitor takes over
  useEffect(() => {
    if (manual || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = false;
    const io = new IntersectionObserver(([e]) => { visible = e!.isIntersecting; }, { threshold: 0.35 });
    if (root.current) io.observe(root.current);
    const t = setInterval(() => { if (visible) setSpot((s) => (s + 1) % SPOTS.length); }, 3200);
    return () => { clearInterval(t); io.disconnect(); };
  }, [manual]);

  return (
    <div ref={root} className="grid gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-12">
      <div className="order-2 lg:order-1">
        <ul className="space-y-1" role="tablist" aria-label="Parts of the customer quotation">
          {SPOTS.map((s, i) => (
            <li key={s.label}>
              <button type="button" role="tab" aria-selected={spot === i} onClick={() => { setManual(true); setSpot(i); }} className={cn("group relative w-full rounded-xl px-4 py-3 text-start transition-colors", spot === i ? "bg-card shadow-[0_0_0_1px_var(--border)]" : "hover:bg-card/60")}>
                <span className={cn("absolute inset-y-3 start-0 w-0.5 rounded-full transition-colors", spot === i ? "bg-primary" : "bg-transparent")} />
                <span className="flex items-center gap-2.5 text-[14.5px] font-medium"><s.icon className={cn("size-4", spot === i ? "text-primary" : "text-muted-foreground")} />{s.label}</span>
                <span className={cn("grid transition-[grid-template-rows] duration-300", spot === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}><span className="overflow-hidden ps-[26px] pt-1 text-[13.5px] leading-snug text-muted-foreground">{s.body}</span></span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-6 border-t pt-5">
          <p className="text-[12px] font-medium text-muted-foreground">Template</p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Quotation template">
            {TEMPLATES.map((t) => (
              <button key={t.key} type="button" role="radio" aria-checked={tpl.key === t.key} onClick={() => { setManual(true); setTpl(t); }} className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] transition-colors", tpl.key === t.key ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground")}>
                <span className="size-2.5 rounded-full" style={{ background: t.color }} />{t.label}
              </button>
            ))}
          </div>
          <ul className="mt-6 space-y-2 text-[13.5px] text-muted-foreground">
            {[[Smartphone, "Mobile-friendly on any phone"], [MousePointerClick, "Accept online or request changes"], [FileText, "PDF download on paid plans"], [MessageCircle, "English, Arabic and Hebrew pages"]].map(([I, t]) => {
              const Icon = I as LucideIcon;
              return <li key={String(t)} className="flex items-center gap-2.5"><Icon className="size-4 text-primary" />{String(t)}</li>;
            })}
          </ul>
        </div>
      </div>

      <div className="relative order-1 min-w-0 pb-10 lg:order-2 lg:pe-14">
        <Stage label={`Customer quotation, ${tpl.label} template, desktop`} className="rounded-[18px] border bg-card/50 shadow-[0_40px_100px_-50px_rgba(15,23,42,0.5)]">
          <div className="h-full p-2">
            <BrowserFrame url="lumentravel.example/q/8f2c1a7e">
              <div className="h-full overflow-hidden bg-[#f7f8fb]">
                <div ref={inner} className="transition-transform duration-[900ms] ease-[cubic-bezier(0.45,0.05,0.25,1)]" style={{ width: 1184, transform: `translateY(-${offset}px)` }}>
                  <PublicQuoteView data={data} token="demo" embedded demo />
                </div>
              </div>
            </BrowserFrame>
          </div>
        </Stage>
        <div className="absolute end-0 bottom-0 w-[30%] max-w-[210px] min-w-[132px]">
          <div className="overflow-hidden rounded-[28px] border-[5px] border-foreground/90 bg-white shadow-[0_30px_60px_-20px_rgba(15,23,42,0.55)]">
            <Stage width={390} height={780} label={`Customer quotation, ${tpl.label} template, phone`}>
              <div className="h-full overflow-hidden"><PublicQuoteView data={data} token="demo" embedded demo /></div>
            </Stage>
          </div>
        </div>
      </div>
    </div>
  );
}

