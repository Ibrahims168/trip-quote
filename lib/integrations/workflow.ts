/**
 * Automation building blocks: triggers, conditions, actions, variables,
 * validation and templates. Pure and client-safe — the visual builder,
 * the server engine and the tests all share this file.
 */
import { z } from "zod";
import type { IntegrationId } from "./catalog";

// ── Triggers ────────────────────────────────────────────────────────
export const TRIGGER_IDS = [
  "quotation.created", "quotation.accepted", "booking.confirmed", "payment.received",
  "payment.overdue", "customer.added", "departure.upcoming", "quotation.expired",
] as const;
export type TriggerId = (typeof TRIGGER_IDS)[number];
export type Subject = "quote" | "customer" | "payment";

export interface TriggerDef {
  id: TriggerId;
  label: string;
  description: string;
  subject: Subject;
  /** Optional trigger setting (only "days before" for departures). */
  config?: { key: "days_before"; label: string; min: number; max: number; default: number; suffix: string };
}

export const TRIGGERS: Record<TriggerId, TriggerDef> = {
  "quotation.created": { id: "quotation.created", label: "Quotation created", description: "A new quotation is saved for the first time.", subject: "quote" },
  "quotation.accepted": { id: "quotation.accepted", label: "Quotation accepted", description: "The client accepts on the proposal page, or you mark it accepted.", subject: "quote" },
  "booking.confirmed": { id: "booking.confirmed", label: "Booking confirmed", description: "You confirm the booking on an accepted quotation.", subject: "quote" },
  "payment.received": { id: "payment.received", label: "Payment received", description: "A scheduled payment is marked paid, by you or by a verified Stripe webhook.", subject: "payment" },
  "payment.overdue": { id: "payment.overdue", label: "Payment overdue", description: "A scheduled payment passes its due date unpaid. Checked daily.", subject: "payment" },
  "customer.added": { id: "customer.added", label: "Customer added", description: "A customer is created, imported or added through the API.", subject: "customer" },
  "departure.upcoming": { id: "departure.upcoming", label: "Upcoming departure", description: "A booked or accepted trip is about to start. Checked daily.", subject: "quote", config: { key: "days_before", label: "Days before departure", min: 0, max: 60, default: 7, suffix: "days" } },
  "quotation.expired": { id: "quotation.expired", label: "Quotation expired", description: "A sent quotation passes its valid-until date without a reply.", subject: "quote" },
};

// ── Context & variables ─────────────────────────────────────────────
/** Data available to conditions and message templates. Never includes supplier costs. */
export interface WorkflowContext {
  agency: { name: string; email: string; phone: string };
  quote?: {
    id: string; reference: string; title: string; destination: string; status: string;
    total: number; currency: string; start_date: string; end_date: string; travelers: number;
    valid_until: string; link: string; booking_reference: string; tags: string[];
  };
  customer?: { id: string; name: string; first_name: string; email: string; phone: string; country: string; tags: string[] };
  payment?: { id: string; label: string; amount: number; currency: string; due_date: string; status: string; days_overdue: number };
  days_until?: number;
}

