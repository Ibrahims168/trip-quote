import "server-only";
import { createHash } from "node:crypto";
import { log } from "@/lib/logger";
import { clientIp } from "@/lib/rate-limit";

export type SecurityEvent =
  | "auth.login_succeeded"
  | "auth.login_failed"
  | "auth.login_rate_limited"
  | "auth.signup"
  | "auth.password_reset_requested"
  | "auth.password_changed"
  | "auth.signed_out"
  | "auth.mfa_enrolled"
  | "auth.mfa_removed"
  | "auth.mfa_failed"
  | "account.deleted"
  | "billing.plan_changed"
  | "admin.agency_suspended"
  | "admin.plan_set"
  | "access.denied";

/** Stable pseudonym for an email so events can be correlated without storing the address. */
export const emailRef = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 16);

/**
 * Security activity log. Written as structured, redacted JSON lines tagged
 * `security: true` so a log drain can alert on spikes (e.g. failed logins).
 * Contains ids and pseudonyms only — never passwords, tokens or raw emails.
 */
export async function securityEvent(event: SecurityEvent, data: Record<string, unknown> = {}) {
  let ip = "unknown";
  try {
    ip = await clientIp();
  } catch {
    /* outside a request */
  }
  // Truncate IPv4 to /24 and IPv6 to /48 — enough for abuse analysis, less personal.
  const ipRef = ip.includes(":") ? ip.split(":").slice(0, 3).join(":") + "::" : ip.split(".").slice(0, 3).join(".") + ".0";
  const level = /failed|denied|rate_limited/.test(event) ? "warn" : "info";
  log[level](event, { security: true, ip: ipRef, ...data });
}
