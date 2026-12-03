import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Parse a JSON request body with a hard size cap, so oversized payloads are
 * rejected before validation (protects memory on public endpoints).
 * Returns null for missing, oversized or malformed bodies.
 */
export async function readJson(req: Request, maxBytes = 32_000): Promise<unknown | null> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/**
 * Defense-in-depth CSRF check for cookie-authenticated API routes: browsers
 * always send Origin on cross-site POSTs, so reject any that isn't ours.
 * (Server Actions get the same protection from Next.js automatically.)
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin GETs / non-browser clients carry no cookies cross-site
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Constant-time string comparison for shared secrets (cron, webhooks). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
