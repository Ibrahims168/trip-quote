import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/bits";
import { LibraryManager, type LibraryScope } from "./library-manager";
import type { LibraryItem } from "@/lib/library";

/** Shared by Library & templates and Travel packages: same table, split by kind (RLS scopes it to the agency). */
export async function LibraryScopePage({ scope, item }: { scope: LibraryScope; item?: string }) {
  const ctx = await requireAgency();
  const supabase = await createClient();
  let q = supabase
    .from("library_items")
    .select("id, kind, title, summary, data, favorite, use_count, last_used_at, updated_at");
  q = scope === "packages" ? q.eq("kind", "package") : q.neq("kind", "package");
  const { data, error } = await q.order("favorite", { ascending: false }).order("updated_at", { ascending: false }).limit(1000);

  return (
    <>
      {scope === "packages" ? (
        <PageHeader title="Travel packages" description="Complete trips you sell again and again. Start a new quotation from any package with one click." />
      ) : (
        <PageHeader title="Library & templates" description="Hotels, flights, transfers, activities, descriptions, policies and terms you reuse. Insert any of them into a quotation with one click." />
      )}
      {error ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          The library needs the latest database update. Run the Phase 1 migration (<code>supabase/migrations/20261202000000_smart_builder.sql</code>) in your Supabase SQL editor, then reload this page.
        </div>
      ) : (
        <LibraryManager key={scope} scope={scope} initialId={item ?? null} initial={(data ?? []) as LibraryItem[]} currency={ctx.agency.default_currency} />
      )}
    </>
  );
}
