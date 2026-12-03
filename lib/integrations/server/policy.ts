import "server-only";
import { cache } from "react";
import type { PlanTier } from "@/lib/plans";
import { monthStart, parsePolicy, type IntegrationPolicy } from "../policy";
import { db } from "./connections";

export const POLICY_KEY = "integration_policy";

/** Platform-wide policy (defaults + admin overrides). Cached per request. */
export const loadPolicy = cache(async (): Promise<IntegrationPolicy> => {
  try {
    const { data } = await db().from("platform_settings").select("value").eq("key", POLICY_KEY).maybeSingle();
    return parsePolicy(data?.value);
  } catch {
    return parsePolicy(null);
  }
});

/** Runs counted against the monthly allowance (skipped runs don't count). */
export async function monthlyRunsUsed(agencyId: string): Promise<number> {
  const { count } = await db().from("automation_runs").select("id", { count: "exact", head: true })
    .eq("agency_id", agencyId).gte("started_at", monthStart()).in("status", ["success", "partial", "failed", "running"]);
  return count ?? 0;
}

export async function limitsFor(plan: string) {
  const policy = await loadPolicy();
  return policy.plans[(plan in policy.plans ? plan : "free") as PlanTier];
}
