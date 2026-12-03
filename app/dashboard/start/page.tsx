import { redirect } from "next/navigation";
import { requireAgency } from "@/lib/auth";
import { resolveLanding } from "@/lib/home/server";
import { LANDING_PATH } from "@/lib/home/prefs";

export const dynamic = "force-dynamic";

/**
 * Post-sign-in landing resolver: sends the user to their preferred start page
 * (Home by default, or Overview). Explicit destinations (?next=…, deep links)
 * never come through here — they go straight to the page. A page rather than
 * a route handler, because server-action redirects re-request it as a POST.
 */
export default async function StartPage() {
  const ctx = await requireAgency();
  redirect(LANDING_PATH[await resolveLanding(ctx.userId, ctx.agency.id)]);
}
