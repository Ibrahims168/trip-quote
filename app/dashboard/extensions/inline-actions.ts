"use server";
import { requireAgency, type AgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { appUrl } from "@/lib/utils";
import { getIntegration, type IntegrationId } from "@/lib/integrations/catalog";
import { integrationAccess } from "@/lib/integrations/policy";
import { ACTIONS, actionIntegration, sanitizeActionConfig, type ActionType } from "@/lib/integrations/workflow";
import { getConnection, logActivity, readSecrets, recordFailure, recordSuccess } from "@/lib/integrations/server/connections";
import { buildContext } from "@/lib/integrations/server/context";
import { executeAction } from "@/lib/integrations/server/executor";
import { asIntegrationError, IntegrationError } from "@/lib/integrations/server/http";
import { loadPolicy } from "@/lib/integrations/server/policy";
import { createCheckout } from "@/lib/integrations/server/providers/stripe";
import { customerStartPayload } from "@/lib/integrations/server/providers/telegram";
import { exchangeRates, translate, tripForecast } from "@/lib/integrations/server/providers/travel-data";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const uuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** Member may use this integration: connected, allowed by plan and by the workspace's role settings. */
async function usable(ctx: AgencyContext, id: IntegrationId) {
  const def = getIntegration(id)!;
  const access = integrationAccess(def, ctx.plan.id, await loadPolicy());
  if (access !== "available") throw new IntegrationError(access === "locked" ? `${def.name} isn't included in your plan.` : `${def.name} is unavailable.`, "config");
  const conn = await getConnection(ctx.agency.id, id);
  if (!conn) throw new IntegrationError(`${def.name} isn't connected.`, "config");
  if (!conn.allowed_roles.includes(ctx.role)) throw new IntegrationError(`Your role can't use ${def.name}. Ask an owner or admin.`, "config");
  return conn;
}

const INLINE_TYPES: ActionType[] = ["send_email", "send_whatsapp", "send_telegram", "create_calendar_event", "append_sheet_row", "save_to_drive"];

/**
 * Runs one integration action from a quotation, customer or payment page,
 * through the same executor (consent checks, logging) as automations.
 */
export async function runInlineAction(input: { type: string; config?: Record<string, unknown>; subject: { type: "quote" | "customer" | "payment"; id: string } }): Promise<Result<{ detail: string; link: string | null }>> {
  const ctx = await requireAgency();
  if (!rateLimit(`inline:${ctx.userId}`, 20, 60_000).ok) return { ok: false, error: "Too many actions. Wait a moment and try again." };
  const type = input.type as ActionType;
  if (!INLINE_TYPES.includes(type) || !ACTIONS[type]) return { ok: false, error: "Unknown action." };
  if (!["quote", "customer", "payment"].includes(input.subject?.type) || !uuid(input.subject.id)) return { ok: false, error: "Invalid record." };

  const config = sanitizeActionConfig(type, { ...Object.fromEntries(ACTIONS[type].fields.map((f) => [f.key, f.default])), ...(input.config ?? {}) });
  try {
    const integration = actionIntegration(type, config);
    if (integration) await usable(ctx, integration);
    // Loaded with the session's agency id: a record from another workspace simply isn't found.
    const loaded = await buildContext(ctx.agency.id, input.subject.type, input.subject.id);
    if (!loaded) return { ok: false, error: "Record not found." };
    const r = await executeAction({ id: "inline", type, config }, loaded.ctx, { agencyId: ctx.agency.id, runKey: `inline:${ctx.userId}:${Date.now()}`, actorId: ctx.userId, role: ctx.role, event: "manual" });
    if (r.status === "skipped") return { ok: false, error: r.detail };
    return { ok: true, detail: r.detail, link: r.link ?? null };
  } catch (e) {
    return { ok: false, error: asIntegrationError(e).message };
  }
}

export async function convertQuoteTotal(quoteId: string): Promise<Result<{ base: string; amount: number; date: string | null; rates: Record<string, number> }>> {
  const ctx = await requireAgency();
  if (!uuid(quoteId)) return { ok: false, error: "Invalid quotation." };
  try {
    const conn = await usable(ctx, "currency-rates");
    const supabase = await createClient();
    const { data: q } = await supabase.from("quotes").select("total, currency").eq("id", quoteId).maybeSingle();
    if (!q) return { ok: false, error: "Quotation not found." };
    const list = String(conn.config.currencies ?? "USD,EUR,GBP").split(",");
    const r = await exchangeRates(q.currency as string, list);
    await recordSuccess(conn);
    return { ok: true, base: q.currency as string, amount: Number(q.total), date: r.date, rates: r.rates };
  } catch (e) {
    return { ok: false, error: asIntegrationError(e).message };
  }
}

export async function quoteWeather(quoteId: string) {
  const ctx = await requireAgency();
  if (!uuid(quoteId)) return { ok: false as const, error: "Invalid quotation." };
  try {
    const conn = await usable(ctx, "weather");
    const supabase = await createClient();
    const { data: q } = await supabase.from("quotes").select("destination, start_date, end_date").eq("id", quoteId).maybeSingle();
    if (!q) return { ok: false as const, error: "Quotation not found." };
    if (!String(q.destination ?? "").trim()) return { ok: false as const, error: "Add a destination to see the forecast." };
    const f = await tripForecast(String(q.destination), (q.start_date as string | null) ?? null, (q.end_date as string | null) ?? null, conn.config.units === "fahrenheit" ? "fahrenheit" : "celsius");
    await recordSuccess(conn);
    return { ok: true as const, forecast: f };
  } catch (e) {
    return { ok: false as const, error: asIntegrationError(e).message };
  }
}

export async function translateText(text: string, target: string): Promise<Result<{ text: string; source: string }>> {
  const ctx = await requireAgency();
  if (!rateLimit(`deepl:${ctx.userId}`, 20, 60_000).ok) return { ok: false, error: "Too many translations. Wait a moment." };
  const t = text.trim();
  if (!t) return { ok: false, error: "Nothing to translate yet." };
  if (t.length > 5000) return { ok: false, error: "Translate up to 5,000 characters at a time." };
  if (!/^[A-Z]{2}(-[A-Z]{2})?$/.test(target)) return { ok: false, error: "Choose a language." };
  try {
    const conn = await usable(ctx, "deepl");
    const { api_key } = await readSecrets<{ api_key: string }>(conn);
    const [r] = await translate(api_key, [t], target);
    await recordSuccess(conn);
    await logActivity({ agencyId: ctx.agency.id, kind: "action", integrationId: "deepl", connectionId: conn.id, actorId: ctx.userId, message: `Translated ${t.length.toLocaleString("en")} characters to ${target}` });
    return { ok: true, text: r!.text, source: r!.source };
  } catch (e) {
    return { ok: false, error: asIntegrationError(e).message };
  }
}

/** Creates (or re-uses, via idempotency) a Stripe Checkout link for a scheduled payment. */
export async function createPaymentLink(paymentId: string): Promise<Result<{ url: string }>> {
  const ctx = await requireAgency();
  if (!uuid(paymentId)) return { ok: false, error: "Invalid payment." };
  if (!rateLimit(`paylink:${ctx.userId}`, 15, 60_000).ok) return { ok: false, error: "Too many requests. Wait a moment." };
  const supabase = await createClient();
  const { data: p } = await supabase.from("quote_payments").select("id, quote_id, label, amount, currency, status, quote:quotes(id, reference, title, customer:customers(email))").eq("id", paymentId).maybeSingle();
  if (!p) return { ok: false, error: "Payment not found." };
  if (p.status !== "pending") return { ok: false, error: "Only pending payments can get a payment link." };
  const quote = p.quote as unknown as { id: string; reference: string; title: string; customer: { email: string | null } | null };
  let conn;
  try { conn = await usable(ctx, "stripe"); } catch (e) { return { ok: false, error: asIntegrationError(e).message }; }
  try {
    const { secret_key } = await readSecrets<{ secret_key: string }>(conn);
    const back = appUrl(`/dashboard/quotes/${quote.id}`);
    const s = await createCheckout(secret_key, {
      paymentId: p.id as string, agencyId: ctx.agency.id, amount: Number(p.amount), currency: p.currency as string,
      name: `${p.label} · ${quote.title}`.slice(0, 250), description: `${ctx.agency.name} · ${quote.reference}`,
      customerEmail: quote.customer?.email ?? null, successUrl: `${back}?paid=1`, cancelUrl: back,
    });
    await supabase.from("quote_payments").update({ checkout_url: s.url, external_ref: s.id }).eq("id", p.id);
    await recordSuccess(conn);
    await logActivity({ agencyId: ctx.agency.id, kind: "action", integrationId: "stripe", connectionId: conn.id, actorId: ctx.userId, message: `Payment link created for “${p.label}” (${quote.reference})` });
    return { ok: true, url: s.url };
  } catch (e) {
    const err = asIntegrationError(e);
    await recordFailure(conn, err);
    return { ok: false, error: err.message };
  }
}

/** Personal Telegram invite for a customer. Opening it and pressing Start is their opt-in. */
export async function telegramInvite(customerId: string): Promise<Result<{ url: string }>> {
  const ctx = await requireAgency();
  if (!uuid(customerId)) return { ok: false, error: "Invalid customer." };
  try {
    const conn = await usable(ctx, "telegram");
    const bot = conn.config.bot_username as string | undefined;
    if (!bot) return { ok: false, error: "Reconnect Telegram to refresh the bot details." };
    const supabase = await createClient();
    const { data: c } = await supabase.from("customers").select("id").eq("id", customerId).maybeSingle();
    if (!c) return { ok: false, error: "Customer not found." };
    return { ok: true, url: `https://t.me/${bot}?start=${customerStartPayload(conn.id, customerId)}` };
  } catch (e) {
    return { ok: false, error: asIntegrationError(e).message };
  }
}
