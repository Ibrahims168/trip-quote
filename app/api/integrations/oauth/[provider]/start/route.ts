import { NextResponse } from "next/server";
import { getAgencyContext } from "@/lib/auth";
import { getIntegration } from "@/lib/integrations/catalog";
import { integrationAccess } from "@/lib/integrations/policy";
import { authorizationUrl, createState, OAUTH_COOKIE, operatorReady } from "@/lib/integrations/server/oauth";
import { loadPolicy } from "@/lib/integrations/server/policy";
import { rateLimit } from "@/lib/rate-limit";
import { appUrl } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const back = (id: string, error: string) => NextResponse.redirect(appUrl(`/dashboard/extensions?i=${encodeURIComponent(id)}&oauth_error=${encodeURIComponent(error.slice(0, 200))}`));

/** Starts the OAuth consent flow for one integration. Owners and admins only. */
export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const id = new URL(req.url).searchParams.get("integration") ?? "";
  const def = getIntegration(id);
  if (!def || def.connection.type !== "oauth" || def.connection.provider !== provider) return NextResponse.json({ error: "Unknown integration." }, { status: 404 });

  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.redirect(appUrl(`/login?next=${encodeURIComponent(`/dashboard/extensions?i=${id}`)}`));
  if (ctx.role !== "owner" && ctx.role !== "admin") return back(id, "Only workspace owners and admins can connect integrations.");
  if (!rateLimit(`oauth-start:${ctx.userId}`, 10, 60_000).ok) return back(id, "Too many attempts. Wait a minute and try again.");
  if (integrationAccess(def, ctx.plan.id, await loadPolicy()) !== "available") return back(id, `${def.name} isn't available on your plan.`);
  if (!operatorReady(def.connection.provider)) return back(id, `${def.name} needs to be set up by the platform administrator first.`);

  const { state, nonce, verifier, challenge } = createState({ a: ctx.agency.id, u: ctx.userId, i: def.id });
  const res = NextResponse.redirect(authorizationUrl(def, state, challenge));
  res.cookies.set(OAUTH_COOKIE, `${nonce}.${verifier}`, {
    httpOnly: true, secure: appUrl().startsWith("https://"), sameSite: "lax", path: "/api/integrations/oauth", maxAge: 600,
  });
  return res;
}
