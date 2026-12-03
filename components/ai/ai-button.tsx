"use client";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOptionalCopilot } from "./copilot-context";

/** The one global entry point to TripQuote AI (top-right). Ctrl/⌘ + J also toggles it. */
export function AiButton({ compact, className }: { compact?: boolean; className?: string }) {
  const c = useOptionalCopilot();
  if (!c) return null;
  return (
    <button
      type="button"
      onClick={c.toggle}
      aria-expanded={c.open}
      aria-label="TripQuote AI"
      title="TripQuote AI (Ctrl J)"
      className={cn(
        "group relative inline-flex items-center gap-1.5 rounded-full border bg-card text-[13px] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-[border-color,box-shadow,background] hover:border-[#7c6cf0]/50 hover:shadow-[0_0_0_3px_color-mix(in_srgb,#7c6cf0_12%,transparent)]",
        compact ? "size-9 justify-center" : "h-8 px-3",
        c.open && "border-[#7c6cf0]/60 bg-[color-mix(in_srgb,#7c6cf0_8%,var(--card))]",
        className,
      )}
    >
      <Sparkles className="size-4 text-[#7c6cf0] transition-transform group-hover:rotate-12" />
      {!compact && <><span>Ask AI</span><kbd className="ms-0.5 hidden rounded border bg-muted px-1 font-mono text-[10px] text-muted-foreground xl:inline">Ctrl J</kbd></>}
    </button>
  );
}
