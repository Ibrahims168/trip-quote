import { NextResponse, type NextRequest } from "next/server";
import { getAgencyContext } from "@/lib/auth";
import { safeEqual } from "@/lib/http";
import { getIntegration } from "@/lib/integrations/catalog";
import { logActivity, saveConnection } from "@/lib/integrations/server/connections";
import { asIntegrationError } from "@/lib/integrations/server/http";
import { exchangeCode, OAUTH_COOKIE, readState } from "@/lib/integrations/server/oauth";
import { securityEvent } from "@/lib/audit";
import { appUrl } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * OAuth redirect target. Accepts the code only if the signed state is
 * valid and unexpired, matches the browser's cookie nonce, and belongs to
 * the same signed-in user and workspace that started the flow.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const url = new URL(req.url);
  const state = readState(url.searchParams.get("state"));
  const id = state?.i ?? "";
  const done = (q: string) => {
    const res = NextResponse.redirect(appUrl(`/dashboard/extensions?i=${encodeURIComponent(id)}&${q}`));
    res.cookies.set(OAUTH_COOKIE, "", { path: "/api/integrations/oauth", maxAge: 0 });
    return res;
  };
  const fail = (msg: string) => done(`oauth_error=${encodeURIComponent(msg.slice(0, 200))}`);

  if (!state) return fail("The sign-in link expired or was invalid. Please try connecting again.");
  const def = getIntegration(state.i);
  if (!def || def.connection.type !== "oauth" || def.connection.provider !== provider) return fail("Unknown integration.");

  const providerError = url.searchParams.get("error");
  if (providerError) return fail(providerError === "access_denied" ? "You cancelled the connection. Nothing was saved." : `The provider returned an error (${providerError.slice(0, 60)}).`);

  const [nonce, verifier] = (req.cookies.get(OAUTH_COOKIE)?.value ?? "").split(".");
  if (!nonce || !verifier || !safeEqual(nonce, state.n)) {
    await securityEvent("access.denied", { area: "oauth_callback", reason: "nonce_mismatch", integration: def.id });
    return fail("This sign-in didn't start in this browser. Please try connecting again.");
  }

  const ctx = await getAgencyContext();
  if (!ctx || ctx.userId !== state.u || ctx.agency.id !== state.a || (ctx.role !== "owner" && ctx.role !== "admin")) {
    await securityEvent("access.denied", { area: "oauth_callback", reason: "session_mismatch", integration: def.id });
    return fail("Please sign in with the account that started the connection.");
  }

  const code = url.searchParams.get("code");
  if (!code || code.length > 2048) return fail("No authorization code was returned.");

  try {
    const { tokens, label } = await exchangeCode(def, code, verifier);
    const conn = await saveConnection({
      agencyId: ctx.agency.id, integrationId: def.id, userId: ctx.userId, label,
      scopes: tokens.scope.length ? tokens.scope : def.connection.scopes, secrets: tokens as unknown as Record<string, unknown>,
    });
    await logActivity({ agencyId: ctx.agency.id, kind: "connect", integrationId: def.id, connectionId: conn.id, actorId: ctx.userId, message: `Connected ${def.name}${label ? ` as ${label}` : ""}` });
    return done("connected=1");
  } catch (e) {
    const err = asIntegrationError(e);
    await logActivity({ agencyId: ctx.agency.id, kind: "error", level: "error", integrationId: def.id, actorId: ctx.userId, message: `Couldn't connect ${def.name}: ${err.message}` });
    return fail(err.message);
  }
}
