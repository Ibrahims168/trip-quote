/**
 * Dashboard workspace layout & per-user preferences. Pure + shared by the
 * server (validation before saving) and the client (customize mode).
 */
import { isRangeKey, type RangeKey } from "./metrics";

export type WidgetId = "setup" | "quick" | "kpis" | "health" | "actions" | "briefing" | "pipeline" | "opportunities" | "radar" | "chart" | "recent" | "schedule" | "activity";
export type WidgetSize = "narrow" | "half" | "wide" | "full";

export const WIDGETS: Record<WidgetId, { title: string; description: string; sizes: WidgetSize[] }> = {
  setup: { title: "Getting started", description: "Setup checklist — disappears when done", sizes: ["full"] },
  quick: { title: "Quick actions", description: "Shortcuts you use every day", sizes: ["full"] },
  kpis: { title: "Business overview", description: "Revenue, conversion and pipeline KPIs", sizes: ["full"] },
  health: { title: "Agency health", description: "Transparent 0–100 score and how to improve it", sizes: ["narrow", "half", "wide"] },
  actions: { title: "Smart Action Center", description: "Prioritised tasks: urgent, today, this week, later", sizes: ["wide", "half", "full"] },
  briefing: { title: "Daily briefing", description: "Urgent issues, changes and opportunities — with reasons", sizes: ["narrow", "half", "wide"] },
  pipeline: { title: "Live pipeline", description: "Quotations by stage — click a stage to drill in", sizes: ["narrow", "half", "wide", "full"] },
  opportunities: { title: "Opportunity center", description: "Viewed-no-reply, returning customers, recoverable offers", sizes: ["wide", "half", "full"] },
  radar: { title: "Operations radar", description: "Departures, check-ins, confirmations, payments", sizes: ["narrow", "half", "wide"] },
  chart: { title: "Weekly activity", description: "Created vs. won per week", sizes: ["wide", "half", "full"] },
  recent: { title: "Recent quotations", description: "Search, sort and act inline", sizes: ["wide", "half", "full"] },
  schedule: { title: "Upcoming schedule", description: "Departures, follow-ups, payments, expiries", sizes: ["narrow", "half", "wide"] },
  activity: { title: "Activity feed", description: "What happened recently", sizes: ["narrow", "half", "wide"] },
};
export const WIDGET_IDS = Object.keys(WIDGETS) as WidgetId[];

export interface LayoutEntry { id: WidgetId; size: WidgetSize }

export type QuickActionId = "new" | "paste" | "ai" | "package" | "customer" | "compare" | "import";
export const QUICK_ACTION_IDS: QuickActionId[] = ["new", "paste", "ai", "package", "customer", "compare", "import"];

export interface DashboardPrefs {
  /** 2 = includes the Command Center widgets (health, opportunities, radar). */
  v: 2;
  layout: LayoutEntry[];
  hidden: WidgetId[];
  density: "comfortable" | "compact";
  range: RangeKey;
  preset: PresetId | "custom";
  quick: { order: QuickActionId[]; pinned: QuickActionId[]; hidden: QuickActionId[] };
  /** Action Center items the user resolved or snoozed: key → ISO date it stays hidden until. */
  dismissed: Record<string, string>;
}

export type PresetId = "sales" | "operations" | "finance" | "minimal";
const L = (...e: [WidgetId, WidgetSize][]): LayoutEntry[] => e.map(([id, size]) => ({ id, size }));

export const PRESETS: Record<PresetId, { label: string; description: string; layout: LayoutEntry[] }> = {
  sales: {
    label: "Business command center",
    description: "Health, actions, briefing, pipeline and opportunities",
    layout: L(["setup", "full"], ["quick", "full"], ["kpis", "full"], ["actions", "wide"], ["health", "narrow"], ["pipeline", "wide"], ["briefing", "narrow"], ["opportunities", "wide"], ["radar", "narrow"], ["recent", "full"]),
  },
  operations: {
    label: "Daily operations",
    description: "Today's tasks, radar and activity first",
    layout: L(["setup", "full"], ["quick", "full"], ["actions", "wide"], ["radar", "narrow"], ["recent", "wide"], ["activity", "narrow"], ["opportunities", "wide"], ["briefing", "narrow"], ["pipeline", "full"]),
  },
  finance: {
    label: "Finance overview",
    description: "Revenue, profit, health, pipeline value and payments",
    layout: L(["kpis", "full"], ["chart", "wide"], ["health", "narrow"], ["pipeline", "wide"], ["radar", "narrow"], ["briefing", "half"], ["actions", "half"]),
  },
  minimal: {
    label: "Minimal workspace",
    description: "Just your shortcuts, tasks and quotations",
    layout: L(["setup", "full"], ["quick", "full"], ["actions", "full"], ["recent", "full"]),
  },
};

