import "server-only";
import { log } from "@/lib/logger";
import { getIntegration } from "../catalog";
import { integrationAccess } from "../policy";
import {
  ACTIONS, TRIGGERS, actionIntegration, evaluateConditions, sanitizeActionConfig,
  type Conditions, type TriggerId, type WorkflowAction, type WorkflowContext,
} from "../workflow";
import type { PlanTier } from "@/lib/plans";
import { db, getConnection, logActivity, notify } from "./connections";
import { buildContext } from "./context";
import { describeStep, executeAction } from "./executor";
import { asIntegrationError } from "./http";
import { limitsFor, loadPolicy, monthlyRunsUsed } from "./policy";

/**
 * Automation engine.
 *
 * Events are queued by database triggers (automation_events), claimed in
 * batches with SKIP LOCKED, and run once per automation (unique per
 * automation + event). Each step is independent: one failing step doesn't
 * stop the others. Transient failures are retried in-request by the HTTP
 * client, then again later (15 min, 30 min, 60 min) for the failed steps only,
 * so nothing that already succeeded is sent twice.
 */
export interface AutomationRow {
  id: string; agency_id: string; name: string; trigger: TriggerId; trigger_config: Record<string, unknown>;
  conditions: Conditions; actions: WorkflowAction[]; enabled: boolean; run_count: number;
}
interface EventRow { id: number; agency_id: string; type: TriggerId; subject_type: "quote" | "customer" | "payment"; subject_id: string; payload: Record<string, unknown>; attempts: number }

export interface Step {
  id: string; type: string; status: "success" | "failed" | "skipped"; detail: string;
  error?: string; retryable?: boolean; link?: string | null; at: string;
}

const AUTO_COLS = "id, agency_id, name, trigger, trigger_config, conditions, actions, enabled, run_count";
const MAX_RETRIES = 3;

function normalizeActions(raw: unknown): WorkflowAction[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((a): a is WorkflowAction => Boolean(a && typeof a === "object" && (a as WorkflowAction).type in ACTIONS))
    .map((a) => ({ id: String(a.id), type: a.type, config: sanitizeActionConfig(a.type, a.config) }));
}

async function runStep(a: WorkflowAction, ctx: WorkflowContext, agencyId: string, automationId: string, runKey: string, event: string, plan: string): Promise<Step> {
  const at = new Date().toISOString();
  // The integration may have been switched off by the platform or the plan changed.
  const integration = actionIntegration(a.type, a.config);
  if (integration) {
    const def = getIntegration(integration)!;
    const access = integrationAccess(def, plan as PlanTier, await loadPolicy());
    if (access !== "available") return { id: a.id, type: a.type, status: "failed", detail: describeStep(a, ctx), error: access === "locked" ? `${def.name} isn't included in your plan.` : `${def.name} is currently unavailable.`, retryable: false, at };
  }
  try {
    const r = await executeAction(a, ctx, { agencyId, runKey: `${runKey}:${a.id}`, automationId, event });
    return { id: a.id, type: a.type, status: r.status, detail: r.detail, link: r.link ?? null, at };
  } catch (e) {
    const err = asIntegrationError(e);
    return { id: a.id, type: a.type, status: "failed", detail: describeStep(a, ctx), error: err.message.slice(0, 500), retryable: err.retryable, at };
  }
}

const summarize = (steps: Step[]): "success" | "partial" | "failed" => {
  const failed = steps.filter((s) => s.status === "failed").length;
  if (!failed) return "success";
  return failed === steps.length ? "failed" : "partial";
};

const retryAt = (attempt: number) => new Date(Date.now() + 15 * 60_000 * 2 ** (attempt - 1)).toISOString();

async function finishRun(a: AutomationRow, runId: string, steps: Step[], attempts: number, conditionsSkipped = false) {
  const status = conditionsSkipped ? "skipped" : summarize(steps);
  const retry = !conditionsSkipped && status !== "success" && attempts <= MAX_RETRIES && steps.some((s) => s.status === "failed" && s.retryable);
  const firstError = steps.find((s) => s.status === "failed")?.error ?? null;
  await db().from("automation_runs").update({
    status, steps, attempts, error: conditionsSkipped ? "Conditions not met" : firstError, next_retry_at: retry ? retryAt(attempts) : null, finished_at: new Date().toISOString(),
  }).eq("id", runId).eq("agency_id", a.agency_id);
  if (conditionsSkipped) return status;

  await db().from("automations").update({ run_count: a.run_count + 1, last_run_at: new Date().toISOString(), last_status: status }).eq("id", a.id).eq("agency_id", a.agency_id);
  if (status !== "success") {
    await logActivity({ agencyId: a.agency_id, kind: "automation", level: status === "failed" ? "error" : "warn", automationId: a.id, message: `“${a.name}” ${status === "failed" ? "failed" : "partly failed"}: ${firstError ?? ""}`.slice(0, 500) });
    if (!retry) {
      await notify(a.agency_id, { kind: "automation", title: `Automation “${a.name}” ${status === "failed" ? "failed" : "partly failed"}`, body: firstError ?? undefined, link: `/dashboard/extensions?tab=automations&run=${runId}`, key: `auto-fail:${a.id}:${new Date().toISOString().slice(0, 10)}` });
    }
  }
  return status;
}

