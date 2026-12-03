"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3, CalendarDays, House, ChevronRight, FileText, LayoutDashboard, Library, LifeBuoy, Menu, MoreHorizontal, PanelLeftClose, PanelLeftOpen, Plus, Puzzle, ScanLine, Search, Settings, Sparkles, Users, X,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/logo";
import { NotificationBell } from "@/components/app/notification-bell";
import { Button } from "@/components/ui/button";
import { AccountMenu } from "@/components/app/account-menu";
import { useCommandMenu } from "@/components/app/command-menu";
import { cn } from "@/lib/utils";
import { SIDEBAR_COOKIE, SIDEBAR_DENSITY_KEY, SIDEBAR_WIDTH, pickNavLevel, type NavLevel, type SidebarDensity } from "@/lib/sidebar";
import { CATALOG_UPDATED_AT } from "@/lib/extensions/registry";
import { AiButton } from "@/components/ai/ai-button";

const EXT_SEEN_KEY = "tq-ext-seen";
/** True when the catalog gained extensions since this browser last opened the marketplace. */
function useNewExtensions() {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const check = () => {
      let seen: string | null = null;
      try { seen = window.localStorage.getItem(EXT_SEEN_KEY); } catch { /* private mode */ }
      setFresh(!seen || seen < CATALOG_UPDATED_AT);
    };
    check();
    window.addEventListener(EXT_SEEN_KEY, check);
    window.addEventListener("storage", check);
    return () => { window.removeEventListener(EXT_SEEN_KEY, check); window.removeEventListener("storage", check); };
  }, []);
  return fresh;
}

/**
 * `priority`: when vertical space runs out, the highest numbers move into the
 * "More" menu first. 0 = always visible.
 */
type NavItem = { href: string; label: string; icon: typeof FileText; exact?: boolean; dot?: "extensions"; priority: number };
const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard/home", label: "Home", icon: House, exact: true, priority: 0 },
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true, priority: 1 },
      { href: "/dashboard/quotes", label: "Quotations", icon: FileText, priority: 0 },
      { href: "/dashboard/customers", label: "Customers", icon: Users, priority: 0 },
      { href: "/dashboard/library", label: "Packages & library", icon: Library, priority: 3 },
      { href: "/dashboard/calendar", label: "Calendar", icon: CalendarDays, priority: 5 },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/dashboard/ai", label: "AI Assistant", icon: Sparkles, exact: true, priority: 2 },
      { href: "/dashboard/ai/import", label: "Smart Import", icon: ScanLine, priority: 7 },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/dashboard/analytics", label: "Analytics", icon: BarChart3, priority: 4 },
      { href: "/dashboard/extensions", label: "Marketplace", icon: Puzzle, dot: "extensions", priority: 6 },
    ],
  },
  { label: "Help", items: [{ href: "/dashboard/support", label: "Help & support", icon: LifeBuoy, priority: 8 }] },
];
const ALL_ITEMS = GROUPS.flatMap((g) => g.items);
const MOVABLE = [...ALL_ITEMS].filter((i) => i.priority > 0).sort((a, b) => b.priority - a.priority);
const PRIORITIES = GROUPS.map((g) => g.items.map((i) => i.priority));

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);
const isActive = (path: string, href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));

