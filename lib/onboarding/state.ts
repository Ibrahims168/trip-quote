/**
 * Onboarding & learning progress — pure and shared by the server (validation
 * and merging before saving) and the client (provider). Stored per user AND
 * per workspace (table user_onboarding, keyed by user_id + agency_id).
 *
 * Merging rule: two devices can save at different times, so a save never
 * "forgets" progress — completed tours, dismissed tips and viewed guides are
 * unioned. The one deliberate way to forget is a restart, which bumps
 * `epoch`; a save that was made before the restart (older epoch) is ignored.
 */

export type WizardStatus = "pending" | "in_progress" | "skipped" | "completed" | "not_needed";
export type TourStatus = "completed" | "dismissed";

export interface TourProgress { status: TourStatus; at: string; /** Step index reached when dismissed, to offer "resume". */ step?: number }

export interface OnboardingState {
  v: 1;
  /** Bumped by "Restart onboarding". Saves from an older epoch are discarded. */
  epoch: number;
  /** When this user first got onboarding state in this workspace. */
  startedAt: string | null;
  wizard: { status: WizardStatus; step: number; completed: string[]; at: string | null };
  tours: Record<string, TourProgress>;
  /** Contextual tips / feature intros / announcements the user dismissed. */
  tips: string[];
  /** Turns off automatic contextual tips (tours and the Learning Center still work). */
  tipsOff: boolean;
  /** Features opened at least once (e.g. "ai") — real activity, used by the checklist and first-visit tips. */
  seen: string[];
  /** Settings the user explicitly confirmed (e.g. preferred currency kept as USD). */
  confirmed: string[];
  checklist: { dismissed: boolean; minimized: boolean; completedAt: string | null };
  learn: { viewed: { slug: string; at: string }[]; completed: string[] };
  lastTutorial: { id: string; at: string } | null;
}

export const MAX_RECENT_GUIDES = 8;
const MAX_LIST = 120;

export function emptyState(): OnboardingState {
  return {
    v: 1, epoch: 0, startedAt: null,
    wizard: { status: "pending", step: 0, completed: [], at: null },
    tours: {}, tips: [], tipsOff: false, seen: [], confirmed: [],
    checklist: { dismissed: false, minimized: false, completedAt: null },
    learn: { viewed: [], completed: [] },
    lastTutorial: null,
  };
}

const ID = /^[a-z0-9][a-z0-9:_.-]{0,63}$/;
const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const isIso = (v: unknown): v is string => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(isId))].slice(0, MAX_LIST) : []);
const WIZARD: WizardStatus[] = ["pending", "in_progress", "skipped", "completed", "not_needed"];

/** Validates anything (DB JSON, localStorage, a client payload) into well-formed state. Unknown keys are dropped. */
export function normalizeState(raw: unknown): OnboardingState {
  const base = emptyState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  const w = (r.wizard && typeof r.wizard === "object" ? r.wizard : {}) as Record<string, unknown>;
  const c = (r.checklist && typeof r.checklist === "object" ? r.checklist : {}) as Record<string, unknown>;
  const l = (r.learn && typeof r.learn === "object" ? r.learn : {}) as Record<string, unknown>;

  const tours: Record<string, TourProgress> = {};
  if (r.tours && typeof r.tours === "object") {
    for (const [k, v] of Object.entries(r.tours as Record<string, unknown>).slice(0, MAX_LIST)) {
      if (!isId(k) || !v || typeof v !== "object") continue;
      const t = v as Record<string, unknown>;
      if ((t.status !== "completed" && t.status !== "dismissed") || !isIso(t.at)) continue;
      tours[k] = { status: t.status, at: t.at, ...(typeof t.step === "number" && t.step >= 0 && t.step < 100 ? { step: Math.floor(t.step) } : {}) };
    }
  }

  const viewed: { slug: string; at: string }[] = [];
  if (Array.isArray(l.viewed)) {
    for (const v of l.viewed) {
      if (!v || typeof v !== "object") continue;
      const e = v as Record<string, unknown>;
      if (isId(e.slug) && isIso(e.at) && !viewed.some((x) => x.slug === e.slug)) viewed.push({ slug: e.slug, at: e.at });
    }
  }

  const lt = r.lastTutorial as Record<string, unknown> | null | undefined;
  return {
    v: 1,
    epoch: typeof r.epoch === "number" && Number.isFinite(r.epoch) && r.epoch >= 0 ? Math.floor(r.epoch) : 0,
    startedAt: isIso(r.startedAt) ? r.startedAt : null,
    wizard: {
      status: WIZARD.includes(w.status as WizardStatus) ? (w.status as WizardStatus) : "pending",
      step: typeof w.step === "number" && w.step >= 0 && w.step < 20 ? Math.floor(w.step) : 0,
      completed: ids(w.completed),
      at: isIso(w.at) ? w.at : null,
    },
    tours,
    tips: ids(r.tips),
    tipsOff: r.tipsOff === true,
    seen: ids(r.seen),
    confirmed: ids(r.confirmed),
    checklist: { dismissed: c.dismissed === true, minimized: c.minimized === true, completedAt: isIso(c.completedAt) ? c.completedAt : null },
    learn: { viewed: viewed.sort((a, b) => b.at.localeCompare(a.at)).slice(0, MAX_RECENT_GUIDES), completed: ids(l.completed) },
    lastTutorial: lt && isId(lt.id) && isIso(lt.at) ? { id: lt.id, at: lt.at } : null,
  };
}

