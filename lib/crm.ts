/**
 * CRM helpers — pure functions (unit-tested). Everything is derived from the
 * agency's real records; nothing is predicted or invented.
 */
import { effectiveStatus } from "@/lib/stats";
import type { QuoteStatus } from "@/lib/quote-config";

// ── Customer segments ───────────────────────────────────────────────
export type Segment = "new_lead" | "active_lead" | "existing" | "returning" | "vip" | "inactive";
export const SEGMENTS: Record<Segment, { label: string; tone: string; hint: string }> = {
  new_lead: { label: "New lead", tone: "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300", hint: "No quotation yet" },
  active_lead: { label: "Active lead", tone: "bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300", hint: "Has an open quotation" },
  existing: { label: "Customer", tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300", hint: "One accepted quotation" },
  returning: { label: "Returning", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200", hint: "Two or more accepted quotations" },
  vip: { label: "VIP", tone: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300", hint: "Set manually" },
  inactive: { label: "Inactive", tone: "bg-muted text-muted-foreground", hint: "No activity for 6 months" },
};
export const SEGMENT_ORDER = Object.keys(SEGMENTS) as Segment[];

export const TAG_PRESETS = ["Honeymoon", "Family", "Luxury travel", "Budget travel", "Business travel", "Thailand", "Europe"];

export interface CustomerQuoteLite {
  status: QuoteStatus;
  valid_until: string | null;
  updated_at: string;
  created_at: string;
}

/** Automatic segment from real quotation history. A manual status always wins. */
export function autoSegment(quotes: CustomerQuoteLite[], customerCreatedAt: string, now = new Date()): Segment {
  const accepted = quotes.filter((q) => effectiveStatus(q) === "accepted").length;
  const open = quotes.some((q) => ["draft", "sent", "viewed"].includes(effectiveStatus(q)));
  const last = Math.max(Date.parse(customerCreatedAt), ...quotes.map((q) => Date.parse(q.updated_at)));
  if (now.getTime() - last > 182 * 86_400_000) return "inactive";
  if (accepted >= 2) return "returning";
  if (accepted === 1) return open ? "active_lead" : "existing";
  if (open) return "active_lead";
  return "new_lead";
}
export const segmentOf = (manual: string | null | undefined, auto: Segment): Segment =>
  manual && manual in SEGMENTS ? (manual as Segment) : auto;

// ── Contact normalisation & duplicates ──────────────────────────────
export const normEmail = (e?: string | null) => (e ?? "").trim().toLowerCase();
/** Digits only, without a leading international "00". Good enough to compare numbers. */
export const normPhone = (p?: string | null) => (p ?? "").replace(/[^\d]/g, "").replace(/^00/, "");
export const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

export interface ContactLike { id?: string; full_name: string; email?: string | null; phone?: string | null }

/** Existing records that share an email or phone number (last 9 digits) with the candidate. */
export function findDuplicates<T extends ContactLike>(candidate: ContactLike, existing: T[]): { match: T; reason: "email" | "phone" }[] {
  const e = normEmail(candidate.email);
  const p = normPhone(candidate.phone);
  const tail = p.length >= 7 ? p.slice(-9) : "";
  const out: { match: T; reason: "email" | "phone" }[] = [];
  for (const x of existing) {
    if (candidate.id && x.id === candidate.id) continue;
    if (e && normEmail(x.email) === e) out.push({ match: x, reason: "email" });
    else if (tail && normPhone(x.phone).endsWith(tail)) out.push({ match: x, reason: "phone" });
  }
  return out;
}

// ── Countries & dialling codes (searchable lists) ───────────────────
export const COUNTRIES: { name: string; code: string; dial: string }[] = [
  ["Afghanistan", "AF", "93"], ["Albania", "AL", "355"], ["Algeria", "DZ", "213"], ["Argentina", "AR", "54"], ["Armenia", "AM", "374"], ["Australia", "AU", "61"],
  ["Austria", "AT", "43"], ["Azerbaijan", "AZ", "994"], ["Bahrain", "BH", "973"], ["Bangladesh", "BD", "880"], ["Belgium", "BE", "32"], ["Brazil", "BR", "55"],
  ["Bulgaria", "BG", "359"], ["Cambodia", "KH", "855"], ["Canada", "CA", "1"], ["Chile", "CL", "56"], ["China", "CN", "86"], ["Colombia", "CO", "57"],
  ["Croatia", "HR", "385"], ["Cyprus", "CY", "357"], ["Czechia", "CZ", "420"], ["Denmark", "DK", "45"], ["Egypt", "EG", "20"], ["Estonia", "EE", "372"],
  ["Finland", "FI", "358"], ["France", "FR", "33"], ["Georgia", "GE", "995"], ["Germany", "DE", "49"], ["Greece", "GR", "30"], ["Hong Kong", "HK", "852"],
  ["Hungary", "HU", "36"], ["Iceland", "IS", "354"], ["India", "IN", "91"], ["Indonesia", "ID", "62"], ["Ireland", "IE", "353"], ["Israel", "IL", "972"],
  ["Italy", "IT", "39"], ["Japan", "JP", "81"], ["Jordan", "JO", "962"], ["Kazakhstan", "KZ", "7"], ["Kenya", "KE", "254"], ["Kuwait", "KW", "965"],
  ["Latvia", "LV", "371"], ["Lebanon", "LB", "961"], ["Lithuania", "LT", "370"], ["Luxembourg", "LU", "352"], ["Malaysia", "MY", "60"], ["Maldives", "MV", "960"],
  ["Malta", "MT", "356"], ["Mauritius", "MU", "230"], ["Mexico", "MX", "52"], ["Morocco", "MA", "212"], ["Netherlands", "NL", "31"], ["New Zealand", "NZ", "64"],
  ["Nigeria", "NG", "234"], ["Norway", "NO", "47"], ["Oman", "OM", "968"], ["Pakistan", "PK", "92"], ["Palestine", "PS", "970"], ["Peru", "PE", "51"],
  ["Philippines", "PH", "63"], ["Poland", "PL", "48"], ["Portugal", "PT", "351"], ["Qatar", "QA", "974"], ["Romania", "RO", "40"], ["Saudi Arabia", "SA", "966"],
  ["Serbia", "RS", "381"], ["Singapore", "SG", "65"], ["Slovakia", "SK", "421"], ["Slovenia", "SI", "386"], ["South Africa", "ZA", "27"], ["South Korea", "KR", "82"],
  ["Spain", "ES", "34"], ["Sri Lanka", "LK", "94"], ["Sweden", "SE", "46"], ["Switzerland", "CH", "41"], ["Taiwan", "TW", "886"], ["Tanzania", "TZ", "255"],
  ["Thailand", "TH", "66"], ["Tunisia", "TN", "216"], ["Turkey", "TR", "90"], ["Ukraine", "UA", "380"], ["United Arab Emirates", "AE", "971"],
  ["United Kingdom", "GB", "44"], ["United States", "US", "1"], ["Uruguay", "UY", "598"], ["Uzbekistan", "UZ", "998"], ["Vietnam", "VN", "84"],
].map(([name, code, dial]) => ({ name: name!, code: code!, dial: dial! }));

export const LANGUAGES = [
  { code: "en", label: "English" }, { code: "ar", label: "العربية" }, { code: "he", label: "עברית" }, { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" }, { code: "es", label: "Español" }, { code: "it", label: "Italiano" }, { code: "ru", label: "Русский" },
  { code: "th", label: "ไทย" }, { code: "zh", label: "中文" },
];

/** "+44" + "7700 900123" → "+44 7700 900123" (keeps what the agent typed, just prefixes the code). */
export function joinPhone(dial: string, local: string) {
  const l = local.trim();
  if (!l) return "";
  if (l.startsWith("+")) return l;
  return `+${dial} ${l.replace(/^0+/, "")}`;
}

// ── CSV ─────────────────────────────────────────────────────────────
/** RFC 4180 parser: quotes, escaped quotes, commas/semicolons and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** CSV with a BOM so Excel opens UTF-8 (accents, Arabic, Hebrew) correctly. Formula-like cells are neutralised. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
}

export const CUSTOMER_FIELDS = [
  { key: "full_name", label: "Full name", required: true, guess: /^(full ?name|name|customer|client|traveler|traveller)$/i },
  { key: "first_name", label: "First name", guess: /^(first ?name|given ?name|first)$/i },
  { key: "last_name", label: "Last name", guess: /^(last ?name|surname|family ?name|last)$/i },
  { key: "email", label: "Email", guess: /e-?mail/i },
  { key: "phone", label: "Phone", guess: /(phone|mobile|whats ?app|tel)/i },
  { key: "country", label: "Country", guess: /(country|nationality)/i },
  { key: "tags", label: "Tags", guess: /(tags?|labels?|segment)/i },
  { key: "notes", label: "Notes", guess: /(notes?|comments?|remarks?)/i },
] as const;
export type CustomerFieldKey = (typeof CUSTOMER_FIELDS)[number]["key"];

export function guessMapping(headers: string[]): Record<number, CustomerFieldKey | ""> {
  const used = new Set<string>();
  const out: Record<number, CustomerFieldKey | ""> = {};
  headers.forEach((h, i) => {
    const f = CUSTOMER_FIELDS.find((x) => !used.has(x.key) && x.guess.test(h.trim()));
    out[i] = f ? f.key : "";
    if (f) used.add(f.key);
  });
  return out;
}

export interface ImportRow { full_name: string; email: string | null; phone: string | null; country: string | null; tags: string[]; notes: string | null }

/** Builds validated rows from the CSV using the column mapping. Errors are per row and never silently dropped. */
export function buildImportRows(rows: string[][], mapping: Record<number, CustomerFieldKey | "">) {
  const out: { row: ImportRow; line: number; errors: string[] }[] = [];
  rows.forEach((cells, idx) => {
    const get = (k: CustomerFieldKey) => {
      const col = Object.entries(mapping).find(([, v]) => v === k)?.[0];
      return col === undefined ? "" : (cells[Number(col)] ?? "").trim();
    };
    const name = get("full_name") || [get("first_name"), get("last_name")].filter(Boolean).join(" ");
    const email = get("email");
    const errors: string[] = [];
    if (!name) errors.push("Missing name");
    if (name.length > 160) errors.push("Name is too long");
    if (email && !isEmail(email)) errors.push("Invalid email");
    out.push({
      line: idx + 2,
      errors,
      row: {
        full_name: name.slice(0, 160),
        email: email ? email.toLowerCase() : null,
        phone: get("phone") || null,
        country: get("country") || null,
        tags: get("tags").split(/[|,;]/).map((t) => t.trim()).filter(Boolean).slice(0, 10),
        notes: get("notes") || null,
      },
    });
  });
  return out;
}

// ── Quotation pipeline ──────────────────────────────────────────────
export type Stage = "draft" | "sent" | "viewed" | "negotiation" | "accepted" | "rejected" | "expired";
export const STAGES: { key: Stage; label: string; dot: string }[] = [
  { key: "draft", label: "Draft", dot: "bg-slate-400" },
  { key: "sent", label: "Sent", dot: "bg-blue-500" },
  { key: "viewed", label: "Viewed", dot: "bg-violet-500" },
  { key: "negotiation", label: "Negotiation", dot: "bg-sky-500" },
  { key: "accepted", label: "Accepted", dot: "bg-emerald-500" },
  { key: "rejected", label: "Declined", dot: "bg-rose-500" },
  { key: "expired", label: "Expired", dot: "bg-amber-500" },
];

export function stageOf(q: { status: QuoteStatus; valid_until: string | null; in_negotiation?: boolean | null }): Stage {
  const s = effectiveStatus(q);
  if ((s === "sent" || s === "viewed") && q.in_negotiation) return "negotiation";
  return s;
}

/**
 * Which manual moves are honest. Sent, Viewed and Expired come only from real
 * events (sending, customer views, dates) and can never be set by dragging.
 */
export function canMove(from: Stage, to: Stage): { ok: true } | { ok: false; reason: string } {
  if (from === to) return { ok: false, reason: "" };
  if (to === "viewed") return { ok: false, reason: "“Viewed” is set automatically when the customer opens the quotation." };
  if (to === "expired") return { ok: false, reason: "Quotations expire automatically on their validity date." };
  if (to === "sent") {
    if (from === "negotiation") return { ok: true };
    return { ok: false, reason: from === "draft" ? "Send the quotation (or copy its link) to move it to Sent." : "Answered quotations can't be moved back to Sent." };
  }
  if (to === "draft") return { ok: false, reason: "Sent quotations can't become drafts again — duplicate it instead." };
  if (to === "negotiation") return from === "sent" || from === "viewed" ? { ok: true } : { ok: false, reason: "Only quotations the customer has received can be in negotiation." };
  if (to === "accepted" || to === "rejected") {
    if (from === "accepted" || from === "rejected") return { ok: false, reason: "This quotation has already been answered." };
    if (from === "draft") return { ok: false, reason: "Send the quotation before recording a response." };
    return { ok: true };
  }
  return { ok: false, reason: "That move isn't possible." };
}
