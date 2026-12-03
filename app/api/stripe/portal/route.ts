import { isSameOrigin } from "@/lib/http";
import { NextResponse } from "next/server";
import { getAgencyContext, canManageAgency } from "@/lib/auth";
import { getStripe } from "@/lib/stripe";
import { appUrl } from "@/lib/utils";

/** Stripe Customer Portal: upgrade, downgrade, cancel, update card, download invoices. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageAgency(ctx.role)) return NextResponse.json({ error: "Only the agency owner or an admin can manage billing." }, { status: 403 });
  if (!ctx.agency.stripe_customer_id) return NextResponse.json({ error: "No billing account yet — choose a plan first." }, { status: 400 });
  try {
    const session = await getStripe().billingPortal.sessions.create({ customer: ctx.agency.stripe_customer_id, return_url: appUrl("/dashboard/billing") });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[stripe] portal failed", e);
    return NextResponse.json({ error: "Could not open the billing portal." }, { status: 500 });
  }
}
