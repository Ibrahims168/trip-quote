import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { getIntegration, type IntegrationId } from "../catalog";
import { IntegrationError } from "./http";
import { openSecret, sealSecret } from "./vault";

/**
 * Connection storage. Every function takes the agency id explicitly and
 * filters by it, so a bug elsewhere can't reach another workspace's data.
 * Uses the service role because secrets are invisible to browser roles;
 * callers must have checked the member's role before writing.
 */
export type Role = "owner" | "admin" | "agent";

export interface ConnectionRow {
  id: string;
  agency_id: string;
  integration_id: IntegrationId;
  status: "connected" | "error" | "expired" | "disconnected";
  account_label: string | null;
  scopes: string[];
  config: Record<string, unknown>;
  allowed_roles: Role[];
  last_sync_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  error_count: number;
  connected_by: string | null;
  connected_at: string;
  updated_at: string;
}

const COLS = "id, agency_id, integration_id, status, account_label, scopes, config, allowed_roles, last_sync_at, last_error, last_error_at, error_count, connected_by, connected_at, updated_at";

export const integrationTablesMissing = (msg: string) => /integration_|automation|api_keys|quote_payments/.test(msg) && /does not exist|schema cache|column/.test(msg);

let _db: SupabaseClient | null = null;
export const db = () => (_db ??= createAdminClient());

export async function getConnection(agencyId: string, integrationId: IntegrationId): Promise<ConnectionRow | null> {
  const { data, error } = await db().from("integration_connections").select(COLS).eq("agency_id", agencyId).eq("integration_id", integrationId).maybeSingle();
  if (error) {
    if (!integrationTablesMissing(error.message)) log.error("integrations.load_failed", { error: error.message });
    return null;
  }
  return data as ConnectionRow | null;
}

/** For inbound webhooks, where the URL carries the connection id. */
export async function getConnectionById(id: string): Promise<ConnectionRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await db().from("integration_connections").select(COLS).eq("id", id).maybeSingle();
  return data as ConnectionRow | null;
}

export async function listConnections(agencyId: string): Promise<ConnectionRow[]> {
  const { data } = await db().from("integration_connections").select(COLS).eq("agency_id", agencyId);
  return (data ?? []) as ConnectionRow[];
}

export async function readSecrets<T = Record<string, string>>(conn: ConnectionRow): Promise<T> {
  const { data } = await db().from("integration_secrets").select("ciphertext").eq("connection_id", conn.id).eq("agency_id", conn.agency_id).maybeSingle();
  const value = data?.ciphertext ? openSecret<T>(data.ciphertext as string, conn.agency_id, conn.id) : null;
  if (!value) throw new IntegrationError("Stored credentials can't be read. Reconnect this integration.", "auth");
  return value;
}

export async function saveConnection(input: {
  agencyId: string; integrationId: IntegrationId; userId: string | null; label: string | null;
  scopes?: string[]; config?: Record<string, unknown>; secrets: Record<string, unknown>;
}): Promise<ConnectionRow> {
  const existing = await getConnection(input.agencyId, input.integrationId);
  const row = {
    agency_id: input.agencyId,
    integration_id: input.integrationId,
    status: "connected",
    account_label: input.label?.slice(0, 200) ?? null,
    scopes: input.scopes ?? [],
    config: { ...(existing?.config ?? {}), ...(input.config ?? {}) },
    last_error: null,
    last_error_at: null,
    error_count: 0,
    last_sync_at: new Date().toISOString(),
    connected_by: input.userId,
    connected_at: new Date().toISOString(),
  };
  const { data, error } = await db().from("integration_connections").upsert(row, { onConflict: "agency_id,integration_id" }).select(COLS).single();
  if (error || !data) throw new IntegrationError(integrationTablesMissing(error?.message ?? "") ? "Integrations need the latest database update (20261209000000_integrations.sql)." : "Couldn't save the connection.", "config");
  const conn = data as ConnectionRow;
  await writeSecrets(conn, input.secrets);
  return conn;
}

