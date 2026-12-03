import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "@/lib/rate-limit";
import { db } from "./connections";
import { limitsFor } from "./policy";

/**
 * Developer API keys: `tq_live_` + 32 base62 characters. Only a SHA-256
 * hash is stored (keys are high-entropy, so a fast hash is appropriate);
 * the full key is shown once at creation.
 */
export const API_SCOPES = ["quotes:read", "customers:read", "customers:write"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export function generateKey() {
  const bytes = randomBytes(32);
  const body = [...bytes].map((b) => B62[b % 62]).join("");
  const key = `tq_live_${body}`;
  return { key, prefix: `tq_live_${body.slice(0, 6)}`, hash: hashKey(key) };
}
export const hashKey = (key: string) => createHash("sha256").update(key, "utf8").digest("hex");

export interface ApiCaller { keyId: string; agencyId: string; scopes: ApiScope[] }

export type AuthResult = { ok: true; caller: ApiCaller } | { ok: false; status: number; error: string; headers?: Record<string, string> };

/** Authenticates a Developer API request and applies rate limits. */
export async function authenticate(req: Request, scope: ApiScope): Promise<AuthResult> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!rateLimit(`api-ip:${ip}`, 300, 60_000).ok) return { ok: false, status: 429, error: "Too many requests.", headers: { "Retry-After": "60" } };

  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(tq_live_[A-Za-z0-9]{32})$/.exec(h.trim());
  if (!m) return { ok: false, status: 401, error: "Missing or malformed API key. Send `Authorization: Bearer tq_live_…`." };

  const { data: key } = await db().from("api_keys").select("id, agency_id, scopes, expires_at, revoked_at, last_used_at").eq("key_hash", hashKey(m[1]!)).maybeSingle();
  if (!key || key.revoked_at || (key.expires_at && new Date(key.expires_at as string) < new Date())) return { ok: false, status: 401, error: "Invalid, revoked or expired API key." };

  const rl = rateLimit(`api-key:${key.id}`, 120, 60_000);
  if (!rl.ok) return { ok: false, status: 429, error: "Rate limit exceeded (120 requests per minute per key).", headers: { "Retry-After": "60" } };

  const { data: agency } = await db().from("agencies").select("plan, suspended").eq("id", key.agency_id).maybeSingle();
  if (!agency || agency.suspended) return { ok: false, status: 403, error: "This workspace is unavailable." };
  if (!(await limitsFor(agency.plan as string)).developerApi) return { ok: false, status: 403, error: "The Developer API isn't included in this workspace's plan." };

  const scopes = (key.scopes as ApiScope[]) ?? [];
  if (!scopes.includes(scope)) return { ok: false, status: 403, error: `This key doesn't have the ${scope} scope.` };

  // Throttled last-used stamp (at most once a minute).
  if (!key.last_used_at || Date.now() - new Date(key.last_used_at as string).getTime() > 60_000) {
    await db().from("api_keys").update({ last_used_at: new Date().toISOString() }).eq("id", key.id);
  }
  return { ok: true, caller: { keyId: key.id as string, agencyId: key.agency_id as string, scopes } };
}
