"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Circle, Eye, EyeOff, GripVertical, LayoutGrid, Maximize2, RotateCcw, Rows3, Rows4, X } from "lucide-react";
import Link from "next/link";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { saveDashboardPrefs } from "@/app/dashboard/dashboard-actions";
import { DASHBOARD_PREFS_KEY, DEFAULT_PREFS, PRESETS, WIDGETS, normalizePrefs, presetPrefs, type DashboardPrefs, type PresetId, type WidgetId, type WidgetSize } from "@/lib/dashboard/layout";
import type { ActionItem, AgendaEvent, Insight, KpiData, RangeKey, StageData } from "@/lib/dashboard/metrics";
import type { WeekBucket } from "@/lib/insights";
import type { QuoteStatus } from "@/lib/quote-config";
import { DashboardHeader } from "./header";
import { QuickActions } from "./quick-actions";
import { KpiGrid } from "./kpis";
import { ActionCenter } from "./action-center";
import { Briefing } from "./briefing";
import { Pipeline } from "./pipeline";
import { RecentQuotes } from "./recent";
import { Schedule } from "./schedule";
import { ActivityChart } from "./chart";
import { WidgetCard } from "./frame";
import { HealthWidget, OpportunityWidget, RadarWidget } from "./command-center";
import type { HealthScore } from "@/lib/analytics/health";
import type { Opportunity, RadarEvent } from "@/lib/analytics/operations";

export interface RecentRow {
  id: string;
  reference: string;
  title: string;
  destination: string;
  status: QuoteStatus;
  total: number;
  currency: string;
  customer: string | null;
  valid_until: string | null;
  start_date: string | null;
  activity_at: string;
  activity_label: string;
  link: string | null;
}

export interface DashboardCan { ai: boolean; aiUpsell: boolean; messages: boolean; whatsapp: boolean; profit: boolean }

export interface DashboardProps {
  user: { firstName: string; agencyName: string };
  currency: string;
  fx: { date: string | null; converted: boolean };
  range: { key: RangeKey; label: string; buckets: string[] };
  savedPrefs: DashboardPrefs | null;
  prefsSynced: boolean;
  kpis: KpiData[];
  pipeline: { range: { stages: StageData[]; total: number; sent: number }; all: { stages: StageData[]; total: number; sent: number } };
  actions: ActionItem[];
  briefing: Insight[];
  agenda: AgendaEvent[];
  calendar: "connected" | "error" | "none";
  chart: { series12: WeekBucket[]; series26: WeekBucket[] };
  recent: RecentRow[];
  checklist: { done: boolean; label: string; href: string }[];
  can: DashboardCan;
  activity: React.ReactNode;
  health: HealthScore;
  radar: RadarEvent[];
  opportunities: Opportunity[];
}

const SPAN: Record<WidgetSize, string> = {
  full: "col-span-12",
  wide: "col-span-12 lg:col-span-6 xl:col-span-8",
  half: "col-span-12 lg:col-span-6",
  narrow: "col-span-12 lg:col-span-6 xl:col-span-4",
};
const SIZE_LABEL: Record<WidgetSize, string> = { narrow: "Narrow", half: "Half", wide: "Wide", full: "Full width" };

