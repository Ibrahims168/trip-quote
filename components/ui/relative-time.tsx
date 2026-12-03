"use client";
import { timeAgo } from "@/lib/utils";

/** "5 minutes ago" — server and browser render a moment apart, so hydration differences are expected and ignored. */
export function RelativeTime({ iso, className }: { iso: string | number | Date; className?: string }) {
  const d = new Date(iso);
  return (
    <time dateTime={d.toISOString()} title={d.toLocaleString()} className={className} suppressHydrationWarning>
      {timeAgo(d)}
    </time>
  );
}
