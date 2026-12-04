"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3, CalendarDays, ListTodo, MessageSquare, Package, Compass, FlaskConical, GraduationCap, ClipboardPaste, Rocket, Columns2, CornerDownLeft, CreditCard, FileText, LayoutDashboard, Library, LifeBuoy, Loader2, Palette, Plus, Puzzle, ScanLine, Search, Settings2, Sparkles, User, Users,
} from "lucide-react";
import { commandSearch, type CommandResult } from "@/app/dashboard/command-actions";
import { readRecent } from "@/lib/recent";
import { matchesAction } from "@/lib/command-match";
import { GO_TO, goHint } from "@/lib/shortcuts";
import { toast } from "sonner";
import { Copy, History, Link as LinkIcon } from "lucide-react";
import { duplicateQuote } from "@/app/dashboard/quotes/actions";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface Action {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  href: string;
  shortcut?: string;
  group: "On this page" | "Create" | "Go to" | "Settings" | "Learn" | "Results" | "Recent" | "Recently opened" | "Recently visited";
  /** Extra words that should find this action (e.g. “logo” → Brand settings). */
  keywords?: string;
  /** Runs instead of navigating. */
  run?: () => void | Promise<void>;
}


const PAGES_KEY = "tq-recent-pages";
type VisitedPage = { path: string; title: string; at: number };

