"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type MenuEntry =
  | { type?: "item"; label: string; icon?: LucideIcon; onSelect: () => void; danger?: boolean; disabled?: boolean; hint?: string }
  | { type: "separator" }
  | { type: "label"; label: string }
  | { type: "submenu"; label: string; icon?: LucideIcon; items: MenuEntry[] };

/**
 * Accessible dropdown menu rendered in a portal (never clipped by tables or
 * drawers). Arrow keys move, Enter selects, Esc closes and returns focus.
 */
export function Menu({ trigger, items, align = "end", label }: { trigger: (p: { ref: React.Ref<HTMLButtonElement>; open: boolean; toggle: () => void; props: React.ButtonHTMLAttributes<HTMLButtonElement> }) => React.ReactNode; items: MenuEntry[]; align?: "start" | "end"; label: string }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState<number | null>(null);
  const toggle = () => { setOpen((o) => !o); setSub(null); };
  return (
    <>
      {trigger({
        ref: btn,
        open,
        toggle,
        props: {
          "aria-haspopup": "menu",
          "aria-expanded": open,
          "aria-label": label,
          onClick: (e) => { e.stopPropagation(); toggle(); },
          onKeyDown: (e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } },
        },
      })}
      {open && <MenuPanel anchor={btn} items={items} align={align} sub={sub} setSub={setSub} onClose={() => { setOpen(false); btn.current?.focus(); }} label={label} />}
    </>
  );
}

function MenuPanel({ anchor, items, align, onClose, label, sub, setSub }: { anchor: React.RefObject<HTMLButtonElement | null>; items: MenuEntry[]; align: "start" | "end"; onClose: () => void; label: string; sub: number | null; setSub: (n: number | null) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const p = panel.current?.getBoundingClientRect();
    if (!a || !p) return;
    let left = align === "end" ? a.right - p.width : a.left;
    left = Math.max(8, Math.min(left, window.innerWidth - p.width - 8));
    let top = a.bottom + 4;
    if (top + p.height > window.innerHeight - 8) top = Math.max(8, a.top - p.height - 4);
    setPos({ top, left });
  }, [anchor, align]);

  useEffect(() => {
    const focusables = () => [...(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
    requestAnimationFrame(() => focusables()[0]?.focus());
    const onKey = (e: KeyboardEvent) => {
      const list = focusables();
      const i = list.indexOf(document.activeElement as HTMLElement);
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
      else if (e.key === "Tab") onClose();
    };
    const onDown = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) onClose(); };
    const onScroll = (e: Event) => { if (!panel.current?.contains(e.target as Node)) onClose(); };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose, anchor]);

  return createPortal(
    <div
      ref={panel}
      role="menu"
      aria-label={label}
      className="fixed z-[70] min-w-[210px] origin-top animate-[dialog-in_var(--motion-popover)_var(--ease-enter)] rounded-lg border bg-card p-1 text-foreground shadow-xl"
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((it, i) => {
        if (it.type === "separator") return <div key={i} className="my-1 border-t" role="separator" />;
        if (it.type === "label") return <p key={i} className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground">{it.label}</p>;
        if (it.type === "submenu") {
          return (
            <div key={i} className="relative" onMouseEnter={() => setSub(i)} onMouseLeave={() => setSub(null)}>
              <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={sub === i} onClick={() => setSub(sub === i ? null : i)} onKeyDown={(e) => { if (e.key === "ArrowRight") setSub(i); }} className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-[13px] outline-none hover:bg-muted focus:bg-muted">
                {it.icon && <it.icon className="size-4 text-muted-foreground" />}<span className="flex-1">{it.label}</span><ChevronRight className="size-3.5 text-muted-foreground" />
              </button>
              {sub === i && (
                <div role="menu" aria-label={it.label} className="absolute top-0 right-full z-10 me-1 min-w-[180px] animate-[tq-fade-in_var(--motion-popover)_var(--ease-standard)] rounded-lg border bg-card p-1 shadow-xl sm:right-auto sm:left-full sm:ms-1 sm:me-0">
                  {it.items.map((s, j) => s.type === "separator" ? <div key={j} className="my-1 border-t" /> : s.type === "item" || s.type === undefined ? (
                    <button key={j} type="button" role="menuitem" aria-disabled={s.disabled || undefined} disabled={s.disabled} onClick={() => { s.onSelect(); onClose(); }} className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-[13px] outline-none hover:bg-muted focus:bg-muted disabled:opacity-40", s.danger && "text-danger")}>
                      {s.icon && <s.icon className="size-4 text-muted-foreground" />}{s.label}
                    </button>
                  ) : null)}
                </div>
              )}
            </div>
          );
        }
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            aria-disabled={it.disabled || undefined}
            disabled={it.disabled}
            onClick={() => { it.onSelect(); onClose(); }}
            className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-[13px] outline-none hover:bg-muted focus:bg-muted disabled:cursor-not-allowed disabled:opacity-40", it.danger && "text-danger hover:bg-danger/10 focus:bg-danger/10")}
          >
            {it.icon && <it.icon className={cn("size-4", it.danger ? "text-danger" : "text-muted-foreground")} />}
            <span className="flex-1">{it.label}</span>
            {it.hint && <span className="text-[11px] text-muted-foreground">{it.hint}</span>}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
