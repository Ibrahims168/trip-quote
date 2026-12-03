import "server-only";
import { appUrl } from "@/lib/utils";
import { getIntegration, type IntegrationId } from "../catalog";
import { ACTIONS, actionIntegration, renderTemplate, type ActionType, type WorkflowAction, type WorkflowContext } from "../workflow";
import { db, getConnection, logActivity, notify, readSecrets, recordFailure, recordSuccess, updateConfig, type ConnectionRow } from "./connections";
import { customerMessaging, quoteDocument } from "./context";
import { asIntegrationError, IntegrationError } from "./http";
import { accessToken } from "./oauth";
import * as google from "./providers/google";
import { deliver } from "./providers/hooks";
import { createOutlookEvent, sendOutlookMail } from "./providers/microsoft";
import { sendTelegram, type TeamChat } from "./providers/telegram";
import { hasWhatsAppConsent, sendTemplate, toWhatsAppNumber, type WhatsAppCreds } from "./providers/whatsapp";

/**
 * Executes one action for one workspace. Shared by the automation engine
 * and the inline buttons on quotation, customer and payment pages, so both
 * follow exactly the same consent, permission and logging rules.
 */
export interface StepResult { status: "success" | "skipped"; detail: string; link?: string | null }

export interface ExecOptions {
  agencyId: string;
  /** Unique per run+step; used to dedupe notifications. */
  runKey: string;
  actorId?: string | null;
  automationId?: string | null;
  /** Inline actions pass the member's role; automations run as the workspace. */
  role?: "owner" | "admin" | "agent";
  /** Event name sent to Zapier/Make, e.g. "quotation.accepted". */
  event?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const addDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function requireConnection(o: ExecOptions, id: IntegrationId): Promise<ConnectionRow> {
  const def = getIntegration(id)!;
  const conn = await getConnection(o.agencyId, id);
  if (!conn) throw new IntegrationError(`${def.name} isn't connected.`, "config");
  if (conn.status === "expired") throw new IntegrationError(`${def.name} needs reconnecting.`, "auth");
  if (o.role && !conn.allowed_roles.includes(o.role)) throw new IntegrationError(`Your role can't use ${def.name}. Ask an owner or admin to change its permissions.`, "config");
  return conn;
}

/** Runs fn against a connection, recording success/failure and an activity entry. */
async function withConnection<T extends StepResult>(o: ExecOptions, id: IntegrationId, label: string, fn: (conn: ConnectionRow) => Promise<T>): Promise<T> {
  const conn = await requireConnection(o, id);
  try {
    const r = await fn(conn);
    await recordSuccess(conn);
    await logActivity({ agencyId: o.agencyId, kind: "action", integrationId: id, connectionId: conn.id, automationId: o.automationId, actorId: o.actorId, message: `${label}: ${r.detail}`.slice(0, 500) });
    return r;
  } catch (e) {
    const err = asIntegrationError(e);
    if (err.code !== "consent" && err.code !== "config") await recordFailure(conn, err);
    await logActivity({ agencyId: o.agencyId, kind: "error", level: "error", integrationId: id, connectionId: conn.id, automationId: o.automationId, actorId: o.actorId, message: `${label} failed: ${err.message}`.slice(0, 500), meta: { code: err.code, retryable: err.retryable } });
    throw err;
  }
}

function eventDates(when: string, ctx: WorkflowContext): { start: string; end: string } | null {
  const q = ctx.quote;
  switch (when) {
    case "trip": return q?.start_date ? { start: q.start_date, end: q.end_date || q.start_date } : null;
    case "departure": return q?.start_date ? { start: q.start_date, end: q.start_date } : null;
    case "return": return q?.end_date ? { start: q.end_date, end: q.end_date } : null;
    case "payment_due": return ctx.payment?.due_date ? { start: ctx.payment.due_date, end: ctx.payment.due_date } : null;
    default: return null;
  }
}

function subjectLink(ctx: WorkflowContext) {
  if (ctx.quote) return `/dashboard/quotes/${ctx.quote.id}`;
  if (ctx.customer) return `/dashboard/customers/${ctx.customer.id}`;
  return "/dashboard";
}

/** Plain-language one-liner of what a step will do. Used by previews and logs. */
export function describeStep(a: WorkflowAction, ctx: WorkflowContext): string {
  const c = a.config;
  const r = (k: string) => renderTemplate(String(c[k] ?? ""), ctx);
  switch (a.type) {
    case "notify_team": return `Notify the team: “${r("title")}”`;
    case "create_follow_up": return `Follow-up due ${Number(c.days) === 0 ? "today" : `in ${c.days} day${Number(c.days) === 1 ? "" : "s"}`}${r("note") ? `: “${r("note")}”` : ""}`;
    case "send_email": return `Email ${c.to === "agency" ? ctx.agency.email || "your agency" : ctx.customer?.email || "the customer (no email on file)"}: “${r("subject")}”`;
    case "send_whatsapp": return `WhatsApp template “${c.template}” to ${ctx.customer?.phone || "the customer (no phone on file)"}`;
    case "send_telegram": return c.to === "customer" ? `Telegram to ${ctx.customer?.name ?? "the customer"}: “${r("message").slice(0, 80)}”` : `Telegram to your team chats: “${r("message").slice(0, 80)}”`;
    case "create_calendar_event": { const d = eventDates(String(c.when), ctx); return `Calendar event “${r("title")}”${d ? ` on ${d.start}${d.end !== d.start ? ` → ${d.end}` : ""}` : " (no date available)"}`; }
    case "append_sheet_row": return `Add a row to the ${ctx.payment ? "Payments" : ctx.quote ? "Quotations" : "Customers"} sheet`;
    case "save_to_drive": return `Save “${ctx.quote?.title ?? "quotation"}” to Google Drive`;
    case "send_webhook": return `Send the event to ${c.target === "make" ? "Make" : "Zapier"}`;
  }
}

/** Event payload for Zapier/Make. Never includes supplier costs or profit. */
export function webhookData(ctx: WorkflowContext) {
  return {
    agency: { name: ctx.agency.name },
    quote: ctx.quote ? { id: ctx.quote.id, reference: ctx.quote.reference, title: ctx.quote.title, destination: ctx.quote.destination, status: ctx.quote.status, total: ctx.quote.total, currency: ctx.quote.currency, start_date: ctx.quote.start_date || null, end_date: ctx.quote.end_date || null, travelers: ctx.quote.travelers, link: ctx.quote.link, booking_reference: ctx.quote.booking_reference || null } : null,
    customer: ctx.customer ? { id: ctx.customer.id, name: ctx.customer.name, email: ctx.customer.email || null, phone: ctx.customer.phone || null, country: ctx.customer.country || null } : null,
    payment: ctx.payment ? { id: ctx.payment.id, label: ctx.payment.label, amount: ctx.payment.amount, currency: ctx.payment.currency, due_date: ctx.payment.due_date || null, status: ctx.payment.status } : null,
    days_until: ctx.days_until ?? null,
  };
}

function quoteHtml(d: NonNullable<Awaited<ReturnType<typeof quoteDocument>>>, agency: string) {
  const money = (n: number) => { try { return new Intl.NumberFormat("en", { style: "currency", currency: d.currency }).format(Number(n)); } catch { return `${n} ${d.currency}`; } };
  const p = (t: string | null) => (t ? t.split(/\n{2,}/).map((x) => `<p>${esc(x).replace(/\n/g, "<br>")}</p>`).join("") : "");
  const items = [...d.quote_items].sort((a, b) => a.sort_order - b.sort_order);
  const days = [...d.itinerary_days].sort((a, b) => a.sort_order - b.sort_order);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.title)}</title></head><body>
