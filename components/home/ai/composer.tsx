"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUp, BarChart3, CalendarDays, Check, ChevronDown, FileText, MessageSquareText, Paperclip, RefreshCw, ScanLine, Search, Sparkles, Square, Wand2, X } from "lucide-react";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import { routeCommand, type Suggestion } from "@/lib/home/intent";

export type ToolId = "auto" | "import" | "quote" | "itinerary" | "analytics" | "search" | "ask" | "write";
export const TOOLS: Record<ToolId, { label: string; hint: string; icon: LucideIcon; ai: boolean; placeholder: string }> = {
  auto: { label: "Auto", hint: "Picks the right tool from your words and attachments — free whenever possible", icon: Wand2, ai: false, placeholder: "Ask anything, create a trip, or drop a supplier offer…" },
  import: { label: "Smart Import", hint: "Screenshots, PDFs or pasted offers → editable services", icon: ScanLine, ai: true, placeholder: "Attach confirmations or supplier offers — or paste the offer text…" },
  quote: { label: "Create Quotation", hint: "Customer request → editable quotation draft", icon: FileText, ai: true, placeholder: "Paste or describe the customer's request…" },
  itinerary: { label: "Build Itinerary", hint: "Day-by-day plan you can insert", icon: CalendarDays, ai: true, placeholder: "e.g. 10 days in Japan for a couple, culture and food…" },
  analytics: { label: "Business Analytics", hint: "Figures are free; explanations use AI", icon: BarChart3, ai: false, placeholder: "e.g. Revenue this month · Why did my win rate drop? · Unpaid payments…" },
  search: { label: "Search Workspace", hint: "Quotations, customers, packages — free", icon: Search, ai: false, placeholder: "Search your workspace…" },
  ask: { label: "Ask AI", hint: "Any question about your agency", icon: Sparkles, ai: true, placeholder: "Ask TripQuote AI anything about your agency…" },
  write: { label: "Write a message", hint: "Emails & WhatsApp in EN · HE · AR", icon: MessageSquareText, ai: true, placeholder: "Opens the writing assistant…" },
};
export const TOOL_IDS = Object.keys(TOOLS) as ToolId[];
const PRIMARY: ToolId[] = ["auto", "import", "quote", "itinerary", "analytics", "search"];
const MORE: ToolId[] = ["ask", "write"];

const fmtSize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

const ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"];
const MAX_FILES = 5;
const MAX_FILE = 8 * 1024 * 1024;

export interface ComposerApi { focus: () => void; attach: () => void; setText: (t: string) => void; addFiles: (files: File[]) => void }
export interface Submission { text: string; files: File[]; tool: ToolId; suggestion: Suggestion | null }

