"use client";
import { useState } from "react";
import { LogoMark } from "@/components/logo";
import { BrandTile } from "@/components/integrations/brand";
import { cn } from "@/lib/utils";
import type { HubNode, HubStatus } from "@/lib/marketing";
import { STATUS_HINT, STATUS_LABEL, StatusDot } from "./status";



/**
 * The platform at the centre with connected applications around it.
 * Line style encodes status: flowing = available, dashed = in development, dotted = planned.
 */
export function IntegrationsHub({ nodes }: { nodes: HubNode[] }) {
  const [active, setActive] = useState<string | null>(null);
  const W = 1000, H = 520, cx = W / 2, cy = H / 2;
  const placed = nodes.map((n, i) => {
    const a = (i / nodes.length) * Math.PI * 2 - Math.PI / 2 + Math.PI / nodes.length;
    return { ...n, x: cx + Math.cos(a) * 400, y: cy + Math.sin(a) * 200 };
  });
  const focus = placed.find((n) => n.id === active);

  return (
    <div>
      {/* Desktop: orbit */}
      <div className="relative hidden md:block" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" aria-hidden>
          <ellipse cx={cx} cy={cy} rx={400} ry={200} fill="none" stroke="var(--border)" strokeDasharray="2 6" />
          <ellipse cx={cx} cy={cy} rx={230} ry={115} fill="none" stroke="var(--border)" strokeOpacity="0.6" />
          {placed.map((n) => (
            <line
              key={n.id}
              x1={cx} y1={cy} x2={n.x} y2={n.y}
              stroke={n.status === "available" ? "var(--primary)" : "var(--muted-foreground)"}
              strokeOpacity={active && active !== n.id ? 0.12 : n.status === "available" ? 0.55 : 0.3}
              strokeWidth={active === n.id ? 2 : 1.25}
              strokeDasharray={n.status === "available" ? "6 6" : n.status === "development" ? "4 5" : "1 5"}
              strokeLinecap="round"
              className={cn("transition-[stroke-opacity] duration-300", n.status === "available" && "motion-safe:animate-[hub-flow_1.6s_linear_infinite]")}
            />
          ))}
        </svg>
        <div className="absolute grid place-items-center" style={{ left: `${(cx / W) * 100}%`, top: `${(cy / H) * 100}%`, transform: "translate(-50%,-50%)" }}>
          <div className="grid size-[104px] place-items-center rounded-[28px] border bg-card shadow-[0_24px_60px_-24px_rgba(51,85,214,0.55)]">
            <LogoMark className="size-11" />
          </div>
          <p className="mt-3 max-w-[260px] text-center text-[12.5px] leading-snug text-muted-foreground" aria-live="polite">
            {focus ? <><span className="font-medium text-foreground">{focus.name}</span> · {focus.tagline}</> : "TripQuote workspace"}
          </p>
        </div>
        {placed.map((n) => (
          <button
            key={n.id}
            type="button"
            onMouseEnter={() => setActive(n.id)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(n.id)}
            onBlur={() => setActive(null)}
            aria-label={`${n.name}: ${STATUS_LABEL[n.status]}. ${n.tagline}`}
            className={cn("group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5 rounded-2xl p-1.5 outline-none transition-[opacity,transform] duration-300 focus-visible:ring-2 focus-visible:ring-ring", active && active !== n.id && "opacity-45", active === n.id && "scale-105")}
            style={{ left: `${(n.x / W) * 100}%`, top: `${(n.y / H) * 100}%` }}
          >
            <BrandTile brand={n.brand} size="lg" className={cn("shadow-[0_10px_30px_-14px_rgba(15,23,42,0.4)]", n.status === "planned" && "opacity-60 grayscale")} />
            <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium"><StatusDot status={n.status} />{n.name}</span>
          </button>
        ))}
      </div>

      {/* Mobile: grouped list */}
      <div className="space-y-5 md:hidden">
        {(["available", "development", "planned"] as HubStatus[]).map((st) => {
          const list = nodes.filter((n) => n.status === st);
          if (!list.length) return null;
          return (
            <div key={st}>
              <p className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-muted-foreground"><StatusDot status={st} />{STATUS_LABEL[st]}</p>
              <ul className="grid grid-cols-2 gap-2">
                {list.map((n) => <li key={n.id} className="flex items-center gap-2.5 rounded-xl border bg-card p-2.5"><BrandTile brand={n.brand} size="sm" /><span className="truncate text-[13px] font-medium">{n.name}</span></li>)}
              </ul>
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12.5px] text-muted-foreground">
        {(["available", "development", "planned"] as HubStatus[]).map((st) => <span key={st} className="inline-flex items-center gap-2" title={STATUS_HINT[st]}><StatusDot status={st} /><b className="font-medium text-foreground">{STATUS_LABEL[st]}</b><span className="hidden sm:inline">— {STATUS_HINT[st]}</span></span>)}
      </div>
    </div>
  );
}