export const DEFAULT_QUICK: DashboardPrefs["quick"] = { order: [...QUICK_ACTION_IDS], pinned: ["new", "paste", "ai", "package", "customer"], hidden: [] };

export function presetPrefs(id: PresetId, base?: Partial<DashboardPrefs>): DashboardPrefs {
  const layout = PRESETS[id].layout.map((e) => ({ ...e }));
  return {
    v: 2,
    layout,
    hidden: WIDGET_IDS.filter((w) => !layout.some((e) => e.id === w)),
    density: base?.density ?? "comfortable",
    range: base?.range ?? "30d",
    preset: id,
    quick: base?.quick ?? { ...DEFAULT_QUICK, order: [...DEFAULT_QUICK.order], pinned: [...DEFAULT_QUICK.pinned] },
    dismissed: base?.dismissed ?? {},
  };
}

export const DEFAULT_PREFS: DashboardPrefs = presetPrefs("sales");

const isWidget = (v: unknown): v is WidgetId => typeof v === "string" && v in WIDGETS;
const isQuick = (v: unknown): v is QuickActionId => typeof v === "string" && (QUICK_ACTION_IDS as string[]).includes(v);

/** Validates anything (DB JSON, localStorage) into well-formed prefs. Unknown keys are dropped. */
export function normalizePrefs(raw: unknown, today = new Date().toISOString().slice(0, 10)): DashboardPrefs {
  if (!raw || typeof raw !== "object") return presetPrefs("sales");
  const r = raw as Record<string, unknown>;
  const seen = new Set<WidgetId>();
  const layout: LayoutEntry[] = [];
  if (Array.isArray(r.layout)) {
    for (const e of r.layout as unknown[]) {
      const id = (e as { id?: unknown })?.id;
      const size = (e as { size?: unknown })?.size;
      if (!isWidget(id) || seen.has(id)) continue;
      seen.add(id);
      layout.push({ id, size: WIDGETS[id].sizes.includes(size as WidgetSize) ? (size as WidgetSize) : WIDGETS[id].sizes[0]! });
    }
  }
  if (!layout.length) return presetPrefs("sales", { density: r.density === "compact" ? "compact" : "comfortable", range: isRangeKey(r.range) ? r.range : "30d" });
  // v1 layouts predate the Command Center: add its widgets once, next to the Action Center.
  if (r.v !== 2) {
    const add = (id: WidgetId, size: WidgetSize, after?: WidgetId) => {
      if (seen.has(id)) return;
      seen.add(id);
      const i = after ? layout.findIndex((e) => e.id === after) : -1;
      if (i >= 0) layout.splice(i + 1, 0, { id, size }); else layout.push({ id, size });
    };
    add("health", "narrow", "actions");
    add("opportunities", "wide");
    add("radar", "narrow");
  }
  // Widgets added in later releases start hidden rather than disrupting a saved layout.
  const hidden = WIDGET_IDS.filter((w) => !seen.has(w));

  const q = (r.quick ?? {}) as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter(isQuick))] : null);
  const order = list(q.order) ?? [...DEFAULT_QUICK.order];
  for (const id of QUICK_ACTION_IDS) if (!order.includes(id)) order.push(id);
  const quick = { order, pinned: list(q.pinned) ?? [...DEFAULT_QUICK.pinned], hidden: list(q.hidden) ?? [] };

  const dismissed: Record<string, string> = {};
  if (r.dismissed && typeof r.dismissed === "object") {
    const entries = Object.entries(r.dismissed as Record<string, unknown>)
      .filter(([k, v]) => k.length <= 120 && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= today)
      .slice(-300);
    for (const [k, v] of entries) dismissed[k] = v as string;
  }

  const preset = typeof r.preset === "string" && (r.preset in PRESETS || r.preset === "custom") ? (r.preset as PresetId | "custom") : "custom";
  return { v: 2, layout, hidden, density: r.density === "compact" ? "compact" : "comfortable", range: isRangeKey(r.range) ? r.range : "30d", preset, quick, dismissed };
}

export const DASHBOARD_PREFS_KEY = "tq-dashboard-prefs";