const STATIC: Action[] = [
  { id: "new", label: "New quotation — Quick create", icon: Plus, href: "/dashboard/quotes/new", shortcut: "N", group: "Create" },
  { id: "paste", label: "New quotation from Smart Paste", icon: ClipboardPaste, href: "/dashboard/quotes/new?paste=1", group: "Create" },
  { id: "advanced", label: "New quotation — Advanced editor", icon: Settings2, href: "/dashboard/quotes/new?mode=advanced", group: "Create" },
  { id: "go-home", label: "AI Workspace — chat, create and import", icon: Sparkles, href: "/dashboard/home", shortcut: goHint("/dashboard/home"), group: "Go to", keywords: "home ai chat assistant" },
  { id: "go-new-chat", label: "New AI chat", icon: MessageSquare, href: "/dashboard/home?new=1", group: "Create", keywords: "ai conversation ask" },
  { id: "go-overview", label: "Overview — analytics & Action Center", icon: LayoutDashboard, href: "/dashboard", shortcut: goHint("/dashboard"), group: "Go to" },
  { id: "go-quotes", label: "Quotations", icon: FileText, href: "/dashboard/quotes", shortcut: goHint("/dashboard/quotes"), group: "Go to" },
  { id: "go-customers", label: "Customers", icon: Users, href: "/dashboard/customers", shortcut: goHint("/dashboard/customers"), group: "Go to" },
  { id: "go-calendar", label: "Calendar — departures, follow-ups, payments", icon: CalendarDays, href: "/dashboard/calendar", shortcut: goHint("/dashboard/calendar"), group: "Go to" },
  { id: "go-tasks", label: "Tasks & follow-ups", icon: ListTodo, href: "/dashboard/tasks", shortcut: goHint("/dashboard/tasks"), group: "Go to", keywords: "todo reminders follow up" },
  { id: "compare", label: "Compare quotations side by side", icon: Columns2, href: "/dashboard/quotes/compare", group: "Create" },
  { id: "go-packages", label: "Travel packages", icon: Package, href: "/dashboard/packages", shortcut: goHint("/dashboard/packages"), group: "Go to", keywords: "package offers reusable trips" },
  { id: "go-library", label: "Library & templates — hotels, flights, texts", icon: Library, href: "/dashboard/library", shortcut: goHint("/dashboard/library"), group: "Go to", keywords: "hotels transfers activities flights policies terms templates" },
  { id: "go-extensions", label: "Extensions", icon: Puzzle, href: "/dashboard/extensions", shortcut: goHint("/dashboard/extensions"), group: "Go to", keywords: "marketplace integrations automations apps" },
  { id: "go-ai", label: "Ask TripQuote AI — quotations, itineraries, writing", icon: Sparkles, href: "/dashboard/home?tool=ask", group: "Go to" },
  { id: "go-import", label: "Smart Import — screenshots & PDFs", icon: ScanLine, href: "/dashboard/home?tool=import", group: "Go to", keywords: "scan upload document supplier offer" },
  { id: "go-analytics", label: "Analytics", icon: BarChart3, href: "/dashboard/analytics", shortcut: goHint("/dashboard/analytics"), group: "Go to" },
  { id: "go-support", label: "Support", icon: LifeBuoy, href: "/dashboard/support", group: "Go to" },
  { id: "go-settings", label: "Branding & settings", icon: Palette, href: "/dashboard/settings", shortcut: goHint("/dashboard/settings"), group: "Go to" },
  { id: "go-billing", label: "Plan & billing", icon: CreditCard, href: "/dashboard/billing", group: "Go to", keywords: "subscription invoice upgrade payment" },
  // Settings sections — found by what people call them.
  { id: "set-brand", label: "Brand — name, logo and colours", icon: Palette, href: "/dashboard/settings#brand", group: "Settings", keywords: "logo color colour agency name branding" },
  { id: "set-design", label: "Quotation design and language", icon: Palette, href: "/dashboard/settings#design", group: "Settings", keywords: "template theme language hebrew arabic customer page" },
  { id: "set-contact", label: "Contact details and social links", icon: Users, href: "/dashboard/settings#contact", group: "Settings", keywords: "email phone whatsapp address website instagram profile" },
  { id: "set-pricing", label: "Currency, markup, tax and numbering", icon: Settings2, href: "/dashboard/settings#pricing", group: "Settings", keywords: "currency markup margin tax validity prefix reference defaults pricing" },
  { id: "set-terms", label: "Default terms and cancellation policy", icon: FileText, href: "/dashboard/settings#terms", group: "Settings", keywords: "terms conditions payment cancellation policy" },
  { id: "set-security", label: "Sign-in security (two-step verification)", icon: Settings2, href: "/dashboard/settings#security", group: "Settings", keywords: "2fa mfa password security authenticator" },
  { id: "set-account", label: "Your profile and team", icon: User, href: "/dashboard/settings#account", group: "Settings", keywords: "name account team members" },
  { id: "set-ai", label: "AI settings and usage", icon: Sparkles, href: "/dashboard/ai/settings", group: "Settings", keywords: "ai key openai anthropic claude gemini credits usage limit" },
  // Learning — shown when searching ("tour", "learn", "guide", "practice", "setup"…).
  { id: "learn", label: "Learning Center — guides & tours", icon: GraduationCap, href: "/dashboard/support/learn", group: "Learn" },
  { id: "tour-home", label: "Take a tour of your workspace", icon: Compass, href: "/dashboard/home?tour=home", group: "Learn" },
  { id: "tour-first-quote", label: "Guided tour: create your first quotation", icon: Compass, href: "/dashboard/quotes/new?tour=first-quote", group: "Learn" },
  { id: "tour-practice", label: "Practice quotation with sample data (tour)", icon: FlaskConical, href: "/dashboard/quotes/new?practice=1&tour=first-quote-practice", group: "Learn" },
  { id: "setup", label: "Open the setup assistant", icon: Rocket, href: "/dashboard/home?onboarding=1", group: "Learn" },
];

const RESULT_ICON: Record<CommandResult["type"], LucideIcon> = { quote: FileText, customer: User, package: Package, library: Library, chat: MessageSquare };

const Ctx = createContext<{ open: () => void }>({ open: () => {} });
export const useCommandMenu = () => useContext(Ctx);

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

