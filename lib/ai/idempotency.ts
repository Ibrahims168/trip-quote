import "server-only";

/**
 * One AI request = one credit, even when the browser sends it twice (a double
 * click, a retry after the connection dropped while the answer was on its way).
 * Requests carrying the same Idempotency-Key from the same user share one
 * provider call: a second copy waits for the first, and a repeat within
 * 10 minutes gets the stored answer without calling the model again.
 * In-memory per server instance — a best-effort guard, not a ledger.
 */
const TTL = 10 * 60_000;
const MAX = 300;
type Entry = { at: number; value: Promise<unknown> };
const store = new Map<string, Entry>();

export const IDEMPOTENCY_HEADER = "idempotency-key";
const VALID = /^[A-Za-z0-9_-]{8,80}$/;

export function idempotencyKey(req: Request, userId: string): string | null {
  const k = req.headers.get(IDEMPOTENCY_HEADER);
  return k && VALID.test(k) ? `${userId}:${k}` : null;
}

/** A finished, successful answer stored for this key (waits if the first copy is still running). */
export async function peek<T>(key: string | null): Promise<T | null> {
  if (!key) return null;
  const hit = store.get(key);
  if (!hit || Date.now() - hit.at > TTL) return null;
  try { return (await hit.value) as T; } catch { return null; }
}

/**
 * Runs `fn` once per key. Returns `replayed: true` when the value came from an
 * earlier (or concurrent) call. Failures are not kept, so a retry after an error runs again.
 */
export async function once<T>(key: string | null, fn: () => Promise<T>): Promise<{ value: T; replayed: boolean }> {
  if (!key) return { value: await fn(), replayed: false };
  const now = Date.now();
  for (const [k, e] of store) if (now - e.at > TTL) store.delete(k);
  const hit = store.get(key);
  if (hit) return { value: (await hit.value) as T, replayed: true };
  const value = fn();
  store.set(key, { at: now, value });
  while (store.size > MAX) store.delete(store.keys().next().value as string);
  try {
    return { value: await value, replayed: false };
  } catch (e) {
    store.delete(key);
    throw e;
  }
}
