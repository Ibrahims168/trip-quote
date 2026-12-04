"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { ChoiceChips, MultiChips, SubLabel } from "@/components/ui/choice";
import { aiPost, handoffUrl, writeHandoff } from "@/lib/ai/client";
import { addDays } from "@/lib/trip-profile";
import type { AiDay } from "@/lib/ai/schemas";
import { AiBadge, ErrorNote, Thinking } from "./parts";
import { DayList, STYLES } from "./day-list";

/** Personalised day-by-day itineraries that can be refined and inserted into a quotation. */
const INTERESTS = ["Culture", "Food & wine", "Beaches", "Nature", "History", "Nightlife", "Shopping", "Adventure", "Wellness", "Family fun", "Photography"];

/** `initial` opens on an itinerary the AI workspace already generated (no second AI request). */
export function ItineraryTool({ quotes, initial }: { quotes: { id: string; title: string }[]; initial?: { days: AiDay[]; destination: string; start?: string | null; adults?: number; children?: number; notes?: string } }) {
  const router = useRouter();
  const [f, setF] = useState({ destination: initial?.destination ?? "", start: initial?.start ?? "", days: String(initial?.days.length ?? 6), adults: String(initial?.adults ?? 2), children: String(initial?.children ?? 0), budget: "" as "" | "budget" | "mid" | "luxury", pace: "balanced" as "relaxed" | "balanced" | "packed", style: "", notes: initial?.notes ?? "" });
  const [interests, setInterests] = useState<string[]>([]);
  const [days, setDays] = useState<AiDay[] | null>(initial?.days ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [target, setTarget] = useState("new");

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const n = Math.max(1, Math.min(30, Number(f.days) || 5));
      const res = await aiPost<{ days: AiDay[] }>("/api/ai/itinerary", {
        mode: "full", destination: f.destination, start_date: f.start || null, end_date: f.start ? addDays(f.start, n - 1) : null, days: n,
        adults: Number(f.adults) || 0, children: Number(f.children) || 0, interests, budget: f.budget || null, pace: f.pace, style: f.style || null, notes: f.notes || null,
      });
      setDays(res.days);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't generate the itinerary.");
    } finally {
      setBusy(false);
    }
  }

  function insert() {
    if (!days?.length) return;
    const n = days.length;
    writeHandoff({
      target,
      source: "itinerary",
      ...(target === "new" ? { fields: { title: `${f.destination} — ${n} days`, destination: f.destination, start_date: f.start || null, end_date: f.start ? addDays(f.start, n - 1) : null, adults: Number(f.adults) || 2, children: Number(f.children) || 0 } } : {}),
      days: days.map((d) => ({ title: d.title, location: d.location, description: d.description, accommodation: d.accommodation, transport: d.transport, activities: d.activities })),
      checks: ["Itinerary drafted by AI — check travel times, opening days and anything time-sensitive."],
    });
    router.push(handoffUrl(target));
  }

  if (days) {
    return (
      <div className="animate-[fade-up_250ms_ease-out] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2"><AiBadge /><span className="text-xs text-muted-foreground">{days.length} days · {f.destination}</span></div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setDays(null)}><RotateCcw className="size-3.5" /> Change brief</Button>
            <Button size="sm" variant="outline" loading={busy} onClick={generate}>{!busy && <Sparkles className="size-3.5" />} Regenerate all</Button>
          </div>
        </div>
        <DayList days={days} onChange={setDays} destination={f.destination} />
        <div className="flex flex-wrap items-end gap-2 border-t pt-4">
          <Field label="Insert into" className="min-w-[220px] flex-1 sm:flex-none">
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="new">A new quotation</option>
              {quotes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
            </Select>
          </Field>
          <Button onClick={insert} disabled={!days.length}>Insert itinerary <ArrowRight className="size-4" /></Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Destination" className="sm:col-span-2"><Input value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} placeholder="Kyoto & Osaka, Japan" /></Field>
        <Field label="Arrival (optional)"><Input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
        <Field label="Days"><Input type="number" min="1" max="30" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Adults"><Input type="number" min="0" value={f.adults} onChange={(e) => setF({ ...f, adults: e.target.value })} /></Field>
          <Field label="Kids"><Input type="number" min="0" value={f.children} onChange={(e) => setF({ ...f, children: e.target.value })} /></Field>
        </div>
      </div>
      <div>
        <SubLabel>Interests</SubLabel>
        <MultiChips label="Interests" value={interests} onChange={setInterests} options={INTERESTS.map((i) => ({ value: i, label: i }))} />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <div><SubLabel>Budget</SubLabel><ChoiceChips size="sm" clearable label="Budget" value={f.budget || null} onChange={(v) => setF({ ...f, budget: (v ?? "") as typeof f.budget })} options={[{ value: "budget", label: "Budget" }, { value: "mid", label: "Mid-range" }, { value: "luxury", label: "Luxury" }]} /></div>
        <div><SubLabel>Pace</SubLabel><ChoiceChips size="sm" label="Pace" value={f.pace} onChange={(v) => v && setF({ ...f, pace: v as typeof f.pace })} options={[{ value: "relaxed", label: "Relaxed" }, { value: "balanced", label: "Balanced" }, { value: "packed", label: "Packed" }]} /></div>
        <Field label="Travel style"><Select value={f.style} onChange={(e) => setF({ ...f, style: e.target.value })}><option value="">Any</option>{STYLES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
      </div>
      <Field label="Notes (optional)"><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Must-sees, mobility needs, hotels already booked…" className="min-h-[64px]" /></Field>
      <Button onClick={generate} loading={busy} disabled={f.destination.trim().length < 2}>{!busy && <Sparkles className="size-4" />} Generate itinerary</Button>
      {busy && <Thinking label="Designing the days…" lines={4} />}
      {error && <ErrorNote message={error} />}
    </div>
  );
}
