/**
 * Structured service details (flights, hotels, transfers, activities).
 *
 * Details are stored as a flat Record<string, string>. Readable keys
 * (departure, check_in, baggage…) are what customers see and what older
 * quotations, Smart Paste and AI imports already contain. Pickers also keep
 * machine values in keys that start with "_" (exact date/time, time zone,
 * baggage choices); those are never shown to customers and are only used to
 * re-open the pickers and to validate.
 */

export const isInternalKey = (k: string) => k.startsWith("_");
/** Details safe to show a customer (drops "_" keys and empty values). */
export function publicDetails(d: Record<string, string> | null | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(d ?? {}).filter(([k, v]) => !isInternalKey(k) && String(v ?? "").trim() !== ""));
}

// ── Options ───────────────────────────────────────────────────────────
export const CABIN_CLASSES = ["Economy", "Premium Economy", "Business Class", "First Class"] as const;
export const ROOM_TYPES = ["Single", "Double", "Twin", "Triple", "Deluxe", "Suite", "Family Room"] as const;
export const VEHICLES = ["Private car", "Private minivan", "Luxury car", "Shared shuttle", "Coach"] as const;
export const CHECKED_WEIGHTS = [15, 20, 23, 25, 30, 32] as const;

// ── Dates ─────────────────────────────────────────────────────────────
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DT_RE = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/;

/** Valid calendar date (rejects 2026-02-30). */
export function isValidDate(v: string | undefined): v is string {
  const m = v ? DATE_RE.exec(v) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && y >= 1990 && y <= 2100;
}

/** "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm" with a real date and a real time. */
export function isValidDateTime(v: string | undefined): v is string {
  const m = v ? DT_RE.exec(v) : null;
  if (!m || !isValidDate(v!.slice(0, 10))) return false;
  if (m[4] === undefined) return true;
  return Number(m[4]) < 24 && Number(m[5]) < 60;
}

export const splitDateTime = (v: string | undefined) => ({ date: v?.slice(0, 10) ?? "", time: v && v.length > 10 ? v.slice(11, 16) : "" });
export const joinDateTime = (date: string, time: string) => (date ? (time ? `${date}T${time}` : date) : "");

