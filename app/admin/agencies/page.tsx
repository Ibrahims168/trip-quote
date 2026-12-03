import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/app/bits";
import { Card } from "@/components/ui/card";
import { AgencyControls } from "../admin-client";
import { formatDate } from "@/lib/currency";

export default async function AdminAgencies({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePlatformAdmin();
  const { q } = await searchParams;
  const db = createAdminClient();
  let query = db.from("agencies").select("id, name, email, plan, subscription_status, billing_interval, suspended, created_at, current_period_end").order("created_at", { ascending: false }).limit(500);
  const term = q?.replace(/[%,()*\\]/g, " ").trim();
  if (term) query = query.or(`name.ilike.%${term}%,email.ilike.%${term}%`);
  const [{ data: agencies }, { data: quotes }] = await Promise.all([query, db.from("quotes").select("agency_id").limit(50000)]);

  const counts = new Map<string, number>();
  for (const r of quotes ?? []) counts.set(r.agency_id, (counts.get(r.agency_id) ?? 0) + 1);

  return (
    <>
      <PageHeader title="Agencies" description={`${agencies?.length ?? 0} agencies`} />
      <form className="mb-4"><input name="q" defaultValue={q} placeholder="Search by name or email… (press Enter)" className="h-10 w-full max-w-md rounded-md border bg-card px-3 text-sm" /></form>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
            <tr><th className="px-5 py-3 font-medium">Agency</th><th className="px-3 py-3 font-medium">Subscription</th><th className="px-3 py-3 font-medium">Quotes</th><th className="px-3 py-3 font-medium">Joined</th><th className="px-5 py-3 text-right font-medium">Manage</th></tr>
          </thead>
          <tbody className="divide-y">
            {(agencies ?? []).map((a) => (
              <tr key={a.id} className={a.suspended ? "bg-rose-50/50 dark:bg-rose-950/20" : ""}>
                <td className="px-5 py-3"><p className="font-medium">{a.name}{a.suspended && <span className="ms-2 rounded bg-rose-100 px-1.5 text-[11px] text-rose-700 dark:bg-rose-950 dark:text-rose-300">suspended</span>}</p><p className="text-xs text-muted-foreground">{a.email}</p></td>
                <td className="px-3 py-3"><p className="capitalize">{a.subscription_status}</p><p className="text-xs text-muted-foreground">{a.billing_interval ? `${a.billing_interval}ly` : ""}{a.current_period_end ? ` · renews ${formatDate(a.current_period_end)}` : ""}</p></td>
                <td className="px-3 py-3 tabular-nums">{counts.get(a.id) ?? 0}</td>
                <td className="px-3 py-3 text-muted-foreground">{formatDate(a.created_at)}</td>
                <td className="px-5 py-3"><AgencyControls id={a.id} plan={a.plan} suspended={a.suspended} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
