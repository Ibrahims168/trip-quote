"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Activity, Plus, Trash2, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer } from "@/components/ui/drawer";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { formatDate } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { deleteIncident, saveIncident } from "../ops-actions";

export interface AdminIncident { id: string; title: string; body: string; kind: "incident" | "maintenance"; status: string; impact: "none" | "minor" | "major"; components: string[]; starts_at: string; resolved_at: string | null }
type Draft = Omit<AdminIncident, "id" | "resolved_at"> & { id?: string };

const STATUSES = {
  incident: [["investigating", "Investigating"], ["identified", "Identified"], ["monitoring", "Monitoring"], ["resolved", "Resolved"]],
  maintenance: [["scheduled", "Scheduled"], ["in_progress", "In progress"], ["completed", "Completed"]],
} as const;
const local = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function IncidentManager({ incidents, components }: { incidents: AdminIncident[]; components: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const isDone = (s: string) => s === "resolved" || s === "completed";

  const open = (kind: "incident" | "maintenance") => setDraft({ title: "", body: "", kind, status: kind === "incident" ? "investigating" : "scheduled", impact: kind === "incident" ? "minor" : "none", components: [], starts_at: new Date().toISOString() });
  const save = () => draft && start(async () => {
    const r = await saveIncident({ ...draft, status: draft.status as "resolved", starts_at: new Date(draft.starts_at).toISOString() });
    if (!r.ok) return void toast.error(r.error);
    toast.success("Status updated — customers see it now");
    setDraft(null);
    router.refresh();
  });
  const remove = (i: AdminIncident) => confirm(`Delete “${i.title}”?`) && start(async () => { await deleteIncident(i.id); toast.success("Deleted"); router.refresh(); });

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Incidents & maintenance</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => open("maintenance")}><Wrench className="size-3.5" /> Schedule maintenance</Button>
          <Button size="sm" onClick={() => open("incident")}><Plus className="size-3.5" /> Report incident</Button>
        </div>
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {incidents.map((i) => (
          <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5">
            <button className="min-w-0 flex-1 text-left" onClick={() => setDraft({ ...i })}>
              <p className="flex items-center gap-2 font-medium">
                {i.kind === "maintenance" ? <Wrench className="size-4 text-sky-600" /> : <Activity className={cn("size-4", isDone(i.status) ? "text-muted-foreground" : "text-amber-600")} />}
                {i.title}
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", isDone(i.status) ? "bg-muted text-muted-foreground" : "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300")}>{i.status.replace("_", " ")}</span>
                {i.impact !== "none" && <span className={cn("text-[11px]", i.impact === "major" ? "text-danger" : "text-muted-foreground")}>{i.impact} impact</span>}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(i.starts_at, "en", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}{i.components.length > 0 && ` · ${i.components.join(", ")}`}{i.resolved_at && ` · ended ${formatDate(i.resolved_at, "en", { day: "numeric", month: "short" })}`}</p>
            </button>
            <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => remove(i)} disabled={pending}><Trash2 className="size-4" /></Button>
          </li>
        ))}
        {!incidents.length && <li className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing posted. Customers see “No incidents reported”.</li>}
      </ul>

      <Drawer open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Update" : draft?.kind === "maintenance" ? "Schedule maintenance" : "Report incident"}
        footer={<><Button variant="ghost" onClick={() => setDraft(null)}>Cancel</Button><Button onClick={save} loading={pending}>Publish update</Button></>}>
        {draft && (
          <div className="space-y-4 p-5">
            <Field label="Title"><Input value={draft.title} maxLength={200} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder={draft.kind === "incident" ? "PDF downloads are slow" : "Database upgrade"} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Status"><Select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>{STATUSES[draft.kind].map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Impact"><Select value={draft.impact} onChange={(e) => setDraft({ ...draft, impact: e.target.value as Draft["impact"] })}><option value="none">None</option><option value="minor">Minor</option><option value="major">Major</option></Select></Field>
            </div>
            <Field label={draft.kind === "maintenance" ? "Starts" : "Started"}><Input type="datetime-local" value={local(draft.starts_at)} onChange={(e) => e.target.value && setDraft({ ...draft, starts_at: new Date(e.target.value).toISOString() })} /></Field>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Affected components</legend>
              <div className="flex flex-wrap gap-2">
                {components.map((c) => {
                  const on = draft.components.includes(c);
                  return <button key={c} type="button" aria-pressed={on} onClick={() => setDraft({ ...draft, components: on ? draft.components.filter((x) => x !== c) : [...draft.components, c] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary-soft text-primary" : "hover:bg-muted")}>{c}</button>;
                })}
              </div>
            </fieldset>
            <Field label="Update for customers"><Textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} className="min-h-[120px]" maxLength={5000} placeholder="What's affected, what we're doing, and when to expect the next update." /></Field>
          </div>
        )}
      </Drawer>
    </>
  );
}
