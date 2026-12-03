import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/utils";
import { safeEqual } from "@/lib/http";
import type { IntegrationDef, IntegrationId, OAuthProvider } from "../catalog";
import { getIntegration } from "../catalog";
import { recordFailure, writeSecrets, type ConnectionRow } from "./connections";
import { form, IntegrationError, request } from "./http";
import { sign } from "./vault";
import { readSecrets } from "./connections";

/**
 * OAuth 2.0 authorization-code flow with PKCE (RFC 7636) and a signed,
 * expiring state bound to the workspace, the user and a browser cookie.
 */
interface ProviderConfig {
  name: string;
  authUrl: string;
  tokenUrl: string;
  clientId?: string;
  clientSecret?: string;
  extraAuthParams: Record<string, string>;
  revokeUrl?: string;
  profile: (token: string) => Promise<string | null>;
}

function provider(p: OAuthProvider): ProviderConfig {
  if (p === "google") {
    return {
      name: "Google",
      authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
      clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      // offline + consent → a refresh token every time, scoped to this integration.
      extraAuthParams: { access_type: "offline", prompt: "consent", include_granted_scopes: "false" },
      revokeUrl: "https://oauth2.googleapis.com/revoke",
      profile: async (token) => {
        const me = await request<{ email?: string; name?: string }>("https://openidconnect.googleapis.com/v1/userinfo", { service: "Google", headers: { Authorization: `Bearer ${token}` } });
        return me.email ?? me.name ?? null;
      },
    };
  }
  const tenant = (process.env.MICROSOFT_OAUTH_TENANT || "common").replace(/[^a-z0-9.-]/gi, "");
  return {
    name: "Microsoft",
    authUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    clientId: process.env.MICROSOFT_OAUTH_CLIENT_ID,
    clientSecret: process.env.MICROSOFT_OAUTH_CLIENT_SECRET,
    extraAuthParams: { prompt: "select_account", response_mode: "query" },
    profile: async (token) => {
      const me = await request<{ mail?: string; userPrincipalName?: string; displayName?: string }>("https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName", { service: "Microsoft", headers: { Authorization: `Bearer ${token}` } });
      return me.mail ?? me.userPrincipalName ?? me.displayName ?? null;
    },
  };
}

/** True when the platform operator has registered the OAuth app. Never exposes values. */
export const operatorReady = (p: OAuthProvider) => {
  const c = provider(p);
  return Boolean(c.clientId && c.clientSecret);
};

export const redirectUri = (p: OAuthProvider) => appUrl(`/api/integrations/oauth/${p}/callback`);

// ── State ───────────────────────────────────────────────────────────
export interface OAuthState { a: string; u: string; i: IntegrationId; n: string; e: number }
export const OAUTH_COOKIE = "tq_oauth";

export function createState(s: Omit<OAuthState, "n" | "e">) {
  const state: OAuthState = { ...s, n: randomBytes(16).toString("base64url"), e: Date.now() + 10 * 60_000 };
  const body = Buffer.from(JSON.stringify(state)).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  return { state: `${body}.${sign("oauth-state", body)}`, nonce: state.n, verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function readState(raw: string | null): OAuthState | null {
  if (!raw) return null;
  const [body, mac] = raw.split(".");
  if (!body || !mac || !safeEqual(mac, sign("oauth-state", body))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as OAuthState;
    if (typeof s.e !== "number" || s.e < Date.now()) return null;
    if (!getIntegration(s.i)) return null;
    return s;
  } catch {
    return null;
  }
}

export function authorizationUrl(def: IntegrationDef, state: string, challenge: string) {
  if (def.connection.type !== "oauth") throw new IntegrationError("Not an OAuth integration.", "config");
  const c = provider(def.connection.provider);
  if (!c.clientId) throw new IntegrationError(`${c.name} sign-in isn't configured on this TripQuote installation.`, "config");
  const u = new URL(c.authUrl);
  u.search = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: redirectUri(def.connection.provider),
    response_type: "code",
    scope: def.connection.scopes.join(" "),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...c.extraAuthParams,
  }).toString();
  return u.toString();
}

// ── Tokens ──────────────────────────────────────────────────────────
export interface TokenSet { access_token: string; refresh_token?: string; expires_at: number; scope: string[] }

interface TokenResponse { access_token: string; refresh_token?: string; expires_in?: number; scope?: string; token_type?: string }

