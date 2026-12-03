/**
 * Smart Paste — rule-based extraction of trip details from unstructured
 * supplier emails, WhatsApp messages, hotel confirmations and itineraries.
 *
 * Principles:
 *  - Only report what is literally present in the text. Nothing is guessed:
 *    a field that cannot be found is simply absent from the result.
 *  - Every extracted field carries the snippet it came from, so the agent can
 *    verify it before applying.
 *  - Runs entirely in the browser; pasted text is never sent anywhere.
 */
import type { HotelClass, MealPlan, TransferDirection, TransferType } from "@/lib/trip-profile";
import { addDays, nightsBetweenIso } from "@/lib/trip-profile";
import { CURRENCY_CODES } from "@/lib/currency";

export interface Found<T> {
  value: T;
  source: string;
}

export interface ParsedFlight {
  flight_number: string;
  route?: string;
  departure?: string;
  source: string;
}

export interface ParsedTrip {
  destination?: Found<string>;
  hotel_name?: Found<string>;
  room_type?: Found<string>;
  nights?: Found<number>;
  start_date?: Found<string>;
  end_date?: Found<string>;
  adults?: Found<number>;
  children?: Found<number>;
  hotel_class?: Found<HotelClass>;
  meal_plan?: Found<MealPlan>;
  transfer?: Found<TransferDirection>;
  transfer_type?: Found<TransferType>;
  amount?: Found<{ value: number; currency: string | null; kind: "cost" | "price" | "unknown"; per_person: boolean }>;
  confirmation?: Found<string>;
  flights: ParsedFlight[];
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14 };
const toInt = (s: string) => (NUMBER_WORDS[s.toLowerCase()] ?? Number.parseInt(s, 10));
const NUM = "(\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen)";

const CURRENCY_SYMBOLS: Record<string, string> = { $: "USD", "€": "EUR", "£": "GBP", "₪": "ILS", "฿": "THB" };

/** Popular destinations used only to recognise a place name that is literally in the text. */
const KNOWN_PLACES = [
  "Bangkok", "Phuket", "Krabi", "Koh Samui", "Chiang Mai", "Pattaya", "Bali", "Ubud", "Seminyak", "Jakarta", "Singapore", "Kuala Lumpur", "Langkawi",
  "Maldives", "Sri Lanka", "Colombo", "Dubai", "Abu Dhabi", "Doha", "Muscat", "Oman", "Qatar", "Riyadh", "Jeddah", "Cairo", "Sharm El Sheikh",
  "Hurghada", "Marrakech", "Casablanca", "Istanbul", "Antalya", "Bodrum", "Cappadocia", "Athens", "Santorini", "Mykonos", "Crete", "Rhodes", "Cyprus",
  "Larnaca", "Paphos", "Rome", "Milan", "Venice", "Florence", "Amalfi", "Sicily", "Paris", "London", "Edinburgh", "Dublin", "Amsterdam",
  "Barcelona", "Madrid", "Mallorca", "Ibiza", "Tenerife", "Lisbon", "Porto", "Madeira", "Prague", "Vienna", "Budapest", "Berlin", "Munich", "Zurich",
  "Geneva", "Interlaken", "Copenhagen", "Stockholm", "Oslo", "Reykjavik", "Iceland", "Tbilisi", "Batumi", "Georgia", "Baku", "Tel Aviv", "Jerusalem",
  "Eilat", "Petra", "Amman", "New York", "Miami", "Orlando", "Las Vegas", "Los Angeles", "San Francisco", "Cancun", "Tulum", "Mexico City",
  "Punta Cana", "Havana", "Rio de Janeiro", "Buenos Aires", "Lima", "Cusco", "Tokyo", "Kyoto", "Osaka", "Seoul", "Hong Kong", "Macau", "Shanghai",
  "Beijing", "Hanoi", "Ho Chi Minh City", "Da Nang", "Siem Reap", "Phnom Penh", "Manila", "Boracay", "Cebu", "Sydney", "Melbourne", "Auckland",
  "Queenstown", "Fiji", "Mauritius", "Seychelles", "Zanzibar", "Cape Town", "Nairobi", "Kenya", "Tanzania", "Mombasa", "Goa", "Delhi", "Mumbai",
  "Jaipur", "Kerala", "Nepal", "Kathmandu", "Bhutan", "Thailand", "Indonesia", "Malaysia", "Vietnam", "Japan", "Italy", "France", "Spain", "Greece",
  "Turkey", "Egypt", "Morocco", "Portugal", "Switzerland", "Austria", "Croatia", "Dubrovnik", "Montenegro", "Albania",
];

