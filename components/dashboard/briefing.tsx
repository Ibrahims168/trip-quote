"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Lightbulb, Lock, Sparkles, TrendingDown, TrendingUp, TriangleAlert, Info } from "lucide-react";
import { useOptionalCopilot } from "@/components/ai/copilot-context";
import { cn } from "@/lib/utils";
import type { Insight, InsightCategory } from "@/lib/dashboard/metrics";
import { EmptyState, WidgetCard } from "./frame";
import type { DashboardCan } from "./workspace";

const TONE = {
  positive: { icon: TrendingUp, cls: "text-emerald-600 dark:text-emerald-400" },
  warning: { icon: TriangleAlert, cls: "text-amber-600 dark:text-amber-400" },
  info: { icon: Info, cls: "text-sky-600 dark:text-sky-400" },
} as const;

const CATEGORY: Record<InsightCategory, string> = { urgent: "Urgent", change: "What changed", opportunity: "Opportunities", recommendation: "Recommended" };
const CAT_ORDER: InsightCategory[] = ["urgent", "change", "opportunity", "recommendation"];

/**
 * Daily briefing. Insights are plain rules over the workspace's own data — no
 * AI request, no credits. A deeper AI analysis is one click away and goes
 * through the normal Copilot (metered by the existing AI usage system).
 */
export function Briefing({ insights, can, rangeLabel }: { insights: Insight[]; can: DashboardCan; rangeLabel: string }) {
  const copilot = useOptionalCopilot();
  const ask = () => copilot?.launch("chat:Give me a short daily briefing for my travel agency: what needs attention today, which open quotations have the highest follow-up priority and why, and the 3 most valuable actions I should take. Use the figures TripQuote provides and explain the numbers behind each point.");
  const [openId, setOpenId] = useState<string | null>(null);
  let last: InsightCategory | null = null;
  const sorted = [...insights].sort((a, b) => CAT_ORDER.indexOf(a.category) - CAT_ORDER.indexOf(b.category));

  return (
    <WidgetCard
      title="Daily briefing"
      icon={Lightbulb}
      labelledBy="w-briefing"
      subtitle="From your data · no AI credits used"
      footer={
        can.ai ? (
          <button type="button" onClick={ask} className="group inline-flex items-center gap-1.5 text-xs font-medium text-[#7c6cf0] hover:underline">
            <Sparkles className="size-3.5 transition-transform group-hover:rotate-12" /> Ask TripQuote AI for a deeper analysis
          </button>
        ) : can.aiUpsell ? (
          <Link href="/dashboard/billing" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><Lock className="size-3" /> AI analysis is included in the Business plan</Link>
        ) : undefined
      }
    >
      {insights.length === 0 ? (
        <EmptyState icon={TrendingDown} title="No highlights yet">
          Insights appear as you send quotations — expiring offers, silent customers, top destinations and how your conversion moves ({rangeLabel.toLowerCase()}).
        </EmptyState>
      ) : (
        <ul>
          {sorted.map((i) => {
            const t = TONE[i.tone];
            const header = i.category !== last ? CATEGORY[i.category] : null;
            last = i.category;
            const open = openId === i.id;
            return (
              <li key={i.id} className="border-b last:border-b-0">
                {header && <p className={cn("px-[var(--pad)] pt-2 text-[10.5px] font-semibold uppercase tracking-wider", i.category === "urgent" ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>{header}</p>}
                <div className="flex items-start gap-2.5 px-[var(--pad)] py-2">
                  <t.icon className={cn("mt-0.5 size-4 shrink-0", t.cls)} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <button type="button" onClick={() => setOpenId(open ? null : i.id)} aria-expanded={open} className="group flex w-full items-start gap-1 text-start text-[13px] leading-snug">
                      <span className="flex-1">{i.text}</span>
                      <ChevronDown className={cn("mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
                      <span className="sr-only">{open ? "Hide" : "Show"} why this matters</span>
                    </button>
                    {open && <p className="mt-1 animate-[tip-in_140ms_ease-out] rounded-md bg-muted/60 px-2 py-1.5 text-xs leading-relaxed text-muted-foreground"><b className="font-medium text-foreground">Why it matters: </b>{i.why}</p>}
                  </div>
                  {i.action && (
                    <Link href={i.action.href} className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary-soft">
                      {i.action.label} <ArrowRight className="size-3" />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}
