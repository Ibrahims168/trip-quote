import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { Card } from "@/components/ui/card";
import { CouponForm, CouponToggle } from "../admin-client";
import { formatDate } from "@/lib/currency";
import { PLANS } from "@/lib/plans";

export default async function AdminCoupons() {
  await requirePlatformAdmin();
  const { data: coupons } = await createAdminClient().from("coupons").select("*").order("created_at", { ascending: false });

  return (
    <>
      <PageHeader title="Plans, coupons & promotions" description="Promotion codes customers can enter at Stripe checkout." />
      <Card className="mb-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Plan</th><th className="px-3 py-3 font-medium">Monthly</th><th className="px-3 py-3 font-medium">Annual</th><th className="px-5 py-3 font-medium">Quote limit</th></tr></thead>
          <tbody className="divide-y">
            {Object.values(PLANS).map((p) => (
              <tr key={p.id}><td className="px-5 py-3 font-medium">{p.name}</td><td className="px-3 py-3">${p.monthly}</td><td className="px-3 py-3">${p.yearly}</td><td className="px-5 py-3">{p.quoteLimit ?? "Unlimited"}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="border-t px-5 py-3 text-xs text-muted-foreground">Prices are charged by the Stripe Price IDs in your environment; displayed prices and limits live in <code>lib/plans.ts</code>.</p>
      </Card>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Code</th><th className="px-3 py-3 font-medium">Discount</th><th className="px-3 py-3 font-medium">Limits</th><th className="px-3 py-3 font-medium">Stripe</th><th className="px-5 py-3" /></tr></thead>
            <tbody className="divide-y">
              {(coupons ?? []).map((c) => (
                <tr key={c.id} className={c.active ? "" : "opacity-60"}>
                  <td className="px-5 py-3 font-mono font-medium">{c.code}</td>
                  <td className="px-3 py-3">{Number(c.percent_off)}% · {c.duration === "repeating" ? `${c.duration_in_months} months` : c.duration}</td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">{c.max_redemptions ? `${c.max_redemptions} uses` : "Unlimited"}{c.expires_at ? ` · until ${formatDate(c.expires_at)}` : ""}</td>
                  <td className="px-3 py-3 text-xs">{c.stripe_promotion_code_id ? "✓ synced" : "local only"}</td>
                  <td className="px-5 py-3 text-right"><CouponToggle id={c.id} active={c.active} /></td>
                </tr>
              ))}
              {!coupons?.length && <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">No coupons yet.</td></tr>}
            </tbody>
          </table>
        </Card>
        <CouponForm />
      </div>
    </>
  );
}
