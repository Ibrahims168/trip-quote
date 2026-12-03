import { NextResponse, type NextRequest } from "next/server";
import { getAgencyContext } from "@/lib/auth";
import { resolveLanding } from "@/lib/home/server";
import { LANDING_PATH } from "@/lib/home/prefs";

export const dynamic = "force-dynamic";

/**
 * Post-sign-in landing resolver: sends the user to their preferred start page
 * (Home by default, or Overview). Explicit destinations (?next=… on the login
 * page, deep links) never come through here — they go straight to the page.
 */
export async function GET(request: NextRequest) {
  const ctx = await getAgencyContext();
  // No agency yet (or signed out): let the dashboard's own guard decide where to go.
  if (!ctx) return NextResponse.redirect(new URL("/dashboard", request.url));
  const landing = await resolveLanding(ctx.userId, ctx.agency.id);
  return NextResponse.redirect(new URL(LANDING_PATH[landing], request.url));
}
