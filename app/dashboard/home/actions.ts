"use server";
import { cookies } from "next/headers";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { effectiveStatus } from "@/lib/stats";
import { LANDING_COOKIE, mergeWorkspacePrefs, normalizeHomePrefs } from "@/lib/home/prefs";
import type { QuoteFilter, SearchScope } from "@/lib/home/intent";
import type { QuoteStatus } from "@/lib/types";

type SaveResult = { ok: true; stored: "account" } | { ok: false; stored: "device"; error: string };

/** Saves Home preferences for the signed-in user in the current workspace. */
export async function saveHomePrefs(raw: unknown): Promise<SaveResult> {
  const ctx = await requireAgency();
  const prefs = normalizeHomePrefs(raw);
  // The landing choice is mirrored in a cookie so sign-in redirects honour it even before the migration is applied.
  (await cookies()).set(LANDING_COOKIE, prefs.landing, { path: "/", maxAge: 31_536_000, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  const supabase = await createClient();
  const { data, error: readError } = await supabase.from("user_preferences").select("home").eq("user_id", ctx.userId).maybeSingle();
  if (readError) return { ok: false, stored: "device", error: /home|user_preferences/.test(readError.message) ? "migration" : "Could not save to your account." };
  const home = mergeWorkspacePrefs(data?.home, ctx.agency.id, prefs);
  if (JSON.stringify(home).length > 30_000) return { ok: false, stored: "device", error: "Preferences are too large." };
  const { error } = await supabase.from("user_preferences").upsert({ user_id: ctx.userId, home, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return { ok: false, stored: "device", error: /home|user_preferences/.test(error.message) ? "migration" : "Could not save to your account." };
  return { ok: true, stored: "account" };
}

export interface HomeResult {
  type: "quote" | "customer" | "package";
  id: string;
  title: string;
  subtitle: string;
  href: string;
  status?: QuoteStatus;
  date?: string | null;
}

const clean = (s: string) => s.replace(/[%,()*\\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
const QUOTE_COLS = "id, reference, title, destination, status, valid_until, start_date, end_date, updated_at, customer:customers(full_name)";

type QRow = { id: string; reference: string; title: string; destination: string | null; status: QuoteStatus; valid_until: string | null; start_date: string | null; end_date: string | null; updated_at: string; customer: { full_name: string } | null };
const quoteResult = (q: QRow, date: string | null = null): HomeResult => ({
  type: "quote", id: q.id, title: q.title || q.reference, subtitle: [q.reference, q.customer?.full_name, q.destination].filter(Boolean).join(" · "),
  href: `/dashboard/quotes/${q.id}`, status: effectiveStatus(q), date,
});

/** Workspace search (RLS scopes every query to the agency). No AI involved. */
export async function homeSearch(scope: SearchScope, raw: string): Promise<HomeResult[]> {
  await requireAgency();
  const term = clean(raw);
  if (term.length < 2) return [];
  const supabase = await createClient();
  const like = `%${term}%`;
  const want = (s: SearchScope) => scope === "all" || scope === s;
  const [quotes, customers, packages] = await Promise.all([
    want("quotes") ? supabase.from("quotes").select(QUOTE_COLS).or(`title.ilike.${like},reference.ilike.${like},destination.ilike.${like}`).order("updated_at", { ascending: false }).limit(scope === "all" ? 5 : 8) : null,
    want("customers") ? supabase.from("customers").select("id, full_name, email, phone").or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`).order("full_name").limit(scope === "all" ? 4 : 8) : null,
    want("packages") ? supabase.from("library_items").select("id, kind, title, summary").or(`title.ilike.${like},summary.ilike.${like}`).limit(scope === "all" ? 4 : 8) : null,
  ]);
  return [
    ...((quotes?.data ?? []) as unknown as QRow[]).map((q) => quoteResult(q)),
    ...(customers?.data ?? []).map((c) => ({ type: "customer" as const, id: c.id, title: c.full_name, subtitle: [c.email, c.phone].filter(Boolean).join(" · ") || "Customer", href: `/dashboard/customers/${c.id}` })),
    ...(packages?.data ?? []).map((l) => ({
      type: "package" as const, id: l.id, title: l.title, subtitle: [l.kind === "package" ? "Package" : `Library · ${l.kind}`, l.summary].filter(Boolean).join(" · "),
      href: l.kind === "package" ? `/dashboard/quotes/new?mode=advanced&package=${l.id}` : "/dashboard/library",
    })),
  ];
}

/** Quotation lists for "find my recent quotations", "show drafts", "expiring quotes"… */
export async function homeQuotes(filter: QuoteFilter): Promise<HomeResult[]> {
  await requireAgency();
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  let query = supabase.from("quotes").select(QUOTE_COLS).is("archived_at", null);
  if (filter === "draft") query = query.eq("status", "draft").order("updated_at", { ascending: false });
  else if (filter === "accepted") query = query.eq("status", "accepted").order("responded_at", { ascending: false });
  else if (filter === "expiring") query = query.in("status", ["sent", "viewed"]).gte("valid_until", today).lte("valid_until", new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)).order("valid_until");
  else query = query.order("updated_at", { ascending: false });
  const { data } = await query.limit(8);
  return ((data ?? []) as unknown as QRow[]).map((q) => quoteResult(q, filter === "expiring" ? q.valid_until : null));
}

/** Customers whose trips start in a date range — from quotation travel dates, never invented. */
export async function homeDepartures(from: string, to: string): Promise<HomeResult[]> {
  await requireAgency();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("quotes").select(QUOTE_COLS).is("archived_at", null).in("status", ["accepted", "sent", "viewed"]).gte("start_date", from).lte("start_date", to).order("start_date").limit(20);
  return ((data ?? []) as unknown as QRow[]).map((q) => ({ ...quoteResult(q, q.start_date), title: q.customer?.full_name || q.title || q.reference, subtitle: [q.destination || q.title, q.reference].filter(Boolean).join(" · ") }));
}

/** Saved packages for the "Use saved package" picker. */
export async function homePackages(raw: string): Promise<HomeResult[]> {
  await requireAgency();
  const supabase = await createClient();
  const term = clean(raw);
  let query = supabase.from("library_items").select("id, title, summary, data, use_count, updated_at").eq("kind", "package");
  if (term.length >= 2) query = query.or(`title.ilike.%${term}%,summary.ilike.%${term}%`);
  const { data } = await query.order("favorite", { ascending: false }).order("updated_at", { ascending: false }).limit(12);
  return (data ?? []).map((p) => ({
    type: "package" as const, id: p.id, title: p.title,
    subtitle: [p.summary || (p.data as { destination?: string } | null)?.destination, p.use_count ? `used ${p.use_count}×` : null].filter(Boolean).join(" · ") || "Saved package",
    href: `/dashboard/quotes/new?mode=advanced&package=${p.id}`,
  }));
}

/** Resolves this device's recently opened customers — RLS drops any that aren't in this workspace. */
export async function homeCustomersByIds(ids: string[]): Promise<{ id: string; full_name: string; email: string | null; phone: string | null; updated_at: string }[]> {
  await requireAgency();
  const valid = ids.filter((i) => /^[0-9a-f-]{36}$/i.test(i)).slice(0, 8);
  if (!valid.length) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("customers").select("id, full_name, email, phone, updated_at").in("id", valid);
  const order = new Map(valid.map((id, i) => [id, i]));
  return (data ?? []).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}
