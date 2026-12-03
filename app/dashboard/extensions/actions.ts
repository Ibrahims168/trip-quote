"use server";
import { revalidatePath } from "next/cache";
import { requireAgency, type AgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getExtension, type ExtensionDef } from "@/lib/extensions/registry";
import { planAllows, planLabel, sanitizeSettings, type Settings } from "@/lib/extensions/state";
import { missingTable } from "@/lib/extensions/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function friendly(msg: string) {
  if (missingTable(msg)) return "Extensions need the latest database update (20261206000000_extensions.sql). Apply it in Supabase, then try again.";
  if (/row-level security|permission denied/i.test(msg)) return "Only workspace owners and admins can change extensions.";
  return "Could not save your change. Please try again.";
}

/** Shared guard: known extension, allowed role, not rate-limited. */
async function guard(id: string): Promise<{ ctx: AgencyContext; def: ExtensionDef } | { error: string }> {
  const ctx = await requireAgency();
  const def = getExtension(id);
  if (!def) return { error: "Unknown extension." };
  if (!def.managedBy.includes(ctx.role)) return { error: "Only workspace owners and admins can manage extensions." };
  if (!rateLimit(`ext:${ctx.userId}`, 40, 60_000).ok) return { error: "Too many changes. Wait a moment and try again." };
  return { ctx, def };
}

/** Keeps agencies.quote_language in step with the Multi-language extension (the public page reads that column). */
async function syncLanguage(ctx: AgencyContext, lang: string) {
  if (ctx.agency.quote_language === lang) return null;
  const supabase = await createClient();
  const { error } = await supabase.from("agencies").update({ quote_language: lang }).eq("id", ctx.agency.id);
  return error ? "Could not update the proposal language." : null;
}

export async function setExtensionEnabled(id: string, enabled: boolean): Promise<Result> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  if (def.availability === "coming_soon") return { ok: false, error: `${def.name} isn't available yet.` };
  if (enabled && !planAllows(ctx.plan.id, def.plan)) return { ok: false, error: `${def.name} needs the ${planLabel(def.plan)} plan.` };

  const supabase = await createClient();
  const { data: existing, error: readErr } = await supabase.from("agency_extensions").select("settings").eq("agency_id", ctx.agency.id).eq("extension_id", def.id).maybeSingle();
  if (readErr) return { ok: false, error: friendly(readErr.message) };
  let settings = sanitizeSettings(def, existing?.settings);

  if (def.id === "multi-language") {
    // Remember the language while off; restore it when switched back on.
    if (!enabled) settings = { ...settings, language: ctx.agency.quote_language };
    const err = await syncLanguage(ctx, enabled ? String(settings.language) : "en");
    if (err) return { ok: false, error: err };
  }

  const now = new Date().toISOString();
  const { error } = await supabase.from("agency_extensions").upsert(
    { agency_id: ctx.agency.id, extension_id: def.id, enabled, settings, updated_by: ctx.userId, ...(enabled ? { enabled_at: now, enabled_by: ctx.userId } : {}) },
    { onConflict: "agency_id,extension_id" },
  );
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/dashboard", "layout");
  return { ok: true };
}

export async function saveExtensionSettings(id: string, raw: Settings): Promise<Result<{ settings: Settings }>> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  if (def.availability === "coming_soon") return { ok: false, error: `${def.name} isn't available yet.` };
  if (!planAllows(ctx.plan.id, def.plan)) return { ok: false, error: `${def.name} needs the ${planLabel(def.plan)} plan.` };
  if (!def.settings.length) return { ok: false, error: "This extension has no settings." };

  const settings = sanitizeSettings(def, raw);
  if (def.settings.some((f) => (f.type === "text" || f.type === "textarea") && !String(settings[f.key]).trim())) {
    return { ok: false, error: "Fill in every field before saving." };
  }

  const supabase = await createClient();
  const { data: existing, error: readErr } = await supabase.from("agency_extensions").select("enabled").eq("agency_id", ctx.agency.id).eq("extension_id", def.id).maybeSingle();
  if (readErr) return { ok: false, error: friendly(readErr.message) };
  const enabled = existing ? existing.enabled : def.defaultEnabled;

  if (def.id === "multi-language" && enabled) {
    const err = await syncLanguage(ctx, String(settings.language));
    if (err) return { ok: false, error: err };
  }

  const { error } = await supabase.from("agency_extensions").upsert(
    { agency_id: ctx.agency.id, extension_id: def.id, enabled, settings, updated_by: ctx.userId },
    { onConflict: "agency_id,extension_id" },
  );
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/dashboard", "layout");
  return { ok: true, settings };
}

/** Registers interest in a coming-soon extension. Stores a timestamp only; no credentials are ever collected. */
export async function requestEarlyAccess(id: string): Promise<Result> {
  const g = await guard(id);
  if ("error" in g) return { ok: false, error: g.error };
  const { ctx, def } = g;
  if (def.availability !== "coming_soon") return { ok: false, error: `${def.name} is already available.` };
  const supabase = await createClient();
  const { error } = await supabase.from("agency_extensions").upsert(
    { agency_id: ctx.agency.id, extension_id: def.id, enabled: false, early_access_requested_at: new Date().toISOString(), updated_by: ctx.userId },
    { onConflict: "agency_id,extension_id" },
  );
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/dashboard/extensions");
  return { ok: true };
}
