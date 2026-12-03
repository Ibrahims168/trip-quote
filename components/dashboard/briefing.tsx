"use client";
import Link from "next/link";
import { ArrowRight, Lightbulb, Lock, Sparkles, TrendingDown, TrendingUp, TriangleAlert, Info } from "lucide-react";
import { useOptionalCopilot } from "@/components/ai/copilot-context";
import { cn } from "@/lib/utils";
import type { Insight } from "@/lib/dashboard/metrics";
import { EmptyState, WidgetCard } from "./frame";
import type { DashboardCan } from "./workspace";

const TONE = {
  positive: { icon: TrendingUp, cls: "text-emerald-600 dark:text-emerald-400" },
  warning: { icon: TriangleAlert, cls: "text-amber-600 dark:text-amber-400" },
  info: { icon: Info, cls: "text-sky-600 dark:text-sky-400" },
} as const;

/**
 * Daily briefing. Insights are plain rules over the workspace's own data — no
 * AI request, no credits. A deeper AI analysis is one click away and goes
 * through the normal Copilot (metered by the existing AI usage system).
 */
export function Briefing({ insights, can, rangeLabel }: { insights: Insight[]; can: DashboardCan; rangeLabel: string }) {
  const copilot = useOptionalCopilot();
  const ask = () => copilot?.launch("chat:Give me a short daily briefing for my travel agency: what needs attention today, which open quotations are most likely to close, and the 3 most valuable actions I should take. Be specific and concise.");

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
        <ul className="divide-y">
          {insights.map((i) => {
            const t = TONE[i.tone];
            return (
              <li key={i.id} className="flex items-start gap-2.5 px-[var(--pad)] py-2.5">
                <t.icon className={cn("mt-0.5 size-4 shrink-0", t.cls)} aria-hidden />
                <p className="min-w-0 flex-1 text-[13px] leading-snug">{i.text}</p>
                {i.action && (
                  <Link href={i.action.href} className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary-soft">
                    {i.action.label} <ArrowRight className="size-3" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}