export async function runAutomation(a: AutomationRow, ev: Pick<EventRow, "id" | "type" | "subject_type" | "subject_id" | "payload">, loaded: { ctx: WorkflowContext; plan: string }) {
  const subject = { type: ev.subject_type, id: ev.subject_id, payload: ev.payload, label: loaded.ctx.quote ? `${loaded.ctx.quote.reference} · ${loaded.ctx.quote.title}` : loaded.ctx.customer?.name ?? "" };
  const { data: run, error } = await db().from("automation_runs").insert({ agency_id: a.agency_id, automation_id: a.id, event_id: ev.id, trigger: ev.type, subject, status: "running" }).select("id").single();
  if (error || !run) return null; // already ran for this event (unique constraint) — idempotent

  if (!evaluateConditions(a.conditions ?? { match: "all", rules: [] }, loaded.ctx)) return finishRun(a, run.id as string, [], 1, true);
  const steps: Step[] = [];
  for (const act of normalizeActions(a.actions)) steps.push(await runStep(act, loaded.ctx, a.agency_id, a.id, `${run.id}`, ev.type, loaded.plan));
  return finishRun(a, run.id as string, steps, 1);
}

/** Matches trigger options (e.g. "3 days before departure"). */
function triggerMatches(a: AutomationRow, ev: EventRow) {
  if (ev.type !== "departure.upcoming") return true;
  const want = Number(a.trigger_config?.days_before ?? TRIGGERS["departure.upcoming"].config!.default);
  return Number(ev.payload?.days_before) === want;
}

async function handleEvent(ev: EventRow) {
  const { data: autos, error } = await db().from("automations").select(AUTO_COLS).eq("agency_id", ev.agency_id).eq("trigger", ev.type).eq("enabled", true);
  if (error) throw new Error(error.message);
  const matching = ((autos ?? []) as AutomationRow[]).filter((a) => triggerMatches(a, ev));
  if (!matching.length) return;

  const loaded = await buildContext(ev.agency_id, ev.subject_type, ev.subject_id, ev.payload);
  if (!loaded || loaded.suspended) return; // record deleted, or workspace suspended

  const limits = await limitsFor(loaded.plan);
  let used = limits.monthlyRuns === null ? 0 : await monthlyRunsUsed(ev.agency_id);
  for (const a of matching) {
    if (limits.monthlyRuns !== null && used >= limits.monthlyRuns) {
      await db().from("automation_runs").insert({ agency_id: a.agency_id, automation_id: a.id, event_id: ev.id, trigger: ev.type, subject: { type: ev.subject_type, id: ev.subject_id }, status: "skipped", error: "Monthly automation limit reached", finished_at: new Date().toISOString() });
      await notify(ev.agency_id, { kind: "automation", title: "Monthly automation limit reached", body: `Automations are paused until next month, or upgrade your plan for more runs (${limits.monthlyRuns} per month).`, link: "/dashboard/billing", key: `auto-limit:${new Date().toISOString().slice(0, 7)}` });
      continue;
    }
    const status = await runAutomation(a, ev, loaded);
    if (status && status !== "skipped") used++;
  }
}

/** Drains queued events. Safe to call concurrently (rows are claimed with SKIP LOCKED). */
export async function processPendingEvents(opts: { limit?: number; budgetMs?: number } = {}) {
  const started = Date.now();
  const budget = opts.budgetMs ?? 25_000;
  let processed = 0;
  while (Date.now() - started < budget) {
    const { data, error } = await db().rpc("claim_automation_events", { p_limit: opts.limit ?? 20 });
    if (error) {
      if (!/does not exist|schema cache/.test(error.message)) log.error("automations.claim_failed", { error: error.message });
      break;
    }
    const events = (data ?? []) as EventRow[];
    if (!events.length) break;
    for (const ev of events) {
      try {
        await handleEvent(ev);
        await db().from("automation_events").update({ status: "done", processed_at: new Date().toISOString(), error: null }).eq("id", ev.id);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "failed";
        const giveUp = ev.attempts >= 5;
        await db().from("automation_events").update({ status: giveUp ? "failed" : "pending", error: msg.slice(0, 500), available_at: new Date(Date.now() + 60_000 * 2 ** ev.attempts).toISOString() }).eq("id", ev.id);
        log.error("automations.event_failed", { event: ev.id, error: msg });
      }
      processed++;
    }
  }
  return processed;
}

