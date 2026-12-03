import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  // A folded ticket stub with a route line — the TripQuote mark.
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect x="2" y="6" width="28" height="20" rx="5" className="fill-primary" />
      <path d="M21 6v20" stroke="white" strokeOpacity=".55" strokeWidth="1.4" strokeDasharray="2 2.2" />
      <path d="M7 19.5c2.5-6 6.5-7.5 10-3.5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <circle cx="17.3" cy="16.2" r="1.7" fill="white" />
      <circle cx="25.5" cy="16" r="2" fill="white" fillOpacity=".9" />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold tracking-tight text-navy", className)}>
      <LogoMark />
      <span className="text-[17px]">
        Trip<span className="text-primary">Quote</span>
      </span>
    </Link>
  );
}