// ── Tooltip (portal, so the narrow sidebar never clips it) ──────────
function Tip({ label, hint, show, children }: { label: string; hint?: string; show: boolean; children: React.ReactElement }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const open = () => {
    if (!show || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setPos({ x: r.right + 10, y: r.top + r.height / 2 });
  };
  const close = () => setPos(null);
  useEffect(() => { if (!show) setPos(null); }, [show]);
  return (
    <span ref={ref} className="block" onMouseEnter={open} onMouseLeave={close} onFocus={open} onBlur={close}>
      {children}
      {pos && show && typeof document !== "undefined" && createPortal(
        <span role="tooltip" className="pointer-events-none fixed z-[60] flex -translate-y-1/2 animate-[tip-in_120ms_ease-out] items-center gap-2 rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-background shadow-lg" style={{ left: pos.x, top: pos.y }}>
          {label}
          {hint && <kbd className="rounded bg-background/15 px-1 font-mono text-[10px]">{hint}</kbd>}
        </span>,
        document.body,
      )}
    </span>
  );
}

/** Text that fades and clips instead of wrapping while the sidebar width animates. */
function Label({ collapsed, children, className }: { collapsed: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("min-w-0 overflow-hidden whitespace-nowrap transition-opacity duration-150", collapsed ? "w-0 opacity-0" : "opacity-100 delay-100", className)} aria-hidden={collapsed || undefined}>
      {children}
    </span>
  );
}

function NavLink({ n, collapsed, compact, active, dot, onNavigate }: { n: NavItem; collapsed: boolean; compact: boolean; active: boolean; dot: boolean; onNavigate?: () => void }) {
  return (
    <Tip label={dot ? `${n.label} · New` : n.label} show={collapsed}>
      <Link
        href={n.href}
        onClick={onNavigate}
        data-tour={`nav:${n.href === "/dashboard" ? "overview" : n.href.split("/").pop()}`}
        aria-current={active ? "page" : undefined}
        aria-label={collapsed ? n.label : undefined}
        className={cn(
          "flex items-center rounded-md text-[13px] transition-[background,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "h-7" : "h-8",
          collapsed ? "justify-center gap-0 px-0" : "gap-2.5 px-2.5",
          active ? "bg-card font-medium text-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_rgba(0,0,0,0.04)]" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
        )}
      >
        <span className="relative shrink-0">
          <n.icon className={cn("size-4", active && "text-primary")} />
          {dot && <span className={cn("absolute -end-0.5 -top-0.5 size-[7px] rounded-full bg-primary ring-2 ring-sidebar transition-opacity duration-150", collapsed ? "opacity-100" : "opacity-0")} aria-hidden />}
        </span>
        <Label collapsed={collapsed} className={cn(dot && !collapsed && "flex flex-1 items-center")}>
          {n.label}
          {dot && <span className="ms-auto rounded-full bg-primary-soft px-1.5 py-px text-[10.5px] font-medium text-primary">New<span className="sr-only"> extensions available</span></span>}
        </Label>
      </Link>
    </Tip>
  );
}

