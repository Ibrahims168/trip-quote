import "server-only";
import { randomBytes } from "node:crypto";
import { appUrl } from "@/lib/utils";
import type { IntegrationDef } from "../../catalog";
import { readSecrets, updateConfig, type ConnectionRow } from "../connections";
import { IntegrationError } from "../http";
import { accessToken, revoke } from "../oauth";
import { randomToken } from "../vault";
import { deliver } from "./hooks";
import { verifyStripe } from "./stripe";
import { deleteWebhook, getMe, setWebhook } from "./telegram";
import { deeplUsage, exchangeRates, geocodeOpen, verifyMapsKey } from "./travel-data";
import { verifyNumber } from "./whatsapp";

/**
 * Per-integration verification, testing and cleanup. Every "connected"
 * state in the product comes from a successful call here.
 */
export interface Verified { label: string; secrets: Record<string, unknown>; config?: Record<string, unknown> }

/** Short human code for linking a Telegram group: "/link 7KQ4-M2XD". */
export const linkCode = () => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(8);
  const s = [...b].map((x) => a[x % a.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4)}`;
};

export const webhookUrl = (path: string) => appUrl(`/api/integrations/webhooks/${path}`);
export const publicHttps = () => appUrl().startsWith("https://");

export async function verify(def: IntegrationDef, values: Record<string, string>, existing?: Record<string, unknown>): Promise<Verified> {
  const v = (k: string) => (values[k] ?? "").trim();
  switch (def.id) {
    case "whatsapp-business": {
      const creds = { phone_number_id: v("phone_number_id"), business_account_id: v("business_account_id"), access_token: v("access_token"), app_secret: v("app_secret") };
      const { label } = await verifyNumber(creds);
      return { label, secrets: { ...creds, verify_token: (existing?.verify_token as string) || randomToken(18) } };
    }
    case "telegram": {
      const token = v("bot_token");
      const me = await getMe(token);
      return {
        label: `@${me.username}`,
        secrets: { bot_token: token, webhook_secret: (existing?.webhook_secret as string) || randomToken(24) },
        config: { bot_username: me.username, link_code: linkCode() },
      };
    }
    case "google-maps":
      await verifyMapsKey(v("api_key"));
      return { label: `Server key ${v("api_key").slice(0, 6)}…${v("api_key").slice(-4)}`, secrets: { api_key: v("api_key") } };
    case "deepl": {
      const u = await deeplUsage(v("api_key"));
      return { label: `${u.plan} · ${u.used.toLocaleString("en")} of ${u.limit.toLocaleString("en")} characters used`, secrets: { api_key: v("api_key") } };
    }
    case "stripe": {
      const { label, chargesEnabled } = await verifyStripe(v("secret_key"));
      if (!chargesEnabled) throw new IntegrationError("This Stripe account can't accept payments yet. Finish activation in Stripe first.", "config");
      return { label, secrets: { secret_key: v("secret_key"), webhook_secret: v("webhook_secret") || (existing?.webhook_secret as string) || "" } };
    }
    case "currency-rates": {
      const r = await exchangeRates("USD", ["EUR"]);
      if (!r.rates.EUR) throw new IntegrationError("The exchange-rate service didn't return rates.", "provider");
      return { label: `ECB reference rates · ${r.date}`, secrets: {} };
    }
    case "weather": {
      const p = await geocodeOpen("London");
      if (!p) throw new IntegrationError("The weather service didn't respond as expected.", "provider");
      return { label: "Open-Meteo forecast API", secrets: {} };
    }
    case "zapier":
    case "make": {
      const url = v("url");
      const secret = (existing?.signing_secret as string) || `whsec_tq_${randomToken(24)}`;
      await deliver(def.id, url, secret, "test", { message: "TripQuote connected successfully. This is a test event." });
      const u = new URL(url);
      return { label: `${u.hostname}${u.pathname.slice(0, 18)}…`, secrets: { url, signing_secret: secret } };
    }
    default:
      throw new IntegrationError(`${def.name} can't be connected this way.`, "config");
  }
}

/** Work that needs the saved connection id (webhook URLs). */
export async function afterConnect(conn: ConnectionRow, secrets: Record<string, unknown>) {
  if (conn.integration_id === "telegram") {
    if (!publicHttps()) {
      await updateConfig(conn, { webhook: "needs_public_url" });
      return;
    }
    try {
      await setWebhook(String(secrets.bot_token), webhookUrl(`telegram/${conn.id}`), String(secrets.webhook_secret));
      await updateConfig(conn, { webhook: "active" });
    } catch {
      // Sending still works; only chat linking needs the webhook. Show it, don't fail the connection.
      await updateConfig(conn, { webhook: "failed" });
    }
  }
}

/** Re-checks a stored connection against the provider. */
export async function test(conn: ConnectionRow, def: IntegrationDef): Promise<string> {
  if (def.connection.type === "oauth") {
    await accessToken(conn);
    return "Access token is valid.";
  }
  const secrets = await readSecrets<Record<string, string>>(conn);
  if (def.connection.type === "webhook") {
    await deliver(def.id, secrets.url!, secrets.signing_secret!, "test", { message: "Test event from TripQuote." });
    return "Test event delivered.";
  }
  const r = await verify(def, secrets, secrets);
  return r.label;
}

export async function beforeDisconnect(conn: ConnectionRow, def: IntegrationDef) {
  try {
    if (def.connection.type === "oauth") await revoke(conn);
    if (def.id === "telegram") {
      const s = await readSecrets<{ bot_token: string }>(conn);
      await deleteWebhook(s.bot_token);
    }
  } catch { /* cleanup is best effort; the stored credentials are deleted regardless */ }
}
