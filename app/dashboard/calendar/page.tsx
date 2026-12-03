import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { buildAgenda } from "@/lib/dashboard/metrics";
import { calendarConnection, loadDashQuotes, loadFollowUps, loadPayments } from "@/lib/dashboard/server";
import { CalendarView } from "./calendar-view";

export const metadata: Metadata = { title: "Calendar" };
export const dynamic = "force-dynamic";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAgency();
  const sp = await searchParams;
  const now = new Date();
  const m = /^(\d{4})-(\d{2})$/.exec(sp.month ?? "");
  const year = m ? Number(m[1]) : now.getUTCFullYear();
  const month = m ? Math.min(12, Math.max(1, Number(m[2]))) - 1 : now.getUTCMonth();

  // Grid: Monday before the 1st → Sunday after the last day (6 weeks max).
  const first = new Date(Date.UTC(year, month, 1));
  const start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(start.getUTCDate() + 41);
  const from = iso(start), to = iso(end);

  const [quotes, followUps, payments, calendar] = await Promise.all([loadDashQuotes(), loadFollowUps(to), loadPayments(to), calendarConnection()]);
  const events = buildAgenda({ quotes, followUps, payments, from, to, today: iso(now) });

  return <CalendarView year={year} month={month} gridStart={from} events={events} calendar={calendar} />;
}
