import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { integrations } from "@/lib/env";
import { getSystemStatus } from "@/lib/system-status";
import type { ArticleLite, SupportRule } from "@/lib/support";
import { SupportCenter, type TicketRow, type Incident } from "./support-center";

export const metadata: Metadata = { title: "Help & support" };
export const dynamic = "force-dynamic";

export default async function SupportPage() {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const [{ data: articles, error }, { data: tickets }, { data: rules }, { data: quotes }, { data: incidents }, status] = await Promise.all([
    supabase.from("help_articles").select("id, slug, title, summary, category, body, updated_at, sort").eq("published", true).order("sort").limit(300),
    supabase.from("support_tickets").select("id, reference, subject, category, status, priority, created_at, last_message_at, customer_unread").order("last_message_at", { ascending: false, nullsFirst: false }).limit(300),
    supabase.from("platform_settings").select("value").eq("key", "support_rules").maybeSingle(),
    supabase.from("quotes").select("id, reference, title").order("updated_at", { ascending: false }).limit(50),
    supabase.from("status_incidents").select("id, title, body, kind, status, impact, components, starts_at, resolved_at").order("starts_at", { ascending: false }).limit(10),
    getSystemStatus(),
  ]);

  if (error) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <p>The help center and ticket inbox need the latest database update. Run <code>supabase/migrations/20261205000000_support_billing.sql</code> in the Supabase SQL editor, then reload.</p>
      </div>
    );
  }

  return (
    <SupportCenter
      articles={(articles ?? []) as (ArticleLite & { id: string; updated_at: string })[]}
      tickets={(tickets ?? []) as TicketRow[]}
      rules={(Array.isArray(rules?.value) ? rules!.value : []) as SupportRule[]}
      quotes={(quotes ?? []) as { id: string; reference: string; title: string }[]}
      status={status}
      incidents={(incidents ?? []) as Incident[]}
      aiEnabled={integrations.openai()}
      agencyId={ctx.agency.id}
    />
  );
}
