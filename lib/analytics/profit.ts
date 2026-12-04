/**
 * Profit intelligence + the profit leakage detector. Private data: only ever
 * computed for owners/admins with the Profit Manager on (the server passes
 * redacted quotes otherwise, and the UI never renders this section).
 */
import { CATEGORY_ORDER } from "./categories";
import { inWindow } from "./period";
import { median, toBase, type EQ, type Fx } from "./model";
import type { ItemCategory } from "@/lib/quote-config";

export interface CategoryProfit { id: ItemCategory; label: string; revenue: number; cost: number; profit: number; margin: number | null; markup: number | null; share: number | null; quotes: number; missingCost: number }

/** Profit by service category on quotations ACCEPTED in [from, to). Line-level, before quote discounts. */
export function profitByCategory(list: EQ[], from: number, to: number, fx: Fx): { rows: CategoryProfit[]; discounts: number; unconverted: string[] } {
  const acc = list.filter((e) => inWindow(e.accepted, from, to));
  const map = new Map<ItemCategory, CategoryProfit>();
  const unconverted = new Set<string>();
  let discounts = 0;
  for (const e of acc) {
    const conv = (v: number) => toBase(v, e.q.currency, fx);
    if (conv(1) === null) { unconverted.add(e.q.currency); continue; }
    discounts += conv(Number(e.q.discount_amount) || 0)!;
    const seen = new Set<ItemCategory>();
    for (const it of e.q.items) {
      const r = map.get(it.category) ?? { id: it.category, label: CATEGORY_ORDER.find((c) => c.id === it.category)?.label ?? it.category, revenue: 0, cost: 0, profit: 0, margin: null, markup: null, share: null, quotes: 0, missingCost: 0 };
      const q = Number(it.quantity) || 0;
      const price = conv(q * (Number(it.unit_price) || 0))!;
      const cost = conv(q * (Number(it.unit_cost) || 0))!;
      r.revenue += price; r.cost += cost; r.profit += price - cost;
      if (price > 0 && cost === 0 && it.category !== "service") r.missingCost++;
      if (!seen.has(it.category)) { r.quotes++; seen.add(it.category); }
      map.set(it.category, r);
    }
  }
  const totalProfit = [...map.values()].reduce((a, r) => a + r.profit, 0);
  const rows = CATEGORY_ORDER.map((c) => map.get(c.id)).filter((r): r is CategoryProfit => !!r).map((r) => ({
    ...r, margin: r.revenue > 0 ? (r.profit / r.revenue) * 100 : null, markup: r.cost > 0 ? (r.profit / r.cost) * 100 : null, share: totalProfit > 0 ? (r.profit / totalProfit) * 100 : null,
  }));
  return { rows, discounts, unconverted: [...unconverted] };
}

export interface PackageProfit { id: string; reference: string; title: string; destination: string; customer: string | null; revenue: number | null; profit: number | null; margin: number | null; discountPct: number | null; status: string }

/** Complete packages (whole quotations) accepted in [from, to), most profitable first. */
export function packageProfit(list: EQ[], from: number, to: number): PackageProfit[] {
  return list.filter((e) => inWindow(e.accepted, from, to)).map((e) => ({
    id: e.q.id, reference: e.q.reference, title: e.q.title, destination: e.q.destination, customer: e.q.customer?.full_name ?? null,
    revenue: e.total, profit: e.profit, margin: e.net && e.net > 0 && e.profit !== null ? (e.profit / e.net) * 100 : null,
    discountPct: Number(e.q.subtotal) > 0 ? ((Number(e.q.discount_amount) || 0) / Number(e.q.subtotal)) * 100 : null, status: e.s,
  })).sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity));
}

// ── Leakage detector ────────────────────────────────────────────────
export type LeakKind = "missing_cost" | "negative_margin" | "low_margin" | "below_cost" | "excessive_discount" | "inconsistent_markup" | "low_contribution";
export interface LeakIssue {
  id: string;
  kind: LeakKind;
  severity: "high" | "medium" | "low";
  title: string;
  /** Plain-language explanation of what was detected and why it matters. */
  detail: string;
  quote?: { id: string; reference: string; title: string; status: string };
  /** Money at stake in base currency, only when it can be computed from records. */
  impact: number | null;
  action: { label: string; href: string };
}

