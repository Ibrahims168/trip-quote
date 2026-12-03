"use client";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Minimize2, Palette, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { aiPost, AiClientError } from "@/lib/ai/client";
import type { AiDay } from "@/lib/ai/schemas";

/**
 * Editable AI itinerary: every field can be changed by hand, a single day can
 * be regenerated (optionally with an instruction), and the whole draft can be
 * shortened or restyled. Undo restores the version before the last AI change.
 */
export const STYLES = ["Relaxed & slow", "Adventure", "Luxury", "Family-friendly", "Romantic", "Cultural deep-dive", "Foodie"];

export function DayList({ days, onChange, destination, compact }: { days: AiDay[]; onChange: (d: AiDay[]) => void; destination: string; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [prev, setPrev] = useState<AiDay[] | null>(null);
  const [open, setOpen] = useState<number | null>(compact ? null : 0);
  const [instr, setInstr] = useState<Record<number, string>>({});
  const [style, setStyle] = useState("");

  async function run(key: string, body: Record<string, unknown>, apply: (res: { days: AiDay[]; index?: number }) => AiDay[]) {
    setBusy(key);
    try {
      const res = await aiPost<{ days: AiDay[]; index?: number }>("/api/ai/itinerary", { destination, days, ...body });
      setPrev(days);
      onChange(apply(res));
    } catch (e) {
      toast.error(e instanceof AiClientError ? e.message : "The AI request failed.");
    } finally {
      setBusy(null);
    }
  }

  const set = (i: number, patch: Partial<AiDay>) => onChange(days.map((d, j) => (j === i ? { ...d, ...patch } : d)));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="outline" className="h-7 text-xs" loading={busy === "shorten"} disabled={!!busy} onClick={() => run("shorten", { mode: "shorten" }, (r) => r.days)}>{busy !== "shorten" && <Minimize2 className="size-3.5" />} Shorten all</Button>
        <div className="flex items-center gap-1">
          <select value={style} onChange={(e) => setStyle(e.target.value)} aria-label="Travel style" className="h-7 rounded-md border bg-card px-2 text-xs">
            <option value="">Change style…</option>
            {STYLES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <Button size="sm" variant="outline" className="h-7 text-xs" loading={busy === "restyle"} disabled={!style || !!busy} onClick={() => run("restyle", { mode: "restyle", style }, (r) => r.days)}>{busy !== "restyle" && <Palette className="size-3.5" />} Apply</Button>
        </div>
        {prev && <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!!busy} onClick={() => { onChange(prev); setPrev(null); }}>Undo AI change</Button>}
      </div>
      <ol className="space-y-2">
        {days.map((d, i) => (
          <li key={i} className={cn("rounded-lg border bg-card transition-opacity", busy === `day-${i}` && "opacity-60")}>
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">{i + 1}</span>
              <button type="button" onClick={() => setOpen(open === i ? null : i)} className="min-w-0 flex-1 text-start" aria-expanded={open === i}>
                <p className="truncate text-[13px] font-medium">{d.title || `Day ${i + 1}`}</p>
                {d.location && <p className="truncate text-[11.5px] text-muted-foreground">{d.location}</p>}
              </button>
              <Button size="icon" variant="ghost" className="size-7" title="Regenerate this day" aria-label={`Regenerate day ${i + 1}`} disabled={!!busy} onClick={() => run(`day-${i}`, { mode: "day", index: i, instruction: instr[i] || null }, (r) => days.map((x, j) => (j === (r.index ?? i) ? r.days[0]! : x)))}>
                <RefreshCw className={cn("size-3.5", busy === `day-${i}` && "animate-spin")} />
              </Button>
              <Button size="icon" variant="ghost" className="size-7" aria-label={`Remove day ${i + 1}`} disabled={!!busy} onClick={() => onChange(days.filter((_, j) => j !== i))}><Trash2 className="size-3.5" /></Button>
              <ChevronDown className={cn("size-4 text-muted-foreground transition", open === i && "rotate-180")} aria-hidden />
            </div>
            {open === i && (
              <div className="space-y-2 border-t p-3">
                <Input value={d.title} onChange={(e) => set(i, { title: e.target.value })} aria-label="Day title" className="h-8 text-[13px]" />
                <Input value={d.location} onChange={(e) => set(i, { location: e.target.value })} aria-label="Location" placeholder="Location" className="h-8 text-[13px]" />
                <Textarea value={d.description} onChange={(e) => set(i, { description: e.target.value })} aria-label="Description" className="min-h-[72px] text-[13px]" />
                <Textarea value={d.activities.join("\n")} onChange={(e) => set(i, { activities: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} aria-label="Activities, one per line" placeholder="Activities, one per line" className="min-h-[56px] text-[13px]" />
                <div className="flex gap-1.5">
                  <Input value={instr[i] ?? ""} onChange={(e) => setInstr({ ...instr, [i]: e.target.value })} placeholder="Instruction for regenerating, e.g. “add a cooking class”" aria-label="Instruction for regenerating this day" className="h-8 text-[12.5px]" />
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
