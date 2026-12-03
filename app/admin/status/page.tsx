import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { Card } from "@/components/ui/card";
import { getSystemStatus, STATE_META } from "@/lib/system-status";
import { cn } from "@/lib/utils";
import { IncidentManager, type AdminIncident } from "./manager";

export const dynamic = "force-dynamic";

export default async function AdminStatus() {
  await requirePlatformAdmin();
  const [{ data, error }, status] = await Promise.all([
    createAdminClient().from("status_incidents").select("id, title, body, kind, status, impact, components, starts_at, resolved_at").order("starts_at", { ascending: false }).limit(100),
    getSystemStatus(),
  ]);
  return (
    <>
      <PageHeader title="System status" description="Live checks are automatic. Incidents and maintenance windows you post here appear in every customer's Support page." />
      <Card className="mb-6 overflow-hidden">
        <h2 className="border-b px-5 py-3 text-sm font-semibold">Live checks</h2>
        <ul className="grid divide-y sm:grid-cols-2 sm:divide-y-0">
          {status.map((s) => (
            <li key={s.key} className="flex items-center justify-between gap-3 border-b px-5 py-2.5 text-sm">
              <span><span className="block">{s.name}</span><span className="block text-xs text-muted-foreground">{s.detail}</span></span>
              <span className={cn("flex items-center gap-1.5 text-[13px] font-medium", STATE_META[s.state].tone)}><span className={cn("size-2 rounded-full", STATE_META[s.state].dot)} />{STATE_META[s.state].label}</span>
            </li>
          ))}
        </ul>
      </Card>
      {error ? <Card className="p-6 text-sm">Incidents need the latest database update (migration 20261205).</Card> : <IncidentManager incidents={(data ?? []) as AdminIncident[]} components={status.map((s) => s.name)} />}
    </>
  );
}
