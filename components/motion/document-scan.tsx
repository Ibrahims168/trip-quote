"use client";
import { FileText } from "lucide-react";
import { cn } from "@/lib/utils";

/** A detected region in relative coordinates (0–1). Only pass real extraction coordinates. */
export interface ScanRegion { x: number; y: number; w: number; h: number; label?: string }

/**
 * Document preview with a scanning sweep while `scanning` is true. Region
 * highlights render only when real coordinates are supplied — nothing is
 * drawn speculatively.
 */
export function DocumentScan({ src, name, scanning, regions, className, imgClassName }: { src?: string | null; name: string; scanning: boolean; regions?: ScanRegion[]; className?: string; imgClassName?: string }) {
  return (
    <div className={cn("relative overflow-hidden", scanning && "tq-scan", className)} aria-busy={scanning || undefined}>
      {src ? (
        <img src={src} alt={`Preview of ${name}`} className={cn("h-full w-full object-cover object-top transition-[filter,opacity] duration-300", scanning && "saturate-[0.85]", imgClassName)} />
      ) : (
        <div className="grid h-full w-full place-items-center bg-[linear-gradient(180deg,var(--card),var(--muted))]">
          <div className="flex flex-col items-center gap-1.5 text-muted-foreground">
            <FileText className="size-7" />
            <span className="space-y-1" aria-hidden>
              {[70, 54, 62].map((w, i) => <span key={i} className="block h-1 rounded-full bg-muted-foreground/20" style={{ width: w }} />)}
            </span>
          </div>
        </div>
      )}
      {scanning && <span aria-hidden className="tq-scan-band" />}
      {!scanning && regions?.map((r, i) => (
        <span key={i} className="tq-scan-region" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, animationDelay: `${i * 40}ms` }} title={r.label} />
      ))}
    </div>
  );
}
