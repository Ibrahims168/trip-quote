/**
 * Home page preferences — pure and shared by the server (validation before
 * saving) and the client (customize panel). Deliberately small: Home is a
 * calm starting point, not a second configurable dashboard.
 */

export type ShortcutId = "create" | "smart_import" | "package" | "customer" | "ai" | "import_doc" | "calendar" | "template" | "extensions";
export const SHORTCUT_IDS: ShortcutId[] = ["create", "smart_import", "package", "customer", "ai", "import_doc", "calendar", "template", "extensions"];
export const DEFAULT_SHORTCUTS: ShortcutId[] = ["create", "smart_import", "package", "customer"];
export const MAX_SHORTCUTS = 6;

/** Optional sections the user can hide. The greeting and command center are always shown. */
export type HomeSectionId = "shortcuts" | "continue" | "agenda" | "glance" | "onboarding";
export const HOME_SECTIONS: Record<HomeSectionId, { title: string; description: string }> = {
  shortcuts: { title: "Quick actions", description: "Your pinned shortcuts" },
  continue: { title: "Recent work", description: "Drafts, recent quotations, packages and customers" },
  agenda: { title: "This week", description: "Departures, expiries and follow-ups for the next 7 days" },
  glance: { title: "Reminders", description: "Change requests, acceptances and overdue follow-ups" },
  onboarding: { title: "Getting started", description: "Setup checklist for new workspaces" },
};
export const HOME_SECTION_IDS = Object.keys(HOME_SECTIONS) as HomeSectionId[];

export type Landing = "home" | "overview";
export const LANDING_PATH: Record<Landing, string> = { home: "/dashboard/home", overview: "/dashboard" };
/** Cookie mirror of the landing choice, so the post-login redirect works before the preferences migration is applied. */
export const LANDING_COOKIE = "tq-landing";

export interface HomePrefs {
  v: 1;
  shortcuts: ShortcutId[];
  hidden: HomeSectionId[];
  density: "comfortable" | "compact";
  landing: Landing;
  onboardingDismissed: boolean;
}

export const DEFAULT_HOME_PREFS: HomePrefs = { v: 1, shortcuts: [...DEFAULT_SHORTCUTS], hidden: [], density: "comfortable", landing: "home", onboardingDismissed: false };

export const isShortcut = (v: unknown): v is ShortcutId => typeof v === "string" && (SHORTCUT_IDS as string[]).includes(v);
const isSection = (v: unknown): v is HomeSectionId => typeof v === "string" && v in HOME_SECTIONS;
export const isLanding = (v: unknown): v is Landing => v === "home" || v === "overview";

/** Validates anything (DB JSON, localStorage, a form) into well-formed prefs. Unknown keys are dropped. */
export function normalizeHomePrefs(raw: unknown): HomePrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_HOME_PREFS, shortcuts: [...DEFAULT_SHORTCUTS] };
  const r = raw as Record<string, unknown>;
  const shortcuts = Array.isArray(r.shortcuts) ? [...new Set(r.shortcuts.filter(isShortcut))].slice(0, MAX_SHORTCUTS) : [...DEFAULT_SHORTCUTS];
  const hidden = Array.isArray(r.hidden) ? [...new Set(r.hidden.filter(isSection))] : [];
  return {
    v: 1,
    shortcuts,
    hidden,
    density: r.density === "compact" ? "compact" : "comfortable",
    landing: isLanding(r.landing) ? r.landing : "home",
    onboardingDismissed: r.onboardingDismissed === true,
  };
}

/**
 * Home prefs are stored per user *and* per workspace: the DB column holds
 * `{ [agencyId]: HomePrefs }`, so joining another workspace starts fresh.
 */
export function pickWorkspacePrefs(column: unknown, agencyId: string): HomePrefs | null {
  if (!column || typeof column !== "object") return null;
  const entry = (column as Record<string, unknown>)[agencyId];
  return entry && typeof entry === "object" ? normalizeHomePrefs(entry) : null;
}

export function mergeWorkspacePrefs(column: unknown, agencyId: string, prefs: HomePrefs): Record<string, HomePrefs> {
  const base: Record<string, HomePrefs> = {};
  if (column && typeof column === "object") {
    // Keep at most a handful of other workspaces; normalize them so junk never grows the row.
    for (const [k, v] of Object.entries(column as Record<string, unknown>).slice(0, 20)) if (k !== agencyId && /^[0-9a-f-]{36}$/i.test(k)) base[k] = normalizeHomePrefs(v);
  }
  base[agencyId] = normalizeHomePrefs(prefs);
  return base;
}

export const homePrefsKey = (agencyId: string) => `tq-home-prefs:${agencyId}`;

/** Cookie holding the viewer's IANA timezone, so the server can greet in local time. */
export const TZ_COOKIE = "tq-tz";

/** Hour of day in a timezone, or null for an unknown zone. */
export function hourIn(tz: string | undefined, now = new Date()): number | null {
  if (!tz || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(tz)) return null;
  try { return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now)); } catch { return null; }
}

/** Today's date (YYYY-MM-DD) in a timezone; UTC when the zone is unknown. */
export function todayIn(tz: string | undefined, now = new Date()): string {
  if (tz && hourIn(tz, now) !== null) {
    try { return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: tz }).format(now); } catch { /* fall through */ }
  }
  return now.toISOString().slice(0, 10);
}

/** Time-of-day greeting in the viewer's local time. */
export function greetingFor(hour: number): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
