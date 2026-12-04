"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowUp, BarChart3, CalendarDays, Check, ClipboardCheck, Copy, FileStack, History, Lightbulb, Loader2, MessageSquareText, Paperclip, Plus, RotateCcw,
  ScanLine, ScrollText, Settings2, Sparkles, Square, Trash2, Users, Wallet, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { calculateQuote } from "@/lib/pricing";
import { formatMoney } from "@/lib/currency";
import { CATEGORIES, type ItemCategory } from "@/lib/quote-config";
import { aiPost, aiStream, aiUpload, AiClientError, handoffUrl, writeHandoff } from "@/lib/ai/client";
import type { AiStatus } from "@/lib/ai/status";
import type { AiDay, ImportResult } from "@/lib/ai/schemas";
import type { ReviewFinding } from "@/lib/ai/review-rules";
import { deleteConversation, fetchAiStatus, getConversation, listConversations, type ConversationLite } from "@/app/dashboard/ai/actions";
import { useCopilot, type CopilotPage, type CopilotQuoteBridge } from "./copilot-context";
import { AiBadge, AiUnavailable, ErrorNote, ReviewList, Thinking } from "./parts";
import { DayList } from "./day-list";
import { ImportResults, rowsFromImport, rowsToItems, type ImportRow } from "./import-results";
import { Writer } from "./writer";

type Item =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "assistant"; text: string; streaming?: boolean; error?: string; prompt?: string }
  | { id: string; kind: "review"; loading: boolean; findings?: ReviewFinding[]; summary?: string | null; note?: string; error?: string; fixed: string[] }
  | { id: string; kind: "itinerary"; loading: boolean; days?: AiDay[]; destination: string; error?: string; inserted?: boolean }
  | { id: string; kind: "write"; quoteId?: string | null; customerId?: string | null; defaultKind: "customer_message" | "follow_up" | "policy" | "description"; kinds?: ("customer_message" | "follow_up" | "email" | "whatsapp" | "description" | "policy")[] }
  | { id: string; kind: "import"; loading: boolean; files: string[]; result?: ImportResult; rows?: ImportRow[]; error?: string; applied?: boolean }
  | { id: string; kind: "pricing" };

interface QuickAction { id: string; label: string; icon: typeof Sparkles; needsAi: boolean }

const uid = () => Math.random().toString(36).slice(2, 10);
const PANEL_W = 440;

function actionsFor(page: CopilotPage, bridge: CopilotQuoteBridge | null): QuickAction[] {
  if ((page.kind === "quote" || page.kind === "new_quote") && bridge) {
    return [
      { id: "review", label: "Review this quotation", icon: ClipboardCheck, needsAi: false },
      { id: "itinerary", label: "Draft the itinerary", icon: CalendarDays, needsAi: true },
      { id: "pricing", label: "Explain pricing & margin", icon: Wallet, needsAi: false },
      ...(page.id ? [{ id: "write-quote", label: "Write a customer message", icon: MessageSquareText, needsAi: true }] : [{ id: "write-intro", label: "Write the introduction", icon: MessageSquareText, needsAi: true }]),
      { id: "import", label: "Import a supplier confirmation", icon: ScanLine, needsAi: true },
      { id: "chat:What details are still missing from this quotation, and what would make it more convincing?", label: "What's missing?", icon: Lightbulb, needsAi: true },
    ];
  }
  if (page.kind === "customer") return [
    { id: "chat:Summarize this customer: their history with us, preferences, open quotations and what to do next.", label: "Summarize this customer", icon: Users, needsAi: true },
    { id: "write-customer", label: "Draft a follow-up", icon: MessageSquareText, needsAi: true },
    { id: "chat:Based on this customer's history and preferences, suggest 3 trip ideas we could propose next.", label: "Suggest next trips", icon: Lightbulb, needsAi: true },
  ];
  if (page.kind === "analytics" || page.kind === "overview" || page.kind === "quotes") return [
    { id: "chat:Explain how the business is performing: conversion, revenue, margin and the trend over recent months.", label: "Explain performance", icon: BarChart3, needsAi: true },
    { id: "chat:What should we focus on this week to win more quotations? Be specific.", label: "What to focus on", icon: Lightbulb, needsAi: true },
    { id: "chat:Which destinations perform best and worst, and why might that be?", label: "Best destinations", icon: CalendarDays, needsAi: true },
  ];
  if (page.kind === "library") return [
    { id: "chat:Looking at our library, which reusable templates (packages, policies, descriptions) are we missing? Suggest the 5 most valuable.", label: "Suggest templates", icon: FileStack, needsAi: true },
    { id: "write-policy", label: "Draft a cancellation policy", icon: ScrollText, needsAi: true },
  ];
  return [
    { id: "go:/dashboard/home?tool=quote", label: "Build a quotation from a request", icon: Sparkles, needsAi: true },
    { id: "go:/dashboard/home?tool=import", label: "Import screenshots or PDFs", icon: ScanLine, needsAi: true },
    { id: "chat:What can TripQuote AI help me with?", label: "What can you do?", icon: Lightbulb, needsAi: true },
  ];
}