export function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole nights between two dates; null when either is invalid. */
export function nightsBetween(checkIn: string | undefined, checkOut: string | undefined): number | null {
  if (!isValidDate(checkIn) || !isValidDate(checkOut)) return null;
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Thu, 12 Mar 2026" — locale-independent so server and browser render the same. */
export function formatDay(iso: string): string {
  if (!isValidDate(iso.slice(0, 10))) return iso;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${WD[d.getUTCDay()]}, ${d.getUTCDate()} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

// ── Time zones ────────────────────────────────────────────────────────
export function isValidTimeZone(tz: string | undefined): tz is string {
  if (!tz) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** Minutes the zone is ahead of UTC at an instant (e.g. Dubai → 240). */
export function tzOffsetMinutes(tz: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"));
  return Math.round((asUtc - Math.floor(utcMs / 60_000) * 60_000) / 60_000);
}

/** UTC instant of a wall-clock time in a zone (no zone → treated as UTC, i.e. "same clock"). */
export function zonedToUtc(local: string, tz?: string): number | null {
  if (!isValidDateTime(local)) return null;
  const { date, time } = splitDateTime(local);
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = (time || "00:00").split(":").map(Number) as [number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  if (!isValidTimeZone(tz)) return guess;
  let utc = guess - tzOffsetMinutes(tz, guess) * 60_000;
  utc = guess - tzOffsetMinutes(tz, utc) * 60_000; // second pass settles DST edges
  return utc;
}

/** "GMT+4", "GMT-5:30". */
export function offsetLabel(tz: string, utcMs: number): string {
  const m = tzOffsetMinutes(tz, utcMs);
  if (m === 0) return "GMT";
  const sign = m > 0 ? "+" : "-";
  const a = Math.abs(m);
  return `GMT${sign}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, "0")}` : ""}`;
}

/** "Asia/Ho_Chi_Minh" → "Ho Chi Minh". */
export const tzCity = (tz: string) => tz.split("/").pop()!.replace(/_/g, " ");

let ZONES: string[] | null = null;
export function allTimeZones(): string[] {
  if (ZONES) return ZONES;
  try { ZONES = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone"); } catch { ZONES = []; }
  return ZONES;
}

// ── Display strings (what the customer reads) ────────────────────────
/**
 * "Thu, 12 Mar 2026 · 09:40 (Dubai, GMT+4)". When `ref` (the departure) is
 * given and the local date is later, adds "(+1 day)" for overnight flights.
 */
export function formatDateTimeDisplay(local: string, tz?: string, ref?: string): string {
  if (!isValidDateTime(local)) return "";
  const { date, time } = splitDateTime(local);
  let out = formatDay(date);
  if (time) out += ` · ${time}`;
  if (time && isValidTimeZone(tz)) out += ` (${tzCity(tz)}, ${offsetLabel(tz, zonedToUtc(local, tz)!)})`;
  if (ref && isValidDateTime(ref)) {
    const days = nightsBetween(ref.slice(0, 10), date);
    if (days && days > 0) out += ` (+${days} day${days > 1 ? "s" : ""})`;
  }
  return out;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? `${h}h${m ? ` ${String(m).padStart(2, "0")}m` : ""}` : `${m}m`;
}

/** Flight time across time zones; null when either side lacks a date and time. */
export function flightMinutes(d: Record<string, string>): number | null {
  if (!d._dep?.includes("T") || !d._arr?.includes("T")) return null;
  const a = zonedToUtc(d._dep, d._dep_tz), b = zonedToUtc(d._arr, d._arr_tz);
  return a === null || b === null ? null : Math.round((b - a) / 60_000);
}

// ── Baggage ───────────────────────────────────────────────────────────
export interface Baggage { personal: boolean; cabin: boolean; checkedKg: number | null; checkedPieces: number; custom: string }
export const EMPTY_BAGGAGE: Baggage = { personal: false, cabin: false, checkedKg: null, checkedPieces: 1, custom: "" };

/** `_bag` = "personal|cabin|checked:23x2", custom text in `_bag_note`. */
export function decodeBaggage(d: Record<string, string>): Baggage {
  const b: Baggage = { ...EMPTY_BAGGAGE, custom: (d._bag_note ?? "").slice(0, 120) };
  for (const t of (d._bag ?? "").split("|")) {
    if (t === "personal") b.personal = true;
    else if (t === "cabin") b.cabin = true;
    else {
      const m = /^checked:(\d{1,2})(?:x([1-5]))?$/.exec(t);
      if (m) { b.checkedKg = Number(m[1]); b.checkedPieces = Number(m[2] ?? 1); }
    }
  }
  return b;
}

export function baggageLabel(b: Baggage): string {
  return [
    b.personal && "Personal item",
    b.cabin && "Cabin bag",
    b.checkedKg && `${b.checkedPieces > 1 ? `${b.checkedPieces} × ` : ""}${b.checkedKg} kg checked`,
    b.custom.trim(),
  ].filter(Boolean).join(" · ");
}

/** Writes baggage back into details (machine + readable keys). */
export function withBaggage(d: Record<string, string>, b: Baggage): Record<string, string> {
  const tokens = [b.personal && "personal", b.cabin && "cabin", b.checkedKg && `checked:${b.checkedKg}${b.checkedPieces > 1 ? `x${b.checkedPieces}` : ""}`].filter(Boolean) as string[];
  const next = { ...d };
  setOrDelete(next, "_bag", tokens.join("|"));
  setOrDelete(next, "_bag_note", b.custom.trim().slice(0, 120));
  setOrDelete(next, "baggage", baggageLabel(b));
  return next;
}

function setOrDelete(d: Record<string, string>, k: string, v: string | null | undefined) {
  if (v && v.trim()) d[k] = v; else delete d[k];
}

// ── Updates that keep readable text in step ──────────────────────────
/** Sets a flight side ("dep" | "arr") and refreshes both readable strings (arrival shows "+1 day" relative to departure). */
export function withFlightTime(d: Record<string, string>, side: "dep" | "arr", local: string, tz: string | undefined): Record<string, string> {
  const next = { ...d };
  setOrDelete(next, `_${side}`, isValidDateTime(local) ? local : "");
  setOrDelete(next, `_${side}_tz`, isValidTimeZone(tz) ? tz : "");
  if (next._dep) next.departure = formatDateTimeDisplay(next._dep, next._dep_tz);
  else if (side === "dep") delete next.departure;
  if (next._arr) next.arrival = formatDateTimeDisplay(next._arr, next._arr_tz, next._dep);
  else if (side === "arr") delete next.arrival;
  return next;
}

/** Sets hotel check-in/out and recalculates nights. */
export function withStay(d: Record<string, string>, checkIn: string, checkOut: string): Record<string, string> {
  const next = { ...d };
  setOrDelete(next, "_in", isValidDate(checkIn) ? checkIn : "");
  setOrDelete(next, "_out", isValidDate(checkOut) ? checkOut : "");
  if (next._in) next.check_in = formatDay(next._in); else delete next.check_in;
  if (next._out) next.check_out = formatDay(next._out); else delete next.check_out;
  const n = nightsBetween(next._in, next._out);
  if (n !== null && n > 0) next.nights = String(n);
  return next;
}

/** Sets a single date/time field (transfer pick-up, activity date) and its readable text. */
export function withMoment(d: Record<string, string>, key: string, local: string): Record<string, string> {
  const next = { ...d };
  setOrDelete(next, `_${key}`, isValidDateTime(local) ? local : "");
  if (next[`_${key}`]) next[key] = formatDateTimeDisplay(next[`_${key}`]!); else delete next[key];
  return next;
}

// ── Validation ────────────────────────────────────────────────────────
export interface DetailIssue { key: string; message: string; severity: "error" | "warning" }

export function detailIssues(category: string, d: Record<string, string>, trip?: { start?: string; end?: string }): DetailIssue[] {
  const out: DetailIssue[] = [];
  const start = isValidDate(trip?.start) ? trip!.start : undefined;
  const end = isValidDate(trip?.end) ? trip!.end : undefined;
  const outside = (day: string) => (start && day < addDaysIso(start, -1)) || (end && day > addDaysIso(end, 1));

  if (category === "flight") {
    for (const side of ["dep", "arr"] as const) {
      const v = d[`_${side}`];
      if (v && !isValidDateTime(v)) out.push({ key: side === "dep" ? "departure" : "arrival", message: "That date isn't valid.", severity: "error" });
      const tz = d[`_${side}_tz`];
      if (tz && !isValidTimeZone(tz)) out.push({ key: side === "dep" ? "departure" : "arrival", message: `“${tz}” isn't a known time zone.`, severity: "error" });
    }
    const mins = flightMinutes(d);
    if (mins !== null && mins <= 0) out.push({ key: "arrival", message: "Arrival is before departure — check the dates, times and time zones.", severity: "error" });
    else if (mins !== null && mins > 36 * 60) out.push({ key: "arrival", message: `Flight time would be ${formatDuration(mins)} — check the dates.`, severity: "warning" });
    else if (!d._dep?.includes("T") && d._dep && d._arr && d._arr.slice(0, 10) < d._dep.slice(0, 10)) out.push({ key: "arrival", message: "Arrival date is before the departure date.", severity: "error" });
    if (d._dep && isValidDateTime(d._dep) && outside(d._dep.slice(0, 10))) out.push({ key: "departure", message: "Outside the trip dates.", severity: "warning" });
  }

  if (category === "hotel") {
    if (d._in && !isValidDate(d._in)) out.push({ key: "check_in", message: "That date isn't valid.", severity: "error" });
    if (d._out && !isValidDate(d._out)) out.push({ key: "check_out", message: "That date isn't valid.", severity: "error" });
    const n = nightsBetween(d._in, d._out);
    if (n !== null && n <= 0) out.push({ key: "check_out", message: "Check-out must be after check-in.", severity: "error" });
    if (n !== null && n > 90) out.push({ key: "check_out", message: `That's ${n} nights — check the dates.`, severity: "warning" });
    if (d._in && isValidDate(d._in) && outside(d._in)) out.push({ key: "check_in", message: "Outside the trip dates.", severity: "warning" });
    if (d._out && isValidDate(d._out) && outside(d._out)) out.push({ key: "check_out", message: "Outside the trip dates.", severity: "warning" });
    const stars = d.stars ? Number(d.stars) : null;
    if (stars !== null && (!Number.isInteger(stars) || stars < 1 || stars > 5)) out.push({ key: "stars", message: "Stars go from 1 to 5.", severity: "warning" });
  }

  for (const key of ["date"]) {
    const v = d[`_${key}`];
    if (v && !isValidDateTime(v)) out.push({ key, message: "That date isn't valid.", severity: "error" });
    else if (v && outside(v.slice(0, 10))) out.push({ key, message: "Outside the trip dates.", severity: "warning" });
  }
  return out;
}
