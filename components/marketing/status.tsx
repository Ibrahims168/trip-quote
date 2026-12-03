import type { HubStatus } from "@/lib/marketing";
import { cn } from "@/lib/utils";

/** Shared by the homepage hub (client) and the /integrations page (server) — no "use client". */
export const STATUS_LABEL: Record<HubStatus, string> = { available: "Available", development: "In development", planned: "Planned" };
export const STATUS_HINT: Record<HubStatus, string> = {
  available: "Connect it from the Marketplace today.",
  development: "Built and being prepared for release — not yet available to connect.",
  planned: "On the roadmap. Nothing to connect yet.",
};

export function StatusDot({ status, className }: { status: HubStatus; className?: string }) {
  return <span className={cn("inline-block size-2 rounded-full", status === "available" ? "bg-emerald-500" : status === "development" ? "bg-sky-500" : "border border-muted-foreground/60 bg-transparent", className)} aria-hidden />;
}
