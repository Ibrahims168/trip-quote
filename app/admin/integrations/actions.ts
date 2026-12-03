"use server";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { parsePolicy, type IntegrationPolicy } from "@/lib/integrations/policy";
import { POLICY_KEY } from "@/lib/integrations/server/policy";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Saves plan limits and per-integration availability. Unknown keys are dropped by parsePolicy. */
export async function saveIntegrationPolicy(input: unknown): Promise<Result<{ policy: IntegrationPolicy }>> {
  const admin = await requirePlatformAdmin();
  const policy = parsePolicy(input);
  const { error } = await createAdminClient().from("platform_settings").upsert({ key: POLICY_KEY, value: policy, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return { ok: false, error: "Couldn't save the policy." };
  log.info("admin.integration_policy_saved", { security: true, userId: admin.userId });
  revalidatePath("/admin/integrations");
  revalidatePath("/dashboard", "layout");
  return { ok: true, policy };
}
