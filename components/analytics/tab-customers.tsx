"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { SEGMENTS, type SegmentId } from "@/lib/analytics/customers";
import type { AnalyticsReport } from "@/lib/analytics/report";
import { Columns, fmt } from "./charts";
import { Empty, Locked, Note, Panel } from "./ui";

export function CustomersTab({ report }: { report: AnalyticsReport }) {
  const c = report.customers;
  const [segment, setSegment] = useState<SegmentId | "all">("all");
  const [q, setQ] = useState("");
  const { currency } = report;
  const rows = useMemo(() => {
    if (!c) return [];
    const needle = q.trim().toLowerCase();
    return c.rows.filter((r) => (segment === "all" || r.segments.includes(segment)) && (!needle || r.name.toLowerCase().includes(needle) || r.destinations.some((d) => d.toLowerCase().includes(needle))));
  }, [c, segment, q]);

  if (!c) return <Locked title="Customer intelligence is part of the Business plan" body="Retention, repeat customers, lifetime value from recorded bookings and rule-based segments." />;
  if (!c.totals.customers) return <Empty title="No customers yet">Add customers and link them to quotations to see retention and segments.</Empty>;
  const t = c.totals;

  return (
    <div className="space-y-4">
      <div className="motion-stagger grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          ["Customers", fmt(t.customers, "count", currency), "Active customer records"],
          ["Have booked", fmt(t.withBooking, "count", currency), "At least one accepted quotation"],
          ["Repeat rate", fmt(t.repeatRate, "percent", currency), "Of customers who booked, share with 2+ bookings"],
          ["Retention", t.retention === null ? "—" : fmt(t.retention, "percent", currency), t.retention === null ? "Needs 5+ customers who booked 12–24 months ago" : "Booked 12–24 months ago and again in the last 12"],
          ["Avg lifetime value", fmt(t.avgLifetimeValue, "money", currency, true), "Recorded accepted value per customer who booked"],
          ["Avg trip value", fmt(t.avgTrip, "money", currency, true), "Average accepted quotation per customer"],
        ].map(([k, v, h], i) => <div key={k} style={{ "--i": i } as React.CSSProperties} className="rounded-xl border bg-card px-3.5 py-3"><p className="text-[11.5px] font-medium text-muted-foreground">{k}</p><p className="mt-1 text-xl font-semibold tabular-nums">{v}</p><p className="text-[11px] leading-snug text-muted-foreground">{h}</p></div>)}
      </div>

      <Panel title="Segments" subtitle="Plain rules over recorded quotations — click one to filter the list" info="Segments never use personal or demographic assumptions; each one is a visible rule on your own records.">
        <div className="motion-stagger grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {c.segments.map((s, i) => (
            <button key={s.id} type="button" style={{ "--i": i } as React.CSSProperties} onClick={() => setSegment(segment === s.id ? "all" : s.id)} aria-pressed={segment === s.id}
              className={cn("rounded-lg border p-3 text-start transition-[border-color,background,transform] duration-150 hover:-translate-y-px hover:border-foreground/20 motion-reduce:hover:translate-y-0", segment === s.id && "border-primary/60 bg-primary-soft/40")}>
              <p className="flex items-baseline justify-between gap-2"><span className="text-[13px] font-semibold">{SEGMENTS[s.id].label}</span><span className="text-lg font-semibold tabular-nums">{s.count}</span></p>
              <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{SEGMENTS[s.id].rule}</p>
              {s.value > 0 && <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">{fmt(s.value, "money", currency, true)} recorded value</p>}
            </button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="New vs returning bookings" subtitle="Accepted quotations per month, last 12 months">
          {c.newVsReturning.every((m) => !m.new && !m.returning) ? <Empty title="No accepted quotations with a customer in the last 12 months" /> : (
            <Columns data={c.newVsReturning.map((m) => ({ label: m.label, values: [m.new, m.returning] }))} series={[{ label: "New customer", color: "var(--viz-1)" }, { label: "Returning customer", color: "var(--viz-3)" }]} format="count" currency={currency} />
          )}
        </Panel>
        <Panel title="Where returning customers go" subtitle="Destinations of repeat bookings">
          {c.topDestinationsReturning.length === 0 ? <Empty title="No repeat bookings yet" /> : (
            <ul className="space-y-1.5">
              {c.topDestinationsReturning.map((d) => <li key={d.name} className="flex items-center justify-between text-[13px]"><span>{d.name}</span><span className="font-semibold tabular-nums">{d.count}</span></li>)}
            </ul>
          )}
          <div className="mt-3"><Note>Lifetime value counts only recorded, accepted quotations (converted to {currency}). Collected payments are shown separately where payment schedules exist.</Note></div>
        </Panel>
      </div>

      <Panel title={segment === "all" ? "Customers" : SEGMENTS[segment].label} subtitle={`${rows.length} customer${rows.length === 1 ? "" : "s"} · sorted by recorded value`}
        actions={<label className="relative"><Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or destination" aria-label="Search customers" className="h-7 w-52 rounded-md border bg-card ps-7 pe-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring" /></label>}>
        {rows.length === 0 ? <Empty title="No customers match" /> : (
          <div className="scroll-thin -mx-4 max-h-[520px] overflow-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead className="sticky top-0 z-[1] border-b bg-card text-left text-[11.5px] text-muted-foreground"><tr><th className="px-4 py-2 font-medium">Customer</th><th className="px-3 py-2 text-right font-medium">Quotations</th><th className="px-3 py-2 text-right font-medium">Booked</th><th className="px-3 py-2 text-right font-medium">Recorded value</th><th className="px-3 py-2 text-right font-medium">Collected</th>{report.access.tracking && <th className="px-3 py-2 text-right font-medium">Engagement</th>}<th className="px-4 py-2 font-medium">Preferred destinations</th></tr></thead>
              <tbody className="divide-y">
                {rows.slice(0, 150).map((r) => (
                  <tr key={r.id} className="hover:bg-muted/50">
                    <td className="px-4 py-2"><Link href={`/dashboard/customers/${r.id}`} className="font-medium hover:underline">{r.name}</Link><span className="block text-[11px] text-muted-foreground">{r.segments.map((s) => SEGMENTS[s].label).join(" · ") || "—"}</span></td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.quotes}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.accepted}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{r.value ? fmt(r.value, "money", currency, true) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.collected ? fmt(r.collected, "money", currency, true) : "—"}</td>
                    {report.access.tracking && <td className="px-3 py-2 text-right tabular-nums" title="Opened ÷ sent quotations">{fmt(r.engagement, "percent", currency)}</td>}
                    <td className="px-4 py-2 text-xs text-muted-foreground">{r.destinations.join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 150 && <p className="mt-2 text-xs text-muted-foreground">Showing 150 of {rows.length}. Search to narrow down.</p>}
      </Panel>
    </div>
  );
}
