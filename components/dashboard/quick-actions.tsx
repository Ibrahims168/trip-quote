"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { Check, ClipboardPaste, Columns2, Eye, EyeOff, FileUp, GripVertical, MoreHorizontal, Package, Pencil, Pin, PinOff, Plus, UserPlus, Wand2 } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Menu } from "@/components/ui/menu";
import { cn } from "@/lib/utils";
import type { DashboardPrefs, QuickActionId } from "@/lib/dashboard/layout";
import { Kbd, Tooltip } from "./primitives";
import type { DashboardCan } from "./workspace";

interface ActionDef { label: string; hint: string; icon: LucideIcon; href: string; key?: string }

function defs(can: DashboardCan): Record<QuickActionId, ActionDef> {
  return {
    new: { label: "New quotation", hint: "Quick create in a few clicks", icon: Plus, href: "/dashboard/quotes/new", key: "N" },
    paste: { label: "Smart Paste", hint: "From a supplier message", icon: ClipboardPaste, href: "/dashboard/quotes/new?paste=1", key: "P" },
    ai: { label: "Create with AI", hint: can.ai ? "From a customer request" : "Business plan", icon: Wand2, href: can.ai ? "/dashboard/home?tool=quote" : "/dashboard/billing", key: "A" },
    package: { label: "From package", hint: "Reuse a saved package from your library", icon: Package, href: "/dashboard/library", key: "B" },
    customer: { label: "Add customer", hint: "Save contact details", icon: UserPlus, href: "/dashboard/customers?new=1", key: "U" },
    compare: { label: "Compare quotations", hint: "Side by side, up to 3", icon: Columns2, href: "/dashboard/quotes/compare", key: "M" },
    import: { label: "Import supplier offer", hint: "Screenshot, PDF or text", icon: FileUp, href: "/dashboard/home?tool=import", key: "I" },
  };
}

const isTyping = (el: Element | null) => !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable);

