"use client";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Card shell shared by every dashboard widget. It is a CSS container, so
 * widget content adapts to the width it's given (narrow / half / wide / full)
 * rather than to the viewport.
 */
export function WidgetCard({ title, icon: Icon, subtitle, actions, children, footer, className, bodyClassName, labelledBy }: {
  title: React.ReactNode;
  icon?: LucideIcon;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  labelledBy: string;
}) {
  return (
    <section aria-labelledby={labelledBy} className={cn("@container flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow] duration-200 hover:border-foreground/[0.12]", className)}>
      <header className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-[var(--pad)] py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
          <h2 id={labelledBy} className="truncate text-[13.5px] font-semibold tracking-tight">{title}</h2>
          {subtitle && <span className="hidden truncate text-xs text-muted-foreground @md:inline">{subtitle}</span>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </header>
      <div className={cn("min-h-0 flex-1", bodyClassName)}>{children}</div>
      {footer && <footer className="shrink-0 border-t px-[var(--pad)] py-2">{footer}</footer>}
    </section>
  );
}

/** Small icon/text button used in widget headers. */
export function HeaderButton({ children, active, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        active && "bg-muted text-foreground",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Tab-like pill group for in-widget filters. */
export function Pills<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="flex items-center gap-0.5 overflow-x-auto">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", value === o.value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
          {o.count !== undefined && o.count > 0 && <span className="tabular-nums opacity-60">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="size-5" /></span>
      <p className="mt-3 text-sm font-medium">{title}</p>
      {children && <div className="mt-1 max-w-xs text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}
