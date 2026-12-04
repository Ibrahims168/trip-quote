import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { QuoteBuilder, type BuilderState } from "@/components/quote/quote-builder";
import { QuickCreate } from "@/components/quote/quick-create";
import { UpgradeNotice } from "@/components/app/bits";
import { builderAgency, publicAgency } from "@/lib/public-agency";
import { getExtensions } from "@/lib/extensions/server";
import { builderExtensions } from "@/lib/extensions/state";
import type { LibraryItem } from "@/lib/library";

export const metadata: Metadata = { title: "New quotation" };

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ customer?: string; mode?: string; package?: string; practice?: string }> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const supabase = await createClient();
  const a = ctx.agency;

  // Practice mode: Quick create on clearly labelled sample data. No customers are loaded and nothing can be saved.
  if (sp.practice === "1") {
    return (
      <QuickCreate
        practice={{ agency: publicAgency(a) }}
        customers={[]}
        initialCustomerId={null}
        destinations={[]}
        validUntil={new Date(Date.now() + (a.default_valid_days ?? 14) * 86_400_000).toISOString().slice(0, 10)}
        agency={{
          default_currency: a.default_currency, default_markup: Number(a.default_markup), default_tax_rate: Number(a.default_tax_rate ?? 0),
          default_terms: a.default_terms, default_payment_terms: a.default_payment_terms, default_cancellation_policy: a.default_cancellation_policy,
          min_margin: Number(a.min_margin ?? 5), default_show_item_prices: Boolean(a.default_show_item_prices),
        }}
      />
    );
  }
  // Every lookup this page might need starts at once (each is a network round trip).
  const advanced = sp.mode === "advanced";
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const customersP = supabase.from("customers").select("id, full_name, email, phone").order("full_name").limit(1000);
  const countP = ctx.plan.quoteLimit !== null ? supabase.from("quotes").select("id", { count: "exact", head: true }).gte("created_at", monthStart) : null;
  const quickP = !advanced ? Promise.all([
    supabase.from("quotes").select("destination").neq("destination", "").order("created_at", { ascending: false }).limit(200),
    supabase.from("library_items").select("title, data").eq("kind", "destination").limit(200),
  ]) : null;
  const packageP = advanced && sp.package && /^[0-9a-f-]{36}$/i.test(sp.package)
    ? supabase.from("library_items").select("id, kind, title, summary, data, favorite, use_count, last_used_at, updated_at").eq("id", sp.package).eq("kind", "package").maybeSingle()
    : null;
  const extP = advanced ? getExtensions() : null;
  const [{ data: customers }, limit] = await Promise.all([customersP, countP]);

  // Free plan monthly limit (also enforced by a database trigger)
  if (ctx.plan.quoteLimit !== null) {
    const count = limit?.count;
    if ((count ?? 0) >= ctx.plan.quoteLimit) {
      return (
        <div className="mx-auto max-w-2xl py-10">
          <h1 className="mb-2 text-2xl font-semibold">Monthly limit reached</h1>
          <p className="mb-6 text-sm text-muted-foreground">You&apos;ve created {count} of {ctx.plan.quoteLimit} free quotations this month. Your limit resets on the 1st.</p>
          <UpgradeNotice feature="Unlimited quotations" />
        </div>
      );
    }
  }

  const validUntil = new Date(Date.now() + (a.default_valid_days ?? 14) * 86_400_000).toISOString().slice(0, 10);
  const customerId = sp.customer && customers?.some((c) => c.id === sp.customer) ? sp.customer : null;

  if (sp.mode !== "advanced") {
    const [{ data: pastQuotes }, { data: libDest }] = await quickP!;
    const destinations = [...new Set([
      ...(libDest ?? []).map((d) => String((d.data as { destination?: string })?.destination || d.title)),
      ...(pastQuotes ?? []).map((q) => q.destination as string),
    ].filter(Boolean))].slice(0, 100);

    return (
      <QuickCreate
        customers={customers ?? []}
        initialCustomerId={customerId}
        destinations={destinations}
        validUntil={validUntil}
        agency={{
          default_currency: a.default_currency,
          default_markup: Number(a.default_markup),
          default_tax_rate: Number(a.default_tax_rate ?? 0),
          default_terms: a.default_terms,
          default_payment_terms: a.default_payment_terms,
          default_cancellation_policy: a.default_cancellation_policy,
          min_margin: Number(a.min_margin ?? 5),
          default_show_item_prices: Boolean(a.default_show_item_prices),
        }}
      />
    );
  }

  const initial: BuilderState = {
    customer_id: customerId,
    newCustomer: { full_name: "", email: "", phone: "", country: "" },
    title: "",
    destination: "",
    start_date: "",
    end_date: "",
    adults: "2",
    children: "0",
    currency: a.default_currency,
    cover_image_url: null,
    intro: "",
    included: "",
    excluded: "",
    cancellation_policy: a.default_cancellation_policy ?? "",
    payment_terms: a.default_payment_terms ?? "",
    terms: a.default_terms ?? "",
    notes_internal: "",
    notes_customer: "",
    show_item_prices: Boolean(a.default_show_item_prices),
    valid_until: validUntil,
    discount_type: "amount",
    discount_value: "0",
    tax_rate: String(a.default_tax_rate ?? 0),
    trip_profile: {},
    items: [],
    days: [],
  };

  // "Use saved package" (Home, library): start the editor with that package inserted. RLS limits it to this workspace.
  const [pkg, extensions] = await Promise.all([packageP, extP!]);
  const startPackage = ((pkg?.data as LibraryItem | null) ?? null);

  return (
    <QuoteBuilder
      initial={initial}
      startPackage={startPackage}
      customers={customers ?? []}
      agency={builderAgency(a)}
      can={{ ai: ctx.plan.can.ai, tracking: ctx.plan.can.tracking }}
      ext={builderExtensions(extensions.map)}
    />
  );
}
