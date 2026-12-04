import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getExtensions } from "@/lib/extensions/server";
import { followUpConfig } from "@/lib/extensions/state";
import { getAiStatus } from "@/lib/ai/status";
import { buildActionCenter, buildAgenda } from "@/lib/dashboard/metrics";
import { loadDashboardPrefs, loadFollowUps } from "@/lib/dashboard/server";
import { loadHomePrefs, loadHomeQuotes } from "@/lib/home/server";
import { continueItems, reminderItems, homeStage, onboardingSteps, type HomeCustomer, type HomePackage } from "@/lib/home/model";
import { exampleCommands } from "@/lib/home/intent";
import { cookies } from "next/headers";
import { TZ_COOKIE, greetingFor, hourIn, todayIn } from "@/lib/home/prefs";
import { HomeWorkspace } from "@/components/home/home-workspace";
import { loadChecklistFacts } from "@/lib/onboarding/server";

export const metadata: Metadata = { title: "Home" };
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const now = new Date();
  const tz = (await cookies()).get(TZ_COOKIE)?.value;
  const today = todayIn(tz, now);
  const plus = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
  const in7 = plus(today, 7);

  const [quotes, followUps, dash, saved, ext, ai, changeRes, packagesRes, customersRes, customerCount, connections, checklist] = await Promise.all([
    loadHomeQuotes(),
    loadFollowUps(in7),
    loadDashboardPrefs(ctx.userId),
    loadHomePrefs(ctx.userId, ctx.agency.id),
    getExtensions(),
    getAiStatus(),
    supabase.from("quote_events").select("quote_id, meta, created_at").eq("type", "change_requested").order("created_at", { ascending: false }).limit(200),
    supabase.from("library_items").select("id, title, summary, updated_at, last_used_at, data").eq("kind", "package").order("last_used_at", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }).limit(6),
    supabase.from("customers").select("id, full_name, email, phone, updated_at").order("updated_at", { ascending: false }).limit(6),
    supabase.from("customers").select("id", { count: "exact", head: true }),
    supabase.from("integration_connections").select("id", { count: "exact", head: true }),
    loadChecklistFacts(ctx),
  ]);

  const fu = followUpConfig(ext.map);
  const requests = new Map<string, { created_at: string; note: string }>();
  for (const e of changeRes.data ?? []) if (!requests.has(e.quote_id)) requests.set(e.quote_id, { created_at: e.created_at, note: String((e.meta as { note?: string })?.note ?? "") });
  const actions = buildActionCenter({
    quotes, changeRequests: requests, followUps, payments: [], now,
    can: { tracking: ctx.plan.can.tracking && fu.tracking, followUps: fu.followUps, viewedDays: fu.viewedDays, unopenedDays: fu.unopenedDays },
  });
  // Respect items the user resolved or snoozed in the Overview's Action Center.
  const reminders = reminderItems(actions, dash.prefs?.dismissed ?? {}, today, 3);
  // The next 7 days: departures, returns, expiries and follow-ups (payments stay on Overview — Home shows no money).
  const agenda = buildAgenda({ quotes, followUps, payments: [], from: today, to: plus(today, 6), today, includeOverdue: false }).filter((e) => e.kind !== "payment");

  const steps = onboardingSteps({
    agency: ctx.agency,
    quotes: quotes.length,
    customers: customerCount.count ?? 0,
    // A connected integration counts; the client also ticks this once the Marketplace has been opened on this device.
    integrations: (connections.count ?? 0) > 0,
  });
  const stage = homeStage({ quotes, steps, now });

  const items = continueItems({
    quotes,
    packages: (packagesRes.data ?? []) as HomePackage[],
    customers: (customersRes.data ?? []) as HomeCustomer[],
    now,
  });

  // The agency's most-quoted destinations make the example commands their own.
  const freq = new Map<string, number>();
  for (const q of quotes.slice(0, 200)) if (q.destination?.trim()) freq.set(q.destination.trim(), (freq.get(q.destination.trim()) ?? 0) + 1);
  const destinations = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([d]) => d);

  const hour = hourIn(tz, now);

  return (
    <HomeWorkspace
      initialGreeting={hour === null ? null : greetingFor(hour)}
      initialDate={hour === null ? null : new Intl.DateTimeFormat("en-US", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(now)}
      agencyId={ctx.agency.id}
      firstName={ctx.fullName ? ctx.fullName.trim().split(/\s+/)[0]! : ""}
      stage={stage}
      savedPrefs={saved.prefs}
      prefsSynced={saved.synced}
      examples={exampleCommands(destinations)}
      items={items}
      reminders={reminders}
      agenda={agenda}
      today={tz && hour !== null ? today : null}
      checklist={checklist}
      currency={ctx.agency.default_currency}
      defaultMarkup={Number(ctx.agency.default_markup ?? 15)}
      quotes={quotes.slice(0, 30).map((q) => ({ id: q.id, title: q.title || q.reference }))}
      ai={{
        available: Boolean(ai?.available),
        reason: ai?.reason ?? null,
        planAllows: Boolean(ai?.planAllows),
        canManage: Boolean(ai?.canManage),
        used: ai?.used ?? 0,
        limit: ai?.limit ?? 0,
      }}
    />
  );
}
