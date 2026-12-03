/**
 * Turns stored rows + plan into each extension's effective state.
 * Pure and client-safe, so it's unit-testable and usable on both sides.
 */
import { PLANS, type PlanTier } from "@/lib/plans";
import { EXTENSIONS, getExtension, type ExtensionDef, type ExtensionId, type SettingField } from "./registry";

export type SettingValue = string | number | boolean;
export type Settings = Record<string, SettingValue>;

/** One row of public.agency_extensions. */
export interface ExtensionRow {
  extension_id: string;
  enabled: boolean;
  settings: unknown;
  early_access_requested_at?: string | null;
  updated_at?: string | null;
}

export type ExtensionStatus =
  | "enabled"      // on and doing its job
  | "disabled"     // installable, currently off
  | "locked"       // the workspace plan is too low
  | "coming_soon";

export interface ExtensionState {
  id: ExtensionId;
  status: ExtensionStatus;
  /** Effective on/off — the only flag product code should read. */
  on: boolean;
  /** The workspace chose to turn it on (it may still be inactive because of the plan). */
  wanted: boolean;
  settings: Settings;
  earlyAccess: boolean;
  updatedAt: string | null;
}

const RANK: Record<PlanTier, number> = { free: 0, professional: 1, business: 2 };
export const planAllows = (plan: PlanTier, required: PlanTier) => RANK[plan] >= RANK[required];
export const planLabel = (p: PlanTier) => PLANS[p].name;

function cleanValue(f: SettingField, v: unknown): SettingValue {
  switch (f.type) {
    case "toggle":
      return typeof v === "boolean" ? v : f.default;
    case "number": {
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
      return Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, Math.round(n))) : f.default;
    }
    case "select":
      return typeof v === "string" && f.options.some((o) => o.value === v) ? v : f.default;
    case "text":
    case "textarea":
      return typeof v === "string" ? v.slice(0, f.maxLength) : f.default;
  }
}

/** Keeps only known keys, coerces types and clamps ranges; missing keys fall back to defaults. */
export function sanitizeFields(fields: SettingField[], raw: unknown): Settings {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Settings = {};
  for (const f of fields) out[f.key] = cleanValue(f, src[f.key]);
  return out;
}

export const sanitizeSettings = (def: ExtensionDef, raw: unknown): Settings => sanitizeFields(def.settings, raw);

export function resolveExtension(def: ExtensionDef, row: ExtensionRow | undefined, plan: PlanTier): ExtensionState {
  const wanted = row ? row.enabled : def.defaultEnabled;
  const settings = sanitizeSettings(def, row?.settings);
  const base = { id: def.id, wanted, settings, earlyAccess: Boolean(row?.early_access_requested_at), updatedAt: row?.updated_at ?? null };
  if (def.availability === "coming_soon") return { ...base, wanted: false, status: "coming_soon", on: false };
  if (!planAllows(plan, def.plan)) return { ...base, status: "locked", on: false };
  return { ...base, status: wanted ? "enabled" : "disabled", on: wanted };
}

export type ExtensionMap = Record<ExtensionId, ExtensionState>;

export function resolveAll(rows: ExtensionRow[], plan: PlanTier): ExtensionMap {
  const byId = new Map(rows.map((r) => [r.extension_id, r]));
  return Object.fromEntries(EXTENSIONS.map((d) => [d.id, resolveExtension(d, byId.get(d.id), plan)])) as ExtensionMap;
}

/** Small accessor so product code reads `ext.on("whatsapp")` instead of poking at the map. */
export function extensionAccess(map: ExtensionMap) {
  return {
    on: (id: ExtensionId) => map[id]?.on ?? false,
    settings: <T extends Settings = Settings>(id: ExtensionId) => (map[id]?.settings ?? {}) as T,
    get: (id: ExtensionId) => map[id],
  };
}
export type ExtensionAccess = ReturnType<typeof extensionAccess>;

/** "upsell" = the workspace wants it but the plan doesn't include it, so show the upgrade hint. */
export type FeatureMode = "on" | "upsell" | "off";
const mode = (s: ExtensionState): FeatureMode => (s.on ? "on" : s.status === "locked" && s.wanted ? "upsell" : "off");

/** What the quotation editor needs to know. Plain data, safe to pass to client components. */
export interface BuilderExtensions {
  ai: FeatureMode;
  tracking: FeatureMode;
  profit: boolean;
  warnLowMargin: boolean;
  /** null = WhatsApp sharing is off. */
  whatsappTemplate: string | null;
}

export function builderExtensions(map: ExtensionMap): BuilderExtensions {
  const profit = map["profit-manager"];
  const wa = map.whatsapp;
  return {
    ai: mode(map["ai-assistant"]),
    tracking: mode(map["activity-tracking"]),
    profit: profit.on,
    warnLowMargin: profit.on && profit.settings.warn_low_margin !== false,
    whatsappTemplate: wa.on ? String(wa.settings.template) : null,
  };
}

/** Overview follow-up behaviour. */
export interface FollowUpConfig {
  tracking: boolean;
  /** false = no viewed/unopened nudges at all. */
  followUps: boolean;
  viewedDays: number;
  unopenedDays: number;
  messages: boolean;
  whatsapp: boolean;
}

export function followUpConfig(map: ExtensionMap): FollowUpConfig {
  const f = map["smart-follow-ups"];
  return {
    tracking: map["activity-tracking"].on,
    followUps: f.on,
    viewedDays: Number(f.settings.viewed_days),
    unopenedDays: Number(f.settings.unopened_days),
    messages: f.on && f.settings.messages !== false,
    whatsapp: map.whatsapp.on,
  };
}

/** Fills a message template; unknown placeholders are left as-is. */
export function fillTemplate(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k]! : m)).replace(/\s+([!,.?])/g, "$1").trim();
}

export const isKnownExtension = (id: string): id is ExtensionId => Boolean(getExtension(id));
