import "server-only";
import { createClient } from "@/lib/supabase/server";
import { canManageAgency, type AgencyContext } from "@/lib/auth";
import { getExtensions } from "@/lib/extensions/server";
import { builderExtensions } from "@/lib/extensions/state";
import { emptyState, isNewcomer, normalizeState, type OnboardingState } from "./state";
import type { Caps } from "./tours";
import type { ChecklistFacts } from "./checklist";

export interface OnboardingBoot {
  /** Saved state, or a fresh one decided from real activity when nothing is saved yet. */
  state: OnboardingState;
  /** False until the onboarding migration is applied — progress then lives on this device. */
  synced: boolean;
  /** Nothing saved yet (on the account). The client may still have a device copy. */
  fresh: boolean;
  /** Someone who used TripQuote before onboarding existed — gets announcements, never the wizard. */
  existingUser: boolean;
  caps: Caps;
}

export async function capsFor(ctx: AgencyContext): Promise<Caps> {
  const ext = builderExtensions((await getExtensions()).map);
  return {
    role: ctx.role,
    canManage: canManageAgency(ctx.role),
    plan: ctx.plan.name,
    branding: ctx.plan.can.branding,
    analytics: ctx.plan.can.analytics,
    ai: ext.ai,
    tracking: ext.tracking,
    profit: ext.profit,
  };
}

export async function loadOnboarding(ctx: AgencyContext, now = new Date()): Promise<OnboardingBoot> {
  const supabase = await createClient();
  const [row, member, mine, caps] = await Promise.all([
    supabase.from("user_onboarding").select("state").eq("user_id", ctx.userId).eq("agency_id", ctx.agency.id).maybeSingle(),
    supabase.from("agency_members").select("created_at").eq("user_id", ctx.userId).eq("agency_id", ctx.agency.id).maybeSingle(),
    supabase.from("quotes").select("id", { count: "exact", head: true }).eq("created_by", ctx.userId),
    capsFor(ctx),
  ]);
  const synced = !row.error;
  const saved = synced && row.data ? normalizeState(row.data.state) : null;
  const joinedAt = (member.data?.created_at as string | undefined) ?? ctx.agency.created_at ?? null;
  const newcomer = isNewcomer({ hasSavedState: Boolean(saved), quotes: mine.count ?? 0, joinedAt, now });

  if (saved) return { state: saved, synced, fresh: false, existingUser: saved.wizard.status === "not_needed", caps };

  const state = emptyState();
  state.startedAt = now.toISOString();
  // Existing users are never pushed through the setup assistant; it stays available from Help & support.
  if (!newcomer) state.wizard = { ...state.wizard, status: "not_needed", at: now.toISOString() };
  return { state, synced, fresh: true, existingUser: !newcomer, caps };
}

/** Real activity behind the Getting started checklist. */
export async function loadChecklistFacts(ctx: AgencyContext): Promise<ChecklistFacts> {
  const supabase = await createClient();
  const [customers, quotes, shared, ai, draft] = await Promise.all([
    supabase.from("customers").select("id", { count: "exact", head: true }),
    supabase.from("quotes").select("id", { count: "exact", head: true }),
    supabase.from("quotes").select("id", { count: "exact", head: true }).neq("status", "draft"),
    supabase.from("ai_usage").select("id", { count: "exact", head: true }).eq("user_id", ctx.userId).eq("status", "ok"),
    supabase.from("quotes").select("id").eq("status", "draft").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const a = ctx.agency;
  return {
    agency: { name: a.name, email: a.email, phone: a.phone, whatsapp: a.whatsapp, address: a.address, website: a.website, logo_url: a.logo_url, default_currency: a.default_currency },
    customers: customers.count ?? 0,
    quotes: quotes.count ?? 0,
    shared: shared.count ?? 0,
    aiUsed: (ai.count ?? 0) > 0,
    latestDraftId: (draft.data?.id as string | undefined) ?? null,
  };
}
