"use client";
import { useCallback, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight, ArrowUp, CalendarDays, ClipboardPaste, CornerDownLeft, FileText, ImageIcon, Library, Loader2, Package, Paperclip, Search, Sparkles, User, UserPlus, X,
} from "lucide-react";
import { StatusBadge } from "@/components/app/bits";
import { useCommandMenu } from "@/components/app/command-menu";
import { useCopilot } from "@/components/ai/copilot-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/currency";
import { routeCommand, type HomeIntent, type Suggestion } from "@/lib/home/intent";
import { setHomeHandoff } from "@/lib/home/handoff";
import { homeDepartures, homePackages, homeQuotes, homeSearch, type HomeResult } from "@/app/dashboard/home/actions";

export interface HomeAi { available: boolean; reason: string | null; planAllows: boolean; canManage: boolean; used: number; limit: number }
export interface CommandApi { focus: () => void; attach: () => void; choosePackage: () => void }

const ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"];
const MAX_FILES = 5;
const MAX_FILE = 8 * 1024 * 1024;

const ICON: Record<HomeIntent["kind"], LucideIcon> = {
  navigate: ArrowRight, search: Search, quotes: FileText, departures: CalendarDays, package_quote: Package, smart_paste: ClipboardPaste,
  attach: Paperclip, add_customer: UserPlus, ai_quote: Sparkles, ai_import: Sparkles, ask_ai: Sparkles,
};
const RESULT_ICON: Record<HomeResult["type"], LucideIcon> = { quote: FileText, customer: User, package: Library };

type Panel =
  | { type: "results"; title: string; loading: boolean; results: HomeResult[]; empty: string; more?: { label: string; href?: string; onClick?: () => void }; packages?: boolean }
  | { type: "confirm"; suggestion: Suggestion; alternatives: Suggestion[] };

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

