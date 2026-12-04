"use client";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { FileText, History, ImageIcon, Pencil, Plus, ScanLine, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { looksLikeSupplierText, routeCommand, type HomeIntent, type Suggestion } from "@/lib/home/intent";
import { parseTripBrief, type TripBrief } from "@/lib/home/workspace";
import { setHomeHandoff } from "@/lib/home/handoff";
import { aiPost, aiStream, aiUpload, AiClientError, handoffUrl, writeHandoff } from "@/lib/ai/client";
import { addDays } from "@/lib/trip-profile";
import { CURRENCY_CODES, formatMoney } from "@/lib/currency";
import { CATEGORIES } from "@/lib/quote-config";
import type { AiDay, ImportResult, QuoteDraft } from "@/lib/ai/schemas";
import { normalizeRows, rowFromService, rowsCurrency, rowsFromImport, rowsToItems, type ImportRow } from "@/lib/ai/import-rows";
import { applyPricing, compareVerdict, convertRows, describeFollowUp, parseFollowUp, removalTargets, summarizeOffers } from "@/lib/home/followups";
import { homeDepartures, homePackages, homeQuotes, homeSearch } from "@/app/dashboard/home/actions";
import { homeExpiring, homeLastDraft, homePayments, homeRevenue, saveTurn } from "@/app/dashboard/home/workspace-actions";
import { importRates } from "@/app/dashboard/home/import-actions";
import { saveLibraryItem } from "@/app/dashboard/library/actions";
import { renameConversation } from "@/app/dashboard/ai/actions";
import dynamic from "next/dynamic";

const PreviewPane = dynamic(() => import("./preview-pane").then((m) => m.PreviewPane), { ssr: false, loading: () => <div className="hidden h-[calc(100dvh-2rem)] animate-pulse rounded-2xl border bg-card xl:block" aria-hidden /> });
import { useOnboardingOptional } from "@/components/onboarding/provider";
import { notifySuccess } from "@/components/motion";
import type { CommandApi, HomeAi } from "./model";
import { Composer, TOOL_IDS, TOOLS, type ComposerApi, type Submission, type ToolId } from "./composer";
import { BlockView, type BlockHandlers } from "./blocks";
import type { ImportAction, ImportHandlers } from "./import-block";
import { HOME_RESET_EVENT, notifyChats, OPEN_HISTORY_EVENT } from "./chat-history";
import { requestKey, uid, type AttachedFile, type Block, type ImportData, type PreviewTarget, type Turn } from "./model";
import { usePresence } from "@/components/motion/hooks";

export interface WorkspaceProps {
  greeting: React.ReactNode;
  examples: string[];
  ai: HomeAi;
  currency: string;
  defaultMarkup: number;
  quotes: { id: string; title: string }[];
  /** Dashboard sections shown under the composer until a conversation starts. */
  dashboard: React.ReactNode;
  resume?: React.ReactNode;
  /** Lets Home's quick actions attach files or pick a saved package through the composer. */
  apiRef?: React.Ref<CommandApi>;
}

const FREE_FIGURES = new Set<HomeIntent["kind"]>(["revenue", "payments", "expiring", "departures", "quotes", "continue_last"]);
const TOOL_INTENT: Record<Exclude<ToolId, "auto" | "write" | "import">, (text: string) => HomeIntent> = {
  ask: (t) => ({ kind: "ask_ai", question: t }),
  quote: (t) => ({ kind: "ai_quote", request: t }),
  itinerary: (t) => ({ kind: "ai_itinerary", request: t }),
  // Business Analytics: figures TripQuote can calculate are free; anything else goes to the AI analyst.
  analytics: (t) => { const s = routeCommand(t)[0]; return s && FREE_FIGURES.has(s.intent.kind) ? s.intent : { kind: "ask_ai", question: t }; },
  search: (t) => ({ kind: "search", scope: "all", term: t.slice(0, 80) }),
};
const AI_KINDS = new Set<HomeIntent["kind"]>(["ai_quote", "ai_itinerary", "ai_import", "ask_ai"]);
const IMAGE = /^image\//;
const msg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const attached = (list: File[]): AttachedFile[] => list.map((f) => ({ name: f.name, type: f.type, size: f.size, url: IMAGE.test(f.type) ? URL.createObjectURL(f) : undefined }));
/** Import results are saved with the chat — never the files (and the extraction never returns passenger data). */
const importMeta = (note: string, d: ImportData) => ({ kind: "import", note: note.slice(0, 500), result: { ...d.result, services: [] }, files: d.files, rows: d.rows.slice(0, 40), removed: (d.removed ?? []).slice(0, 20), target: d.target ?? null });
type DoneImport = Extract<Block, { type: "import" }> & { data: { state: "done"; data: ImportData } };

export function AiWorkspace(p: WorkspaceProps) {
  const router = useRouter();
  const params = useSearchParams();
  const onboarding = useOnboardingOptional();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [tool, setTool] = useState<ToolId>("auto");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [loadingConv, setLoadingConv] = useState(false);
  const [aiUsed, setAiUsed] = useState(p.ai.used);
  const [target, setTarget] = useState<{ id: string; title: string } | null>(null);
  const [dropping, setDropping] = useState(false);
  const composer = useRef<ComposerApi>(null);
  const abort = useRef<AbortController | null>(null);
  const convRef = useRef<string | null>(null);
  convRef.current = conversationId;
  const turnsRef = useRef<Turn[]>([]);
  turnsRef.current = turns;
  const endRef = useRef<HTMLDivElement>(null);
  const files = useRef(new Map<string, File[]>()); // import retries / regenerate without re-attaching (this tab only)
  const urls = useRef<string[]>([]); // thumbnail object URLs, revoked on reset
  const chatPage = useRef<"overview" | "analytics">("overview");
  const active = turns.length > 0 || loadingConv;
  const ai = useMemo<HomeAi>(() => ({ ...p.ai, used: aiUsed }), [p.ai, aiUsed]);

  // ── URL ⇄ state (no navigation: the URL just remembers the open conversation) ──
  const setUrl = useCallback((c: string | null) => {
    const u = new URL(window.location.href);
    for (const k of ["c", "new", "tool", "q", "quote"]) u.searchParams.delete(k);
    if (c) u.searchParams.set("c", c);
    window.history.replaceState(null, "", u.pathname + u.search + u.hash);
  }, []);

  const reset = useCallback(() => {
    abort.current?.abort();
    loadToken.current++;
    convRef.current = null;
    saving.current = Promise.resolve();
    setLoadingConv(false);
    setTurns([]); setConversationId(null); setTitle(""); setPreview(null); setConsent(false); setTool("auto"); setBusy(false);
    urls.current.forEach((u) => URL.revokeObjectURL(u)); urls.current = []; files.current.clear();
    setUrl(null);
    requestAnimationFrame(() => composer.current?.focus());
  }, [setUrl]);

  const patchBlock = useCallback((t: PreviewTarget, fn: (b: Block) => Block) => {
    setTurns((ts) => ts.map((x) => (x.id === t.turnId ? { ...x, blocks: x.blocks.map((b, i) => (i === t.index ? fn(b) : b)) } : x)));
  }, []);
  const pushAssistant = useCallback((blocks: Block[]): string => {
    const id = uid();
    setTurns((ts) => [...ts, { id, role: "assistant", blocks }]);
    return id;
  }, []);

  // Saves run one after another, so quick successive commands land in the same conversation
  // (the first save creates it; the next ones must wait for its id).
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const persist = useCallback((user: string, assistant: string, meta: Record<string, unknown>) => {
    saving.current = saving.current.then(async () => {
      const r = await saveTurn({ conversation_id: convRef.current, user: user.slice(0, 4000) || "…", assistant: assistant.slice(0, 4000), meta }).catch(() => null);
      if (r?.conversationId && r.conversationId !== convRef.current) {
        convRef.current = r.conversationId;
        setConversationId(r.conversationId);
        setTitle((t) => t || user.slice(0, 80));
        setUrl(r.conversationId);
        notifyChats();
      }
    });
    return saving.current;
  }, [setUrl]);

  // ── Free intents → interactive cards ──
  /** Saved with the turn so a reopened chat shows the card instantly (marked with its time; Refresh reloads it). */
  const snap = (intent: HomeIntent, data: unknown) => ({ kind: "results", intent, data, at: new Date().toISOString() });
  const runFree = useCallback(async (intent: HomeIntent, at: PreviewTarget, userText: string, save = true) => {
    const done = <T,>(data: T) => ({ state: "done" as const, data });
    try {
      switch (intent.kind) {
        case "search": {
          const r = await homeSearch(intent.scope, intent.term);
          patchBlock(at, (b) => ({ ...b, data: done(r) }) as Block);
          if (save) void persist(userText, `Searched the workspace for “${intent.term}”: ${r.length ? r.slice(0, 8).map((x) => `${x.title} (${x.subtitle})`).join("; ") : "nothing found"}.`, snap(intent, r.slice(0, 12)));
          return;
        }
        case "quotes": case "departures": case "expiring": case "package_quote": {
          const r = intent.kind === "quotes" ? await homeQuotes(intent.filter) : intent.kind === "departures" ? await homeDepartures(intent.from, intent.to) : intent.kind === "expiring" ? await homeExpiring(intent.from, intent.to) : await homePackages(intent.term);
          patchBlock(at, (b) => ({ ...b, data: done(r) }) as Block);
          if (save) void persist(userText, `Listed ${r.length} result${r.length === 1 ? "" : "s"}: ${r.slice(0, 10).map((x) => `${x.title} (${x.subtitle}${x.date ? `, ${x.date}` : ""})`).join("; ") || "none"}.`, snap(intent, r.slice(0, 12)));
          return;
        }
        case "revenue": {
          const r = await homeRevenue(intent.from, intent.to, intent.label);
          patchBlock(at, (b) => ({ ...b, data: done(r) }) as Block);
          if (save && r) void persist(userText, `Revenue ${r.label} (${r.from} to ${r.to}), calculated by TripQuote: ${formatMoney(r.total.value, r.base)} from ${r.count} accepted quotations; previous period ${formatMoney(r.previous.value, r.base)} from ${r.previousCount}.`, snap(intent, r.daily.length > 62 ? { ...r, daily: [] } : r));
          return;
        }
        case "payments": {
          const r = await homePayments();
          patchBlock(at, (b) => ({ ...b, data: done(r) }) as Block);
          if (save) void persist(userText, r.ready ? `${r.rows.length} unpaid payment${r.rows.length === 1 ? "" : "s"}${r.rows.filter((x) => x.overdue).length ? `, ${r.rows.filter((x) => x.overdue).length} overdue` : ""}: ${r.rows.slice(0, 10).map((x) => `${x.quote?.title ?? "Quotation"} ${x.label} ${formatMoney(x.amount, x.currency)} due ${x.due_date ?? "—"}`).join("; ") || "none"}.` : "Payment schedules aren't set up yet.", snap(intent, { ...r, rows: r.rows.slice(0, 15) }));
          return;
        }
        case "continue_last": {
          const r = await homeLastDraft();
          patchBlock(at, (b) => ({ ...b, data: done(r) }) as Block);
          if (save) void persist(userText, r ? `Your last draft is “${r.title}” (${r.subtitle}).` : "No drafts in progress.", snap(intent, r));
          return;
        }
      }
    } catch (e) {
      patchBlock(at, (b) => ({ ...b, data: { state: "error", error: msg(e, "Couldn't load that — check your connection and try again.") } }) as Block);
    }
  }, [patchBlock, persist]);

  const freeBlock = (intent: HomeIntent): Block | null => {
    const loading = { state: "loading" as const };
    switch (intent.kind) {
      case "search": return { type: "results", intent, title: `Results for “${intent.term}”`, empty: `Nothing in your workspace matches “${intent.term}”.`, data: loading };
      case "quotes": return { type: "results", intent, title: { recent: "Recent quotations", draft: "Unfinished drafts", expiring: "Expiring in the next 7 days", accepted: "Recently accepted" }[intent.filter], empty: "Nothing here yet.", data: loading, more: { label: "All quotations", href: "/dashboard/quotes" } };
      case "departures": return { type: "results", intent, title: `Travelling ${intent.label}`, empty: `No trips start ${intent.label}.`, data: loading, more: { label: "Open calendar", href: "/dashboard/calendar" } };
      case "expiring": return { type: "results", intent, title: `Expiring ${intent.label}`, empty: `No sent quotations expire ${intent.label}.`, data: loading, more: { label: "All quotations", href: "/dashboard/quotes?tab=open" } };
      case "package_quote": return { type: "results", intent, title: intent.term ? `Packages matching “${intent.term}”` : "Saved packages", empty: "No saved packages yet. Open a quotation and choose “Save as reusable package”.", data: loading, packages: true, more: { label: "Travel packages", href: "/dashboard/packages" } };
      case "revenue": return { type: "revenue", intent, data: loading };
      case "payments": return { type: "payments", intent, data: loading };
      case "continue_last": return { type: "continue", intent, data: loading };
      default: return null;
    }
  };

  // ── AI tools ──
  const spend = () => setAiUsed((u) => u + 1);

  const runQuoteDraft = useCallback(async (request: string, at: PreviewTarget, userText: string) => {
    const ac = new AbortController(); abort.current = ac; setBusy(true);
    try {
      const res = await aiPost<{ draft: QuoteDraft; injection: boolean }>("/api/ai/quote-draft", { request, currency: p.currency }, ac.signal);
      const d = res.draft;
      if (d.start_date && !d.end_date && d.nights) d.end_date = addDays(d.start_date, d.nights);
      spend();
      patchBlock(at, (b) => ({ ...b, data: { state: "done", data: { draft: d, injection: res.injection } } }) as Block);
      if (window.matchMedia("(min-width: 1280px)").matches) setPreview(at);
      void persist(userText, `Drafted a quotation: “${d.title}” — ${d.destination}${d.start_date ? `, ${d.start_date} to ${d.end_date ?? "?"}` : d.nights ? `, ${d.nights} nights` : ""}; ${d.services.length} services (${d.services.map((s) => s.title).slice(0, 8).join(", ")}).${d.missing.length ? ` Open questions: ${d.missing.map((m) => m.question).join(" ")}` : ""}`, { kind: "quote_draft", request, draft: d, injection: res.injection });
    } catch (e) {
      if (!(e instanceof AiClientError && e.code === "aborted")) patchBlock(at, (b) => ({ ...b, data: { state: "error", error: msg(e, "Couldn't build the draft.") } }) as Block);
      else patchBlock(at, (b) => ({ ...b, data: { state: "error", error: "Stopped." } }) as Block);
    } finally { setBusy(false); }
  }, [p.currency, patchBlock, persist]);

  const runItinerary = useCallback(async (brief: TripBrief, request: string, at: PreviewTarget, userText: string) => {
    const ac = new AbortController(); abort.current = ac; setBusy(true);
    patchBlock(at, (b) => ({ ...b, brief, data: { state: "loading" } }) as Block);
    try {
      const res = await aiPost<{ days: AiDay[] }>("/api/ai/itinerary", { mode: "full", destination: brief.destination, days: brief.days ?? 7, adults: brief.adults, children: brief.children, start_date: brief.start, notes: request.slice(0, 1500) }, ac.signal);
      spend();
      patchBlock(at, (b) => ({ ...b, data: { state: "done", data: res.days } }) as Block);
      if (window.matchMedia("(min-width: 1280px)").matches) setPreview(at);
      void persist(userText, `Drafted a ${res.days.length}-day itinerary for ${brief.destination}: ${res.days.map((d, i) => `Day ${i + 1} ${d.title}`).join("; ")}.`, { kind: "itinerary", request, brief, days: res.days });
    } catch (e) {
      patchBlock(at, (b) => ({ ...b, data: { state: "error", error: e instanceof AiClientError && e.code === "aborted" ? "Stopped." : msg(e, "Couldn't build the itinerary.") } }) as Block);
    } finally { setBusy(false); }
  }, [patchBlock, persist]);

  // ── Smart Import helpers ──
  const importAt = (at: PreviewTarget): DoneImport | null => {
    const b = turnsRef.current.find((t) => t.id === at.turnId)?.blocks[at.index];
    return b && b.type === "import" && b.data.state === "done" ? (b as DoneImport) : null;
  };
  const activeImport = useCallback((): PreviewTarget | null => {
    const ts = turnsRef.current;
    for (let i = ts.length - 1; i >= 0; i--) {
      const t = ts[i]!;
      for (let j = t.blocks.length - 1; j >= 0; j--) { const b = t.blocks[j]!; if (b.type === "import" && b.data.state === "done") return { turnId: t.id, index: j }; }
    }
    return null;
  }, []);
  const setImport = useCallback((at: PreviewTarget, fn: (d: ImportData) => ImportData) => {
    patchBlock(at, (b) => (b.type === "import" && b.data.state === "done" ? { ...b, data: { state: "done", data: fn(b.data.data) } } : b));
  }, [patchBlock]);
  const followRef = useRef<((f: ImportAction, at: PreviewTarget, echo: string | null) => Promise<void>) | null>(null);

  const runImport = useCallback(async (list: File[], note: string, text: string, key: string, at: PreviewTarget, userText: string) => {
    const ac = new AbortController(); abort.current = ac; setBusy(true);
    const form = new FormData();
    list.forEach((f) => form.append("files", f));
    if (note.trim()) form.append("note", note);
    if (text.trim()) form.append("text", text);
    patchBlock(at, (b) => ({ ...b, data: list.length ? { state: "loading", stage: "uploading", progress: 0 } : { state: "loading", stage: "reading" } }) as Block);
    let last = -1;
    try {
      const res = await aiUpload<{ result: ImportResult; files: string[]; replayed?: boolean }>("/api/ai/import", form, ac.signal, {
        // Same key on a retry → the server returns the first answer instead of using another AI request.
        idempotencyKey: key,
        onProgress: list.length ? (x) => {
          const pct = Math.round(x * 100);
          if (pct === last) return;
          last = pct;
          patchBlock(at, (b) => ({ ...b, data: x >= 1 ? { state: "loading", stage: "reading" } : { state: "loading", stage: "uploading", progress: x } }) as Block);
        } : undefined,
      });
      if (!res.replayed) spend();
      let rows = rowsFromImport(res.result);
      // Instructions typed with the files ("…and add a 15% margin", "compare them") run on the result — free and undoable.
      const f = parseFollowUp(note);
      let applied: string | null = null;
      if (f?.kind === "price") { const r = applyPricing(rows, f.pct, f.mode); if (r.changed) { rows = r.rows; applied = describeFollowUp(f); } }
      if (f?.kind === "remove") { const r = removalTargets(rows, f); if (r.ids.length) { rows = rows.filter((x) => !r.ids.includes(x.id)); applied = describeFollowUp(f); } }
      const data: ImportData = { result: res.result, files: res.files, rows, removed: [], target };
      patchBlock(at, (b) => ({ ...b, data: { state: "done", data } }) as Block);
      void persist(userText || `Read ${list.length} file(s)`, `Read ${res.files.join(", ")} with Smart Import and found ${rows.length} services: ${rows.map((r) => r.title).slice(0, 10).join(", ")}.${applied ? ` Then: ${applied}.` : ""} (Files aren't stored.)`, importMeta(note, data));
      if (applied) pushAssistant([{ type: "note", tone: "done", text: `${applied} — done.` }]);
      if (f?.kind === "convert" || f?.kind === "compare") setTimeout(() => void followRef.current?.(f, at, null), 0);
    } catch (e) {
      patchBlock(at, (b) => ({ ...b, data: { state: "error", error: e instanceof AiClientError && e.code === "aborted" ? "Stopped — no AI request used." : msg(e, "Import failed.") } }) as Block);
    } finally { setBusy(false); }
  }, [patchBlock, persist, pushAssistant, target]);

  const runChat = useCallback(async (question: string, at: PreviewTarget, page: "overview" | "analytics" = "overview") => {
    const ac = new AbortController(); abort.current = ac; setBusy(true);
    try {
      await saving.current; // join the conversation a pending save is creating

      const { headers } = await aiStream("/api/ai/chat", { conversation_id: convRef.current, message: question, page: { kind: page }, history: [] },
        (t) => patchBlock(at, (b) => ({ ...b, text: t }) as Block), ac.signal);
      spend();
      const cid = headers.get("X-Conversation-Id");
      if (cid && cid !== convRef.current) { convRef.current = cid; setConversationId(cid); setTitle((t) => t || question.slice(0, 80)); setUrl(cid); notifyChats(); }
      patchBlock(at, (b) => ({ ...b, streaming: false }) as Block);
    } catch (e) {
      const partial = (e as { partial?: string }).partial;
      patchBlock(at, (b) => ({ ...b, streaming: false, ...(partial ? { text: partial } : {}), ...(e instanceof AiClientError && e.code === "aborted" ? {} : { error: msg(e, "Something went wrong.") }) }) as Block);
    } finally { setBusy(false); }
  }, [patchBlock, setUrl]);

  /** Starts an AI intent (consent already given). */
  const startAi = useCallback((intent: HomeIntent, userText: string, fileList: File[], into?: PreviewTarget) => {
    onboarding?.markSeen("ai");
    const place = (block: Block): PreviewTarget => {
      if (into) { patchBlock(into, () => block); return into; }
      return { turnId: pushAssistant([block]), index: 0 };
    };
    switch (intent.kind) {
      case "ai_quote": { const at = place({ type: "quote_draft", request: intent.request, data: { state: "loading" } }); void runQuoteDraft(intent.request, at, userText); return; }
      case "ai_itinerary": {
        const brief = parseTripBrief(intent.request);
        if (!brief.destination) { place({ type: "itinerary", request: intent.request, brief, data: { state: "needs_input" } }); return; }
        const at = place({ type: "itinerary", request: intent.request, brief, data: { state: "loading" } });
        void runItinerary(brief, intent.request, at, userText);
        return;
      }
      case "ai_import": {
        const first = fileList.find((f) => IMAGE.test(f.type));
        const url = first ? URL.createObjectURL(first) : null;
        if (url) urls.current.push(url);
        const key = requestKey();
        const at = place({ type: "import", note: intent.note, text: intent.text, key, thumb: url, fileNames: fileList.map((f) => f.name), data: fileList.length ? { state: "loading", stage: "uploading", progress: 0 } : { state: "loading", stage: "reading" } });
        files.current.set(at.turnId, fileList);
        void runImport(fileList, intent.note, intent.text ?? "", key, at, userText);
        return;
      }
      case "ask_ai": { const at = place({ type: "text", text: "", streaming: true }); void runChat(intent.question, at, chatPage.current); chatPage.current = "overview"; return; }
    }
  }, [onboarding, patchBlock, pushAssistant, runQuoteDraft, runItinerary, runImport, runChat]);

  /** Runs any routed suggestion: free ones immediately, AI ones after the agent confirms the request. */
  const run = useCallback((s: Suggestion, userText: string, fileList: File[], opts: { alternatives?: Suggestion[] } = {}) => {
    const it = s.intent;
    // Leaving Home: navigation and hand-offs to existing screens.
    if (it.kind === "navigate") { router.push(it.href); return; }
    if (it.kind === "add_customer") { router.push(`/dashboard/customers?new=1${it.name ? `&name=${encodeURIComponent(it.name)}` : ""}`); return; }
    if (it.kind === "smart_paste") { setHomeHandoff({ kind: "smart_paste", text: it.text, files: [], autorun: false }); router.push("/dashboard/quotes/new"); return; }
    if (it.kind === "attach") { composer.current?.attach(); toast("Attach a screenshot or PDF, then send it again."); return; }
    if (it.kind === "smart_import") { setTool("import"); composer.current?.attach(); return; }

    const shown = attached(fileList);
    shown.forEach((f) => f.url && urls.current.push(f.url));
    setTurns((ts) => [...ts, { id: uid(), role: "user", text: userText, files: shown, blocks: [] }]);
    const free = freeBlock(it);
    if (free) {
      const turnId = pushAssistant([free]);
      void runFree(it, { turnId, index: 0 }, userText);
      return;
    }
    if (AI_KINDS.has(it.kind)) {
      // Every AI request is confirmed first — once per chat when the agent ticks "don't ask again".
      if (!ai.available || !consent) {
        pushAssistant([{ type: "confirm", suggestion: s, alternatives: (opts.alternatives ?? []).filter((x) => !x.ai), text: userText, files: fileList }]);
        return;
      }
      startAi(it, userText, fileList);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, pushAssistant, runFree, ai.available, consent, startAi]);

  // ── Follow-up commands on the latest Smart Import result (rule-based, free, undoable) ──
  const runFollowUp = useCallback(async (f: ImportAction, at: PreviewTarget, echo: string | null) => {
    const cur = importAt(at);
    if (!cur) return;
    const data = cur.data.data;
    if (echo) setTurns((ts) => [...ts, { id: uid(), role: "user", text: echo, blocks: [] }]);
    const before = { rows: data.rows, removed: data.removed ?? [] };
    const say = (b: Extract<Block, { type: "note" }>, save?: Record<string, unknown>) => {
      pushAssistant([b]);
      if (echo) void persist(echo, b.text + (b.detail?.length ? ` (${b.detail.join("; ")})` : ""), save ?? { kind: "note" });
    };
    const changed = (rows: ImportRow[], removed: ImportRow[], text: string, detail?: string[], tone: "done" | "warn" = "done") => {
      setImport(at, (d) => ({ ...d, rows, removed }));
      say({ type: "note", tone, text, detail, undo: { ...at, ...before } }, { kind: "import_update", rows: rows.slice(0, 40), removed: removed.slice(0, 20) });
    };
    const live = data.rows.filter((r) => r.include);

    const toQuote = (targetId: string, label: string) => {
      const c = rowsCurrency(live);
      const bad = c === "mixed" ? "The services are priced in different currencies." : c && !(CURRENCY_CODES as readonly string[]).includes(c) ? `TripQuote quotations can't be in ${c}.` : null;
      if (bad) {
        say({ type: "note", tone: "warn", text: `${bad} Convert them first, then try again.`, choices: [p.currency, ...CURRENCY_CODES.filter((x) => x !== p.currency)].slice(0, 4).map((x) => ({ label: `Convert to ${x}`, command: `Convert all prices to ${x}` })) });
        return;
      }
      const items = rowsToItems(live);
      const t = data.result.trip;
      const unchecked = live.filter((r) => !r.approved && (r.confidence !== "high" || r.uncertain.length > 0)).map((r) => `Check “${r.title}”: ${r.uncertain.length ? `unclear ${r.uncertain.join(", ")}` : "low confidence"}`);
      writeHandoff({
        target: targetId, source: "smart_import",
        ...(targetId === "new" ? { fields: { title: t.destination ? `${t.destination} trip` : "Imported trip", destination: t.destination ?? "", start_date: t.start_date, end_date: t.end_date, adults: t.adults, children: t.children, currency: c && c !== "mixed" ? c : p.currency, notes_internal: "Services imported with TripQuote AI Smart Import — verify against the original documents." } } : {}),
        items,
        checks: [...(targetId !== "new" && c && c !== "mixed" ? [`Imported prices are in ${c} — make sure this quotation uses the same currency.`] : []), ...unchecked, ...data.result.warnings, ...data.result.missing].slice(0, 6),
      });
      const msg = `Opening ${label} with ${items.length} service${items.length === 1 ? "" : "s"} — review them there, then save.`;
      pushAssistant([{ type: "note", tone: "done", text: msg }]);
      // Finish saving the chat first: a server action still in flight cancels a client navigation.
      const saved = echo ? persist(echo, msg, { kind: "note" }) : saving.current;
      void saved.catch(() => {}).finally(() => router.push(handoffUrl(targetId)));
    };

    switch (f.kind) {
      case "price": {
        const r = applyPricing(data.rows, f.pct, f.mode);
        if (!r.changed) { say({ type: "note", tone: "warn", text: "None of the services has a supplier cost to price from. Add the costs (Edit on each card), then try again." }); return; }
        changed(r.rows, before.removed, `${describeFollowUp(f)} on ${r.changed} service${r.changed === 1 ? "" : "s"} — calculated by TripQuote.`, r.skipped.length ? r.skipped.map((x) => `Skipped “${x}” — no supplier cost`) : undefined);
        return;
      }
      case "convert": {
        const from = [...new Set(live.filter((r) => r.unit_cost || r.unit_price).map((r) => r.currency).filter((x): x is string => Boolean(x) && x !== f.currency))];
        if (!from.length) {
          const unknown = live.some((r) => !r.currency && (r.unit_cost || r.unit_price));
          say({ type: "note", tone: "info", text: unknown ? "The documents don't state a currency, so there's nothing safe to convert. Set it on each card (Edit) first." : `Prices are already in ${f.currency}.` });
          return;
        }
        const res = await importRates(f.currency, from);
        if (!res.ok) { say({ type: "note", tone: "warn", text: res.error }); return; }
        const r = convertRows(data.rows, f.currency, res.rates);
        if (!r.changed) { say({ type: "note", tone: "warn", text: `Exchange rates for ${from.join(", ")} aren't available right now — nothing was converted.` }); return; }
        changed(r.rows, before.removed, `Converted ${r.changed} service${r.changed === 1 ? "" : "s"} to ${f.currency} at ECB rates${res.date ? ` of ${res.date}` : ""}.`, r.skipped.map((x) => `Kept “${x.title}” — ${x.why}`), r.skipped.length ? "warn" : "done");
        return;
      }
      case "remove": {
        const r = removalTargets(data.rows, f);
        if (r.ambiguous.length) {
          say({ type: "note", tone: "info", text: `Which ${f.category ? CATEGORIES[f.category].label.toLowerCase() : "service"} should I remove?`, choices: r.ambiguous.slice(0, 6).map((x) => ({ label: x.title, command: `Remove ${x.title}` })) });
          return;
        }
        if (!r.ids.length) { say({ type: "note", tone: "info", text: `I couldn't find ${f.term ? `“${f.term}”` : "that service"} among the extracted services.` }); return; }
        const gone = data.rows.filter((x) => r.ids.includes(x.id));
        changed(data.rows.filter((x) => !r.ids.includes(x.id)), [...before.removed, ...gone], `Removed ${gone.map((x) => `“${x.title}”`).join(", ")}.`);
        return;
      }
      case "approve_all":
        changed(data.rows.map((x) => (x.include ? { ...x, approved: true } : x)), before.removed, `Marked ${live.length} services as approved.`);
        return;
      case "create_quote": toQuote("new", "a new quotation"); return;
      case "add_to_quote_id": toQuote(f.id, `“${f.title}”`); return;
      case "add_to_quote": {
        const words = f.term.toLowerCase().split(" ").filter((w) => w.length > 1);
        const hits = words.length ? p.quotes.filter((q) => words.every((w) => q.title.toLowerCase().includes(w))) : [];
        if (hits.length === 1) { toQuote(hits[0]!.id, `“${hits[0]!.title}”`); return; }
        const pool = (hits.length ? hits : p.quotes).slice(0, 6);
        say({
          type: "note", tone: "info",
          text: !pool.length ? "You don't have any quotations yet — create one from these services instead." : words.length && !hits.length ? `No quotation matches “${f.term}”. Pick one:` : "Which quotation should they go into?",
          choices: pool.length ? pool.map((q) => ({ label: q.title, command: `Add these services to “${q.title}”` })) : [{ label: "Create quotation", command: "Create a quotation from these services" }],
        });
        return;
      }
      case "save_package": {
        const t = data.result.trip;
        const items = rowsToItems(live);
        if (!items.length) { say({ type: "note", tone: "warn", text: "There are no services to save." }); return; }
        const c = rowsCurrency(live);
        const res = await saveLibraryItem({
          kind: "package",
          title: (f.name || (t.destination ? `${t.destination} package` : "Imported package")).slice(0, 200),
          summary: [t.destination, `${items.length} services`, c && c !== "mixed" ? `prices in ${c}` : null, "from Smart Import"].filter(Boolean).join(" · "),
          data: {
            destination: t.destination ?? "", intro: "", included: [], excluded: [], trip_profile: {}, days: [],
            items: items.map((i) => ({ category: i.category, title: i.title, description: i.description ?? "", details: i.details ?? {}, quantity: i.quantity ?? 1, unit_cost: i.unit_cost ?? 0, unit_price: i.unit_price ?? 0, per_person: false, image_url: null })),
          },
        });
        if (!res.ok) { say({ type: "note", tone: "warn", text: res.error }); return; }
        setImport(at, (d) => ({ ...d, packageId: res.item.id }));
        notifySuccess("package_created", "Saved as a reusable package", { description: "Find it in Travel packages to start future quotations." });
        say({ type: "note", tone: "done", text: `Saved “${res.item.title}” with ${items.length} services as a reusable package.` });
        return;
      }
      case "compare": {
        // Offers = the documents of this result; or, with one document each, the two latest Smart Import results.
        let groups: { label: string; rows: ImportRow[] }[] = [];
        const byFile = [...new Set(live.map((r) => r.file))].sort((a, b) => a - b);
        if (byFile.length > 1) groups = byFile.map((i) => ({ label: data.files[i] ?? `Document ${i + 1}`, rows: live.filter((r) => r.file === i) }));
        else {
          const all: ImportData[] = [];
          for (const t of [...turnsRef.current].reverse()) for (const b of [...t.blocks].reverse()) if (b.type === "import" && b.data.state === "done") all.push(b.data.data);
          if (all.length >= 2) groups = all.slice(0, 2).reverse().map((d2, i) => ({ label: d2.files.join(", ") || `Offer ${i + 1}`, rows: d2.rows }));
        }
        if (groups.length < 2) { say({ type: "note", tone: "info", text: "To compare, attach both supplier offers together (or import them one after the other) — I'll put them side by side, free." }); return; }
        // Shown straight away in its place in the chat; converted totals fill in once the ECB rates arrive.
        const curs = [...new Set(groups.flatMap((g) => g.rows.map((r) => r.currency)).filter((x): x is string => Boolean(x) && x !== p.currency))];
        const first = summarizeOffers(groups, p.currency, {});
        const turnId = pushAssistant([{ type: "compare", base: p.currency, offers: first, verdict: curs.length ? null : compareVerdict(first, p.currency), ratesDate: null }]);
        const fx = curs.length ? await importRates(p.currency, curs) : null;
        const offers = fx && fx.ok ? summarizeOffers(groups, p.currency, fx.rates) : first;
        if (curs.length) patchBlock({ turnId, index: 0 }, () => ({ type: "compare", base: p.currency, offers, verdict: compareVerdict(offers, p.currency), ratesDate: fx && fx.ok ? fx.date : null }));
        void persist(echo ?? "Compare the offers", `Compared ${offers.length} offers: ${offers.map((o) => `${o.label} — ${o.services} services, ${o.costIn !== null ? formatMoney(o.costIn, p.currency) : "cost not comparable"}${o.unpriced ? `, ${o.unpriced} without a price` : ""}`).join("; ")}.`, { kind: "note" });
        return;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.currency, p.quotes, persist, pushAssistant, patchBlock, router, setImport]);
  followRef.current = runFollowUp;

  const onSubmit = useCallback((sub: Submission) => {
    if (sub.tool === "write") {
      setTurns((ts) => [...ts, { id: uid(), role: "user", text: sub.text || "Write a customer message", blocks: [] }]);
      const turnId = pushAssistant([{ type: "write" }]);
      setPreview({ turnId, index: 0 });
      return;
    }
    // A command on the services already on screen ("add a 15% margin", "remove the second hotel")?
    if (!sub.files.length && (sub.tool === "auto" || sub.tool === "import")) {
      const at = activeImport();
      const f = at ? parseFollowUp(sub.text) : null;
      if (at && f) { void runFollowUp(f, at, sub.text); return; }
    }
    if (sub.tool === "import") {
      // Without files, the text must look like a pasted supplier offer — a short instruction isn't a document.
      if (!sub.files.length && !looksLikeSupplierText(sub.text) && sub.text.trim().length < 240) { composer.current?.attach(); toast("Attach the screenshots or PDFs to read — or paste the supplier's full offer text."); return; }
      const intent: HomeIntent = sub.files.length ? { kind: "ai_import", note: sub.text } : { kind: "ai_import", note: "", text: sub.text };
      run({ intent, label: sub.files.length ? `Read ${sub.files.length === 1 ? "this file" : `${sub.files.length} files`} with Smart Import` : "Read this offer with Smart Import", hint: "", ai: true }, sub.text || sub.files.map((f) => f.name).join(", "), sub.files);
      return;
    }
    if (sub.tool !== "auto") {
      const intent = TOOL_INTENT[sub.tool](sub.text);
      if (sub.tool === "analytics") chatPage.current = "analytics";
      run({ intent, label: sub.tool === "analytics" && intent.kind === "ask_ai" ? "Ask the AI business analyst" : TOOLS[sub.tool].label, hint: "", ai: AI_KINDS.has(intent.kind) }, sub.text || sub.files.map((f) => f.name).join(", "), sub.files);
      return;
    }
    const all = routeCommand(sub.text, { files: sub.files.length });
    const s = sub.suggestion ?? all[0];
    if (!s) return;
    run(s, sub.text || sub.files.map((f) => f.name).join(", "), sub.files, { alternatives: all.filter((x) => x !== s) });
  }, [pushAssistant, run, activeImport, runFollowUp]);

  // ── Regenerate one service (1 AI request, confirmed first) ──
  const regenerate = useCallback(async (at: PreviewTarget, rowId: string) => {
    const cur = importAt(at);
    const list = files.current.get(at.turnId) ?? [];
    if (!cur) return;
    const row = cur.data.data.rows.find((r) => r.id === rowId);
    if (!row || (!list.length && !cur.text)) return;
    patchBlock(at, (b) => (b.type === "import" ? { ...b, regenerating: [...(b.regenerating ?? []), rowId] } : b));
    const form = new FormData();
    list.forEach((f) => form.append("files", f));
    if (cur.text) form.append("text", cur.text);
    form.append("focus", `${CATEGORIES[row.category].label}: ${row.title}${row.evidence ? ` (found as “${row.evidence.slice(0, 160)}”)` : ""}`);
    try {
      const res = await aiUpload<{ result: ImportResult; replayed?: boolean }>("/api/ai/import", form, undefined, { idempotencyKey: requestKey() });
      if (!res.replayed) spend();
      const s0 = res.result.services[0];
      if (!s0) { toast("Couldn't find that service again — the original is kept."); return; }
      const fresh = { ...rowFromService(s0, res.result.currency ?? row.currency), id: row.id, file: row.file };
      setImport(at, (d) => ({ ...d, rows: d.rows.map((r) => (r.id === row.id ? fresh : r)) }));
      toast.success(`Re-read “${fresh.title}” — check it and approve.`);
    } catch (e) {
      toast.error(msg(e, "Couldn't re-read that service."));
    } finally {
      patchBlock(at, (b) => (b.type === "import" ? { ...b, regenerating: (b.regenerating ?? []).filter((x) => x !== rowId) } : b));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patchBlock, setImport]);

  const askRegenerate = useCallback((at: PreviewTarget, rowId: string) => {
    if (!rowId) {
      // The whole import failed: try again with the same request key — if the first answer did arrive on the server, it's reused for free.
      const b = turnsRef.current.find((t) => t.id === at.turnId)?.blocks[at.index];
      if (b?.type === "import") void runImport(files.current.get(at.turnId) ?? [], b.note, b.text ?? "", b.key, at, b.note);
      return;
    }
    const cur = importAt(at);
    if (!cur) return;
    if (consent && ai.available) { void regenerate(at, rowId); return; }
    const row = cur.data.data.rows.find((r) => r.id === rowId);
    pushAssistant([{ type: "confirm", suggestion: { intent: { kind: "ai_import", note: "" }, label: `Re-read “${row?.title ?? "this service"}” from the document`, hint: "", ai: true }, alternatives: [], text: "", files: [], purpose: `regen:${at.turnId}:${at.index}:${rowId}` }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent, ai.available, regenerate, runImport, pushAssistant]);

  const imports: ImportHandlers = {
    onRows: (at, rows, removed) => setImport(at, (d) => ({ ...d, rows, ...(removed ? { removed } : {}) })),
    onAction: (at, action, echo) => { void runFollowUp(action, at, echo); },
    onRegenerate: askRegenerate,
    onPreview: (t) => setPreview((cur) => (cur && cur.turnId === t.turnId && cur.index === t.index ? null : t)),
    onStop: () => abort.current?.abort(),
    canRegenerate: (at) => {
      const b = turnsRef.current.find((t) => t.id === at.turnId)?.blocks[at.index];
      return (files.current.get(at.turnId)?.length ?? 0) > 0 || Boolean(b?.type === "import" && b.text);
    },
    quotes: p.quotes,
    currency: p.currency,
    defaultMarkup: p.defaultMarkup,
    previewing: false,
    busy,
  };

  const handlers: BlockHandlers = {
    ai,
    imports,
    previewing: preview,
    onPreview: (t) => setPreview((cur) => (cur && cur.turnId === t.turnId && cur.index === t.index && !window.matchMedia("(min-width: 1280px)").matches ? null : t)),
    onCommand: (text) => onSubmit({ text, files: [], tool: "auto", suggestion: null }),
    onUndo: (t) => {
      const b = turnsRef.current.find((x) => x.id === t.turnId)?.blocks[t.index];
      if (b?.type !== "note" || !b.undo || b.undone) return;
      const u = b.undo;
      setImport({ turnId: u.turnId, index: u.index }, (d) => ({ ...d, rows: u.rows, removed: u.removed }));
      patchBlock(t, (x) => ({ ...x, undone: true }) as Block);
      void persist("Undo", "Undid the last change to the extracted services.", { kind: "import_update", rows: u.rows.slice(0, 40), removed: u.removed.slice(0, 20) });
    },
    onConfirm: (t, yes, remember, alternative) => {
      const turn = turns.find((x) => x.id === t.turnId);
      const b = turn?.blocks[t.index];
      if (!b || b.type !== "confirm") return;
      if (alternative) { patchBlock(t, (x) => ({ ...x, resolved: "no" }) as Block); run(alternative, b.text, b.files); return; }
      if (!yes) { patchBlock(t, (x) => ({ ...x, resolved: "no" }) as Block); return; }
      if (remember) setConsent(true);
      if (b.purpose?.startsWith("regen:")) {
        const [, turnId, index, rowId] = b.purpose.split(":");
        patchBlock(t, (x) => ({ ...x, resolved: "yes" }) as Block);
        void regenerate({ turnId: turnId!, index: Number(index) }, rowId!);
        return;
      }
      startAi(b.suggestion.intent, b.text, b.files, t);
    },
    onItinerary: (t, brief) => {
      const b = turns.find((x) => x.id === t.turnId)?.blocks[t.index];
      if (b?.type === "itinerary") void runItinerary(brief, b.request, t, b.request);
    },
    onRetry: (t) => {
      const turn = turns.find((x) => x.id === t.turnId);
      const b = turn?.blocks[t.index];
      const userText = turns[turns.findIndex((x) => x.id === t.turnId) - 1]?.text ?? "";
      if (!b) return;
      if (b.type === "results" || b.type === "revenue" || b.type === "payments" || b.type === "continue") { patchBlock(t, (x) => ({ ...x, data: { state: "loading" }, snapshot: undefined }) as Block); void runFree(b.intent, t, userText, false); }
      else if (b.type === "quote_draft") { patchBlock(t, (x) => ({ ...x, data: { state: "loading" } }) as Block); void runQuoteDraft(b.request, t, userText); }
      else if (b.type === "itinerary") void runItinerary(b.brief, b.request, t, userText);
    },
  };

  // ── Restore a saved conversation (?c=…) — free cards are re-run for fresh figures; AI results come from history ──
  const loadToken = useRef(0);
  const loadConversation = useCallback(async (id: string) => {
    abort.current?.abort();
    const token = ++loadToken.current;
    setLoadingConv(true); setPreview(null); setConsent(false);
    // A plain GET (not a server action): server actions sent right after page load can stall until the next interaction.
    const r = await fetch(`/api/ai/conversations/${id}`, { cache: "no-store" }).then((x) => (x.ok ? x.json() as Promise<{ title: string; messages: { role: "user" | "assistant"; content: string; meta?: Record<string, unknown> }[] }> : null)).catch(() => null);
    if (token !== loadToken.current) return; // a newer load or "New chat" happened meanwhile
    setLoadingConv(false);
    if (!r) { toast.error("Couldn't open that conversation."); setUrl(null); setTurns([]); return; }
    setConversationId(id); setTitle(r.title);
    const restored: Turn[] = [];
    for (const m of r.messages) {
      if (m.role === "user") { restored.push({ id: uid(), role: "user", text: m.content, blocks: [] }); continue; }
      const meta = m.meta ?? {};
      const id2 = uid();
      if (meta.kind === "results" && meta.intent && "data" in meta) {
        const blk = freeBlock(meta.intent as HomeIntent);
        if (blk) { restored.push({ id: id2, role: "assistant", blocks: [{ ...blk, data: { state: "done", data: meta.data }, snapshot: String(meta.at ?? "") } as Block] }); continue; }
      }
      if (meta.kind === "quote_draft" && meta.draft) { restored.push({ id: id2, role: "assistant", blocks: [{ type: "quote_draft", request: String(meta.request ?? ""), data: { state: "done", data: { draft: meta.draft as QuoteDraft, injection: Boolean(meta.injection) } } }] }); continue; }
      if (meta.kind === "itinerary" && Array.isArray(meta.days)) { restored.push({ id: id2, role: "assistant", blocks: [{ type: "itinerary", request: String(meta.request ?? ""), brief: meta.brief as TripBrief, data: { state: "done", data: meta.days as AiDay[] } }] }); continue; }
      if (meta.kind === "import" && meta.result && typeof meta.result === "object") {
        const result = meta.result as ImportResult;
        const cur = result.currency ?? null;
        const fileNames = Array.isArray(meta.files) ? (meta.files as string[]) : [];
        restored.push({ id: id2, role: "assistant", blocks: [{ type: "import", note: String(meta.note ?? ""), key: requestKey(), fileNames, data: { state: "done", data: { result, files: fileNames, rows: normalizeRows(meta.rows, cur), removed: normalizeRows(meta.removed, cur), target: (meta.target as ImportData["target"]) ?? null } } }] });
        continue;
      }
      if (meta.kind === "import_update" && Array.isArray(meta.rows)) {
        // Apply the change to the latest restored Smart Import result, then show the line that described it.
        for (let i = restored.length - 1; i >= 0; i--) {
          const bi = restored[i]!.blocks.findIndex((x) => x.type === "import" && x.data.state === "done");
          if (bi < 0) continue;
          const blk = restored[i]!.blocks[bi] as DoneImport;
          const cur = blk.data.data.result.currency ?? null;
          restored[i]!.blocks[bi] = { ...blk, data: { state: "done", data: { ...blk.data.data, rows: normalizeRows(meta.rows, cur), removed: normalizeRows(meta.removed, cur) } } };
          break;
        }
        restored.push({ id: id2, role: "assistant", blocks: [{ type: "note", tone: "done", text: m.content }] });
        continue;
      }
      if (meta.kind === "note") { restored.push({ id: id2, role: "assistant", blocks: [{ type: "note", tone: "info", text: m.content }] }); continue; }
      restored.push({ id: id2, role: "assistant", blocks: [{ type: "text", text: m.content }] });
    }
    setTurns(restored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setUrl]);

  // React to the URL: sidebar chat links (?c=), "New chat" (?new=1), tool shortcuts (?tool=…, ?q=…) and
  // Smart Import opened from a quotation (?tool=import&quote=…).
  const c = params.get("c"), isNew = params.get("new"), toolParam = params.get("tool"), q = params.get("q"), quoteParam = params.get("quote");
  useEffect(() => {
    if (c && c !== convRef.current && /^[0-9a-f-]{36}$/i.test(c)) void loadConversation(c);
    else if (isNew) reset();
    if (toolParam && (TOOL_IDS as string[]).includes(toolParam)) { setTool(toolParam as ToolId); requestAnimationFrame(() => composer.current?.focus()); }
    if (q) composer.current?.setText(q.slice(0, 4000));
    if (quoteParam) { const hit = p.quotes.find((x) => x.id === quoteParam); if (hit) setTarget(hit); }
    // Note: the URL is not rewritten here — changing it while Next is still hydrating breaks its router.
    // ?tool/?new/?q are harmless and disappear once a conversation is saved (setUrl).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c, isNew, toolParam, q, quoteParam]);

  useImperativeHandle(p.apiRef, () => ({
    focus: () => composer.current?.focus(),
    attach: () => composer.current?.attach(),
    choosePackage: () => run({ intent: { kind: "package_quote", term: "" }, label: "Choose a saved package", hint: "", ai: false }, "Use a saved package", []),
    startImport: () => { setTool("import"); composer.current?.attach(); },
  }), [run]);

  // Home in the sidebar (or anything else that leaves Home's URL without a chat) returns to the start screen.
  useEffect(() => {
    const h = () => reset();
    window.addEventListener(HOME_RESET_EVENT, h);
    return () => window.removeEventListener(HOME_RESET_EVENT, h);
  }, [reset]);

  // Ctrl+J / the top-bar AI button on Home focus the composer instead of opening a second chat.
  useEffect(() => {
    const f = () => composer.current?.focus();
    window.addEventListener("tq:focus-composer", f);
    return () => window.removeEventListener("tq:focus-composer", f);
  }, []);

  // Files dragged anywhere over Home go into the composer (Smart Import reads them on send).
  useEffect(() => {
    let depth = 0;
    const has = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const enter = (e: DragEvent) => { if (!has(e)) return; depth++; setDropping(true); };
    const leave = (e: DragEvent) => { if (!has(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDropping(false); };
    const over = (e: DragEvent) => { if (has(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!has(e)) return;
      e.preventDefault(); depth = 0; setDropping(false);
      if ((e.target as HTMLElement | null)?.closest?.("[data-tour=home-command]")) return; // the composer takes its own drops
      const list = [...(e.dataTransfer?.files ?? [])];
      if (list.length) composer.current?.addFiles(list);
    };
    window.addEventListener("dragenter", enter); window.addEventListener("dragleave", leave); window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragenter", enter); window.removeEventListener("dragleave", leave); window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  }, []);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  // New turns always scroll into view; streamed text and loading cards follow too, unless the user scrolled up to read.
  useEffect(() => { if (active) endRef.current?.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [turns.length, active]);
  const lastBlocks = turns[turns.length - 1]?.blocks;
  const growth = lastBlocks ? lastBlocks.map((b) => (b.type === "text" ? b.text.length : "data" in b && b.data && typeof b.data === "object" && "state" in b.data ? b.data.state : "")).join("|") : "";
  useEffect(() => {
    if (!active || !growth) return;
    const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 320;
    if (nearBottom) endRef.current?.scrollIntoView({ block: "end", behavior: "auto" });
  }, [growth, active]);

  const previewBlock = preview ? turns.find((x) => x.id === preview.turnId)?.blocks[preview.index] : undefined;
  const hasPreview = Boolean(previewBlock && previewBlock.type !== "text" && previewBlock.type !== "note" && previewBlock.type !== "compare");
  // Keep the last preview on screen while it animates out, so the split view closes smoothly.
  const lastPreview = useRef<{ block: Block; key: string } | null>(null);
  if (hasPreview && previewBlock) lastPreview.current = { block: previewBlock, key: `${preview!.turnId}-${preview!.index}` };
  const pane = usePresence(hasPreview, 200);
  const paneShown = pane.mounted && lastPreview.current;
  const lastAssistant = [...turns].reverse().find((x) => x.role === "assistant");
  const preferChat = Boolean(lastAssistant?.blocks.some((b) => b.type === "text"));

  const composerEl = (
    <Composer ref={composer} onSubmit={onSubmit} onStop={() => abort.current?.abort()} busy={busy} docked={active}
      aiLeft={ai.limit > 0 ? Math.max(0, ai.limit - ai.used) : null} aiAvailable={ai.available} tool={tool} onTool={setTool} preferChat={preferChat}
      followUp={(text) => { if (!activeImport()) return null; const f = parseFollowUp(text); return f ? `${describeFollowUp(f)} — on the extracted services` : null; }} />
  );

  const dropOverlay = dropping && (
    <div aria-hidden className="pointer-events-none fixed inset-3 z-[60] grid place-items-center rounded-3xl border-2 border-dashed border-primary bg-[color-mix(in_srgb,var(--canvas)_82%,transparent)] backdrop-blur-sm animate-[tq-fade-in_150ms_ease-out] motion-reduce:animate-none">
      <div className="text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary"><ScanLine className="size-7" /></span>
        <p className="mt-3 text-[15px] font-semibold">Drop to attach</p>
        <p className="text-[13px] text-muted-foreground">Smart Import reads screenshots and PDFs when you send</p>
      </div>
    </div>
  );

  // ── Default state: open welcome + composer + dashboard ──
  if (!active) {
    return (
      <div className="ai-home relative">
        {dropOverlay}
        <div aria-hidden className="ai-aurora pointer-events-none absolute inset-x-0 -top-10 h-[420px]" />
        <section aria-labelledby="home-hello" className="relative mx-auto flex max-w-[760px] flex-col items-center px-1 pt-6 pb-5 text-center sm:pt-12 [@media(min-height:900px)]:pt-16">
          {p.greeting}
          <div className="mt-6 w-full sm:mt-7">{composerEl}</div>
          {target && tool === "import" && <p className="mt-2 text-[12.5px] text-muted-foreground">Extracted services will go to <b className="font-medium text-foreground">“{target.title}”</b> — you can still choose another quotation.</p>}
          <div data-tour="ai-suggestions" className="mt-3 flex max-w-full flex-wrap justify-center gap-1.5">
            {p.examples.slice(0, 6).map((ex, i) => (
              <button key={ex} type="button" onClick={() => composer.current?.setText(ex)}
                className={cn("ai-chip max-w-full truncate rounded-full border bg-card/70 px-3 py-1.5 text-[12.5px] text-foreground/75 backdrop-blur transition-[border-color,color,background,transform] duration-200 hover:-translate-y-px hover:border-primary/40 hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0", i >= 4 && "hidden md:inline-block")}
                style={{ animationDelay: `${120 + i * 50}ms` }}>
                {ex}
              </button>
            ))}
          </div>
          {p.resume && <div className="mt-4">{p.resume}</div>}
        </section>
        <div className="relative">{p.dashboard}</div>
      </div>
    );
  }

  // ── Conversation state ──
  return (
    <div data-ai-conversation className={cn("tq-enter-fade relative grid gap-6", paneShown && "xl:grid-cols-[minmax(0,1fr)_minmax(440px,0.95fr)]")}>
      {dropOverlay}
      <div className="flex min-h-[calc(100dvh-7rem)] min-w-0 flex-col">
        <header className="sticky top-0 z-20 -mx-1 mb-2 flex items-center gap-2 bg-[color-mix(in_srgb,var(--canvas)_88%,transparent)] px-1 py-2 backdrop-blur-md">
          <button type="button" onClick={reset} className="inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[12.5px] font-medium hover:bg-muted"><Plus className="size-3.5" /> New chat</button>
          {renaming && conversationId ? (
            <form className="flex min-w-0 flex-1" onSubmit={async (e) => { e.preventDefault(); const r = await renameConversation(conversationId, title); if (r.ok) { setRenaming(false); notifyChats(); } else toast.error(r.error); }}>
              <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={(e) => e.currentTarget.form?.requestSubmit()} autoFocus maxLength={120} aria-label="Conversation name" className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2 text-[13px] outline-none focus:border-primary" />
            </form>
          ) : (
            <button type="button" disabled={!conversationId} onClick={() => setRenaming(true)} title={conversationId ? "Rename" : undefined} className="group inline-flex min-w-0 flex-1 items-center gap-1.5 truncate rounded-md px-2 py-1 text-start text-[13.5px] font-medium hover:bg-muted disabled:hover:bg-transparent">
              <span className="truncate">{title || "New conversation"}</span>{conversationId && <Pencil className="size-3 shrink-0 opacity-0 group-hover:opacity-60" />}
            </button>
          )}
          <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_HISTORY_EVENT))} className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] text-muted-foreground hover:bg-muted hover:text-foreground"><History className="size-3.5" /><span className="hidden sm:inline">History</span></button>
        </header>

        <div className="mx-auto w-full max-w-[780px] flex-1 space-y-6 pb-6" aria-live="polite">
          {loadingConv && <p className="py-10 text-center text-sm text-muted-foreground"><span className="ai-dots me-2 inline-flex" aria-hidden><i /><i /><i /></span>Opening conversation…</p>}
          {turns.map((t) => t.role === "user" ? (
            <div key={t.id} className="flex justify-end animate-[fade-up_220ms_cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none">
              <div className="max-w-[85%] rounded-[20px] rounded-br-md bg-primary px-4 py-2.5 text-[14.5px] leading-relaxed text-primary-foreground shadow-[0_6px_18px_-10px_color-mix(in_srgb,var(--primary)_80%,transparent)]">
                {t.files && t.files.length > 0 && (
                  <p className="mb-1.5 flex flex-wrap gap-1.5">
                    {t.files.map((f, i) => f.url ? (
                      <span key={i} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 p-1 pe-2 text-[11.5px]"><img src={f.url} alt="" className="size-8 rounded-md object-cover object-top" /><span className="max-w-[140px] truncate">{f.name}</span></span>
                    ) : (
                      <span key={i} className="inline-flex items-center gap-1 rounded-md bg-white/15 px-1.5 py-0.5 text-[11.5px]">{/\.pdf$/i.test(f.name) || f.type === "application/pdf" ? <FileText className="size-3" /> : <ImageIcon className="size-3" />}<span className="max-w-[160px] truncate">{f.name}</span></span>
                    ))}
                  </p>
                )}
                <p className="whitespace-pre-wrap break-words">{t.text}</p>
              </div>
            </div>
          ) : (
            <div key={t.id} className="flex gap-3">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-[#7c6cf0] text-white shadow-sm" aria-hidden><Sparkles className="size-3.5" /></span>
              <div className="min-w-0 flex-1 space-y-3">{t.blocks.map((b, i) => <BlockView key={i} block={b} at={{ turnId: t.id, index: i }} h={handlers} />)}</div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div className="sticky bottom-0 z-20 -mx-1 bg-gradient-to-t from-[var(--canvas)] from-60% to-transparent px-1 pt-6 pb-3">
          <div className="mx-auto max-w-[780px]">{composerEl}</div>
        </div>
      </div>

      {paneShown && (
        <PreviewPane block={lastPreview.current!.block} leaving={pane.state === "exit"} onClose={() => setPreview(null)} currency={p.currency} quotes={p.quotes} defaultMarkup={p.defaultMarkup} key={lastPreview.current!.key}
          onImportRows={(rows) => { if (preview) setImport(preview, (d) => ({ ...d, rows })); }}
          onImportAction={(a, echo) => { if (preview) void runFollowUp(a, preview, echo); }} />
      )}
    </div>
  );
}
