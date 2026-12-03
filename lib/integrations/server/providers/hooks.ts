import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { getIntegration, validateWebhookUrl, type IntegrationId } from "../../catalog";
import { IntegrationError, request } from "../http";

/**
 * Outgoing signed webhooks for Zapier and Make.
 *
 * Headers:
 *   X-TripQuote-Event       event type, e.g. "quotation.accepted"
 *   X-TripQuote-Delivery    unique id per delivery (dedupe on your side)
 *   X-TripQuote-Signature   t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<body>">
 */
export function signPayload(secret: string, body: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex")}`;
}

export async function deliver(integrationId: IntegrationId, url: string, secret: string, event: string, data: Record<string, unknown>) {
  const def = getIntegration(integrationId)!;
  // Re-validated on every send: only allow-listed https hosts, no redirects.
  const bad = validateWebhookUrl(def, url);
  if (bad) throw new IntegrationError(`${def.name}: ${bad}`, "config");
  const delivery = randomUUID();
  const body = JSON.stringify({ id: delivery, type: event, created_at: new Date().toISOString(), data });
  await request(url, {
    service: def.name,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "TripQuote-Webhooks/1.0",
      "X-TripQuote-Event": event,
      "X-TripQuote-Delivery": delivery,
      "X-TripQuote-Signature": signPayload(secret, body),
    },
    body,
    timeoutMs: 8000,
  });
  return { delivery };
}
