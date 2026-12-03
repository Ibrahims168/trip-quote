"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import type { LucideIcon } from "lucide-react";
import {
  Activity, ArrowRight, BarChart3, BookOpen, Building, Building2, Calendar, ChevronDown, ClipboardPaste, Crown, CreditCard, Eye, FileText, Globe2, HelpCircle, KanbanSquare,
  Library, LifeBuoy, Mail, Map, Menu, MessageCircle, Monitor, MonitorSmartphone, Moon, Newspaper, Palette, Play, Puzzle, Sparkles, Sun, UserRound, Users, Workflow, X,
} from "lucide-react";
import { Logo, LogoMark } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Item { href: string; label: string; desc: string; icon: LucideIcon }
type PreviewKind = "product" | "features" | "solutions" | "integrations" | "resources";
interface MenuDef { key: string; label: string; items: Item[]; preview: PreviewKind; cols?: 2 | 3 }

const MENUS: MenuDef[] = [
  {
    key: "product", label: "Product", preview: "product",
    items: [
      { href: "/#demo", label: "Product demo", desc: "Watch a quotation built, shared and accepted", icon: Play },
      { href: "/#product", label: "Product tour", desc: "Explore every part of the workspace", icon: FileText },
      { href: "/#ai", label: "TripQuote AI", desc: "Drafts, itineraries, reviews and messages", icon: Sparkles },
      { href: "/#customer", label: "Customer experience", desc: "What your clients actually receive", icon: MonitorSmartphone },
    ],
  },
  {
    key: "features", label: "Features", preview: "features", cols: 2,
    items: [
      { href: "/#features", label: "Smart Paste", desc: "Supplier messages into structured fields", icon: ClipboardPaste },
      { href: "/#features", label: "Sales pipeline", desc: "Every deal from draft to accepted", icon: KanbanSquare },
      { href: "/#features", label: "Customer management", desc: "Profiles, history and consent", icon: Users },
      { href: "/#features", label: "Business analytics", desc: "Win rate, profit and destinations", icon: BarChart3 },
      { href: "/#features", label: "Saved packages", desc: "Reusable itineraries and services", icon: Library },
      { href: "/#features", label: "Quotation tracking", desc: "Views, opens and responses", icon: Eye },
      { href: "/#features", label: "Automated workflows", desc: "Triggers, follow-ups and messages", icon: Workflow },
      { href: "/#features", label: "Custom branding", desc: "Your logo, colours and templates", icon: Palette },
    ],
  },
  {
    key: "solutions", label: "Solutions", preview: "solutions", cols: 2,
    items: [
      { href: "/#solution-agents", label: "Independent agents", desc: "Look like an agency of fifty", icon: UserRound },
      { href: "/#solution-small", label: "Small agencies", desc: "One consistent way to quote", icon: Building2 },
      { href: "/#solution-large", label: "Large agencies", desc: "Visibility across the pipeline", icon: Building },
      { href: "/#solution-operators", label: "Tour operators", desc: "Packages you build once", icon: Map },
      { href: "/#solution-dmc", label: "Destination management", desc: "Proposals partners understand", icon: Globe2 },
      { href: "/#solution-luxury", label: "Luxury planners", desc: "A proposal that feels like the trip", icon: Crown },
    ],
  },
  {
    key: "integrations", label: "Integrations", preview: "integrations",
    items: [
      { href: "/integrations#messaging", label: "Messaging", desc: "WhatsApp Business and Telegram", icon: MessageCircle },
      { href: "/integrations#payments", label: "Payments", desc: "Stripe payment links and status", icon: CreditCard },
      { href: "/integrations#productivity", label: "Calendar & email", desc: "Google and Microsoft — in development", icon: Calendar },
      { href: "/integrations#extensions", label: "Extensions marketplace", desc: "Features you can turn on", icon: Puzzle },
    ],
  },
  {
    key: "resources", label: "Resources", preview: "resources",
    items: [
      { href: "/help", label: "Help Center", desc: "Answers, how-tos and troubleshooting", icon: LifeBuoy },
      { href: "/changelog", label: "Changelog", desc: "What we shipped recently", icon: Newspaper },
      { href: "/#faq", label: "FAQ", desc: "Common questions, answered", icon: HelpCircle },
      { href: "/contact", label: "Contact", desc: "Talk to the TripQuote team", icon: Mail },
    ],
  },
];

