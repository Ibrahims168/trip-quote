import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, Clock } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Markdown } from "@/lib/markdown";
import { HELP_CATEGORIES, type HelpCategory } from "@/lib/support";
import { formatDate } from "@/lib/currency";
import { ArticleFeedback, RememberView } from "./article-client";

export const metadata: Metadata = { title: "Help article" };

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await requireAgency();
  if (!/^[a-z0-9-]{3,80}$/.test(slug)) notFound();
  const supabase = await createClient();
  const { data: a } = await supabase.from("help_articles").select("id, slug, title, category, summary, body, video_url, updated_at").eq("slug", slug).eq("published", true).maybeSingle();
  if (!a) notFound();
  const [{ data: related }, { data: mine }] = await Promise.all([
    supabase.from("help_articles").select("slug, title, summary").eq("published", true).eq("category", a.category).neq("slug", slug).order("sort").limit(5),
    supabase.from("help_feedback").select("helpful").eq("article_id", a.id).maybeSingle(),
  ]);
  const cat = HELP_CATEGORIES[a.category as HelpCategory];
  const video = a.video_url && /^https:\/\/(www\.)?(youtube\.com\/embed|player\.vimeo\.com\/video|www\.loom\.com\/embed)\//.test(a.video_url) ? a.video_url : null;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
      <RememberView slug={a.slug} />
      <article className="min-w-0">
        <nav className="mb-4 flex items-center gap-1.5 text-sm text-muted-foreground" aria-label="Breadcrumb">
          <Link href="/dashboard/support" className="inline-flex items-center gap-1 hover:text-foreground"><ArrowLeft className="size-3.5" /> Help center</Link>
          <span aria-hidden>/</span><span>{cat?.label}</span>
        </nav>
        <h1 className="text-3xl font-semibold tracking-tight">{a.title}</h1>
        {a.summary && <p className="mt-2 text-[17px] text-muted-foreground">{a.summary}</p>}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><Clock className="size-3" /> Updated {formatDate(a.updated_at, "en", { day: "numeric", month: "long", year: "numeric" })}</p>
        {video && <div className="mt-6 aspect-video overflow-hidden rounded-xl border"><iframe src={video} title={`${a.title} video`} className="h-full w-full" allow="fullscreen; picture-in-picture" loading="lazy" /></div>}
        <div className="mt-6 max-w-3xl"><Markdown source={a.body} /></div>
        <ArticleFeedback articleId={a.id} initial={mine ? mine.helpful : null} />
      </article>
      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        {(related ?? []).length > 0 && (
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Related articles</h2>
            <ul className="divide-y">{(related ?? []).map((r) => <li key={r.slug}><Link href={`/dashboard/support/articles/${r.slug}`} className="flex gap-2.5 px-4 py-2.5 text-sm hover:bg-muted/40"><BookOpen className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />{r.title}</Link></li>)}</ul>
          </section>
        )}
        <section className="rounded-xl border bg-card p-4 text-sm">
          <p className="font-medium">Still need help?</p>
          <p className="mt-1 text-muted-foreground">Our team replies in your ticket and by email.</p>
          <Link href="/dashboard/support#tickets" className="mt-3 inline-flex text-sm font-medium text-primary hover:underline">Contact support →</Link>
        </section>
      </aside>
    </div>
  );
}
