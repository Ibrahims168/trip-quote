"use client";
import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  hint?: string;
}

/** Single-select pill group (radio semantics). Clicking the active pill clears it when `clearable`. */
export function ChoiceChips<T extends string>({ options, value, onChange, clearable, size = "md", className, label }: {
  options: ChoiceOption<T>[];
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  clearable?: boolean;
  size?: "sm" | "md";
  className?: string;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-1.5", className)}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.hint}
            onClick={() => onChange(active && clearable ? null : o.value)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border font-medium transition-[background,border-color,color,box-shadow] duration-150",
              size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-[13px]",
              active
                ? "border-primary bg-primary-soft text-primary shadow-[0_0_0_1px_var(--primary)]"
                : "border-border bg-card text-foreground/80 hover:border-foreground/25 hover:text-foreground",
            )}
          >
            {o.icon && <o.icon className="size-3.5" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Multi-select pill group (checkbox semantics). */
export function MultiChips<T extends string>({ options, value, onChange, label }: {
  options: ChoiceOption<T>[];
  value: T[];
  onChange: (v: T[]) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const active = value.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role="checkbox"
            aria-checked={active}
            onClick={() => onChange(active ? value.filter((v) => v !== o.value) : [...value, o.value])}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors duration-150",
              active ? "border-primary bg-primary-soft text-primary shadow-[0_0_0_1px_var(--primary)]" : "bg-card text-foreground/80 hover:border-foreground/25 hover:text-foreground",
            )}
          >
            {o.icon && <o.icon className="size-3.5" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Large icon tiles for the most important choice on a screen. */
export function ChoiceTiles<T extends string>({ options, value, onChange, label }: {
  options: ChoiceOption<T>[];
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(active ? null : o.value)}
            className={cn(
              "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-start text-[13px] font-medium transition-[background,border-color,box-shadow] duration-150",
              active ? "border-primary bg-primary-soft text-primary shadow-[0_0_0_1px_var(--primary)]" : "bg-card hover:border-foreground/25",
            )}
          >
            {o.icon && <o.icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />}
            <span className="truncate">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Segmented<T extends string>({ options, value, onChange, label, className }: {
  options: ChoiceOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-lg border bg-muted p-0.5", className)}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.hint ?? o.label}
            onClick={() => onChange(o.value)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-[background,color,box-shadow] duration-150",
              active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.icon && <o.icon className="size-3.5" />}
            <span className={cn(o.icon && "sr-only sm:not-sr-only")}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  return (
    <div className="inline-flex h-9 items-center rounded-md border bg-card" role="group" aria-label={label}>
      <button type="button" className="grid size-9 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`}>
        <Minus className="size-3.5" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        value={value}
        min={min}
        max={max}
        aria-label={label}
        onChange={(e) => onChange(Math.max(min, Math.min(max, Math.floor(Number(e.target.value) || 0))))}
        className="h-full w-10 bg-transparent text-center text-sm font-medium tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" className="grid size-9 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-40" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`}>
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

/** Section with a title, optional description and an expandable body. */
export function Section({ title, description, children, aside, collapsible, defaultOpen = true, className, tour }: {
  title: string;
  description?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  className?: string;
  /** Product-tour anchor (data-tour). */
  tour?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const id = React.useId();
  return (
    <section data-tour={tour} className={cn("rounded-xl border bg-card", className)}>
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          {collapsible ? (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id} className="group flex items-center gap-2 text-start">
              <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
              <svg className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
            </button>
          ) : (
            <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          )}
          {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
        </div>
        {aside}
      </div>
      {(!collapsible || open) && <div id={id} className="px-5 pb-5">{children}</div>}
    </section>
  );
}

export function SubLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("mb-2 text-xs font-medium text-muted-foreground", className)}>{children}</p>;
}
