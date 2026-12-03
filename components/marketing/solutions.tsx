"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Building, Building2, Check, Crown, Globe2, Map, UserRound } from "lucide-react";
import { PLANS, type PlanTier } from "@/lib/plans";
import { cn } from "@/lib/utils";

interface Audience { id: string; icon: LucideIcon; who: string; title: string; body: string; points: [string, string][]; plan: PlanTier; note?: string }

/** Every point maps to a feature that exists in the product today. */
const AUDIENCES: Audience[] = [
  {
    id: "solution-agents", icon: UserRound, who: "Independent travel agents", plan: "professional",
    title: "Look like an agency of fifty.",
    body: "You are the sales team, the operations team and the designer. TripQuote removes the typing and formatting so you can spend the time with clients.",
    points: [["Quick Create & Smart Paste", "A complete quotation from a few choices or a supplier message"], ["Your own branding", "Logo, colours and template on every proposal"], ["WhatsApp sharing", "Send proposals from the channel your clients already use"], ["Start free", `${PLANS.free.quoteLimit} quotations a month on the Free plan`]],
  },
  {
    id: "solution-small", icon: Building2, who: "Small travel agencies", plan: "professional",
    title: "One consistent way to quote.",
    body: "Every proposal leaves the agency looking the same — same template, same policies, same pricing logic — whoever built it.",
    points: [["Shared library", "Packages, hotels, services and policies in one place"], ["Customer management", "Profiles, history and follow-up suggestions"], ["Profit Manager", "Margin warnings before you sell below cost"], ["Activity tracking", "Know when a client opens a proposal"]],
  },
  {
    id: "solution-large", icon: Building, who: "Large travel agencies", plan: "business",
    title: "Visibility across the whole pipeline.",
    body: "Pipeline, win rate and profit across every quotation, with automations and integrations that connect TripQuote to the rest of your stack.",
    points: [["Advanced analytics", "Win rate, profit and top destinations"], ["Automations", "Triggers and actions for follow-ups, notifications and messages"], ["Roles & 2FA", "Owner, admin and agent roles with two-factor sign-in"], ["Developer API & webhooks", "Connect Zapier, Make or your own systems"]],
    note: "Inviting multiple team members — coming soon",
  },
  {
    id: "solution-operators", icon: Map, who: "Tour operators", plan: "professional",
    title: "Packages you build once.",
    body: "Turn your signature tours into reusable packages and adapt them for each departure, group or partner in minutes.",
    points: [["Saved packages", "Day-by-day itineraries ready to reuse"], ["Package types", "Honeymoon, family, adventure, luxury and more"], ["Per-quotation margins", "Cost, markup and profit on every quotation"], ["Smart Import", "Screenshots and PDFs into editable services (Business)"]],
  },
  {
    id: "solution-dmc", icon: Globe2, who: "Destination management companies", plan: "business",
    title: "Proposals partners understand.",
    body: "Quote agencies and travellers abroad in their currency and language, with one secure link per proposal.",
    points: [["Six currencies", "USD, EUR, GBP, ILS, AED and THB"], ["Multilingual pages", "English, Arabic and Hebrew with right-to-left layout"], ["White-label on Business", "No TripQuote mention on your proposals"], ["Supplier imports", "Smart Paste and Smart Import for partner rates"]],
  },
  {
    id: "solution-luxury", icon: Crown, who: "Luxury travel planners", plan: "business",
    title: "A proposal that feels like the trip.",
    body: "Editorial templates, destination photography and a calm, mobile-first page your clients will want to show their friends.",
    points: [["Editorial template", "Elegant typography and full-bleed imagery"], ["AI writing assistant", "Warm, luxury or concise tone in three languages"], ["Private margins", "Costs never appear on the client page"], ["Online acceptance", "Clients accept or request changes in one tap"]],
  },
];

export function Solutions() {
  const [i, setI] = useState(0);
  // Deep links from the navigation (/#solution-dmc) select the matching audience
  useEffect(() => {
    const sync = () => { const k = AUDIENCES.findIndex((x) => `#${x.id}` === window.location.hash); if (k >= 0) setI(k); };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const a = AUDIENCES[i]!;
  const plan = PLANS[a.plan];
  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-10">
      <ul className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0" role="tablist" aria-label="Business types">
        {AUDIENCES.map((x, k) => (
          <li key={x.id} id={x.id} className="shrink-0 scroll-mt-28">
            <button type="button" role="tab" aria-selected={i === k} aria-controls="solution-panel" onClick={() => setI(k)} className={cn("flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-start transition-colors", i === k ? "border-foreground/15 bg-card shadow-sm" : "border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground")}>
              <span className={cn("grid size-8 place-items-center rounded-lg border bg-background transition-colors", i === k && "border-primary/30 text-primary")}><x.icon className="size-4" /></span>
              <span className="text-[14px] font-medium whitespace-nowrap">{x.who}</span>
            </button>
          </li>
        ))}
      </ul>
      <div id="solution-panel" role="tabpanel" key={a.id} className="animate-[fade-up_400ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-3xl border bg-card p-6 sm:p-8">
        <p className="text-[13px] font-medium text-primary">{a.who}</p>
        <h3 className="mt-2 text-[1.7rem] leading-tight font-semibold tracking-[-0.02em]">{a.title}</h3>
        <p className="mt-3 max-w-2xl text-[15.5px] leading-relaxed text-muted-foreground">{a.body}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {a.points.map(([t, d]) => (
            <li key={t} className="flex gap-3 rounded-xl border bg-background/60 p-3.5">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" />
              <span><b className="block text-[14px] font-medium">{t}</b><span className="text-[13px] text-muted-foreground">{d}</span></span>
            </li>
          ))}
        </ul>
        {a.note && <p className="mt-4 inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11.5px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">{a.note}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t pt-5">
          <p className="text-[13.5px] text-muted-foreground">Suggested plan: <b className="font-semibold text-foreground">{plan.name}</b> · ${plan.monthly}/month</p>
          <Link href={`/signup?plan=${plan.id}&interval=month`} className="group ms-auto inline-flex items-center gap-1.5 text-[13.5px] font-medium text-primary">Start with {plan.name} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></Link>
        </div>
      </div>
    </div>
  );
}
