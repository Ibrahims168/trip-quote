import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/bits";
import { LibraryManager } from "./library-manager";
import type { LibraryItem } from "@/lib/library";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("library_items")
    .select("id, kind, title, summary, data, favorite, use_count, last_used_at, updated_at")
    .order("favorite", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(1000);

  return (
    <>
      <PageHeader title="Library" description="Hotels, transfers, policies and packages you reuse. Select an item to view it, or insert it into any quotation with one click." />
      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          The library needs the latest database update. Run the Phase 1 migration (<code>supabase/migrations/20261202000000_smart_builder.sql</code>) in your Supabase SQL editor, then reload this page.
        </div>
      ) : (
        <LibraryManager initial={(data ?? []) as LibraryItem[]} currency={ctx.agency.default_currency} />
      )}
    </>
  );
}
