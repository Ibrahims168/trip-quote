/** Shared (client-safe) status types and display metadata. Checks live in lib/system-status.ts (server-only). */
export type ComponentState = "operational" | "degraded" | "down" | "unknown" | "not_configured";
export interface ComponentStatus { key: string; name: string; state: ComponentState; detail: string }

export const STATE_META: Record<ComponentState, { label: string; tone: string; dot: string }> = {
  operational: { label: "Operational", tone: "text-success", dot: "bg-emerald-500" },
  degraded: { label: "Degraded", tone: "text-amber-700 dark:text-amber-400", dot: "bg-amber-500" },
  down: { label: "Outage", tone: "text-danger", dot: "bg-rose-500" },
  unknown: { label: "Unknown", tone: "text-muted-foreground", dot: "bg-slate-400" },
  not_configured: { label: "Not enabled", tone: "text-muted-foreground", dot: "bg-slate-300 dark:bg-slate-600" },
};
