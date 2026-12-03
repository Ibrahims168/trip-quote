"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import { ChevronsUpDown, Command, CreditCard, Keyboard, Loader2, LogOut, Monitor, Moon, Sparkles, Sun, UserRound } from "lucide-react";
import type { SidebarDensity } from "@/lib/sidebar";
import { Dialog } from "@/components/ui/dialog";
import { useCommandMenu } from "@/components/app/command-menu";
import { signOut } from "@/app/(auth)/actions";
import { cn, initials } from "@/lib/utils";

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-b-2 bg-muted/60 px-1 font-sans text-[10.5px] font-medium text-muted-foreground">{children}</kbd>;
}

/**
 * Account popover: identity, appearance, shortcuts and sign-out.
 * Navigation destinations already in the sidebar are intentionally not repeated here.
 */
export function AccountMenu({ agencyName, userName, email, planName, collapsed, onNavigate, density, onDensity }: {
  agencyName: string; userName: string; email: string; planName: string; collapsed: boolean; onNavigate?: () => void;
  /** Sidebar density control (desktop only). */
  density?: SidebarDensity; onDensity?: (d: SidebarDensity) => void;
}) {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null);
  const [pending, start] = useTransition();
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const cmd = useCommandMenu();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [mac, setMac] = useState(false);
  useEffect(() => { setMounted(true); setMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);
  const mod = mac ? "⌘" : "Ctrl";
  const display = userName || email.split("@")[0] || agencyName;
  const isFree = planName.toLowerCase() === "free";

  const close = useCallback((focusTrigger = true) => {
    setClosing(true);
    setTimeout(() => { setOpen(false); setClosing(false); if (focusTrigger) btn.current?.focus(); }, 110);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 296)), bottom: window.innerHeight - r.top + 8 });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const items = () => [...(panel.current?.querySelectorAll<HTMLElement>("[data-menu-item]") ?? [])];
    requestAnimationFrame(() => items()[0]?.focus());
    const onDown = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key === "Tab") { close(false); return; }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const list = items();
      const i = list.indexOf(document.activeElement as HTMLElement);
      const next = e.key === "Home" ? 0 : e.key === "End" ? list.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      list[next]?.focus();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open, close]);

  // "?" opens the shortcuts sheet from anywhere in the dashboard
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(document.activeElement) && !document.querySelector("dialog[open]")) { e.preventDefault(); setShortcuts(true); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const itemCls = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] outline-none transition-colors hover:bg-muted focus-visible:bg-muted";
  const themes = [
    { key: "light", label: "Light", icon: Sun },
    { key: "dark", label: "Dark", icon: Moon },
    { key: "system", label: "System", icon: Monitor },
  ] as const;
  const activeTheme = mounted ? theme ?? "system" : "system";

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => (open ? close(false) : setOpen(true))}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu — ${display}, ${agencyName}, ${planName} plan`}
        title={collapsed ? `${agencyName} · ${planName} plan` : undefined}
        className={cn(
          "group flex min-w-0 items-center gap-2.5 rounded-lg p-1.5 text-left outline-none transition-colors hover:bg-card focus-visible:ring-2 focus-visible:ring-ring",
          open && "bg-card shadow-[0_0_0_1px_var(--border)]",
          !collapsed && "flex-1",
        )}
      >
        <span className="relative shrink-0">
          <span className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-primary to-[#7c5cff] text-[11px] font-semibold text-white shadow-sm">{initials(userName || email)}</span>
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{agencyName}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{planName} plan</span>
            </span>
            <ChevronsUpDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
          </>
        )}
      </button>

      {open && pos && createPortal(
        <div
          ref={panel}
          role="menu"
          aria-label="Account"
          style={{ left: pos.left, bottom: pos.bottom, transformOrigin: "bottom left" }}
          className={cn(
            "fixed z-[70] w-[288px] overflow-hidden rounded-xl border bg-card text-foreground shadow-[0_16px_48px_-12px_rgba(0,0,0,0.35)] transition-[opacity,transform] duration-100",
            closing ? "translate-y-1 scale-[0.98] opacity-0" : "animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)]",
          )}
        >
          {/* Identity */}
          <div className="relative border-b bg-gradient-to-b from-primary/[0.07] to-transparent px-3.5 pb-3 pt-3.5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary to-[#7c5cff] text-sm font-semibold text-white shadow">{initials(userName || email)}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{display}</p>
                <p className="truncate text-xs text-muted-foreground">{email}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border bg-background/60 px-2.5 py-2">
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-medium">{agencyName}</p>
                <p className="text-[11px] text-muted-foreground">{planName} plan</p>
              </div>
              {isFree && (
                <Link href="/dashboard/billing" data-menu-item role="menuitem" onClick={() => { close(false); onNavigate?.(); }} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-primary px-2 py-1 text-[11.5px] font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring">
                  <Sparkles className="size-3" /> Upgrade
                </Link>
              )}
            </div>
          </div>

          {/* Appearance */}
          <div className="border-b px-3.5 py-3">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Appearance</p>
            <div className="relative grid grid-cols-3 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Theme">
              <span
                aria-hidden
                className="absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-md bg-card shadow-sm transition-transform duration-200 ease-out"
                style={{ transform: `translateX(${themes.findIndex((t) => t.key === activeTheme) * 100}%)` }}
              />
              {themes.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="radio"
                  data-menu-item
                  aria-checked={activeTheme === t.key}
                  onClick={() => setTheme(t.key)}
                  className={cn("relative z-10 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", activeTheme === t.key ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  <t.icon className="size-3.5" /> {t.label}
                </button>
              ))}
            </div>
            {density && onDensity && (
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Sidebar density</span>
                <div className="inline-flex rounded-md bg-muted p-0.5" role="radiogroup" aria-label="Sidebar density">
                  {(["auto", "comfortable", "compact"] as const).map((d) => (
                    <button key={d} type="button" role="radio" data-menu-item aria-checked={density === d} onClick={() => onDensity(d)} title={d === "auto" ? "Adapts to your screen height" : undefined}
                      className={cn("rounded px-1.5 py-0.5 text-[11px] capitalize outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", density === d ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Account */}
          <div className="border-b p-1.5">
            <Link href="/dashboard/settings#account" role="menuitem" data-menu-item className={itemCls} onClick={() => { close(false); onNavigate?.(); }}>
              <UserRound className="size-4 text-muted-foreground" /><span className="flex-1">Profile & security</span>
            </Link>
            <Link href="/dashboard/billing" role="menuitem" data-menu-item className={itemCls} onClick={() => { close(false); onNavigate?.(); }}>
              <CreditCard className="size-4 text-muted-foreground" /><span className="flex-1">Plan & billing</span><span className="text-[11px] text-muted-foreground">{planName}</span>
            </Link>
          </div>

          {/* Productivity */}
          <div className="p-1.5">
            <button type="button" role="menuitem" data-menu-item className={itemCls} onClick={() => { close(false); onNavigate?.(); setTimeout(() => cmd.open(), 120); }}>
              <Command className="size-4 text-muted-foreground" /><span className="flex-1">Command menu</span><span className="flex gap-0.5"><Kbd>{mod}</Kbd><Kbd>K</Kbd></span>
            </button>
            <button type="button" role="menuitem" data-menu-item className={itemCls} onClick={() => { close(false); setShortcuts(true); }}>
              <Keyboard className="size-4 text-muted-foreground" /><span className="flex-1">Keyboard shortcuts</span><Kbd>?</Kbd>
            </button>
          </div>

          <div className="border-t p-1.5">
            <button
              type="button"
              role="menuitem"
              data-menu-item
              disabled={pending}
              className={cn(itemCls, "text-danger hover:bg-rose-50 focus-visible:bg-rose-50 dark:hover:bg-rose-950/40 dark:focus-visible:bg-rose-950/40")}
              onClick={() => start(async () => { await signOut(); })}
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
              <span className="flex-1">{pending ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </div>,
        document.body,
      )}

      <ShortcutsDialog open={shortcuts} onClose={() => setShortcuts(false)} mod={mod} />
    </>
  );
}

const GROUPS = (mod: string): { title: string; rows: [string[], string][] }[] => [
  { title: "General", rows: [[[mod, "K"], "Open command menu"], [["N"], "New quotation (new customer on Customers)"], [[mod, "J"], "TripQuote AI"], [[mod, "\\"], "Collapse or expand the sidebar"], [["?"], "Show keyboard shortcuts"]] },
  { title: "Go to", rows: [[["G", "O"], "Overview"], [["G", "Q"], "Quotations"], [["G", "C"], "Customers"], [["G", "L"], "Library"], [["G", "S"], "Branding & settings"]] },
  { title: "On the Overview", rows: [[["P"], "Smart Paste"], [["A"], "Create with AI"], [["B"], "From a saved package"], [["U"], "Add customer"], [["M"], "Compare quotations"], [["I"], "Import a supplier offer"]] },
  { title: "Lists & forms", rows: [[["/"], "Search the current list"], [[mod, "S"], "Save settings"], [[mod, "Enter"], "Send a support reply"], [["Esc"], "Close a panel or dialog"]] },
];

function ShortcutsDialog({ open, onClose, mod }: { open: boolean; onClose: () => void; mod: string }) {
  return (
    <Dialog wide open={open} onClose={onClose} title="Keyboard shortcuts" description="Work faster without leaving the keyboard. Letter shortcuts are ignored while you type in a field.">
      <div className="grid gap-5 sm:grid-cols-2">
        {GROUPS(mod).map((g) => (
          <section key={g.title} className={g.title === "Lists & forms" ? "sm:col-span-2" : undefined}>
            <h3 className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{g.title}</h3>
            <ul className="divide-y rounded-lg border">
              {g.rows.map(([keys, label]) => (
                <li key={label} className="flex items-center justify-between gap-3 px-3 py-2 text-[13px]">
                  <span>{label}</span>
                  <span className="flex shrink-0 items-center gap-1">{keys.map((k, i) => <span key={i} className="flex items-center gap-1">{i > 0 && keys[0] === "G" && <span className="text-[10px] text-muted-foreground">then</span>}<Kbd>{k}</Kbd></span>)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
