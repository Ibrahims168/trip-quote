import "server-only";
import { safeEqual } from "@/lib/http";
import { IntegrationError, request } from "../http";
import { sign } from "../vault";

/** Telegram Bot API. Tokens only ever appear in server-side URLs. */
const api = (token: string, method: string) => `https://api.telegram.org/bot${token}/${method}`;

interface TgResult<T> { ok: boolean; result?: T; description?: string }

async function call<T>(token: string, method: string, body?: Record<string, unknown>): Promise<T> {
  try {
    const res = await request<TgResult<T>>(api(token, method), {
      service: "Telegram",
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok || res.result === undefined) throw new IntegrationError(`Telegram: ${res.description ?? "request failed"}`, "provider");
    return res.result;
  } catch (e) {
    // Never let the token-bearing URL leak into an error message.
    if (e instanceof IntegrationError) throw new IntegrationError(e.message.replace(/bot\d+:[\w-]+/g, "bot[token]"), e.code, { retryable: e.retryable, status: e.status });
    throw e;
  }
}

export async function getMe(token: string) {
  return call<{ id: number; username: string; first_name: string }>(token, "getMe");
}

export async function setWebhook(token: string, url: string, secret: string) {
  return call<boolean>(token, "setWebhook", { url, secret_token: secret, allowed_updates: ["message", "my_chat_member"], drop_pending_updates: true });
}

export async function deleteWebhook(token: string) {
  try { await call<boolean>(token, "deleteWebhook", { drop_pending_updates: true }); } catch { /* best effort */ }
}

export async function sendTelegram(token: string, chatId: string, text: string) {
  if (!/^-?\d{1,20}$/.test(chatId)) throw new IntegrationError("Invalid Telegram chat.", "config");
  return call<{ message_id: number }>(token, "sendMessage", { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: false });
}

/** Constant-time check of Telegram's X-Telegram-Bot-Api-Secret-Token header. */
export const verifyTelegramSecret = (header: string | null, expected: string) => Boolean(header) && safeEqual(header!, expected);

// ── Customer invite links ───────────────────────────────────────────
// t.me/<bot>?start=c_<customer hex>_<mac> — the customer opens it and
// presses Start, which is their consent to receive messages.
export function customerStartPayload(connectionId: string, customerId: string) {
  const hex = customerId.replace(/-/g, "");
  return `c_${hex}_${sign(`telegram-invite:${connectionId}`, hex).slice(0, 12)}`;
}

export function parseCustomerStartPayload(connectionId: string, payload: string): string | null {
  const m = /^c_([0-9a-f]{32})_([0-9a-f]{12})$/.exec(payload);
  if (!m) return null;
  if (!safeEqual(m[2]!, sign(`telegram-invite:${connectionId}`, m[1]!).slice(0, 12))) return null;
  const h = m[1]!;
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface TeamChat { id: string; title: string; linked_at: string }
