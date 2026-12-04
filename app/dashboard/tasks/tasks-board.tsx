"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarClock, Check, CheckCircle2, FileText, ListTodo, Plus, RotateCcw, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/app/bits";
import { notifySuccess } from "@/components/motion/celebrate";
import { addFollowUp, setFollowUpDone } from "@/app/dashboard/quotes/workspace-actions";
import { cn } from "@/lib/utils";

export interface TaskRow {
  id: string;
  due_date: string;
  note: string | null;
  done_at: string | null;
  quote_id: string | null;
  customer_id: string | null;
  quote: { reference: string; title: string } | null;
  customer: { full_name: string } | null;
}
type Option = { id: string; label: string };

/** Local calendar date (YYYY-MM-DD) — due dates are plain dates, so compare in the user's day, not UTC. */
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return localDay(d); };
const dayLabel = (iso: string, today: string) => {
  if (iso === today) return "Today";
  if (iso === addDays(today, 1)) return "Tomorrow";
  if (iso === addDays(today, -1)) return "Yesterday";
  return new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
};

export function TasksBoard({ open: initialOpen, done: initialDone, customers, quotes }: { open: TaskRow[]; done: TaskRow[]; customers: Option[]; quotes: Option[] }) {
  const [open, setOpen] = useState(initialOpen);
  const [done, setDone] = useState(initialDone);
  const [tab, setTab] = useState<"open" | "done">("open");
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const today = localDay();

  const groups = useMemo(() => {
    const week = addDays(today, 7);
    const g = { overdue: [] as TaskRow[], today: [] as TaskRow[], week: [] as TaskRow[], later: [] as TaskRow[] };
    for (const t of open) (t.due_date < today ? g.overdue : t.due_date === today ? g.today : t.due_date <= week ? g.week : g.later).push(t);
    return [
      { id: "overdue", label: "Overdue", tone: "text-danger", rows: g.overdue },
      { id: "today", label: "Today", tone: "text-foreground", rows: g.today },
      { id: "week", label: "Next 7 days", tone: "text-foreground", rows: g.week },
      { id: "later", label: "Later", tone: "text-muted-foreground", rows: g.later },
    ].filter((x) => x.rows.length);
  }, [open, today]);

  async function toggle(t: TaskRow, makeDone: boolean) {
    setBusy(t.id);
    const r = await setFollowUpDone(t.id, makeDone);
    setBusy(null);
    if (!r.ok) return void toast.error(r.error);
    if (makeDone) {
      const doneRow = { ...t, done_at: new Date().toISOString() };
      setOpen((l) => l.filter((x) => x.id !== t.id));
      setDone((l) => [doneRow, ...l].slice(0, 50));
      notifySuccess("task_completed", "Follow-up done", { action: { label: "Undo", onClick: () => void toggle(doneRow, false) } });
    } else {
      setDone((l) => l.filter((x) => x.id !== t.id));
      setOpen((l) => [...l, { ...t, done_at: null }].sort((a, b) => a.due_date.localeCompare(b.due_date)));
    }
  }

  const overdue = groups.find((g) => g.id === "overdue")?.rows.length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Tasks" className="inline-flex rounded-lg border bg-muted/40 p-0.5">
          {([["open", `Open · ${open.length}`], ["done", "Done"]] as const).map(([id, label]) => (
            <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors", tab === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          {tab === "open" && overdue > 0 && <span className="text-[13px] font-medium text-danger">{overdue} overdue</span>}
          <Button size="sm" onClick={() => setAdding(true)} disabled={!customers.length && !quotes.length}><Plus className="size-4" /> Add follow-up</Button>
        </div>
      </div>

      {tab === "open" ? (
        groups.length ? (
          <div className="space-y-5">
            {groups.map((g) => (
              <section key={g.id} aria-label={g.label}>
                <h2 className={cn("mb-1.5 px-1 text-[12px] font-semibold tracking-wide uppercase", g.tone)}>{g.label} <span className="font-normal text-muted-foreground">{g.rows.length}</span></h2>
                <ul className="tq-stagger overflow-hidden rounded-xl border bg-card">
                  {g.rows.map((t) => <TaskItem key={t.id} t={t} today={today} busy={busy === t.id} onToggle={() => void toggle(t, true)} />)}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <EmptyState icon={ListTodo} title="You're all caught up" body="Follow-ups you add on a quotation or customer — or that your automations create — show up here, sorted by date."
            action={<Button variant="outline" onClick={() => setAdding(true)} disabled={!customers.length && !quotes.length}><Plus className="size-4" /> Add follow-up</Button>} />
        )
      ) : done.length ? (
        <ul className="overflow-hidden rounded-xl border bg-card">
          {done.map((t) => <TaskItem key={t.id} t={t} today={today} busy={busy === t.id} onToggle={() => void toggle(t, false)} />)}
        </ul>
      ) : (
        <EmptyState icon={CheckCircle2} title="Nothing completed yet" body="Finished follow-ups from the last while appear here, so you can reopen one if needed." />
      )}

      <AddDialog open={adding} onClose={() => setAdding(false)} customers={customers} quotes={quotes} today={today}
        onAdded={(row) => { setOpen((l) => [...l, row].sort((a, b) => a.due_date.localeCompare(b.due_date))); setTab("open"); }} />
    </div>
  );
}

function TaskItem({ t, today, busy, onToggle }: { t: TaskRow; today: string; busy: boolean; onToggle: () => void }) {
  const isDone = Boolean(t.done_at);
  const late = !isDone && t.due_date < today;
  return (
    <li className="group flex items-start gap-3 border-b px-3.5 py-3 last:border-0">
      <button type="button" onClick={onToggle} disabled={busy} aria-label={isDone ? "Reopen follow-up" : "Mark follow-up as done"}
        className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
          isDone ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40 text-transparent hover:border-primary hover:text-primary")}>
        <Check className="size-3" />
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-[13.5px]", isDone && "text-muted-foreground line-through")}>{t.note || (t.quote ? "Follow up on this quotation" : "Follow up with this customer")}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
          <span className={cn("inline-flex items-center gap-1", late && "font-medium text-danger")}><CalendarClock className="size-3.5" />{dayLabel(t.due_date, today)}</span>
          {t.quote && t.quote_id && <Link href={`/dashboard/quotes/${t.quote_id}`} className="inline-flex min-w-0 items-center gap-1 hover:text-foreground hover:underline"><FileText className="size-3.5 shrink-0" /><span className="truncate">{t.quote.reference} · {t.quote.title}</span></Link>}
          {t.customer && t.customer_id && <Link href={`/dashboard/customers/${t.customer_id}`} className="inline-flex items-center gap-1 hover:text-foreground hover:underline"><User className="size-3.5" />{t.customer.full_name}</Link>}
        </div>
      </div>
      {isDone && <span className="hidden items-center gap-1 text-[12px] text-muted-foreground sm:inline-flex"><RotateCcw className="size-3" /> Click the circle to reopen</span>}
    </li>
  );
}

function AddDialog({ open, onClose, customers, quotes, today, onAdded }: { open: boolean; onClose: () => void; customers: Option[]; quotes: Option[]; today: string; onAdded: (row: TaskRow) => void }) {
  const [about, setAbout] = useState("");
  const [date, setDate] = useState(() => addDays(today, 1));
  const [note, setNote] = useState("");
  const [saving, start] = useTransition();

  function save() {
    const [kind, id] = about.split(":");
    if (!id) return void toast.error("Choose a customer or quotation.");
    start(async () => {
      const r = await addFollowUp({ quote_id: kind === "q" ? id : null, customer_id: kind === "c" ? id : null, due_date: date, note });
      if (!r.ok) return void toast.error(r.error);
      const q = kind === "q" ? quotes.find((x) => x.id === id) : undefined;
      const c = kind === "c" ? customers.find((x) => x.id === id) : undefined;
      onAdded({ ...r.followUp, quote: q ? { reference: q.label.split(" · ")[0]!, title: q.label.split(" · ").slice(1).join(" · ") } : null, customer: c ? { full_name: c.label } : null });
      toast.success("Follow-up added");
      setAbout(""); setNote(""); setDate(addDays(today, 1));
      onClose();
    });
  }

  return (
    <Dialog open={open} onClose={onClose} title="Add follow-up" description="A reminder tied to a customer or quotation. It also appears on the Calendar and Overview."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save} loading={saving}>Add follow-up</Button></>}>
      <div className="space-y-3">
        <Field label="About">
          <Select value={about} onChange={(e) => setAbout(e.target.value)} aria-label="Customer or quotation">
            <option value="">Choose a customer or quotation…</option>
            {customers.length > 0 && <optgroup label="Customers">{customers.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.label}</option>)}</optgroup>}
            {quotes.length > 0 && <optgroup label="Quotations">{quotes.map((q) => <option key={q.id} value={`q:${q.id}`}>{q.label}</option>)}</optgroup>}
          </Select>
        </Field>
        <Field label="Due">
          <Input type="date" value={date} min={addDays(today, -365)} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Note" hint="Optional">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} placeholder="e.g. Call to confirm flight times" />
        </Field>
      </div>
    </Dialog>
  );
}