const toTokenSet = (t: TokenResponse, prev?: TokenSet): TokenSet => ({
  access_token: t.access_token,
  refresh_token: t.refresh_token ?? prev?.refresh_token,
  expires_at: Date.now() + Math.max(60, t.expires_in ?? 3600) * 1000,
  scope: t.scope ? t.scope.split(/\s+/).filter(Boolean) : prev?.scope ?? [],
});

export async function exchangeCode(def: IntegrationDef, code: string, verifier: string): Promise<{ tokens: TokenSet; label: string | null }> {
  if (def.connection.type !== "oauth") throw new IntegrationError("Not an OAuth integration.", "config");
  const c = provider(def.connection.provider);
  const t = await request<TokenResponse>(c.tokenUrl, {
    service: c.name,
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ grant_type: "authorization_code", code, redirect_uri: redirectUri(def.connection.provider), client_id: c.clientId, client_secret: c.clientSecret, code_verifier: verifier }),
    retries: 1,
  });
  if (!t.access_token) throw new IntegrationError(`${c.name} didn't return an access token.`, "provider");
  const tokens = toTokenSet(t);

  // Granular consent: the user may untick permissions. Never claim a connection we can't use.
  const needed = def.connection.scopes.filter((s) => !["openid", "email", "offline_access"].includes(s));
  const granted = new Set(tokens.scope.map((s) => s.toLowerCase()));
  const missing = needed.filter((s) => !granted.has(s.toLowerCase()) && !granted.has(`https://graph.microsoft.com/${s}`.toLowerCase()));
  if (tokens.scope.length && missing.length) {
    throw new IntegrationError(`Permission wasn't granted: ${missing.map((m) => def.scopeNotes?.[m] ?? m).join(", ")}. Connect again and allow every requested permission.`, "auth");
  }
  if (!tokens.refresh_token) throw new IntegrationError(`${c.name} didn't grant offline access, so the connection would stop working within an hour. Connect again and approve access.`, "auth");

  let label: string | null = null;
  try { label = await c.profile(tokens.access_token); } catch { /* label is cosmetic */ }
  return { tokens, label };
}

/** A valid access token for an OAuth connection, refreshing (and storing) it when needed. */
export async function accessToken(conn: ConnectionRow): Promise<string> {
  const def = getIntegration(conn.integration_id);
  if (!def || def.connection.type !== "oauth") throw new IntegrationError("Not an OAuth integration.", "config");
  if (conn.status === "expired") throw new IntegrationError(`${def.name} needs reconnecting.`, "auth");
  const secrets = await readSecrets<TokenSet>(conn);
  if (secrets.access_token && secrets.expires_at - 90_000 > Date.now()) return secrets.access_token;
  if (!secrets.refresh_token) throw new IntegrationError(`${def.name} needs reconnecting.`, "auth");

  const c = provider(def.connection.provider);
  try {
    const t = await request<TokenResponse>(c.tokenUrl, {
      service: c.name,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "refresh_token", refresh_token: secrets.refresh_token, client_id: c.clientId, client_secret: c.clientSecret }),
    });
    const next = toTokenSet(t, secrets);
    await writeSecrets(conn, next as unknown as Record<string, unknown>);
    return next.access_token;
  } catch (e) {
    const err = e instanceof IntegrationError ? e : new IntegrationError(`${def.name}: couldn't refresh access.`, "network");
    // invalid_grant = revoked or expired consent → the user has to reconnect.
    if (err.code === "provider" || err.code === "auth") {
      const expired = new IntegrationError(`${def.name} access was revoked or expired. Reconnect to keep it working.`, "auth");
      await recordFailure(conn, expired);
      throw expired;
    }
    throw err;
  }
}

/** Best-effort token revocation on disconnect (Google supports it; Microsoft doesn't). */
export async function revoke(conn: ConnectionRow) {
  const def = getIntegration(conn.integration_id);
  if (!def || def.connection.type !== "oauth") return;
  const c = provider(def.connection.provider);
  if (!c.revokeUrl) return;
  try {
    const s = await readSecrets<TokenSet>(conn);
    const token = s.refresh_token ?? s.access_token;
    if (token) await request(c.revokeUrl, { service: c.name, method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form({ token }), retries: 0, timeoutMs: 5000 });
  } catch { /* already revoked or unreachable: the stored tokens are deleted either way */ }
}
