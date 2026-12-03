/** Client-safe shapes passed from server components to the marketplace UI. */
import type { IntegrationId } from "./catalog";
import type { IntegrationAccess, PlanLimits } from "./policy";
import type { Conditions, TriggerId, WorkflowAction } from "./workflow";

export type MemberRole = "owner" | "admin" | "agent";

export interface ConnectionView {
  integration_id: IntegrationId;
  status: "connected" | "error" | "expired" | "disconnected";
  account_label: string | null;
  scopes: string[];
  /** Only non-sensitive keys; owner/admin-only keys are removed for agents. */
  config: Record<string, unknown>;
  allowed_roles: MemberRole[];
  last_sync_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  connected_at: string;
}

export interface IntegrationState {
  id: IntegrationId;
  access: IntegrationAccess;
  /** Minimum plan after admin overrides. */
  plan: "free" | "professional" | "business";
  /** OAuth app registered by the platform operator (always true for non-OAuth). */
  operatorReady: boolean;
  connection: ConnectionView | null;
}

export interface AutomationView {
  id: string;
  name: string;
  description: string | null;
  trigger: TriggerId;
  trigger_config: Record<string, number>;
  conditions: Conditions;
  actions: WorkflowAction[];
  enabled: boolean;
  run_count: number;
  last_run_at: string | null;
  last_status: string | null;
  updated_at: string;
}

export interface RunStepView { id: string; type: string; status: "success" | "failed" | "skipped"; detail: string; error?: string; link?: string | null; at: string }
export interface RunView {
  id: string;
  automation_id: string;
  trigger: TriggerId;
  subject: { type?: string; id?: string; label?: string };
  status: "running" | "success" | "partial" | "failed" | "skipped";
  steps: RunStepView[];
  error: string | null;
  attempts: number;
  next_retry_at: string | null;
  started_at: string;
}

export interface ActivityView {
  id: number;
  integration_id: string | null;
  automation_id: string | null;
  kind: string;
  level: "info" | "warn" | "error";
  message: string;
  created_at: string;
}

export interface ApiKeyView { id: string; name: string; prefix: string; scopes: string[]; last_used_at: string | null; expires_at: string | null; revoked_at: string | null; created_at: string }

export interface UsageView { limits: PlanLimits; runsUsed: number; automations: number }

/** What the inline panels on quotation/customer pages may offer this member. */
export interface InlineIntegrations {
  /** Connected, plan-allowed and permitted for this member's role. */
  available: IntegrationId[];
  whatsappTemplate: string;
  whatsappLanguage: string;
  deeplTarget: string;
  currencies: string[];
  weatherUnits: "celsius" | "fahrenheit";
  telegramBot: string | null;
  telegramTeamChats: number;
  spreadsheetUrl: string | null;
  ready: boolean;
}
