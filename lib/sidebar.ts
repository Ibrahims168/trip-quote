/** Shared between the server layout and the client sidebar (a "use client" module can't export plain values to the server). */
export const SIDEBAR_COOKIE = "tq-sidebar";
export const SIDEBAR_WIDTH = { open: 240, closed: 64 } as const;
export const SIDEBAR_DENSITY_KEY = "tq-sidebar-density";

/** "auto" adapts to the screen height; the others are the user's fixed choice. */
export type SidebarDensity = "auto" | "comfortable" | "compact";

/** Row metrics per density (px), matching the sidebar's classes. Headers are the clickable section toggles. */
export const NAV_METRICS = {
  comfortable: { item: 32, gap: 1, header: 22, groupGap: 14 },
  compact: { item: 28, gap: 0, header: 20, groupGap: 6 },
} as const;

export interface NavLevel { density: "comfortable" | "compact"; moved: number; scroll: boolean }

/**
 * One block of the navigation for the fit: the priorities of its visible items
 * (a folded section passes only its active page, if any), whether it has a header,
 * and whether it is folded (a folded section keeps its header even with no items).
 * A plain number[] is a normal section with a header.
 */
export interface FitGroup { items: number[]; header?: boolean; folded?: boolean }
type AnyGroup = number[] | FitGroup;
const norm = (g: AnyGroup): Required<FitGroup> => (Array.isArray(g) ? { items: g, header: true, folded: false } : { items: g.items, header: g.header ?? true, folded: g.folded ?? false });

/**
 * The chat block under the AI Workspace item: "New chat", "Smart Import" and "Chat history"
 * always (fixed height), plus up to CHAT_RECENT_MAX recent chats only when there is spare room.
 * Its height is part of the fit, so the sidebar never flips between layouts.
 */
export const CHAT_ROW = 28;
export const CHAT_BASE = 3 * CHAT_ROW + 6; // three rows + margins
export const CHAT_RECENT_MAX = 3;

/** How many recent chats fit in the room left over by a chosen level (0 on short screens). */
export function recentChatSlots(groups: AnyGroup[], level: NavLevel, available: number, extra: number): number {
  if (level.scroll || level.moved > 0 || level.density === "compact") return 0;
  const spare = available - navHeight(groups, level.density, level.moved) - extra;
  return Math.max(0, Math.min(CHAT_RECENT_MAX, Math.floor(spare / CHAT_ROW)));
}

/**
 * Which items go into "More" when `moved` of them must: highest priority number first
 * (ties: later in the list first). Keys are "groupIndex:itemIndex". Priority 0 never moves.
 */
export function movedKeys(groups: AnyGroup[], moved: number): Set<string> {
  const order = groups.flatMap((g, gi) => norm(g).items.map((p, ii) => ({ p, key: `${gi}:${ii}`, at: gi * 1000 + ii })))
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p || b.at - a.at);
  return new Set(order.slice(0, moved).map((x) => x.key));
}

/** Height the navigation needs at a density, with `moved` items in the "More" row instead. */
export function navHeight(groups: AnyGroup[], density: NavLevel["density"], moved: number): number {
  const m = NAV_METRICS[density];
  const gone = movedKeys(groups, moved);
  const blocks = groups.map(norm).map((g, gi) => ({ ...g, n: g.items.filter((_, ii) => !gone.has(`${gi}:${ii}`)).length }))
    .filter((g) => g.n > 0 || g.folded); // a section whose pages all moved disappears; a folded one keeps its header
  let h = 0;
  blocks.forEach((g, i) => { h += (i > 0 ? m.groupGap : 0) + (g.header ? m.header : 0) + g.n * m.item + Math.max(0, g.n - 1) * m.gap; });
  if (moved > 0) h += m.groupGap + 6 + m.item; // divider (1px + 5px) + the "More" row
  return h + 12; // nav bottom padding + breathing room
}

/** Total movable items (priority > 0). */
export const movableCount = (groups: AnyGroup[]) => groups.reduce((n, g) => n + norm(g).items.filter((p) => p > 0).length, 0);

/**
 * Roomiest layout that fits: comfortable → compact → move low-priority pages
 * into "More" one by one → (last resort) internal scrolling. Pages are never
 * hidden without the More menu, and priority-0 pages never move.
 */
export function pickNavLevel(groups: AnyGroup[], available: number, pref: SidebarDensity, extra = 0): NavLevel {
  const movable = movableCount(groups);
  const tries: NavLevel[] = [];
  if (pref !== "compact") tries.push({ density: "comfortable", moved: 0, scroll: false });
  if (pref !== "comfortable") tries.push({ density: "compact", moved: 0, scroll: false });
  const base = pref === "comfortable" ? "comfortable" : "compact";
  for (let k = 1; k <= movable; k++) tries.push({ density: base, moved: k, scroll: false });
  for (const t of tries) if (navHeight(groups, t.density, t.moved) + extra <= available) return t;
  return { density: base, moved: movable, scroll: true };
}

/** Per-browser navigation preferences, mirrored in a cookie so the server renders them without a flash. */
export const NAV_PREFS_COOKIE = "tq-nav";
export const MAX_PINS = 6;
export interface NavPrefs { pins: string[]; folded: string[] }
export function parseNavPrefs(raw: string | undefined | null): NavPrefs {
  try {
    const v = JSON.parse(decodeURIComponent(raw ?? "")) as Partial<NavPrefs>;
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && /^[a-z0-9/_-]{1,60}$/i.test(s)) : []);
    return { pins: [...new Set(list(v.pins))].slice(0, MAX_PINS), folded: [...new Set(list(v.folded))].slice(0, 20) };
  } catch {
    return { pins: [], folded: [] };
  }
}
