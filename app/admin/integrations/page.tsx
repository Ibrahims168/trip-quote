import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { INTEGRATIONS } from "@/lib/integrations/catalog";
import { monthStart } from "@/lib/integrations/policy";
import { loadPolicy } from "@/lib/integrations/server/policy";
import { operatorReady } from "@/lib/integrations/server/oauth";
import { PolicyEditor } from "./editor";

export const dynamic = "force-dynamic";

export default async function AdminIntegrations() {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const [policy, conns, runs, failed] = await Promise.all([
    loadPolicy(),
    db.from("integration_connections").select("integration_id, status"),
    db.from("automation_runs").select("id", { count: "exact", head: true }).gte("started_at", monthStart()),
    db.from("automation_runs").select("id", { count: "exact", head: true }).gte("started_at", monthStart()).eq("status", "failed"),
  ]);
  const usage: Record<string, { total: number; failing: number }> = {};
  for (const c of conns.data ?? []) {
    const u = (usage[c.integration_id as string] ??= { total: 0, failing: 0 });
    u.total++;
    if (c.status !== "connected") u.failing++;
  }
  const ready = !conns.error;

  return (
    <>
      <PageHeader title="Integrations & automations" description="Control which integrations each plan can use and how many automations they can run." />
      {!ready && <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Apply the migration 20261209000000_integrations.sql to see usage and save changes.</p>}
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Active connections" value={(conns.data ?? []).length} />
        <Stat label="Automation runs this month" value={runs.count ?? 0} />
        <Stat label="Failed runs this month" value={failed.count ?? 0} />
      </div>
      <PolicyEditor
        initial={policy}
        rows={INTEGRATIONS.map((d) => ({
          id: d.id, name: d.name, vendor: d.vendor, brand: d.brand, defaultPlan: d.plan, availability: d.availability,
          oauth: d.connection.type === "oauth", operatorReady: d.connection.type === "oauth" ? operatorReady(d.connection.provider) : true,
          env: d.operatorEnv ?? [], usage: usage[d.id] ?? { total: 0, failing: 0 },
        }))}
      />
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString("en")}</p>
    </div>
  );
}
