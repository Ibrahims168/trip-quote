"use server";
import { revalidatePath } from "next/cache";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getIntegration } from "@/lib/integrations/catalog";
import { canCreateAutomation, integrationAccess } from "@/lib/integrations/policy";
import { requiredIntegrations, validateAutomation, type CleanAutomation } from "@/lib/integrations/workflow";
import type { RunView } from "@/lib/integrations/types";
import { getConnection, integrationTablesMissing, logActivity } from "@/lib/integrations/server/connections";
import { previewAutomation, type Preview } from "@/lib/integrations/server/engine";
import { limitsFor, loadPolicy } from "@/lib/integrations/server/policy";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const MIGRATION_MSG = "Automations need the latest database update (20261209000000_integrations.sql). Apply it in Supabase, then try again.";

async function manager() {
  const ctx = await requireAgency();
  if (ctx.role !== "owner" && ctx.role !== "admin") return { error: "Only workspace owners and admins can manage automations." } as const;
  if (!rateLimit(`auto:${ctx.userId}`, 40, 60_000).ok) return { error: "Too many changes. Wait a moment and try again." } as const;
  return { ctx } as const;
}

/** An enabled automation must only use integrations that are connected and allowed. */
async function enableProblem(agencyId: string, plan: string, a: CleanAutomation): Promise<string | null> {
  const policy = await loadPolicy();
  for (const id of requiredIntegrations(a.actions)) {
    const def = getIntegration(id)!;
    const access = integrationAccess(def, plan as "free", policy);
    if (access !== "available") return `${def.name} isn't ${access === "locked" ? "included in your plan" : "available"}, so this automation can't be turned on.`;
    const conn = await getConnection(agencyId, id);
    if (!conn) return `Connect ${def.name} before turning this automation on.`;
    if (conn.status === "expired") return `${def.name} needs reconnecting before this automation can run.`;
  }
  return null;
}

export async function saveAutomation(input: unknown): Promise<Result<{ id: string; warning?: string }>> {
  const m = await manager();
  if ("error" in m) return { ok: false, error: m.error! };
  const { ctx } = m;
  const v = validateAutomation(input);
  if (!v.ok) return { ok: false, error: v.error };
  const a = v.value;
  const id = (input as { id?: string | null })?.id ?? null;
  if (id && !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Invalid automation." };

  const supabase = await createClient();
  if (!id) {
    const { count, error } = await supabase.from("automations").select("id", { count: "exact", head: true }).eq("agency_id", ctx.agency.id);
    if (error) return { ok: false, error: integrationTablesMissing(error.message) ? MIGRATION_MSG : "Couldn't check your automations." };
    const limits = await limitsFor(ctx.plan.id);
    if (!canCreateAutomation(limits, count ?? 0)) return { ok: false, error: `Your plan includes ${limits.maxAutomations} automation${limits.maxAutomations === 1 ? "" : "s"}. Upgrade for more, or delete one you don't use.` };
  }

  let warning: string | undefined;
  if (a.enabled) {
    const problem = await enableProblem(ctx.agency.id, ctx.plan.id, a);
    if (problem) { a.enabled = false; warning = `Saved as off. ${problem}`; }
  }

  const row = { name: a.name, description: a.description || null, trigger: a.trigger, trigger_config: a.trigger_config, conditions: a.conditions, actions: a.actions, enabled: a.enabled, template_id: a.template_id, updated_by: ctx.userId };
  const res = id
    ? await supabase.from("automations").update(row).eq("id", id).eq("agency_id", ctx.agency.id).select("id").maybeSingle()
    : await supabase.from("automations").insert({ ...row, agency_id: ctx.agency.id, created_by: ctx.userId }).select("id").single();
  if (res.error || !res.data) return { ok: false, error: integrationTablesMissing(res.error?.message ?? "") ? MIGRATION_MSG : "Couldn't save the automation." };
  await logActivity({ agencyId: ctx.agency.id, kind: "automation", automationId: res.data.id as string, actorId: ctx.userId, message: `${id ? "Updated" : "Created"} automation “${a.name}”${a.enabled ? " (on)" : " (off)"}` });
  revalidatePath("/dashboard/extensions");
  return { ok: true, id: res.data.id as string, warning };
}

export async function setAutomationEnabled(id: string, enabled: boolean): Promise<Result<{ warning?: string }>> {
  const m = await manager();
  if ("error" in m) return { ok: false, error: m.error! };
  const { ctx } = m;
  const supabase = await createClient();
  const { data: row, error } = await supabase.from("automations").select("name, description, trigger, trigger_config, conditions, actions, template_id").eq("id", id).eq("agency_id", ctx.agency.id).maybeSingle();
  if (error || !row) return { ok: false, error: error && integrationTablesMissing(error.message) ? MIGRATION_MSG : "Automation not found." };
  if (enabled) {
    const v = validateAutomation({ ...row, enabled: true });
    if (!v.ok) return { ok: false, error: v.error };
    const problem = await enableProblem(ctx.agency.id, ctx.plan.id, v.value);
    if (problem) return { ok: false, error: problem };
  }
  const { error: e } = await supabase.from("automations").update({ enabled, updated_by: ctx.userId }).eq("id", id).eq("agency_id", ctx.agency.id);
  if (e) return { ok: false, error: "Couldn't update the automation." };
  await logActivity({ agencyId: ctx.agency.id, kind: "automation", automationId: id, actorId: ctx.userId, message: `Turned ${enabled ? "on" : "off"} “${row.name}”` });
  revalidatePath("/dashboard/extensions");
  return { ok: true };
}

export async function deleteAutomation(id: string): Promise<Result> {
  const m = await manager();
  if ("error" in m) return { ok: false, error: m.error! };
  const { ctx } = m;
  const supabase = await createClient();
  const { data, error } = await supabase.from("automations").delete().eq("id", id).eq("agency_id", ctx.agency.id).select("name").maybeSingle();
  if (error) return { ok: false, error: "Couldn't delete the automation." };
  if (data) await logActivity({ agencyId: ctx.agency.id, kind: "automation", actorId: ctx.userId, message: `Deleted automation “${data.name}”` });
  revalidatePath("/dashboard/extensions");
  return { ok: true };
}

/** Dry run against the latest matching record. Sends nothing. */
export async function previewAutomationDraft(input: unknown): Promise<Result<{ preview: Preview }>> {
  const ctx = await requireAgency();
  if (!rateLimit(`auto-preview:${ctx.userId}`, 30, 60_000).ok) return { ok: false, error: "Too many previews. Wait a moment." };
  const v = validateAutomation({ ...(input as object), enabled: false });
  if (!v.ok) return { ok: false, error: v.error };
  try {
    const preview = await previewAutomation(ctx.agency.id, ctx.plan.id, v.value);
    return { ok: true, preview };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, error: integrationTablesMissing(msg) ? MIGRATION_MSG : "Couldn't build a preview." };
  }
}

export async function getRuns(automationId?: string | null): Promise<Result<{ runs: RunView[] }>> {
  await requireAgency();
  const supabase = await createClient();
  let q = supabase.from("automation_runs").select("id, automation_id, trigger, subject, status, steps, error, attempts, next_retry_at, started_at").order("started_at", { ascending: false }).limit(50);
  if (automationId) q = q.eq("automation_id", automationId);
  const { data, error } = await q;
  if (error) return { ok: false, error: integrationTablesMissing(error.message) ? MIGRATION_MSG : "Couldn't load runs." };
  return { ok: true, runs: (data ?? []) as RunView[] };
}
