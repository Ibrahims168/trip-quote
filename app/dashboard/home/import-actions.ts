"use server";
import { requireAgency } from "@/lib/auth";
import { loadFx } from "@/lib/dashboard/server";
import { CURRENCY_CODES } from "@/lib/currency";

/**
 * ECB reference rates for converting extracted supplier prices (free — no AI).
 * Returns units of each currency per 1 `base`, or the currencies that have no rate.
 */
export async function importRates(base: string, from: string[]): Promise<{ ok: true; base: string; date: string | null; rates: Record<string, number>; missing: string[] } | { ok: false; error: string }> {
  await requireAgency();
  const b = String(base).toUpperCase();
  if (!(CURRENCY_CODES as readonly string[]).includes(b)) return { ok: false, error: `${b} isn't a currency TripQuote quotes in.` };
  const list = [...new Set(from.map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c) && c !== b))].slice(0, 12);
  if (!list.length) return { ok: true, base: b, date: null, rates: {}, missing: [] };
  const fx = await loadFx(b, list);
  const missing = list.filter((c) => !(fx.rates[c] > 0));
  return { ok: true, base: b, date: fx.date, rates: fx.rates, missing };
}
