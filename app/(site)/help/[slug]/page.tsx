import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArrowLeft, BookOpen, Clock } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/public";
import { Markdown } from "@/lib/markdown";
import { HELP_CATEGORIES, type HelpCategory } from "@/lib/support";
import { formatDate } from "@/lib/currency";

export const revalidate = 300;

const load = cache(async (slug: string) => {
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  const supabase = createPublicClient();
  const { data } = await supabase.from("help_articles").select("slug, title, category, summary, body, video_url, updated_at").eq("slug", slug).eq("published", true).maybeSingle();
  return data;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await load((await params).slug);
  return a ? { title: `${a.title} — Help Center`, description: a.summary } : { title: "Help Center" };
}

export default async function PublicArticle({ params }: { params: Promise<{ slug: string }> }) {
  const a = await load((await params).slug);
  if (!a) notFound();
  const supabase = createPublicClient();
  const { data: related } = await supabase.from("help_articles").select("slug, title").eq("published", true).eq("category", a.category).neq("slug", a.slug).order("sort").limit(5);
  const cat = HELP_CATEGORIES[a.category as HelpCategory];
  const video = a.video_url && /^https:\/\/(www\.)?(youtube\.com\/embed|player\.vimeo\.com\/video|www\.loom\.com\/embed)\//.test(a.video_url) ? a.video_url : null;

  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-14 pb-24 lg:grid-cols-[minmax(0,1fr)_280px]">
      <article className="min-w-0">
        <nav className="mb-5 flex items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link href="/help" className="inline-flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-3.5" /> Help Center</Link>
          <span aria-hidden>/</span><Link href={`/help#${a.category}`} className="hover:text-foreground">{cat?.label}</Link>
        </nav>
        <h1 className="text-[2.2rem] leading-tight font-semibold tracking-[-0.03em]">{a.title}</h1>
        {a.summary && <p className="mt-2 text-[17px] text-muted-foreground">{a.summary}</p>}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3" /> Updated {formatDate(a.updated_at, "en", { day: "numeric", month: "long", year: "numeric" })}</p>
        {video && <div className="mt-6 aspect-video overflow-hidden rounded-xl border"><iframe src={video} title={`${a.title} video`} className="h-full w-full" allow="fullscreen; picture-in-picture" loading="lazy" /></div>}
        <div className="mt-6 max-w-3xl"><Markdown source={a.body} /></div>
      </article>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        {related && related.length > 0 && (
          <div className="rounded-2xl border bg-card p-5">
            <p className="mb-2 text-sm font-semibold">Related articles</p>
            <ul className="space-y-1">{related.map((r) => <li key={r.slug}><Link href={`/help/${r.slug}`} className="flex items-start gap-2 rounded-md px-1.5 py-1.5 text-[14px] hover:bg-muted"><BookOpen className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />{r.title}</Link></li>)}</ul>
          </div>
        )}
        <div className="rounded-2xl border bg-card p-5 text-sm">
          <p className="font-semibold">Still need help?</p>
          <p className="mt-1 text-muted-foreground">Our team replies by email and in your dashboard.</p>
          <Link href="/contact" className="mt-3 inline-block font-medium text-primary hover:underline">Contact support →</Link>
        </div>
      </aside>
    </div>
  );
}
