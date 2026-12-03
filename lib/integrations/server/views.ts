import "server-only";
import { cache } from "react";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier } from "@/lib/plans";
import { INTEGRATIONS, type IntegrationId } from "../catalog";
import { integrationAccess, requiredPlan } from "../policy";
import type { ConnectionView, InlineIntegrations, IntegrationState, MemberRole } from "../types";
import { integrationTablesMissing } from "./connections";
import { operatorReady } from "./oauth";
import { loadPolicy } from "./policy";

/** Config keys only owners and admins may see (they let someone add a chat to alerts, etc.). */
const ADMIN_ONLY_KEYS = new Set(["link_code"]);
/** Config keys that are internal bookkeeping and never needed in the browser. */
const HIDDEN_KEYS = new Set(["folder_id"]);

export function toView(row: Record<string, unknown>, role: MemberRole): ConnectionView {
  const cfg = (row.config ?? {}) as Record<string, unknown>;
  const config = Object.fromEntries(Object.entries(cfg).filter(([k]) => !HIDDEN_KEYS.has(k) && (role !== "agent" || !ADMIN_ONLY_KEYS.has(k))));
  return {
    integration_id: row.integration_id as IntegrationId,
    status: row.status as ConnectionView["status"],
    account_label: (row.account_label as string | null) ?? null,
    scopes: (row.scopes as string[]) ?? [],
    config,
    allowed_roles: (row.allowed_roles as MemberRole[]) ?? ["owner", "admin", "agent"],
    last_sync_at: (row.last_sync_at as string | null) ?? null,
    last_error: (row.last_error as string | null) ?? null,
    last_error_at: (row.last_error_at as string | null) ?? null,
    connected_at: row.connected_at as string,
  };
}

/**
 * Every integration's state for the signed-in member. Reads connections
 * with the member's own session, so row-level security applies.
 */
export const getIntegrationStates = cache(async (): Promise<{ states: IntegrationState[]; ready: boolean }> => {
  const ctx = await getAgencyContext();
  const plan = (ctx?.plan.id ?? "free") as PlanTier;
  const policy = await loadPolicy();
  let rows: Record<string, unknown>[] = [];
  let ready = true;
  if (ctx) {
    const supabase = await createClient();
    const { data, error } = await supabase.from("integration_connections")
      .select("integration_id, status, account_label, scopes, config, allowed_roles, last_sync_at, last_error, last_error_at, connected_at")
      .eq("agency_id", ctx.agency.id);
    if (error) ready = !integrationTablesMissing(error.message);
    rows = (data ?? []) as Record<string, unknown>[];
  }
  const byId = new Map(rows.map((r) => [r.integration_id as string, r]));
  const states = INTEGRATIONS.map((def): IntegrationState => {
    const row = byId.get(def.id);
    return {
      id: def.id,
      access: integrationAccess(def, plan, policy),
      plan: requiredPlan(def, policy),
      operatorReady: def.connection.type === "oauth" ? operatorReady(def.connection.provider) : true,
      connection: row ? toView(row, (ctx?.role ?? "agent") as MemberRole) : null,
    };
  });
  return { states, ready };
});

/** For inline panels: which integrations this member can use right now. */
export const getInlineIntegrations = cache(async (): Promise<InlineIntegrations> => {
  const ctx = await getAgencyContext();
  const { states, ready } = await getIntegrationStates();
  const role = (ctx?.role ?? "agent") as MemberRole;
  const usable = states.filter((s) => s.access === "available" && s.connection && s.connection.status !== "expired" && s.connection.allowed_roles.includes(role));
  const cfg = (id: IntegrationId) => usable.find((s) => s.id === id)?.connection?.config ?? {};
  const currencies = String(cfg("currency-rates").currencies ?? "USD,EUR,GBP").split(",").map((c) => c.trim().toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)).slice(0, 8);
  return {
    available: usable.map((s) => s.id),
    whatsappTemplate: String(cfg("whatsapp-business").default_template ?? ""),
    whatsappLanguage: String(cfg("whatsapp-business").template_language ?? "en"),
    deeplTarget: String(cfg("deepl").target ?? "EN-GB"),
    currencies: currencies.length ? currencies : ["USD", "EUR", "GBP"],
    weatherUnits: cfg("weather").units === "fahrenheit" ? "fahrenheit" : "celsius",
    telegramBot: (cfg("telegram").bot_username as string | undefined) ?? null,
    telegramTeamChats: ((cfg("telegram").team_chats as unknown[] | undefined) ?? []).length,
    spreadsheetUrl: (cfg("google-sheets").spreadsheet_url as string | undefined) ?? null,
    ready,
  };
});