export const LEAK_LABEL: Record<LeakKind, string> = {
  missing_cost: "Missing supplier cost",
  negative_margin: "Negative margin",
  low_margin: "Below minimum margin",
  below_cost: "Sold below cost",
  excessive_discount: "Excessive discount",
  inconsistent_markup: "Inconsistent markup",
  low_contribution: "Low profit contribution",
};

/**
 * Scans sent/accepted quotations created in [from, to) plus everything still
 * open. `minMargin` is the agency's own minimum-margin setting.
 */
export function detectLeakage(list: EQ[], from: number, to: number, opts: { minMargin: number; fx: Fx }): { issues: LeakIssue[]; scanned: number; thresholds: { minMargin: number; discountPct: number } } {
  const scope = list.filter((e) => e.s !== "draft" && e.s !== "rejected" && (inWindow(e.created, from, to) || e.s === "sent" || e.s === "viewed"));
  const issues: LeakIssue[] = [];
  const href = (id: string) => `/dashboard/quotes/${id}`;
  const qref = (e: EQ) => ({ id: e.q.id, reference: e.q.reference, title: e.q.title, status: e.s });
  const open = (e: EQ) => e.s === "sent" || e.s === "viewed";
  const pctOf = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);

  // Agency's own discount pattern → threshold = max(10%, 2× the median discount across scanned quotations).
  // The median includes undiscounted quotations, so one large discount can't set its own baseline.
  const discPcts = scope.filter((e) => (Number(e.q.subtotal) || 0) > 0).map((e) => pctOf(Number(e.q.discount_amount) || 0, Number(e.q.subtotal) || 0));
  const discThreshold = Math.max(10, 2 * (median(discPcts) ?? 0));

  // Typical markup per category across scope (needs ≥5 priced lines).
  const markups = new Map<ItemCategory, number[]>();
  for (const e of scope) for (const it of e.q.items) {
    const c = Number(it.unit_cost) || 0, p = Number(it.unit_price) || 0;
    if (c > 0 && p > 0) { const l = markups.get(it.category) ?? []; l.push(((p - c) / c) * 100); markups.set(it.category, l); }
  }
  const typical = new Map<ItemCategory, number>();
  for (const [k, l] of markups) if (l.length >= 5) typical.set(k, median(l)!);

  for (const e of scope) {
    const subtotal = Number(e.q.subtotal) || 0;
    const discount = Number(e.q.discount_amount) || 0;
    const profit = Number(e.q.profit) || 0;
    const net = subtotal - discount;
    const margin = net > 0 ? (profit / net) * 100 : null;
    const base = (v: number) => toBase(v, e.q.currency, opts.fx);
    const priced = e.q.items.filter((i) => (Number(i.unit_price) || 0) > 0);
    const noCost = priced.filter((i) => !(Number(i.unit_cost) > 0) && i.category !== "service");
    const actionLabel = open(e) ? "Fix pricing" : "Review quotation";

    if (noCost.length) {
      issues.push({
        id: `missing:${e.q.id}`, kind: "missing_cost", severity: e.s === "accepted" ? "high" : "medium",
        title: `${noCost.length} service${noCost.length === 1 ? "" : "s"} without a supplier cost`,
        detail: `${noCost.slice(0, 3).map((i) => i.title || i.category).join(", ")}${noCost.length > 3 ? "…" : ""} ${noCost.length === 1 ? "has" : "have"} a selling price but no recorded cost, so the profit on this quotation is overstated. Add the supplier cost so margins are real.`,
        quote: qref(e), impact: null, action: { label: "Add costs", href: href(e.q.id) },
      });
    }
    const below = priced.filter((i) => (Number(i.unit_cost) || 0) > (Number(i.unit_price) || 0));
    if (below.length) {
      const loss = below.reduce((a, i) => a + (Number(i.quantity) || 0) * ((Number(i.unit_cost) || 0) - (Number(i.unit_price) || 0)), 0);
      issues.push({
        id: `below:${e.q.id}`, kind: "below_cost", severity: "high",
        title: `${below.length} service${below.length === 1 ? "" : "s"} priced below cost`,
        detail: `${below.slice(0, 3).map((i) => i.title || i.category).join(", ")} ${below.length === 1 ? "is" : "are"} sold for less than the recorded supplier cost — a loss of ${Math.round(loss).toLocaleString("en")} ${e.q.currency} on those lines before any discount.`,
        quote: qref(e), impact: base(loss), action: { label: actionLabel, href: href(e.q.id) },
      });
    }
    if (margin !== null && priced.length && !noCost.length) {
      if (profit < 0) {
        issues.push({ id: `neg:${e.q.id}`, kind: "negative_margin", severity: "high", title: `Loss-making quotation (${margin.toFixed(1)}% margin)`, detail: `Recorded costs exceed the selling price after discount by ${Math.round(-profit).toLocaleString("en")} ${e.q.currency}. ${open(e) ? "It is still open — reprice before the customer accepts." : "Check whether costs were entered correctly."}`, quote: qref(e), impact: base(-profit), action: { label: actionLabel, href: href(e.q.id) } });
      } else if (margin < opts.minMargin) {
        const shortfall = (opts.minMargin / 100) * net - profit;
        issues.push({ id: `low:${e.q.id}`, kind: "low_margin", severity: open(e) ? "medium" : "low", title: `Margin ${margin.toFixed(1)}% — below your ${opts.minMargin}% minimum`, detail: `Your minimum margin (Settings → Pricing) is ${opts.minMargin}%. Reaching it would add about ${Math.round(shortfall).toLocaleString("en")} ${e.q.currency} profit on this quotation.`, quote: qref(e), impact: base(shortfall), action: { label: actionLabel, href: href(e.q.id) } });
      }
    }
    const dPct = pctOf(discount, subtotal);
    if (dPct > discThreshold) {
      issues.push({ id: `disc:${e.q.id}`, kind: "excessive_discount", severity: dPct > 2 * discThreshold ? "high" : "medium", title: `${dPct.toFixed(0)}% discount`, detail: `This discount is above ${discThreshold.toFixed(0)}% — twice your usual discount (or 10%, whichever is higher). It gives away ${Math.round(discount).toLocaleString("en")} ${e.q.currency}${margin !== null ? ` and leaves a ${margin.toFixed(1)}% margin` : ""}.`, quote: qref(e), impact: base(discount), action: { label: "Review discount", href: href(e.q.id) } });
    }
    for (const it of priced) {
      const t = typical.get(it.category);
      const c = Number(it.unit_cost) || 0;
      if (t === undefined || t <= 0 || c <= 0) continue;
      const m = ((Number(it.unit_price) - c) / c) * 100;
      if (m >= 0 && m < t / 2) {
        issues.push({ id: `markup:${e.q.id}:${it.category}:${it.title ?? ""}`.slice(0, 120), kind: "inconsistent_markup", severity: "low", title: `${it.title || it.category}: ${m.toFixed(0)}% markup`, detail: `Your typical ${CATEGORY_ORDER.find((x) => x.id === it.category)?.label.toLowerCase() ?? it.category} markup is ${t.toFixed(0)}% (median of ${markups.get(it.category)!.length} priced lines). This line is less than half of that.`, quote: qref(e), impact: base((Number(it.quantity) || 0) * c * ((t - m) / 100)), action: { label: actionLabel, href: href(e.q.id) } });
        break; // one markup note per quotation is enough
      }
    }
  }

  // Agency-level: categories that bring revenue but almost no profit.
  const byCat = profitByCategory(list, from, to, opts.fx).rows;
  const totalRev = byCat.reduce((a, r) => a + r.revenue, 0);
  for (const r of byCat) {
    const revShare = totalRev > 0 ? (r.revenue / totalRev) * 100 : 0;
    if (r.quotes >= 3 && revShare >= 15 && (r.share ?? 0) < 5) {
      issues.push({ id: `contrib:${r.id}`, kind: "low_contribution", severity: "medium", title: `${r.label} bring ${revShare.toFixed(0)}% of sales but ${(r.share ?? 0).toFixed(1)}% of profit`, detail: `Across ${r.quotes} accepted quotations, ${r.label.toLowerCase()} had a ${r.margin?.toFixed(1) ?? "0"}% margin. Consider a default markup for this category (Settings → Pricing) or a service fee.`, impact: null, action: { label: "Pricing settings", href: "/dashboard/settings" } });
    }
  }
  const rank = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity] || (b.impact ?? 0) - (a.impact ?? 0));
  return { issues, scanned: scope.length, thresholds: { minMargin: opts.minMargin, discountPct: discThreshold } };
}