export interface VariableDef { key: string; label: string; subjects: Subject[] | "all" }
export const VARIABLES: VariableDef[] = [
  { key: "customer.first_name", label: "Customer first name", subjects: "all" },
  { key: "customer.name", label: "Customer full name", subjects: "all" },
  { key: "customer.email", label: "Customer email", subjects: "all" },
  { key: "customer.phone", label: "Customer phone", subjects: "all" },
  { key: "customer.country", label: "Customer country", subjects: "all" },
  { key: "quote.reference", label: "Quotation reference", subjects: ["quote", "payment"] },
  { key: "quote.title", label: "Trip title", subjects: ["quote", "payment"] },
  { key: "quote.destination", label: "Destination", subjects: ["quote", "payment"] },
  { key: "quote.total", label: "Quotation total", subjects: ["quote", "payment"] },
  { key: "quote.start_date", label: "Departure date", subjects: ["quote", "payment"] },
  { key: "quote.end_date", label: "Return date", subjects: ["quote", "payment"] },
  { key: "quote.link", label: "Proposal link", subjects: ["quote", "payment"] },
  { key: "quote.booking_reference", label: "Booking reference", subjects: ["quote", "payment"] },
  { key: "payment.label", label: "Payment name", subjects: ["payment"] },
  { key: "payment.amount", label: "Payment amount", subjects: ["payment"] },
  { key: "payment.due_date", label: "Payment due date", subjects: ["payment"] },
  { key: "days_until", label: "Days until departure", subjects: ["quote"] },
  { key: "agency.name", label: "Your agency name", subjects: "all" },
];
export const variablesFor = (trigger: TriggerId) => {
  const s = TRIGGERS[trigger].subject;
  return VARIABLES.filter((v) => v.subjects === "all" || v.subjects.includes(s)).filter((v) => v.key !== "days_until" || trigger === "departure.upcoming");
};

