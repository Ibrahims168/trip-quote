import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Columns2, ExternalLink, Pencil } from "lucide-react";
import { canManageAgency, requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getExtensions } from "@/lib/extensions/server";
import { effectiveStatus } from "@/lib/stats";
import { formatDate, formatMoney, nightsBetween } from "@/lib/currency";
import { CATEGORIES, CATEGORY_ORDER, type ItemCategory, type QuoteStatus } from "@/lib/quote-config";
import { StatusBadge } from "@/components/app/bits";
import { appUrl, cn } from "@/lib/utils";
import { ComparePicker } from "./picker";

export const metadata: Metadata = { title: "Compare quotations" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

interface Item { category: ItemCategory; title: string; quantity: number; unit_price: number; unit_cost: number }
interface Q {
  id: string; reference: string; title: string; destination: string; status: QuoteStatus; currency: string; valid_until: string | null;
  start_date: string | null; end_date: string | null; adults: number; children: number; total: number; profit: number; subtotal: number; discount_amount: number; tax_amount: number;
  included: string[]; excluded: string[]; public_token: string; view_count: number; customer: { full_name: string } | null; quote_items: Item[];
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const ids = [...new Set((sp.ids ?? "").split(",").filter((s) => UUID.test(s)))].slice(0, 3);
  const supabase = await createClient();
  const showProfit = canManageAgency(ctx.role) && (await getExtensions()).map["profit-manager"].on;

  const [{ data: options }, { data: rows }] = await Promise.all([
    supabase.from("quotes").select("id, reference, title, destination, status, currency, total, valid_until, customer:customers(full_name)").order("updated_at", { ascending: false }).limit(200),
    ids.length
      ? supabase.from("quotes").select("id, reference, title, destination, status, currency, valid_until, start_date, end_date, adults, children, total, profit, subtotal, discount_amount, tax_amount, included, excluded, public_token, view_count, customer:customers(full_name), quote_items(category, title, quantity, unit_price, unit_cost)").in("id", ids)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  const quotes = ids.map((id) => ((rows ?? []) as unknown as Q[]).find((q) => q.id === id)).filter((q): q is Q => !!q);
  const pickerOptions = ((options ?? []) as unknown as (Omit<Q, "quote_items" | "customer"> & { customer: { full_name: string } | null })[]).map((o) => ({
    id: o.id, label: o.title, reference: o.reference, customer: o.customer?.full_name ?? null, destination: o.destination, total: formatMoney(o.total, o.currency), status: effectiveStatus(o),
  }));

  const currencies = new Set(quotes.map((q) => q.currency));
  const cheapest = currencies.size === 1 && quotes.length > 1 ? Math.min(...quotes.map((q) => Number(q.total))) : null;
  const cats = CATEGORY_ORDER.filter((c) => quotes.some((q) => q.quote_items.some((i) => i.category === c)));
  const travellers = (q: Q) => q.adults + q.children;

  const rowsDef: { label: string; render: (q: Q) => React.ReactNode; private?: boolean }[] = [
    { label: "Customer", render: (q) => q.customer?.full_name ?? <span className="text-muted-foreground">—</span> },
    { label: "Destination", render: (q) => q.destination || <span className="text-muted-foreground">—</span> },
    { label: "Status", render: (q) => <StatusBadge status={effectiveStatus(q)} /> },
    { label: "Travel dates", render: (q) => q.start_date ? <>{formatDate(q.start_date)}{q.end_date ? ` → ${formatDate(q.end_date)}` : ""}<span className="text-muted-foreground"> · {nightsBetween(q.start_date, q.end_date)} nights</span></> : <span className="text-muted-foreground">Not set</span> },
    { label: "Travellers", render: (q) => `${q.adults} adult${q.adults === 1 ? "" : "s"}${q.children ? ` · ${q.children} child${q.children === 1 ? "" : "ren"}` : ""}` },
    { label: "Total", render: (q) => <span className={cn("text-base font-semibold tabular-nums", cheapest !== null && Number(q.total) === cheapest && "text-success")}>{formatMoney(q.total, q.currency)}{cheapest !== null && Number(q.total) === cheapest && <span className="ms-1.5 text-[11px] font-medium">Lowest</span>}</span> },
    { label: "Per traveller", render: (q) => travellers(q) ? <span className="tabular-nums">{formatMoney(Number(q.total) / travellers(q), q.currency)}</span> : "—" },
    { label: "Per night", render: (q) => { const n = nightsBetween(q.start_date, q.end_date); return n ? <span className="tabular-nums">{formatMoney(Number(q.total) / n, q.currency)}</span> : "—"; } },
    { label: "Discount · tax", render: (q) => <span className="tabular-nums text-muted-foreground">{Number(q.discount_amount) ? `−${formatMoney(q.discount_amount, q.currency)}` : "No discount"} · {Number(q.tax_amount) ? formatMoney(q.tax_amount, q.currency) : "no tax"}</span> },
    { label: "Profit", private: true, render: (q) => <span className={cn("tabular-nums", Number(q.profit) < 0 && "text-danger")}>{formatMoney(q.profit, q.currency)}<span className="text-muted-foreground"> · {Number(q.total) > 0 ? ((Number(q.profit) / Number(q.total)) * 100).toFixed(1) : "0.0"}%</span></span> },
    { label: "Valid until", render: (q) => q.valid_until ? formatDate(q.valid_until) : "—" },
    { label: "Customer views", render: (q) => <span className="tabular-nums">{q.view_count}</span> },
  ];

  return (
    <div className="space-y-5">
      <div>
        <Link href="/dashboard/quotes" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Quotations</Link>
        <h1 className="mt-1 flex items-center gap-2 text-xl font-semibold tracking-tight"><Columns2 className="size-5 text-muted-foreground" /> Compare quotations</h1>
        <p className="mt-0.5 text-[13px] text-muted-foreground">Put up to three quotations side by side — prices, dates, services and what&apos;s included.{showProfit ? " Profit rows are private." : ""}</p>
      </div>

      <ComparePicker options={pickerOptions} selected={quotes.map((q) => q.id)} />

      {quotes.length < 2 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">Choose {quotes.length === 1 ? "one more quotation" : "two or three quotations"} above to compare them.</div>
      ) : (
        <div className="scroll-thin overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="border-b">
                <th className="w-[170px] p-3 text-left align-bottom text-xs font-medium text-muted-foreground">{currencies.size > 1 && <span className="font-normal">Different currencies — amounts are not converted.</span>}</th>
                {quotes.map((q) => (
                  <th key={q.id} className="p-3 text-left align-top font-normal">
                    <p className="text-xs text-muted-foreground">{q.reference}</p>
                    <p className="line-clamp-2 text-sm font-semibold">{q.title}</p>
                    <div className="mt-2 flex gap-1.5">
                      <Link href={`/dashboard/quotes/${q.id}`} className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium hover:bg-muted"><Pencil className="size-3" /> Edit</Link>
                      {q.status !== "draft" && <a href={appUrl(`/q/${q.public_token}`)} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium hover:bg-muted"><ExternalLink className="size-3" /> Preview</a>}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rowsDef.filter((r) => !r.private || showProfit).map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="p-3 text-left align-top text-xs font-medium text-muted-foreground">{r.label}</th>
                  {quotes.map((q) => <td key={q.id} className="p-3 align-top">{r.render(q)}</td>)}
                </tr>
              ))}
              {cats.map((c) => (
                <tr key={c}>
                  <th scope="row" className="p-3 text-left align-top text-xs font-medium text-muted-foreground">{CATEGORIES[c].plural}</th>
                  {quotes.map((q) => {
                    const items = q.quote_items.filter((i) => i.category === c);
                    const sum = items.reduce((a, i) => a + Number(i.quantity) * Number(i.unit_price), 0);
                    return (
                      <td key={q.id} className="p-3 align-top">
                        {items.length === 0 ? <span className="text-muted-foreground">—</span> : (
                          <>
                            <ul className="space-y-0.5">{items.slice(0, 5).map((i, k) => <li key={k} className="truncate">{i.title}{Number(i.quantity) !== 1 && <span className="text-muted-foreground"> × {Number(i.quantity)}</span>}</li>)}</ul>
                            {items.length > 5 && <p className="text-xs text-muted-foreground">+ {items.length - 5} more</p>}
                            <p className="mt-1 text-xs tabular-nums text-muted-foreground">{formatMoney(sum, q.currency)}</p>
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {(["included", "excluded"] as const).map((k) => (
                <tr key={k}>
                  <th scope="row" className="p-3 text-left align-top text-xs font-medium text-muted-foreground">{k === "included" ? "Included" : "Not included"}</th>
                  {quotes.map((q) => (
                    <td key={q.id} className="p-3 align-top">
                      {q[k]?.length ? <ul className="list-disc space-y-0.5 ps-4">{q[k].slice(0, 8).map((s, i) => <li key={i}>{s}</li>)}</ul> : <span className="text-muted-foreground">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