function Preview({ kind, onNavigate }: { kind: PreviewKind; onNavigate: () => void }) {
  const box = "flex h-full flex-col justify-between rounded-xl border bg-muted/40 p-4 outline-none transition-colors hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring";
  const foot = (icon: LucideIcon, title: string, desc: string) => {
    const I = icon;
    return <div className="mt-3"><p className="flex items-center gap-1.5 text-[13px] font-medium"><I className="size-3.5 text-primary" /> {title}</p><p className="text-[12px] text-muted-foreground">{desc}</p></div>;
  };
  if (kind === "product") {
    return (
      <a href="/#demo" onClick={onNavigate} className={box}>
        <div className="relative h-[96px] overflow-hidden rounded-lg border bg-background p-2.5 shadow-sm">
          <div className="flex items-center justify-between text-[10px]"><span className="font-medium">Thailand Luxury Escape</span><span className="rounded-full bg-emerald-50 px-1.5 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">Accepted</span></div>
          <div className="mt-2 h-1.5 w-3/4 rounded-full bg-muted" /><div className="mt-1 h-1.5 w-1/2 rounded-full bg-muted" />
          <div className="mt-2.5 flex items-center justify-between text-[10px]"><span className="text-muted-foreground">Total</span><span className="font-semibold">$4,584</span></div>
          <span className="absolute -bottom-px left-0 h-[2px] w-full animate-[shimmer-x_2.4s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-primary to-transparent" />
        </div>
        {foot(Play, "Watch the 13-step demo", "From enquiry to accepted quotation.")}
      </a>
    );
  }
  if (kind === "features") {
    return (
      <a href="/#how-it-works" onClick={onNavigate} className={box}>
        <ol className="space-y-1.5 rounded-lg border bg-background p-2.5 text-[11px] shadow-sm">{["Import or create", "Personalize", "Share and track"].map((s, i) => <li key={s} className="flex items-center gap-2"><span className="grid size-4 place-items-center rounded-full bg-primary/12 font-mono text-[9px] text-primary">{i + 1}</span>{s}</li>)}</ol>
        {foot(ArrowRight, "How it works", "Three steps, one workspace.")}
      </a>
    );
  }
  if (kind === "solutions") {
    return (
      <a href="/#pricing" onClick={onNavigate} className={box}>
        <div className="rounded-lg border bg-background p-3 shadow-sm">
          <p className="text-[10px] tracking-wider text-muted-foreground uppercase">Free plan</p>
          <p className="mt-0.5 text-[20px] font-semibold tracking-tight">$0 <span className="text-[11px] font-normal text-muted-foreground">/ month</span></p>
          <p className="text-[11px] text-muted-foreground">No credit card required</p>
        </div>
        {foot(CreditCard, "See pricing", "Plans for every size of business.")}
      </a>
    );
  }
  if (kind === "integrations") {
    return (
      <Link href="/integrations" onClick={onNavigate} className={box}>
        <div className="relative grid h-[96px] place-items-center rounded-lg border bg-background shadow-sm">
          <LogoMark className="size-8" />
          {[[12, 18], [78, 14], [8, 70], [82, 72]].map(([x, y], i) => <span key={i} className="absolute size-4 rounded-md border bg-muted" style={{ left: `${x}%`, top: `${y}%` }} />)}
        </div>
        {foot(Puzzle, "All integrations", "Available, in development and planned.")}
      </Link>
    );
  }
  return (
    <Link href="/status" onClick={onNavigate} className={box}>
      <div className="space-y-1.5 rounded-lg border bg-background p-3 shadow-sm">
        {["Application", "Quotation links", "Database"].map((c) => <p key={c} className="flex items-center justify-between text-[11px]"><span>{c}</span><span className="h-1.5 w-10 rounded-full bg-muted" /></p>)}
      </div>
      {foot(Activity, "System status", "Live checks and incident history.")}
    </Link>
  );
}

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [dir, setDir] = useState(0);
  const [pill, setPill] = useState<{ left: number; width: number; show: boolean }>({ left: 0, width: 0, show: false });
  const navRef = useRef<HTMLDivElement>(null);
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const panelRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => {
    document.body.style.overflow = mobile ? "hidden" : "";
    if (!mobile) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMobile(false); };
    const onResize = () => { if (window.innerWidth >= 1024) setMobile(false); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", onKey); window.removeEventListener("resize", onResize); };
  }, [mobile]);

  const movePill = (el: HTMLElement | null) => {
    const nav = navRef.current;
    if (!el || !nav) return setPill((p) => ({ ...p, show: false }));
    const a = el.getBoundingClientRect(), b = nav.getBoundingClientRect();
    setPill({ left: a.left - b.left, width: a.width, show: true });
  };
  const open = useCallback((key: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpenKey((prev) => {
      if (prev && prev !== key) setDir(MENUS.findIndex((m) => m.key === key) > MENUS.findIndex((m) => m.key === prev) ? 1 : -1);
      else if (!prev) setDir(0);
      return key;
    });
  }, []);
  const scheduleClose = () => { if (closeTimer.current) clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setOpenKey(null), 140); };
  const close = useCallback((focusKey?: string) => { setOpenKey(null); if (focusKey) triggers.current[focusKey]?.focus(); }, []);

  useEffect(() => {
    if (!openKey) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close(openKey); } };
    const onDown = (e: MouseEvent) => { if (!panelRef.current?.contains(e.target as Node) && !navRef.current?.contains(e.target as Node)) setOpenKey(null); };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("mousedown", onDown); };
  }, [openKey, close]);

  const onTriggerKey = (e: React.KeyboardEvent, i: number) => {
    const key = MENUS[i]!.key;
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open(key);
      requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>("a")?.focus());
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = MENUS[(i + (e.key === "ArrowRight" ? 1 : MENUS.length - 1)) % MENUS.length]!.key;
      triggers.current[next]?.focus();
      if (openKey) open(next);
    }
  };
  const onPanelKey = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const links = [...(panelRef.current?.querySelectorAll<HTMLElement>("a") ?? [])];
    const i = links.indexOf(document.activeElement as HTMLElement);
    links[(i + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length]?.focus();
  };

  const menu = MENUS.find((m) => m.key === openKey);
  const navLink = "relative rounded-full px-2.5 py-1.5 text-muted-foreground transition-colors hover:text-foreground xl:px-3";

  // Desktop order: Product, Features, Solutions, Integrations, Pricing, Resources
  const before = MENUS.slice(0, 4);
  const after = MENUS.slice(4);
  const trigger = (m: MenuDef) => {
    const i = MENUS.indexOf(m);
    return (
      <button
        key={m.key}
        ref={(el) => { triggers.current[m.key] = el; }}
        type="button"
        aria-expanded={openKey === m.key}
        aria-controls="mega-panel"
        onMouseEnter={(e) => { movePill(e.currentTarget); open(m.key); }}
        onFocus={(e) => movePill(e.currentTarget)}
        onClick={() => (openKey === m.key ? setOpenKey(null) : open(m.key))}
        onKeyDown={(e) => onTriggerKey(e, i)}
        className={cn("relative inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 transition-colors xl:px-3", openKey === m.key ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
      >
        {m.label}<ChevronDown className={cn("size-3.5 opacity-60 transition-transform duration-300", openKey === m.key && "rotate-180")} />
      </button>
    );
  };

  return (
    <header className={cn("sticky top-0 z-40 transition-[background,border-color,box-shadow] duration-300", scrolled || mobile || openKey ? "border-b bg-background/90 backdrop-blur-xl backdrop-saturate-150" : "border-b border-transparent")}>
      <div className="mx-auto flex h-[60px] max-w-[1200px] items-center justify-between gap-4 px-5">
        <div className="flex items-center gap-6">
          <Logo />
          <div ref={navRef} className="relative hidden lg:block" onMouseLeave={() => { movePill(null); scheduleClose(); }}>
            <span aria-hidden className={cn("absolute top-1/2 h-8 -translate-y-1/2 rounded-full bg-muted transition-all duration-300 ease-out", pill.show ? "opacity-100" : "opacity-0")} style={{ left: pill.left, width: pill.width }} />
            <nav className="relative flex items-center text-[14px]" aria-label="Main">
              {before.map(trigger)}
              <a href="/#pricing" onMouseEnter={(e) => { movePill(e.currentTarget); scheduleClose(); }} onFocus={(e) => movePill(e.currentTarget)} className={navLink}>Pricing</a>
              {after.map(trigger)}
            </nav>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/login">Sign in</Link></Button>
          <Button asChild size="sm" className="group hidden sm:inline-flex"><Link href="/signup">Get started <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" /></Link></Button>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobile(!mobile)} aria-label={mobile ? "Close menu" : "Open menu"} aria-expanded={mobile} aria-controls="mobile-menu">
            {mobile ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>

      {/* Desktop mega panel */}
      {menu && (
        <div className="absolute inset-x-0 top-full hidden lg:block" onMouseEnter={() => open(menu.key)} onMouseLeave={scheduleClose}>
          <div className="mx-auto max-w-[1200px] px-5 pt-2">
            <div
              id="mega-panel"
              ref={panelRef}
              onKeyDown={onPanelKey}
              className={cn("mx-auto origin-top animate-[dialog-in_180ms_cubic-bezier(0.2,0.7,0.2,1)] overflow-hidden rounded-2xl border bg-card shadow-[0_24px_70px_-24px_rgba(15,23,42,0.35)]", menu.cols === 2 ? "max-w-[860px]" : "max-w-[760px]")}
            >
              <div key={menu.key} className={cn("grid grid-cols-[1fr_230px] gap-2 p-2", dir === 1 && "animate-[mega-from-right_220ms_cubic-bezier(0.2,0.7,0.2,1)]", dir === -1 && "animate-[mega-from-left_220ms_cubic-bezier(0.2,0.7,0.2,1)]")}>
                <ul className="grid grid-cols-2 content-start gap-1 p-1">
                  {menu.items.map((it) => (
                    <li key={it.label}>
                      <a href={it.href} onClick={() => setOpenKey(null)} className="group/i flex h-full gap-3 rounded-xl p-2.5 outline-none transition-colors hover:bg-muted focus-visible:bg-muted">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-muted-foreground shadow-sm transition-colors group-hover/i:border-primary/30 group-hover/i:text-primary group-focus-visible/i:text-primary"><it.icon className="size-4" /></span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1 text-[13.5px] font-medium">{it.label}<ArrowRight className="size-3 -translate-x-1 opacity-0 transition-all group-hover/i:translate-x-0 group-hover/i:opacity-60" /></span>
                          <span className="mt-0.5 block text-[12px] leading-snug text-muted-foreground">{it.desc}</span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
                <Preview kind={menu.preview} onNavigate={() => setOpenKey(null)} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile menu — portalled: the header's backdrop-filter would otherwise trap position:fixed */}
      {mobile && createPortal(
        <div id="mobile-menu" className="fixed inset-x-0 top-[60px] bottom-0 z-40 animate-[fade-up_180ms_ease-out] overflow-y-auto overscroll-contain bg-background px-5 pb-10 lg:hidden">
          <nav aria-label="Mobile" className="divide-y border-b">
            {MENUS.map((m) => (
              <details key={m.key} className="group py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-[15px] font-medium">{m.label}<ChevronDown className="size-4 text-muted-foreground transition-transform duration-300 group-open:rotate-180" /></summary>
                <ul className="mb-2 grid gap-0.5 sm:grid-cols-2">
                  {m.items.map((it) => (
                    <li key={it.label}><a href={it.href} onClick={() => setMobile(false)} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted"><span className="grid size-8 shrink-0 place-items-center rounded-lg border bg-card"><it.icon className="size-4 text-muted-foreground" /></span><span><span className="block text-[14px]">{it.label}</span><span className="block text-[12px] text-muted-foreground">{it.desc}</span></span></a></li>
                  ))}
                </ul>
              </details>
            ))}
            <a href="/#pricing" onClick={() => setMobile(false)} className="block py-4 text-[15px] font-medium">Pricing</a>
          </nav>
          <div className="mt-6 grid gap-2">
            <Button asChild size="lg"><Link href="/signup" onClick={() => setMobile(false)}>Get started — it&apos;s free</Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/login" onClick={() => setMobile(false)}>Sign in</Link></Button>
          </div>
          <div className="mt-6 flex items-center justify-between"><span className="text-[13px] text-muted-foreground">Appearance</span><ThemeSelector /></div>
        </div>,
        document.body,
      )}
    </header>
  );
}

/** Light / dark / system selector. */
export function ThemeSelector() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const opts: [string, LucideIcon, string][] = [["light", Sun, "Light"], ["dark", Moon, "Dark"], ["system", Monitor, "System"]];
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-full border bg-card p-0.5">
      {opts.map(([v, I, l]) => (
        <button key={v} type="button" role="radio" aria-checked={mounted && theme === v} aria-label={l} title={l} onClick={() => setTheme(v)} className={cn("grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground", mounted && theme === v && "bg-muted text-foreground")}>
          <I className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

const FOOTER: { title: string; links: [string, string][] }[] = [
  { title: "Product", links: [["Product demo", "/#demo"], ["Product tour", "/#product"], ["TripQuote AI", "/#ai"], ["Features", "/#features"], ["Customer experience", "/#customer"], ["Try it live", "/#live-demo"]] },
  { title: "Solutions", links: [["Independent agents", "/#solution-agents"], ["Small agencies", "/#solution-small"], ["Large agencies", "/#solution-large"], ["Tour operators", "/#solution-operators"], ["Destination management", "/#solution-dmc"], ["Luxury planners", "/#solution-luxury"]] },
  { title: "Integrations", links: [["All integrations", "/integrations"], ["Extensions", "/integrations#extensions"], ["Messaging", "/integrations#messaging"], ["Payments", "/integrations#payments"], ["Automation", "/integrations#automation"]] },
  { title: "Resources", links: [["Help Center", "/help"], ["Changelog", "/changelog"], ["System status", "/status"], ["FAQ", "/#faq"]] },
  { title: "Company", links: [["Pricing", "/#pricing"], ["About", "/about"], ["Contact", "/contact"], ["Sign in", "/login"], ["Create an account", "/signup"]] },
];

export function SiteFooter() {
  return (
    <footer className="border-t bg-sidebar">
      <div className="mx-auto max-w-[1200px] px-5 pt-16 pb-8">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(5,1fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">The smarter workspace for travel agencies — quotations, customers and workflows in one place.</p>
            <p className="mt-4 text-sm text-muted-foreground">Questions? <a href="mailto:support@tripquote.app" className="font-medium text-foreground hover:underline">support@tripquote.app</a></p>
            <Link href="/status" className="mt-5 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"><Activity className="size-3.5" /> System status</Link>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-5">
            {FOOTER.map((c) => (
              <nav key={c.title} aria-label={c.title}>
                <p className="text-[13px] font-semibold">{c.title}</p>
                <ul className="mt-3.5 space-y-2.5 text-[13.5px]">
                  {c.links.map(([label, href]) => <li key={label}><Link href={href} className="text-muted-foreground transition-colors hover:text-foreground">{label}</Link></li>)}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-4 border-t pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span>© {new Date().getFullYear()} TripQuote</span>
            <Link href="/privacy" className="hover:text-foreground">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms of Service</Link>
            <Link href="/help" className="inline-flex items-center gap-1 hover:text-foreground"><BookOpen className="size-3.5" /> Help Center</Link>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden md:inline">Customer pages in English, العربية and עברית</span>
            <ThemeSelector />
          </div>
        </div>
      </div>
    </footer>
  );
}
