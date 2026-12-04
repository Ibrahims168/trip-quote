"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { toast } from "sonner";
import { Check, History, Loader2, MessageSquare, Pencil, Plus, ScanLine, Search, Trash2, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { deleteConversation, renameConversation, type ConversationLite } from "@/app/dashboard/ai/actions";

/** Fired after a conversation is created, renamed or deleted, so every list refreshes. */
export const CHATS_EVENT = "tq:chats";
export const notifyChats = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(CHATS_EVENT)); };
export const OPEN_HISTORY_EVENT = "tq:open-chat-history";
/** Clicking Home while already on Home: leave the open chat and show the start screen. */
export const HOME_RESET_EVENT = "tq:home-reset";
export const chatHref = (id: string) => `/dashboard/home?c=${id}`;

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// Last answer per list, so a remounted list shows instantly instead of loading again.
const cache = new Map<string, ConversationLite[]>();

function useChats(query = "", limit = 30, enabled = true) {
  const key = `${limit}|${query}`;
  const [items, setItems] = useState<ConversationLite[] | null>(() => cache.get(key) ?? null);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!enabled) return;
    const mine = ++seq.current;
    // Plain GET rather than a server action, so lists load reliably from effects and timers.
    const r = await fetch(`/api/ai/conversations?limit=${limit}&q=${encodeURIComponent(query)}`, { cache: "no-store" }).then((x) => (x.ok ? (x.json() as Promise<{ items: ConversationLite[] }>) : null)).catch(() => null);
    if (mine !== seq.current) return; // a newer request (e.g. a later search) already answered
    const next = r ? r.items : [];
    if (r) cache.set(`${limit}|${query}`, next);
    setItems(next);
  }, [query, limit, enabled]);
  useEffect(() => {
    void load();
    window.addEventListener(CHATS_EVENT, load);
    return () => window.removeEventListener(CHATS_EVENT, load);
  }, [load]);
  return { items, reload: load };
}

const openHistory = () => window.dispatchEvent(new Event(OPEN_HISTORY_EVENT));

/**
 * Chats under AI Workspace in the sidebar. Fixed height: "New chat", "Smart Import" and "Chat history" always;
 * `recent` extra rows (0–3) only when the sidebar has room — the sidebar decides, so
 * loading chats can never change its layout.
 */
export function SidebarChats({ collapsed, recent, onNavigate }: { collapsed: boolean; recent: number; onNavigate?: () => void }) {
  const { items } = useChats("", 3, recent > 0 && !collapsed);
  const params = useSearchParams();
  const path = usePathname();
  const current = path === "/dashboard/home" ? params.get("c") : null;
  if (collapsed) return null;
  const row = "flex h-7 w-full items-center gap-2 rounded-md px-2 text-start text-[12.5px] transition-colors";
  return (
    <div className="mt-0.5 mb-1 ms-[18px] border-s ps-2" aria-label="Chats">
      <Link href="/dashboard/home?new=1" onClick={onNavigate} className={cn(row, "text-muted-foreground hover:bg-card/60 hover:text-foreground")}>
        <Plus className="size-3.5" /> New chat
      </Link>
      <Link href="/dashboard/home?tool=import" onClick={onNavigate} aria-current={path === "/dashboard/home" && params.get("tool") === "import" ? "page" : undefined} className={cn(row, "text-muted-foreground hover:bg-card/60 hover:text-foreground")}>
        <ScanLine className="size-3.5" /> Smart Import
      </Link>
      {recent > 0 && items?.slice(0, recent).map((c) => (
        <Link key={c.id} href={chatHref(c.id)} onClick={onNavigate} aria-current={current === c.id ? "page" : undefined} title={c.title}
          className={cn(row, current === c.id ? "bg-card font-medium text-foreground shadow-[0_0_0_1px_var(--border)]" : "text-muted-foreground hover:bg-card/60 hover:text-foreground")}>
          <MessageSquare className="size-3.5 shrink-0 opacity-70" /><span className="truncate">{c.title}</span>
        </Link>
      ))}
      <button type="button" onClick={() => { onNavigate?.(); openHistory(); }} className={cn(row, "text-muted-foreground hover:bg-card/60 hover:text-foreground")}>
        <History className="size-3.5" /> Chat history
      </button>
    </div>
  );
}

/** Search, rename and delete conversations. Mounted once in the sidebar; opened by OPEN_HISTORY_EVENT. */
export function ChatHistoryDialog() {
  const router = useRouter();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const { items, reload } = useChats(term, 100);
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const h = () => { setOpen(true); void reload(); };
    window.addEventListener(OPEN_HISTORY_EVENT, h);
    return () => window.removeEventListener(OPEN_HISTORY_EVENT, h);
  }, [reload]);
  useEffect(() => { clearTimeout(timer.current); timer.current = setTimeout(() => setTerm(q), 220); return () => clearTimeout(timer.current); }, [q]);

  const rename = async () => {
    if (!editing) return;
    setBusy(editing.id);
    const r = await renameConversation(editing.id, editing.title);
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    setEditing(null);
    notifyChats();
  };
  const remove = async (c: ConversationLite) => {
    if (!confirm(`Delete “${c.title}”? This can't be undone.`)) return;
    setBusy(c.id);
    const r = await deleteConversation(c.id);
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    notifyChats();
    if (params.get("c") === c.id) router.push("/dashboard/home?new=1");
    toast.success("Conversation deleted");
  };

  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Chats" description="Your conversations with TripQuote AI in this workspace. Only you can see them." wide
      footer={<Button size="sm" onClick={() => { setOpen(false); router.push("/dashboard/home?new=1"); }}><Plus className="size-3.5" /> New chat</Button>}>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search conversations" aria-label="Search conversations" className="ps-9" autoFocus />
      </div>
      {items === null ? (
        <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{term ? `No conversations match “${term}”.` : "No conversations yet — ask something on Home."}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((c) => (
            <li key={c.id} className="group flex items-center gap-2 px-3 py-2">
              {editing?.id === c.id ? (
                <form className="flex flex-1 items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void rename(); }}>
                  <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} aria-label="Conversation name" className="h-8 text-[13px]" autoFocus maxLength={120} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditing(null); } }} />
                  <Button type="submit" size="icon" variant="ghost" className="size-8" aria-label="Save name" loading={busy === c.id}>{busy !== c.id && <Check className="size-4" />}</Button>
                  <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Cancel" onClick={() => setEditing(null)}><X className="size-4" /></Button>
                </form>
              ) : (
                <>
                  <Link href={chatHref(c.id)} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-2.5 rounded text-[13.5px] hover:text-primary">
                    <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{c.title}</span>
                  </Link>
                  <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums">{ago(c.updated_at)}</span>
                  <button type="button" onClick={() => setEditing({ id: c.id, title: c.title })} aria-label={`Rename ${c.title}`} className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"><Pencil className="size-3.5" /></button>
                  <button type="button" onClick={() => void remove(c)} disabled={busy === c.id} aria-label={`Delete ${c.title}`} className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-60 hover:bg-muted hover:text-danger group-hover:opacity-100 focus-visible:opacity-100">{busy === c.id ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
