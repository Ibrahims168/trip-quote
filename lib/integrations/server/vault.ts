import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";

/**
 * Encryption for integration credentials and OAuth tokens.
 *
 * AES-256-GCM with a per-record random IV. The ciphertext is bound to the
 * workspace and connection through GCM's additional authenticated data, so a
 * value copied into another workspace's row fails to decrypt.
 *
 * Key: INTEGRATIONS_ENCRYPTION_KEY (32 bytes, hex or base64), or derived with
 * HKDF from the Supabase service-role key, which never leaves the server.
 * Format: `v1.<iv>.<tag>.<data>` (base64url).
 */
function masterKey(): Buffer {
  const explicit = process.env.INTEGRATIONS_ENCRYPTION_KEY?.trim();
  if (explicit) {
    const buf = /^[0-9a-f]{64}$/i.test(explicit) ? Buffer.from(explicit, "hex") : Buffer.from(explicit, "base64");
    if (buf.length !== 32) throw new Error("INTEGRATIONS_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64).");
    return buf;
  }
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("Set INTEGRATIONS_ENCRYPTION_KEY or SUPABASE_SERVICE_ROLE_KEY to store integration credentials.");
  return Buffer.from(hkdfSync("sha256", base, "tripquote-integrations", "integration-secrets-v1", 32));
}

/** Purpose-specific sub-key (OAuth state signing, Telegram invite links…). */
export function subKey(purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", masterKey(), "tripquote-integrations-sub", purpose, 32));
}

const aad = (agencyId: string, connectionId: string) => Buffer.from(`${agencyId}:${connectionId}`, "utf8");

export function sealSecret(value: Record<string, unknown>, agencyId: string, connectionId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  cipher.setAAD(aad(agencyId, connectionId));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Returns null when the value can't be decrypted (tampered, wrong workspace, or the key changed). */
export function openSecret<T = Record<string, unknown>>(token: string, agencyId: string, connectionId: string): T | null {
  try {
    const [v, iv, tag, data] = token.split(".");
    if (v !== "v1" || !iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(iv, "base64url"));
    decipher.setAAD(aad(agencyId, connectionId));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const json = Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as T) : null;
  } catch {
    return null;
  }
}

/** HMAC-SHA256 hex digest with a purpose-specific key. */
export const sign = (purpose: string, data: string) => createHmac("sha256", subKey(purpose)).update(data).digest("hex");

/** URL-safe random token. */
export const randomToken = (bytes = 24) => randomBytes(bytes).toString("base64url");

/** "…a1b2": enough to recognise a credential without revealing it. */
export const hint = (v: string) => (v.length > 8 ? `…${v.trim().slice(-4)}` : "…");