export function CommandCenter({ ai, examples, apiRef }: { ai: HomeAi; examples: string[]; apiRef?: React.Ref<CommandApi> }) {
  const router = useRouter();
  const cmd = useCommandMenu();
  const copilot = useCopilot();
  const listId = useId();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState("");
  const [focused, setFocused] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const req = useRef(0);

  const suggestions = useMemo(() => routeCommand(text, { files: files.length }), [text, files.length]);
  const showExamples = !text.trim() && !files.length;
  // Examples sit as chips under the box, so the dropdown only appears once there is something to route.
  const listItems: (string | Suggestion)[] = showExamples ? [] : suggestions;
  useEffect(() => setCursor(0), [text, files.length]);

  const left = Math.max(0, ai.limit - ai.used);
  const costLine = ai.limit > 0 ? `${left.toLocaleString()} of ${ai.limit.toLocaleString()} AI requests left this month` : "";

  // Autosize the input (1–6 lines).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [text]);

  // "/" focuses the command center from anywhere on Home.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTyping(document.activeElement) || document.querySelector("dialog[open], [role=dialog]")) return;
      e.preventDefault();
      box.current?.focus();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  // Close the suggestion list on outside click.
  useEffect(() => {
    if (!listOpen) return;
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setListOpen(false); };
    window.addEventListener("mousedown", down);
    return () => window.removeEventListener("mousedown", down);
  }, [listOpen]);

  const addFiles = useCallback((list: File[]) => {
    setFileError("");
    const ok = list.filter((f) => ACCEPT.includes(f.type));
    if (ok.length < list.length) setFileError("Some files were skipped — use PNG, JPG, WEBP, GIF or PDF.");
    const big = ok.find((f) => f.size > MAX_FILE);
    if (big) setFileError(`“${big.name}” is over 8 MB.`);
    setFiles((cur) => [...cur, ...ok.filter((f) => f.size <= MAX_FILE)].slice(0, MAX_FILES));
    setPanel(null);
    setListOpen(true);
    box.current?.focus();
  }, []);

  const loadPanel = useCallback(async (title: string, empty: string, load: () => Promise<HomeResult[]>, extra: Partial<Extract<Panel, { type: "results" }>> = {}) => {
    const id = ++req.current;
    setPanel({ type: "results", title, loading: true, results: [], empty, ...extra });
    try {
      const results = await load();
      if (id === req.current) setPanel({ type: "results", title, loading: false, results, empty, ...extra });
    } catch {
      if (id === req.current) setPanel({ type: "results", title, loading: false, results: [], empty: "Couldn't load results — check your connection and try again.", ...extra });
    }
  }, []);

  const choosePackage = useCallback((term = "") => {
    void loadPanel(term ? `Saved packages matching “${term}”` : "Choose a saved package", "No saved packages yet. Open any quotation and choose “Save as reusable package”.", () => homePackages(term), { packages: true, more: { label: "Packages & library", href: "/dashboard/library" } });
  }, [loadPanel]);

  useImperativeHandle(apiRef, () => ({
    focus: () => box.current?.focus(),
    attach: () => fileInput.current?.click(),
    choosePackage: () => choosePackage(""),
  }), [choosePackage]);

  /** Runs a suggestion. AI suggestions need `confirmed` — otherwise the cost is shown first. */
  function run(s: Suggestion, confirmed = false) {
    setListOpen(false);
    const it = s.intent;
    if (s.ai && !confirmed) {
      setPanel({ type: "confirm", suggestion: s, alternatives: suggestions.filter((x) => x !== s && !x.ai) });
      return;
    }
    switch (it.kind) {
      case "navigate": setBusy(true); router.push(it.href); return;
      case "search":
        void loadPanel(`Results for “${it.term}”`, `Nothing in your workspace matches “${it.term}”.`, () => homeSearch(it.scope, it.term), { more: { label: "Search everything", onClick: () => cmd.open() } });
        return;
      case "quotes": {
        const t = { recent: "Recent quotations", draft: "Unfinished drafts", expiring: "Expiring in the next 7 days", accepted: "Recently accepted" }[it.filter];
        const e = { recent: "No quotations yet.", draft: "No drafts — everything has been sent.", expiring: "Nothing expires in the next 7 days.", accepted: "No accepted quotations yet." }[it.filter];
        void loadPanel(t, e, () => homeQuotes(it.filter), { more: { label: "All quotations", href: "/dashboard/quotes" } });
        return;
      }
      case "departures":
        void loadPanel(`Travelling ${it.label}`, `No trips start ${it.label}.`, () => homeDepartures(it.from, it.to), { more: { label: "Open calendar", href: "/dashboard/calendar" } });
        return;
      case "package_quote": choosePackage(it.term); return;
      case "attach": fileInput.current?.click(); return;
      case "add_customer": setBusy(true); router.push(`/dashboard/customers?new=1${it.name ? `&name=${encodeURIComponent(it.name)}` : ""}`); return;
      case "smart_paste":
        setHomeHandoff({ kind: "smart_paste", text: it.text, files: [], autorun: false });
        setBusy(true);
        router.push("/dashboard/quotes/new");
        return;
      case "ai_quote":
        setHomeHandoff({ kind: "ai_quote", text: it.request, files: [], autorun: it.request.trim().length >= 10 });
        setBusy(true);
        router.push("/dashboard/ai");
        return;
      case "ai_import":
        setHomeHandoff({ kind: "ai_import", text: it.note, files, autorun: true });
        setBusy(true);
        router.push("/dashboard/ai/import");
        return;
      case "ask_ai":
        copilot.launch(`chat:${it.question}`);
        setPanel(null);
        setText("");
        return;
    }
  }

  function submit() {
    if (showExamples) {
      box.current?.focus();
      return;
    }
    const s = suggestions[Math.min(cursor, suggestions.length - 1)];
    if (s) run(s);
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const n = listItems.length;
    if (e.key === "ArrowDown" && n) { e.preventDefault(); setListOpen(true); setCursor((c) => (c + 1) % n); }
    else if (e.key === "ArrowUp" && n) { e.preventDefault(); setListOpen(true); setCursor((c) => (c - 1 + n) % n); }
    else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
    else if (e.key === "Escape") {
      if (listOpen) setListOpen(false);
      else if (panel) setPanel(null);
      else if (text) setText("");
    }
  };

  const activeId = listOpen && listItems.length ? `${listId}-${cursor}` : undefined;

  return (
    <div className="space-y-3">
      <div ref={wrap} className="relative">
        <div
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
          onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles([...e.dataTransfer.files]); }}
          className={cn(
            "relative rounded-[14px] border border-[var(--home-line)] bg-card transition-[border-color,box-shadow] duration-200",
            "shadow-[0_1px_2px_rgba(16,24,40,0.05),0_10px_28px_-14px_rgba(51,85,214,0.22)] dark:shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_12px_32px_-16px_rgba(0,0,0,0.7)]",
            focused && "border-primary/50 shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_12%,transparent),0_10px_28px_-14px_rgba(51,85,214,0.28)]",
            drag && "border-dashed border-primary bg-primary-soft/40",
          )}
        >
          {files.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 px-3 pt-3" aria-label="Attached files">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex max-w-[220px] animate-[dialog-in_140ms_ease-out] items-center gap-1.5 rounded-lg border bg-muted/60 py-1 ps-2 pe-1 text-xs">
                  {f.type === "application/pdf" ? <FileText className="size-3.5 shrink-0 text-danger" /> : <ImageIcon className="size-3.5 shrink-0 text-primary" />}
                  <span className="truncate">{f.name}</span>
                  <button type="button" onClick={() => setFiles((xs) => xs.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-background hover:text-foreground"><X className="size-3" /></button>
                </li>
              ))}
            </ul>
          )}
          <label htmlFor={`${listId}-input`} className="sr-only">Command</label>
          <textarea
            id={`${listId}-input`}
            ref={box}
            rows={1}
            value={text}
            onChange={(e) => { setText(e.target.value); setListOpen(true); if (panel?.type === "confirm") setPanel(null); }}
            onFocus={() => { setFocused(true); setListOpen(true); }}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
            onPaste={(e) => { const pasted = [...(e.clipboardData?.files ?? [])]; if (pasted.length) { e.preventDefault(); addFiles(pasted); } }}
            placeholder="Create a trip, ask a question, or paste a supplier offer..."
            role="combobox"
            aria-expanded={listOpen && listItems.length > 0}
            aria-controls={`${listId}-list`}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            maxLength={4000}
            className="block max-h-[168px] min-h-[76px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[15px] leading-6 tracking-[-0.005em] outline-none placeholder:text-muted-foreground/70 sm:min-h-[52px]"
          />
          <div className="flex items-center gap-1 px-2 pb-2">
            <input ref={fileInput} type="file" accept={ACCEPT.join(",")} multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
            <button type="button" onClick={() => fileInput.current?.click()} title="Attach a screenshot or PDF (or drop / paste one)" aria-label="Attach files"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent px-2 text-[12.5px] font-medium text-muted-foreground transition-colors hover:border-[var(--home-line)] hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Paperclip className="size-4" /><span className="hidden sm:inline">Attach</span>
            </button>
            <span className="ms-1 hidden truncate text-[11.5px] text-muted-foreground/90 md:inline">
              {drag ? "Drop to attach" : <>Search & navigation are free · <kbd className="rounded border bg-muted px-1 font-sans text-[10px]">/</kbd> to focus</>}
            </span>
            <span className="ms-auto" />
            {ai.available && ai.limit > 0 && (
              <span className="me-1 hidden items-center gap-1 rounded-full bg-[color-mix(in_srgb,#7c6cf0_10%,transparent)] px-2 py-0.5 text-[11px] font-medium text-[#6d5ce6] tabular-nums sm:inline-flex dark:text-[#a99cff]" title="AI requests left this month — only AI actions use them, and you confirm each one">
                <Sparkles className="size-3" />{left.toLocaleString()} left
              </span>
            )}
            <button type="button" onClick={submit} disabled={!text.trim() && !files.length} aria-label="Run" title="Run (Enter)"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-[12.5px] font-medium text-primary-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1),0_4px_12px_-4px_color-mix(in_srgb,var(--primary)_60%,transparent)] transition-[background,opacity,transform,box-shadow] duration-150 hover:bg-primary/90 active:scale-95 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}<span className="hidden sm:inline">Run</span>
            </button>
          </div>
        </div>

        {listOpen && listItems.length > 0 && !(panel?.type === "confirm") && (
          <ul id={`${listId}-list`} role="listbox" aria-label={showExamples ? "Example commands" : "Suggested actions"}
            className="absolute inset-x-0 top-full z-30 mt-2 animate-[dialog-in_130ms_cubic-bezier(0.2,0.7,0.2,1)] overflow-hidden rounded-xl border bg-card p-1.5 shadow-[0_16px_48px_-16px_rgba(0,0,0,0.3)]">
            <li role="presentation" className="px-2.5 pt-1 pb-1 text-[10.5px] font-medium tracking-[0.08em] text-muted-foreground/70 uppercase">{showExamples ? "Try" : "Suggested"}</li>
            {showExamples
              ? examples.map((ex, i) => (
                  <li key={ex} id={`${listId}-${i}`} role="option" aria-selected={i === cursor}
                    onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setCursor(i)} onClick={() => { setText(ex); box.current?.focus(); }}
                    className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] text-foreground/85", i === cursor && "bg-muted text-foreground")}>
                    <Search className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{ex}</span>
                  </li>
                ))
              : suggestions.map((s, i) => {
                  const Icon = ICON[s.intent.kind];
                  const blocked = s.ai && !ai.available;
                  return (
                    <li key={i} id={`${listId}-${i}`} role="option" aria-selected={i === cursor}
                      onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setCursor(i)} onClick={() => run(s)}
                      className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2", i === cursor && "bg-muted")}>
                      <span className={cn("grid size-7 shrink-0 place-items-center rounded-md", s.ai ? "bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] text-[#7c6cf0]" : "bg-muted text-foreground/70", i === cursor && !s.ai && "bg-background")}>
                        <Icon className="size-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{s.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{s.hint}</span>
                      </span>
                      {s.ai && <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", blocked ? "bg-muted text-muted-foreground" : "bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] text-[#6d5ce6] dark:text-[#a99cff]")}>{blocked ? "Unavailable" : "AI · 1 request"}</span>}
                      {i === cursor && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                    </li>
                  );
                })}
          </ul>
        )}
      </div>

      {!panel && !text && !files.length && examples.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 sm:-mx-8">
          <span className="text-[11.5px] text-muted-foreground">Try</span>
          {examples.slice(0, 3).map((ex, i) => (
            <button key={ex} type="button" onClick={() => { setText(ex); setListOpen(true); box.current?.focus(); }}
              className={cn(i === 2 && "hidden md:inline-block", "max-w-full truncate rounded-full border border-[var(--home-line)] bg-card/70 px-2.5 py-1 text-[12px]", "text-foreground/75 transition-[border-color,color,background] duration-150 hover:border-primary/40 hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
              {ex}
            </button>
          ))}
        </div>
      )}

      {fileError && <p className="px-1 text-xs text-danger" role="alert">{fileError}</p>}

      {panel?.type === "confirm" && <ConfirmPanel panel={panel} ai={ai} costLine={costLine} files={files.length} onCancel={() => { setPanel(null); box.current?.focus(); }} onConfirm={() => run(panel.suggestion, true)} onAlternative={(s) => run(s)} busy={busy} />}
      {panel?.type === "results" && <ResultsPanel panel={panel} onClose={() => setPanel(null)} />}
    </div>
  );
}

