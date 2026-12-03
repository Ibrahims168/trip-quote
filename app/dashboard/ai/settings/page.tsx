import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { PageHeader } from "@/components/app/bits";
import { getAiStatus } from "@/lib/ai/status";
import { usageSummary } from "@/lib/ai/usage";
import { AiSettings } from "@/components/ai/ai-settings";

export const metadata: Metadata = { title: "AI settings" };

export default async function AiSettingsPage() {
  const ctx = await requireAgency();
  const [status, usage] = await Promise.all([getAiStatus(), usageSummary(ctx.agency.id)]);
  return (
    <div className="space-y-6">
      <PageHeader title="AI settings" description="Connect an AI provider, set limits and monitor usage for your workspace." />
      <AiSettings status={status!} usage={usage} />
    </div>
  );
}
