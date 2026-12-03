/**
 * Pricing engine — shared by the quote builder (live preview) and the
 * server (authoritative recalculation on save). Pure & framework-free.
 */
export type DiscountType = "amount" | "percent";

export interface PricingItem {
  quantity: number;
  unit_cost: number; // supplier cost — PRIVATE
  unit_price: number; // selling price
}

export interface PricingInput {
  items: PricingItem[];
  discount_type: DiscountType;
  discount_value: number;
  tax_rate: number; // percent, applied after discount
  adults: number;
  children: number;
}

export interface PricingResult {
  total_cost: number;
  subtotal: number;
  discount_amount: number;
  net: number;
  tax_amount: number;
  total: number;
  profit: number;
  margin_pct: number; // profit / net selling price
  markup_pct: number; // profit / cost
  travelers: number;
  per_traveler: number;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (n: unknown) => {
  const v = typeof n === "string" ? Number(n) : n;
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
};

export function calculateQuote(input: PricingInput): PricingResult {
  let cost = 0;
  let sell = 0;
  for (const it of input.items) {
    const q = num(it.quantity);
    cost += q * num(it.unit_cost);
    sell += q * num(it.unit_price);
  }
  const dv = num(input.discount_value);
  const rawDiscount = input.discount_type === "percent" ? (sell * Math.min(dv, 100)) / 100 : dv;
  const discount = Math.min(rawDiscount, sell);
  const net = sell - discount;
  const tax = (net * Math.min(num(input.tax_rate), 100)) / 100;
  const total = net + tax;
  const profit = net - cost;
  const travelers = Math.max(1, Math.floor(num(input.adults)) + Math.floor(num(input.children)));

  return {
    total_cost: round2(cost),
    subtotal: round2(sell),
    discount_amount: round2(discount),
    net: round2(net),
    tax_amount: round2(tax),
    total: round2(total),
    profit: round2(profit),
    margin_pct: net > 0 ? round2((profit / net) * 100) : 0,
    markup_pct: cost > 0 ? round2((profit / cost) * 100) : 0,
    travelers,
    per_traveler: round2(total / travelers),
  };
}

/** Selling price from cost + markup %. 100 cost, 20% markup → 120 */
export const priceFromMarkup = (cost: number, markupPct: number) => round2(num(cost) * (1 + num(markupPct) / 100));

/** Selling price from cost + target margin %. 100 cost, 20% margin → 125 */
export function priceFromMargin(cost: number, marginPct: number) {
  const m = Math.min(num(marginPct), 99.99);
  return round2(num(cost) / (1 - m / 100));
}
