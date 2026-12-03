"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { kickAutomations } from "@/lib/integrations/server/kick";
import { integrationTablesMissing, logActivity } from "@/lib/integrations/server/connections";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

export interface PaymentView {
  id: string; label: string; amount: number; currency: string; due_date: string | null;
  status: "pending" | "paid" | "cancelled"; paid_at: string | null; method: string | null; checkout_url: string | null;
}
export interface BookingView { booking_status: "none" | "confirmed" | "cancelled"; booked_at: string | null; booking_reference: string | null; status: string; currency: string; total: number }

const MIGRATION_MSG = "Bookings & payments need the latest database update (20261209000000_integrations.sql).";
const friendly = (m?: string) => (m && integrationTablesMissing(m) ? MIGRATION_MSG : "Couldn't save. Please try again.");
const uuid = z.string().uuid();

export async function getBooking(quoteId: string): Promise<Result<{ booking: BookingView; payments: PaymentView[] }>> {
  await requireAgency();
  if (!uuid.safeParse(quoteId).success) return { ok: false, error: "Invalid quotation." };
  const supabase = await createClient();
  const [{ data: q, error }, { data: p, error: pErr }] = await Promise.all([
    supabase.from("quotes").select("booking_status, booked_at, booking_reference, status, currency, total").eq("id", quoteId).maybeSingle(),
    supabase.from("quote_payments").select("id, label, amount, currency, due_date, status, paid_at, method, checkout_url").eq("quote_id", quoteId).order("due_date", { ascending: true, nullsFirst: false }).order("created_at"),
  ]);
  if (error || pErr) return { ok: false, error: friendly(error?.message ?? pErr?.message) };
  if (!q) return { ok: false, error: "Quotation not found." };
  return { ok: true, booking: { ...(q as BookingView), total: Number(q.total) }, payments: (p ?? []).map((x) => ({ ...(x as PaymentView), amount: Number(x.amount) })) };
}

const bookingInput = z.object({ status: z.enum(["none", "confirmed", "cancelled"]), reference: z.string().trim().max(80).optional().default("") });

export async function setBooking(quoteId: string, input: unknown): Promise<Result> {
  const ctx = await requireAgency();
  if (!uuid.safeParse(quoteId).success) return { ok: false, error: "Invalid quotation." };
  const p = bookingInput.safeParse(input);
  if (!p.success) return { ok: false, error: "Check the booking details." };
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotes").select("status, title").eq("id", quoteId).maybeSingle();
  if (!q) return { ok: false, error: "Quotation not found." };
  if (p.data.status === "confirmed" && q.status !== "accepted") return { ok: false, error: "Confirm a booking once the quotation is accepted." };
  const patch = { booking_status: p.data.status, booking_reference: p.data.reference || null, booked_at: p.data.status === "confirmed" ? new Date().toISOString() : null };
  const { error } = await supabase.from("quotes").update(patch).eq("id", quoteId);
  if (error) return { ok: false, error: friendly(error.message) };
  await logActivity({ agencyId: ctx.agency.id, kind: "action", actorId: ctx.userId, message: `Booking ${p.data.status === "confirmed" ? "confirmed" : p.data.status === "cancelled" ? "cancelled" : "reset"} for “${q.title}”` });
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  kickAutomations();
  return { ok: true };
}

const paymentInput = z.object({
  label: z.string().trim().min(1, "Name the payment, e.g. Deposit.").max(120),
  amount: z.coerce.number().positive("Enter an amount above zero.").max(99_999_999),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export async function addPayment(quoteId: string, input: unknown): Promise<Result<{ payment: PaymentView }>> {
  const ctx = await requireAgency();
  if (!rateLimit(`pay:${ctx.userId}`, 40, 60_000).ok) return { ok: false, error: "Too many changes. Wait a moment." };
  if (!uuid.safeParse(quoteId).success) return { ok: false, error: "Invalid quotation." };
  const p = paymentInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the payment." };
  const supabase = await createClient();
  const { data: q } = await supabase.from("quotes").select("currency").eq("id", quoteId).maybeSingle();
  if (!q) return { ok: false, error: "Quotation not found." };
  const { count } = await supabase.from("quote_payments").select("id", { count: "exact", head: true }).eq("quote_id", quoteId);
  if ((count ?? 0) >= 20) return { ok: false, error: "A booking can have up to 20 scheduled payments." };
  const { data, error } = await supabase.from("quote_payments")
    .insert({ agency_id: ctx.agency.id, quote_id: quoteId, label: p.data.label, amount: Math.round(p.data.amount * 100) / 100, currency: q.currency, due_date: p.data.due_date || null, created_by: ctx.userId })
    .select("id, label, amount, currency, due_date, status, paid_at, method, checkout_url").single();
  if (error || !data) return { ok: false, error: friendly(error?.message) };
  revalidatePath(`/dashboard/quotes/${quoteId}`);
  return { ok: true, payment: { ...(data as PaymentView), amount: Number(data.amount) } };
}

export async function setPaymentStatus(id: string, status: "pending" | "paid" | "cancelled"): Promise<Result<{ payment: PaymentView }>> {
  const ctx = await requireAgency();
  if (!uuid.safeParse(id).success || !["pending", "paid", "cancelled"].includes(status)) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("quote_payments")
    .update({ status, method: status === "paid" ? "Recorded manually" : null })
    .eq("id", id).select("id, quote_id, label, amount, currency, due_date, status, paid_at, method, checkout_url").maybeSingle();
  if (error || !data) return { ok: false, error: friendly(error?.message) };
  await logActivity({ agencyId: ctx.agency.id, kind: "action", actorId: ctx.userId, message: `Payment “${data.label}” marked ${status}` });
  revalidatePath(`/dashboard/quotes/${data.quote_id}`);
  if (status === "paid") kickAutomations();
  return { ok: true, payment: { ...(data as PaymentView), amount: Number(data.amount) } };
}

export async function deletePayment(id: string): Promise<Result> {
  await requireAgency();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Invalid payment." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("quote_payments").delete().eq("id", id).neq("status", "paid").select("quote_id").maybeSingle();
  if (error) return { ok: false, error: friendly(error.message) };
  if (!data) return { ok: false, error: "Paid payments can't be deleted. Mark it pending first if it was recorded by mistake." };
  revalidatePath(`/dashboard/quotes/${data.quote_id}`);
  return { ok: true };
}
