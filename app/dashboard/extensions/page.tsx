import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getExtensions, serverCapabilities } from "@/lib/extensions/server";
import { resolveAi } from "@/lib/ai/config";
import { getIntegrationStates } from "@/lib/integrations/server/views";
import { limitsFor, monthlyRunsUsed } from "@/lib/integrations/server/policy";
import type { ApiKeyView, AutomationView, MemberRole, RunView } from "@/lib/integrations/types";
import { appUrl } from "@/lib/utils";
import { Marketplace, type Tab } from "./marketplace";

export const metadata: Metadata = { title: "Marketplace" };

const TABS: Tab[] = ["discover", "installed", "automations", "developer"];

export default async function ExtensionsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await requireAgency();
  const canManage = ctx.role === "owner" || ctx.role === "admin";
  const supabase = await createClient();

  const [{ map, ready, error }, sp, ai, { states: integrations, ready: intReady }, autos, runs, keys, limits, used] = await Promise.all([
    getExtensions(),
    searchParams,
    resolveAi(ctx.agency.id),
    getIntegrationStates(),
    supabase.from("automations").select("id, name, description, trigger, trigger_config, conditions, actions, enabled, run_count, last_run_at, last_status, updated_at").order("created_at", { ascending: true }),
    supabase.from("automation_runs").select("id, automation_id, trigger, subject, status, steps, error, attempts, next_retry_at, started_at").order("started_at", { ascending: false }).limit(40),
    canManage ? supabase.from("api_keys").select("id, name, prefix, scopes, last_used_at, expires_at, revoked_at, created_at").order("created_at", { ascending: false }) : Promise.resolve({ data: null }),
    limitsFor(ctx.plan.id),
    monthlyRunsUsed(ctx.agency.id).catch(() => 0),
  ]);

  // The proposal language lives on the agency; show the real value, not a stored copy.
  const ml = map["multi-language"];
  if (ml.on) ml.settings = { ...ml.settings, language: ctx.agency.quote_language };

  const automations = (autos.data ?? []) as AutomationView[];
  const tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "discover";

  return (
    <Marketplace
      states={map}
      plan={ctx.plan.id}
      canManage={canManage}
      ready={ready}
      loadError={error}
      server={{ openai: serverCapabilities().openai || ai.source !== null }}
      initialOpen={sp.e ?? null}
      initialTab={sp.run ? "automations" : tab}
      integrations={integrations}
      intReady={intReady && !autos.error}
      role={ctx.role as MemberRole}
      automations={automations}
      runs={(runs.data ?? []) as RunView[]}
      usage={{ limits, runsUsed: used, automations: automations.length }}
      apiKeys={(keys.data ?? null) as ApiKeyView[] | null}
      developerApi={limits.developerApi}
      baseUrl={appUrl()}
      initialIntegration={sp.i ?? null}
      flash={{ connected: sp.connected === "1", oauthError: sp.oauth_error ? sp.oauth_error.slice(0, 300) : null }}
      focusRun={sp.run && /^[0-9a-f-]{36}$/i.test(sp.run) ? sp.run : null}
    />
  );
}
