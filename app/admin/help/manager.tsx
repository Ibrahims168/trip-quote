"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Eye, Pencil, Plus, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { HELP_CATEGORIES, type HelpCategory } from "@/lib/support";
import { Markdown } from "@/lib/markdown";
import { cn, timeAgo } from "@/lib/utils";
import { deleteArticle, saveArticle } from "../ops-actions";

export interface AdminArticle { id: string; slug: string; title: string; category: string; summary: string; body: string; video_url: string | null; published: boolean; sort: number; updated_at: string; feedback: { up: number; down: number } }
type Draft = Omit<AdminArticle, "id" | "updated_at" | "feedback"> & { id?: string };
const EMPTY: Draft = { slug: "", title: "", category: "getting_started", summary: "", body: "", video_url: "", published: false, sort: 100 };
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);

export function ArticleManager({ articles }: { articles: AdminArticle[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [filter, setFilter] = useState<"all" | "published" | "draft">("all");
  const [q, setQ] = useState("");
  const list = useMemo(() => articles.filter((a) => (filter === "all" || (filter === "published") === a.published) && (!q || `${a.title} ${a.slug}`.toLowerCase().includes(q.toLowerCase()))), [articles, filter, q]);

  const save = () => draft && start(async () => {
    const r = await saveArticle({ ...draft, video_url: draft.video_url || null });
    if (!r.ok) return void toast.error(r.error);
    toast.success(draft.published ? "Article published" : "Draft saved");
    setDraft(null);
    router.refresh();
  });
  const remove = (a: AdminArticle) => {
    if (!confirm(`Delete “${a.title}”? This can't be undone.`)) return;
    start(async () => { const r = await deleteArticle(a.id); if (r.ok) { toast.success("Article deleted"); router.refresh(); } else toast.error(r.error); });
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["all", "published", "draft"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={cn("rounded-md px-2.5 py-1 text-[13px] capitalize", filter === f ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>{f === "draft" ? "Drafts" : f}</button>
        ))}
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search articles…" className="ml-auto h-9 w-60" aria-label="Search articles" />
        <Button onClick={() => { setDraft({ ...EMPTY }); setTab("write"); }}><Plus className="size-4" /> New article</Button>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="px-4 py-2.5 font-medium">Article</th><th className="px-3 py-2.5 font-medium">Category</th><th className="px-3 py-2.5 font-medium">Status</th><th className="px-3 py-2.5 font-medium">Feedback</th><th className="px-3 py-2.5 font-medium">Updated</th><th className="px-4 py-2.5" /></tr></thead>
          <tbody className="divide-y">
            {list.map((a) => (
              <tr key={a.id}>
                <td className="px-4 py-2.5"><button className="text-left font-medium hover:underline" onClick={() => { setDraft({ ...a, video_url: a.video_url ?? "" }); setTab("write"); }}>{a.title}</button><span className="block font-mono text-[11px] text-muted-foreground">/{a.slug}</span></td>
                <td className="px-3 py-2.5 text-muted-foreground">{HELP_CATEGORIES[a.category as HelpCategory]?.label ?? a.category}</td>
                <td className="px-3 py-2.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", a.published ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{a.published ? "Published" : "Draft"}</span></td>
                <td className="px-3 py-2.5 text-xs tabular-nums text-muted-foreground"><span className="inline-flex items-center gap-1"><ThumbsUp className="size-3" />{a.feedback.up}</span> <span className="ml-2 inline-flex items-center gap-1"><ThumbsDown className="size-3" />{a.feedback.down}</span></td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground"><RelativeTime iso={a.updated_at} /></td>
                <td className="px-4 py-2.5">
                  <div className="flex justify-end gap-1">
                    {a.published && <a href={`/dashboard/support/articles/${a.slug}`} target="_blank" rel="noreferrer" className="grid size-8 place-items-center rounded-md hover:bg-muted" aria-label="View"><Eye className="size-4" /></a>}
                    <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => { setDraft({ ...a, video_url: a.video_url ?? "" }); setTab("write"); }}><Pencil className="size-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" disabled={pending} onClick={() => remove(a)}><Trash2 className="size-4" /></Button>
                  </div>
                </td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No articles.</td></tr>}
          </tbody>
        </table>
      </div>

      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Edit article" : "New article"} width="max-w-[760px]"
        footer={draft && <>
          <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.published} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} className="accent-[var(--primary)]" /> Published</label>
          <Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button>
          <Button onClick={save} loading={pending}>{draft.published ? "Save & publish" : "Save draft"}</Button>
        </>}>
        {draft && (
          <div className="space-y-4 p-5">
            <Field label="Title"><Input value={draft.title} maxLength={200} onChange={(e) => setDraft({ ...draft, title: e.target.value, ...(draft.id ? {} : { slug: slugify(e.target.value) }) })} /></Field>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_90px]">
              <Field label="Slug"><Input value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: slugify(e.target.value) })} /></Field>
              <Field label="Category"><Select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>{Object.entries(HELP_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
              <Field label="Order"><Input type="number" min={0} value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: Number(e.target.value) })} /></Field>
            </div>
            <Field label="Summary" hint="One sentence shown in lists and search."><Input value={draft.summary} maxLength={300} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} /></Field>
            <Field label="Video link (optional)" hint="https:// only"><Input value={draft.video_url ?? ""} onChange={(e) => setDraft({ ...draft, video_url: e.target.value })} placeholder="https://…" /></Field>
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-sm font-medium">Content</span>
                <div className="inline-flex rounded-md border p-0.5 text-xs">
                  {(["write", "preview"] as const).map((t) => <button key={t} type="button" onClick={() => setTab(t)} className={cn("rounded px-2.5 py-1 capitalize", tab === t && "bg-foreground text-background")}>{t}</button>)}
                </div>
              </div>
              {tab === "write"
                ? <Textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} className="min-h-[380px] font-mono text-[13px]" aria-label="Article content (Markdown)" />
                : <div className="prose-help min-h-[380px] rounded-md border p-4"><Markdown source={draft.body || "*Nothing to preview yet.*"} /></div>}
              <p className="mt-1.5 text-[11px] text-muted-foreground">Markdown: ## heading, **bold**, *italic*, `code`, - lists, 1. steps, [link](/dashboard), ![screenshot](/help/quick-create.png). Raw HTML is not rendered.</p>
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