/** "More" flyout: pages that didn't fit, always one click away. Opens to the right of the sidebar. */
function MoreMenu({ items, collapsed, compact, path, newExtensions, onNavigate }: { items: NavItem[]; collapsed: boolean; compact: boolean; path: string; newExtensions: boolean; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const anyActive = items.some((i) => isActive(path, i.href, i.exact));
  const anyDot = items.some((i) => i.dot === "extensions" && newExtensions);

  useLayoutEffect(() => {
    if (!open || !btn.current || !panel.current) return;
    const r = btn.current.getBoundingClientRect();
    const h = panel.current.offsetHeight;
    setPos({ left: Math.min(r.right + 8, window.innerWidth - 248), top: Math.max(8, Math.min(r.top - 4, window.innerHeight - h - 8)) });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const links = () => [...(panel.current?.querySelectorAll<HTMLElement>("a") ?? [])];
    requestAnimationFrame(() => links()[0]?.focus());
    const down = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); btn.current?.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const l = links(), i = l.indexOf(document.activeElement as HTMLElement);
      l[(i + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length]?.focus();
    };
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("mousedown", down); window.removeEventListener("keydown", key); };
  }, [open]);
  useEffect(() => setOpen(false), [path]);

  return (
    <>
      <Tip label="More" show={collapsed && !open}>
        <button
          ref={btn}
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={collapsed ? `More pages (${items.length})` : undefined}
          className={cn(
            "flex w-full items-center rounded-md text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact ? "h-7" : "h-8",
            collapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
            anyActive ? "font-medium text-foreground" : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
            open && "bg-card text-foreground shadow-[0_0_0_1px_var(--border)]",
          )}
        >
          <span className="relative shrink-0">
            <MoreHorizontal className={cn("size-4", anyActive && "text-primary")} />
            {(anyDot || anyActive) && <span className={cn("absolute -end-0.5 -top-0.5 size-[7px] rounded-full ring-2 ring-sidebar", anyActive ? "bg-foreground" : "bg-primary")} aria-hidden />}
          </span>
          <Label collapsed={collapsed} className="flex flex-1 items-center">More<span className="ms-auto flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">{items.length}<ChevronRight className="size-3.5" /></span></Label>
        </button>
      </Tip>
      {open && createPortal(
        <div ref={panel} role="menu" aria-label="More pages" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }} className="fixed z-[70] w-[240px] animate-[dialog-in_130ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-xl border bg-card p-1.5 shadow-[0_16px_48px_-12px_rgba(0,0,0,0.35)]">
          {GROUPS.map((g) => {
            const list = g.items.filter((i) => items.includes(i));
            if (!list.length) return null;
            return (
              <div key={g.label} className="py-0.5">
                <p className="px-2 pt-1 pb-0.5 text-[10.5px] font-medium tracking-[0.08em] text-muted-foreground/70 uppercase">{g.label}</p>
                {list.map((n) => {
                  const on = isActive(path, n.href, n.exact);
                  return (
                    <Link key={n.href} href={n.href} role="menuitem" onClick={() => { setOpen(false); onNavigate?.(); }} aria-current={on ? "page" : undefined}
                      className={cn("flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px] outline-none transition-colors hover:bg-muted focus-visible:bg-muted", on ? "font-medium text-foreground" : "text-foreground/80")}>
                      <n.icon className={cn("size-4", on ? "text-primary" : "text-muted-foreground")} />
                      <span className="flex-1">{n.label}</span>
                      {n.dot === "extensions" && newExtensions && <span className="rounded-full bg-primary-soft px-1.5 py-px text-[10.5px] font-medium text-primary">New</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}

function SidebarBody({ collapsed, onNavigate, agencyName, userName, email, planName, fitToHeight, density, onDensity }: {
  collapsed: boolean; onNavigate?: () => void; agencyName: string; userName: string; email: string; planName: string; fitToHeight: boolean; density: SidebarDensity; onDensity: (d: SidebarDensity) => void;
}) {
  const path = usePathname();
  const cmd = useCommandMenu();
  const newExtensions = useNewExtensions();
  const navRef = useRef<HTMLElement>(null);
  const [level, setLevel] = useState<NavLevel | null>(null);

  // Fit the navigation to the available height: comfortable → compact → "More" menu → (last resort) scroll.
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el || !fitToHeight) { setLevel(null); return; }
    const measure = () => setLevel(pickNavLevel(PRIORITIES, el.clientHeight, density));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitToHeight, density]);

  // Verify against the real DOM (fonts, zoom, rounding): if it still overflows, move one more page into More.
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el || !level || level.scroll || el.scrollHeight <= el.clientHeight + 1) return;
    const movable = PRIORITIES.flat().filter((p) => p > 0).length;
    setLevel(level.moved < movable ? { density: level.density === "comfortable" && density === "auto" ? "compact" : level.density, moved: level.density === "comfortable" && density === "auto" ? level.moved : level.moved + 1, scroll: false } : { ...level, scroll: true });
  }, [level, density]);

  const compact = fitToHeight ? (level ? level.density === "compact" : density === "compact") : false;
  const movedSet = useMemo(() => new Set((level ? MOVABLE.slice(0, level.moved) : []).map((i) => i.href)), [level]);
  const moreItems = ALL_ITEMS.filter((i) => movedSet.has(i.href));
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !movedSet.has(i.href)) })).filter((g) => g.items.length);
  const scroll = !fitToHeight || level?.scroll || !level;

  return (
    <>
      <div className={cn("shrink-0 space-y-1.5 px-3 [@media(max-height:640px)]:space-y-1")}>
        <Tip label="Search" hint="Ctrl K" show={collapsed}>
          <button type="button" onClick={() => { onNavigate?.(); cmd.open(); }} aria-label="Search" className={cn("flex h-8 w-full items-center rounded-md border bg-card text-[13px] text-muted-foreground shadow-[0_1px_0_rgba(0,0,0,0.02)] transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(max-height:640px)]:h-7", collapsed ? "justify-center gap-0 px-0" : "gap-2 px-2.5")}>
            <Search className="size-3.5 shrink-0" />
            <Label collapsed={collapsed} className={cn(!collapsed && "flex flex-1 items-center")}>Search<kbd className="ms-auto rounded border bg-muted px-1 font-mono text-[10px]">Ctrl K</kbd></Label>
          </button>
        </Tip>
        <Tip label="New quotation" hint="N" show={collapsed}>
          <Link href="/dashboard/quotes/new" onClick={onNavigate} aria-label="New quotation" className={cn("flex h-8 w-full items-center rounded-md bg-primary text-[13px] font-medium text-primary-foreground shadow-sm shadow-primary/20 transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar [@media(max-height:640px)]:h-7", collapsed ? "justify-center gap-0 px-0" : "gap-2 px-3")}>
            <Plus className="size-4 shrink-0" />
            <Label collapsed={collapsed}>New quotation</Label>
          </Link>
        </Tip>
      </div>

      <nav
        data-tour="sidebar-nav"
        ref={navRef}
        aria-label="Dashboard"
        className={cn(
          "mt-3 min-h-0 flex-1 overflow-x-hidden px-3 pb-2 [@media(max-height:640px)]:mt-2",
          // Always scroll-capable so nothing can ever be clipped; with a fitting level no scrollbar appears.
          "scroll-thin overflow-y-auto",
          scroll && "[scrollbar-gutter:stable]",
          !level && fitToHeight && "[@media(max-height:820px)]:[&_a]:h-7",
        )}
      >
        <div className={cn(compact ? "space-y-[9px]" : "space-y-4")}>
          {groups.map((g, gi) => (
            <div key={g.label} role="group" aria-label={g.label}>
              {/* Header: quiet uppercase label (comfortable + expanded); a hairline divider when compact or collapsed. */}
              {!compact && (
                <div className="relative mb-1.5 h-4" aria-hidden>
                  <p className={cn("absolute inset-0 flex items-center px-2.5 text-[10.5px] font-medium tracking-[0.08em] whitespace-nowrap text-muted-foreground/60 uppercase transition-opacity duration-150", collapsed ? "opacity-0" : "opacity-100 delay-100")}>{g.label}</p>
                  {gi > 0 && <span className={cn("absolute inset-x-2 top-1/2 h-px bg-border transition-opacity duration-150", collapsed ? "opacity-100" : "opacity-0")} />}
                </div>
              )}
              {compact && gi > 0 && <span className="mx-2 mb-[8px] block h-px bg-border/70" aria-hidden />}
              <div className={cn(!compact && "space-y-px")}>
                {g.items.map((n) => (
                  <NavLink key={n.href} n={n} collapsed={collapsed} compact={compact} active={isActive(path, n.href, n.exact)} dot={n.dot === "extensions" && newExtensions && !isActive(path, n.href)} onNavigate={onNavigate} />
                ))}
              </div>
            </div>
          ))}
          {moreItems.length > 0 && (
            <div>
              <span className="mx-2 mb-[8px] block h-px bg-border/70" aria-hidden />
              <MoreMenu items={moreItems} collapsed={collapsed} compact={compact} path={path} newExtensions={newExtensions} onNavigate={onNavigate} />
            </div>
          )}
        </div>
      </nav>

      {/* Account — anchored to the bottom */}
      <div className="shrink-0 border-t p-2.5 [@media(max-height:640px)]:p-2">
        <div className={cn("flex gap-1", collapsed ? "flex-col items-center" : "items-center")}>
          <AccountMenu agencyName={agencyName} userName={userName} email={email} planName={planName} collapsed={collapsed} onNavigate={onNavigate} density={fitToHeight ? density : undefined} onDensity={onDensity} />
          <Tip label="Notifications" show={collapsed}><span className="block"><NotificationBell /></span></Tip>
          <Tip label="Settings" show={collapsed}>
            <Link href="/dashboard/settings" onClick={onNavigate} aria-label="Settings" title={collapsed ? undefined : "Settings"} aria-current={isActive(path, "/dashboard/settings") ? "page" : undefined}
              className={cn("grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", isActive(path, "/dashboard/settings") && "bg-card text-primary shadow-[0_0_0_1px_var(--border)]")}>
              <Settings className="size-4" />
            </Link>
          </Tip>
        </div>
      </div>
    </>
  );
}