/** Large AI prompt box: free routing hints, tool selector, attachments (drop / paste / browse). */
export const Composer = forwardRef<ComposerApi, {
  onSubmit: (s: Submission) => void; onStop?: () => void; busy: boolean; docked: boolean; aiLeft: number | null; aiAvailable: boolean;
  tool: ToolId; onTool: (t: ToolId) => void; preferChat?: boolean;
  /** Describes a free follow-up command on the latest Smart Import result, or null. */
  followUp?: (text: string) => string | null;
}>(function Composer({ onSubmit, onStop, busy, docked, aiLeft, aiAvailable, tool, onTool, preferChat, followUp }, ref) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [focused, setFocused] = useState(false);
  const [drag, setDrag] = useState(false);
  const [pick, setPick] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // Thumbnails for attached images (object URLs live only while attached).
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    const urls = files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : ""));
    setThumbs(urls);
    return () => urls.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);

  // Autosize 1–8 lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const follow = !files.length && text.trim() && (tool === "auto" || tool === "import") ? followUp?.(text) ?? null : null;
  const suggestions = useMemo(() => {
    if (tool !== "auto" || follow) return [];
    const s = routeCommand(text, { files: files.length });
    // In a conversation, open-ended text is a follow-up for the AI rather than a search.
    if (preferChat && s[0]?.intent.kind === "search" && s[0].label.startsWith("Search for")) {
      const chat = s.find((x) => x.intent.kind === "ask_ai");
      if (chat) return [chat, ...s.filter((x) => x !== chat)];
    }
    return s;
  }, [text, files.length, tool, preferChat, follow]);
  useEffect(() => setPick(0), [text, files.length, tool]);

  const addFiles = useCallback((list: File[]) => {
    setError("");
    const ok = list.filter((f) => ACCEPT.includes(f.type));
    if (ok.length < list.length) setError("Some files were skipped — use PNG, JPG, WEBP, GIF or PDF.");
    const big = ok.find((f) => f.size > MAX_FILE);
    if (big) setError(`“${big.name}” is over 8 MB.`);
    setFiles((cur) => [...cur, ...ok.filter((f) => f.size <= MAX_FILE)].slice(0, MAX_FILES));
    box.current?.focus();
  }, []);

  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus(), attach: () => input.current?.click(), setText: (t: string) => { setText(t); requestAnimationFrame(() => box.current?.focus()); }, addFiles }), [addFiles]);

  const canSend = !busy && (text.trim().length > 0 || files.length > 0 || tool === "write");
  const submit = (s: Suggestion | null = suggestions[pick] ?? null) => {
    if (!canSend) return;
    onSubmit({ text: text.trim(), files, tool, suggestion: s });
    setText("");
    setFiles([]);
    setError("");
  };

  const active = TOOLS[tool];
  const top = suggestions[pick];
  const hintCost = tool !== "auto" ? (active.ai ? "AI · 1 request" : tool === "analytics" ? "Figures free · questions 1 AI request" : "Free") : top ? (top.ai ? "AI · 1 request" : "Free") : null;

  return (
    <div className="w-full">
      <div
        data-tour="home-command"
        onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles([...e.dataTransfer.files]); }}
        className={cn(
          "ai-composer relative rounded-[22px] border bg-card/95 backdrop-blur-xl transition-[border-color,box-shadow] duration-200",
          focused ? "border-primary/40 shadow-[0_0_0_5px_color-mix(in_srgb,var(--primary)_10%,transparent),0_18px_50px_-20px_color-mix(in_srgb,var(--primary)_45%,transparent)]" : "shadow-[0_1px_2px_rgba(16,24,40,0.04),0_18px_50px_-24px_rgba(51,85,214,0.35)] dark:shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_18px_50px_-24px_rgba(0,0,0,0.8)]",
          drag && "border-dashed border-primary bg-primary-soft/40",
        )}
      >
        {files.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto px-4 pt-3.5 pb-0.5 scroll-thin" aria-label="Attached files">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="group/file relative flex w-[200px] shrink-0 animate-[dialog-in_160ms_ease-out] items-center gap-2.5 rounded-xl border bg-muted/50 p-1.5 pe-2 motion-reduce:animate-none">
                <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg border bg-card">
                  {thumbs[i] ? <img src={thumbs[i]} alt="" className="h-full w-full object-cover object-top" /> : f.type === "application/pdf" ? <span className="flex flex-col items-center text-danger"><FileText className="size-4" /><span className="text-[8.5px] font-bold tracking-wide">PDF</span></span> : <FileText className="size-4 text-muted-foreground" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium" title={f.name}>{f.name}</span>
                  <span className="block text-[10.5px] text-muted-foreground">{fmtSize(f.size)} · uploads when sent</span>
                </span>
                <button type="button" onClick={() => setFiles((xs) => xs.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="absolute -end-1.5 -top-1.5 grid size-5 place-items-center rounded-full border bg-card text-muted-foreground shadow-sm transition-opacity hover:text-foreground focus-visible:opacity-100 sm:opacity-0 sm:group-hover/file:opacity-100"><X className="size-3" /></button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor="ai-composer-input" className="sr-only">Message TripQuote</label>
        <textarea
          id="ai-composer-input"
          ref={box}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
            else if (e.key === "Tab" && suggestions.length > 1 && text) { e.preventDefault(); setPick((p) => (p + (e.shiftKey ? suggestions.length - 1 : 1)) % suggestions.length); }
            else if (e.key === "Escape" && text) setText("");
          }}
          onPaste={(e) => { const pasted = [...(e.clipboardData?.files ?? [])]; if (pasted.length) { e.preventDefault(); addFiles(pasted); } }}
          placeholder={active.placeholder}
          maxLength={4000}
          className={cn("block w-full resize-none bg-transparent px-5 pt-4 pb-2 text-[15.5px] leading-6 outline-none placeholder:text-muted-foreground/70", docked ? "min-h-[52px]" : "min-h-[84px] sm:min-h-[96px]")}
        />
        <div className="flex items-center gap-1 px-2.5 pb-2.5">
          <input ref={input} type="file" accept={ACCEPT.join(",")} multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <button type="button" onClick={() => input.current?.click()} title="Attach screenshots or PDFs (or drop / paste them)" aria-label="Attach files"
            className="grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Paperclip className="size-4" />
          </button>
          <span data-tour="ai-tools">
            <Menu label="Choose a tool" align="start"
              items={[
                { type: "label", label: "Mode" },
                ...PRIMARY.map((id) => ({ label: TOOLS[id].label, hint: id === "auto" ? "" : TOOLS[id].ai ? "AI" : id === "analytics" ? "Free figures" : "Free", icon: id === tool ? Check : TOOLS[id].icon, onSelect: () => { onTool(id); if (id === "import" && !files.length) input.current?.click(); box.current?.focus(); } })),
                { type: "separator" as const },
                ...MORE.map((id) => ({ label: TOOLS[id].label, hint: "AI", icon: id === tool ? Check : TOOLS[id].icon, onSelect: () => { onTool(id); box.current?.focus(); } })),
              ]}
              trigger={({ ref: r, props }) => (
                <button ref={r} {...props} type="button" title={active.hint}
                  className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    tool === "auto" ? "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground" : "border-[#7c6cf0]/30 bg-[color-mix(in_srgb,#7c6cf0_9%,transparent)] text-[#6d5ce6] dark:text-[#b3a8ff]")}>
                  <active.icon className="size-3.5" />{active.label}<ChevronDown className="size-3 opacity-60" />
                </button>
              )} />
          </span>
          {tool !== "auto" && <button type="button" onClick={() => onTool("auto")} aria-label="Back to Auto" className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="size-3" /></button>}
          <span className="ms-auto" />
          {aiAvailable && aiLeft !== null && <span className="me-1 hidden text-[11.5px] text-muted-foreground tabular-nums sm:inline" title="AI requests left this month — search, lists and figures are always free">{aiLeft.toLocaleString()} AI left</span>}
          {busy && onStop ? (
            <button type="button" onClick={onStop} aria-label="Stop" title="Stop" className="grid size-9 place-items-center rounded-full bg-foreground text-background transition-transform active:scale-95"><Square className="size-3.5 fill-current" /></button>
          ) : (
            <button type="button" onClick={() => submit()} disabled={!canSend} aria-label="Send" title="Send (Enter)"
              className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_16px_-6px_color-mix(in_srgb,var(--primary)_70%,transparent)] transition-[background,transform,opacity] duration-150 hover:bg-primary/90 active:scale-95 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card">
              <ArrowUp className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Routing preview: what Enter will do, and whether it's free. Tab cycles alternatives. */}
      <div className="mt-2 flex min-h-6 flex-wrap items-center gap-1.5 px-2 text-[12px]" aria-live="polite">
        {error ? <span className="text-danger" role="alert">{error}</span> : follow ? (
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/40 bg-primary-soft/60 px-2.5 py-1 text-foreground">
            <RefreshCw className="size-3 text-primary" /><span className="truncate">{follow}</span><span className="shrink-0 text-[10.5px] text-success">free</span>
          </span>
        ) : (text.trim() || files.length) && tool === "auto" && suggestions.length > 0 ? (
          <>
            {suggestions.slice(0, 3).map((s, i) => (
              <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => submit(s)}
                className={cn("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors", i === pick ? "border-primary/40 bg-primary-soft/60 text-foreground" : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground")}>
                {s.ai ? <Sparkles className="size-3 text-[#7c6cf0]" /> : <Search className="size-3" />}
                <span className="truncate">{s.label}</span>
                <span className={cn("shrink-0 text-[10.5px]", s.ai ? "text-[#6d5ce6] dark:text-[#b3a8ff]" : "text-success")}>{s.ai ? (aiAvailable ? "AI" : "AI · off") : "free"}</span>
              </button>
            ))}
            {suggestions.length > 1 && <span className="hidden text-[11px] text-muted-foreground/70 md:inline"><kbd className="rounded border bg-muted px-1 font-sans text-[10px]">Tab</kbd> to switch</span>}
          </>
        ) : hintCost && tool !== "auto" ? (
          <span className="text-muted-foreground">{active.hint} · <span className={active.ai ? "text-[#6d5ce6] dark:text-[#b3a8ff]" : "text-success"}>{hintCost}</span></span>
        ) : (
          <span className="text-muted-foreground/80">Search, lists and figures are free · AI requests are confirmed first · <kbd className="rounded border bg-muted px-1 font-sans text-[10px]">Shift</kbd>+<kbd className="rounded border bg-muted px-1 font-sans text-[10px]">Enter</kbd> new line</span>
        )}
      </div>
    </div>
  );
});
