export const CURRENCIES = [
  { code: "USD", label: "US Dollar", symbol: "$" },
  { code: "EUR", label: "Euro", symbol: "€" },
  { code: "GBP", label: "British Pound", symbol: "£" },
  { code: "ILS", label: "Israeli Shekel", symbol: "₪" },
  { code: "AED", label: "UAE Dirham", symbol: "د.إ" },
  { code: "THB", label: "Thai Baht", symbol: "฿" },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]["code"];
export const CURRENCY_CODES = CURRENCIES.map((c) => c.code) as [CurrencyCode, ...CurrencyCode[]];

const LOCALE_FOR: Record<string, string> = { en: "en-US", ar: "ar-AE", he: "he-IL" };

export function formatMoney(amount: number | string | null | undefined, currency: string, lang = "en") {
  const n = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat(LOCALE_FOR[lang] ?? lang, {
      style: "currency",
      currency,
      maximumFractionDigits: Math.abs(n) >= 10000 ? 0 : 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}

export function formatDate(d: string | Date | null | undefined, lang = "en", opts?: Intl.DateTimeFormatOptions) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d.length === 10 ? d + "T00:00:00" : d) : d;
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(LOCALE_FOR[lang] ?? lang, opts ?? { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export function nightsBetween(start?: string | null, end?: string | null) {
  if (!start || !end) return 0;
  const ms = new Date(end).getTime() - new Date(start).getTime();
  return Math.max(0, Math.round(ms / 86_400_000));
}
