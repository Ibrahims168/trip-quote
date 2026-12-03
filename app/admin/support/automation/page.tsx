import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { AutomationEditor } from "./editor";

export const dynamic = "force-dynamic";

export default async function SupportAutomation() {
  await requirePlatformAdmin();
  const { data } = await createAdminClient().from("platform_settings").select("key, value").in("key", ["support_rules", "support_templates"]);
  const get = (k: string) => { const v = data?.find((r) => r.key === k)?.value; return Array.isArray(v) ? v : []; };
  return (
    <>
      <Link href="/admin/support" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Inbox</Link>
      <PageHeader title="Support automation" description="Keyword rules suggest a category and priority while customers write (they can change them). Saved replies speed up answers. Nothing here resolves tickets automatically." />
      <AutomationEditor initialRules={get("support_rules") as never} initialTemplates={get("support_templates") as never} />
      <div className="mt-6 rounded-xl border bg-card p-5 text-sm">
        <h2 className="mb-2 font-semibold">Always-on automations</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Every new request gets a reference (TQ-…) and a confirmation email.</li>
          <li>Public replies email the customer and add an in-app notification; internal notes never do.</li>
          <li>A customer reply reopens a resolved or awaiting ticket and marks it unread for the team.</li>
          <li>Resolving a ticket emails a short satisfaction survey (1–5 stars).</li>
        </ul>
      </div>
    </>
  );
}
