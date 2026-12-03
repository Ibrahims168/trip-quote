import "server-only";

export type ErrorCode = "auth" | "config" | "consent" | "rate_limit" | "provider" | "network" | "not_found";

/** An integration failure with a user-safe message and retry guidance. */
export class IntegrationError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly status?: number;
  constructor(message: string, code: ErrorCode, opts: { retryable?: boolean; status?: number } = {}) {
    super(message);
    this.name = "IntegrationError";
    this.code = code;
    this.retryable = opts.retryable ?? (code === "network" || code === "rate_limit");
    this.status = opts.status;
  }
}

export const asIntegrationError = (e: unknown): IntegrationError =>
  e instanceof IntegrationError ? e : new IntegrationError(e instanceof Error && e.name === "AbortError" ? "The service took too long to respond." : "Couldn't reach the service.", "network");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pulls a readable message out of common provider error shapes, trimmed and without secrets. */
function providerMessage(body: unknown, fallback: string): string {
  const b = body as Record<string, unknown> | null;
  const pick = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
  const err = b && typeof b === "object" ? (b.error as Record<string, unknown> | string | undefined) : undefined;
  const msg =
    (typeof err === "object" && err ? pick(err.message) ?? pick(err.error_user_msg) : null) ??
    pick(b?.error_description) ?? pick(b?.description) ?? pick(b?.message) ?? (typeof err === "string" ? err : null) ?? fallback;
  return msg.replace(/(Bearer\s+)\S+/gi, "$1[redacted]").replace(/\b(sk|rk)_(live|test)_\w+/g, "[key]").slice(0, 300);
}

export interface RequestOptions extends Omit<RequestInit, "signal"> {
  /** Per-attempt timeout. */
  timeoutMs?: number;
  /** Extra attempts for network errors, 429 and 5xx. */
  retries?: number;
  /** Shown in errors, e.g. "Google Calendar". */
  service: string;
  /** Return the raw Response instead of parsing JSON (for images). */
  raw?: boolean;
}

/**
 * fetch with a timeout, bounded retries (exponential backoff with jitter,
 * honouring Retry-After up to 5 s) and error classification.
 * Redirects are not followed, so a webhook URL can't bounce us elsewhere.
 */
export async function request<T = unknown>(url: string, opts: RequestOptions): Promise<T> {
  const { timeoutMs = 10_000, retries = 2, service, raw, ...init } = opts;
  let lastErr: IntegrationError | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wait = lastErr?.code === "rate_limit" && (lastErr as IntegrationError & { retryAfter?: number }).retryAfter
        ? (lastErr as IntegrationError & { retryAfter?: number }).retryAfter!
        : 400 * 3 ** (attempt - 1) + Math.random() * 200;
      await sleep(Math.min(wait, 5_000));
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(url, { ...init, redirect: "manual", signal: ctrl.signal, cache: "no-store" });
    } catch (e) {
      clearTimeout(timer);
      lastErr = asIntegrationError(e);
      lastErr = new IntegrationError(`${service}: ${lastErr.message}`, "network");
      continue;
    }
    clearTimeout(timer);

    if (res.ok) {
      if (raw) return res as unknown as T;
      const text = await res.text();
      if (!text) return {} as T;
      try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
    }

    let body: unknown = null;
    try { const t = await res.text(); body = t ? JSON.parse(t) : null; } catch { /* non-JSON error */ }
    const msg = providerMessage(body, res.statusText || `HTTP ${res.status}`);

    if (res.status === 429) {
      const ra = Number(res.headers.get("retry-after"));
      lastErr = Object.assign(new IntegrationError(`${service} is rate-limiting requests. Try again shortly.`, "rate_limit", { status: 429 }), { retryAfter: Number.isFinite(ra) && ra > 0 ? ra * 1000 : undefined });
      continue;
    }
    if (res.status >= 500) {
      lastErr = new IntegrationError(`${service} is having trouble (${res.status}). We'll retry.`, "network", { status: res.status });
      continue;
    }
    if (res.status >= 300 && res.status < 400) throw new IntegrationError(`${service} redirected the request, which isn't allowed.`, "config", { status: res.status });
    if (res.status === 401) throw new IntegrationError(`${service} rejected the credentials: ${msg}`, "auth", { status: 401 });
    if (res.status === 403) throw new IntegrationError(`${service} denied permission: ${msg}`, "auth", { status: 403 });
    if (res.status === 404) throw new IntegrationError(`${service}: not found. ${msg}`, "not_found", { status: 404 });
    throw new IntegrationError(`${service}: ${msg}`, "provider", { status: res.status });
  }
  throw lastErr ?? new IntegrationError(`${service}: request failed.`, "network");
}

export const form = (data: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(data)) if (v !== undefined && v !== null) p.append(k, String(v));
  return p;
};