export function QuickActions({ prefs, onChange, can }: { prefs: DashboardPrefs["quick"]; onChange: (q: DashboardPrefs["quick"]) => void; can: DashboardCan }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const A = useMemo(() => defs(can), [can]);
  const visible = prefs.order.filter((id) => !prefs.hidden.includes(id));
  const pinned = visible.filter((id) => prefs.pinned.includes(id));
  const overflow = visible.filter((id) => !prefs.pinned.includes(id));

  // Single-key shortcuts on the Overview (N is global and handled by the command menu).
  const lastG = useRef(0);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || isTyping(document.activeElement) || document.querySelector("dialog[open], [role=dialog], [role=menu]")) return;
      const k = e.key.toLowerCase();
      if (k === "g") { lastG.current = Date.now(); return; }
      if (Date.now() - lastG.current < 1200) return; // "G then X" belongs to the command menu
      const hit = (Object.entries(A) as [QuickActionId, ActionDef][]).find(([id, d]) => id !== "new" && d.key?.toLowerCase() === k && !prefs.hidden.includes(id));
      if (hit) { e.preventDefault(); router.push(hit[1].href); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [A, prefs.hidden, router]);

  const tile = (id: QuickActionId) => {
    const a = A[id];
    return (
      <Tooltip key={id} content={<span className="flex items-center gap-2">{a.hint}{a.key && <Kbd>{a.key}</Kbd>}</span>} className="w-[164px] min-w-0 shrink-0 snap-start sm:w-auto">
        <Link
          href={a.href}
          className="group flex w-full min-w-0 items-center gap-2.5 rounded-lg border bg-card px-2.5 py-2 transition-[border-color,box-shadow,transform,background] duration-150 hover:-translate-y-px hover:border-foreground/15 hover:shadow-[0_6px_18px_-10px_rgba(0,0,0,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0"
        >
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-md transition-colors", id === "new" ? "bg-primary text-primary-foreground" : id === "ai" ? "bg-[color-mix(in_srgb,#7c6cf0_12%,transparent)] text-[#7c6cf0]" : "bg-muted text-foreground/70 group-hover:bg-foreground group-hover:text-background")}>
            <a.icon className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{a.label}</span>
          {a.key && <Kbd className="hidden opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 lg:inline-flex">{a.key}</Kbd>}
        </Link>
      </Tooltip>
    );
  };

  return (
    <section aria-labelledby="qa-title" className="relative">
      <h2 id="qa-title" className="sr-only">Quick actions</h2>
      <div className="flex items-start gap-2">
        {/* Phones: one swipeable row. Larger screens: a grid that fills the width. */}
        <div className="flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto [scrollbar-width:none] sm:grid sm:overflow-visible sm:[grid-template-columns:repeat(auto-fill,minmax(168px,1fr))]">
          {pinned.map(tile)}
        </div>
        <div className="flex shrink-0 gap-1">
          {overflow.length > 0 && (
            <Menu
              label="More quick actions"
              items={overflow.map((id) => ({ label: A[id].label, icon: A[id].icon, hint: A[id].key, onSelect: () => router.push(A[id].href) }))}
              trigger={({ ref, props }) => (
                <button ref={ref} type="button" {...props} className="inline-flex h-[44px] items-center gap-1 rounded-lg border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <MoreHorizontal className="size-4" /><span className="hidden xl:inline">More</span>
                </button>
              )}
            />
          )}
          <button type="button" onClick={() => setEditing(!editing)} aria-expanded={editing} aria-label="Edit quick actions" title="Reorder, pin or hide quick actions" className={cn("grid h-[44px] w-9 place-items-center rounded-lg border bg-card text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", editing && "border-primary/50 bg-primary-soft text-primary")}>
            {editing ? <Check className="size-4" /> : <Pencil className="size-3.5" />}
          </button>
        </div>
      </div>
      {editing && <QuickEditor prefs={prefs} onChange={onChange} defs={A} onClose={() => setEditing(false)} />}
    </section>
  );
}

function QuickEditor({ prefs, onChange, defs: A, onClose }: { prefs: DashboardPrefs["quick"]; onChange: (q: DashboardPrefs["quick"]) => void; defs: Record<QuickActionId, ActionDef>; onClose: () => void }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = prefs.order.indexOf(e.active.id as QuickActionId), to = prefs.order.indexOf(e.over.id as QuickActionId);
    onChange({ ...prefs, order: arrayMove(prefs.order, from, to) });
  };
  const toggle = (list: "pinned" | "hidden", id: QuickActionId) => {
    const has = prefs[list].includes(id);
    const next = { ...prefs, [list]: has ? prefs[list].filter((x) => x !== id) : [...prefs[list], id] };
    if (list === "hidden" && !has) next.pinned = next.pinned.filter((x) => x !== id);
    if (list === "pinned" && !has) next.hidden = next.hidden.filter((x) => x !== id);
    if (next.order.every((x) => next.hidden.includes(x))) return; // keep at least one
    onChange(next);
  };
  return (
    <div className="absolute inset-x-0 top-full z-30 mt-2 animate-[dialog-in_140ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-xl border bg-card p-3 shadow-[0_16px_48px_-16px_rgba(0,0,0,0.35)] sm:start-auto sm:w-[380px]" role="dialog" aria-label="Edit quick actions" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <p className="mb-2 px-1 text-xs text-muted-foreground">Drag to reorder. Pinned actions show as buttons; the rest live under “More”.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={prefs.order} strategy={verticalListSortingStrategy}>
          <ul className="space-y-0.5">
            {prefs.order.map((id) => <EditorRow key={id} id={id} def={A[id]} pinned={prefs.pinned.includes(id)} hidden={prefs.hidden.includes(id)} onPin={() => toggle("pinned", id)} onHide={() => toggle("hidden", id)} />)}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

function EditorRow({ id, def, pinned, hidden, onPin, onHide }: { id: QuickActionId; def: ActionDef; pinned: boolean; hidden: boolean; onPin: () => void; onHide: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("flex items-center gap-2 rounded-lg px-1 py-1", isDragging ? "z-10 bg-card shadow-lg" : "hover:bg-muted/60", hidden && "opacity-55")}>
      <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Move ${def.label}`} className="grid size-7 cursor-grab place-items-center rounded-md text-muted-foreground active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><GripVertical className="size-4" /></button>
      <def.icon className="size-4 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{def.label}</span>
      {def.key && <Kbd>{def.key}</Kbd>}
      <button type="button" onClick={onPin} aria-pressed={pinned} aria-label={pinned ? `Unpin ${def.label}` : `Pin ${def.label}`} title={pinned ? "Unpin (move to More)" : "Pin as a button"} className={cn("grid size-7 place-items-center rounded-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", pinned ? "text-primary" : "text-muted-foreground")}>
        {pinned ? <Pin className="size-3.5" /> : <PinOff className="size-3.5" />}
      </button>
      <button type="button" onClick={onHide} aria-pressed={hidden} aria-label={hidden ? `Show ${def.label}` : `Hide ${def.label}`} title={hidden ? "Show" : "Hide"} className="grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
      </button>
    </li>
  );
}
