import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/bits";
import { getAiStatus } from "@/lib/ai/status";
import { AiHub } from "@/components/ai/hub";

export const metadata: Metadata = { title: "AI Copilot" };

export default async function AiPage() {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const [status, { data: quotes }] = await Promise.all([
    getAiStatus(),
    supabase.from("quotes").select("id, title").is("archived_at", null).order("updated_at", { ascending: false }).limit(30),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="AI Copilot" description="Turn requests into quotation drafts, design itineraries and write customer messages — you review everything before it's saved or sent." />
      <AiHub status={status!} currency={ctx.agency.default_currency} quotes={(quotes ?? []).map((q) => ({ id: q.id as string, title: q.title as string }))} />
    </div>
  );
}
