import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/http";
import { IntegrationError, request } from "../http";

/** WhatsApp Business Cloud API (Meta Graph). */
const GRAPH = "https://graph.facebook.com/v21.0";

export interface WhatsAppCreds { phone_number_id: string; business_account_id: string; access_token: string; app_secret: string; verify_token: string }

export async function verifyNumber(c: Pick<WhatsAppCreds, "phone_number_id" | "access_token">) {
  const res = await request<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
    `${GRAPH}/${encodeURIComponent(c.phone_number_id)}?fields=display_phone_number,verified_name,quality_rating`,
    { service: "WhatsApp", headers: { Authorization: `Bearer ${c.access_token}` }, retries: 1 },
  );
  return { label: [res.verified_name, res.display_phone_number].filter(Boolean).join(" · ") || "WhatsApp Business number", quality: res.quality_rating ?? null };
}

/** Digits-only international number, or null if it can't be one (no country code). */
export function toWhatsAppNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  const intl = trimmed.startsWith("+") || trimmed.startsWith("00");
  const n = trimmed.startsWith("00") ? digits.slice(2) : digits;
  if (!intl || n.length < 8 || n.length > 15) return null;
  return n;
}

export interface ConsentState { whatsapp_consent_at: string | null; whatsapp_opted_out_at: string | null; whatsapp_last_inbound_at: string | null }

/** Consent counts only if given after the latest opt-out. */
export const hasWhatsAppConsent = (c: ConsentState) =>
  Boolean(c.whatsapp_consent_at) && (!c.whatsapp_opted_out_at || new Date(c.whatsapp_consent_at!) > new Date(c.whatsapp_opted_out_at));

/** Free-form messages are only allowed within 24 h of the customer's last message. */
export const inServiceWindow = (c: ConsentState, now = Date.now()) =>
  Boolean(c.whatsapp_last_inbound_at) && now - new Date(c.whatsapp_last_inbound_at!).getTime() < 24 * 3600_000;

async function send(c: WhatsAppCreds, payload: Record<string, unknown>) {
  const res = await request<{ messages?: { id: string }[] }>(`${GRAPH}/${encodeURIComponent(c.phone_number_id)}/messages`, {
    service: "WhatsApp",
    method: "POST",
    headers: { Authorization: `Bearer ${c.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
    retries: 1,
  });
  return { id: res.messages?.[0]?.id ?? null };
}

export async function sendTemplate(c: WhatsAppCreds, to: string, template: string, language: string, params: string[]) {
  if (!/^[a-z0-9_]{1,512}$/.test(template)) throw new IntegrationError("Invalid WhatsApp template name.", "config");
  return send(c, {
    to,
    type: "template",
    template: {
      name: template,
      language: { code: language || "en" },
      ...(params.length ? { components: [{ type: "body", parameters: params.slice(0, 20).map((text) => ({ type: "text", text: text.slice(0, 1024) || "-" })) }] } : {}),
    },
  });
}

export async function sendText(c: WhatsAppCreds, to: string, body: string) {
  return send(c, { to, type: "text", text: { body: body.slice(0, 4096), preview_url: true } });
}

/** Verifies Meta's X-Hub-Signature-256 over the raw request body. */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header?.startsWith("sha256=")) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex")}`;
  return safeEqual(header, expected);
}

const STOP = new Set(["stop", "unsubscribe", "cancel", "end", "quit", "stopall", "opt out", "optout", "إيقاف", "הסר"]);
const START = new Set(["start", "unstop", "subscribe", "opt in", "optin"]);
export const isOptOut = (text: string) => STOP.has(text.trim().toLowerCase());
export const isOptIn = (text: string) => START.has(text.trim().toLowerCase());
