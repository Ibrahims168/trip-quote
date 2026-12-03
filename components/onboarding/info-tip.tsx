"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Small "i" button with an explanation. Opens on hover, focus or tap;
 * Escape or a click elsewhere closes it. Screen readers get the text as the
 * button's description.
 */
export function InfoTip({ label, children, className, side = "top" }: { label: string; children: React.ReactNode; className?: string; side?: "top" | "bottom" }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <span ref={ref} className={cn("relative inline-flex", className)} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={label} aria-describedby={id} aria-expanded={open} onClick={() => setOpen((o) => !o)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        className="grid size-6 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Info className="size-3.5" />
      </button>
      <span id={id} role="tooltip"
        className={cn("absolute start-1/2 z-50 w-64 -translate-x-1/2 rounded-lg bg-foreground px-3 py-2 text-[12px] leading-relaxed text-background shadow-lg transition-opacity duration-150 rtl:translate-x-1/2",
          side === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5", open ? "opacity-100" : "pointer-events-none opacity-0")}>
        {children}
      </span>
    </span>
  );
}
