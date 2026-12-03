"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth";
import { securityEvent } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";

type Result = { ok: true } | { ok: false; error: string };

export async function setSuspended(agencyId: string, suspended: boolean, reason?: string): Promise<Result> {
  const admin = await requirePlatformAdmin();
  await securityEvent("admin.agency_suspended", { adminId: admin.userId, agencyId, suspended });
  const { error } = await createAdminClient().from("agencies").update({ suspended, suspended_reason: suspended ? reason?.slice(0, 500) || null : null }).eq("id", agencyId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/agencies");
  return { ok: true };
}

/** Manual plan override (comps, partners, offline payments). Stripe-managed plans will be overwritten by the next webhook. */
export async function setPlan(agencyId: string, plan: "free" | "professional" | "business"): Promise<Result> {
  const admin = await requirePlatformAdmin();
  await securityEvent("admin.plan_set", { adminId: admin.userId, agencyId, plan });
  const { error } = await createAdminClient()
    .from("agencies")
    .update({ plan, subscription_status: plan === "free" ? "none" : "manual" })
    .eq("id", agencyId);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/agencies");
  return { ok: true };
}

const couponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/, "Code: 3–32 letters, numbers, - or _"),
  percent_off: z.coerce.number().min(1).max(100),
  duration: z.enum(["once", "repeating", "forever"]),
  duration_in_months: z.coerce.number().int().min(1).max(36).optional(),
  max_redemptions: z.coerce.number().int().min(1).optional(),
  expires_at: z.string().optional(),
});

export async function createCoupon(input: unknown): Promise<Result> {
  await requirePlatformAdmin();
  const parsed = couponSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]!.message };
  const c = parsed.data;
  if (c.duration === "repeating" && !c.duration_in_months) return { ok: false, error: "Repeating coupons need a number of months." };
  const expires = c.expires_at ? new Date(c.expires_at + "T23:59:59Z") : null;

  let stripeCouponId: string | null = null;
  let promoId: string | null = null;
  if (process.env.STRIPE_SECRET_KEY) {
    try {
      const stripe = getStripe();
      const coupon = await stripe.coupons.create({
        percent_off: c.percent_off,
        duration: c.duration,
        duration_in_months: c.duration === "repeating" ? c.duration_in_months : undefined,
        name: c.code,
      });
      const promo = await stripe.promotionCodes.create({
        coupon: coupon.id,
        code: c.code,
        max_redemptions: c.max_redemptions,
        expires_at: expires ? Math.floor(expires.getTime() / 1000) : undefined,
      } as Parameters<typeof stripe.promotionCodes.create>[0]);
      stripeCouponId = coupon.id;
      promoId = promo.id;
    } catch (e) {
      return { ok: false, error: `Stripe: ${(e as Error).message}` };
    }
  }

  const { error } = await createAdminClient().from("coupons").insert({
    code: c.code,
    percent_off: c.percent_off,
    duration: c.duration,
    duration_in_months: c.duration === "repeating" ? c.duration_in_months : null,
    max_redemptions: c.max_redemptions ?? null,
    expires_at: expires?.toISOString() ?? null,
    stripe_coupon_id: stripeCouponId,
    stripe_promotion_code_id: promoId,
  });
  if (error) return { ok: false, error: error.code === "23505" ? "That code already exists." : error.message };
  revalidatePath("/admin/coupons");
  return { ok: true };
}

export async function toggleCoupon(id: string, active: boolean): Promise<Result> {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const { data: coupon } = await db.from("coupons").select("stripe_promotion_code_id").eq("id", id).maybeSingle();
  if (coupon?.stripe_promotion_code_id && process.env.STRIPE_SECRET_KEY) {
    try {
      await getStripe().promotionCodes.update(coupon.stripe_promotion_code_id, { active });
    } catch (e) {
      return { ok: false, error: `Stripe: ${(e as Error).message}` };
    }
  }
  await db.from("coupons").update({ active }).eq("id", id);
  revalidatePath("/admin/coupons");
  return { ok: true };
}

export async function saveSettings(input: { signups_enabled: boolean; announcement: string; support_email: string }): Promise<Result> {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const rows = [
    { key: "signups_enabled", value: Boolean(input.signups_enabled) },
    { key: "announcement", value: String(input.announcement ?? "").slice(0, 300) },
    { key: "support_email", value: String(input.support_email ?? "").slice(0, 200) },
  ].map((r) => ({ ...r, updated_at: new Date().toISOString() }));
  const { error } = await db.from("platform_settings").upsert(rows);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/settings");
  revalidatePath("/contact");
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}