const firstLineOf = (text: string, index: number) => {
  const start = text.lastIndexOf("\n", index) + 1;
  const end = text.indexOf("\n", index);
  return text.slice(start, end === -1 ? undefined : end).trim().slice(0, 160);
};

function match(text: string, re: RegExp): { m: RegExpExecArray; source: string } | null {
  const m = re.exec(text);
  return m ? { m, source: firstLineOf(text, m.index) } : null;
}

function isoFrom(day: number, month: number, year: number | null, today: Date): string | null {
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null;
  let y = year ?? today.getUTCFullYear();
  if (y < 100) y += 2000;
  const iso = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const t = Date.parse(iso + "T00:00:00Z");
  if (Number.isNaN(t) || new Date(t).getUTCDate() !== day) return null;
  // No year given and the date already passed → it means next year
  if (year === null && t < Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) {
    return `${y + 1}${iso.slice(4)}`;
  }
  return iso;
}

/** All dates in the text, in order of appearance. Slash dates are read day-first (international). */
function findDates(text: string, today: Date): { iso: string; index: number; source: string }[] {
  const out: { iso: string; index: number; source: string }[] = [];
  const push = (iso: string | null, index: number) => { if (iso) out.push({ iso, index, source: firstLineOf(text, index) }); };
  let m: RegExpExecArray | null;

  const isoRe = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g;
  while ((m = isoRe.exec(text))) push(isoFrom(+m[3]!, +m[2]!, +m[1]!, today), m.index);

  const slashRe = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g;
  while ((m = slashRe.exec(text))) push(isoFrom(+m[1]!, +m[2]!, +m[3]!, today), m.index);

  // "12-19 March 2027" / "12 – 19 Mar"
  const rangeRe = new RegExp(`\\b(\\d{1,2})\\s*(?:-|–|to)\\s*(\\d{1,2})\\s+${MONTH_RE}\\.?,?\\s*(\\d{4})?`, "gi");
  while ((m = rangeRe.exec(text))) {
    const month = MONTHS[m[3]!.toLowerCase().slice(0, 3)]!;
    const year = m[4] ? +m[4] : null;
    push(isoFrom(+m[1]!, month, year, today), m.index);
    push(isoFrom(+m[2]!, month, year, today), m.index + 1);
  }

  // "12 Mar 2027", "12th March"
  const dmyRe = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH_RE}\\.?,?\\s*(\\d{4})?`, "gi");
  while ((m = dmyRe.exec(text))) {
    if (out.some((o) => Math.abs(o.index - m!.index) < 8)) continue; // already captured by the range form
    push(isoFrom(+m[1]!, MONTHS[m[2]!.toLowerCase().slice(0, 3)]!, m[3] ? +m[3] : null, today), m.index);
  }

  // "March 12, 2027"
  const mdyRe = new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s*(\\d{4})?`, "gi");
  while ((m = mdyRe.exec(text))) {
    if (out.some((o) => Math.abs(o.index - m!.index) < 8)) continue;
    push(isoFrom(+m[2]!, MONTHS[m[1]!.toLowerCase().slice(0, 3)]!, m[3] ? +m[3] : null, today), m.index);
  }

  return out.sort((a, b) => a.index - b.index);
}

