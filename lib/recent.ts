/** Recently opened records (per device), shown in the command menu. */
export interface RecentRecord { type: "quote" | "customer"; id: string; title: string; subtitle: string; href: string }
const KEY = "tq-recent";

export function rememberRecent(r: RecentRecord) {
  try {
    const list: RecentRecord[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    const next = [r, ...list.filter((x) => !(x.type === r.type && x.id === r.id))].slice(0, 8);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}

export function readRecent(): RecentRecord[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as RecentRecord[]; } catch { return []; }
}
