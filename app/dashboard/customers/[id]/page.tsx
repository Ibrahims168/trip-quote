import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { UpgradeNotice } from "@/components/app/bits";
import { customerFacts, customerInsights } from "@/lib/customer-stats";
import { getCustomerDetail } from "../actions";
import { CustomerProfile } from "./profile";
import type { Customer } from "@/lib/types";
import { getInlineIntegrations } from "@/lib/integrations/server/views";

export const metadata: Metadata = { title: "Customer" };
export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAgency();
  if (!ctx.plan.can.customers) return <UpgradeNotice feature="Customer management" />;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await getCustomerDetail(id);
  if (!d.ok) notFound();

  const supabase = await createClient();
  const { data: all } = await supabase.from("customers").select("tags").limit(5000);
  const allTags = [...new Set((all ?? []).flatMap((c) => (c.tags as string[] | null) ?? []))];
  const c = d.customer as Customer;
  const open = d.followUps.filter((f) => !f.done_at);
  const lastNote = d.notes[0]?.created_at ?? null;

  return (
    <CustomerProfile
      customer={{ ...c, tags: c.tags ?? [] }}
      quotes={d.quotes}
      notes={d.notes}
      followUps={d.followUps}
      events={d.events}
      facts={customerFacts(c, d.quotes, open, lastNote)}
      insights={customerInsights(d.quotes)}
      allTags={allTags}
      defaultCurrency={ctx.agency.default_currency}
      tracking={ctx.plan.can.tracking}
      integrations={await getInlineIntegrations()}
    />
  );
}