<h1>${esc(d.title)}</h1>
<p><b>${esc(agency)}</b> · Ref ${esc(d.reference)}${d.customer ? ` · Prepared for ${esc(d.customer.full_name)}` : ""}</p>
<p>${esc(d.destination)}${d.start_date ? ` · ${esc(d.start_date)}${d.end_date ? ` → ${esc(d.end_date)}` : ""}` : ""} · ${d.adults} adult${d.adults === 1 ? "" : "s"}${d.children ? `, ${d.children} child${d.children === 1 ? "" : "ren"}` : ""}</p>
${p(d.intro)}
${days.length ? `<h2>Itinerary</h2>${days.map((x, i) => `<h3>Day ${i + 1}: ${esc(x.title)}</h3>${x.location ? `<p><i>${esc(x.location)}</i></p>` : ""}${p(x.description)}${x.accommodation ? `<p>Stay: ${esc(x.accommodation)}</p>` : ""}`).join("")}` : ""}
${items.length ? `<h2>Services</h2><ul>${items.map((x) => `<li><b>${esc(x.title)}</b>${x.description ? `: ${esc(x.description)}` : ""}${d.show_item_prices ? ` · ${money(x.unit_price * x.quantity)}` : ""}</li>`).join("")}</ul>` : ""}
<h2>Price</h2><p>Total package: <b>${money(d.total)}</b>${d.valid_until ? ` · valid until ${esc(d.valid_until)}` : ""}</p>
${d.included.length ? `<h3>Included</h3><ul>${d.included.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
${d.excluded.length ? `<h3>Not included</h3><ul>${d.excluded.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
${d.payment_terms ? `<h3>Payment terms</h3>${p(d.payment_terms)}` : ""}
${d.cancellation_policy ? `<h3>Cancellation policy</h3>${p(d.cancellation_policy)}` : ""}
${d.terms ? `<h3>Terms</h3>${p(d.terms)}` : ""}
${d.notes_customer ? `<h3>Notes</h3>${p(d.notes_customer)}` : ""}
</body></html>`;
}

export async function executeAction(a: WorkflowAction, ctx: WorkflowContext, o: ExecOptions): Promise<StepResult> {
  const c = a.config;
  const r = (k: string) => renderTemplate(String(c[k] ?? ""), ctx);
  const integration = actionIntegration(a.type, c);
  if (integration && !getIntegration(integration)) throw new IntegrationError("Unknown integration.", "config");

  switch (a.type as ActionType) {
    case "notify_team": {
      await notify(o.agencyId, { kind: "automation", title: r("title") || "Automation", body: r("message") || undefined, link: subjectLink(ctx), key: `auto:${o.runKey}` });
      return { status: "success", detail: `Notified the team: “${r("title")}”` };
    }

    case "create_follow_up": {
      if (!ctx.quote && !ctx.customer) return { status: "skipped", detail: "Nothing to attach the follow-up to." };
      const { error } = await db().from("follow_ups").insert({ agency_id: o.agencyId, quote_id: ctx.quote?.id ?? null, customer_id: ctx.customer?.id ?? null, due_date: addDays(Number(c.days) || 0), note: r("note").slice(0, 1000) || null });
      if (error) throw new IntegrationError("Couldn't create the follow-up.", "provider");
      return { status: "success", detail: `Follow-up due ${addDays(Number(c.days) || 0)}` };
    }

    case "send_email": {
      const to = c.to === "agency" ? ctx.agency.email : ctx.customer?.email ?? "";
      if (!to) return { status: "skipped", detail: c.to === "agency" ? "Your agency has no email address in settings." : "The customer has no email address." };
      const subject = r("subject");
      const text = r("body");
      return withConnection(o, integration!, "Email", async (conn) => {
        const token = await accessToken(conn);
        if (conn.integration_id === "gmail") await google.sendGmail(token, { to, subject, text, replyTo: ctx.agency.email || undefined });
        else await sendOutlookMail(token, { to, subject, text });
        return { status: "success" as const, detail: `Sent “${subject.slice(0, 80)}” to ${to}` };
      });
    }

    case "send_whatsapp": {
      if (!ctx.customer) return { status: "skipped", detail: "No customer on this record." };
      const m = await customerMessaging(o.agencyId, ctx.customer.id);
      if (!m || !hasWhatsAppConsent(m)) throw new IntegrationError(`${ctx.customer.name} hasn't opted in to WhatsApp messages${m?.whatsapp_opted_out_at ? " (they opted out)" : ""}. Record consent on their customer page first.`, "consent");
      const to = toWhatsAppNumber(m.phone);
      if (!to) throw new IntegrationError(`${ctx.customer.name}'s phone number needs an international format, like +44 7700 900123.`, "config");
      // Positional ({{1}}, {{2}}…): keep empty lines in the middle, drop trailing ones.
      const lines = String(c.params ?? "").split("\n");
      while (lines.length && !lines.at(-1)!.trim()) lines.pop();
      const params = lines.map((line) => renderTemplate(line, ctx).trim());
      return withConnection(o, "whatsapp-business", "WhatsApp", async (conn) => {
        const creds = await readSecrets<WhatsAppCreds>(conn);
        const res = await sendTemplate(creds, to, String(c.template), String(c.language || "en"), params);
        return { status: "success" as const, detail: `Template “${c.template}” sent to ${ctx.customer!.name}${res.id ? "" : " (no message id returned)"}` };
      });
    }

    case "send_telegram": {
      const text = r("message");
      return withConnection(o, "telegram", "Telegram", async (conn) => {
        const { bot_token } = await readSecrets<{ bot_token: string }>(conn);
        if (c.to === "customer") {
          if (!ctx.customer) return { status: "skipped" as const, detail: "No customer on this record." };
          const m = await customerMessaging(o.agencyId, ctx.customer.id);
          if (!m?.telegram_chat_id) throw new IntegrationError(`${ctx.customer.name} hasn't linked Telegram yet. Send them their invite link from the customer page.`, "consent");
          await sendTelegram(bot_token, m.telegram_chat_id, text);
          return { status: "success" as const, detail: `Sent to ${ctx.customer.name}` };
        }
        const chats = (conn.config.team_chats as TeamChat[] | undefined) ?? [];
        if (!chats.length) throw new IntegrationError("No team chat is linked to your Telegram bot yet.", "config");
        for (const chat of chats) await sendTelegram(bot_token, chat.id, text);
        return { status: "success" as const, detail: `Sent to ${chats.length} team chat${chats.length === 1 ? "" : "s"}` };
      });
    }

    case "create_calendar_event": {
      const dates = eventDates(String(c.when), ctx);
      if (!dates) return { status: "skipped", detail: "No date for this event yet." };
      const event = {
        summary: r("title"),
        description: [ctx.quote ? `${ctx.quote.reference} · ${ctx.quote.title}` : "", ctx.customer ? `Customer: ${ctx.customer.name}` : "", ctx.payment ? `Payment: ${ctx.payment.label}` : "", ctx.quote ? appUrl(`/dashboard/quotes/${ctx.quote.id}`) : ""].filter(Boolean).join("\n"),
        start: dates.start,
        end: dates.end,
        location: ctx.quote?.destination || undefined,
        url: ctx.quote ? appUrl(`/dashboard/quotes/${ctx.quote.id}`) : undefined,
      };
      return withConnection(o, integration!, "Calendar", async (conn) => {
        const token = await accessToken(conn);
        const res = conn.integration_id === "google-calendar"
          ? await google.createCalendarEvent(token, String(conn.config.calendar_id ?? "primary"), event)
          : await createOutlookEvent(token, event);
        return { status: "success" as const, detail: `Created “${event.summary.slice(0, 80)}” on ${dates.start}`, link: res.url };
      });
    }

    case "append_sheet_row": {
      return withConnection(o, "google-sheets", "Google Sheets", async (conn) => {
        const token = await accessToken(conn);
        let id = conn.config.spreadsheet_id as string | undefined;
        if (!id) {
          const s = await google.createSpreadsheet(token, `TripQuote · ${ctx.agency.name}`.slice(0, 100));
          id = s.id;
          await updateConfig(conn, { spreadsheet_id: s.id, spreadsheet_url: s.url });
        }
        const now = new Date().toISOString().replace("T", " ").slice(0, 16);
        const event = o.automationId ? "automation" : "manual export";
        const [tab, row]: [google.SheetTab, (string | number)[]] = ctx.payment
          ? ["Payments", [now, ctx.quote?.reference ?? "", ctx.quote?.title ?? "", ctx.customer?.name ?? "", ctx.payment.label, ctx.payment.amount, ctx.payment.currency, ctx.payment.due_date, ctx.payment.status, event]]
          : ctx.quote
            ? ["Quotations", [now, ctx.quote.reference, ctx.quote.title, ctx.quote.destination, ctx.customer?.name ?? "", ctx.customer?.email ?? "", ctx.quote.status, ctx.quote.start_date, ctx.quote.end_date, ctx.quote.travelers, ctx.quote.total, ctx.quote.currency, ctx.quote.booking_reference, event]]
            : ["Customers", [now, ctx.customer?.name ?? "", ctx.customer?.email ?? "", ctx.customer?.phone ?? "", ctx.customer?.country ?? "", (ctx.customer?.tags ?? []).join(", "), event]];
        try {
          await google.appendRow(token, id, tab, row);
        } catch (e) {
          // The spreadsheet was deleted: make a new one once.
          if (e instanceof IntegrationError && e.code === "not_found") {
            const s = await google.createSpreadsheet(token, `TripQuote · ${ctx.agency.name}`.slice(0, 100));
            await updateConfig(conn, { spreadsheet_id: s.id, spreadsheet_url: s.url });
            await google.appendRow(token, s.id, tab, row);
            id = s.id;
          } else throw e;
        }
        return { status: "success" as const, detail: `Row added to ${tab}`, link: (conn.config.spreadsheet_url as string) ?? `https://docs.google.com/spreadsheets/d/${id}` };
      });
    }

    case "save_to_drive": {
      if (!ctx.quote) return { status: "skipped", detail: "No quotation on this record." };
      const doc = await quoteDocument(o.agencyId, ctx.quote.id);
      if (!doc) return { status: "skipped", detail: "The quotation no longer exists." };
      return withConnection(o, "google-drive", "Google Drive", async (conn) => {
        const token = await accessToken(conn);
        const folder = await google.ensureFolder(token, String(conn.config.folder_name || "TripQuote"), conn.config.folder_id as string | undefined);
        if (folder !== conn.config.folder_id) await updateConfig(conn, { folder_id: folder });
        const file = await google.uploadDoc(token, folder, `${doc.reference} · ${doc.title}`, quoteHtml(doc, ctx.agency.name));
        return { status: "success" as const, detail: `Saved “${doc.reference} · ${doc.title}”`, link: file.url };
      });
    }

    case "send_webhook": {
      return withConnection(o, integration!, getIntegration(integration!)!.name, async (conn) => {
        const s = await readSecrets<{ url: string; signing_secret: string }>(conn);
        const { delivery } = await deliver(conn.integration_id, s.url, s.signing_secret, o.event ?? "manual", webhookData(ctx));
        return { status: "success" as const, detail: `Event delivered (${delivery.slice(0, 8)})` };
      });
    }
  }
  throw new IntegrationError(`Unknown action ${ACTIONS[a.type]?.label ?? a.type}.`, "config");
}
