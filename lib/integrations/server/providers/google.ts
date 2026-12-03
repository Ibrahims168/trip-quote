import "server-only";
import { randomBytes } from "node:crypto";
import { IntegrationError, request } from "../http";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Strips CR/LF so values can't inject extra email headers. */
const headerSafe = (v: string) => v.replace(/[\r\n]+/g, " ").trim();
const encodeHeader = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, "utf8").toString("base64")}?=`);
export const isEmail = (v: string) => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]{2,}$/.test(v) && v.length <= 254;

/** Adds one day to YYYY-MM-DD (calendar all-day end dates are exclusive). */
export const nextDay = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
};

// ── Calendar ────────────────────────────────────────────────────────
export interface CalendarEventInput { summary: string; description: string; start: string; end: string; location?: string; url?: string }

export async function createCalendarEvent(token: string, calendarId: string, e: CalendarEventInput) {
  const id = encodeURIComponent(calendarId.trim() || "primary");
  const res = await request<{ id: string; htmlLink?: string }>(`https://www.googleapis.com/calendar/v3/calendars/${id}/events`, {
    service: "Google Calendar",
    method: "POST",
    headers: { ...auth(token), "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: e.summary.slice(0, 250),
      description: e.description.slice(0, 4000),
      location: e.location?.slice(0, 250),
      start: { date: e.start },
      end: { date: nextDay(e.end) },
      source: e.url ? { title: "TripQuote", url: e.url } : undefined,
      reminders: { useDefault: true },
    }),
  });
  return { id: res.id, url: res.htmlLink ?? null };
}

// ── Gmail ───────────────────────────────────────────────────────────
/** Gmail sends from the connected account, so no From header is set. */
export async function sendGmail(token: string, m: { to: string; subject: string; text: string; replyTo?: string }) {
  if (!isEmail(m.to)) throw new IntegrationError("The recipient doesn't have a valid email address.", "config");
  const boundary = `tq_${randomBytes(8).toString("hex")}`;
  const lines = [
    `To: ${headerSafe(m.to)}`,
    m.replyTo && isEmail(m.replyTo) ? `Reply-To: ${headerSafe(m.replyTo)}` : null,
    `Subject: ${encodeHeader(headerSafe(m.subject).slice(0, 250))}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(m.text, "utf8").toString("base64"),
    `--${boundary}--`,
  ].filter((l): l is string => l !== null);
  const raw = lines.join("\r\n");
  const res = await request<{ id: string }>("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    service: "Gmail",
    method: "POST",
    headers: { ...auth(token), "Content-Type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(raw, "utf8").toString("base64url") }),
    retries: 1,
  });
  return { id: res.id };
}

// ── Drive ───────────────────────────────────────────────────────────
const escapeQ = (v: string) => v.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** Finds (or creates) the TripQuote folder. drive.file only sees files this app created. */
export async function ensureFolder(token: string, name: string, cachedId?: string | null): Promise<string> {
  if (cachedId) {
    try {
      const f = await request<{ id: string; trashed?: boolean }>(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cachedId)}?fields=id,trashed`, { service: "Google Drive", headers: auth(token), retries: 1 });
      if (f.id && !f.trashed) return f.id;
    } catch (e) {
      if (!(e instanceof IntegrationError) || e.code !== "not_found") throw e;
    }
  }
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escapeQ(name)}' and trashed=false`;
  const found = await request<{ files?: { id: string }[] }>(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`, { service: "Google Drive", headers: auth(token) });
  if (found.files?.[0]?.id) return found.files[0].id;
  const created = await request<{ id: string }>("https://www.googleapis.com/drive/v3/files?fields=id", {
    service: "Google Drive",
    method: "POST",
    headers: { ...auth(token), "Content-Type": "application/json" },
    body: JSON.stringify({ name: name.slice(0, 100), mimeType: "application/vnd.google-apps.folder" }),
  });
  return created.id;
}

/** Uploads HTML and lets Drive convert it into a Google Doc. */
export async function uploadDoc(token: string, folderId: string, name: string, html: string) {
  const boundary = `tq_${randomBytes(8).toString("hex")}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify({ name: name.slice(0, 200), mimeType: "application/vnd.google-apps.document", parents: [folderId] }),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "",
    html,
    `--${boundary}--`,
  ].join("\r\n");
  const res = await request<{ id: string; webViewLink?: string }>("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    service: "Google Drive",
    method: "POST",
    headers: { ...auth(token), "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
    retries: 1,
    timeoutMs: 20_000,
  });
  return { id: res.id, url: res.webViewLink ?? `https://docs.google.com/document/d/${res.id}/edit` };
}

// ── Sheets ──────────────────────────────────────────────────────────
export const SHEET_TABS = {
  Quotations: ["Logged at", "Reference", "Trip", "Destination", "Customer", "Customer email", "Status", "Departure", "Return", "Travelers", "Total", "Currency", "Booking ref", "Event"],
  Payments: ["Logged at", "Quotation", "Trip", "Customer", "Payment", "Amount", "Currency", "Due date", "Status", "Event"],
  Customers: ["Logged at", "Name", "Email", "Phone", "Country", "Tags", "Event"],
} as const;
export type SheetTab = keyof typeof SHEET_TABS;

export async function createSpreadsheet(token: string, title: string) {
  const res = await request<{ spreadsheetId: string; spreadsheetUrl: string }>("https://sheets.googleapis.com/v4/spreadsheets", {
    service: "Google Sheets",
    method: "POST",
    headers: { ...auth(token), "Content-Type": "application/json" },
    body: JSON.stringify({
      properties: { title },
      sheets: (Object.keys(SHEET_TABS) as SheetTab[]).map((t) => ({
        properties: { title: t, gridProperties: { frozenRowCount: 1 } },
        data: [{ startRow: 0, startColumn: 0, rowData: [{ values: SHEET_TABS[t].map((h) => ({ userEnteredValue: { stringValue: h }, userEnteredFormat: { textFormat: { bold: true } } })) }] }],
      })),
    }),
  });
  return { id: res.spreadsheetId, url: res.spreadsheetUrl };
}

/**
 * Appends one row. RAW input: values are stored as typed text, so a client
 * name like "=IMPORTXML(…)" can never run as a formula.
 */
export async function appendRow(token: string, spreadsheetId: string, tab: SheetTab, values: (string | number)[]) {
  const range = encodeURIComponent(`${tab}!A1`);
  await request(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    service: "Google Sheets",
    method: "POST",
    headers: { ...auth(token), "Content-Type": "application/json" },
    body: JSON.stringify({ values: [values.map((v) => (typeof v === "number" ? v : String(v).slice(0, 5000)))] }),
  });
}
