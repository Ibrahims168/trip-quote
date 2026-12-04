import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { loadAnalyticsData } from "@/lib/analytics/server";
import { resolvePeriod } from "@/lib/analytics/period";
import { buildReport } from "@/lib/analytics/report";
import { normalizeScenarios, type SavedScenario } from "@/lib/analytics/simulator";
import { AnalyticsShell } from "@/components/analytics/shell";
import { isTabId, type TabId } from "@/lib/analytics/tabs";

export const metadata: Metadata = { title: "Travel Intelligence" };
export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireAgency();
  const sp = await searchParams;
  const now = new Date();
  const LIMIT = 3000;
  const [data, scenarios] = await Promise.all([
    loadAnalyticsData({ customers: true, members: true, limit: LIMIT }),
    loadScenarios(ctx.userId, ctx.agency.id),
  ]);
  const earliest = data.quotes.length ? Math.min(...data.quotes.map((q) => Date.parse(q.created_at))) : null;
  const period = resolvePeriod({ key: one(sp.period), from: one(sp.from), to: one(sp.to), compare: one(sp.compare) }, now, earliest);
  const tabParam = one(sp.tab);
  const tab: TabId = isTabId(tabParam) ? tabParam : "performance";

  const report = buildReport({
    quotes: data.quotes, payments: data.payments, customers: data.customers, members: data.members,
    changeRequests: new Set(data.changeRequests.keys()), fx: data.fx, currency: data.currency,
    minMargin: data.minMargin, defaultMarkup: Number(ctx.agency.default_markup) || 0,
    period, now, truncated: data.quotes.length >= LIMIT,
    access: { profit: data.access.profit, tracking: data.access.tracking, advanced: data.access.advanced, ai: data.access.ai, aiUpsell: data.access.aiUpsell },
  });

  return <AnalyticsShell report={report} tab={tab} members={data.members} scenarios={scenarios.list} scenariosSynced={scenarios.synced} />;
}

async function loadScenarios(userId: string, agencyId: string): Promise<{ list: SavedScenario[] | null; synced: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("user_preferences").select("analytics").eq("user_id", userId).maybeSingle();
  if (error) return { list: null, synced: false };
  const mine = (data?.analytics as Record<string, { scenarios?: unknown }> | undefined)?.[agencyId];
  return { list: mine ? normalizeScenarios(mine.scenarios) : null, synced: true };
}