function findAmount(text: string): ParsedTrip["amount"] {
  const codes = CURRENCY_CODES.join("|");
  const re = new RegExp(
    `(?:([$€£₪฿])\\s?(\\d[\\d,]*(?:\\.\\d{1,2})?))|(?:\\b(${codes})\\s?(\\d[\\d,]*(?:\\.\\d{1,2})?))|(?:(\\d[\\d,]*(?:\\.\\d{1,2})?)\\s?(${codes}|[$€£₪฿]|usd|eur|dollars?|euros?)\\b)`,
    "gi",
  );
  const candidates: { value: number; currency: string | null; index: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const raw = m[2] ?? m[4] ?? m[5] ?? "";
    const value = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(value) || value <= 0) continue;
    const sym = m[1] ?? m[6] ?? m[3] ?? "";
    const currency = CURRENCY_SYMBOLS[sym] ?? (/^dollars?$/i.test(sym) ? "USD" : /^euros?$/i.test(sym) ? "EUR" : sym ? sym.toUpperCase() : null);
    candidates.push({ value, currency: currency && (CURRENCY_CODES as readonly string[]).includes(currency) ? currency : null, index: m.index });
  }
  if (!candidates.length) return undefined;

  // Prefer an amount on a line that talks about the total
  const lineOf = (i: number) => firstLineOf(text, i).toLowerCase();
  const best = candidates.find((c) => /total|grand|package|overall/.test(lineOf(c.index))) ?? candidates[candidates.length - 1]!;
  const line = lineOf(best.index);
  const kind: "cost" | "price" | "unknown" = /\b(cost|net|supplier|rate|nett|b2b)\b/.test(line)
    ? "cost"
    : /\b(sell|selling|retail|client price|price to client|customer price)\b/.test(line)
      ? "price"
      : "unknown";
  const per_person = /\b(pp|p\.p\.|per person|per pax|per adult|each)\b/.test(line);
  return { value: { value: best.value, currency: best.currency, kind, per_person }, source: firstLineOf(text, best.index) };
}

