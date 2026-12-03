"use client";
import { AlarmClock, BadgeCheck, Bell, CalendarCheck, FilePlus2, Hourglass, ListTodo, PlaneTakeoff, UserPlus, Wallet, type LucideIcon } from "lucide-react";
import { BrandTile } from "@/components/integrations/brand";
import { getIntegration } from "@/lib/integrations/catalog";
import { actionIntegration, type ActionType, type TriggerId } from "@/lib/integrations/workflow";
import { cn } from "@/lib/utils";

export const TRIGGER_ICON: Record<TriggerId, LucideIcon> = {
  "quotation.created": FilePlus2,
  "quotation.accepted": BadgeCheck,
  "booking.confirmed": CalendarCheck,
  "payment.received": Wallet,
  "payment.overdue": AlarmClock,
  "customer.added": UserPlus,
  "departure.upcoming": PlaneTakeoff,
  "quotation.expired": Hourglass,
};

export const TRIGGER_TINT: Record<TriggerId, string> = {
  "quotation.created": "#4a78d9",
  "quotation.accepted": "#0b7a4b",
  "booking.confirmed": "#2f8f83",
  "payment.received": "#0b7a4b",
  "payment.overdue": "#c2410c",
  "customer.added": "#7c6cf0",
  "departure.upcoming": "#3f8fc9",
  "quotation.expired": "#7b8494",
};

const BUILTIN_ICON: Partial<Record<ActionType, LucideIcon>> = { notify_team: Bell, create_follow_up: ListTodo };

export function TriggerIcon({ trigger, size = "md", className }: { trigger: TriggerId; size?: "sm" | "md" | "lg"; className?: string }) {
  const Icon = TRIGGER_ICON[trigger];
  const tint = TRIGGER_TINT[trigger];
  const dims = { sm: "size-7 rounded-md [&_svg]:size-3.5", md: "size-10 rounded-xl [&_svg]:size-[18px]", lg: "size-12 rounded-xl [&_svg]:size-5" }[size];
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center border", dims, className)} style={{ color: tint, background: `color-mix(in srgb, ${tint} 11%, var(--card))`, borderColor: `color-mix(in srgb, ${tint} 24%, var(--border))` }}>
      <Icon strokeWidth={1.9} />
    </span>
  );
}

/** Brand tile for integration actions, a neutral icon tile for built-in ones. */
export function ActionIcon({ type, config, size = "md" }: { type: ActionType; config: Record<string, unknown>; size?: "sm" | "md" }) {
  const id = actionIntegration(type, config);
  if (id) return <BrandTile brand={getIntegration(id)!.brand} size={size === "sm" ? "sm" : "md"} className={size === "sm" ? "size-7 rounded-md [&_svg]:size-3.5" : "size-10 rounded-xl [&_svg]:size-[18px]"} />;
  const Icon = BUILTIN_ICON[type] ?? Bell;
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center border bg-primary-soft text-primary", size === "sm" ? "size-7 rounded-md [&_svg]:size-3.5" : "size-10 rounded-xl [&_svg]:size-[18px]")}>
      <Icon strokeWidth={1.9} />
    </span>
  );
}

export function RunStatusDot({ status }: { status: string | null }) {
  const cls = status === "success" ? "bg-success" : status === "partial" ? "bg-amber-500" : status === "failed" ? "bg-danger" : status === "running" ? "bg-primary animate-pulse" : "bg-muted-foreground/40";
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", cls)} aria-hidden />;
}

export const RUN_LABEL: Record<string, string> = { success: "Succeeded", partial: "Partly failed", failed: "Failed", skipped: "Skipped", running: "Running" };
