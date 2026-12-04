"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, CalendarDays, Check, FilePlus2, FileUp, GripVertical, LayoutTemplate, Package, Pencil, Plus, Puzzle, ScanLine, Sparkles, UserPlus, X } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { DEFAULT_SHORTCUTS, MAX_SHORTCUTS, SHORTCUT_IDS, type ShortcutId } from "@/lib/home/prefs";

/** `tone`: a restrained blue-family accent per action (light / dark). */
export interface ShortcutDef { label: string; hint: string; icon: LucideIcon; href?: string; action?: "attach" | "package" | "import"; ai?: boolean; tone: string }

const TONES = {
  blue: "[--tone:#3355d6] dark:[--tone:#8aa4ff]",
  violet: "[--tone:#6d5ce6] dark:[--tone:#a99cff]",
  sky: "[--tone:#0284c7] dark:[--tone:#5cc4f5]",
  teal: "[--tone:#0f8a7e] dark:[--tone:#4fd1c0]",
  indigo: "[--tone:#4f46e5] dark:[--tone:#a5a1ff]",
};
/** Icon tile tinted with the action's tone. */
export const toneTile = "bg-[color-mix(in_srgb,var(--tone)_11%,transparent)] text-[var(--tone)] ring-1 ring-inset ring-[color-mix(in_srgb,var(--tone)_14%,transparent)]";

export const SHORTCUTS: Record<ShortcutId, ShortcutDef> = {
  create: { label: "New quotation", hint: "Build a proposal in minutes", icon: FilePlus2, href: "/dashboard/quotes/new", tone: TONES.blue },
  smart_import: { label: "Smart Import", hint: "Screenshots, PDFs & supplier offers", icon: ScanLine, action: "import", ai: true, tone: TONES.violet },
  package: { label: "Use saved package", hint: "Start from your library", icon: Package, action: "package", tone: TONES.sky },
  customer: { label: "Add customer", hint: "Save a new contact", icon: UserPlus, href: "/dashboard/customers?new=1", tone: TONES.teal },
  ai: { label: "Ask AI", hint: "Drafts, itineraries, messages", icon: Sparkles, href: "/dashboard/home?tool=ask", ai: true, tone: TONES.violet },
  import_doc: { label: "Import document", hint: "Attach a file to read", icon: FileUp, action: "attach", tone: TONES.indigo },
  calendar: { label: "Calendar", hint: "Departures & follow-ups", icon: CalendarDays, href: "/dashboard/calendar", tone: TONES.sky },
  template: { label: "Create template", hint: "Reusable packages & texts", icon: LayoutTemplate, href: "/dashboard/library", tone: TONES.indigo },
  extensions: { label: "Connected extensions", hint: "Your installed integrations", icon: Puzzle, href: "/dashboard/extensions?tab=installed", tone: TONES.teal },
};