/** Re-runs only the failed, retryable steps of runs whose retry time has come. */
export async function retryDueRuns(limit = 20) {
  const { data } = await db().from("automation_runs").select("id, agency_id, automation_id, trigger, subject, steps, attempts")
    .lte("next_retry_at", new Date().toISOString()).not("next_retry_at", "is", null).limit(limit);
  let retried = 0;
  for (const run of data ?? []) {
    const agencyId = run.agency_id as string;
    await db().from("automation_runs").update({ next_retry_at: null }).eq("id", run.id).eq("agency_id", agencyId); // claim
    const { data: a } = await db().from("automations").select(AUTO_COLS).eq("id", run.automation_id).eq("agency_id", agencyId).maybeSingle();
    const subj = run.subject as { type: "quote" | "customer" | "payment"; id: string; payload?: Record<string, unknown> };
    if (!a || !(a as AutomationRow).enabled || !subj?.id) continue;
    const loaded = await buildContext(agencyId, subj.type, subj.id, subj.payload ?? {});
    if (!loaded || loaded.suspended) continue;
    const actions = normalizeActions((a as AutomationRow).actions);
    const steps = (run.steps as Step[]).map((s) => ({ ...s }));
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i]!;
      if (s.status !== "failed" || !s.retryable) continue;
      const act = actions.find((x) => x.id === s.id);
      if (!act) continue;
      steps[i] = await runStep(act, loaded.ctx, agencyId, (a as AutomationRow).id, `${run.id}:r${run.attempts}`, run.trigger as string, loaded.plan);
    }
    await finishRun(a as AutomationRow, run.id as string, steps, (run.attempts as number) + 1);
    retried++;
  }
  return retried;
}

// ── Dry run ─────────────────────────────────────────────────────────
export interface PreviewStep { id: string; type: string; summary: string; ready: boolean; problem?: string }
export interface Preview { subjectLabel: string | null; matches: boolean; steps: PreviewStep[]; note?: string }

/**
 * Shows what an automation would do for the most recent matching record,
 * without sending anything.
 */
export async function previewAutomation(agencyId: string, plan: string, a: { trigger: TriggerId; trigger_config: Record<string, number>; conditions: Conditions; actions: WorkflowAction[] }): Promise<Preview> {
  const subject = TRIGGERS[a.trigger].subject;
  const table = subject === "quote" ? "quotes" : subject === "payment" ? "quote_payments" : "customers";
  let q = db().from(table).select("id").eq("agency_id", agencyId).order("created_at", { ascending: false }).limit(1);
  if (a.trigger === "quotation.accepted") q = q.eq("status", "accepted");
  if (a.trigger === "booking.confirmed") q = q.eq("booking_status", "confirmed");
  if (a.trigger === "quotation.expired") q = q.eq("status", "expired");
  if (a.trigger === "payment.received") q = q.eq("status", "paid");
  if (a.trigger === "payment.overdue") q = q.eq("status", "pending");
  const { data } = await q;
  const id = (data?.[0] as { id: string } | undefined)?.id;
  const policy = await loadPolicy();

  const steps = async (ctx: WorkflowContext): Promise<PreviewStep[]> => Promise.all(a.actions.map(async (act) => {
    const integration = actionIntegration(act.type, act.config);
    let problem: string | undefined;
    if (integration) {
      const def = getIntegration(integration)!;
      const access = integrationAccess(def, plan as PlanTier, policy);
      if (access !== "available") problem = access === "locked" ? `${def.name} isn't included in your plan.` : `${def.name} is unavailable.`;
      else {
        const conn = await getConnection(agencyId, integration);
        if (!conn) problem = `${def.name} isn't connected.`;
        else if (conn.status === "expired") problem = `${def.name} needs reconnecting.`;
      }
    }
    return { id: act.id, type: act.type, summary: describeStep(act, ctx), ready: !problem, problem };
  }));

  if (!id) {
    const empty: WorkflowContext = { agency: { name: "Your agency", email: "", phone: "" } };
    return { subjectLabel: null, matches: false, steps: await steps(empty), note: `No ${subject === "quote" ? "quotation" : subject} matches this trigger yet, so the preview uses empty values.` };
  }
  const loaded = await buildContext(agencyId, subject, id, a.trigger === "departure.upcoming" ? { days_until: a.trigger_config.days_before ?? 7 } : {});
  if (!loaded) return { subjectLabel: null, matches: false, steps: [], note: "Couldn't load a sample record." };
  return {
    subjectLabel: loaded.ctx.quote ? `${loaded.ctx.quote.reference} · ${loaded.ctx.quote.title}` : loaded.ctx.customer?.name ?? null,
    matches: evaluateConditions(a.conditions, loaded.ctx),
    steps: await steps(loaded.ctx),
  };
}
