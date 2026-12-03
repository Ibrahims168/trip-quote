import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * AES-256-GCM encryption for workspace AI keys stored in the database.
 *
 * The encryption key comes from AI_ENCRYPTION_KEY (32 bytes, hex or base64)
 * or, when that isn't set, is derived with HKDF from the Supabase service-role
 * key — which already never leaves the server. Ciphertext format:
 * `v1.<iv>.<tag>.<data>` (base64url).
 */
function key(): Buffer {
  const explicit = process.env.AI_ENCRYPTION_KEY?.trim();
  if (explicit) {
    const buf = /^[0-9a-f]{64}$/i.test(explicit) ? Buffer.from(explicit, "hex") : Buffer.from(explicit, "base64");
    if (buf.length !== 32) throw new Error("AI_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64).");
    return buf;
  }
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("Set AI_ENCRYPTION_KEY or SUPABASE_SERVICE_ROLE_KEY to store AI keys.");
  return Buffer.from(hkdfSync("sha256", base, "tripquote-ai", "workspace-ai-keys-v1", 32));
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Returns null when the value can't be decrypted (tampered, or the server key changed). */
export function decryptSecret(token: string): string | null {
  try {
    const [v, iv, tag, data] = token.split(".");
    if (v !== "v1" || !iv || !tag || !data) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** "…a1b2" — enough to recognise a key without revealing it. */
export const keyHint = (k: string) => `…${k.trim().slice(-4)}`;
