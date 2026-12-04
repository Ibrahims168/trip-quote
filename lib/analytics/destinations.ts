/**
 * Destination intelligence — computed only from the agency's own quotations.
 * No global travel trends or outside data are mixed in.
 */
import { inWindow } from "./period";
import { days, mean, rate, type EQ } from "./model";
import { geoLookup } from "./geo";

export interface DestinationRow {
  name: string;
  quotes: number;
  sent: number;
  accepted: number;
  conversion: number | null;
  revenue: number;
  profit: number | null;
  margin: number | null;
  avgTripValue: number | null;
  avgNights: number | null;
  /** Accepted trips by travel month (Jan..Dec), from start_date. */
  seasonality: number[];
  /** Quotations by travel month (demand), from start_date. */
  demandByMonth: number[];
  customers: number;
  /** Customers with 2+ quotations for this destination. */
  repeatCustomers: number;
  /** Quotations created in the previous equally long window (for momentum). */
  previousQuotes: number;
  geo: { lat: number; lng: number } | null;
}

export function destinations(list: EQ[], from: number, to: number, opts: { profit: boolean; compareFrom?: number | null; compareTo?: number | null }): DestinationRow[] {
  const cohort = list.filter((e) => inWindow(e.created, from, to));
  const groups = new Map<string, EQ[]>();
  for (const e of cohort) { const g = groups.get(e.dest); if (g) g.push(e); else groups.set(e.dest, [e]); }
  const prevCounts = new Map<string, number>();
  if (opts.compareFrom != null && opts.compareTo != null) {
    for (const e of list) if (inWindow(e.created, opts.compareFrom, opts.compareTo)) prevCounts.set(e.dest, (prevCounts.get(e.dest) ?? 0) + 1);
  }
  return [...groups].map(([name, rows]) => {
    const sent = rows.filter((e) => e.s !== "draft");
    const acc = rows.filter((e) => e.s === "accepted");
    const revenue = acc.reduce((a, e) => a + (e.total ?? 0), 0);
    const net = acc.reduce((a, e) => a + (e.net ?? 0), 0);
    const profit = opts.profit ? acc.reduce((a, e) => a + (e.profit ?? 0), 0) : null;
    const seasonality = Array(12).fill(0) as number[];
    const demand = Array(12).fill(0) as number[];
    for (const e of rows) {
      if (!e.q.start_date) continue;
      const m = Number(e.q.start_date.slice(5, 7)) - 1;
      demand[m]!++;
      if (e.s === "accepted") seasonality[m]!++;
    }
    const perCustomer = new Map<string, number>();
    for (const e of rows) if (e.q.customer_id) perCustomer.set(e.q.customer_id, (perCustomer.get(e.q.customer_id) ?? 0) + 1);
    const nights = acc.map((e) => (e.q.start_date && e.q.end_date ? days(Date.parse(e.q.end_date) - Date.parse(e.q.start_date)) : NaN)).filter((v) => Number.isFinite(v) && v >= 0);
    return {
      name, quotes: rows.length, sent: sent.length, accepted: acc.length, conversion: rate(acc.length, sent.length),
      revenue, profit, margin: profit !== null && net > 0 ? (profit / net) * 100 : null,
      avgTripValue: mean(acc.map((e) => e.total).filter((v): v is number => v !== null)),
      avgNights: mean(nights),
      seasonality, demandByMonth: demand,
      customers: perCustomer.size, repeatCustomers: [...perCustomer.values()].filter((n) => n >= 2).length,
      previousQuotes: prevCounts.get(name) ?? 0,
      geo: name === "Unspecified" ? null : geoLookup(name, rows[0]?.q.destination ?? ""),
    };
  }).sort((a, b) => b.revenue - a.revenue || b.quotes - a.quotes);
}
