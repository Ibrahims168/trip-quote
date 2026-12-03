import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { PublicQuoteView } from "@/components/quote/public-quote-view";
import { AutoPrint } from "@/components/quote/auto-print";
import type { PublicQuote } from "@/lib/types";

export const dynamic = "force-dynamic";

const load = cache(async (token: string) => {
  if (!/^[a-f0-9]{20,64}$/.test(token)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_quote", { p_token: token });
  if (error || !data) return null;
  return data as PublicQuote;
});

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const data = await load(token);
  if (!data) return { title: "Quotation not found", robots: { index: false, follow: false } };
  return {
    title: `${data.quote.title} — ${data.agency.name}`,
    description: `Travel proposal prepared by ${data.agency.name}.`,
    robots: { index: false, follow: false, nocache: true },
    openGraph: { title: data.quote.title, images: data.quote.cover_image_url ? [data.quote.cover_image_url] : [] },
  };
}

export default async function PublicQuotePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ print?: string }> }) {
  const { token } = await params;
  const { print } = await searchParams;
  const data = await load(token);
  if (!data) notFound();
  return (
    <>
      {print === "1" && <AutoPrint />}
      <PublicQuoteView data={data} token={token} />
    </>
  );
}
