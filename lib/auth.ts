import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { planOf, type PlanDef } from "@/lib/plans";
import type { Agency } from "@/lib/types";

export type Role = "owner" | "admin" | "agent";

export interface AgencyContext {
  userId: string;
  email: string;
  fullName: string;
  agency: Agency;
  role: Role;
  plan: PlanDef;
}

/** Current user + their agency. Cached per request. Returns null when signed out. */
export const getAgencyContext = cache(async (): Promise<AgencyContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: membership } = await supabase
    .from("agency_members")
    .select("role, agency:agencies(*)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const agency = (membership?.agency ?? null) as unknown as Agency | null;
  if (!agency) return null;

  return {
    userId: user.id,
    email: user.email ?? "",
    fullName: profile?.full_name ?? "",
    agency,
    role: membership!.role as Role,
    plan: planOf(agency.plan),
  };
});

/** For pages/actions in the agency app. Redirects when not allowed. */
export async function requireAgency(): Promise<AgencyContext> {
  const ctx = await getAgencyContext();
  if (!ctx) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");
    // Signed in but no agency — platform admins land on /admin.
    const { data: isAdmin } = await supabase.rpc("is_platform_admin");
    redirect(isAdmin ? "/admin" : "/login?error=no_agency");
  }
  return ctx;
}

export async function requirePlatformAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (!isAdmin) {
    const { securityEvent } = await import("@/lib/audit");
    await securityEvent("access.denied", { userId: user.id, area: "admin" });
    redirect("/dashboard");
  }
  return { userId: user.id, email: user.email ?? "" };
}

export const canManageAgency = (role: Role) => role === "owner" || role === "admin";
