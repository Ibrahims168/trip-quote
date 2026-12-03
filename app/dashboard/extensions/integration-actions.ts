"use server";
import { revalidatePath } from "next/cache";
import { requireAgency, type AgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { sanitizeFields } from "@/lib/extensions/state";
import { getIntegration, validateCredentials, validateWebhookUrl, type IntegrationDef } from "@/lib/integrations/catalog";
import { integrationAccess } from "@/lib/integrations/policy";
import type { ActivityView, ConnectionView, MemberRole } from "@/lib/integrations/types";
import {
  db, getConnection, integrationTablesMissing, logActivity, readSecrets, removeConnection, saveConnection, updateConfig, recordFailure, recordSuccess,
} from "@/lib/integrations/server/connections";
import { asIntegrationError } from "@/lib/integrations/server/http";
import { afterConnect, beforeDisconnect, linkCode, publicHttps, test, verify, webhookUrl } from "@/lib/integrations/server/providers";
import { loadPolicy } from "@/lib/integrations/server/policy";
import { toView } from "@/lib/integrations/server/views";
import { securityEvent } from "@/lib/audit";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MIGRATION_MSG = "Integrations need the latest database update (20261209000000_integrations.sql). Apply it in Supabase, then try again.";

/** Owner/admin, known integration, available on this plan, not rate-limited. */
async function guard(id: string, opts: { manage?: boolean } = { manage: true }): Promise<{ ctx: AgencyContext; def: IntegrationDef } | { error: string }> {
  const ctx = await requireAgency();
  const def = getIntegration(id);
  if (!def) return { error: "Unknown integration." };
  if (opts.manage && ctx.role !== "owner" && ctx.role !== "admin") {
    await securityEvent("access.denied", { userId: ctx.userId, area: "integrations", integration: id });
    return { error: "Only workspace owners and admins can manage integrations." };
  }
  if (!rateLimit(`int:${ctx.userId}`, 30, 60_000).ok) return { error: "Too many requests. Wait a moment and try again." };
  const access = integrationAccess(def, ctx.plan.id, await loadPolicy());
  if (access === "coming_soon") return { error: `${def.name} isn't available yet.` };
  if (access === "disabled") return { error: `${def.name} has been turned off by the platform administrator.` };
  if (access === "locked" && opts.manage) return { error: `${def.name} isn't included in your plan. Upgrade to connect it.` };
  return { ctx, def };
}

const refresh = () => revalidatePath("/dashboard", "layout");

async function view(ctx: AgencyContext, def: IntegrationDef): Promise<ConnectionView | null> {
  const conn = await getConnection(ctx.agency.id, def.id);
  return conn ? toView(conn as unknown as Record<string, unknown>, ctx.role as MemberRole) : null;
}

/** Credentials-based integrations. Blank secret fields keep the stored value (for updates). */
export async function connectWithCredentials(id: string, values: Record<string, string>): Promise<Result<{ connection: ConnectionView | null }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  if (def.connection.type !== "credentials") return { ok: false, error: "This integration connects differently." };

  const existingConn = await getConnection(ctx.agency.id, def.id);
  let existing: Record<string, string> = {};
  if (existingConn) { try { existing = await readSecrets(existingConn); } catch { existing = {}; } }
  const merged: Record<string, string> = {};
  for (const f of def.connection.fields) {
    const v = String(values[f.key] ?? "").trim();
    merged[f.key] = v || (existing[f.key] ?? "");
  }
  const bad = validateCredentials(def, merged);
  if (bad) return { ok: false, error: bad };

  try {
    const verified = await verify(def, merged, existing);
    const conn = await saveConnection({ agencyId: ctx.agency.id, integrationId: def.id, userId: ctx.userId, label: verified.label, config: verified.config, secrets: verified.secrets });
    await afterConnect(conn, verified.secrets);
    await logActivity({ agencyId: ctx.agency.id, kind: existingConn ? "configure" : "connect", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: existingConn ? `Updated ${def.name} credentials (${verified.label})` : `Connected ${def.name} (${verified.label})` });
    refresh();
    return { ok: true, connection: await view(ctx, def) };
  } catch (e) {
    const err = asIntegrationError(e);
    await logActivity({ agencyId: ctx.agency.id, kind: "error", level: "warn", integrationId: def.id, actorId: ctx.userId, message: `Couldn't connect ${def.name}: ${err.message}` });
    return { ok: false, error: integrationTablesMissing(err.message) ? MIGRATION_MSG : err.message };
  }
}