export function Shortcuts({ ids, onChange, onAction }: { ids: ShortcutId[]; onChange: (ids: ShortcutId[]) => void; onAction: (a: "attach" | "package" | "import") => void }) {
  const [editing, setEditing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => {
    if (!editing) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setEditing(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [editing]);

  const available = SHORTCUT_IDS.filter((id) => !ids.includes(id));
  const full = ids.length >= MAX_SHORTCUTS;
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    onChange(arrayMove(ids, ids.indexOf(e.active.id as ShortcutId), ids.indexOf(e.over.id as ShortcutId)));
  };

  if (editing) {
    return (
      <section ref={panel} aria-label="Edit quick actions" className="home-card animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)] p-3">
        <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
          <p className="text-xs text-muted-foreground">Drag to reorder · remove with × · add from below. The first {CARD_COUNT} show as cards, the rest under Pinned tools (up to {MAX_SHORTCUTS}).</p>
          <button type="button" onClick={() => setEditing(false)} className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Check className="size-3.5" /> Done</button>
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
            <ul className="flex flex-wrap gap-2" aria-label="Pinned shortcuts">
              {ids.map((id) => <EditChip key={id} id={id} onRemove={ids.length > 1 ? () => onChange(ids.filter((x) => x !== id)) : undefined} />)}
            </ul>
          </SortableContext>
        </DndContext>
        {available.length > 0 && (
          <>
            <p className="mt-3 mb-1.5 px-0.5 text-[10.5px] font-medium tracking-[0.08em] text-muted-foreground/70 uppercase">Available</p>
            <ul className="flex flex-wrap gap-2">
              {available.map((id) => {
                const d = SHORTCUTS[id];
                return (
                  <li key={id}>
                    <button type="button" disabled={full} onClick={() => onChange([...ids, id])} title={full ? `Remove one first — up to ${MAX_SHORTCUTS} shortcuts` : d.hint}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed px-3 text-[12.5px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <Plus className="size-3.5" /> {d.label}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div className="mt-3 flex justify-end">
          <button type="button" onClick={() => onChange([...DEFAULT_SHORTCUTS])} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">Restore defaults</button>
        </div>
      </section>
    );
  }

  const cards = ids.slice(0, CARD_COUNT);
  return (
    <section data-tour="home-shortcuts" aria-labelledby="home-qa" className="animate-fade-up motion-reduce:animate-none" style={{ animationDelay: "90ms" }}>
      <div className="mb-2 flex items-center justify-between px-0.5">
        <h2 id="home-qa" className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Quick actions</h2>
        <button type="button" onClick={() => setEditing(true)} title="Pin, reorder, replace or remove shortcuts"
          className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Pencil className="size-3" /> Customize
        </button>
      </div>
      <ul className={cn("grid grid-cols-2 gap-2 sm:gap-2.5", cards.length >= 4 ? "lg:grid-cols-4" : cards.length === 3 ? "lg:grid-cols-3" : "")}>
        {cards.map((id, i) => <li key={id} className="animate-fade-up motion-reduce:animate-none" style={{ animationDelay: `${110 + i * 40}ms` }}><ActionCard id={id} onAction={onAction} /></li>)}
      </ul>
    </section>
  );
}

/** How many pinned shortcuts show as cards; the rest appear under "Pinned tools". */
export const CARD_COUNT = 4;

function ActionCard({ id, onAction }: { id: ShortcutId; onAction: (a: "attach" | "package" | "import") => void }) {
  const d = SHORTCUTS[id];
  const cls = cn(
    "home-card group relative flex h-full w-full items-center gap-2.5 p-2.5 text-start min-[480px]:gap-3 min-[480px]:p-3 transition-[transform,box-shadow,border-color] duration-200 ease-out",
    "hover:-translate-y-0.5 hover:border-[color-mix(in_srgb,var(--tone)_35%,var(--home-line))] hover:shadow-[0_1px_2px_rgba(16,24,40,0.05),0_14px_28px_-16px_color-mix(in_srgb,var(--tone)_45%,transparent)]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0",
    d.tone,
  );
  const inner = (
    <>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-[10px] transition-transform duration-200 group-hover:scale-105", toneTile)}><d.icon className="size-[18px]" strokeWidth={1.9} /></span>
      <span className="min-w-0 flex-1 pe-3">
        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold tracking-tight">{d.label}{d.ai && <span className="rounded bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] px-1 py-px text-[9.5px] font-semibold tracking-wide text-[#6d5ce6] dark:text-[#a99cff]">AI</span>}</span>
        <span className="hidden truncate text-[11.5px] text-muted-foreground min-[480px]:block">{d.hint}</span>
      </span>
      <ArrowUpRight className="absolute end-2.5 top-2.5 hidden size-3.5 min-[480px]:block text-muted-foreground/60 transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--tone)]" aria-hidden />
    </>
  );
  return d.href
    ? <Link href={d.href} className={cls}>{inner}</Link>
    : <button type="button" onClick={() => onAction(d.action!)} className={cls}>{inner}</button>;
}

function EditChip({ id, onRemove }: { id: ShortcutId; onRemove?: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const d = SHORTCUTS[id];
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("inline-flex h-8 items-center gap-1 rounded-full border bg-card ps-1 pe-1 text-[12.5px] font-medium", isDragging && "z-10 shadow-lg")}>
      <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Move ${d.label}`} className="grid size-6 cursor-grab place-items-center rounded-full text-muted-foreground active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><GripVertical className="size-3.5" /></button>
      <d.icon className="size-3.5 text-muted-foreground" />
      <span className="px-1">{d.label}</span>
      {onRemove && <button type="button" onClick={onRemove} aria-label={`Remove ${d.label}`} className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-3" /></button>}
    </li>
  );
}
