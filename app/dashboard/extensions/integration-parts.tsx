"use client";
import { AlertTriangle, ArrowRight, Check, Clock, Lock, RefreshCw, Settings2, Wrench } from "lucide-react";
import { BrandTile } from "@/components/integrations/brand";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { INTEGRATION_CATEGORIES, type IntegrationDef } from "@/lib/integrations/catalog";
import type { IntegrationState } from "@/lib/integrations/types";
import { planLabel } from "@/lib/extensions/state";
import { cn } from "@/lib/utils";

export type DisplayStatus = "connected" | "error" | "expired" | "setup" | "available" | "locked" | "disabled" | "coming_soon";

/** One status for everything the UI shows. Connected states only come from a real stored connection. */
export function displayStatus(s: IntegrationState): DisplayStatus {
  if (s.access === "coming_soon") return "coming_soon";
  if (s.access === "disabled") return "disabled";
  if (s.connection) return s.connection.status === "expired" ? "expired" : s.connection.status === "error" ? "error" : "connected";
  if (s.access === "locked") return "locked";
  if (!s.operatorReady) return "setup";
  return "available";
}

export function IntegrationStatus({ state, compact }: { state: IntegrationState; compact?: boolean }) {
  const st = displayStatus(state);
  const base = "inline-flex items-center gap-1.5 text-[11.5px] font-medium whitespace-nowrap";
  switch (st) {
    case "connected":
      return (
        <span className={cn(base, "text-success")}>
          <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-40 motion-reduce:hidden" /><span className="relative size-1.5 rounded-full bg-success" /></span>
          Connected{!compact && state.connection?.last_sync_at && <span className="font-normal text-muted-foreground">· <RelativeTime iso={state.connection.last_sync_at} /></span>}
        </span>
      );
    case "error": return <span className={cn(base, "text-danger")}><AlertTriangle className="size-3" /> Needs attention</span>;
    case "expired": return <span className={cn(base, "text-amber-700 dark:text-amber-400")}><RefreshCw className="size-3" /> Reconnect</span>;
    case "setup": return <span className={cn(base, "text-muted-foreground")}><Wrench className="size-3" /> Setup required</span>;
    case "locked": return <span className={cn(base, "text-muted-foreground")}><Lock className="size-3" /> {planLabel(state.plan)}</span>;
    case "disabled": return <span className={cn(base, "text-muted-foreground")}>Unavailable</span>;
    case "coming_soon": return <span className={cn(base, "text-muted-foreground")}><Clock className="size-3" /> Coming soon</span>;
    default: return <span className={cn(base, "text-muted-foreground")}><span className="size-1.5 rounded-full bg-muted-foreground/40" /> Not connected</span>;
  }
}

export function IntegrationPlanBadge({ state }: { state: IntegrationState }) {
  if (state.plan === "free") return <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Free</span>;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium text-foreground/80">
      <span className="size-1.5 rounded-full bg-gradient-to-br from-primary to-violet-500" aria-hidden />
      {planLabel(state.plan)}
    </span>
  );
}

const ctaLabel = (st: DisplayStatus) =>
  ({ connected: "Manage", error: "Fix", expired: "Reconnect", setup: "Details", available: "Connect", locked: "Upgrade", disabled: "Details", coming_soon: "Details" })[st];

export function IntegrationCard({ def, state, index, onOpen }: { def: IntegrationDef; state: IntegrationState; index: number; onOpen: () => void }) {
  const st = displayStatus(state);
  const live = st === "connected";
  return (
    <article
      className={cn(
        "group relative flex animate-fade-up flex-col rounded-xl border bg-card p-5 transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)] hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.22)] dark:hover:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.7)]",
        live && "border-success/25",
        (st === "error" || st === "expired") && "border-amber-300/60 dark:border-amber-800/60",
      )}
      style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <BrandTile brand={def.brand} className={cn("transition-transform duration-300 group-hover:scale-[1.04]", st === "coming_soon" && "opacity-70 grayscale-[30%]")} />
        <IntegrationStatus state={state} compact />
      </div>
      <h3 className="mt-4 text-[15px] font-semibold tracking-tight">
        <button type="button" onClick={onOpen} className="text-start outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{def.name}</button>
      </h3>
      <p className="text-[12px] text-muted-foreground">by {def.vendor}</p>
      <p className="mt-2.5 line-clamp-2 min-h-[2.6em] text-[13px] leading-relaxed text-muted-foreground">{def.tagline}</p>
      <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3.5">
        <div className="flex min-w-0 items-center gap-2">
          <IntegrationPlanBadge state={state} />
          <span className="truncate text-[11.5px] text-muted-foreground">{INTEGRATION_CATEGORIES[def.category]}</span>
        </div>
        <span className={cn("relative z-10 inline-flex items-center gap-1 text-[12.5px] font-medium transition-colors", st === "available" ? "text-primary" : "text-muted-foreground group-hover:text-foreground")}>
          {ctaLabel(st)} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </article>
  );
}

export function IntegrationRow({ def, state, index, onOpen }: { def: IntegrationDef; state: IntegrationState; index: number; onOpen: () => void }) {
  const c = state.connection!;
  return (
    <li className="flex animate-fade-up flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 transition-colors hover:bg-muted/30" style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}>
      <BrandTile brand={def.brand} size="sm" />
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpen} className="text-[14px] font-semibold tracking-tight hover:underline">{def.name}</button>
          <IntegrationStatus state={state} />
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">
          {c.account_label ?? "Connected"}
          {c.last_error && c.status !== "connected" && <span className="text-danger"> · {c.last_error}</span>}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onOpen}>
        {c.status === "expired" ? <><RefreshCw className="size-3.5" /> Reconnect</> : c.status === "error" ? <><AlertTriangle className="size-3.5" /> Review</> : <><Settings2 className="size-3.5" /> Manage</>}
      </Button>
    </li>
  );
}

export function RecommendedCard({ def, state, onOpen, index }: { def: IntegrationDef; state: IntegrationState; onOpen: () => void; index: number }) {
  const connected = Boolean(state.connection);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-[260px] shrink-0 animate-fade-up snap-start items-start gap-3 rounded-xl border bg-card p-4 text-start transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-[0_8px_24px_-14px_rgba(0,0,0,0.2)] sm:w-[280px]"
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <BrandTile brand={def.brand} size="sm" />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold tracking-tight">{def.name}{connected && <Check className="size-3.5 text-success" aria-label="Connected" />}</span>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{def.recommended}</span>
      </span>
    </button>
  );
}
