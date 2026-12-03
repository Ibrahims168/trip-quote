import "server-only";
import { createPublicClient } from "@/lib/supabase/public";
import { integrations } from "@/lib/env";
import { billingAvailable } from "@/lib/billing";

/**
 * Live, verifiable component checks. Nothing is assumed "operational":
 * a component we can't test is reported as "unknown"; one that isn't set
 * up is "not_configured". Cached for 60 seconds per server instance.
 */
import type { ComponentState, ComponentStatus } from "@/lib/status-meta";
export { STATE_META, type ComponentState, type ComponentStatus } from "@/lib/status-meta";

let cache: { at: number; data: ComponentStatus[] } | null = null;

async function timed<T>(fn: () => Promise<T>) {
  const t = Date.now();
  try { const v = await fn(); return { ok: true as const, ms: Date.now() - t, v }; } catch { return { ok: false as const, ms: Date.now() - t, v: null }; }
}

export async function getSystemStatus(): Promise<ComponentStatus[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.data;
  const supabase = createPublicClient();

  const db = await timed(async () => { const { error } = await supabase.from("platform_settings").select("key").limit(1); if (error) throw error; });
  const links = await timed(async () => { const { error } = await supabase.rpc("get_public_quote", { p_token: "status-check-not-a-real-token" }); if (error) throw error; });

  const latency = (ok: boolean, ms: number): ComponentState => (!ok ? "down" : ms > 2500 ? "degraded" : "operational");
  const data: ComponentStatus[] = [
    { key: "app", name: "TripQuote application", state: "operational", detail: "This page was served by the application." },
    { key: "database", name: "Quotation generation & data", state: latency(db.ok, db.ms), detail: db.ok ? `Database responded in ${db.ms} ms.` : "The database did not respond." },
    { key: "links", name: "Customer quotation links", state: latency(links.ok, links.ms), detail: links.ok ? `Public quotation service responded in ${links.ms} ms.` : "The public quotation service did not respond." },
    { key: "pdf", name: "PDF generation", state: "unknown", detail: "PDFs are produced by each visitor's browser, so there is no server to monitor." },
    { key: "payments", name: "Payment services", state: billingAvailable() ? "unknown" : "not_configured", detail: billingAvailable() ? "Configured. Live availability is monitored by the payment provider." : "Online payments are not enabled." },
    { key: "email", name: "Email delivery", state: integrations.resend() ? "unknown" : "not_configured", detail: integrations.resend() ? "Configured. Delivery is monitored by the email provider." : "Email delivery is not enabled; messages are logged instead." },
    { key: "ai", name: "AI services", state: integrations.openai() ? "unknown" : "not_configured", detail: integrations.openai() ? "Configured. Availability depends on the AI provider." : "AI features are not enabled." },
  ];
  cache = { at: Date.now(), data };
  return data;
}
