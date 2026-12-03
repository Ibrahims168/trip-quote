import type { Metadata } from "next";
import Link from "next/link";
import { Download, KeyRound, ShieldCheck, User } from "lucide-react";
import { requireAgency, canManageAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/bits";
import { BrandingForm } from "./branding-form";
import { getExtensions } from "@/lib/extensions/server";
import { SettingsSection } from "./settings-section";
import { DangerZone, ProfileForm } from "./account-forms";
import { TwoFactor } from "./two-factor";
import { initials } from "@/lib/utils";

export const metadata: Metadata = { title: "Branding & settings" };

export default async function SettingsPage() {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data: members } = await supabase.from("agency_members").select("user_id, role").eq("agency_id", ctx.agency.id);
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

  return (
    <>
      <PageHeader title="Branding & settings" description={`How ${ctx.agency.name}'s quotations look, what they include by default, and your account.`} />
      <BrandingForm agency={ctx.agency} can={ctx.plan.can} readOnly={!canManageAgency(ctx.role)} multiLanguage={(await getExtensions()).map["multi-language"].on}>
        <SettingsSection id="account" icon={User} title="Account & team" description={`You're signed in as ${ctx.email} · ${ctx.plan.name} plan`}>
          <div className="grid gap-6 lg:grid-cols-2">
            <ProfileForm fullName={ctx.fullName} email={ctx.email} />
            <div>
              <p className="mb-2 text-[13px] font-medium text-foreground/80">Team members</p>
              <ul className="divide-y rounded-lg border">
                {(members ?? []).map((m) => {
                  const p = byId.get(m.user_id);
                  return (
                    <li key={m.user_id} className="flex items-center gap-3 px-3.5 py-2.5">
                      <span className="grid size-8 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{initials(p?.full_name || p?.email || "?")}</span>
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{p?.full_name || p?.email}</p><p className="truncate text-xs text-muted-foreground">{p?.email}</p></div>
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">{m.role}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Inviting teammates is coming soon{ctx.plan.can.team ? " to your Business plan." : <> — it will be part of <Link href="/dashboard/billing" className="text-primary hover:underline">Business</Link>.</>}
              </p>
            </div>
          </div>
        </SettingsSection>

        <SettingsSection id="security" icon={KeyRound} title="Sign-in security" description="Extra protection for your account.">
          <TwoFactor />
        </SettingsSection>

        <SettingsSection id="data" icon={ShieldCheck} title="Data & privacy" description="GDPR-friendly controls for your agency's data.">
          <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div><p className="text-sm font-medium">Export all data</p><p className="text-sm text-muted-foreground">Customers, quotations, itineraries and activity as a JSON file.</p></div>
              {canManageAgency(ctx.role) && <a href="/api/account/export" className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border px-3.5 text-sm font-medium hover:bg-muted"><Download className="size-4" /> Download export</a>}
            </div>
            {ctx.role === "owner" && <DangerZone agencyName={ctx.agency.name} />}
          </div>
        </SettingsSection>
      </BrandingForm>
    </>
  );
}