/** Free public APIs: enabling is an explicit opt-in, verified with a live request. */
export async function connectPublic(id: string): Promise<Result<{ connection: ConnectionView | null }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  if (def.connection.type !== "public") return { ok: false, error: "This integration connects differently." };
  try {
    const verified = await verify(def, {});
    const conn = await saveConnection({ agencyId: ctx.agency.id, integrationId: def.id, userId: ctx.userId, label: verified.label, secrets: {} });
    await logActivity({ agencyId: ctx.agency.id, kind: "connect", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Enabled ${def.name}` });
    refresh();
    return { ok: true, connection: await view(ctx, def) };
  } catch (e) {
    const err = asIntegrationError(e);
    return { ok: false, error: integrationTablesMissing(err.message) ? MIGRATION_MSG : err.message };
  }
}

/** Zapier / Make: sends a real test event before saving. Returns the signing secret once. */
export async function connectWebhook(id: string, url: string): Promise<Result<{ connection: ConnectionView | null; signingSecret: string }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  const bad = validateWebhookUrl(def, url);
  if (bad) return { ok: false, error: bad };
  const existingConn = await getConnection(ctx.agency.id, def.id);
  let existing: Record<string, string> = {};
  if (existingConn) { try { existing = await readSecrets(existingConn); } catch { existing = {}; } }
  try {
    const verified = await verify(def, { url: url.trim() }, existing);
    const conn = await saveConnection({ agencyId: ctx.agency.id, integrationId: def.id, userId: ctx.userId, label: verified.label, secrets: verified.secrets });
    await logActivity({ agencyId: ctx.agency.id, kind: "connect", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Connected ${def.name}; test event delivered` });
    refresh();
    return { ok: true, connection: await view(ctx, def), signingSecret: String(verified.secrets.signing_secret) };
  } catch (e) {
    const err = asIntegrationError(e);
    return { ok: false, error: integrationTablesMissing(err.message) ? MIGRATION_MSG : `${err.message} Check the URL is active in ${def.name}.` };
  }
}

export async function disconnectIntegration(id: string): Promise<Result> {
  const g = await guard(id, { manage: true });
  if ("error" in g) {
    // Allow disconnecting even if the plan no longer includes it.
    const ctx = await requireAgency();
    const def = getIntegration(id);
    if (!def || (ctx.role !== "owner" && ctx.role !== "admin")) return { ok: false, error: g.error };
    return doDisconnect(ctx, def);
  }
  return doDisconnect(g.ctx, g.def);
}

async function doDisconnect(ctx: AgencyContext, def: IntegrationDef): Promise<Result> {
  const conn = await getConnection(ctx.agency.id, def.id);
  if (!conn) return { ok: true };
  await beforeDisconnect(conn, def);
  try {
    await removeConnection(conn);
  } catch (e) {
    return { ok: false, error: asIntegrationError(e).message };
  }
  await logActivity({ agencyId: ctx.agency.id, kind: "disconnect", integrationId: def.id, actorId: ctx.userId, message: `Disconnected ${def.name}. Stored credentials were deleted.` });
  refresh();
  return { ok: true };
}

export async function testIntegration(id: string): Promise<Result<{ message: string; connection: ConnectionView | null }>> {
  const g = await guard(id, { manage: false });
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  const conn = await getConnection(ctx.agency.id, def.id);
  if (!conn) return { ok: false, error: `${def.name} isn't connected.` };
  try {
    const message = await test(conn, def);
    await recordSuccess(conn);
    await logActivity({ agencyId: ctx.agency.id, kind: "sync", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Connection test passed: ${message}` });
    return { ok: true, message, connection: await view(ctx, def) };
  } catch (e) {
    const err = asIntegrationError(e);
    await recordFailure(conn, err);
    await logActivity({ agencyId: ctx.agency.id, kind: "error", level: "error", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Connection test failed: ${err.message}` });
    return { ok: false, error: err.message };
  }
}

