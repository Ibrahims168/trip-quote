"use server";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { findPrivateKeys } from "@/lib/motion/pipeline";

export type GeneratedQuote = {
  id: string;
  reference: string;
  title: string;
  destination: string;
  cover_image_url: string | null;
  total: number;
  currency: string;
  status: string;
  public_token: string;
  customer: { full_name: string; email: string | null; phone: string | null } | null;
  items: number;
  days: number;
};

/**
 * Final validation after a quotation is generated. Re-reads what was actually
 * stored (totals are server-computed) and loads the real customer-facing
 * payload — the exact data the customer page renders — to confirm it resolves
 * and contains no supplier costs, margins or internal notes. Read-only: it
 * doesn't count as a customer view.
 */
export async function verifyGeneratedQuote(id: string, expected: { items: number; days: number }): Promise<{ ok: true; quote: GeneratedQuote } | { ok: false; error: string }> {
  const ctx = await getAgencyContext();
  if (!ctx) return { ok: false, error: "Your session expired — sign in again to see the quotation." };
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Quotation not found." };
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotes")
    .select("id, reference, title, destination, cover_image_url, total, currency, status, public_token, customer:customers(full_name, email, phone)")
    .eq("id", id)
    .maybeSingle();
  if (!q) return { ok: false, error: "The quotation was saved but couldn't be read back. Open it from Quotations." };

  const { data: pub, error } = await supabase.rpc("get_public_quote", { p_token: q.public_token });
  if (error || !pub) return { ok: false, error: "The customer page for this quotation couldn't be loaded. Try again in a moment." };

  const leaks = findPrivateKeys(pub);
  if (leaks.length) return { ok: false, error: "Customer page check failed: private pricing data was found. The quotation was not shared — please contact support." };

  const p = pub as { items?: unknown[]; days?: unknown[] };
  const items = p.items?.length ?? 0, days = p.days?.length ?? 0;
  if (items !== expected.items || days !== expected.days) return { ok: false, error: `The saved quotation doesn't match what was generated (${items}/${expected.items} services, ${days}/${expected.days} days). Open it to review.` };

  const customer = q.customer as unknown as GeneratedQuote["customer"];
  return {
    ok: true,
    quote: {
      id: q.id, reference: q.reference, title: q.title, destination: q.destination ?? "", cover_image_url: q.cover_image_url,
      total: Number(q.total), currency: q.currency, status: q.status, public_token: q.public_token,
      customer: customer ? { full_name: customer.full_name, email: customer.email, phone: customer.phone } : null,
      items, days,
    },
  };
}
