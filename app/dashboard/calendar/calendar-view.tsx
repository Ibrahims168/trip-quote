"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, CalendarX2, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgendaEvent, AgendaKind } from "@/lib/dashboard/metrics";
import { AGENDA_KIND, dayLabel } from "@/components/dashboard/schedule";

const pad = (n: number) => String(n).padStart(2, "0");
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (isoDate: string, n: number) => { const d = new Date(isoDate + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const KINDS = Object.keys(AGENDA_KIND) as AgendaKind[];

export function CalendarView({ year, month, gridStart, events, calendar }: { year: number; month: number; gridStart: string; events: AgendaEvent[]; calendar: "connected" | "error" | "none" }) {
  const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => setToday(localIso(new Date())), []);
  const monthKey = `${year}-${pad(month + 1)}`;
  const [selected, setSelected] = useState<string | null>(null);
  const [kinds, setKinds] = useState<Set<AgendaKind>>(new Set(KINDS));
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => addDays(gridStart, i)), [gridStart]);
  const visibleDays = days[35]!.slice(0, 7) > monthKey ? days.slice(0, 35) : days;
  const shown = events.filter((e) => kinds.has(e.kind));
  const byDay = useMemo(() => { const m = new Map<string, AgendaEvent[]>(); for (const e of shown) m.set(e.date, [...(m.get(e.date) ?? []), e]); return m; }, [shown]);
  const prev = month === 0 ? `${year - 1}-12` : `${year}-${pad(month)}`;
  const next = month === 11 ? `${year + 1}-01` : `${year}-${pad(month + 2)}`;
  const title = new Date(Date.UTC(year, month, 1)).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
  const agenda = selected ? byDay.get(selected) ?? [] : shown.filter((e) => e.date.startsWith(monthKey) && e.date >= (monthKey === today.slice(0, 7) ? today : "0000"));

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><CalendarDays className="size-5 text-muted-foreground" /> Calendar</h1>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Departures, returns, follow-ups, payment deadlines and quotation expiry dates — from your own records.</p>
        </div>
        <div data-tour="cal-month" className="flex items-center gap-1.5">
          <Link href={`/dashboard/calendar?month=${prev}`} aria-label="Previous month" className="grid size-8 place-items-center rounded-lg border bg-card text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" /></Link>
          <p className="min-w-[132px] text-center text-sm font-semibold" aria-live="polite">{title}</p>
          <Link href={`/dashboard/calendar?month=${next}`} aria-label="Next month" className="grid size-8 place-items-center rounded-lg border bg-card text-muted-foreground hover:text-foreground"><ChevronRight className="size-4" /></Link>
          <Link href="/dashboard/calendar" className="ms-1 inline-flex h-8 items-center rounded-lg border bg-card px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">Today</Link>
        </div>
      </header>

      <div data-tour="cal-filters" className="flex flex-wrap gap-1.5" role="group" aria-label="Show event types">
        {KINDS.map((k) => {
          const on = kinds.has(k);
          const meta = AGENDA_KIND[k];
          return (
            <button key={k} type="button" aria-pressed={on} onClick={() => setKinds((s) => { const n = new Set(s); if (on) n.delete(k); else n.add(k); return n; })}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors", on ? "bg-card text-foreground" : "text-muted-foreground opacity-60")}>
              <span className={cn("size-2 rounded-full", meta.dot)} aria-hidden /> {meta.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div data-tour="cal-grid" className="overflow-hidden rounded-xl border bg-card">
          <div className="grid grid-cols-7 border-b bg-muted/40 text-center text-[11px] font-medium text-muted-foreground">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {visibleDays.map((d, i) => {
              const list = byDay.get(d) ?? [];
              const inMonth = d.startsWith(monthKey);
              const on = selected === d;
              return (
                <button key={d} type="button" onClick={() => setSelected(on ? null : d)} aria-pressed={on} aria-label={`${dayLabel(d, today)}: ${list.length} event${list.length === 1 ? "" : "s"}`}
                  className={cn("flex min-h-[64px] flex-col items-stretch gap-1 border-b border-e p-1.5 text-left transition-colors hover:bg-muted/40 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-[96px]", (i + 1) % 7 === 0 && "border-e-0", !inMonth && "bg-muted/20 text-muted-foreground", on && "bg-primary-soft/60")}>
                  <span className={cn("grid size-6 place-items-center rounded-full text-xs tabular-nums", d === today && "bg-primary font-semibold text-primary-foreground")}>{Number(d.slice(8))}</span>
                  <span className="hidden flex-col gap-0.5 sm:flex">
                    {list.slice(0, 3).map((e) => (
                      <span key={e.id} className="flex items-center gap-1 truncate rounded px-1 py-px text-[11px] leading-tight hover:bg-muted">
                        <span className={cn("size-1.5 shrink-0 rounded-full", AGENDA_KIND[e.kind].dot)} aria-hidden /><span className="truncate">{e.title}</span>
                      </span>
                    ))}
                    {list.length > 3 && <span className="px-1 text-[10.5px] text-muted-foreground">+{list.length - 3} more</span>}
                  </span>
                  {list.length > 0 && <span className="flex gap-0.5 sm:hidden" aria-hidden>{list.slice(0, 4).map((e) => <span key={e.id} className={cn("size-1.5 rounded-full", AGENDA_KIND[e.kind].dot)} />)}</span>}
                </button>
              );
            })}
          </div>
        </div>

        <aside data-tour="cal-agenda" className="flex flex-col overflow-hidden rounded-xl border bg-card" aria-label="Agenda">
          <div className="flex h-11 items-center justify-between border-b px-4">
            <h2 className="text-[13.5px] font-semibold">{selected ? dayLabel(selected, today) : "Coming up this month"}</h2>
            {selected && <button type="button" onClick={() => setSelected(null)} className="text-xs text-muted-foreground hover:text-foreground">Clear</button>}
          </div>
          {agenda.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center text-sm text-muted-foreground"><CalendarX2 className="mb-2 size-6" />Nothing scheduled{selected ? " on this day" : ""}.</div>
          ) : (
            <ol className="scroll-thin max-h-[560px] flex-1 divide-y overflow-y-auto">
              {agenda.map((e) => {
                const k = AGENDA_KIND[e.kind];
                return (
                  <li key={e.id}>
                    <Link href={e.href} className="flex items-start gap-2.5 px-4 py-2.5 transition-colors hover:bg-muted/50">
                      <k.icon className={cn("mt-0.5 size-4 shrink-0", k.tone)} aria-label={k.label} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium">{e.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{!selected && `${dayLabel(e.date, today)} · `}{e.sub}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="border-t px-4 py-2.5 text-[11.5px] text-muted-foreground">
            {calendar === "connected" ? "Google Calendar is connected — automations add booking events there." : <>Want these in Google Calendar? <Link href="/dashboard/extensions" className="font-medium text-foreground hover:underline">Connect it in the Marketplace</Link>.</>}
          </p>
        </aside>
      </div>
    </div>
  );
}