export async function saveIntegrationConfig(id: string, raw: Record<string, unknown>): Promise<Result<{ connection: ConnectionView | null }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  const conn = await getConnection(ctx.agency.id, def.id);
  if (!conn) return { ok: false, error: `Connect ${def.name} first.` };
  const clean = sanitizeFields(def.config, raw);
  if (def.id === "currency-rates") {
    const list = String(clean.currencies).split(",").map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c));
    if (!list.length) return { ok: false, error: "Enter at least one 3-letter currency code, like EUR." };
    clean.currencies = [...new Set(list)].slice(0, 8).join(",");
  }
  if (def.id === "whatsapp-business" && clean.default_template && !/^[a-z0-9_]{1,120}$/.test(String(clean.default_template))) {
    return { ok: false, error: "Template names use lowercase letters, numbers and underscores." };
  }
  await updateConfig(conn, clean);
  await logActivity({ agencyId: ctx.agency.id, kind: "configure", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Updated ${def.name} settings` });
  refresh();
  return { ok: true, connection: await view(ctx, def) };
}

export async function setIntegrationRoles(id: string, roles: string[]): Promise<Result<{ connection: ConnectionView | null }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  const conn = await getConnection(ctx.agency.id, def.id);
  if (!conn) return { ok: false, error: `Connect ${def.name} first.` };
  // Owners can always use what they connect.
  const clean = [...new Set(["owner", ...roles.filter((r) => r === "admin" || r === "agent")])];
  const { error } = await db().from("integration_connections").update({ allowed_roles: clean }).eq("id", conn.id).eq("agency_id", ctx.agency.id);
  if (error) return { ok: false, error: "Couldn't save permissions." };
  await logActivity({ agencyId: ctx.agency.id, kind: "permission", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `${def.name} can now be used by: ${clean.map((r) => r + "s").join(", ")}` });
  refresh();
  return { ok: true, connection: await view(ctx, def) };
}

/** Values the owner pastes into the provider (webhook URLs, verify tokens, signing secrets). */
export async function revealSetup(id: string): Promise<Result<{ items: { label: string; value: string; secret?: boolean }[] }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  const conn = await getConnection(ctx.agency.id, def.id);
  if (!conn) return { ok: false, error: `Connect ${def.name} first.` };
  const s = await readSecrets<Record<string, string>>(conn).catch(() => ({} as Record<string, string>));
  const items: { label: string; value: string; secret?: boolean }[] = [];
  if (def.id === "whatsapp-business") {
    items.push({ label: "Callback URL", value: webhookUrl(`whatsapp/${conn.id}`) }, { label: "Verify token", value: s.verify_token ?? "", secret: true });
  } else if (def.id === "stripe") {
    items.push({ label: "Webhook endpoint URL", value: webhookUrl(`stripe/${conn.id}`) }, { label: "Events to send", value: "checkout.session.completed" });
  } else if (def.id === "zapier" || def.id === "make") {
    items.push({ label: "Signing secret", value: s.signing_secret ?? "", secret: true }, { label: "Signature header", value: "X-TripQuote-Signature: t=<unix>,v1=<HMAC-SHA256(secret, t + \".\" + body)>" });
  } else if (def.id === "telegram") {
    items.push({ label: "Webhook", value: publicHttps() ? webhookUrl(`telegram/${conn.id}`) : "Needs a public HTTPS address (set NEXT_PUBLIC_APP_URL in production)" });
  }
  if (items.some((i) => i.secret)) await logActivity({ agencyId: ctx.agency.id, kind: "configure", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Viewed ${def.name} setup secrets` });
  return { ok: true, items };
}

export async function rotateTelegramCode(): Promise<Result<{ code: string }>> {
  const g = await guard("telegram");
  if ("error" in g) return { ok: false, error: g.error };
  const conn = await getConnection(g.ctx.agency.id, "telegram");
  if (!conn) return { ok: false, error: "Connect Telegram first." };
  const code = linkCode();
  await updateConfig(conn, { link_code: code });
  return { ok: true, code };
}

export async function unlinkTelegramChat(chatId: string): Promise<Result<{ connection: ConnectionView | null }>> {
  const g = await guard("telegram");
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  const conn = await getConnection(ctx.agency.id, "telegram");
  if (!conn) return { ok: false, error: "Connect Telegram first." };
  const chats = ((conn.config.team_chats as { id: string; title: string }[] | undefined) ?? []);
  const gone = chats.find((c) => c.id === chatId);
  await updateConfig(conn, { team_chats: chats.filter((c) => c.id !== chatId) });
  if (gone) await logActivity({ agencyId: ctx.agency.id, kind: "configure", integrationId: "telegram", connectionId: conn.id, actorId: ctx.userId, message: `Team chat “${gone.title}” unlinked` });
  refresh();
  return { ok: true, connection: await view(ctx, def) };
}

/** Recent activity, read with the member's session (row-level security applies). */
export async function getActivity(integrationId?: string | null): Promise<Result<{ items: ActivityView[] }>> {
  await requireAgency();
  const supabase = await createClient();
  let q = supabase.from("integration_activity").select("id, integration_id, automation_id, kind, level, message, created_at").order("created_at", { ascending: false }).limit(60);
  if (integrationId) {
    if (!getIntegration(integrationId)) return { ok: false, error: "Unknown integration." };
    q = q.eq("integration_id", integrationId);
  }
  const { data, error } = await q;
  if (error) return { ok: false, error: integrationTablesMissing(error.message) ? MIGRATION_MSG : "Couldn't load activity." };
  return { ok: true, items: (data ?? []) as ActivityView[] };
}
