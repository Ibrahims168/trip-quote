import type { Metadata } from "next";
import Link from "next/link";
import { createPublicClient } from "@/lib/supabase/public";
import { HELP_CATEGORIES, HELP_ORDER, type ArticleLite, type HelpCategory } from "@/lib/support";
import { PageIntro } from "@/components/marketing/page-intro";
import { HelpSearch } from "./help-search";

export const metadata: Metadata = { title: "Help Center", description: "Guides, how-tos and answers for TripQuote — quotations, pricing, branding, sharing and billing." };
export const revalidate = 300;

export default async function PublicHelp() {
  const supabase = createPublicClient();
  const { data } = await supabase.from("help_articles").select("slug, title, summary, category, body, updated_at").eq("published", true).order("sort");
  const articles = (data ?? []) as ArticleLite[];
  const byCat = HELP_ORDER.map((c) => ({ c, items: articles.filter((a) => a.category === c) })).filter((g) => g.items.length);

  return (
    <>
      <PageIntro eyebrow="Help Center" title="How can we help you?" body="Step-by-step guides with screenshots, written for the real product.">
        <div className="mx-auto mt-8 max-w-xl text-start"><HelpSearch articles={articles.map(({ body, ...a }) => ({ ...a, body: body?.slice(0, 4000) }))} /></div>
      </PageIntro>
      <div className="mx-auto max-w-6xl px-5 pb-24">
        {articles.length === 0 ? (
          <p className="rounded-2xl border bg-card p-10 text-center text-muted-foreground">Articles are being written. In the meantime, <Link href="/contact" className="text-primary hover:underline">contact us</Link>.</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {byCat.map(({ c, items }) => {
              const cat = HELP_CATEGORIES[c as HelpCategory];
              const Icon = cat.icon;
              return (
                <section key={c} id={c} className="scroll-mt-24 rounded-2xl border bg-card p-6">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-lg border bg-background text-primary"><Icon className="size-4" /></span>
                    <div><h2 className="font-semibold">{cat.label}</h2><p className="text-[12.5px] text-muted-foreground">{cat.blurb}</p></div>
                  </div>
                  <ul className="mt-4 space-y-1">
                    {items.map((a) => (
                      <li key={a.slug}><Link href={`/help/${a.slug}`} className="block rounded-lg px-2.5 py-2 text-[14px] transition-colors hover:bg-muted">{a.title}<span className="block text-[12.5px] text-muted-foreground">{a.summary}</span></Link></li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border bg-card p-6 sm:flex-row">
          <div><p className="font-semibold">Still need help?</p><p className="text-sm text-muted-foreground">Customers can open a support request from the dashboard. Everyone else can email us.</p></div>
          <div className="flex gap-2"><Link href="/login?next=/dashboard/support" className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted">Open a request</Link><Link href="/contact" className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">Contact us</Link></div>
        </div>
      </div>
    </>
  );
}
