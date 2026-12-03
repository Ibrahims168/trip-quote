import { Activity, Wrench } from "lucide-react";
import { STATE_META, type ComponentStatus } from "@/lib/status-meta";
import { formatDate } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { Incident } from "./support-center";

const INCIDENT_STATUS: Record<string, string> = { investigating: "Investigating", identified: "Identified", monitoring: "Monitoring", resolved: "Resolved", scheduled: "Scheduled", in_progress: "In progress", completed: "Completed" };

/** Live component checks + incidents posted by the TripQuote team. Unknown is shown as Unknown. */
export function StatusPanel({ status, incidents }: { status: ComponentStatus[]; incidents: Incident[] }) {
  const active = incidents.filter((i) => !["resolved", "completed"].includes(i.status));
  const history = incidents.filter((i) => ["resolved", "completed"].includes(i.status)).slice(0, 5);
  const worst = status.some((s) => s.state === "down") ? "down" : status.some((s) => s.state === "degraded") || active.some((i) => i.kind === "incident") ? "degraded" : "operational";
  const summary = worst === "down" ? "Some services are unavailable" : worst === "degraded" ? "Some services are degraded" : "All checked services are responding";
  return (
    <section id="status" className="scroll-mt-6 rounded-xl border bg-card" aria-labelledby="status-title">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <div><h2 id="status-title" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><Activity className="size-4 text-muted-foreground" /> System status</h2><p className="text-[13px] text-muted-foreground">Live checks · refreshed every minute</p></div>
        <span className={cn("flex items-center gap-2 text-sm font-medium", STATE_META[worst].tone)}><span className={cn("size-2 rounded-full", STATE_META[worst].dot)} />{summary}</span>
      </header>
      {active.map((i) => (
        <div key={i.id} className={cn("border-b px-5 py-3 text-sm", i.kind === "maintenance" ? "bg-sky-50/60 dark:bg-sky-950/20" : "bg-amber-50/60 dark:bg-amber-950/20")} role="status">
          <p className="flex items-center gap-2 font-medium">{i.kind === "maintenance" ? <Wrench className="size-4" /> : <Activity className="size-4" />}{i.title}<span className="rounded-full bg-background/80 px-2 py-0.5 text-[11px]">{INCIDENT_STATUS[i.status] ?? i.status}</span></p>
          {i.body && <p className="mt-1 text-muted-foreground">{i.body}</p>}
          <p className="mt-1 text-xs text-muted-foreground">{i.kind === "maintenance" ? "Scheduled" : "Started"} {formatDate(i.starts_at, "en", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{i.components.length > 0 && ` · ${i.components.join(", ")}`}</p>
        </div>
      ))}
      <ul className="divide-y">
        {status.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-4 px-5 py-2.5 text-sm">
            <span className="min-w-0"><span className="block">{s.name}</span><span className="block text-xs text-muted-foreground">{s.detail}</span></span>
            <span className={cn("flex shrink-0 items-center gap-1.5 text-[13px] font-medium", STATE_META[s.state].tone)}><span className={cn("size-2 rounded-full", STATE_META[s.state].dot)} />{STATE_META[s.state].label}</span>
          </li>
        ))}
      </ul>
      <div className="border-t px-5 py-3">
        <p className="mb-1.5 text-xs font-medium text-muted-foreground">Incident history</p>
        {history.length === 0 ? <p className="text-sm text-muted-foreground">No incidents reported.</p> : (
          <ul className="space-y-1.5 text-sm">{history.map((i) => <li key={i.id}><span className="font-medium">{i.title}</span> <span className="text-muted-foreground">· {formatDate(i.starts_at, "en", { day: "numeric", month: "short", year: "numeric" })}{i.resolved_at && ` · resolved ${formatDate(i.resolved_at, "en", { day: "numeric", month: "short" })}`}</span></li>)}</ul>
        )}
      </div>
    </section>
  );
}
