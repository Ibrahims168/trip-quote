"use client";
import { forwardRef, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

export const STAGE_W = 1200;
export const STAGE_H = 750;

/**
 * Renders children on a fixed 1200×750 canvas scaled to the container width,
 * so demo layouts and cursor coordinates are identical on every screen size.
 */
export const Stage = forwardRef<HTMLDivElement, { children: React.ReactNode; className?: string; width?: number; height?: number; label: string }>(
  function Stage({ children, className, width = STAGE_W, height = STAGE_H, label }, ref) {
    const outer = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(0);
    useEffect(() => {
      const el = outer.current;
      if (!el) return;
      const ro = new ResizeObserver(() => setScale(el.clientWidth / width));
      ro.observe(el);
      return () => ro.disconnect();
    }, [width]);
    return (
      <div ref={outer} className={cn("relative w-full overflow-hidden", className)} style={{ aspectRatio: `${width} / ${height}` }}>
        <div
          ref={ref}
          data-scale={scale}
          role="img"
          aria-label={label}
          className="absolute top-0 left-0 origin-top-left"
          style={{ width, height, transform: `scale(${scale || 0.0001})`, visibility: scale ? "visible" : "hidden" }}
        >
          <div inert aria-hidden="true" className="h-full w-full">{children}</div>
        </div>
      </div>
    );
  },
);

export function BrowserFrame({ url, children, secure = true }: { url: string; children: React.ReactNode; secure?: boolean }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[14px] border bg-background shadow-[0_30px_80px_-30px_rgba(15,17,23,0.35),0_0_0_1px_rgba(15,17,23,0.04)]">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b bg-muted/70 px-4">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-3 rounded-full bg-[#ff5f57]" /><span className="size-3 rounded-full bg-[#febc2e]" /><span className="size-3 rounded-full bg-[#28c840]" />
        </span>
        <div className="mx-auto flex h-6 w-[440px] items-center justify-center gap-1.5 rounded-md bg-card text-[12px] text-muted-foreground shadow-[0_0_0_1px_var(--border)]">
          {secure && <Lock className="size-3" />}
          <span className="truncate transition-all duration-500">{url}</span>
        </div>
        <span className="w-[54px]" />
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
    </div>
  );
}

export interface CursorState { x: number; y: number; dur: number; click: number; visible: boolean }

/**
 * macOS-style pointer. X and Y animate with different easing curves, which
 * produces a natural, slightly arced path with soft acceleration instead of a
 * robotic straight line. `click` increments to trigger a press + ripple.
 */
export function Cursor({ c }: { c: CursorState }) {
  const [ripples, setRipples] = useState<number[]>([]);
  useEffect(() => {
    if (!c.click) return;
    setRipples((r) => [...r, c.click]);
    const t = setTimeout(() => setRipples((r) => r.filter((x) => x !== c.click)), 700);
    return () => clearTimeout(t);
  }, [c.click]);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute top-0 left-0 z-50 will-change-transform"
      style={{ transform: `translateX(${c.x}px)`, transition: `transform ${c.dur}ms cubic-bezier(0.5, 0, 0.2, 1), opacity 300ms`, opacity: c.visible ? 1 : 0 }}
    >
      <div className="will-change-transform" style={{ transform: `translateY(${c.y}px)`, transition: `transform ${c.dur}ms cubic-bezier(0.25, 0.6, 0.3, 1)` }}>
        {ripples.map((r) => (
          <span key={r} className="absolute -top-6 -left-6 size-12">
            <span className="absolute inset-0 animate-[demo-ripple_650ms_cubic-bezier(0.2,0.7,0.2,1)_forwards] rounded-full bg-[#3355d6]/25" />
            <span className="absolute inset-2 animate-[demo-ripple_500ms_ease-out_forwards] rounded-full border-2 border-[#3355d6]/50" />
          </span>
        ))}
        <svg width="26" height="26" viewBox="0 0 24 24" className={cn("drop-shadow-[0_3px_6px_rgba(0,0,0,0.35)] transition-transform duration-150 ease-out", ripples.length > 0 && "scale-[0.86]")}>
          <path d="M5 2.5v17.2l4.4-4.1 2.9 6.6 2.7-1.2-2.9-6.5h6.1z" fill="#0f1117" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
