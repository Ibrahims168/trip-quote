"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDaysIso, formatDay, isValidDate } from "@/lib/service-details";

const trigger =
  "flex h-10 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-card px-3 text-start text-sm shadow-[0_1px_0_rgba(11,27,51,0.03)] transition-colors hover:border-foreground/25 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

// ── Popover (portal, so cards never clip it) ─────────────────────────
export function usePopover() {
  const [open, setOpen] = React.useState(false);
  const btn = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; width: number } | null>(null);

  const place = React.useCallback(() => {
    const b = btn.current, p = panel.current;
    if (!b || !p) return;
    const r = b.getBoundingClientRect();
    const width = Math.min(p.offsetWidth || 296, window.innerWidth - 16);
    const h = p.offsetHeight || 340;
    const below = window.innerHeight - r.bottom - 8;
    const top = below >= h || r.top < h ? Math.min(r.bottom + 6, window.innerHeight - h - 8) : r.top - h - 6;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos({ top: Math.max(8, top), left, width });
  }, []);

  React.useLayoutEffect(() => { if (open) place(); }, [open, place]);
  React.useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); } }; // preventDefault: Esc closes the picker, not a surrounding dialog
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key, true); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open, place]);

  const close = React.useCallback((refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); }, []);
  return { open, setOpen, btn, panel, pos, close };
}

export function Panel({ p, label, children, className }: { p: ReturnType<typeof usePopover>; label: string; children: React.ReactNode; className?: string }) {
  if (!p.open || typeof document === "undefined") return null;
  // Inside a modal <dialog> (top layer) the popover must live in that dialog, or it would sit behind it.
  const host = p.btn.current?.closest("dialog") ?? document.body;
  return createPortal(
    <div ref={p.panel} role="dialog" aria-label={label} style={{ top: p.pos?.top ?? -9999, left: p.pos?.left ?? -9999 }}
      className={cn("fixed z-[80] animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-xl border bg-card p-3 text-foreground shadow-[0_16px_48px_-12px_rgba(0,0,0,0.35)] motion-reduce:animate-none", className)}>
      {children}
    </div>,
    host,
  );
}

// ── Calendar ─────────────────────────────────────────────────────────
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const monthOf = (iso: string) => iso.slice(0, 7);
const shiftMonth = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };

export function Calendar({ value, onSelect, min, max, defaultMonth, rangeStart, rangeEnd }: {
  value: string; onSelect: (iso: string) => void; min?: string; max?: string; defaultMonth?: string;
  /** Tints the days between rangeStart and the hovered/selected end (hotel stays). */
  rangeStart?: string; rangeEnd?: string;
}) {
  const today = todayIso();
  const initial = isValidDate(value) ? value : isValidDate(defaultMonth) ? defaultMonth! : isValidDate(min) && min! > today ? min! : today;
  const [month, setMonth] = React.useState(monthOf(initial));
  const [focus, setFocus] = React.useState(initial);
  const [hover, setHover] = React.useState<string | null>(null);
  const grid = React.useRef<HTMLDivElement>(null);

  const disabled = (d: string) => Boolean((min && d < min) || (max && d > max));
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday first
  const days = Array.from({ length: 42 }, (_, i) => addDaysIso(first, i - lead));
  const end = rangeStart ? hover ?? rangeEnd : undefined;

  React.useEffect(() => { grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focus}"]`)?.focus({ preventScroll: true }); }, [focus]);
  const move = (d: string) => { setFocus(d); if (monthOf(d) !== month) setMonth(monthOf(d)); };

  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (map[e.key] !== undefined) { e.preventDefault(); move(addDaysIso(focus, map[e.key]!)); }
    else if (e.key === "PageUp" || e.key === "PageDown") { e.preventDefault(); const ym = shiftMonth(monthOf(focus), e.key === "PageUp" ? -1 : 1); move(`${ym}-${focus.slice(8)}` <= `${ym}-28` ? `${ym}-${focus.slice(8)}` : `${ym}-28`); }
    else if (e.key === "Home") { e.preventDefault(); move(addDaysIso(focus, -((new Date(`${focus}T00:00:00Z`).getUTCDay() + 6) % 7))); }
    else if (e.key === "End") { e.preventDefault(); move(addDaysIso(focus, 6 - ((new Date(`${focus}T00:00:00Z`).getUTCDay() + 6) % 7))); }
  };

  const [y, m] = month.split("-").map(Number) as [number, number];
  return (
    <div className="w-[272px] select-none">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronLeft className="size-4" /></button>
        <p className="text-[13.5px] font-semibold" aria-live="polite">{MONTHS[m - 1]} {y}</p>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronRight className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground" aria-hidden>
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d} className="py-1">{d}</span>)}
      </div>
      <div ref={grid} role="grid" aria-label={`${MONTHS[m - 1]} ${y}`} onKeyDown={onKey} onMouseLeave={() => setHover(null)} className="grid grid-cols-7 gap-y-0.5">
        {days.map((d) => {
          const out = monthOf(d) !== month;
          const sel = d === value;
          const off = disabled(d);
          const inRange = Boolean(rangeStart && end && d > rangeStart && d < end);
          const edge = Boolean(rangeStart && (d === rangeStart || d === end));
          return (
            <button key={d} type="button" data-day={d} role="gridcell" tabIndex={d === focus ? 0 : -1} disabled={off} aria-selected={sel} aria-label={formatDay(d)}
              onClick={() => onSelect(d)} onMouseEnter={() => rangeStart && !off && setHover(d)}
              className={cn(
                "relative mx-auto grid size-9 place-items-center rounded-lg text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-30",
                out ? "text-muted-foreground/60" : "text-foreground",
                inRange && "rounded-none bg-primary-soft text-primary",
                edge && !sel && "bg-primary/15 font-medium text-primary",
                sel ? "bg-primary font-semibold text-primary-foreground" : !off && "hover:bg-muted",
                d === today && !sel && "font-semibold after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-primary",
              )}>
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Date picker ──────────────────────────────────────────────────────
export function DatePicker({ value, onChange, min, max, defaultMonth, placeholder = "Pick a date", label, invalid, rangeStart, className, id }: {
  value: string; onChange: (iso: string) => void; min?: string; max?: string; defaultMonth?: string; placeholder?: string; label: string; invalid?: boolean;
  rangeStart?: string; className?: string; id?: string;
}) {
  const p = usePopover();
  return (
    <>
      <div className={cn("relative", className)}>
        <button id={id} ref={p.btn} type="button" aria-haspopup="dialog" aria-expanded={p.open} aria-label={`${label}: ${value ? formatDay(value) : "not set"}`} onClick={() => p.setOpen(!p.open)}
          className={cn(trigger, value && "pe-8", invalid && "border-danger focus-visible:border-danger focus-visible:ring-danger/15")}>
          <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
          <span className={cn("truncate", !value && "text-muted-foreground/70")} title={value ? formatDay(value) : undefined}>{value ? formatDay(value).replace(/^\w{3}, /, "") : placeholder}</span>
        </button>
        {value && <button type="button" onClick={() => onChange("")} aria-label={`Clear ${label}`} className="absolute end-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3.5" /></button>}
      </div>
      <Panel p={p} label={label}>
        <Calendar value={value} min={min} max={max} defaultMonth={defaultMonth} rangeStart={rangeStart} rangeEnd={value || undefined} onSelect={(d) => { onChange(d); p.close(); }} />
        <div className="mt-2 flex items-center justify-between border-t pt-2">
          <button type="button" className="rounded px-1.5 py-1 text-[12px] font-medium text-primary hover:bg-primary-soft disabled:opacity-40" disabled={Boolean((min && todayIso() < min) || (max && todayIso() > max))} onClick={() => { onChange(todayIso()); p.close(); }}>Today</button>
          {value && <button type="button" className="rounded px-1.5 py-1 text-[12px] text-muted-foreground hover:bg-muted" onClick={() => { onChange(""); p.close(); }}>Clear</button>}
        </div>
      </Panel>
    </>
  );
}

// ── Time picker ──────────────────────────────────────────────────────
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const TIME_RE = /^([01]?\d|2[0-3])[:.h ]?([0-5]\d)$/;

export function TimePicker({ value, onChange, label, placeholder = "--:--", className, disabled }: { value: string; onChange: (hhmm: string) => void; label: string; placeholder?: string; className?: string; disabled?: boolean }) {
  const p = usePopover();
  const [typed, setTyped] = React.useState("");
  const [hh, mm] = value ? value.split(":") : ["", ""];
  const hourCol = React.useRef<HTMLDivElement>(null);
  const minCol = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!p.open) return;
    setTyped(value);
    requestAnimationFrame(() => {
      hourCol.current?.querySelector<HTMLElement>(`[data-v="${hh || "09"}"]`)?.scrollIntoView({ block: "center" });
      minCol.current?.querySelector<HTMLElement>(`[data-v="${MINUTES.includes(mm!) ? mm : "00"}"]`)?.scrollIntoView({ block: "center" });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.open]);

  const commitTyped = () => {
    const m = TIME_RE.exec(typed.trim());
    if (m) onChange(`${m[1]!.padStart(2, "0")}:${m[2]}`);
  };
  const col = "scroll-thin h-44 w-16 overflow-y-auto overscroll-contain rounded-lg border bg-background/60 p-1";
  const cell = (on: boolean) => cn("block w-full rounded-md py-1.5 text-center text-[13px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted");

  return (
    <>
      <button ref={p.btn} type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={p.open} aria-label={`${label}: ${value || "not set"}`} onClick={() => p.setOpen(!p.open)} className={cn(trigger, "tabular-nums", className)}>
        <Clock className="size-4 shrink-0 text-muted-foreground" />
        <span className={cn(!value && "text-muted-foreground/70")}>{value || placeholder}</span>
      </button>
      <Panel p={p} label={label}>
        <div className="w-[164px]">
          <input value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={commitTyped} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commitTyped(); p.close(); } }}
            inputMode="numeric" placeholder="HH:MM" aria-label={`${label} — type a time`} autoFocus
            className="mb-2 h-9 w-full rounded-md border border-input bg-card px-2.5 text-center text-sm tabular-nums focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15" />
          <div className="flex justify-between gap-2">
            <div ref={hourCol} className={col} role="listbox" aria-label="Hour">
              {HOURS.map((h) => <button key={h} type="button" role="option" aria-selected={h === hh} data-v={h} className={cell(h === hh)} onClick={() => onChange(`${h}:${mm || "00"}`)}>{h}</button>)}
            </div>
            <div ref={minCol} className={col} role="listbox" aria-label="Minutes">
              {MINUTES.map((m) => <button key={m} type="button" role="option" aria-selected={m === mm} data-v={m} className={cell(m === mm)} onClick={() => { onChange(`${hh || "09"}:${m}`); p.close(); }}>{m}</button>)}
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between border-t pt-2">
            <button type="button" className="rounded px-1.5 py-1 text-[12px] font-medium text-primary hover:bg-primary-soft" onClick={() => p.close()}>Done</button>
            {value && <button type="button" className="rounded px-1.5 py-1 text-[12px] text-muted-foreground hover:bg-muted" onClick={() => { onChange(""); p.close(); }}>Clear</button>}
          </div>
        </div>
      </Panel>
    </>
  );
}
