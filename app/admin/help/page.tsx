import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { Card } from "@/components/ui/card";
import { ArticleManager, type AdminArticle } from "./manager";

export const dynamic = "force-dynamic";

export default async function AdminHelp() {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const [{ data, error }, { data: fb }] = await Promise.all([
    db.from("help_articles").select("id, slug, title, category, summary, body, video_url, published, sort, updated_at").order("category").order("sort"),
    db.from("help_feedback").select("article_id, helpful"),
  ]);
  if (error) return (<><PageHeader title="Help center" /><Card className="p-6 text-sm">The help center needs the latest database update (migration 20261205).</Card></>);
  const stats = new Map<string, { up: number; down: number }>();
  for (const f of fb ?? []) { const s = stats.get(f.article_id) ?? { up: 0, down: 0 }; if (f.helpful) s.up++; else s.down++; stats.set(f.article_id, s); }
  const articles: AdminArticle[] = (data ?? []).map((a) => ({ ...a, feedback: stats.get(a.id) ?? { up: 0, down: 0 } }));
  return (
    <>
      <PageHeader title="Help center" description="Write and publish knowledge-base articles. Published articles appear in Support and ground the AI assistant." />
      <ArticleManager articles={articles} />
    </>
  );
}