export function parseTripText(input: string, today = new Date()): ParsedTrip {
  const text = input.replace(/\r\n?/g, "\n").slice(0, 20_000);
  const lower = text.toLowerCase();
  const out: ParsedTrip = { flights: [] };
  let r: ReturnType<typeof match>;

  // ── Nights / days ──
  if ((r = match(text, new RegExp(`\\b${NUM}\\s*(?:nights?|nts?\\b|n\\b)`, "i")))) {
    const n = toInt(r.m[1]!);
    if (n >= 1 && n <= 365) out.nights = { value: n, source: r.source };
  } else if ((r = match(text, new RegExp(`\\b${NUM}\\s*days?\\b`, "i")))) {
    const n = toInt(r.m[1]!);
    if (n >= 2 && n <= 366) out.nights = { value: n - 1, source: r.source };
  }

  // ── Travelers ──
  if ((r = match(text, new RegExp(`\\b${NUM}\\s*(?:adults?|adt|pax|persons?|people|guests|travell?ers)\\b`, "i")))) {
    const n = toInt(r.m[1]!);
    if (n >= 1 && n <= 500) out.adults = { value: n, source: r.source };
  } else if ((r = match(text, /\b(couple|honeymoon(?:ers)?|two of us)\b/i))) {
    out.adults = { value: 2, source: r.source };
  } else if ((r = match(text, /\b(solo|single traveler|1 person)\b/i))) {
    out.adults = { value: 1, source: r.source };
  }
  if ((r = match(text, new RegExp(`\\b${NUM}\\s*(?:child(?:ren)?|kids?|chd|infants?)\\b`, "i")))) {
    const n = toInt(r.m[1]!);
    if (n >= 0 && n <= 500) out.children = { value: n, source: r.source };
  }

  // ── Hotel class ──
  if ((r = match(text, /\b([345])\s*(?:-|\s)?\s*(?:\*|★|stars?|star)/i))) out.hotel_class = { value: r.m[1] as HotelClass, source: r.source };
  else if ((r = match(text, /\b(three|four|five)[- ]star/i))) out.hotel_class = { value: String(toInt(r.m[1]!)) as HotelClass, source: r.source };
  else if ((r = match(text, /\bboutique\b/i))) out.hotel_class = { value: "boutique", source: r.source };
  else if ((r = match(text, /\b(apartment|aparthotel|serviced apartment)s?\b/i))) out.hotel_class = { value: "apartment", source: r.source };
  else if ((r = match(text, /\bresort\b/i))) out.hotel_class = { value: "resort", source: r.source };

  // ── Meal plan ──
  const meals: [RegExp, MealPlan][] = [
    [/\b(all[- ]inclusive|all incl\.?|\bAI\b)/i, "AI"],
    [/\b(full[- ]board|\bFB\b)/i, "FB"],
    [/\b(half[- ]board|\bHB\b)/i, "HB"],
    [/\b(room only|\bRO\b|no meals)/i, "RO"],
    [/\b(breakfast|B&B|\bBB\b|bed and breakfast)/i, "BB"],
  ];
  for (const [re, plan] of meals) {
    if ((r = match(text, re))) { out.meal_plan = { value: plan, source: r.source }; break; }
  }

  // ── Transfers ──
  if ((r = match(text, /\b(no transfers?|transfers? not included|without transfers?)\b/i))) out.transfer = { value: "none", source: r.source };
  else if ((r = match(text, /\b(round[- ]?trip transfers?|return transfers?|airport transfers|transfers? (?:in|to) (?:and|&) out|arrival (?:and|&) departure transfers?)\b/i))) out.transfer = { value: "round_trip", source: r.source };
  else if ((r = match(text, /\b(airport pick[- ]?up|arrival transfer|meet (?:and|&) greet)\b/i))) out.transfer = { value: "pickup", source: r.source };
  else if ((r = match(text, /\b(airport drop[- ]?off|departure transfer)\b/i))) out.transfer = { value: "dropoff", source: r.source };
  if (out.transfer && out.transfer.value !== "none") {
    if ((r = match(text, /\bprivate (?:transfer|car|vehicle|driver)s?\b|\btransfers?.{0,20}\bprivate\b/i))) out.transfer_type = { value: "private", source: r.source };
    else if ((r = match(text, /\b(shared|sic|shuttle)\b/i))) out.transfer_type = { value: "shared", source: r.source };
  }

  // ── Hotel name & room ──
  if ((r = match(text, /^\s*(?:hotel|property|accommodation)\s*[:\-–]\s*(.+)$/im))) {
    out.hotel_name = { value: r.m[1]!.trim().slice(0, 120), source: r.source };
  } else if ((r = match(text, /\b((?:[A-Z][\w'&.-]*\s+){0,4}(?:Hotel|Resort|Inn|Suites|Palace|Lodge|Villas?|Retreat|Hostel)(?:\s+(?:&\s+)?[A-Z][\w'&.-]*){0,4})/))) {
    const name = r.m[1]!.trim();
    if (name.split(/\s+/).length >= 2) out.hotel_name = { value: name.slice(0, 120), source: r.source };
  }
  if ((r = match(text, /^\s*room(?: type)?\s*[:\-–]\s*(.+)$/im))) out.room_type = { value: r.m[1]!.trim().slice(0, 120), source: r.source };
  else if ((r = match(text, /\b((?:deluxe|superior|standard|premier|executive|classic|junior suite|family|grand|club)\b[\w\s-]{0,30}?(?:room|suite|villa|king|twin|double)(?:[\w\s-]{0,20}?(?:view|pool))?)/i))) {
    out.room_type = { value: r.m[1]!.trim().replace(/\s+/g, " ").slice(0, 120), source: r.source };
  }

  // ── Destination ──
  if ((r = match(text, /^\s*(?:destination|city|country|to)\s*[:\-–]\s*(.+)$/im))) {
    out.destination = { value: r.m[1]!.trim().slice(0, 120), source: r.source };
  } else {
    let best: { name: string; index: number } | null = null;
    for (const place of KNOWN_PLACES) {
      const i = lower.search(new RegExp(`\\b${place.toLowerCase().replace(/ /g, "\\s+")}\\b`));
      if (i !== -1 && (!best || i < best.index || (i === best.index && place.length > best.name.length))) best = { name: place, index: i };
    }
    if (best) out.destination = { value: best.name, source: firstLineOf(text, best.index) };
    else {
      // "Bangkok, 7 nights…" — a leading capitalised phrase before the first comma
      const lead = /^\s*([A-Z][A-Za-z' -]{2,40}?)\s*[,\n–-]/.exec(text);
      if (lead && !/\d/.test(lead[1]!) && !/^(dear|hi|hello|hotel|room|total|from|re|subject|booking|confirmation)\b/i.test(lead[1]!)) {
        out.destination = { value: lead[1]!.trim(), source: firstLineOf(text, 0) };
      }
    }
  }

  // ── Dates ──
  const ci = match(text, /check[- ]?in\s*[:\-–]?\s*([^\n]+)/i);
  const co = match(text, /check[- ]?out\s*[:\-–]?\s*([^\n]+)/i);
  const ciDate = ci ? findDates(ci.m[1]!, today)[0] : undefined;
  const coDate = co ? findDates(co.m[1]!, today)[0] : undefined;
  const all = findDates(text, today);
  const start = ciDate?.iso ?? all[0]?.iso;
  const startSource = ci?.source ?? all[0]?.source;
  if (start && startSource) out.start_date = { value: start, source: startSource };
  const end = coDate?.iso ?? (all.length > 1 ? all.find((d) => d.iso > (start ?? ""))?.iso : undefined);
  const endSource = co?.source ?? all.find((d) => d.iso === end)?.source;
  if (end && endSource && start && end > start) out.end_date = { value: end, source: endSource };

  if (out.start_date && out.end_date) {
    const n = nightsBetweenIso(out.start_date.value, out.end_date.value);
    if (n && !out.nights) out.nights = { value: n, source: `${out.start_date.value} → ${out.end_date.value}` };
  } else if (out.start_date && out.nights && !out.end_date) {
    out.end_date = { value: addDays(out.start_date.value, out.nights.value), source: `${out.nights.value} nights from ${out.start_date.value}` };
  }

  // ── Price ──
  out.amount = findAmount(text);

  // ── Confirmation number ──
  if ((r = match(text, /\b(?:(?:confirmation|conf\.?|booking|reservation|pnr|locator)\s*)+(?:no\.?|number|#|code|ref(?:erence)?)?\s*[:#]?\s*((?=[A-Z-]*\d)[A-Z0-9][A-Z0-9-]{4,20})\b/i))) {
    if (/\d/.test(r.m[1]!)) out.confirmation = { value: r.m[1]!, source: r.source };
  }

  // ── Flights: "EK 384", "LH1234" + optional route + time on the same line ──
  const flightRe = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{2,4})\b/g;
  let fm: RegExpExecArray | null;
  const seen = new Set<string>();
  while ((fm = flightRe.exec(text)) && out.flights.length < 8) {
    const line = firstLineOf(text, fm.index);
    if (!/(flight|dep|arr|→|->|\b[A-Z]{3}\s*[-–→>]+\s*[A-Z]{3}\b|\d{1,2}:\d{2})/i.test(line)) continue;
    const code = `${fm[1]}${fm[2]}`;
    if (seen.has(code) || /^(AI|HB|FB|BB|RO)$/.test(fm[1]!)) continue;
    seen.add(code);
    const route = /\b([A-Z]{3})\s*(?:-|–|→|->|>|to)\s*([A-Z]{3})\b/.exec(line);
    const time = /\b(\d{1,2}:\d{2})\b/.exec(line);
    out.flights.push({ flight_number: code, ...(route ? { route: `${route[1]} → ${route[2]}` } : {}), ...(time ? { departure: time[1] } : {}), source: line });
  }

  return out;
}

/** Number of fields found — used to tell the agent how much was recognised. */
export const countFound = (p: ParsedTrip) =>
  Object.entries(p).filter(([k, v]) => (k === "flights" ? (v as unknown[]).length > 0 : v !== undefined)).length;
