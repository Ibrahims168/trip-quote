import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/bits";
import { getAiStatus } from "@/lib/ai/status";
import { SmartImport } from "@/components/ai/smart-import";

export const metadata: Metadata = { title: "Smart import" };

export default async function SmartImportPage({ searchParams }: { searchParams: Promise<{ quote?: string }> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const supabase = await createClient();
  const [status, { data: quotes }] = await Promise.all([
    getAiStatus(),
    supabase.from("quotes").select("id, title").is("archived_at", null).order("updated_at", { ascending: false }).limit(30),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title="Smart import" description="Turn screenshots, PDFs and supplier confirmations into editable quotation services. Unclear details are highlighted, never invented." />
      <SmartImport status={status!} quotes={(quotes ?? []).map((q) => ({ id: q.id as string, title: q.title as string }))} defaultMarkup={Number(ctx.agency.default_markup ?? 15)} initialTarget={sp.quote ?? null} />
    </div>
  );
}