export function Sidebar({ agencyName, userName, email, planName, defaultCollapsed = false }: { agencyName: string; userName: string; email: string; planName: string; defaultCollapsed?: boolean }) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [ready, setReady] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [density, setDensity] = useState<SidebarDensity>("auto");
  const path = usePathname();
  const drawerRef = useRef<HTMLDivElement>(null);
  const cmd = useCommandMenu();

  const persist = useCallback((v: boolean) => {
    try { window.localStorage.setItem(STORAGE_KEY, v ? "1" : "0"); } catch { /* private mode */ }
    // Mirrored in a cookie so the server renders the right width — no flash on reload.
    document.cookie = `${SIDEBAR_COOKIE}=${v ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
    document.querySelector<HTMLElement>("[data-app-shell]")?.style.setProperty("--sidebar-w", `${v ? W_CLOSED : W_OPEN}px`);
  }, []);

  const toggle = useCallback(() => setCollapsed((c) => !c), []);
  useEffect(() => { if (ready) persist(collapsed); }, [collapsed, ready, persist]);

  // Sync with localStorage once (e.g. cookie cleared); enable transitions only after first paint
  useEffect(() => {
    let stored: string | null = null;
    let d: string | null = null;
    try { stored = window.localStorage.getItem(STORAGE_KEY); d = window.localStorage.getItem(SIDEBAR_DENSITY_KEY); } catch { /* ignore */ }
    const v = stored === null ? defaultCollapsed : stored === "1";
    setCollapsed(v);
    persist(v);
    if (d === "compact" || d === "comfortable") setDensity(d);
    const t = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(t);
  }, [defaultCollapsed, persist]);

  const changeDensity = useCallback((d: SidebarDensity) => {
    setDensity(d);
    try { window.localStorage.setItem(SIDEBAR_DENSITY_KEY, d); } catch { /* ignore */ }
  }, []);

  // Ctrl/⌘ + \ toggles the sidebar
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\" && !isTyping(document.activeElement)) { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [toggle]);

  // Mobile drawer: close on navigation, lock scroll, Esc to close, focus inside
  useEffect(() => { setDrawer(false); }, [path]);
  useEffect(() => {
    if (!drawer) return;
    document.body.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(false); };
    window.addEventListener("keydown", k);
    requestAnimationFrame(() => drawerRef.current?.querySelector<HTMLElement>("button")?.focus());
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", k); };
  }, [drawer]);

  const props = { agencyName, userName, email, planName };

  return (
    <>
      {/* Desktop: exactly one viewport tall, never adds a page scrollbar */}
      <aside
        className={cn("sticky top-0 hidden h-dvh max-h-dvh shrink-0 flex-col overflow-hidden border-e bg-sidebar lg:flex", ready && "transition-[width] duration-[250ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none")}
        style={{ width: collapsed ? W_CLOSED : W_OPEN }}
        aria-label="Sidebar"
        data-collapsed={collapsed || undefined}
      >
        <div className={cn("group/head relative flex h-14 shrink-0 items-center [@media(max-height:640px)]:h-12", collapsed ? "justify-center" : "justify-between ps-4 pe-2.5")}>
          {collapsed ? (
            <>
              <Link href="/dashboard/home" aria-label="TripQuote home" tabIndex={-1} className="transition-opacity duration-150 group-hover/head:opacity-0 group-focus-within/head:opacity-0"><LogoMark /></Link>
              <div className="absolute inset-0 grid place-items-center">
                <Tip label="Expand sidebar" hint="Ctrl \" show>
                  <button type="button" onClick={toggle} aria-label="Expand sidebar" aria-expanded={false} className="grid size-9 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity duration-150 group-hover/head:opacity-100 hover:bg-card hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <PanelLeftOpen className="size-[18px]" />
                  </button>
                </Tip>
              </div>
            </>
          ) : (
            <>
              <span className="overflow-hidden whitespace-nowrap"><Logo href="/dashboard/home" /></span>
              <button type="button" onClick={toggle} aria-label="Collapse sidebar" aria-expanded title="Collapse sidebar (Ctrl \)" className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <PanelLeftClose className="size-[18px]" />
              </button>
            </>
          )}
        </div>
        <SidebarBody collapsed={collapsed} fitToHeight density={density} onDensity={changeDensity} {...props} />
      </aside>

      {/* Mobile / tablet top bar */}
      <div className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur lg:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-1">
            <Button variant="ghost" size="icon" onClick={() => setDrawer(true)} aria-label="Open navigation" aria-expanded={drawer} aria-controls="mobile-nav"><Menu className="size-5" /></Button>
            <Logo href="/dashboard/home" />
          </div>
          <div className="flex items-center gap-1">
            <AiButton compact className="border-0 shadow-none" />
            <Button variant="ghost" size="icon" onClick={cmd.open} aria-label="Search"><Search className="size-4" /></Button>
            <Button asChild size="sm" className="max-[359px]:px-2.5"><Link href="/dashboard/quotes/new" aria-label="New quotation"><Plus className="size-4" /><span className="max-[359px]:sr-only">New</span></Link></Button>
          </div>
        </div>
      </div>

      {/* Mobile drawer: full labels, scrolls internally if a phone is very short */}
      <div className={cn("fixed inset-0 z-50 lg:hidden", drawer ? "visible" : "invisible delay-[250ms]")}>
        <div className={cn("absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-[250ms]", drawer ? "opacity-100" : "opacity-0")} onClick={() => setDrawer(false)} aria-hidden />
        <div
          id="mobile-nav"
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
          className={cn("absolute inset-y-0 left-0 flex h-dvh w-[288px] max-w-[85vw] flex-col bg-sidebar pb-[env(safe-area-inset-bottom)] shadow-2xl transition-transform duration-[250ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:transition-none", drawer ? "translate-x-0" : "-translate-x-full")}
          inert={!drawer}
        >
          <div className="flex h-14 shrink-0 items-center justify-between ps-4 pe-2.5">
            <Logo href="/dashboard/home" />
            <button type="button" onClick={() => setDrawer(false)} aria-label="Close navigation" className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-foreground"><X className="size-5" /></button>
          </div>
          <SidebarBody collapsed={false} onNavigate={() => setDrawer(false)} fitToHeight={false} density="comfortable" onDensity={changeDensity} {...props} />
        </div>
      </div>
    </>
  );
}

const STORAGE_KEY = "tq-sidebar-collapsed";
const W_OPEN = SIDEBAR_WIDTH.open;
const W_CLOSED = SIDEBAR_WIDTH.closed;