export function CopilotPanel({ defaultMarkup }: { defaultMarkup: number }) {
  const { open, setOpen, page, bridge, pendingAction, clearPending } = useCopilot();
  const router = useRouter();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [view, setView] = useState<"chat" | "history">("chat");
  const [history, setHistory] = useState<ConversationLite[] | null>(null);
  const [streaming, setStreaming] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);
  const loadStatus = useCallback(async () => { try { setStatus(await fetchAiStatus()); } catch { /* keep previous */ } }, []);
  useEffect(() => { if (open) { void loadStatus(); requestAnimationFrame(() => textarea.current?.focus()); } }, [open, loadStatus]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }, [items]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setOpen(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, setOpen]);

  const patch = useCallback((id: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? ({ ...x, ...p } as Item) : x))), []);
  const ai = status?.available ?? false;
  const actions = useMemo(() => actionsFor(page, bridge), [page, bridge]);

  // ── Chat ──
  const send = useCallback(async (text: string) => {
    const message = text.trim();
    if (!message || streaming) return;
    setView("chat");
    const prior = items.filter((i): i is Extract<Item, { kind: "user" | "assistant" }> => (i.kind === "user" || i.kind === "assistant") && !("error" in i && i.error)).slice(-10).map((i) => ({ role: i.kind, content: i.text }));
    const aid = uid();
    setItems((xs) => [...xs, { id: uid(), kind: "user", text: message }, { id: aid, kind: "assistant", text: "", streaming: true, prompt: message }]);
    setInput("");
    setStreaming(true);
    const ac = new AbortController();
    abort.current = ac;
    try {
      const { headers } = await aiStream("/api/ai/chat", {
        conversation_id: conversationId,
        message,
        page: { kind: page.kind, id: page.id },
        draft: bridge ? bridge.getOutline() : null,
        history: conversationId ? [] : prior,
      }, (t) => patch(aid, { text: t }), ac.signal);
      const cid = headers.get("X-Conversation-Id");
      if (cid) setConversationId(cid);
      patch(aid, { streaming: false });
    } catch (e) {
      const partial = (e as { partial?: string }).partial;
      patch(aid, { streaming: false, ...(partial ? { text: partial } : {}), ...(e instanceof AiClientError && e.code === "aborted" ? {} : { error: e instanceof Error ? e.message : "Something went wrong." }) });
      if (e instanceof AiClientError && (e.code === "not_configured" || e.code === "forbidden" || e.code === "quota")) void loadStatus();
    } finally {
      setStreaming(false);
    }
  }, [streaming, items, conversationId, page, bridge, patch, loadStatus]);

  // ── Quick actions ──
  const runReview = useCallback(async () => {
    if (!bridge) return;
    const id = uid();
    setItems((xs) => [...xs, { id, kind: "review", loading: true, fixed: [] }]);
    try {
      const res = await aiPost<{ findings: ReviewFinding[]; ai: { summary: string } | null; aiUnavailable?: string }>("/api/ai/review", { outline: bridge.getOutline(), ai });
      patch(id, { loading: false, findings: res.findings, summary: res.ai?.summary ?? null, note: res.aiUnavailable });
    } catch (e) {
      patch(id, { loading: false, error: e instanceof Error ? e.message : "Review failed." });
    }
  }, [bridge, ai, patch]);

  const runItinerary = useCallback(async () => {
    if (!bridge) return;
    const o = bridge.getOutline();
    const id = uid();
    if (!o.destination.trim()) { toast.error("Add a destination to the quotation first."); return; }
    setItems((xs) => [...xs, { id, kind: "itinerary", loading: true, destination: o.destination }]);
    try {
      const res = await aiPost<{ days: AiDay[] }>("/api/ai/itinerary", {
        mode: "full", destination: o.destination, title: o.title, start_date: o.start_date, end_date: o.end_date,
        days: o.trip_profile.nights ? o.trip_profile.nights + 1 : null, adults: o.adults, children: o.children,
        style: o.trip_profile.package_type ?? null, hotels: o.items.filter((i) => i.category === "hotel" && i.title).map((i) => i.title).slice(0, 10),
      });
      patch(id, { loading: false, days: res.days });
    } catch (e) {
      patch(id, { loading: false, error: e instanceof Error ? e.message : "Couldn't draft the itinerary." });
    }
  }, [bridge, patch]);

  const runImport = useCallback(async (files: File[]) => {
    if (!files.length) return;
    const id = uid();
    setView("chat");
    setItems((xs) => [...xs, { id, kind: "import", loading: true, files: files.map((f) => f.name) }]);
    const form = new FormData();
    files.slice(0, 5).forEach((f) => form.append("files", f));
    try {
      const res = await aiUpload<{ result: ImportResult; files: string[] }>("/api/ai/import", form);
      patch(id, { loading: false, result: res.result, rows: rowsFromImport(res.result), files: res.files });
    } catch (e) {
      patch(id, { loading: false, error: e instanceof Error ? e.message : "Import failed." });
    }
  }, [patch]);

  const runAction = useCallback((actionId: string) => {
    setView("chat");
    if (actionId.startsWith("chat:")) return void send(actionId.slice(5));
    if (actionId.startsWith("go:")) { router.push(actionId.slice(3)); return; }
    if (actionId === "review") return void runReview();
    if (actionId === "itinerary") return void runItinerary();
    if (actionId === "pricing") return setItems((xs) => [...xs, { id: uid(), kind: "pricing" }]);
    if (actionId === "import") return fileInput.current?.click();
    if (actionId === "write-quote") return setItems((xs) => [...xs, { id: uid(), kind: "write", quoteId: page.id, defaultKind: "customer_message", kinds: ["customer_message", "follow_up", "email", "whatsapp", "description"] }]);
    if (actionId === "write-intro") return setItems((xs) => [...xs, { id: uid(), kind: "write", defaultKind: "description", kinds: ["description"] }]);
    if (actionId === "write-customer") return setItems((xs) => [...xs, { id: uid(), kind: "write", customerId: page.id, defaultKind: "follow_up", kinds: ["follow_up", "customer_message", "email", "whatsapp"] }]);
    if (actionId === "write-policy") return setItems((xs) => [...xs, { id: uid(), kind: "write", defaultKind: "policy", kinds: ["policy", "description"] }]);
  }, [send, router, runReview, runItinerary, page.id]);

  // Actions launched from elsewhere (e.g. the editor's AI menu) run once the panel is open.
  useEffect(() => {
    if (open && pendingAction && status) { runAction(pendingAction); clearPending(); }
  }, [open, pendingAction, status, runAction, clearPending]);

  function newChat() {
    abort.current?.abort();
    setItems([]);
    setConversationId(null);
    setView("chat");
  }
  async function showHistory() {
    setView("history");
    const r = await listConversations();
    setHistory(r.ok ? r.items : []);
  }
  async function openConversation(c: ConversationLite) {
    const r = await getConversation(c.id);
    if (!r.ok) return toast.error(r.error);
    setConversationId(c.id);
    setItems(r.messages.map((m) => (m.role === "user" ? { id: uid(), kind: "user" as const, text: m.content } : { id: uid(), kind: "assistant" as const, text: m.content })));
    setView("chat");
  }

  function applyFix(itemId: string, f: ReviewFinding) {
    if (!bridge || !f.fix) return;
    bridge.applyFix(f.fix);
    setItems((xs) => xs.map((x) => (x.id === itemId && x.kind === "review" ? { ...x, fixed: [...x.fixed, f.id] } : x)));
    toast.success(f.fix.label, { action: { label: "Undo", onClick: () => bridge.undo() } });
  }

  if (!mounted) return null;

  return (
    <>
      <div className={cn("fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px] transition-opacity duration-200 xl:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")} onClick={() => setOpen(false)} aria-hidden />
      <aside
        role="complementary"
        aria-label="TripQuote AI"
        inert={!open}
        className={cn("fixed inset-y-0 right-0 z-50 flex w-full flex-col border-s bg-background shadow-2xl transition-transform duration-[260ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] sm:w-[440px] xl:shadow-[0_0_0_1px_var(--border),-24px_0_48px_-24px_rgba(0,0,0,0.18)]", open ? "translate-x-0" : "translate-x-full")}
        style={{ maxWidth: "100vw", ["--copilot-w" as string]: `${PANEL_W}px` }}
      >
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-3">
          <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-[#7c6cf0] to-[#3355d6] text-white shadow-sm"><Sparkles className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-tight">TripQuote AI</p>
            <p className="truncate text-[11px] text-muted-foreground">{view === "history" ? "Conversation history" : `On ${bridge?.title ? `“${bridge.title}”` : page.label}`}</p>
          </div>
          <Button variant="ghost" size="icon" className="size-8" onClick={view === "history" ? () => setView("chat") : showHistory} aria-label={view === "history" ? "Back to chat" : "Conversation history"} title="History"><History className="size-4" /></Button>
          <Button variant="ghost" size="icon" className="size-8" onClick={newChat} aria-label="New conversation" title="New conversation"><Plus className="size-4" /></Button>
          <Button variant="ghost" size="icon" className="size-8" onClick={() => setOpen(false)} aria-label="Close TripQuote AI" title="Close (Esc)"><X className="size-4" /></Button>
        </div>

        {/* Body */}
        <div ref={scroller} className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {view === "history" ? (
            <HistoryList items={history} onOpen={openConversation} onDelete={async (c) => { const r = await deleteConversation(c.id); if (r.ok) { setHistory((h) => h?.filter((x) => x.id !== c.id) ?? null); if (conversationId === c.id) newChat(); } else toast.error(r.error); }} />
          ) : (
            <>
              {!items.length && (
                <div className="animate-[fade-up_250ms_ease-out] space-y-4">
                  <div>
                    <p className="text-[15px] font-semibold">How can I help{bridge?.title ? " with this quotation" : ""}?</p>
                    <p className="mt-0.5 text-[12.5px] text-muted-foreground">I can see {bridge?.title ? `“${bridge.title}”` : page.label.toLowerCase()} and only what you&apos;re allowed to see. I draft and explain — you decide what to apply.</p>
                  </div>
                  {status && !ai && <AiUnavailable reason={status.reason ?? ""} code={status.reasonCode} canManage={status.canManage} />}
                  {!status && <div className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Checking AI availability…</div>}
                  <div className="grid gap-2">
                    {actions.map((a) => {
                      const disabled = a.needsAi && !ai;
                      return (
                        <button key={a.id} type="button" disabled={disabled || !status} onClick={() => runAction(a.id)} className="group flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-start text-[13px] transition-[border-color,box-shadow,transform] hover:-translate-y-px hover:border-primary/40 hover:shadow-sm disabled:pointer-events-none disabled:opacity-50">
                          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><a.icon className="size-3.5" /></span>
                          <span className="flex-1 font-medium">{a.label}</span>
                          {!a.needsAi && <span className="text-[10.5px] text-muted-foreground">Instant</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {items.map((it) => <ItemView key={it.id} item={it} bridge={bridge} defaultMarkup={defaultMarkup} patch={patch} onRetry={(p) => send(p)} onFix={(f) => applyFix(it.id, f)} onExplainPricing={() => send("Explain the pricing of this quotation: where the profit comes from, which services have low or high markup, and what I could adjust. Use the figures exactly as given.")} ai={ai} router={router} />)}
            </>
          )}
        </div>

        {/* Composer */}
        {view === "chat" && (
          <div className="shrink-0 border-t bg-card/60 p-3">
            {items.length > 0 && !streaming && (
              <div className="scroll-thin -mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
                {actions.slice(0, 4).map((a) => (
                  <button key={a.id} type="button" disabled={a.needsAi && !ai} onClick={() => runAction(a.id)} className="shrink-0 rounded-full border bg-card px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">{a.label}</button>
                ))}
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex items-end gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm focus-within:border-primary/60 focus-within:ring-3 focus-within:ring-primary/10">
              <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void runImport(f); }} />
              <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" disabled={!ai} onClick={() => fileInput.current?.click()} aria-label="Attach screenshots or PDFs" title="Attach screenshots or PDFs (Smart Import)"><Paperclip className="size-4" /></Button>
              <textarea
                ref={textarea}
                value={input}
                onChange={(e) => { setInput(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`; }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(input); } }}
                rows={1}
                maxLength={4000}
                disabled={!ai}
                placeholder={ai ? "Ask anything about this page…" : "TripQuote AI isn't connected yet"}
                aria-label="Message TripQuote AI"
                className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1 py-1.5 text-[13.5px] outline-none placeholder:text-muted-foreground/70"
              />
              {streaming ? (
                <Button type="button" size="icon" variant="secondary" className="size-8 shrink-0" onClick={() => abort.current?.abort()} aria-label="Stop"><Square className="size-3.5" /></Button>
              ) : (
                <Button type="submit" size="icon" className="size-8 shrink-0" disabled={!input.trim() || !ai} aria-label="Send"><ArrowUp className="size-4" /></Button>
              )}
            </form>
            <p className="mt-1.5 flex items-center justify-between px-1 text-[10.5px] text-muted-foreground">
              <span>AI can be wrong — verify prices, dates and requirements.</span>
              {status?.canManage && <Link href="/dashboard/ai/settings" className="inline-flex items-center gap-1 hover:text-foreground"><Settings2 className="size-3" /> Settings</Link>}
            </p>
          </div>
        )}
      </aside>
    </>
  );
}

function HistoryList({ items, onOpen, onDelete }: { items: ConversationLite[] | null; onOpen: (c: ConversationLite) => void; onDelete: (c: ConversationLite) => void }) {
  if (!items) return <Thinking label="Loading conversations…" lines={2} />;
  if (!items.length) return <p className="py-10 text-center text-sm text-muted-foreground">No saved conversations yet.</p>;
  return (
    <ul className="space-y-1">
      {items.map((c) => (
        <li key={c.id} className="group flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted/60">
          <button type="button" onClick={() => onOpen(c)} className="min-w-0 flex-1 text-start">
            <p className="truncate text-[13px] font-medium">{c.title}</p>
            <p className="truncate text-[11px] text-muted-foreground">{c.context?.label ? `${c.context.label} · ` : ""}{new Date(c.updated_at).toLocaleDateString()}</p>
          </button>
          <Button variant="ghost" size="icon" className="size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onDelete(c)} aria-label={`Delete “${c.title}”`}><Trash2 className="size-3.5" /></Button>
        </li>
      ))}
    </ul>
  );
}

function CardShell({ title, icon: Icon, children, badge = true }: { title: string; icon: typeof Sparkles; children: React.ReactNode; badge?: boolean }) {
  return (
    <div className="animate-[fade-up_220ms_ease-out] rounded-xl border bg-card p-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-[13px] font-semibold"><Icon className="size-4 text-primary" /> {title}</p>
        {badge && <AiBadge />}
      </div>
      {children}
    </div>
  );
}

function ItemView({ item, bridge, defaultMarkup, patch, onRetry, onFix, onExplainPricing, ai, router }: {
  item: Item; bridge: CopilotQuoteBridge | null; defaultMarkup: number; patch: (id: string, p: Partial<Item>) => void;
  onRetry: (prompt: string) => void; onFix: (f: ReviewFinding) => void; onExplainPricing: () => void; ai: boolean; router: ReturnType<typeof useRouter>;
}) {
  const [copied, setCopied] = useState(false);
  if (item.kind === "user") return <div className="ms-10 animate-[fade-up_160ms_ease-out] whitespace-pre-wrap rounded-2xl rounded-ee-md bg-primary px-3.5 py-2 text-[13.5px] text-primary-foreground">{item.text}</div>;

  if (item.kind === "assistant") {
    return (
      <div className="group animate-[fade-up_160ms_ease-out]">
        {item.text ? (
          <div className="text-[13.5px] [&>div]:text-[13.5px] [&_li]:leading-relaxed [&_p]:my-1.5 [&_ol]:my-1.5 [&_ul]:my-1.5" dir="auto">
            <Markdown source={item.text} />
            {item.streaming && <span className="ms-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-[caret-blink_1s_steps(1)_infinite] bg-foreground/70" aria-hidden />}
          </div>
        ) : item.streaming ? <Thinking label="Thinking…" lines={2} /> : null}
        {item.error && <div className="mt-2"><ErrorNote message={item.error} action={item.prompt ? <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onRetry(item.prompt!)}><RotateCcw className="size-3.5" /> Try again</Button> : undefined} /></div>}
        {!item.streaming && item.text && (
          <div className="mt-1 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px] text-muted-foreground" onClick={async () => { await navigator.clipboard.writeText(item.text); setCopied(true); setTimeout(() => setCopied(false), 1200); }}>{copied ? <Check className="size-3" /> : <Copy className="size-3" />} {copied ? "Copied" : "Copy"}</Button>
            {item.prompt && <Button variant="ghost" size="sm" className="h-6 px-1.5 text-[11px] text-muted-foreground" onClick={() => onRetry(item.prompt!)}><RotateCcw className="size-3" /> Regenerate</Button>}
          </div>
        )}
      </div>
    );
  }

  if (item.kind === "review") {
    return (
      <CardShell title="Quotation review" icon={ClipboardCheck} badge={false}>
        {item.loading ? <Thinking label={ai ? "Checking dates, travelers, services and pricing…" : "Running automatic checks…"} /> : item.error ? <ErrorNote message={item.error} /> : (
          <div className="space-y-3">
            {item.summary && <p className="text-[12.5px] leading-relaxed text-muted-foreground"><AiBadge label="AI" className="me-1.5" />{item.summary}</p>}
            <ReviewList findings={item.findings ?? []} onFix={bridge ? onFix : undefined} fixed={new Set(item.fixed)} />
            {item.note && <p className="text-[11.5px] text-muted-foreground">{item.note}</p>}
            <p className="text-[11px] text-muted-foreground">Checks marked without “AI” are TripQuote rules and always run.</p>
          </div>
        )}
      </CardShell>
    );
  }

  if (item.kind === "itinerary") {
    return (
      <CardShell title={`Itinerary · ${item.destination}`} icon={CalendarDays}>
        {item.loading ? <Thinking label="Designing the days…" lines={4} /> : item.error ? <ErrorNote message={item.error} /> : item.days ? (
          <div className="space-y-3">
            <DayList days={item.days} onChange={(days) => patch(item.id, { days })} destination={item.destination} compact />
            {bridge && (
              <div className="flex flex-wrap gap-2 border-t pt-3">
                <Button size="sm" disabled={item.inserted || !item.days.length} onClick={() => { bridge.addDays(item.days!, "append"); patch(item.id, { inserted: true }); toast.success(`Added ${item.days!.length} days — review before sending`, { action: { label: "Undo", onClick: () => bridge.undo() } }); }}>{item.inserted ? <><Check className="size-3.5" /> Inserted</> : "Insert into quotation"}</Button>
                {!item.inserted && <Button size="sm" variant="outline" onClick={() => { if (!confirm("Replace the quotation's current itinerary with this draft?")) return; bridge.addDays(item.days!, "replace"); patch(item.id, { inserted: true }); toast.success("Itinerary replaced", { action: { label: "Undo", onClick: () => bridge.undo() } }); }}>Replace existing</Button>}
              </div>
            )}
          </div>
        ) : null}
      </CardShell>
    );
  }

  if (item.kind === "import") {
    const items = item.rows ? rowsToItems(item.rows) : [];
    return (
      <CardShell title={`Smart import · ${item.files.length} file${item.files.length > 1 ? "s" : ""}`} icon={ScanLine}>
        {item.loading ? <Thinking label="Reading your documents…" lines={4} /> : item.error ? <ErrorNote message={item.error} /> : item.result && item.rows ? (
          <div className="space-y-3">
            <ImportResults result={item.result} files={item.files} rows={item.rows} onRows={(rows) => patch(item.id, { rows })} defaultMarkup={defaultMarkup} compact />
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {bridge ? (
                <Button size="sm" disabled={!items.length || item.applied} onClick={() => { bridge.addItems(items); patch(item.id, { applied: true }); toast.success(`Added ${items.length} service${items.length > 1 ? "s" : ""} — check before sending`, { action: { label: "Undo", onClick: () => bridge.undo() } }); }}>{item.applied ? <><Check className="size-3.5" /> Added</> : `Add ${items.length} to this quotation`}</Button>
              ) : (
                <Button size="sm" disabled={!items.length} onClick={() => { const t = item.result!.trip; writeHandoff({ target: "new", source: "smart_import", fields: { destination: t.destination ?? undefined, start_date: t.start_date, end_date: t.end_date, adults: t.adults, children: t.children, currency: item.result!.currency, title: t.destination ? `${t.destination} trip` : undefined }, items, checks: [...item.result!.warnings, ...item.result!.missing].slice(0, 6) }); router.push(handoffUrl("new")); }}>Open as new quotation</Button>
              )}
            </div>
          </div>
        ) : null}
      </CardShell>
    );
  }

  if (item.kind === "write") {
    return (
      <CardShell title="Writing assistant" icon={MessageSquareText} badge={false}>
        <Writer quoteId={item.quoteId} customerId={item.customerId} defaultKind={item.defaultKind} kinds={item.kinds} compact onUseAsIntro={bridge ? (t) => { bridge.setIntro(t); toast.success("Introduction updated", { action: { label: "Undo", onClick: () => bridge.undo() } }); } : undefined} />
      </CardShell>
    );
  }

  if (item.kind === "pricing" && bridge) return <PricingCard bridge={bridge} onExplain={onExplainPricing} ai={ai} />;
  return null;
}

/** Deterministic pricing breakdown — every number from TripQuote's pricing engine, none from the AI. */
function PricingCard({ bridge, onExplain, ai }: { bridge: CopilotQuoteBridge; onExplain: () => void; ai: boolean }) {
  const o = bridge.getOutline();
  const t = calculateQuote({ items: o.items, discount_type: o.discount_type, discount_value: o.discount_value, tax_rate: o.tax_rate, adults: o.adults, children: o.children });
  const by = new Map<string, { cost: number; price: number }>();
  for (const i of o.items) {
    const c = by.get(i.category) ?? { cost: 0, price: 0 };
    c.cost += i.quantity * i.unit_cost;
    c.price += i.quantity * i.unit_price;
    by.set(i.category, c);
  }
  const m = (n: number) => formatMoney(n, o.currency || "USD");
  return (
    <CardShell title="Pricing & margin" icon={Wallet} badge={false}>
      <p className="mb-2 text-[11px] text-muted-foreground">Calculated by TripQuote · private to your agency</p>
      <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
        {[["Customer total", m(t.total)], ["Per traveler", m(t.per_traveler)], ["Supplier cost", m(t.total_cost)], ["Profit", m(t.profit)], ["Margin", `${t.margin_pct.toFixed(1)}%`], ["Markup", `${t.markup_pct.toFixed(1)}%`]].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-muted/60 px-2.5 py-1.5"><dt className="text-[10.5px] text-muted-foreground">{k}</dt><dd className={cn("font-semibold tabular-nums", k === "Profit" && (t.profit < 0 ? "text-danger" : "text-success"))}>{v}</dd></div>
        ))}
      </dl>
      {by.size > 0 && (
        <table className="mt-3 w-full text-[12px]">
          <thead><tr className="text-[10.5px] text-muted-foreground"><th className="py-1 text-start font-medium">Category</th><th className="text-end font-medium">Cost</th><th className="text-end font-medium">Price</th><th className="text-end font-medium">Markup</th></tr></thead>
          <tbody>
            {[...by].map(([c, v]) => {
              const mk = v.cost > 0 ? ((v.price - v.cost) / v.cost) * 100 : 0;
              return <tr key={c} className="border-t"><td className="py-1">{CATEGORIES[c as ItemCategory]?.plural ?? c}</td><td className="text-end tabular-nums">{m(v.cost)}</td><td className="text-end tabular-nums">{m(v.price)}</td><td className={cn("text-end tabular-nums", mk < 0 && "text-danger")}>{mk.toFixed(1)}%</td></tr>;
            })}
          </tbody>
        </table>
      )}
      {ai && <Button size="sm" variant="outline" className="mt-3 h-7 text-xs" onClick={onExplain}><Sparkles className="size-3.5" /> Ask AI to explain</Button>}
    </CardShell>
  );
}
