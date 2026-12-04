/**
 * Reporting periods shared by Overview and Analytics. Everything is UTC and
 * half-open ([from, to)), so a quotation always lands in exactly one bucket.
 */
const DAY = 86_400_000;

export type PeriodKey = "7d" | "30d" | "90d" | "mtd" | "qtd" | "ytd" | "12m" | "all" | "custom";
export type CompareMode = "previous" | "yoy" | "none";
export type Granularity = "day" | "week" | "month";

export const PERIOD_OPTIONS: { key: Exclude<PeriodKey, "custom">; label: string; short: string }[] = [
  { key: "7d", label: "Last 7 days", short: "7D" },
  { key: "30d", label: "Last 30 days", short: "30D" },
  { key: "90d", label: "Last 90 days", short: "90D" },
  { key: "mtd", label: "Month to date", short: "MTD" },
  { key: "qtd", label: "Quarter to date", short: "QTD" },
  { key: "ytd", label: "Year to date", short: "YTD" },
  { key: "12m", label: "Last 12 months", short: "12M" },
  { key: "all", label: "All time", short: "All" },
];
export const isPeriodKey = (v: unknown): v is PeriodKey => v === "custom" || PERIOD_OPTIONS.some((p) => p.key === v);
export const isCompareMode = (v: unknown): v is CompareMode => v === "previous" || v === "yoy" || v === "none";

export interface Bucket { start: number; end: number; label: string }

export interface Period {
  key: PeriodKey;
  label: string;
  from: number;
  /** Exclusive end. */
  to: number;
  compare: CompareMode;
  compareFrom: number | null;
  compareTo: number | null;
  compareLabel: string;
  granularity: Granularity;
  buckets: Bucket[];
  /** Same offsets as `buckets`, shifted into the comparison window (empty when compare = none). */
  compareBuckets: Bucket[];
  /** ISO dates (inclusive) for display and URLs. */
  fromIso: string;
  toIso: string;
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayStart = (ms: number) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
const validIso = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
const shiftYears = (ms: number, n: number) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear() + n, d.getUTCMonth(), d.getUTCDate()); };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDay = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

export function pickGranularity(spanMs: number): Granularity {
  if (spanMs <= 35 * DAY) return "day";
  if (spanMs <= 200 * DAY) return "week";
  return "month";
}

export function makeBuckets(from: number, to: number, g: Granularity): Bucket[] {
  const out: Bucket[] = [];
  if (to <= from) return out;
  if (g === "month") {
    const d = new Date(from);
    let y = d.getUTCFullYear(), m = d.getUTCMonth();
    let start = from;
    while (start < to && out.length < 240) {
      const next = Date.UTC(y, m + 1, 1);
      const multiYear = new Date(to - 1).getUTCFullYear() !== new Date(from).getUTCFullYear();
      out.push({ start, end: Math.min(next, to), label: `${MONTHS[m]}${multiYear ? ` ${String(y).slice(2)}` : ""}` });
      start = next; m++; if (m > 11) { m = 0; y++; }
    }
    return out;
  }
  const step = g === "day" ? DAY : 7 * DAY;
  for (let s = from; s < to && out.length < 400; s += step) out.push({ start: s, end: Math.min(s + step, to), label: fmtDay(s) });
  return out;
}

/**
 * Resolves a period. `earliest` (ms) is the first record date, used for "all".
 * Custom ranges take inclusive ISO dates and are capped at 5 years.
 */
export function resolvePeriod(
  input: { key?: unknown; from?: unknown; to?: unknown; compare?: unknown },
  now: Date,
  earliest?: number | null,
): Period {
  let key: PeriodKey = isPeriodKey(input.key) ? input.key : "30d";
  const compare: CompareMode = isCompareMode(input.compare) ? input.compare : "previous";
  const today = dayStart(now.getTime());
  const to0 = today + DAY; // through the end of today
  const d = new Date(today);
  let from: number, to = to0, label: string;

  if (key === "custom" && validIso(input.from) && validIso(input.to)) {
    let a = Date.parse(input.from + "T00:00:00Z"), b = Date.parse(input.to + "T00:00:00Z") + DAY;
    if (b < a) [a, b] = [b - DAY, a + DAY];
    if (b - a > 5 * 366 * DAY) a = b - 5 * 366 * DAY;
    from = a; to = b;
    label = `${fmtDay(a)} ${new Date(a).getUTCFullYear()} – ${fmtDay(b - DAY)} ${new Date(b - DAY).getUTCFullYear()}`;
  } else {
    if (key === "custom") key = "30d";
    switch (key) {
      case "7d": from = to0 - 7 * DAY; break;
      case "30d": from = to0 - 30 * DAY; break;
      case "90d": from = to0 - 90 * DAY; break;
      case "mtd": from = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); break;
      case "qtd": from = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); break;
      case "ytd": from = Date.UTC(d.getUTCFullYear(), 0, 1); break;
      case "12m": from = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 11, 1); break;
      default: from = earliest && earliest < to0 ? dayStart(earliest) : to0 - 365 * DAY;
    }
    label = PERIOD_OPTIONS.find((p) => p.key === key)!.label;
  }

  const span = to - from;
  const granularity = pickGranularity(span);
  const buckets = makeBuckets(from, to, granularity);
  let compareFrom: number | null = null, compareTo: number | null = null, compareLabel = "";
  if (compare === "previous" && key !== "all") { compareFrom = from - span; compareTo = from; compareLabel = "previous period"; }
  if (compare === "yoy") { compareFrom = shiftYears(from, -1); compareTo = shiftYears(to, -1); compareLabel = "same period last year"; }
  const offset = compareFrom !== null ? compareFrom - from : 0;
  const compareBuckets = compareFrom === null ? [] : buckets.map((b) => ({ start: b.start + offset, end: b.end + offset, label: b.label }));
  return {
    key, label, from, to, compare: compareFrom === null ? "none" : compare, compareFrom, compareTo, compareLabel,
    granularity, buckets, compareBuckets, fromIso: iso(from), toIso: iso(to - DAY),
  };
}

export const inWindow = (ms: number | null | undefined, from: number, to: number) => ms != null && Number.isFinite(ms) && ms >= from && ms < to;
