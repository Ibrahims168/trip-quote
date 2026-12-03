import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { DashQuote, FollowUpRow, Fx, PaymentRow } from "./metrics";
import { normalizePrefs, type DashboardPrefs } from "./layout";

export const DASH_QUOTE_COLUMNS =
  "id, reference, title, status, currency, total, profit, destination, created_at, updated_at, sent_at, first_viewed_at, last_viewed_at, responded_at, valid_until, view_count, start_date, end_date, public_token, customer_id, customer:customers(full_name, phone, email)";

/** Active (non-archived) quotations; falls back gracefully if the CRM migration's archived_at is missing. */
export async function loadDashQuotes(limit = 3000): Promise<DashQuote[]> {
  const supabase = await createClient();
  const base = () => supabase.from("quotes").select(DASH_QUOTE_COLUMNS).order("updated_at", { ascending: false }).limit(limit);
  let { data, error } = await base().is("archived_at", null);
  if (error && /archived_at/.test(error.message)) ({ data, error } = await base());
  return ((data ?? []) as unknown as DashQuote[]).map((q) => ({ ...q, total: Number(q.total) || 0, profit: Number(q.profit) || 0 }));
}

/** Open follow-up reminders up to `until` (overdue ones included). Empty when the CRM tables are missing. */
export async function loadFollowUps(until: string): Promise<FollowUpRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("follow_ups")
    .select("id, due_date, note, quote_id, customer_id, customer:customers(full_name, phone, email)")
    .is("done_at", null)
    .lte("due_date", until)
    .order("due_date")
    .limit(500);
  return error ? [] : ((data ?? []) as unknown as FollowUpRow[]);
}

/** Pending payment milestones up to `until`. Empty when the integrations migration is missing. */
export async function loadPayments(until: string): Promise<PaymentRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("quote_payments")
    .select("id, quote_id, label, amount, currency, due_date")
    .eq("status", "pending")
    .not("due_date", "is", null)
    .lte("due_date", until)
    .order("due_date")
    .limit(500);
  return error ? [] : ((data ?? []) as PaymentRow[]).map((p) => ({ ...p, amount: Number(p.amount) }));
}

/** The user's saved dashboard prefs, or null when none are stored (or the table doesn't exist yet). */
export async function loadDashboardPrefs(userId: string): Promise<{ prefs: DashboardPrefs | null; synced: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_preferences").select("dashboard").eq("user_id", userId).maybeSingle();
  if (error) return { prefs: null, synced: false };
  const raw = data?.dashboard;
  return { prefs: raw && typeof raw === "object" && Object.keys(raw).length ? normalizePrefs(raw) : null, synced: true };
}

/**
 * ECB reference rates (Frankfurter) for converting foreign-currency totals into
 * the agency's main currency. Never blocks the page for long: on timeout or
 * error, nothing is converted and amounts are shown per currency instead.
 */
export async function loadFx(base: string, currencies: string[]): Promise<Fx> {
  const others = [...new Set(currencies.filter((c) => c !== base))];
  if (!others.length) return { base, rates: {}, date: null };
  try {
    const { exchangeRates } = await import("@/lib/integrations/server/providers/travel-data");
    const r = await Promise.race([
      exchangeRates(base, others),
      new Promise<null>((res) => setTimeout(() => res(null), 2500)),
    ]);
    return r ? { base, rates: r.rates, date: r.date } : { base, rates: {}, date: null };
  } catch {
    return { base, rates: {}, date: null };
  }
}

/** Whether Google Calendar is connected for this workspace (RLS-scoped read). */
export async function calendarConnection(): Promise<"connected" | "error" | "none"> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("integration_connections").select("status").eq("integration_id", "google-calendar").maybeSingle();
  if (error || !data) return "none";
  return data.status === "connected" ? "connected" : "error";
}
