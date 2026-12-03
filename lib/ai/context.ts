import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calculateQuote } from "@/lib/pricing";
import { analyticsSummary, type SummaryQuote } from "./analytics-summary";
import { firstName, minimizePii } from "./guard";
import { outlineToText } from "./outline";
import { reviewQuote, type QuoteOutline } from "./review-rules";

/**
 * Builds the Copilot's knowledge of the page the agent is on.
 *
 * Authorization: every query runs through the signed-in user's Supabase
 * client, so row-level security limits it to their own workspace — the AI
 * can never see more than the agent could open themselves. Customer contact
 * details are left out and free text is scrubbed of emails/phones.
 */
export type PageKind = "quote" | "new_quote" | "quotes" | "customer" | "customers" | "analytics" | "library" | "overview" | "ai" | "other";

export interface PageContext { label: string; text: string }

const UUID = /^[0-9a-f-]{36}$/i;

type Row = Record<string, unknown>;
export function rowToOutline(q: Row, items: Row[], days: Row[]): QuoteOutline {
  const str = (v: unknown) => (v == null ? "" : String(v));
  return {
    title: str(q.title), destination: str(q.destination),
    start_date: (q.start_date as string) ?? null, end_date: (q.end_date as string) ?? null,
    adults: Number(q.adults) || 0, children: Number(q.children) || 0, currency: str(q.currency),
    has_customer: Boolean(q.customer_id), valid_until: (q.valid_until as string) ?? null,
    intro: str(q.intro), included: (q.included as string[]) ?? [], excluded: (q.excluded as string[]) ?? [],
    cancellation_policy: str(q.cancellation_policy), payment_terms: str(q.payment_terms),
    discount_type: q.discount_type === "percent" ? "percent" : "amount", discount_value: Number(q.discount_value) || 0, tax_rate: Number(q.tax_rate) || 0,
    trip_profile: (q.trip_profile as QuoteOutline["trip_profile"]) ?? {},
    items: [...items].sort((a, b) => Number(a.sort_order) - Number(b.sort_order)).map((i) => ({
      category: str(i.category), title: str(i.title), description: str(i.description), details: (i.details as Record<string, string>) ?? {},
      quantity: Number(i.quantity) || 0, unit_cost: Number(i.unit_cost) || 0, unit_price: Number(i.unit_price) || 0,
    })),
    days: [...days].sort((a, b) => Number(a.sort_order) - Number(b.sort_order)).map((d) => ({
      title: str(d.title), location: str(d.location), description: str(d.description), accommodation: str(d.accommodation), transport: str(d.transport), activities: (d.activities as string[]) ?? [],
    })),
  };
}

function pricingText(o: QuoteOutline) {
  const t = calculateQuote({ items: o.items, discount_type: o.discount_type, discount_value: o.discount_value, tax_rate: o.tax_rate, adults: o.adults, children: o.children });
  const byCat = new Map<string, { cost: number; price: number }>();
  for (const i of o.items) {
    const c = byCat.get(i.category) ?? { cost: 0, price: 0 };
    c.cost += i.quantity * i.unit_cost;
    c.price += i.quantity * i.unit_price;
    byCat.set(i.category, c);
  }
  return [
    `Pricing (calculated by TripQuote, ${o.currency}; supplier cost and profit are PRIVATE to the agency):`,
    `  subtotal ${t.subtotal} · discount ${t.discount_amount} · tax ${t.tax_amount} · total ${t.total} · per traveler ${t.per_traveler}`,
    `  supplier cost ${t.total_cost} · profit ${t.profit} · margin ${t.margin_pct}% · markup ${t.markup_pct}%`,
    ...[...byCat].map(([c, v]) => `  ${c}: cost ${Math.round(v.cost * 100) / 100}, price ${Math.round(v.price * 100) / 100}, markup ${v.cost > 0 ? Math.round(((v.price - v.cost) / v.cost) * 1000) / 10 : 0}%`),
  ].join("\n");
}

function reviewText(o: QuoteOutline, minMargin?: number) {
  const f = reviewQuote(o, { minMargin });
  return f.length ? `Automatic checks:\n${f.map((x) => `  [${x.severity}] ${x.title} — ${x.detail}`).join("\n")}` : "Automatic checks: no issues found.";
}