export function CommandMenuProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const pathRef = useRef(path);
  pathRef.current = path;
  const [recent, setRecent] = useState<Action[]>([]);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<CommandResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [cursor, setCursor] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const goPrefix = useRef(0);

  const show = useCallback(() => { setTerm(""); setCursor(0); setOpen(true); }, []);

  // Global shortcuts: ⌘K / Ctrl+K palette · N new quotation · G then a letter (lib/shortcuts GO_TO)
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); setTerm(""); setCursor(0); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(document.activeElement) || ref.current?.open) return;
      const k = e.key.toLowerCase();
      if (Date.now() - goPrefix.current < 1200) {
        const to = GO_TO.find((g) => g.key === k)?.href;
        goPrefix.current = 0;
        if (to) { e.preventDefault(); router.push(to); }
        return;
      }
      if (k === "g") { goPrefix.current = Date.now(); return; }
      if (k === "n") {
        e.preventDefault();
        // Context-aware: on the Customers pages N adds a customer, elsewhere it starts a quotation.
        if (pathRef.current.startsWith("/dashboard/customers")) window.dispatchEvent(new Event("tq:new-customer"));
        else router.push("/dashboard/quotes/new");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [router]);

  // Remember recently visited pages (titles come from each page's metadata).
  useEffect(() => {
    const t = setTimeout(() => {
      const title = document.title.replace(/ · TripQuote$/, "").trim();
      if (!path.startsWith("/dashboard") || !title) return;
      try {
        const list: VisitedPage[] = JSON.parse(localStorage.getItem(PAGES_KEY) ?? "[]");
        const next = [{ path, title, at: Date.now() }, ...list.filter((x) => x.path !== path)].slice(0, 8);
        localStorage.setItem(PAGES_KEY, JSON.stringify(next));
      } catch { /* private mode */ }
    }, 600);
    return () => clearTimeout(t);
  }, [path]);

  // Actions for the page you're on.
  const contextual = useMemo<Action[]>(() => {
    const out: Action[] = [];
    const quote = path.match(/^\/dashboard\/quotes\/([0-9a-f-]{36})$/i)?.[1];
    const customer = path.match(/^\/dashboard\/customers\/([0-9a-f-]{36})$/i)?.[1];
    if (quote) out.push({ id: "ctx-dup", label: "Duplicate this quotation", icon: Copy, href: "", group: "On this page", keywords: "copy clone", run: async () => {
      const r = await duplicateQuote(quote);
      if (r.ok) { toast.success("Duplicated — opening the copy"); router.push(`/dashboard/quotes/${r.id}`); } else toast.error(r.error);
    } });
    if (customer) out.push({ id: "ctx-quote-customer", label: "New quotation for this customer", icon: Plus, href: `/dashboard/quotes/new?customer=${customer}`, group: "On this page" });
    if (path.startsWith("/dashboard/customers") && !customer) out.push({ id: "ctx-add-customer", label: "Add a customer", icon: Plus, href: "/dashboard/customers?new=1", shortcut: "N", group: "On this page" });
    if (path.startsWith("/dashboard/packages")) out.push({ id: "ctx-package", label: "Start a quotation from a saved package", icon: Library, href: "/dashboard/home?q=Use%20a%20saved%20package", group: "On this page" });
    out.push({ id: "ctx-copy-link", label: "Copy link to this page", icon: LinkIcon, href: "", group: "On this page", keywords: "share url", run: async () => {
      await navigator.clipboard.writeText(window.location.href).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy the link"));
    } });
    return out;
  }, [path, router]);

  const [visited, setVisited] = useState<Action[]>([]);
  useEffect(() => {
    if (!open) return;
    try {
      const list: VisitedPage[] = JSON.parse(localStorage.getItem(PAGES_KEY) ?? "[]");
      setVisited(list.filter((x) => x.path !== pathRef.current).slice(0, 4).map((x) => ({ id: `visited-${x.path}`, label: x.title, hint: x.path.replace(/^\/dashboard\/?/, "") || "Overview", icon: History, href: x.path, group: "Recently visited" as const })));
    } catch { setVisited([]); }
  }, [open]);

  useEffect(() => {
    if (open) setRecent(readRecent().map((r) => ({ id: `recent-${r.type}-${r.id}`, label: r.title, hint: r.subtitle, icon: r.type === "quote" ? FileText : User, href: r.href, group: "Recently opened" as const })));
  }, [open]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Debounced server search (also loads "recent" when the box is empty)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await commandSearch(term);
        if (!cancelled) setResults(r);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, term ? 180 : 0);
    return () => { cancelled = true; clearTimeout(t); };
  }, [term, open]);

  const actions = useMemo<Action[]>(() => {
    const q = term.trim().toLowerCase();
    const fromServer: Action[] = results.map((r) => ({ id: `${r.type}-${r.id}`, label: r.title, hint: r.subtitle, icon: RESULT_ICON[r.type], href: r.href, group: q ? "Results" : "Recent" }));
    const statics = STATIC.filter((a) => !q || matchesAction(a, q));
    const rec = recent.filter((r) => !q || matchesAction(r, q));
    const here = contextual.filter((a) => !q || matchesAction(a, q));
    const pages = visited.filter((v) => !q || matchesAction(v, q));
    if (q) return [...here, ...fromServer, ...rec.filter((r) => !fromServer.some((s) => s.href === r.href)), ...statics, ...pages.filter((v) => !statics.some((s) => s.href === v.href))];
    // Empty box: what you can do here, then create, then where you were, then everywhere else.
    return [...here.filter((a) => a.id !== "ctx-copy-link"), ...statics.filter((a) => a.group === "Create"), ...rec, ...pages.filter((v) => !rec.some((r) => r.href === v.href)), ...fromServer.filter((s) => !rec.some((r) => r.href === s.href)), ...statics.filter((a) => a.group === "Go to")];
  }, [results, term, recent, contextual, visited]);

  useEffect(() => { setCursor((c) => Math.min(c, Math.max(0, actions.length - 1))); }, [actions.length]);
  useEffect(() => { listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest" }); }, [cursor]);

  function run(a: Action) {
    setOpen(false);
    if (a.run) void a.run();
    else router.push(a.href);
  }

  let lastGroup = "";
  return (
    <Ctx.Provider value={{ open: show }}>
      {children}
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onCancel={(e) => { e.preventDefault(); setOpen(false); }}
        onClick={(e) => { if (e.target === ref.current) setOpen(false); }}
        className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)]"
        aria-label="Command menu"
      >
        {open && (
          <div>
            <div className="flex items-center gap-2 border-b px-4">
              {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Search className="size-4 text-muted-foreground" />}
              <input
                autoFocus
                value={term}
                onChange={(e) => { setTerm(e.target.value); setCursor(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(actions.length - 1, c + 1)); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
                  else if (e.key === "Enter" && actions[cursor]) { e.preventDefault(); run(actions[cursor]!); }
                }}
                placeholder="Search quotations, customers, packages, chats… or jump anywhere"
                className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                aria-label="Command search"
                role="combobox"
                aria-expanded
                aria-controls="cmd-list"
                aria-activedescendant={actions[cursor] ? `cmd-${actions[cursor]!.id}` : undefined}
              />
              <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">Esc</kbd>
            </div>
            <ul id="cmd-list" ref={listRef} role="listbox" className="scroll-thin max-h-[min(60vh,420px)] overflow-y-auto p-2">
              {actions.length === 0 && !loading && <li className="px-3 py-8 text-center text-sm text-muted-foreground">No matches for “{term}”.</li>}
              {actions.map((a, i) => {
                const header = a.group !== lastGroup ? a.group : null;
                lastGroup = a.group;
                return (
                  <li key={a.id} role="presentation">
                    {header && <p className="px-3 pt-2 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{header}</p>}
                    <button
                      id={`cmd-${a.id}`}
                      role="option"
                      aria-selected={i === cursor}
                      data-idx={i}
                      type="button"
                      onMouseMove={() => setCursor(i)}
                      onClick={() => run(a)}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start text-sm", i === cursor ? "bg-muted" : "")}
                    >
                      <a.icon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{a.label}</span>
                        {a.hint && <span className="block truncate text-xs text-muted-foreground">{a.hint}</span>}
                      </span>
                      {a.shortcut && <kbd className="shrink-0 rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{a.shortcut}</kbd>}
                      {i === cursor && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t px-4 py-2 text-[11px] text-muted-foreground">
              <span>↑↓ to navigate · ↵ to open</span>
              <span>Ctrl/⌘ K anywhere</span>
            </div>
          </div>
        )}
      </dialog>
    </Ctx.Provider>
  );
}