function ConfirmPanel({ panel, ai, costLine, files, onCancel, onConfirm, onAlternative, busy }: {
  panel: Extract<Panel, { type: "confirm" }>; ai: HomeAi; costLine: string; files: number; onCancel: () => void; onConfirm: () => void; onAlternative: (s: Suggestion) => void; busy: boolean;
}) {
  const s = panel.suggestion;
  const what = s.intent.kind === "ai_import" ? `Smart Import will read ${files === 1 ? "your file" : `your ${files} files`} and propose services you review before anything is added.`
    : s.intent.kind === "ai_quote" ? "TripQuote AI drafts the trip details, services and itinerary. Prices are never invented — you add them, and nothing is saved until you choose to."
      : "The Copilot answers using your workspace data. It can't change or send anything on its own.";
  return (
    <div role="region" aria-label="Confirm AI request" className="animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-xl border bg-card p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] text-[#7c6cf0]"><Sparkles className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{s.label}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{what}</p>
          {ai.available ? (
            <p className="mt-2 text-xs text-foreground/80"><span className="font-medium">Uses 1 AI request.</span>{costLine && <span className="text-muted-foreground"> {costLine}.</span>}</p>
          ) : (
            <p className="mt-2 text-xs text-danger">{ai.reason ?? "TripQuote AI isn't available for this workspace."}</p>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        {panel.alternatives.slice(0, 1).map((a) => (
          <Button key={a.label} variant="ghost" size="sm" onClick={() => onAlternative(a)} className="me-auto text-muted-foreground">{a.label} <span className="text-[11px]">· free</span></Button>
        ))}
        <Button variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
        {ai.available ? (
          <Button size="sm" onClick={onConfirm} loading={busy} autoFocus>{!busy && <Sparkles className="size-3.5" />} Continue · 1 request</Button>
        ) : ai.planAllows && ai.canManage ? (
          <Button size="sm" asChild><Link href="/dashboard/ai/settings">AI settings</Link></Button>
        ) : !ai.planAllows ? (
          <Button size="sm" asChild><Link href="/dashboard/billing">See plans</Link></Button>
        ) : null}
      </div>
    </div>
  );
}

function ResultsPanel({ panel, onClose }: { panel: Extract<Panel, { type: "results" }>; onClose: () => void }) {
  return (
    <section aria-label={panel.title} aria-busy={panel.loading} className="animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)] overflow-hidden rounded-xl border bg-card">
      <div className="flex h-10 items-center justify-between gap-2 border-b ps-4 pe-1.5">
        <h3 className="truncate text-[13px] font-semibold">{panel.title}</h3>
        <button type="button" onClick={onClose} aria-label="Close results" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3.5" /></button>
      </div>
      {panel.loading ? (
        <ul className="space-y-1 p-2" aria-hidden>
          {[0, 1, 2].map((i) => <li key={i} className="flex items-center gap-3 px-2 py-2"><span className="size-7 animate-pulse rounded-md bg-muted" /><span className="flex-1 space-y-1.5"><span className="block h-3 w-1/2 animate-pulse rounded bg-muted" /><span className="block h-2.5 w-1/3 animate-pulse rounded bg-muted" /></span></li>)}
        </ul>
      ) : panel.results.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">{panel.empty}</p>
      ) : (
        <ul className="scroll-thin max-h-[min(50vh,340px)] overflow-y-auto p-1.5">
          {panel.results.map((r) => {
            const Icon = RESULT_ICON[r.type];
            return (
              <li key={`${r.type}-${r.id}`}>
                <Link href={r.href} className="group flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-foreground/70 group-hover:bg-background"><Icon className="size-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{r.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.subtitle}</span>
                  </span>
                  {r.date && <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:inline">{formatDate(r.date, "en", { day: "numeric", month: "short" })}</span>}
                  {r.status && <StatusBadge status={r.status} />}
                  {panel.packages && <span className="shrink-0 text-xs font-medium text-primary">Use package</span>}
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {panel.more && !panel.loading && (
        <div className="border-t px-4 py-2 text-end">
          {panel.more.href
            ? <Link href={panel.more.href} className="text-xs font-medium text-primary hover:underline">{panel.more.label} →</Link>
            : <button type="button" onClick={panel.more.onClick} className="text-xs font-medium text-primary hover:underline">{panel.more.label} <kbd className="ms-1 rounded border bg-muted px-1 font-mono text-[10px] text-muted-foreground">Ctrl K</kbd></button>}
        </div>
      )}
    </section>
  );
}