export async function buildPageContext(supabase: SupabaseClient, page: { kind: PageKind; id?: string | null }, opts: { draft?: QuoteOutline | null; minMargin?: number } = {}): Promise<PageContext> {
  const id = page.id && UUID.test(page.id) ? page.id : null;

  if ((page.kind === "quote" || page.kind === "new_quote") && (id || opts.draft)) {
    let outline = opts.draft ?? null;
    let meta = "";
    if (id) {
      const [{ data: q }, { data: requests }] = await Promise.all([
        supabase.from("quotes").select("*, quote_items(*), itinerary_days(*), customer:customers(full_name)").eq("id", id).maybeSingle(),
        supabase.from("quote_events").select("meta, created_at").eq("quote_id", id).eq("type", "change_requested").order("created_at", { ascending: false }).limit(5),
      ]);
      if (q) {
        outline ??= rowToOutline(q, (q.quote_items as Row[]) ?? [], (q.itinerary_days as Row[]) ?? []);
        const cust = q.customer as { full_name?: string } | null;
        meta = [
          `Reference ${q.reference} · status ${q.status} · views ${q.view_count ?? 0}${q.sent_at ? ` · sent ${String(q.sent_at).slice(0, 10)}` : ""}`,
          cust?.full_name ? `Customer first name: ${firstName(cust.full_name)}` : "No customer linked",
          ...(requests ?? []).map((r) => `Customer change request (${String(r.created_at).slice(0, 10)}): ${minimizePii(String((r.meta as { note?: string })?.note ?? "")).slice(0, 600)}`),
        ].join("\n");
      }
    }
    if (outline) {
      return { label: `the quotation “${outline.title || "Untitled"}”`, text: [meta, outlineToText(outline, true), pricingText(outline), reviewText(outline, opts.minMargin)].filter(Boolean).join("\n\n") };
    }
  }

  if (page.kind === "customer" && id) {
    const [{ data: c }, { data: quotes }, { data: notes }, { data: follow }] = await Promise.all([
      supabase.from("customers").select("full_name, country, status, tags, preferred_language, preferred_currency, preferences, notes, created_at").eq("id", id).maybeSingle(),
      supabase.from("quotes").select("title, destination, status, total, currency, start_date, end_date, created_at, view_count, valid_until").eq("customer_id", id).order("created_at", { ascending: false }).limit(12),
      supabase.from("notes").select("body, created_at").eq("customer_id", id).order("created_at", { ascending: false }).limit(10),
      supabase.from("follow_ups").select("due_date, note, done_at").eq("customer_id", id).order("due_date", { ascending: false }).limit(10),
    ]);
    if (c) {
      return {
        label: `the customer profile of ${firstName(c.full_name as string)}`,
        text: [
          `Customer: ${firstName(c.full_name as string)} (contact details withheld) · country ${c.country ?? "?"} · status ${c.status ?? "?"} · tags ${((c.tags as string[]) ?? []).join(", ") || "none"} · customer since ${String(c.created_at).slice(0, 10)}`,
          `Preferences: ${JSON.stringify(c.preferences ?? {})} · language ${c.preferred_language ?? "?"} · currency ${c.preferred_currency ?? "?"}`,
          c.notes ? `Profile notes: ${minimizePii(String(c.notes)).slice(0, 1500)}` : "",
          `Quotations (${quotes?.length ?? 0}, newest first):`,
          ...(quotes ?? []).map((q) => `  ${String(q.created_at).slice(0, 10)} · ${q.title} · ${q.destination || "?"} · ${q.status} · ${q.total} ${q.currency} · views ${q.view_count}${q.start_date ? ` · travel ${q.start_date}` : ""}`),
          `Interaction notes:`,
          ...((notes ?? []).length ? (notes ?? []).map((n) => `  ${String(n.created_at).slice(0, 10)}: ${minimizePii(String(n.body)).slice(0, 500)}`) : ["  (none)"]),
          `Follow-ups:`,
          ...((follow ?? []).length ? (follow ?? []).map((f) => `  due ${f.due_date}${f.done_at ? " (done)" : ""}: ${minimizePii(String(f.note ?? "")).slice(0, 200)}`) : ["  (none)"]),
        ].filter(Boolean).join("\n"),
      };
    }
  }

  if (page.kind === "analytics" || page.kind === "overview" || page.kind === "quotes") {
    const since = new Date(Date.now() - 365 * 86_400_000).toISOString();
    const { data } = await supabase.from("quotes").select("status, currency, total, profit, destination, created_at, valid_until, view_count").gte("created_at", since).limit(5000);
    const summary = analyticsSummary((data ?? []) as SummaryQuote[]);
    return { label: page.kind === "analytics" ? "the Analytics page" : page.kind === "quotes" ? "the Quotations list" : "the Overview dashboard", text: `Business summary for the last 12 months (calculated by TripQuote):\n${JSON.stringify(summary, null, 1)}` };
  }

  if (page.kind === "library") {
    const { data } = await supabase.from("library_items").select("kind, title, summary, use_count").order("updated_at", { ascending: false }).limit(80);
    const rows = (data ?? []) as { kind: string; title: string; summary: string | null; use_count?: number }[];
    const counts = rows.reduce<Record<string, number>>((m, r) => ({ ...m, [r.kind]: (m[r.kind] ?? 0) + 1 }), {});
    return { label: "the Library", text: `Library items by kind: ${JSON.stringify(counts)}\n${rows.map((r) => `  [${r.kind}] ${r.title}${r.summary ? ` — ${r.summary.slice(0, 120)}` : ""}`).join("\n") || "(empty)"}` };
  }

  if (page.kind === "customers") {
    const { data } = await supabase.from("customers").select("status").limit(5000);
    const counts = (data ?? []).reduce<Record<string, number>>((m, r) => ({ ...m, [String(r.status ?? "unknown")]: (m[String(r.status ?? "unknown")] ?? 0) + 1 }), {});
    return { label: "the Customers list", text: `Customers by status: ${JSON.stringify(counts)}` };
  }

  return { label: "TripQuote", text: "(No page-specific data.)" };
}
