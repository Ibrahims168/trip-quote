"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Right-side slide-over. Esc and the backdrop close it, focus moves inside
 * and returns to the trigger, and the page behind doesn't scroll.
 */
export function Drawer({ open, onClose, title, description, children, footer, width = "max-w-[560px]", headerExtra }: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: string;
  headerExtra?: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      returnTo.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      const t = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(t);
    }
    setVisible(false);
    const t = setTimeout(() => setMounted(false), 220);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) { e.stopPropagation(); onClose(); }
      if (e.key === "Tab" && panel.current) {
        const f = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1)!.focus(); }
        else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0]!.focus(); }
      }
    };
    window.addEventListener("keydown", k);
    requestAnimationFrame(() => panel.current?.focus());
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", k);
      returnTo.current?.focus?.();
    };
  }, [open, onClose]);

  if (!mounted || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className={cn("absolute inset-0 bg-black/30 transition-opacity duration-200 dark:bg-black/50", visible ? "opacity-100" : "opacity-0")} onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        className={cn("absolute inset-y-0 right-0 flex w-full flex-col border-s bg-background shadow-2xl outline-none transition-transform duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)]", width, visible ? "translate-x-0" : "translate-x-full")}
      >
        <header className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold tracking-tight">{title}</div>
            {description && <div className="mt-0.5 text-[13px] text-muted-foreground">{description}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerExtra}
            <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close panel"><X className="size-4" /></button>
          </div>
        </header>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && <footer className="flex items-center justify-end gap-2 border-t px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
