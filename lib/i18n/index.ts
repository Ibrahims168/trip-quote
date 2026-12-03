/**
 * Lightweight i18n. English is the default; Arabic and Hebrew are RTL.
 * Customer-facing quotation pages are fully translated. To add a language:
 *   1. copy en.ts → xx.ts and translate,
 *   2. register it below,
 *   3. add 'xx' to the agencies.quote_language CHECK constraint.
 */
import en from "./en";
import ar from "./ar";
import he from "./he";

export type Dictionary = typeof en;
export type Locale = "en" | "ar" | "he";

const dictionaries: Record<Locale, Dictionary> = { en, ar, he };
export const LOCALES: { code: Locale; label: string; dir: "ltr" | "rtl" }[] = [
  { code: "en", label: "English", dir: "ltr" },
  { code: "ar", label: "العربية", dir: "rtl" },
  { code: "he", label: "עברית", dir: "rtl" },
];

export const getDictionary = (locale: string | null | undefined): Dictionary =>
  dictionaries[(locale as Locale) ?? "en"] ?? en;

export const dirFor = (locale: string | null | undefined) => (locale === "ar" || locale === "he" ? "rtl" : "ltr");

/** Replace {name} tokens. */
export const t = (s: string, vars: Record<string, string | number> = {}) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
