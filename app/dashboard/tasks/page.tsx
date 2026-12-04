import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/app/bits";
import { TasksBoard, type TaskRow } from "./tasks-board";

export const metadata: Metadata = { title: "Tasks & follow-ups" };

const SELECT = "id, due_date, note, done_at, quote_id, customer_id, quote:quotes(reference, title), customer:customers(full_name)";

/** Follow-up reminders set on quotations and customers (and by automations), in one place. RLS scopes everything to the agency. */
export default async function TasksPage() {
  await requireAgency();
  const supabase = await createClient();
  const [open, done, customers, quotes] = await Promise.all([
    supabase.from("follow_ups").select(SELECT).is("done_at", null).order("due_date").limit(1000),
    supabase.from("follow_ups").select(SELECT).not("done_at", "is", null).order("done_at", { ascending: false }).limit(50),
    supabase.from("customers").select("id, full_name").order("full_name").limit(1000),
    supabase.from("quotes").select("id, reference, title").is("archived_at", null).order("updated_at", { ascending: false }).limit(300),
  ]);

  if (open.error) {
    return (
      <>
        <PageHeader title="Tasks & follow-ups" />
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p>Follow-ups need the CRM database update. Run <code>supabase/migrations/20261204000000_crm.sql</code> in the Supabase SQL editor, then reload this page.</p>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Tasks & follow-ups" description="Reminders you set on quotations and customers, and the ones your automations create." />
      <TasksBoard
        open={(open.data ?? []) as unknown as TaskRow[]}
        done={(done.data ?? []) as unknown as TaskRow[]}
        customers={(customers.data ?? []).map((c) => ({ id: c.id as string, label: c.full_name as string }))}
        quotes={(quotes.data ?? []).map((q) => ({ id: q.id as string, label: `${q.reference} · ${q.title}` }))}
      />
    </>
  );
}
