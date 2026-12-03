import "server-only";
import { IntegrationError, request } from "../http";
import { isEmail, nextDay, type CalendarEventInput } from "./google";

const GRAPH = "https://graph.microsoft.com/v1.0";
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

export async function sendOutlookMail(token: string, m: { to: string; subject: string; text: string }) {
  if (!isEmail(m.to)) throw new IntegrationError("The recipient doesn't have a valid email address.", "config");
  await request(`${GRAPH}/me/sendMail`, {
    service: "Outlook",
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      message: { subject: m.subject.replace(/[\r\n]+/g, " ").slice(0, 250), body: { contentType: "Text", content: m.text }, toRecipients: [{ emailAddress: { address: m.to } }] },
      saveToSentItems: true,
    }),
    retries: 1,
  });
}

export async function createOutlookEvent(token: string, e: CalendarEventInput) {
  const res = await request<{ id: string; webLink?: string }>(`${GRAPH}/me/events`, {
    service: "Outlook Calendar",
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      subject: e.summary.slice(0, 250),
      body: { contentType: "Text", content: `${e.description}${e.url ? `\n\n${e.url}` : ""}`.slice(0, 4000) },
      location: e.location ? { displayName: e.location.slice(0, 250) } : undefined,
      isAllDay: true,
      start: { dateTime: `${e.start}T00:00:00`, timeZone: "UTC" },
      end: { dateTime: `${nextDay(e.end)}T00:00:00`, timeZone: "UTC" },
      showAs: "free",
    }),
  });
  return { id: res.id, url: res.webLink ?? null };
}
