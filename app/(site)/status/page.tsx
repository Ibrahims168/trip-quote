import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/public";
import { getSystemStatus } from "@/lib/system-status";
import { PageIntro } from "@/components/marketing/page-intro";
import { StatusPanel } from "@/app/dashboard/support/status-panel";

export const metadata: Metadata = { title: "System status", description: "Live checks of TripQuote services and incident history." };
export const revalidate = 60;

export default async function PublicStatus() {
  const supabase = createPublicClient();
  const [status, { data: incidents }] = await Promise.all([
    getSystemStatus(),
    supabase.from("status_incidents").select("id, title, body, kind, status, impact, components, starts_at, resolved_at").order("starts_at", { ascending: false }).limit(30),
  ]);
  return (
    <>
      <PageIntro eyebrow="Status" title="System status" body="Checks run live when this page loads. Services we can't measure directly are shown as Unknown — never assumed to be working." />
      <div className="mx-auto max-w-3xl px-5 pb-24"><StatusPanel status={status} incidents={(incidents ?? []) as never} /></div>
    </>
  );
}
