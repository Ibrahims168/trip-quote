"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { BellRing, CalendarDays, CalendarX2, CreditCard, PlaneLanding, PlaneTakeoff, TimerOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AgendaEvent, AgendaKind } from "@/lib/dashboard/metrics";
import { EmptyState, WidgetCard } from "./frame";

export const AGENDA_KIND: Record<AgendaKind, { icon: LucideIcon; label: string; dot: string; tone: string }> = {
  departure: { icon: PlaneTakeoff, label: "Departure", dot: "bg-emerald-500", tone: "text-emerald-600 dark:text-emerald-400" },
  return: { icon: PlaneLanding, label: "Return", dot: "bg-teal-500", tone: "text-teal-600 dark:text-teal-400" },
  follow_up: { icon: BellRing, label: "Follow-up", dot: "bg-indigo-500", tone: "text-indigo-600 dark:text-indigo-400" },
  payment: { icon: CreditCard, label: "Payment due", dot: "bg-rose-500", tone: "text-rose-600 dark:text-rose-400" },
  expiry: { icon: TimerOff, label: "Expires", dot: "bg-amber-500", tone: "text-amber-600 dark:text-amber-400" },
};

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function dayLabel(date: string, today: string) {
  const diff = Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return new Date(date + "T00:00:00").toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
}

export function Schedule({ events, calendar }: { events: AgendaEvent[]; calendar: "connected" | "error" | "none" }) {
  const [day, setDay] = useState<string | null>(null);
  // The browser's local date (the server runs in UTC) — set after mount to keep hydration stable.
  const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => setToday(iso(new Date())), []);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(today + "T12:00:00"); d.setDate(d.getDate() + i); return iso(d); }), [today]);
  const byDay = useMemo(() => {
    const m = new Map<string, AgendaEvent[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [events]);
  const list = (day ? events.filter((e) => e.date === day) : events).slice(0, 14);
  let last = "";

  return (
    <WidgetCard
      title="Upcoming schedule"
      icon={CalendarDays}
      labelledBy="w-schedule"
      actions={<Link href="/dashboard/calendar" className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">Calendar</Link>}
      bodyClassName="flex flex-col"
      footer={
        <p className="flex items-center gap-1.5 truncate text-[11.5px] text-muted-foreground">
          <span className={cn("size-1.5 shrink-0 rounded-full", calendar === "connected" ? "bg-emerald-500" : calendar === "error" ? "bg-amber-500" : "bg-muted-foreground/40")} aria-hidden />
          {calendar === "connected" ? <>Google Calendar connected · automations add events there</> : calendar === "error" ? <>Google Calendar needs attention · <Link href="/dashboard/extensions" className="font-medium text-foreground hover:underline">Fix</Link></> : <>Sync bookings to Google Calendar · <Link href="/dashboard/extensions" className="font-medium text-foreground hover:underline">Connect</Link></>}
        </p>
      }
    >
      <div className="grid grid-cols-7 gap-1 border-b px-[var(--pad)] py-2" role="group" aria-label="Next 7 days">
        {week.map((d) => {
          const n = byDay.get(d)?.length ?? 0;
          const kinds = [...new Set((byDay.get(d) ?? []).map((e) => e.kind))].slice(0, 3);
          const date = new Date(d + "T00:00:00");
          const on = day === d;
          return (
            <button key={d} type="button" onClick={() => setDay(on ? null : d)} aria-pressed={on} aria-label={`${date.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })}: ${n} item${n === 1 ? "" : "s"}`}
              className={cn("flex flex-col items-center rounded-lg py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "bg-foreground text-background" : d === today ? "bg-primary-soft text-primary" : "hover:bg-muted")}>
              <span className={cn("text-[10px] font-medium uppercase", on ? "text-background/70" : "text-muted-foreground")}>{date.toLocaleDateString("en", { weekday: "narrow" })}</span>
              <span className="text-[13px] font-semibold tabular-nums">{date.getDate()}</span>
              <span className="mt-0.5 flex h-1.5 gap-0.5" aria-hidden>{kinds.map((k) => <span key={k} className={cn("size-1.5 rounded-full", AGENDA_KIND[k].dot)} />)}</span>
            </button>
          );
        })}
      </div>
      {list.length === 0 ? (
        <EmptyState icon={CalendarX2} title={day ? "Nothing on this day" : "Nothing scheduled"}>
          {day ? "Pick another day or clear the filter." : "Departures, follow-ups, payment deadlines and expiry dates for the next 3 weeks will show up here."}
        </EmptyState>
      ) : (
        <ol className="scroll-thin max-h-[320px] flex-1 overflow-y-auto py-1">
          {list.map((e) => {
            const header = e.date !== last ? e.date : null;
            last = e.date;
            const k = AGENDA_KIND[e.kind];
            return (
              <li key={e.id}>
                {header && <p className={cn("px-[var(--pad)] pt-2 pb-1 text-[11px] font-medium", header === today ? "text-primary" : "text-muted-foreground")}>{dayLabel(header, today)}</p>}
                <Link href={e.href} className="group flex items-center gap-2.5 px-[var(--pad)] py-1.5 transition-colors hover:bg-muted/50">
                  <k.icon className={cn("size-3.5 shrink-0", k.tone)} aria-label={k.label} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{e.title}{e.overdue && <span className="ms-1.5 rounded bg-rose-50 px-1 py-px text-[10px] font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">Overdue</span>}</span>
                    {e.sub && <span className="block truncate text-[11.5px] text-muted-foreground">{e.sub}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </WidgetCard>
  );
}
