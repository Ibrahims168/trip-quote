"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Minus, Sparkles } from "lucide-react";
import { PLANS, type PlanDef } from "@/lib/plans";
import { SOON_FEATURES, aiRequestsFor, extensionsFor, planSummaries } from "@/lib/marketing";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* Everything on this page is derived from lib/plans, the AI allowance and the
 * extension registry, so it can never disagree with what the app enforces. */

type Cell = boolean | string;
interface Row { label: string; value: (p: PlanDef) => Cell; soon?: boolean }
const fmt = (n: number) => n.toLocaleString("en-US");

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "Usage",
    rows: [
      { label: "Quotations per month", value: (p) => (p.quoteLimit === null ? "Unlimited" : String(p.quoteLimit)) },
      { label: "AI requests per month", value: (p) => (aiRequestsFor(p.id) ? fmt(aiRequestsFor(p.id)) : false) },
      { label: "Extensions available", value: (p) => String(extensionsFor(p.id).length) },
      { label: "Team members", value: (p) => (p.can.team ? "Multiple" : "1"), soon: true },
    ],
  },
  {
    title: "Create",
    rows: [
      { label: "Quick Create & Smart Paste", value: () => true },
      { label: "Live preview editor, autosave & library", value: () => true },
      { label: "Premium quotation templates", value: (p) => p.can.premiumTemplates },
      { label: "TripQuote AI (drafts, itineraries, reviews, messages)", value: (p) => p.can.ai },
    ],
  },
  {
    title: "Brand",
    rows: [
      { label: "Your logo & brand colours", value: (p) => p.can.branding },
      { label: "Full white-label (no TripQuote mention)", value: (p) => p.can.whiteLabel },
      { label: "Custom domain", value: (p) => p.can.customDomain, soon: true },
    ],
  },
  {
    title: "Sell & track",
    rows: [
      { label: "Interactive customer page & online acceptance", value: () => true },
      { label: "PDF download for customers", value: (p) => p.can.pdf },
      { label: "View & acceptance tracking", value: (p) => p.can.tracking },
      { label: "Customer management", value: (p) => p.can.customers },
      { label: "Advanced analytics", value: (p) => p.can.analytics },
    ],
  },
];

const Soon = () => <span className="ms-1.5 rounded-full bg-amber-100 px-1.5 py-px align-middle text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Soon</span>;
const CellView = ({ v }: { v: Cell }) => (typeof v === "string" ? <span className="font-medium tabular-nums">{v}</span> : v ? <Check className="mx-auto size-4 text-primary" aria-label="Included" /> : <Minus className="mx-auto size-4 text-muted-foreground/50" aria-label="Not included" />);

export function PricingTable() {
  const [yearly, setYearly] = useState(true);
  const summaries = planSummaries();
  return (
    <div>
      <div className="mb-10 flex justify-center">
        <div className="inline-flex items-center rounded-full border bg-card p-1 text-sm" role="radiogroup" aria-label="Billing period">
          <button type="button" role="radio" aria-checked={!yearly} onClick={() => setYearly(false)} className={cn("rounded-full px-4 py-1.5 transition", !yearly && "bg-foreground text-background")}>Monthly</button>
          <button type="button" role="radio" aria-checked={yearly} onClick={() => setYearly(true)} className={cn("rounded-full px-4 py-1.5 transition", yearly && "bg-foreground text-background")}>
            Annual <span className={cn("ms-1 text-xs", yearly ? "opacity-80" : "text-success")}>2 months free</span>
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {summaries.map(({ plan: p, quotations, aiRequests, extensions, team }) => {
          const featured = p.id === "professional";
          const price = yearly ? Math.round((p.yearly / 12) * 100) / 100 : p.monthly;
          return (
            <div key={p.id} className={cn("relative flex flex-col rounded-2xl border bg-card p-6 sm:p-7", featured && "border-primary/60 shadow-[0_30px_80px_-40px_rgba(51,85,214,0.55)] ring-1 ring-primary/40")}>
              {featured && <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-0.5 text-xs font-medium text-white">Recommended</span>}
              <h3 className="text-lg font-semibold">{p.name}</h3>
              <p className="mt-1 min-h-10 text-sm text-muted-foreground">{p.tagline}</p>
              <p className="mt-5 flex items-baseline gap-1">
                <span className="text-[2.6rem] leading-none font-semibold tracking-tight tabular-nums">${Number.isInteger(price) ? price : price.toFixed(2)}</span>
                <span className="text-sm text-muted-foreground">/month</span>
              </p>
              <p className="mt-1.5 h-5 text-xs text-muted-foreground">{p.monthly === 0 ? "Free forever · no card required" : yearly ? `Billed $${p.yearly} yearly` : "Billed monthly"}</p>
              <Button asChild variant={featured ? "default" : "outline"} className="group mt-5" size="lg">
                <Link href={p.id === "free" ? "/signup" : `/signup?plan=${p.id}&interval=${yearly ? "year" : "month"}`}>
                  {p.id === "free" ? "Get started free" : `Start with ${p.name}`} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Button>
              <dl className="mt-6 grid grid-cols-2 gap-x-3 gap-y-3 rounded-xl bg-muted/50 p-3.5 text-[12.5px]">
                <div><dt className="text-muted-foreground">Quotations</dt><dd className="font-medium">{quotations}</dd></div>
                <div><dt className="text-muted-foreground">AI requests</dt><dd className="flex items-center gap-1 font-medium">{aiRequests ? <><Sparkles className="size-3 text-[#7c6cf0]" />{fmt(aiRequests)} / month</> : "—"}</dd></div>
                <div><dt className="text-muted-foreground">Extensions</dt><dd className="font-medium">{extensions} available</dd></div>
                <div><dt className="text-muted-foreground">Team</dt><dd className="font-medium">{team.label}{team.soon && <Soon />}</dd></div>
              </dl>
              <ul className="mt-5 space-y-2.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-primary" /><span>{f}{SOON_FEATURES.has(f) && <Soon />}</span></li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <details className="group mt-8 overflow-hidden rounded-2xl border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between px-6 py-4 font-medium">
          Compare all features
          <span className="grid size-6 place-items-center rounded-full border text-muted-foreground transition-transform duration-300 group-open:rotate-45" aria-hidden>+</span>
        </summary>
        <div className="border-t"><PlanComparison /></div>
      </details>
    </div>
  );
}

/** Grouped feature comparison from the real plan definitions (shared by the homepage and Billing). */
export function PlanComparison({ current }: { current?: string }) {
  const plans = Object.values(PLANS);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[580px] text-sm">
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="px-5 py-3 font-medium text-muted-foreground">Feature</th>
            {plans.map((p) => <th key={p.id} scope="col" className={cn("px-4 py-3 text-center font-semibold", p.id === current && "text-primary")}>{p.name}{p.id === current && <span className="block text-[10px] font-medium">Current</span>}</th>)}
          </tr>
        </thead>
        {GROUPS.map((g) => (
          <tbody key={g.title} className="divide-y border-b last:border-0">
            <tr><th scope="rowgroup" colSpan={plans.length + 1} className="bg-muted/40 px-5 py-2 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{g.title}</th></tr>
            {g.rows.map((r) => (
              <tr key={r.label} className="hover:bg-muted/30">
                <th scope="row" className="px-5 py-2.5 text-left font-normal">{r.label}{r.soon && <Soon />}</th>
                {plans.map((p) => <td key={p.id} className="px-4 py-2.5 text-center"><CellView v={r.value(p)} /></td>)}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
