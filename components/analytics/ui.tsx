"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Info, Lock, Minus } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Tooltip, useTween } from "@/components/dashboard/primitives";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import type { SlimQuote } from "@/lib/analytics/report";
import { fmt, type Fmt } from "./charts";

/** Card with a title, optional definition tooltip, and progressive disclosure for detail. */
export function Panel({ title, subtitle, info, actions, children, more, moreLabel = "Show details", className, id, tour }: {
  title: React.ReactNode; subtitle?: React.ReactNode; info?: string; actions?: React.ReactNode; children: React.ReactNode;
  more?: React.ReactNode; moreLabel?: string; className?: string; id?: string; tour?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <section id={id} data-tour={tour} className={cn("motion-rise min-w-0 rounded-xl border bg-card", className)}>
      <header className="flex flex-wrap items-start justify-between gap-2 px-4 pt-3.5 pb-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-tight">
            {title}
            {info && <Tooltip content={info}><span tabIndex={0} className="text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={info}><Info className="size-3.5" /></span></Tooltip>}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-1">{actions}</div>}
      </header>
      <div className="px-4 pb-4">{children}</div>
      {more && (
        <div className="border-t">
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
            {open ? "Hide details" : moreLabel}<ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
          </button>
          {open && <div className="motion-panel px-4 pb-4">{more}</div>}
        </div>
      )}
    </section>
  );
}

export function Delta({ change, format, goodWhenUp = true, label }: { change: number | null; format: "pct" | "pp"; goodWhenUp?: boolean; label?: string }) {
  if (change === null || !Number.isFinite(change)) return <span className="text-[11px] text-muted-foreground">{label ? `no ${label} data` : "—"}</span>;
  const flat = Math.abs(change) < 0.5;
  const up = change > 0;
  const good = flat ? null : up === goodWhenUp;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[11.5px] font-medium tabular-nums", good === null ? "text-muted-foreground" : good ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400")}>
      <Icon className="size-3" aria-hidden />{up ? "+" : ""}{change.toFixed(Math.abs(change) < 10 ? 1 : 0)}{format === "pp" ? " pts" : "%"}
      <span className="sr-only">{good === null ? "unchanged" : good ? "improvement" : "decline"}</span>
    </span>
  );
}

export function KpiTile({ label, value, format, currency, change, changeFormat, compareLabel, hint, active, onClick, sub, goodWhenUp = true }: {
  label: string; value: number | null; format: Fmt; currency: string; change: number | null; changeFormat: "pct" | "pp"; compareLabel: string;
  hint: string; active?: boolean; onClick?: () => void; sub?: React.ReactNode; goodWhenUp?: boolean;
}) {
  const v = useTween(value ?? 0, 600);
  const Tag = onClick ? "button" : "div";
  return (
    <Tag {...(onClick ? { type: "button" as const, onClick, "aria-pressed": active } : {})} className={cn("group block h-full w-full min-w-0 rounded-xl border bg-card px-3.5 py-3 text-start transition-[border-color,box-shadow,transform] duration-150", onClick && "hover:-translate-y-px hover:border-foreground/20 hover:shadow-sm motion-reduce:hover:translate-y-0", active && "border-primary/60 ring-2 ring-primary/15")}>
      <p className="flex items-center gap-1 text-[11.5px] font-medium text-muted-foreground">
        <span className="truncate">{label}</span>
        <Tooltip content={hint}><span tabIndex={-1} className="opacity-60"><Info className="size-3" /></span></Tooltip>
      </p>
      <p className="mt-1 truncate text-[22px] font-semibold tracking-tight tabular-nums">{value === null ? "—" : fmt(v, format, currency)}</p>
      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground"><Delta change={change} format={changeFormat} goodWhenUp={goodWhenUp} /> {change !== null && <span>vs {compareLabel}</span>}</p>
      {sub && <div className="mt-1 text-[11px] text-muted-foreground">{sub}</div>}
    </Tag>
  );
}

export function Note({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" }) {
  return <p className={cn("flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs leading-relaxed", tone === "warn" ? "bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200" : "bg-muted/60 text-muted-foreground")}><Info className="mt-0.5 size-3.5 shrink-0" />{children}</p>;
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed px-6 py-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">{children}</p>}
    </div>
  );
}

export function Locked({ title, body, plan = "Business" }: { title: string; body: string; plan?: string }) {
  return (
    <div className="motion-rise rounded-xl border border-dashed bg-card px-6 py-12 text-center">
      <span className="mx-auto grid size-10 place-items-center rounded-full bg-muted text-muted-foreground"><Lock className="size-4" /></span>
      <p className="mt-3 text-sm font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">{body}</p>
      {plan && <Link href="/dashboard/billing" className="mt-4 inline-flex h-8 items-center rounded-md bg-foreground px-3 text-xs font-medium text-background hover:bg-foreground/85">See the {plan} plan</Link>}
    </div>
  );
}

const STATUS_DOT: Record<string, string> = { draft: "bg-slate-400", sent: "bg-blue-500", viewed: "bg-violet-500", accepted: "bg-emerald-500", rejected: "bg-rose-500", expired: "bg-amber-500" };

/** Drill-down: the quotations behind a number. */
export function QuoteDrawer({ open, onClose, title, description, rows, currency, showProfit }: {
  open: boolean; onClose: () => void; title: string; description?: string; rows: SlimQuote[]; currency: string; showProfit: boolean;
}) {
  const total = rows.reduce((a, r) => a + (r.base ?? 0), 0);
  return (
    <Drawer open={open} onClose={onClose} title={title} description={description} width="max-w-[620px]">
      <div className="p-4">
      <p className="mb-2 text-xs text-muted-foreground">{rows.length} quotation{rows.length === 1 ? "" : "s"}{total > 0 ? ` · ${formatMoney(total, currency)} total (converted)` : ""}</p>
      {rows.length === 0 ? <Empty title="No quotations here" /> : (
        <ul className="motion-stagger divide-y rounded-lg border">
          {rows.slice(0, 200).map((r, i) => (
            <li key={r.id} style={{ "--i": i } as React.CSSProperties}>
              <Link href={`/dashboard/quotes/${r.id}`} className="flex items-start gap-3 px-3 py-2.5 hover:bg-muted/50">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", STATUS_DOT[r.status] ?? "bg-slate-400")} title={r.status} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{r.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[r.reference, r.customer ?? "No customer", r.dest, r.status].join(" · ")}</span>
                </span>
                <span className="shrink-0 text-end">
                  <span className="block text-[13px] font-semibold tabular-nums">{formatMoney(r.total, r.currency)}</span>
                  {showProfit && r.profit !== null && <span className="block text-[11px] tabular-nums text-muted-foreground">profit {fmt(r.profit, "money", currency)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 200 && <p className="mt-2 text-xs text-muted-foreground">Showing the first 200.</p>}
    </div>
    </Drawer>
  );
}

export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-lg border bg-muted/40 p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className={cn("h-7 rounded-md px-2.5 text-xs font-medium transition-[background,color,box-shadow] duration-150", value === o.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