const fmtMoney = (n: number, cur: string) => {
  try { return new Intl.NumberFormat("en", { style: "currency", currency: cur, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n); } catch { return `${n} ${cur}`; }
};
const fmtDate = (iso: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};

/** Raw value of a dotted path in the context. */
export function readPath(ctx: WorkflowContext, path: string): unknown {
  let cur: unknown = ctx;
  for (const part of path.split(".")) {
    if (cur === null || cur === undefined || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Display value used in messages: money and dates are formatted. */
function displayValue(ctx: WorkflowContext, key: string): string {
  const v = readPath(ctx, key);
  if (v === undefined || v === null) return "";
  if (key === "quote.total" && ctx.quote) return fmtMoney(ctx.quote.total, ctx.quote.currency);
  if (key === "payment.amount" && ctx.payment) return fmtMoney(ctx.payment.amount, ctx.payment.currency);
  if (/date$/.test(key) && typeof v === "string") return v ? fmtDate(v) : "";
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

/** Fills {path} placeholders. Unknown placeholders are left untouched so typos are visible. */
export function renderTemplate(tpl: string, ctx: WorkflowContext): string {
  const known = new Set(VARIABLES.map((v) => v.key));
  return tpl.replace(/\{([a-z_]+(?:\.[a-z_]+)?)\}/g, (m, key: string) => (known.has(key) ? displayValue(ctx, key) : m));
}

/** Placeholders in a template that aren't valid for the trigger. */
export function unknownVariables(tpl: string, trigger: TriggerId): string[] {
  const allowed = new Set(variablesFor(trigger).map((v) => v.key));
  return [...tpl.matchAll(/\{([a-z_]+(?:\.[a-z_]+)?)\}/g)].map((m) => m[1]!).filter((k) => !allowed.has(k));
}

// ── Conditions ──────────────────────────────────────────────────────
export type FieldType = "number" | "text" | "list";
export interface ConditionField { key: string; label: string; type: FieldType; subjects: Subject[] | "all"; triggers?: TriggerId[] }
export const CONDITION_FIELDS: ConditionField[] = [
  { key: "quote.total", label: "Quotation total", type: "number", subjects: ["quote", "payment"] },
  { key: "quote.destination", label: "Destination", type: "text", subjects: ["quote", "payment"] },
  { key: "quote.currency", label: "Currency", type: "text", subjects: ["quote", "payment"] },
  { key: "quote.travelers", label: "Number of travelers", type: "number", subjects: ["quote", "payment"] },
  { key: "quote.tags", label: "Quotation tags", type: "list", subjects: ["quote", "payment"] },
  { key: "customer.country", label: "Customer country", type: "text", subjects: "all" },
  { key: "customer.email", label: "Customer email", type: "text", subjects: "all" },
  { key: "customer.phone", label: "Customer phone", type: "text", subjects: "all" },
  { key: "customer.tags", label: "Customer tags", type: "list", subjects: "all" },
  { key: "payment.amount", label: "Payment amount", type: "number", subjects: ["payment"] },
  { key: "payment.days_overdue", label: "Days overdue", type: "number", subjects: ["payment"], triggers: ["payment.overdue"] },
];
export const fieldsFor = (trigger: TriggerId) => {
  const s = TRIGGERS[trigger].subject;
  return CONDITION_FIELDS.filter((f) => (f.subjects === "all" || f.subjects.includes(s)) && (!f.triggers || f.triggers.includes(trigger)));
};

export const OPERATORS = ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "not_contains", "is_set", "is_empty"] as const;
export type Operator = (typeof OPERATORS)[number];
export const OPERATOR_LABELS: Record<Operator, string> = {
  eq: "is", neq: "is not", gt: "is greater than", gte: "is at least", lt: "is less than", lte: "is at most",
  contains: "contains", not_contains: "doesn't contain", is_set: "is filled in", is_empty: "is empty",
};
export const OPERATORS_BY_TYPE: Record<FieldType, Operator[]> = {
  number: ["gt", "gte", "lt", "lte", "eq", "neq"],
  text: ["eq", "neq", "contains", "not_contains", "is_set", "is_empty"],
  list: ["contains", "not_contains", "is_empty", "is_set"],
};
export const operatorNeedsValue = (op: Operator) => op !== "is_set" && op !== "is_empty";

export interface ConditionRule { field: string; op: Operator; value?: string | number }
export interface Conditions { match: "all" | "any"; rules: ConditionRule[] }

export function evaluateRule(rule: ConditionRule, ctx: WorkflowContext): boolean {
  const field = CONDITION_FIELDS.find((f) => f.key === rule.field);
  if (!field) return false;
  const raw = readPath(ctx, rule.field);
  const empty = raw === undefined || raw === null || raw === "" || (Array.isArray(raw) && raw.length === 0);
  if (rule.op === "is_set") return !empty;
  if (rule.op === "is_empty") return empty;

  if (field.type === "number") {
    const a = Number(raw);
    const b = Number(rule.value);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    switch (rule.op) {
      case "eq": return a === b;
      case "neq": return a !== b;
      case "gt": return a > b;
      case "gte": return a >= b;
      case "lt": return a < b;
      case "lte": return a <= b;
      default: return false;
    }
  }
  const needle = String(rule.value ?? "").trim().toLowerCase();
  if (field.type === "list") {
    const list = (Array.isArray(raw) ? raw : []).map((x) => String(x).toLowerCase());
    if (rule.op === "contains") return list.includes(needle);
    if (rule.op === "not_contains") return !list.includes(needle);
    return false;
  }
  const hay = String(raw ?? "").trim().toLowerCase();
  switch (rule.op) {
    case "eq": return hay === needle;
    case "neq": return hay !== needle;
    case "contains": return needle !== "" && hay.includes(needle);
    case "not_contains": return needle === "" || !hay.includes(needle);
    default: return false;
  }
}

export function evaluateConditions(c: Conditions, ctx: WorkflowContext): boolean {
  if (!c.rules.length) return true;
  return c.match === "all" ? c.rules.every((r) => evaluateRule(r, ctx)) : c.rules.some((r) => evaluateRule(r, ctx));
}

// ── Actions ─────────────────────────────────────────────────────────
export const ACTION_TYPES = [
  "notify_team", "create_follow_up", "send_email", "send_whatsapp", "send_telegram",
  "create_calendar_event", "append_sheet_row", "save_to_drive", "send_webhook",
] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export type ActionField =
  | { key: string; label: string; type: "text" | "textarea"; default: string; maxLength: number; variables?: boolean; placeholder?: string; hint?: string; optional?: boolean }
  | { key: string; label: string; type: "select"; default: string; options: { value: string; label: string; requires?: IntegrationId }[]; hint?: string }
  | { key: string; label: string; type: "number"; default: number; min: number; max: number; suffix?: string; hint?: string };

export interface ActionDef {
  type: ActionType;
  label: string;
  description: string;
  /** Integrations that can perform it; at least one must be connected. Empty = built in. */
  integrations: IntegrationId[];
  /** Which integration a given config selects (for multi-provider actions). */
  providerKey?: string;
  fields: ActionField[];
  /** Subjects the action makes sense for. */
  subjects?: Subject[];
}

export const ACTIONS: Record<ActionType, ActionDef> = {
  notify_team: {
    type: "notify_team",
    label: "Notify the team",
    description: "In-app notification for everyone in the workspace.",
    integrations: [],
    fields: [
      { key: "title", label: "Title", type: "text", default: "{quote.title}: update", maxLength: 160, variables: true },
      { key: "message", label: "Message", type: "textarea", default: "", maxLength: 600, variables: true, optional: true },
    ],
  },
  create_follow_up: {
    type: "create_follow_up",
    label: "Create a follow-up",
    description: "Adds a reminder to the customer or quotation.",
    integrations: [],
    fields: [
      { key: "days", label: "Due in", type: "number", default: 2, min: 0, max: 90, suffix: "days" },
      { key: "note", label: "Note", type: "textarea", default: "", maxLength: 600, variables: true, optional: true },
    ],
  },
  send_email: {
    type: "send_email",
    label: "Send an email",
    description: "From your Gmail or Outlook address.",
    integrations: ["gmail", "microsoft-outlook"],
    providerKey: "provider",
    fields: [
      { key: "provider", label: "Send with", type: "select", default: "gmail", options: [{ value: "gmail", label: "Gmail", requires: "gmail" }, { value: "microsoft-outlook", label: "Outlook", requires: "microsoft-outlook" }] },
      { key: "to", label: "To", type: "select", default: "customer", options: [{ value: "customer", label: "The customer" }, { value: "agency", label: "Your agency email" }] },
      { key: "subject", label: "Subject", type: "text", default: "{quote.title}", maxLength: 200, variables: true },
      { key: "body", label: "Message", type: "textarea", default: "Hi {customer.first_name},\n\n…\n\n{agency.name}", maxLength: 4000, variables: true },
    ],
  },
  send_whatsapp: {
    type: "send_whatsapp",
    label: "Send a WhatsApp template",
    description: "Approved template from your business number. Only to customers who opted in.",
    integrations: ["whatsapp-business"],
    fields: [
      { key: "template", label: "Template name", type: "text", default: "", maxLength: 120, placeholder: "payment_reminder", hint: "Exactly as approved in WhatsApp Manager." },
      { key: "language", label: "Language code", type: "text", default: "en", maxLength: 10 },
      { key: "params", label: "Template variables", type: "textarea", default: "{customer.first_name}", maxLength: 1000, variables: true, optional: true, hint: "One per line, in the order of {{1}}, {{2}}… in your template." },
    ],
  },
  send_telegram: {
    type: "send_telegram",
    label: "Send a Telegram message",
    description: "To your linked team chat, or to a customer who linked Telegram.",
    integrations: ["telegram"],
    fields: [
      { key: "to", label: "Send to", type: "select", default: "team", options: [{ value: "team", label: "Linked team chats" }, { value: "customer", label: "The customer (if linked)" }] },
      { key: "message", label: "Message", type: "textarea", default: "{quote.title}: {customer.name}", maxLength: 3000, variables: true },
    ],
  },
  create_calendar_event: {
    type: "create_calendar_event",
    label: "Create a calendar event",
    description: "In Google Calendar or Outlook.",
    integrations: ["google-calendar", "microsoft-outlook"],
    providerKey: "provider",
    fields: [
      { key: "provider", label: "Calendar", type: "select", default: "google-calendar", options: [{ value: "google-calendar", label: "Google Calendar", requires: "google-calendar" }, { value: "microsoft-outlook", label: "Outlook", requires: "microsoft-outlook" }] },
      { key: "when", label: "Event date", type: "select", default: "trip", options: [{ value: "trip", label: "The whole trip (departure to return)" }, { value: "departure", label: "Departure day" }, { value: "return", label: "Return day" }, { value: "payment_due", label: "Payment due date" }] },
      { key: "title", label: "Event title", type: "text", default: "{quote.title} · {customer.name}", maxLength: 200, variables: true },
    ],
  },
  append_sheet_row: {
    type: "append_sheet_row",
    label: "Add a row to Google Sheets",
    description: "Logs the quotation, payment or customer in your TripQuote spreadsheet.",
    integrations: ["google-sheets"],
    fields: [],
  },
  save_to_drive: {
    type: "save_to_drive",
    label: "Save quotation to Google Drive",
    description: "Exports the client-facing quotation as a Google Doc.",
    integrations: ["google-drive"],
    fields: [],
    subjects: ["quote", "payment"],
  },
  send_webhook: {
    type: "send_webhook",
    label: "Send to Zapier or Make",
    description: "Posts a signed event your Zap or scenario can use.",
    integrations: ["zapier", "make"],
    providerKey: "target",
    fields: [{ key: "target", label: "Send to", type: "select", default: "zapier", options: [{ value: "zapier", label: "Zapier", requires: "zapier" }, { value: "make", label: "Make", requires: "make" }] }],
  },
};

export const actionsFor = (trigger: TriggerId) => {
  const s = TRIGGERS[trigger].subject;
  return Object.values(ACTIONS).filter((a) => !a.subjects || a.subjects.includes(s));
};

/** The integration a configured action will use (null for built-in actions). */
export function actionIntegration(type: ActionType, config: Record<string, unknown>): IntegrationId | null {
  const def = ACTIONS[type];
  if (!def.integrations.length) return null;
  if (def.providerKey) {
    const v = String(config[def.providerKey] ?? "");
    return (def.integrations as string[]).includes(v) ? (v as IntegrationId) : def.integrations[0]!;
  }
  return def.integrations[0]!;
}

export interface WorkflowAction { id: string; type: ActionType; config: Record<string, string | number> }

export function defaultActionConfig(type: ActionType): Record<string, string | number> {
  return Object.fromEntries(ACTIONS[type].fields.map((f) => [f.key, f.default]));
}

/** Keeps only known keys and clamps values for an action's config. */
export function sanitizeActionConfig(type: ActionType, raw: unknown): Record<string, string | number> {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, string | number> = {};
  for (const f of ACTIONS[type].fields) {
    const v = src[f.key];
    if (f.type === "number") {
      const n = typeof v === "number" ? v : Number(v);
      out[f.key] = Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, Math.round(n))) : f.default;
    } else if (f.type === "select") {
      out[f.key] = typeof v === "string" && f.options.some((o) => o.value === v) ? v : f.default;
    } else {
      out[f.key] = typeof v === "string" ? v.slice(0, f.maxLength) : f.default;
    }
  }
  return out;
}

// ── Validation ──────────────────────────────────────────────────────
const ruleSchema = z.object({
  field: z.string().max(60),
  op: z.enum(OPERATORS),
  value: z.union([z.string().max(200), z.number()]).optional(),
});
const actionSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{4,40}$/),
  type: z.enum(ACTION_TYPES),
  config: z.record(z.string(), z.unknown()).default({}),
});
export const automationInputSchema = z.object({
  id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1, "Give the automation a name.").max(120),
  description: z.string().trim().max(500).optional().default(""),
  trigger: z.enum(TRIGGER_IDS),
  trigger_config: z.record(z.string(), z.unknown()).default({}),
  conditions: z.object({ match: z.enum(["all", "any"]), rules: z.array(ruleSchema).max(10) }).default({ match: "all", rules: [] }),
  actions: z.array(actionSchema).min(1, "Add at least one action.").max(10, "An automation can have up to 10 actions."),
  enabled: z.boolean().default(false),
  template_id: z.string().max(64).nullable().optional(),
});
export type AutomationInput = z.input<typeof automationInputSchema>;

