import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsForm } from "../admin-client";
import { integrations } from "@/lib/env";
import { isStripeTestMode } from "@/lib/stripe";

export default async function AdminSettings() {
  await requirePlatformAdmin();
  const { data } = await createAdminClient().from("platform_settings").select("key, value");
  const get = (k: string) => data?.find((r) => r.key === k)?.value;

  const checks = [
    ["Supabase service role", integrations.serviceRole()],
    [`Stripe${integrations.stripe() ? (isStripeTestMode() ? " (test mode)" : " (LIVE)") : ""}`, integrations.stripe()],
    ["Stripe webhook secret", integrations.stripeWebhook()],
    ["Resend email", integrations.resend()],
    ["OpenAI (AI itineraries)", integrations.openai()],
    ["Cron secret", Boolean(process.env.CRON_SECRET)],
  ] as const;

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 lg:grid-cols-2">
        <SettingsForm initial={{ signups_enabled: get("signups_enabled") !== false, announcement: String(get("announcement") ?? ""), support_email: String(get("support_email") ?? "") }} />
        <Card className="self-start">
          <CardHeader><CardTitle>Integrations</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {checks.map(([label, ok]) => (
                <li key={label} className="flex justify-between"><span>{label}</span><span className={ok ? "text-success" : "text-muted-foreground"}>{ok ? "Configured" : "Not set"}</span></li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
