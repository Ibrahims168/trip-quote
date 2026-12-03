"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { integrationTablesMissing, logActivity } from "@/lib/integrations/server/connections";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface MessagingView {
  whatsapp_consent_at: string | null; whatsapp_consent_source: string | null; whatsapp_opted_out_at: string | null;
  whatsapp_last_inbound_at: string | null; telegram_linked_at: string | null; telegram_linked: boolean;
}

export async function getMessaging(customerId: string): Promise<Result<{ messaging: MessagingView }>> {
  await requireAgency();
  if (!z.string().uuid().safeParse(customerId).success) return { ok: false, error: "Invalid customer." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").select("whatsapp_consent_at, whatsapp_consent_source, whatsapp_opted_out_at, whatsapp_last_inbound_at, telegram_linked_at, telegram_chat_id").eq("id", customerId).maybeSingle();
  if (error) return { ok: false, error: integrationTablesMissing(error.message) ? "Messaging consent needs the latest database update (20261209000000_integrations.sql)." : "Couldn't load messaging settings." };
  if (!data) return { ok: false, error: "Customer not found." };
  const { telegram_chat_id, ...rest } = data as MessagingView & { telegram_chat_id: string | null };
  return { ok: true, messaging: { ...rest, telegram_linked: Boolean(telegram_chat_id) } };
}

const consentInput = z.object({ source: z.string().trim().min(3, "Say how the customer agreed, e.g. “Ticked the box on our booking form”.").max(200) });

/**
 * Records that the customer agreed to WhatsApp messages. WhatsApp requires
 * opt-in before business-initiated messages; we keep when and how.
 */
export async function recordWhatsAppConsent(customerId: string, input: unknown): Promise<Result> {
  const ctx = await requireAgency();
  if (!z.string().uuid().safeParse(customerId).success) return { ok: false, error: "Invalid customer." };
  const p = consentInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Describe how consent was given." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").update({ whatsapp_consent_at: new Date().toISOString(), whatsapp_consent_source: p.data.source }).eq("id", customerId).select("full_name").maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't record consent." };
  await logActivity({ agencyId: ctx.agency.id, kind: "consent", integrationId: "whatsapp-business", actorId: ctx.userId, message: `WhatsApp consent recorded for ${data.full_name}: “${p.data.source}”` });
  revalidatePath(`/dashboard/customers/${customerId}`);
  return { ok: true };
}

export async function withdrawWhatsAppConsent(customerId: string): Promise<Result> {
  const ctx = await requireAgency();
  if (!z.string().uuid().safeParse(customerId).success) return { ok: false, error: "Invalid customer." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("customers").update({ whatsapp_consent_at: null, whatsapp_consent_source: null }).eq("id", customerId).select("full_name").maybeSingle();
  if (error || !data) return { ok: false, error: "Couldn't update consent." };
  await logActivity({ agencyId: ctx.agency.id, kind: "consent", integrationId: "whatsapp-business", actorId: ctx.userId, message: `WhatsApp consent withdrawn for ${data.full_name}` });
  revalidatePath(`/dashboard/customers/${customerId}`);
  return { ok: true };
}
