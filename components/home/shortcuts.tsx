"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { CalendarDays, Check, FilePlus2, FileUp, GripVertical, LayoutTemplate, Package, Pencil, Plus, Puzzle, ScanLine, Sparkles, UserPlus, X } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { DEFAULT_SHORTCUTS, MAX_SHORTCUTS, SHORTCUT_IDS, type ShortcutId } from "@/lib/home/prefs";

export interface ShortcutDef { label: string; hint: string; icon: LucideIcon; href?: string; action?: "attach" | "package"; ai?: boolean }

export const SHORTCUTS: Record<ShortcutId, ShortcutDef> = {
  create: { label: "Create quotation", hint: "Quick create in a few clicks", icon: FilePlus2, href: "/dashboard/quotes/new" },
  smart_import: { label: "Smart Import", hint: "Screenshots, photos and PDFs → services", icon: ScanLine, href: "/dashboard/ai/import", ai: true },
  package: { label: "Use saved package", hint: "Start from a package in your library", icon: Package, action: "package" },
  customer: { label: "Add customer", hint: "Save contact details", icon: UserPlus, href: "/dashboard/customers?new=1" },
  ai: { label: "AI Assistant", hint: "Quotation builder, itineraries, writing", icon: Sparkles, href: "/dashboard/ai", ai: true },
  import_doc: { label: "Import document", hint: "Attach a file to the command box", icon: FileUp, action: "attach" },
  calendar: { label: "Calendar", hint: "Departures, follow-ups and expiries", icon: CalendarDays, href: "/dashboard/calendar" },
  template: { label: "Create template", hint: "Reusable packages, policies and texts", icon: LayoutTemplate, href: "/dashboard/library" },
  extensions: { label: "Connected extensions", hint: "Your installed integrations", icon: Puzzle, href: "/dashboard/extensions?tab=installed" },
};

const chip = "group inline-flex h-9 items-center gap-2 rounded-full border bg-card ps-1.5 pe-3.5 text-[13px] font-medium text-foreground/85 transition-[border-color,background,color,box-shadow,transform] duration-150 hover:-translate-y-px hover:border-foreground/15 hover:text-foreground hover:shadow-[0_6px_16px_-10px_rgba(0,0,0,0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0";
const iconWrap = "grid size-6 place-items-center rounded-full bg-muted text-foreground/70 transition-colors group-hover:bg-primary-soft group-hover:text-primary";

export function Shortcuts({ ids, onChange, onAction }: { ids: ShortcutId[]; onChange: (ids: ShortcutId[]) => void; onAction: (a: "attach" | "package") => void }) {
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
      <section ref={panel} aria-label="Edit quick actions" className="animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-xl border bg-card p-3">
        <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
          <p className="text-xs text-muted-foreground">Drag to reorder · remove with × · add from below (up to {MAX_SHORTCUTS}).</p>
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

  return (
    <nav aria-label="Quick actions" className="flex flex-wrap items-center justify-center gap-2">
      {ids.map((id, i) => {
        const d = SHORTCUTS[id];
        const inner = (<><span className={iconWrap}><d.icon className="size-3.5" /></span>{d.label}</>);
        const style = { animationDelay: `${120 + i * 35}ms` };
        return d.href
          ? <Link key={id} href={d.href} title={d.hint} style={style} className={cn(chip, "animate-fade-up motion-reduce:animate-none")}>{inner}</Link>
          : <button key={id} type="button" title={d.hint} style={style} onClick={() => onAction(d.action!)} className={cn(chip, "animate-fade-up motion-reduce:animate-none")}>{inner}</button>;
      })}
      <button type="button" onClick={() => setEditing(true)} aria-label="Customize quick actions" title="Pin, reorder, replace or remove shortcuts"
        className="grid size-9 place-items-center rounded-full border border-dashed text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Pencil className="size-3.5" />
      </button>
    </nav>
  );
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