export interface CleanAutomation {
  name: string;
  description: string;
  trigger: TriggerId;
  trigger_config: Record<string, number>;
  conditions: Conditions;
  actions: WorkflowAction[];
  enabled: boolean;
  template_id: string | null;
}

/** Full validation + normalisation. Returns a clean definition or the first problem found. */
export function validateAutomation(input: unknown): { ok: true; value: CleanAutomation } | { ok: false; error: string } {
  const p = automationInputSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the automation and try again." };
  const a = p.data;
  const trig = TRIGGERS[a.trigger];

  const trigger_config: Record<string, number> = {};
  if (trig.config) {
    const n = Number(a.trigger_config[trig.config.key]);
    trigger_config[trig.config.key] = Number.isFinite(n) ? Math.min(trig.config.max, Math.max(trig.config.min, Math.round(n))) : trig.config.default;
  }

  const fields = fieldsFor(a.trigger);
  const rules: ConditionRule[] = [];
  for (const r of a.conditions.rules) {
    const f = fields.find((x) => x.key === r.field);
    if (!f) return { ok: false, error: "A condition uses a field that isn't available for this trigger." };
    if (!OPERATORS_BY_TYPE[f.type].includes(r.op)) return { ok: false, error: `“${OPERATOR_LABELS[r.op]}” can't be used with ${f.label}.` };
    if (operatorNeedsValue(r.op)) {
      if (r.value === undefined || String(r.value).trim() === "") return { ok: false, error: `Enter a value for the “${f.label}” condition.` };
      if (f.type === "number" && !Number.isFinite(Number(r.value))) return { ok: false, error: `${f.label} needs a number.` };
      rules.push({ field: r.field, op: r.op, value: f.type === "number" ? Number(r.value) : String(r.value).trim() });
    } else {
      rules.push({ field: r.field, op: r.op });
    }
  }

  const allowedActions = new Set(actionsFor(a.trigger).map((x) => x.type));
  const actions: WorkflowAction[] = [];
  const ids = new Set<string>();
  for (const act of a.actions) {
    if (!allowedActions.has(act.type)) return { ok: false, error: `“${ACTIONS[act.type].label}” isn't available for “${trig.label}”.` };
    if (ids.has(act.id)) return { ok: false, error: "Duplicate step." };
    ids.add(act.id);
    const config = sanitizeActionConfig(act.type, act.config);
    for (const f of ACTIONS[act.type].fields) {
      if ((f.type === "text" || f.type === "textarea") && !f.optional && !String(config[f.key]).trim()) {
        return { ok: false, error: `${ACTIONS[act.type].label}: fill in “${f.label}”.` };
      }
      if ((f.type === "text" || f.type === "textarea") && f.variables) {
        const bad = unknownVariables(String(config[f.key]), a.trigger);
        if (bad.length) return { ok: false, error: `${ACTIONS[act.type].label}: {${bad[0]}} isn't available for “${trig.label}”.` };
      }
    }
    if (act.type === "send_whatsapp" && !/^[a-z0-9_]{1,120}$/.test(String(config.template))) {
      return { ok: false, error: "WhatsApp template names use lowercase letters, numbers and underscores." };
    }
    actions.push({ id: act.id, type: act.type, config });
  }

  return {
    ok: true,
    value: {
      name: a.name,
      description: a.description ?? "",
      trigger: a.trigger,
      trigger_config,
      conditions: { match: a.conditions.match, rules },
      actions,
      enabled: a.enabled,
      template_id: a.template_id ?? null,
    },
  };
}

