"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { securityEvent } from "@/lib/audit";
import { API_SCOPES, generateKey } from "@/lib/integrations/server/api-keys";
import { db, integrationTablesMissing, logActivity } from "@/lib/integrations/server/connections";
import { limitsFor } from "@/lib/integrations/server/policy";
import type { ApiKeyView } from "@/lib/integrations/types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const createInput = z.object({
  name: z.string().trim().min(1, "Name the key so you know where it's used.").max(80),
  scopes: z.array(z.enum(API_SCOPES)).min(1, "Choose at least one permission."),
  expiresInDays: z.union([z.literal(0), z.literal(30), z.literal(90), z.literal(365)]),
});

async function owner() {
  const ctx = await requireAgency();
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    await securityEvent("access.denied", { userId: ctx.userId, area: "api_keys" });
    return { error: "Only workspace owners and admins can manage API keys." } as const;
  }
  if (!rateLimit(`apikey:${ctx.userId}`, 10, 60_000).ok) return { error: "Too many requests. Wait a moment." } as const;
  return { ctx } as const;
}

/** Creates a key and returns it ONCE. Only its SHA-256 hash is stored. */
export async function createApiKey(input: unknown): Promise<Result<{ key: string; view: ApiKeyView }>> {
  const o = await owner();
  if ("error" in o) return { ok: false, error: o.error! };
  const { ctx } = o;
  if (!(await limitsFor(ctx.plan.id)).developerApi) return { ok: false, error: "The Developer API isn't included in your plan." };
  const p = createInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form." };

  const { count, error: cErr } = await db().from("api_keys").select("id", { count: "exact", head: true }).eq("agency_id", ctx.agency.id).is("revoked_at", null);
  if (cErr) return { ok: false, error: integrationTablesMissing(cErr.message) ? "The Developer API needs the latest database update (20261209000000_integrations.sql)." : "Couldn't create the key." };
  if ((count ?? 0) >= 20) return { ok: false, error: "You have 20 active keys. Revoke one you no longer use first." };

  const { key, prefix, hash } = generateKey();
  const expires_at = p.data.expiresInDays ? new Date(Date.now() + p.data.expiresInDays * 86_400_000).toISOString() : null;
  const { data, error } = await db().from("api_keys")
    .insert({ agency_id: ctx.agency.id, name: p.data.name, prefix, key_hash: hash, scopes: p.data.scopes, expires_at, created_by: ctx.userId })
    .select("id, name, prefix, scopes, last_used_at, expires_at, revoked_at, created_at").single();
  if (error || !data) return { ok: false, error: "Couldn't create the key." };
  await logActivity({ agencyId: ctx.agency.id, kind: "api_key", actorId: ctx.userId, message: `Created API key “${p.data.name}” (${prefix}…) with ${p.data.scopes.join(", ")}` });
  revalidatePath("/dashboard/extensions");
  return { ok: true, key, view: data as ApiKeyView };
}

export async function revokeApiKey(id: string): Promise<Result> {
  const o = await owner();
  if ("error" in o) return { ok: false, error: o.error! };
  const { ctx } = o;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Invalid key." };
  const { data, error } = await db().from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("agency_id", ctx.agency.id).is("revoked_at", null).select("name, prefix").maybeSingle();
  if (error) return { ok: false, error: "Couldn't revoke the key." };
  if (data) await logActivity({ agencyId: ctx.agency.id, kind: "api_key", actorId: ctx.userId, message: `Revoked API key “${data.name}” (${data.prefix}…)` });
  revalidatePath("/dashboard/extensions");
  return { ok: true };
}
