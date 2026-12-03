/**
 * Per-customer facts derived from the agency's own records (pure, tested).
 * Money is always kept per currency — never summed across currencies.
 */
import { autoSegment, segmentOf, type Segment } from "@/lib/crm";
import { effectiveStatus } from "@/lib/stats";
import { PACKAGE_TYPES, type PackageType } from "@/lib/trip-profile";
import type { QuoteStatus } from "@/lib/quote-config";

export interface CQuote {
  customer_id?: string | null; status: QuoteStatus; valid_until: string | null; currency: string; total: number; destination: string;
  created_at: string; updated_at: string; sent_at: string | null; responded_at: string | null; last_viewed_at: string | null;
  trip_profile?: Record<string, unknown> | null;
}
export interface CBase { id: string; created_at: string; status?: string | null }

export interface CustomerFacts {
  quotes: number;
  open: number;
  accepted: number;
  acceptedValue: Record<string, number>;
  lastActivity: string;
  segment: Segment;
  autoSegment: Segment;
  nextFollowUp: string | null;
  overdue: boolean;
}

export function customerFacts(c: CBase, quotes: CQuote[], followUps: { due_date: string }[], lastNoteAt: string | null, now = new Date()): CustomerFacts {
  const acceptedValue: Record<string, number> = {};
  let accepted = 0, open = 0;
  let last = c.created_at;
  for (const q of quotes) {
    const s = effectiveStatus(q);
    if (s === "accepted") { accepted++; acceptedValue[q.currency] = (acceptedValue[q.currency] ?? 0) + Number(q.total || 0); }
    if (s === "draft" || s === "sent" || s === "viewed") open++;
    for (const t of [q.updated_at, q.sent_at, q.responded_at, q.last_viewed_at]) if (t && t > last) last = t;
  }
  if (lastNoteAt && lastNoteAt > last) last = lastNoteAt;
  const auto = autoSegment(quotes, c.created_at, now);
  const next = followUps.map((f) => f.due_date).sort()[0] ?? null;
  const today = now.toISOString().slice(0, 10);
  return { quotes: quotes.length, open, accepted, acceptedValue, lastActivity: last, segment: segmentOf(c.status, auto), autoSegment: auto, nextFollowUp: next, overdue: Boolean(next && next <= today) };
}

/** Insights for the profile — counts of what actually happened, nothing predicted. */
export function customerInsights(quotes: CQuote[]) {
  const dest = new Map<string, number>();
  const pkgs = new Map<string, number>();
  const valueByCur: Record<string, { sum: number; n: number }> = {};
  let sent = 0, accepted = 0;
  for (const q of quotes) {
    const d = (q.destination || "").split(",")[0]!.trim();
    if (d) dest.set(d, (dest.get(d) ?? 0) + 1);
    const p = (q.trip_profile as { package_type?: PackageType } | null)?.package_type;
    if (p && PACKAGE_TYPES[p]) pkgs.set(PACKAGE_TYPES[p].label, (pkgs.get(PACKAGE_TYPES[p].label) ?? 0) + 1);
    const v = (valueByCur[q.currency] ??= { sum: 0, n: 0 });
    v.sum += Number(q.total || 0); v.n++;
    const s = effectiveStatus(q);
    if (s !== "draft") sent++;
    if (s === "accepted") accepted++;
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
  return {
    destinations: top(dest),
    packageTypes: top(pkgs),
    averageValue: Object.entries(valueByCur).map(([currency, v]) => ({ currency, value: v.sum / v.n })),
    conversion: sent ? { accepted, sent, rate: Math.round((accepted / sent) * 100) } : null,
  };
}
