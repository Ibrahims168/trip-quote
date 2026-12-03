"use client";
import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ImageField } from "./image-field";
import { cn } from "@/lib/utils";

export interface DayDraft {
  key: string;
  title: string;
  location: string;
  description: string;
  image_url: string | null;
  accommodation: string;
  transport: string;
  activities: string; // newline-separated in the editor
}

export const newDay = (partial: Partial<DayDraft> = {}): DayDraft => ({
  key: crypto.randomUUID(),
  title: "",
  location: "",
  description: "",
  image_url: null,
  accommodation: "",
  transport: "",
  activities: "",
  ...partial,
});

function DayCard({ day, index, agencyId, onChange, onRemove, onDuplicate, startDate }: {
  day: DayDraft; index: number; agencyId: string; startDate?: string | null;
  onChange: (d: DayDraft) => void; onRemove: () => void; onDuplicate: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: day.key });
  const [open, setOpen] = useState(!day.title);
  const set = (patch: Partial<DayDraft>) => onChange({ ...day, ...patch });

  let dateLabel = "";
  if (startDate) {
    const d = new Date(startDate + "T00:00:00");
    d.setDate(d.getDate() + index);
    dateLabel = d.toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
  }

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("rounded-lg border bg-card", isDragging && "relative z-10 shadow-xl ring-2 ring-primary/30")}>
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button type="button" {...attributes} {...listeners} className="cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-muted active:cursor-grabbing" aria-label={`Drag to reorder day ${index + 1}`}>
          <GripVertical className="size-4" />
        </button>
        <span className="rounded-md bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">Day {index + 1}</span>
        {dateLabel && <span className="hidden text-xs text-muted-foreground sm:inline">{dateLabel}</span>}
        <button type="button" onClick={() => setOpen(!open)} className="min-w-0 flex-1 truncate text-start text-sm font-medium">
          {day.title || <span className="text-muted-foreground">Untitled day</span>}
          {day.location && <span className="ms-2 text-xs font-normal text-muted-foreground">· {day.location}</span>}
        </button>
        <Button type="button" variant="ghost" size="icon" onClick={onDuplicate} aria-label="Duplicate day"><Copy className="size-3.5" /></Button>
        <Button type="button" variant="ghost" size="icon" onClick={onRemove} aria-label="Remove day"><Trash2 className="size-3.5" /></Button>
        <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label="Toggle day details"><ChevronDown className={cn("size-4 transition", open && "rotate-180")} /></Button>
      </div>
      {open && (
        <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
          <Field label="Title"><Input value={day.title} onChange={(e) => set({ title: e.target.value })} placeholder="Arrival in Lisbon" /></Field>
          <Field label="Location"><Input value={day.location} onChange={(e) => set({ location: e.target.value })} placeholder="Lisbon, Portugal" /></Field>
          <Field label="Description" className="sm:col-span-2"><Textarea value={day.description} onChange={(e) => set({ description: e.target.value })} placeholder="What makes this day special…" /></Field>
          <Field label="Accommodation"><Input value={day.accommodation} onChange={(e) => set({ accommodation: e.target.value })} placeholder="Hotel name" /></Field>
          <Field label="Transport"><Input value={day.transport} onChange={(e) => set({ transport: e.target.value })} placeholder="Private transfer, train…" /></Field>
          <Field label="Activities" hint="One per line" className="sm:col-span-2"><Textarea value={day.activities} onChange={(e) => set({ activities: e.target.value })} className="min-h-[64px]" placeholder={"Walking tour of Alfama\nFado dinner"} /></Field>
          <Field label="Destination image" className="sm:col-span-2"><ImageField value={day.image_url} onChange={(url) => set({ image_url: url })} agencyId={agencyId} folder="itinerary" /></Field>
        </div>
      )}
    </li>
  );
}

export function ItineraryEditor({ days, onChange, agencyId, startDate }: { days: DayDraft[]; onChange: (d: DayDraft[]) => void; agencyId: string; startDate?: string | null }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  function onDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = days.findIndex((d) => d.key === active.id);
    const to = days.findIndex((d) => d.key === over.id);
    onChange(arrayMove(days, from, to));
  }

  return (
    <div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={days.map((d) => d.key)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-2">
            {days.map((d, i) => (
              <DayCard
                key={d.key}
                day={d}
                index={i}
                agencyId={agencyId}
                startDate={startDate}
                onChange={(nd) => onChange(days.map((x) => (x.key === d.key ? nd : x)))}
                onRemove={() => onChange(days.filter((x) => x.key !== d.key))}
                onDuplicate={() => {
                  const copy = { ...d, key: crypto.randomUUID() };
                  const next = [...days];
                  next.splice(i + 1, 0, copy);
                  onChange(next);
                }}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <Button type="button" variant="outline" className="mt-3 w-full border-dashed" onClick={() => onChange([...days, newDay()])}>
        <Plus className="size-4" /> Add day
      </Button>
    </div>
  );
}
