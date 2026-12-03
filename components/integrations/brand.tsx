import { CloudSun, Coins, Mail } from "lucide-react";
import { BRAND_MARKS } from "@/lib/integrations/brand-marks";
import { cn } from "@/lib/utils";

/** Fallback marks for services without a Simple Icons entry. */
const FALLBACK: Record<string, { hex: string; icon: typeof Mail }> = {
  outlook: { hex: "#0078D4", icon: Mail },
  currency: { hex: "#2f8f83", icon: Coins },
  weather: { hex: "#e0912f", icon: CloudSun },
};

/** Very dark brand colours (e.g. DeepL navy) are lifted in dark mode so the mark stays visible. */
const DARK_SAFE: Record<string, string> = { deepl: "#7fa7d9", paypal: "#5b8def" };

export function BrandTile({ brand, size = "md", className }: { brand: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const dims = { sm: "size-8 rounded-lg [&_svg]:size-4", md: "size-11 rounded-xl [&_svg]:size-[22px]", lg: "size-14 rounded-2xl [&_svg]:size-7" }[size];
  const mark = BRAND_MARKS[brand];
  const fb = FALLBACK[brand];
  const hex = mark?.hex ?? fb?.hex ?? "#64748b";
  return (
    <span
      aria-hidden
      className={cn("relative grid shrink-0 place-items-center border bg-card shadow-[0_1px_2px_rgba(0,0,0,0.04)]", dims, className)}
      style={{ borderColor: `color-mix(in srgb, ${hex} 18%, var(--border))`, background: `linear-gradient(180deg, color-mix(in srgb, ${hex} 7%, var(--card)), var(--card))` }}
    >
      {mark ? (
        <svg viewBox="0 0 24 24" role="img" className="brand-mark" style={{ ["--brand" as string]: hex, ["--brand-dark" as string]: DARK_SAFE[brand] ?? hex }}>
          <path d={mark.path} fill="currentColor" />
        </svg>
      ) : fb ? (
        <fb.icon strokeWidth={1.8} style={{ color: hex }} />
      ) : null}
    </span>
  );
}
