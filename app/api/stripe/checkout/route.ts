import { isSameOrigin, readJson } from "@/lib/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAgencyContext, canManageAgency } from "@/lib/auth";
import { getStripe, priceIdFor } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { appUrl } from "@/lib/utils";
import { rateLimit } from "@/lib/rate-limit";

const body = z.object({ plan: z.enum(["professional", "business"]), interval: z.enum(["month", "year"]) });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canManageAgency(ctx.role)) return NextResponse.json({ error: "Only the agency owner or an admin can manage billing." }, { status: 403 });
  if (!rateLimit(`checkout:${ctx.agency.id}`, 10, 60_000).ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });

  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return NextResponse.json({ error: "Invalid plan" }, { status: 400 });

  try {
    const stripe = getStripe();
    const price = priceIdFor(parsed.data.plan, parsed.data.interval);

    // Existing subscribers change plan through the Customer Portal (proration handled by Stripe).
    if (ctx.agency.stripe_subscription_id && ["active", "trialing", "past_due"].includes(ctx.agency.subscription_status)) {
      const portal = await stripe.billingPortal.sessions.create({ customer: ctx.agency.stripe_customer_id!, return_url: appUrl("/dashboard/billing") });
      return NextResponse.json({ url: portal.url });
    }

    let customerId = ctx.agency.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: ctx.email,
        name: ctx.agency.name,
        metadata: { agency_id: ctx.agency.id },
      });
      customerId = customer.id;
      await createAdminClient().from("agencies").update({ stripe_customer_id: customerId }).eq("id", ctx.agency.id);
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: ctx.agency.id,
      line_items: [{ price, quantity: 1 }],
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      tax_id_collection: { enabled: true },
      customer_update: { name: "auto", address: "auto" },
      subscription_data: { metadata: { agency_id: ctx.agency.id } },
      metadata: { agency_id: ctx.agency.id },
      success_url: appUrl("/dashboard/billing?checkout=success"),
      cancel_url: appUrl("/dashboard/billing?checkout=cancelled"),
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[stripe] checkout failed", e);
    // Configuration details stay in the server log — customers only see a neutral message.
    return NextResponse.json({ error: "Online subscription management is temporarily unavailable." }, { status: 503 });
  }
}