const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a >= b ? a : b);
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])].slice(0, MAX_LIST);
const WIZARD_RANK: Record<WizardStatus, number> = { pending: 0, in_progress: 1, skipped: 2, not_needed: 3, completed: 4 };

/**
 * Combines the stored state with an incoming save. Progress only ever grows
 * within an epoch; a newer epoch (a restart) wins outright.
 */
export function mergeStates(stored: OnboardingState, incoming: OnboardingState): OnboardingState {
  if (incoming.epoch < stored.epoch) return stored;
  if (incoming.epoch > stored.epoch) return incoming;

  const tours: Record<string, TourProgress> = { ...stored.tours };
  for (const [id, t] of Object.entries(incoming.tours)) {
    const cur = tours[id];
    // "completed" beats "dismissed"; otherwise the most recent entry wins.
    if (!cur || (t.status === "completed" && cur.status !== "completed") || (t.status === cur.status && t.at > cur.at)) tours[id] = t;
  }

  const viewed = [...incoming.learn.viewed, ...stored.learn.viewed]
    .sort((a, b) => b.at.localeCompare(a.at))
    .filter((v, i, all) => all.findIndex((x) => x.slug === v.slug) === i)
    .slice(0, MAX_RECENT_GUIDES);

  // The wizard moves forward, except that resuming a skipped wizard (in_progress, newer) is allowed.
  const resumed = stored.wizard.status === "skipped" && incoming.wizard.status === "in_progress" && (incoming.wizard.at ?? "") > (stored.wizard.at ?? "");
  const wizardIn = resumed || WIZARD_RANK[incoming.wizard.status] >= WIZARD_RANK[stored.wizard.status] ? incoming.wizard : stored.wizard;

  const newerChecklist = (incoming.checklist.completedAt ?? "") >= (stored.checklist.completedAt ?? "");
  const lastTutorial = !incoming.lastTutorial ? stored.lastTutorial : !stored.lastTutorial ? incoming.lastTutorial : incoming.lastTutorial.at >= stored.lastTutorial.at ? incoming.lastTutorial : stored.lastTutorial;

  return {
    v: 1,
    epoch: stored.epoch,
    startedAt: stored.startedAt ?? incoming.startedAt,
    wizard: { ...wizardIn, completed: union(stored.wizard.completed, incoming.wizard.completed) },
    tours,
    tips: union(stored.tips, incoming.tips),
    // Preferences (not progress): the incoming device's choice is the latest one.
    tipsOff: incoming.tipsOff,
    seen: union(stored.seen, incoming.seen),
    confirmed: union(stored.confirmed, incoming.confirmed),
    checklist: {
      dismissed: incoming.checklist.dismissed,
      minimized: incoming.checklist.minimized,
      completedAt: newerChecklist ? later(stored.checklist.completedAt, incoming.checklist.completedAt) : stored.checklist.completedAt,
    },
    learn: { viewed, completed: union(stored.learn.completed, incoming.learn.completed) },
    lastTutorial,
  };
}

export type ResetScope = "all" | "wizard" | "tours" | "tips" | "checklist";

/** What "Restart onboarding" (and the narrower resets) leave behind. Facts about real usage (`seen`, `confirmed`) are kept. */
export function resetState(s: OnboardingState, scope: ResetScope, now: string): OnboardingState {
  const next: OnboardingState = { ...s, epoch: s.epoch + 1 };
  if (scope === "all" || scope === "wizard") next.wizard = { status: "pending", step: 0, completed: [], at: now };
  if (scope === "all" || scope === "tours") { next.tours = {}; next.lastTutorial = null; }
  if (scope === "all" || scope === "tips") { next.tips = []; next.tipsOff = false; }
  if (scope === "all" || scope === "checklist") next.checklist = { dismissed: false, minimized: false, completedAt: null };
  if (scope === "all") next.learn = { viewed: s.learn.viewed, completed: [] };
  return next;
}

/** Per-device fallback key (used until the onboarding migration is applied, and as an offline cache). */
export const onboardingKey = (userId: string, agencyId: string) => `tq-onboarding:${agencyId}:${userId}`;

/**
 * Whether this person should get the full first-run experience. Existing users
 * (a workspace that already has quotations, or an account older than two
 * weeks) are never pushed through the wizard — it stays available from Help.
 */
export function isNewcomer(input: { hasSavedState: boolean; quotes: number; joinedAt: string | null; now: Date }): boolean {
  if (input.hasSavedState) return false;
  if (input.quotes > 0) return false;
  if (!input.joinedAt) return true;
  return input.now.getTime() - Date.parse(input.joinedAt) < 14 * 86_400_000;
}
