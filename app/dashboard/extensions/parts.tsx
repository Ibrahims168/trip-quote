"use client";
import { Check, Clock, Lock, MessageCircle } from "lucide-react";
import type { ExtensionDef, Preview } from "@/lib/extensions/registry";
import { planLabel, type ExtensionState } from "@/lib/extensions/state";
import { cn } from "@/lib/utils";

/** Tinted icon tile. The accent is mixed down so the grid stays calm. */
export function ExtIcon({ def, size = "md", className }: { def: ExtensionDef; size?: "sm" | "md" | "lg"; className?: string }) {
  const dims = { sm: "size-8 rounded-md [&_svg]:size-4", md: "size-10 rounded-lg [&_svg]:size-[18px]", lg: "size-14 rounded-xl [&_svg]:size-6" }[size];
  return (
    <span
      className={cn("relative grid shrink-0 place-items-center border", dims, className)}
      style={{
        color: def.accent,
        background: `color-mix(in srgb, ${def.accent} 11%, var(--card))`,
        borderColor: `color-mix(in srgb, ${def.accent} 22%, var(--border))`,
      }}
      aria-hidden
    >
      <def.icon strokeWidth={1.75} />
    </span>
  );
}

export function Switch({ checked, onChange, disabled, busy, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; busy?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={disabled || busy}
      onClick={(e) => { e.stopPropagation(); onChange(!checked); }}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-transparent transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "bg-primary" : "bg-input",
        busy && "opacity-70",
      )}
    >
      <span className={cn("pointer-events-none block size-4 rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)]", checked ? "translate-x-[17px]" : "translate-x-[1px]", busy && "animate-pulse")} />
    </button>
  );
}

export function PlanBadge({ def }: { def: ExtensionDef }) {
  if (def.plan === "free") return <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Free</span>;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium text-foreground/80">
      <span className="size-1.5 rounded-full bg-primary" aria-hidden />
      {planLabel(def.plan)}
    </span>
  );
}

export function StatusPill({ state }: { state: ExtensionState }) {
  switch (state.status) {
    case "enabled":
      return <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-success"><span className="size-1.5 rounded-full bg-success" /> Active</span>;
    case "disabled":
      return <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" /> Off</span>;
    case "locked":
      return <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground"><Lock className="size-3" /> Upgrade to use</span>;
    case "coming_soon":
      return state.earlyAccess
        ? <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-foreground/80"><Check className="size-3" /> Interest registered</span>
        : <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground"><Clock className="size-3" /> Coming soon</span>;
  }
}

/** Small, honest mock of what the extension looks like. Sample data, labelled as such. */
export function PreviewMock({ preview, def }: { preview: Preview; def: ExtensionDef }) {
  return (
    <div className="relative overflow-hidden rounded-lg border bg-background p-4">
      <span className="absolute end-3 top-2.5 text-[10px] font-medium tracking-wide text-muted-foreground/70 uppercase">Sample</span>
      {preview.kind === "message" && (
        <div className="flex flex-col items-end gap-1.5 pt-3">
          <div className="max-w-[85%] rounded-2xl rounded-ee-sm bg-[#d9fdd3] px-3 py-2 text-[13px] leading-snug text-[#0b1b12] shadow-sm dark:bg-[#144d37] dark:text-[#e9fbe9]">{preview.text}</div>
          <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground"><MessageCircle className="size-3" /> Opens in WhatsApp · you press send</span>
        </div>
      )}
      {preview.kind === "stats" && (
        <dl className="grid grid-cols-3 gap-3 pt-3">
          {preview.items.map((s) => (
            <div key={s.label} className="rounded-md border bg-card px-3 py-2.5">
              <dt className="text-[11px] text-muted-foreground">{s.label}</dt>
              <dd className={cn("mt-0.5 text-[15px] font-semibold tabular-nums tracking-tight", s.tone === "good" && "text-success", s.tone === "warn" && "text-amber-600 dark:text-amber-400")}>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {preview.kind === "list" && (
        <div className="pt-1">
          <p className="mb-2 text-[12px] font-medium">{preview.title}</p>
          <ul className="divide-y rounded-md border bg-card">
            {preview.rows.map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-[12.5px]" style={{ animationDelay: `${i * 60}ms` }}>
                <span className="flex min-w-0 items-center gap-2"><span className="size-1.5 shrink-0 rounded-full" style={{ background: def.accent }} /><span className="truncate">{r.label}</span></span>
                <span className="shrink-0 text-[11px] text-muted-foreground">{r.meta}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {preview.kind === "columns" && (
        <div className="grid grid-cols-3 gap-2 pt-3">
          {preview.columns.map((c) => (
            <div key={c.name} className={cn("rounded-md border bg-card px-3 py-3 text-center", c.highlight && "border-primary/40 ring-1 ring-primary/20")}>
              <p className="text-[11.5px] text-muted-foreground">{c.name}</p>
              <p className="mt-1 text-[14px] font-semibold tabular-nums">{c.price}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
