"use client";
import { usePathname } from "next/navigation";
import { AiButton } from "@/components/ai/ai-button";

/**
 * Desktop top bar with the global TripQuote AI entry point. On the Overview
 * the dashboard header has its own AI button, so the bar (and its space) goes away.
 */
export function TopBar() {
  const path = usePathname();
  if (path === "/dashboard") return null;
  return (
    <div className="relative z-30 hidden h-8 lg:block">
      <div data-tour="ai-button" className="absolute end-4 top-3 sm:end-6"><AiButton /></div>
    </div>
  );
}
