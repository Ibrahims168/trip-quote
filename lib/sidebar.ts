/** Shared between the server layout and the client sidebar (a "use client" module can't export plain values to the server). */
export const SIDEBAR_COOKIE = "tq-sidebar";
export const SIDEBAR_WIDTH = { open: 240, closed: 64 } as const;
export const SIDEBAR_DENSITY_KEY = "tq-sidebar-density";

/** "auto" adapts to the screen height; the others are the user's fixed choice. */
export type SidebarDensity = "auto" | "comfortable" | "compact";

/** Row metrics per density (px), matching the sidebar's classes. */
export const NAV_METRICS = {
  comfortable: { item: 32, gap: 1, header: 22, groupGap: 16 },
  compact: { item: 28, gap: 0, header: 0, groupGap: 18 }, // 9px spacing + 9px divider
} as const;

export interface NavLevel { density: "comfortable" | "compact"; moved: number; scroll: boolean }

/**
 * Height the navigation needs. `groups` holds each group's item priorities;
 * the `moved` highest-priority-number items go to the "More" row instead.
 */
export function navHeight(groups: number[][], density: NavLevel["density"], moved: number): number {
  const m = NAV_METRICS[density];
  const order = groups.flatMap((g, gi) => g.map((p, ii) => ({ p, key: `${gi}:${ii}` }))).filter((x) => x.p > 0).sort((a, b) => b.p - a.p);
  const gone = new Set(order.slice(0, moved).map((x) => x.key));
  const counts = groups.map((g, gi) => g.filter((_, ii) => !gone.has(`${gi}:${ii}`)).length).filter((n) => n > 0);
  let h = 0;
  counts.forEach((n, i) => { h += (i > 0 ? m.groupGap : 0) + m.header + n * m.item + (n - 1) * m.gap; });
  if (moved > 0) h += m.groupGap + m.item;
  return h + 12; // nav bottom padding + breathing room
}

/**
 * Roomiest layout that fits: comfortable → compact → move low-priority pages
 * into "More" one by one → (last resort) internal scrolling. Pages are never
 * hidden without the More menu, and priority-0 pages never move.
 */
export function pickNavLevel(groups: number[][], available: number, pref: SidebarDensity): NavLevel {
  const movable = groups.flat().filter((p) => p > 0).length;
  const tries: NavLevel[] = [];
  if (pref !== "compact") tries.push({ density: "comfortable", moved: 0, scroll: false });
  if (pref !== "comfortable") tries.push({ density: "compact", moved: 0, scroll: false });
  const base = pref === "comfortable" ? "comfortable" : "compact";
  for (let k = 1; k <= movable; k++) tries.push({ density: base, moved: k, scroll: false });
  for (const t of tries) if (navHeight(groups, t.density, t.moved) <= available) return t;
  return { density: base, moved: movable, scroll: true };
}
