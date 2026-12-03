"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { BrandTile } from "@/components/integrations/brand";
import type { IntegrationPolicy, PlanLimits } from "@/lib/integrations/policy";
import type { IntegrationId } from "@/lib/integrations/catalog";
import type { PlanTier } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { Switch } from "@/app/dashboard/extensions/parts";
import { saveIntegrationPolicy } from "./actions";

interface Row {
  id: IntegrationId; name: string; vendor: string; brand: string; defaultPlan: PlanTier; availability: "live" | "coming_soon";
  oauth: boolean; operatorReady: boolean; env: string[]; usage: { total: number; failing: number };
}
const TIERS: PlanTier[] = ["free", "professional", "business"];
const TIER_LABEL: Record<PlanTier, string> = { free: "Free", professional: "Professional", business: "Business" };

export function PolicyEditor({ initial, rows }: { initial: IntegrationPolicy; rows: Row[] }) {
  const [policy, setPolicy] = useState(initial);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify(policy) !== JSON.stringify(initial);

  const setLimit = (tier: PlanTier, key: keyof PlanLimits, value: PlanLimits[keyof PlanLimits]) =>
    setPolicy((p) => ({ ...p, plans: { ...p.plans, [tier]: { ...p.plans[tier], [key]: value } } }));
  const setInt = (id: IntegrationId, patch: { enabled?: boolean; plan?: PlanTier }) =>
    setPolicy((p) => ({ ...p, integrations: { ...p.integrations, [id]: { ...p.integrations[id], ...patch } } }));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Plan limits</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 font-medium">Plan</th><th className="py-2 font-medium">Max automations</th><th className="py-2 font-medium">Runs per month</th><th className="py-2 font-medium">Developer API</th></tr></thead>
            <tbody className="divide-y">
              {TIERS.map((t) => (
                <tr key={t}>
                  <td className="py-3 font-medium">{TIER_LABEL[t]}</td>
                  <td className="py-3"><LimitInput value={policy.plans[t].maxAutomations} onChange={(v) => setLimit(t, "maxAutomations", v)} label={`${TIER_LABEL[t]} max automations`} /></td>
                  <td className="py-3"><LimitInput value={policy.plans[t].monthlyRuns} onChange={(v) => setLimit(t, "monthlyRuns", v)} label={`${TIER_LABEL[t]} runs per month`} /></td>
                  <td className="py-3"><Switch checked={policy.plans[t].developerApi} onChange={(v) => setLimit(t, "developerApi", v)} label={`${TIER_LABEL[t]} developer API`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-muted-foreground">Leave a limit empty for unlimited. Limits apply immediately; runs over the limit are skipped and the workspace is notified once a month.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Integrations</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 font-medium">Integration</th><th className="py-2 font-medium">Platform setup</th><th className="py-2 font-medium">Connected</th><th className="py-2 font-medium">Minimum plan</th><th className="py-2 font-medium">Available</th></tr></thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const o = policy.integrations[r.id] ?? {};
                return (
                  <tr key={r.id} className={cn(r.availability === "coming_soon" && "opacity-60")}>
                    <td className="py-3"><div className="flex items-center gap-2.5"><BrandTile brand={r.brand} size="sm" /><div><p className="font-medium">{r.name}</p><p className="text-[12px] text-muted-foreground">{r.vendor}</p></div></div></td>
                    <td className="py-3 text-[12.5px]">
                      {r.availability === "coming_soon" ? <span className="text-muted-foreground">Coming soon</span>
                        : !r.oauth ? <span className="text-muted-foreground">Workspace credentials</span>
                        : r.operatorReady ? <span className="text-success">OAuth app configured</span>
                        : <span className="text-amber-700 dark:text-amber-400" title={r.env.join(", ")}>Needs {r.env.join(" + ")}</span>}
                    </td>
                    <td className="py-3 tabular-nums">{r.usage.total}{r.usage.failing > 0 && <span className="ms-1 text-[12px] text-danger">({r.usage.failing} failing)</span>}</td>
                    <td className="py-3">
                      <Select aria-label={`${r.name} minimum plan`} value={o.plan ?? r.defaultPlan} onChange={(e) => setInt(r.id, { plan: e.target.value as PlanTier })} className="h-8 max-w-[160px] text-[13px]" disabled={r.availability === "coming_soon"}>
                        {TIERS.map((t) => <option key={t} value={t}>{TIER_LABEL[t]}{t === r.defaultPlan ? " (default)" : ""}</option>)}
                      </Select>
                    </td>
                    <td className="py-3"><Switch checked={o.enabled !== false} onChange={(v) => setInt(r.id, { enabled: v })} disabled={r.availability === "coming_soon"} label={`${r.name} available`} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-muted-foreground">Turning an integration off hides it from every workspace and stops its automation steps. Existing connections are kept so it can be turned back on.</p>
        </CardContent>
      </Card>

      <div className="sticky bottom-4 flex justify-end">
        <div className="flex items-center gap-2 rounded-xl border bg-card/95 p-2 shadow-lg backdrop-blur">
          {dirty && <Button variant="ghost" size="sm" onClick={() => setPolicy(initial)}>Discard</Button>}
          <Button size="sm" disabled={!dirty} loading={pending} onClick={() => start(async () => {
            const r = await saveIntegrationPolicy(policy);
            if (!r.ok) return void toast.error(r.error);
            setPolicy(r.policy);
            toast.success("Policy saved");
          })}>Save changes</Button>
        </div>
      </div>
    </div>
  );
}

function LimitInput({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  return (
    <input type="number" min={0} aria-label={label} value={value ?? ""} placeholder="Unlimited"
      onChange={(e) => onChange(e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))))}
      className="h-8 w-32 rounded-md border bg-card px-2.5 text-[13px] tabular-nums outline-none focus:border-ring/60 focus:ring-[3px] focus:ring-ring/15" />
  );
}
