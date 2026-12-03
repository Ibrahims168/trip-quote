"use client";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { articleFeedback } from "../../actions";

export function RememberView({ slug }: { slug: string }) {
  useEffect(() => {
    try {
      const list: string[] = JSON.parse(localStorage.getItem("tq-help-recent") ?? "[]");
      localStorage.setItem("tq-help-recent", JSON.stringify([slug, ...list.filter((s) => s !== slug)].slice(0, 6)));
    } catch { /* ignore */ }
  }, [slug]);
  return null;
}

export function ArticleFeedback({ articleId, initial }: { articleId: string; initial: boolean | null }) {
  const [vote, setVote] = useState<boolean | null>(initial);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();
  const send = (helpful: boolean, text?: string) => start(async () => {
    const r = await articleFeedback(articleId, helpful, text);
    if (!r.ok) return void toast.error(r.error);
    setVote(helpful);
    if (text !== undefined) { setSent(true); toast.success("Thanks for the feedback"); }
  });
  return (
    <section className="mt-10 max-w-3xl rounded-xl border bg-card p-5" aria-label="Article feedback">
      <p className="text-sm font-medium">Was this article helpful?</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant={vote === true ? "default" : "outline"} onClick={() => send(true)} disabled={pending} aria-pressed={vote === true}><ThumbsUp className="size-3.5" /> Yes</Button>
        <Button size="sm" variant={vote === false ? "default" : "outline"} onClick={() => send(false)} disabled={pending} aria-pressed={vote === false}><ThumbsDown className="size-3.5" /> No</Button>
      </div>
      {vote === false && !sent && (
        <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); send(false, comment); }}>
          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What was missing or unclear? (optional)" className="min-h-[70px]" maxLength={1000} aria-label="Feedback" />
          <Button size="sm" type="submit" disabled={pending}>Send feedback</Button>
        </form>
      )}
      {vote === true && <p className="mt-2 text-xs text-muted-foreground">Glad it helped!</p>}
      {sent && <p className="mt-2 text-xs text-muted-foreground">Thanks — we use this to improve our articles.</p>}
    </section>
  );
}
