/**
 * Local safety net for unsaved editor work. Drafts live in this browser
 * only (localStorage), are written while there are unsaved changes and are
 * removed as soon as the server confirms the save.
 *
 * Never store anything here that the signed-in agent couldn't already see.
 */
export interface StoredDraft<T> {
  v: 1;
  savedAt: number;
  /** Content revision the draft was based on (null = unknown / new). */
  baseRevision: number | null;
  state: T;
}

const PREFIX = "tq-draft:";
const MAX_AGE = 14 * 86_400_000; // drafts older than two weeks are discarded

export const draftKey = (id: string | undefined | null) => `${PREFIX}${id ?? "new"}`;

export function readDraft<T>(key: string): StoredDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const d = JSON.parse(raw) as StoredDraft<T>;
    if (d?.v !== 1 || typeof d.savedAt !== "number" || !d.state) return null;
    if (Date.now() - d.savedAt > MAX_AGE) {
      window.localStorage.removeItem(key);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, state: T, baseRevision: number | null) {
  try {
    const d: StoredDraft<T> = { v: 1, savedAt: Date.now(), baseRevision, state };
    window.localStorage.setItem(key, JSON.stringify(d));
  } catch {
    // Storage full or disabled (private mode) — the server save still works.
  }
}

export function clearDraft(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Remove expired drafts so storage never grows unbounded. */
export function pruneDrafts() {
  try {
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k?.startsWith(PREFIX)) readDraft(k);
    }
  } catch {
    /* ignore */
  }
}
