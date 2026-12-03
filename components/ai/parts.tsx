"use client";
import { AlertCircle, AlertTriangle, BadgeCheck, CheckCircle2, CircleDot, FileCheck2, Info, Lightbulb, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { ReviewFinding, ReviewFix } from "@/lib/ai/review-rules";

/** The single, consistent marker for AI-generated content. */
export function AiBadge({ className, label = "AI draft" }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[#5b4bd6] dark:text-[#b4a9ff]", className)}>
      <Sparkles className="size-3" /> {label}
    </span>
  );
}

/** Data read from a supplier document vs. an AI suggestion. */
export function SourceTag({ source }: { source: "document" | "suggested" | "requested" }) {
  if (source === "document") return <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-px text-[10.5px] font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"><FileCheck2 className="size-3" /> From document</span>;
  if (source === "requested") return <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-1.5 py-px text-[10.5px] font-medium text-sky-800 dark:bg-sky-950/50 dark:text-sky-300"><BadgeCheck className="size-3" /> Requested</span>;
  return <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] px-1.5 py-px text-[10.5px] font-medium text-[#5b4bd6] dark:text-[#b4a9ff]"><Sparkles className="size-3" /> AI suggestion</span>;
}

export function Confidence({ level }: { level: "high" | "medium" | "low" }) {
  const tone = level === "high" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300" : level === "medium" ? "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300" : "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300";
  return <span className={cn("rounded-full px-1.5 py-px text-[10.5px] font-medium", tone)}>{level === "high" ? "Clear" : level === "medium" ? "Check" : "Unclear"}</span>;
}

/** Elegant loading state: shimmering lines + a short status. */
export function Thinking({ label = "Thinking…", lines = 3 }: { label?: string; lines?: number }) {
  return (
    <div className="space-y-2.5" role="status" aria-live="polite">
      <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><Sparkles className="size-3.5 animate-pulse text-[#7c6cf0]" /> {label}</p>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-2.5 overflow-hidden rounded-full bg-muted" style={{ width: `${92 - i * 17}%` }}>
          <div className="h-full w-full animate-[shimmer-x_1.4s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-foreground/10 to-transparent" />
        </div>
      ))}
    </div>
  );
}

export function ErrorNote({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-[13px] text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{message}{action && <div className="mt-2">{action}</div>}</div>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: React.ReactNode }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-lg border px-3 py-2.5 text-[13px]", tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100" : "border-border bg-muted/50 text-muted-foreground")}>
      {tone === "warn" ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Shown wherever AI can't run, with the exact reason and the next step. */
export function AiUnavailable({ reason, code, canManage }: { reason: string; code: string | null; canManage: boolean }) {
  return (
    <div className="rounded-xl border border-dashed p-4 text-sm">
      <p className="flex items-center gap-2 font-medium"><Sparkles className="size-4 text-[#7c6cf0]" /> TripQuote AI isn&apos;t available yet</p>
      <p className="mt-1 text-muted-foreground">{reason}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {code === "not_configured" && canManage && <Button asChild size="sm"><Link href="/dashboard/ai/settings">Connect a provider</Link></Button>}
        {code === "forbidden" && /Business/.test(reason) && <Button asChild size="sm"><Link href="/dashboard/billing">See plans</Link></Button>}
        {code === "forbidden" && /Extensions/.test(reason) && <Button asChild size="sm" variant="outline"><Link href="/dashboard/extensions?e=ai-assistant">Open Extensions</Link></Button>}
        {code === "quota" && canManage && <Button asChild size="sm" variant="outline"><Link href="/dashboard/ai/settings">AI settings</Link></Button>}
      </div>
    </div>
  );
}

const SEVERITY = {
  error: { icon: AlertCircle, tone: "text-danger", label: "Must fix" },
  warning: { icon: AlertTriangle, tone: "text-amber-600 dark:text-amber-400", label: "Check" },
  suggestion: { icon: Lightbulb, tone: "text-sky-600 dark:text-sky-400", label: "Idea" },
} as const;

export function ReviewList({ findings, onFix, fixed = new Set<string>() }: { findings: ReviewFinding[]; onFix?: (f: ReviewFinding & { fix: ReviewFix }) => void; fixed?: Set<string> }) {
  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;
  return (
    <div className="space-y-3">
      <div className={cn("flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium", errors ? "bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100" : warnings ? "bg-amber-50 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100" : "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100")}>
        {errors || warnings ? <CircleDot className="size-4" /> : <CheckCircle2 className="size-4" />}
        {errors ? `${errors} issue${errors > 1 ? "s" : ""} to fix before sending` : warnings ? `${warnings} thing${warnings > 1 ? "s" : ""} to check` : "Looks ready to send"}
      </div>
      <ul className="space-y-2">
        {findings.map((f) => {
          const S = SEVERITY[f.severity];
          const done = fixed.has(f.id);
          return (
            <li key={f.id} className={cn("rounded-lg border bg-card p-3 transition-opacity", done && "opacity-60")}>
              <div className="flex items-start gap-2.5">
                <S.icon className={cn("mt-0.5 size-4 shrink-0", S.tone)} aria-label={S.label} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-medium">{f.title} {f.source === "ai" && <AiBadge label="AI" />}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{f.detail}</p>
                  {f.fix && onFix && (
                    <Button size="sm" variant="outline" className="mt-2 h-7 text-xs" disabled={done} onClick={() => onFix(f as ReviewFinding & { fix: ReviewFix })}>
                      {done ? <><CheckCircle2 className="size-3.5" /> Applied</> : <><Wand2 className="size-3.5" /> {f.fix.label}</>}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