export async function writeSecrets(conn: ConnectionRow, secrets: Record<string, unknown>) {
  const { error } = await db().from("integration_secrets").upsert(
    { connection_id: conn.id, agency_id: conn.agency_id, ciphertext: sealSecret(secrets, conn.agency_id, conn.id), updated_at: new Date().toISOString() },
    { onConflict: "connection_id" },
  );
  if (error) throw new IntegrationError("Couldn't store the credentials securely.", "config");
}

export async function updateConfig(conn: ConnectionRow, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const config = { ...conn.config, ...patch };
  await db().from("integration_connections").update({ config }).eq("id", conn.id).eq("agency_id", conn.agency_id);
  conn.config = config;
  return config;
}

export async function removeConnection(conn: ConnectionRow) {
  const { error } = await db().from("integration_connections").delete().eq("id", conn.id).eq("agency_id", conn.agency_id);
  if (error) throw new IntegrationError("Couldn't disconnect. Try again.", "config");
}

export async function recordSuccess(conn: ConnectionRow) {
  const patch: Record<string, unknown> = { last_sync_at: new Date().toISOString() };
  if (conn.status !== "connected" || conn.error_count) Object.assign(patch, { status: "connected", error_count: 0 });
  await db().from("integration_connections").update(patch).eq("id", conn.id).eq("agency_id", conn.agency_id);
}

export async function recordFailure(conn: ConnectionRow, err: IntegrationError) {
  const oauth = getIntegration(conn.integration_id)?.connection.type === "oauth";
  const status = err.code === "auth" ? (oauth ? "expired" : "error") : conn.error_count + 1 >= 3 ? "error" : conn.status;
  await db().from("integration_connections").update({
    status, last_error: err.message.slice(0, 1000), last_error_at: new Date().toISOString(), error_count: conn.error_count + 1,
  }).eq("id", conn.id).eq("agency_id", conn.agency_id);
  if (status !== conn.status && (status === "expired" || status === "error")) {
    await notify(conn.agency_id, {
      kind: "integration",
      title: status === "expired" ? "An integration needs reconnecting" : "An integration is failing",
      body: err.message.slice(0, 300),
      link: `/dashboard/extensions?i=${conn.integration_id}`,
      key: `integration:${conn.id}:${status}:${new Date().toISOString().slice(0, 10)}`,
    });
  }
}

export type ActivityKind = "connect" | "disconnect" | "configure" | "permission" | "sync" | "action" | "webhook" | "error" | "api_key" | "automation" | "consent";

export async function logActivity(e: {
  agencyId: string; kind: ActivityKind; message: string; level?: "info" | "warn" | "error";
  integrationId?: string | null; connectionId?: string | null; automationId?: string | null; actorId?: string | null; meta?: Record<string, unknown>;
}) {
  const { error } = await db().from("integration_activity").insert({
    agency_id: e.agencyId,
    integration_id: e.integrationId ?? null,
    connection_id: e.connectionId ?? null,
    automation_id: e.automationId ?? null,
    actor_id: e.actorId ?? null,
    kind: e.kind,
    level: e.level ?? "info",
    message: e.message.slice(0, 500) || "—",
    meta: e.meta ?? {},
  });
  if (error && !integrationTablesMissing(error.message)) log.warn("integrations.activity_write_failed", { error: error.message });
}

export async function notify(agencyId: string, n: { kind: "automation" | "integration"; title: string; body?: string; link?: string; key: string }) {
  await db().from("notifications").upsert(
    { agency_id: agencyId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 1000) ?? null, link: n.link ?? null, dedupe_key: n.key.slice(0, 200) },
    { onConflict: "agency_id,dedupe_key", ignoreDuplicates: true },
  );
}

/** Webhook replay guard: true the first time an external id is seen for a connection. */
export async function firstReceipt(connectionId: string, externalId: string): Promise<boolean> {
  const { error } = await db().from("integration_webhook_receipts").insert({ connection_id: connectionId, external_id: externalId.slice(0, 200) });
  return !error;
}
