"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ClipboardPaste, FileUp, LayoutGrid, Loader2, Package, Plus, Settings2, Wand2, Zap } from "lucide-react";
import { Menu } from "@/components/ui/menu";
import { AiButton } from "@/components/ai/ai-button";
import { cn } from "@/lib/utils";
import { RANGE_OPTIONS, type ActionItem, type RangeKey } from "@/lib/dashboard/metrics";
import type { DashboardCan } from "./workspace";

function greeting(h: number) {
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/** One plain sentence about what needs attention today — built from the Action Center, not AI. */
function summarize(actions: ActionItem[]) {
  const now = actions.filter((a) => a.urgency === "now");
  const count = (k: ActionItem["kind"]) => actions.filter((a) => a.kind === k).length;
  const parts: string[] = [];
  const changes = count("changes");
  if (changes) parts.push(`${changes} change request${changes > 1 ? "s" : ""}`);
  const exp = actions.filter((a) => a.kind === "expiring").length;
  if (exp) parts.push(`${exp} expiring soon`);
  const fu = actions.filter((a) => a.kind === "follow_up" && a.urgency === "now").length;
  if (fu) parts.push(`${fu} follow-up${fu > 1 ? "s" : ""} due`);
  const pay = actions.filter((a) => a.kind === "payment" && a.urgency === "now").length;
  if (pay) parts.push(`${pay} overdue payment${pay > 1 ? "s" : ""}`);
  const dep = actions.filter((a) => a.kind === "departure" && a.urgency !== "later").length;
  if (dep) parts.push(`${dep} departure${dep > 1 ? "s" : ""} this week`);
  if (!actions.length) return { lead: "You're all caught up.", rest: "New follow-ups will appear here automatically." };
  return {
    lead: now.length ? `${now.length} thing${now.length > 1 ? "s" : ""} need${now.length === 1 ? "s" : ""} you today` : `${actions.length} item${actions.length > 1 ? "s" : ""} in your Action Center`,
    rest: parts.length ? parts.slice(0, 3).join(" · ") : "",
  };
}

export function DashboardHeader({ firstName, agencyName, actions, range, onRange, rangePending, customizing, onCustomize, can }: {
  firstName: string; agencyName: string; actions: ActionItem[]; range: RangeKey; onRange: (k: RangeKey) => void; rangePending: boolean; customizing: boolean; onCustomize: () => void; can: DashboardCan;
}) {
  const router = useRouter();
  // Local time only exists in the browser; render a neutral line on the server.
  const [clock, setClock] = useState<{ hello: string; date: string } | null>(null);
  useEffect(() => {
    const d = new Date();
    setClock({ hello: greeting(d.getHours()), date: d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) });
  }, []);
  const s = summarize(actions);

  return (
    <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <p className={cn("h-4 text-xs font-medium text-muted-foreground transition-opacity duration-300", clock ? "opacity-100" : "opacity-0")} suppressHydrationWarning>{clock?.date ?? " "}</p>
        <h1 className="mt-0.5 truncate text-xl font-semibold tracking-tight sm:text-[22px]">
          {clock ? clock.hello : "Welcome back"}{firstName ? `, ${firstName}` : ""}
        </h1>
        <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
          <span className="font-medium text-foreground">{s.lead}</span>
          {s.rest && <span> — {s.rest}</span>}
          {!actions.length && <span className="sr-only"> at {agencyName}</span>}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Date range for figures" className="relative inline-flex h-8 items-center rounded-lg border bg-card p-0.5">
          {RANGE_OPTIONS.map((r) => (
            <button
              key={r.key}
              type="button"
              role="radio"
              aria-checked={range === r.key}
              title={r.label}
              onClick={() => range !== r.key && onRange(r.key)}
              className={cn("relative h-full rounded-md px-2 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", range === r.key ? "bg-muted text-foreground shadow-[0_0_0_1px_var(--border)]" : "text-muted-foreground hover:text-foreground")}
            >
              {r.short}
            </button>
          ))}
          {rangePending && <Loader2 className="mx-1 size-3.5 animate-spin text-muted-foreground" aria-label="Updating figures" />}
        </div>

        <AiButton />

        <button
          type="button"
          onClick={onCustomize}
          aria-pressed={customizing}
          title="Customize dashboard"
          className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", customizing && "border-primary/50 bg-primary-soft text-primary")}
        >
          <LayoutGrid className="size-4" /><span className="hidden sm:inline">Customize</span>
        </button>

        <div className="inline-flex h-8 overflow-hidden rounded-lg bg-primary text-primary-foreground shadow-sm shadow-primary/20">
          <Link href="/dashboard/quotes/new" className="inline-flex items-center gap-1.5 px-3 text-[13px] font-medium transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70">
            <Plus className="size-4" /> New quotation
          </Link>
          <Menu
            label="More ways to create a quotation"
            items={[
              { type: "label", label: "Create" },
              { label: "Quick create", icon: Zap, hint: "N", onSelect: () => router.push("/dashboard/quotes/new") },
              { label: "Smart Paste", icon: ClipboardPaste, hint: "P", onSelect: () => router.push("/dashboard/quotes/new?paste=1") },
              { label: can.ai ? "Create with AI" : "Create with AI (Business)", icon: Wand2, hint: "A", onSelect: () => router.push(can.ai ? "/dashboard/home?tool=quote" : "/dashboard/billing") },
              { label: "From saved package", icon: Package, hint: "B", onSelect: () => router.push("/dashboard/library") },
              { label: "Import supplier offer", icon: FileUp, hint: "I", onSelect: () => router.push("/dashboard/home?tool=import") },
              { type: "separator" },
              { label: "Advanced editor", icon: Settings2, onSelect: () => router.push("/dashboard/quotes/new?mode=advanced") },
            ]}
            trigger={({ ref, props, open }) => (
              <button ref={ref} type="button" {...props} className={cn("grid w-7 place-items-center border-s border-white/20 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/70", open && "bg-white/10")}>
                <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
              </button>
            )}
          />
        </div>
      </div>
    </header>
  );
}