export function DashboardWorkspace(props: DashboardProps) {
  const router = useRouter();
  const [prefs, setPrefs] = useState<DashboardPrefs>(() => props.savedPrefs ?? { ...DEFAULT_PREFS, range: props.range.key });
  const [customizing, setCustomizing] = useState(false);
  const [sync, setSync] = useState<"account" | "device">(props.prefsSynced ? "account" : "device");
  const [rangePending, startRange] = useTransition();
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const today = new Date().toISOString().slice(0, 10);

  const persist = useCallback((next: DashboardPrefs) => {
    try { window.localStorage.setItem(DASHBOARD_PREFS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const r = await saveDashboardPrefs(next);
        setSync(r.ok ? "account" : "device");
      } catch { setSync("device"); }
    }, 700);
  }, []);

  const update = useCallback((fn: (p: DashboardPrefs) => DashboardPrefs) => {
    setPrefs((p) => { const n = fn(p); persist(n); return n; });
  }, [persist]);

  // No account-saved layout yet → use this device's copy (and move it to the account).
  useEffect(() => {
    if (props.savedPrefs) { try { window.localStorage.setItem(DASHBOARD_PREFS_KEY, JSON.stringify(props.savedPrefs)); } catch { /* ignore */ } return; }
    let local: DashboardPrefs | null = null;
    try { const raw = window.localStorage.getItem(DASHBOARD_PREFS_KEY); if (raw) local = normalizePrefs(JSON.parse(raw)); } catch { /* ignore */ }
    if (!local) return;
    setPrefs(local);
    if (props.prefsSynced) persist(local);
    const hasParam = new URL(window.location.href).searchParams.has("range");
    if (!hasParam && local.range !== props.range.key) startRange(() => router.replace(`/dashboard?range=${local!.range}`, { scroll: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const setRange = (key: RangeKey) => {
    update((p) => ({ ...p, range: key }));
    startRange(() => router.replace(`/dashboard?range=${key}`, { scroll: false }));
  };

  const setupDone = props.checklist.every((c) => c.done);
  const visible = prefs.layout.filter((e) => !(e.id === "setup" && setupDone));
  const dismissed = prefs.dismissed;
  const actions = useMemo(() => props.actions.filter((a) => !(dismissed[a.key] && dismissed[a.key]! > today)), [props.actions, dismissed, today]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    update((p) => {
      const from = p.layout.findIndex((x) => x.id === e.active.id);
      const to = p.layout.findIndex((x) => x.id === e.over!.id);
      return from < 0 || to < 0 ? p : { ...p, layout: arrayMove(p.layout, from, to), preset: "custom" };
    });
  };

  const dismiss = useCallback((key: string, until: string, label?: string) => {
    update((p) => ({ ...p, dismissed: { ...p.dismissed, [key]: until } }));
    if (label) toast.success(label, { action: { label: "Undo", onClick: () => update((p) => { const d = { ...p.dismissed }; delete d[key]; return { ...p, dismissed: d }; }) } });
  }, [update]);

  const render = (id: WidgetId, size: WidgetSize) => {
    switch (id) {
      case "setup": return <SetupWidget items={props.checklist} />;
      case "quick": return <QuickActions prefs={prefs.quick} onChange={(quick) => update((p) => ({ ...p, quick }))} can={props.can} />;
      case "kpis": return <KpiGrid kpis={props.kpis} currency={props.currency} fxDate={props.fx.date} buckets={props.range.buckets} rangeLabel={props.range.label} pending={rangePending} />;
      case "actions": return <ActionCenter items={actions} can={props.can} agencyName={props.user.agencyName} onDismiss={dismiss} size={size} />;
      case "health": return <HealthWidget health={props.health} />;
      case "radar": return <RadarWidget events={props.radar} />;
      case "opportunities": return <OpportunityWidget items={props.opportunities} currency={props.currency} can={props.can} />;
      case "briefing": return <Briefing insights={props.briefing} can={props.can} rangeLabel={props.range.label} />;
      case "pipeline": return <Pipeline data={props.pipeline} currency={props.currency} fxDate={props.fx.date} rangeLabel={props.range.label} />;
      case "chart": return <ActivityChart series12={props.chart.series12} series26={props.chart.series26} currency={props.currency} />;
      case "recent": return <RecentQuotes rows={props.recent} />;
      case "schedule": return <Schedule events={props.agenda} calendar={props.calendar} />;
      case "activity": return <WidgetCard title="Activity" labelledBy="w-activity" bodyClassName="scroll-thin max-h-[420px] overflow-y-auto">{props.activity}</WidgetCard>;
    }
  };

  return (
    <div
      data-density={prefs.density}
      className={cn("[--pad:1rem] data-[density=compact]:[--pad:0.75rem]", prefs.density === "compact" ? "space-y-3" : "space-y-4")}
    >
      <DashboardHeader
        firstName={props.user.firstName}
        agencyName={props.user.agencyName}
        actions={actions}
        range={prefs.range === props.range.key || !rangePending ? props.range.key : prefs.range}
        onRange={setRange}
        rangePending={rangePending}
        customizing={customizing}
        onCustomize={() => setCustomizing((c) => !c)}
        can={props.can}
      />

      {customizing && (
        <CustomizePanel
          prefs={prefs}
          sync={sync}
          onPreset={(id) => update((p) => presetPrefs(id, { density: p.density, range: p.range, quick: p.quick, dismissed: p.dismissed }))}
          onDensity={(density) => update((p) => ({ ...p, density }))}
          onShow={(id) => update((p) => ({ ...p, layout: [...p.layout, { id, size: WIDGETS[id].sizes[0]! }], preset: "custom" }))}
          onReset={() => { update((p) => presetPrefs("sales", { range: p.range })); toast.success("Dashboard reset to the default layout"); }}
          onDone={() => setCustomizing(false)}
        />
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={visible.map((v) => v.id)} strategy={rectSortingStrategy} disabled={!customizing}>
          <div className={cn("grid grid-cols-12 items-stretch", prefs.density === "compact" ? "gap-3" : "gap-4")}>
            {visible.map((e) => (
              <SortableWidget
                key={e.id}
                id={e.id}
                size={e.size}
                customizing={customizing}
                onResize={(size) => update((p) => ({ ...p, layout: p.layout.map((x) => (x.id === e.id ? { ...x, size } : x)), preset: "custom" }))}
                onHide={() => update((p) => ({ ...p, layout: p.layout.filter((x) => x.id !== e.id), preset: "custom" }))}
              >
                {render(e.id, e.size)}
              </SortableWidget>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {visible.length === 0 && (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          All widgets are hidden. <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => setCustomizing(true)}>Customize</button> to add some back.
        </div>
      )}
    </div>
  );
}

function SortableWidget({ id, size, customizing, onResize, onHide, children }: { id: WidgetId; size: WidgetSize; customizing: boolean; onResize: (s: WidgetSize) => void; onHide: () => void; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !customizing });
  const sizes = WIDGETS[id].sizes;
  const nextSize = sizes[(sizes.indexOf(size) + 1) % sizes.length]!;
  return (
    <div
      ref={setNodeRef}
      id={id}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative min-w-0", SPAN[size], isDragging && "z-20", customizing && "animate-[tip-in_160ms_ease-out]")}
    >
      {customizing && (
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 rounded-t-xl border border-b-0 border-primary/40 bg-primary-soft/95 px-2 py-1 backdrop-blur">
          <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Move ${WIDGETS[id].title}. Use arrow keys after pressing space.`} className="inline-flex h-7 cursor-grab items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-primary active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <GripVertical className="size-4" /> {WIDGETS[id].title}
          </button>
          <div className="flex items-center gap-1">
            {sizes.length > 1 && (
              <button type="button" onClick={() => onResize(nextSize)} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title={`Size: ${SIZE_LABEL[size]} — click for ${SIZE_LABEL[nextSize]}`}>
                <Maximize2 className="size-3.5" /> {SIZE_LABEL[size]}
              </button>
            )}
            <button type="button" onClick={onHide} className="grid size-7 place-items-center rounded-md text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Hide ${WIDGETS[id].title}`} title="Hide widget">
              <EyeOff className="size-3.5" />
            </button>
          </div>
        </div>
      )}
      <div className={cn("h-full", customizing && "pointer-events-none select-none rounded-xl pt-9 ring-1 ring-primary/40 [&>*]:rounded-t-none", isDragging && "opacity-80 shadow-2xl")} aria-hidden={customizing || undefined} inert={customizing || undefined}>
        {children}
      </div>
    </div>
  );
}

function CustomizePanel({ prefs, sync, onPreset, onDensity, onShow, onReset, onDone }: {
  prefs: DashboardPrefs; sync: "account" | "device"; onPreset: (id: PresetId) => void; onDensity: (d: DashboardPrefs["density"]) => void; onShow: (id: WidgetId) => void; onReset: () => void; onDone: () => void;
}) {
  const hidden = (Object.keys(WIDGETS) as WidgetId[]).filter((w) => !prefs.layout.some((e) => e.id === w));
  return (
    <section aria-label="Customize dashboard" className="animate-fade-up rounded-xl border bg-card p-4 shadow-[0_8px_30px_-18px_rgba(0,0,0,0.35)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold"><LayoutGrid className="size-4 text-primary" /> Customize your dashboard</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Drag widgets by their handle (or focus it and use Space + arrow keys), resize, or hide them. {sync === "account" ? "Saved to your account." : "Saved on this device."}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onReset} className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><RotateCcw className="size-3.5" /> Reset</button>
          <button type="button" onClick={onDone} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-3 text-xs font-medium text-background hover:bg-foreground/85"><X className="size-3.5" /> Done</button>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Layouts</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(PRESETS) as PresetId[]).map((id) => (
              <button key={id} type="button" onClick={() => onPreset(id)} aria-pressed={prefs.preset === id} className={cn("rounded-lg border px-3 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", prefs.preset === id && "border-primary bg-primary-soft/60")}>
                <span className="block text-[13px] font-medium">{PRESETS[id].label}</span>
                <span className="block truncate text-[11.5px] text-muted-foreground">{PRESETS[id].description}</span>
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Density</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Density">
            {([["comfortable", "Comfortable", Rows3], ["compact", "Compact", Rows4]] as const).map(([v, label, Icon]) => (
              <button key={v} type="button" role="radio" aria-checked={prefs.density === v} onClick={() => onDensity(v)} className={cn("flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-xs font-medium transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", prefs.density === v && "border-primary bg-primary-soft/60 text-primary")}>
                <Icon className="size-4" /> {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Hidden widgets</p>
          {hidden.length === 0 ? <p className="text-xs text-muted-foreground">Every widget is on your dashboard.</p> : (
            <ul className="space-y-1">
              {hidden.map((id) => (
                <li key={id}>
                  <button type="button" onClick={() => onShow(id)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <Eye className="size-3.5 text-muted-foreground" />
                    <span className="min-w-0 flex-1"><span className="font-medium">{WIDGETS[id].title}</span> <span className="text-xs text-muted-foreground">· {WIDGETS[id].description}</span></span>
                    <span className="text-xs font-medium text-primary">Add</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function SetupWidget({ items }: { items: { done: boolean; label: string; href: string }[] }) {
  const done = items.filter((c) => c.done).length;
  return (
    <section aria-label="Getting started" className="rounded-xl border bg-card px-[var(--pad)] py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[13px] font-medium">Get set up <span className="text-muted-foreground">· {done} of {items.length}</span></p>
        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={items.length} aria-label="Setup progress">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
        <div className="flex flex-1 flex-wrap gap-1.5">
          {items.map((c) => (
            <Link key={c.label} href={c.href} className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors hover:bg-muted", c.done && "text-muted-foreground")}>
              {c.done ? <CheckCircle2 className="size-3.5 text-success" /> : <Circle className="size-3.5 text-muted-foreground" />}
              <span className={cn(c.done && "line-through")}>{c.label}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