/** Integrations an automation needs connected, de-duplicated. */
export function requiredIntegrations(actions: WorkflowAction[]): IntegrationId[] {
  return [...new Set(actions.map((a) => actionIntegration(a.type, a.config)).filter((x): x is IntegrationId => x !== null))];
}

// ── Templates ───────────────────────────────────────────────────────
export interface AutomationTemplate {
  id: string;
  name: string;
  description: string;
  trigger: TriggerId;
  trigger_config?: Record<string, number>;
  conditions?: Conditions;
  actions: { type: ActionType; config?: Record<string, string | number> }[];
}

export const TEMPLATES: AutomationTemplate[] = [
  {
    id: "booking-calendar",
    name: "Booked trips on the calendar",
    description: "When a booking is confirmed, add the trip to Google Calendar and tell the team.",
    trigger: "booking.confirmed",
    actions: [
      { type: "create_calendar_event", config: { provider: "google-calendar", when: "trip", title: "✈ {quote.title} · {customer.name}" } },
      { type: "notify_team", config: { title: "Booking confirmed: {quote.title}", message: "{customer.name} · {quote.total} · ref {quote.booking_reference}" } },
    ],
  },
  {
    id: "accepted-alert",
    name: "Instant alert on acceptance",
    description: "Telegram ping to the team and a follow-up to collect the deposit.",
    trigger: "quotation.accepted",
    actions: [
      { type: "send_telegram", config: { to: "team", message: "🎉 {customer.name} accepted “{quote.title}” ({quote.total})" } },
      { type: "create_follow_up", config: { days: 1, note: "Collect the deposit for {quote.title}" } },
    ],
  },
  {
    id: "overdue-reminder",
    name: "Overdue payment reminder",
    description: "WhatsApp reminder to the client plus a follow-up task for you.",
    trigger: "payment.overdue",
    actions: [
      { type: "send_whatsapp", config: { template: "payment_reminder", language: "en", params: "{customer.first_name}\n{payment.amount}\n{payment.due_date}" } },
      { type: "create_follow_up", config: { days: 0, note: "Call {customer.name} about {payment.label} ({payment.amount})" } },
    ],
  },
  {
    id: "payment-thanks",
    name: "Thank clients for payments",
    description: "Email a thank-you from Gmail and log the payment in Google Sheets.",
    trigger: "payment.received",
    actions: [
      { type: "send_email", config: { provider: "gmail", to: "customer", subject: "Payment received: {quote.title}", body: "Hi {customer.first_name},\n\nThank you, we've received your payment of {payment.amount} for {quote.title}.\n\nWarm regards,\n{agency.name}" } },
      { type: "append_sheet_row" },
    ],
  },
  {
    id: "departure-countdown",
    name: "Pre-departure message",
    description: "Three days before departure, message the client on Telegram and remind the team.",
    trigger: "departure.upcoming",
    trigger_config: { days_before: 3 },
    actions: [
      { type: "send_telegram", config: { to: "customer", message: "Hi {customer.first_name}! {days_until} days to go until {quote.title}. Let us know if you need anything before you leave. {agency.name}" } },
      { type: "notify_team", config: { title: "Departing in {days_until} days: {quote.title}", message: "{customer.name}" } },
    ],
  },
  {
    id: "new-customer-sheet",
    name: "New customers to Sheets",
    description: "Keep a spreadsheet of every new customer.",
    trigger: "customer.added",
    actions: [{ type: "append_sheet_row" }],
  },
  {
    id: "expired-follow-up",
    name: "Revive expired quotations",
    description: "When a quotation expires, create a follow-up to check in.",
    trigger: "quotation.expired",
    actions: [{ type: "create_follow_up", config: { days: 0, note: "“{quote.title}” expired without a reply. Check in with {customer.first_name}?" } }],
  },
  {
    id: "accepted-archive",
    name: "Archive accepted proposals",
    description: "Save every accepted quotation to Google Drive and send the event to Zapier.",
    trigger: "quotation.accepted",
    actions: [{ type: "save_to_drive" }, { type: "send_webhook", config: { target: "zapier" } }],
  },
];

/** Builds a fresh draft from a template (new step ids every time). */
export function draftFromTemplate(t: AutomationTemplate, newId: () => string) {
  return {
    name: t.name,
    description: t.description,
    trigger: t.trigger,
    trigger_config: t.trigger_config ?? {},
    conditions: t.conditions ?? { match: "all" as const, rules: [] },
    actions: t.actions.map((a) => ({ id: newId(), type: a.type, config: { ...defaultActionConfig(a.type), ...(a.config ?? {}) } })),
    template_id: t.id,
  };
}

export const newStepId = () => `s-${Math.random().toString(36).slice(2, 10)}`;
