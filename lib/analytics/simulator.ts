/**
 * Business simulator — pure scenario maths. It never reads or writes real
 * records; the baseline is only a starting point taken from recent actuals.
 */
export interface SimInput {
  /** Quotations sent per month. */
  volume: number;
  /** % of sent quotations accepted. */
  conversion: number;
  /** Average accepted quotation value (customer price, after discount). */
  avgValue: number;
  /** "direct": use `margin`; "markup": derive margin from markup and discount. */
  marginMode: "direct" | "markup";
  margin: number;
  markup: number;
  discount: number;
  /** Monthly operating expenses (rent, salaries, software…). */
  opex: number;
}

export interface SimResult {
  effectiveMargin: number;
  bookingsPerMonth: number;
  monthlySales: number;
  monthlyGrossProfit: number;
  monthlyOperatingProfit: number;
  annualSales: number;
  annualGrossProfit: number;
  annualOperatingProfit: number;
  breakEven: { sales: number | null; bookings: number | null; volume: number | null; conversion: number | null };
}

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

/** Margin on the discounted selling price, from a markup on cost and a discount off the marked-up price. */
export function marginFromMarkup(markupPct: number, discountPct: number): number {
  const m = clamp(markupPct, 0, 1000) / 100, d = clamp(discountPct, 0, 100) / 100;
  const sell = (1 + m) * (1 - d);
  return sell > 0 ? (1 - 1 / sell) * 100 : -Infinity;
}

export function simulate(raw: SimInput): SimResult {
  const i = sanitize(raw);
  const margin = i.marginMode === "markup" ? Math.max(-100, marginFromMarkup(i.markup, i.discount)) : i.margin;
  const bookings = (i.volume * i.conversion) / 100;
  const sales = bookings * i.avgValue;
  const gp = (sales * margin) / 100;
  const op = gp - i.opex;
  const beSales = margin > 0 ? i.opex / (margin / 100) : null;
  return {
    effectiveMargin: margin,
    bookingsPerMonth: bookings,
    monthlySales: sales,
    monthlyGrossProfit: gp,
    monthlyOperatingProfit: op,
    annualSales: sales * 12,
    annualGrossProfit: gp * 12,
    annualOperatingProfit: op * 12,
    breakEven: {
      sales: beSales,
      bookings: beSales !== null && i.avgValue > 0 ? beSales / i.avgValue : null,
      volume: beSales !== null && i.avgValue > 0 && i.conversion > 0 ? beSales / i.avgValue / (i.conversion / 100) : null,
      conversion: beSales !== null && i.avgValue > 0 && i.volume > 0 ? Math.min(100, (beSales / i.avgValue / i.volume) * 100) : null,
    },
  };
}

export function sanitize(r: Partial<SimInput>): SimInput {
  const n = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  return {
    volume: n(r.volume, 0, 100_000, 0),
    conversion: n(r.conversion, 0, 100, 0),
    avgValue: n(r.avgValue, 0, 100_000_000, 0),
    marginMode: r.marginMode === "markup" ? "markup" : "direct",
    margin: n(r.margin, -100, 100, 0),
    markup: n(r.markup, 0, 1000, 0),
    discount: n(r.discount, 0, 100, 0),
    opex: n(r.opex, 0, 100_000_000, 0),
  };
}

export interface SavedScenario { id: string; name: string; input: SimInput; savedAt: string }

export function normalizeScenarios(raw: unknown): SavedScenario[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).flatMap((s) => {
    if (!s || typeof s !== "object") return [];
    const o = s as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.name !== "string") return [];
    return [{ id: o.id.slice(0, 40), name: o.name.slice(0, 60) || "Scenario", input: sanitize((o.input ?? {}) as Partial<SimInput>), savedAt: typeof o.savedAt === "string" ? o.savedAt.slice(0, 30) : new Date().toISOString() }];
  });
}
