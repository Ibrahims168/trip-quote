"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, ChevronDown, Copy, ExternalLink, History, MoreHorizontal, Pencil, Plus, RefreshCw, Sparkles, Trash2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Menu } from "@/components/ui/menu";
import { RelativeTime } from "@/components/ui/relative-time";
import type { IntegrationId } from "@/lib/integrations/catalog";
import { ACTIONS, TEMPLATES, TRIGGERS, draftFromTemplate, newStepId, requiredIntegrations, type AutomationTemplate } from "@/lib/integrations/workflow";
import type { AutomationView, RunView, UsageView } from "@/lib/integrations/types";
import { cn } from "@/lib/utils";
import { deleteAutomation, getRuns, setAutomationEnabled } from "./automation-actions";
import type { Draft } from "./automation-builder";
import { ActionIcon, RUN_LABEL, RunStatusDot, TriggerIcon } from "./automation-ui";
import { Switch } from "./parts";

const AutomationBuilder = dynamic(() => import("./automation-builder").then((m) => m.AutomationBuilder), { ssr: false });

const blank = (): Draft => ({ id: null, name: "", description: "", trigger: "quotation.accepted", trigger_config: {}, conditions: { match: "all", rules: [] }, actions: [], enabled: false, template_id: null });

export function AutomationsTab({ automations, runs: initialRuns, usage, connected, canManage, ready, focusRun }: {
  automations: AutomationView[]; runs: RunView[]; usage: UsageView; connected: Set<IntegrationId>; canManage: boolean; ready: boolean; focusRun: string | null;
}) {
  const router = useRouter();
  const [items, setItems] = useState(automations);
  const [runs, setRuns] = useState(initialRuns);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AutomationView | null>(null);
  const [deleting, startDelete] = useTransition();
  const [refreshing, startRefresh] = useTransition();
  const [filter, setFilter] = useState<string | null>(null);
  useEffect(() => setItems(automations), [automations]);
  useEffect(() => setRuns(initialRuns), [initialRuns]);

  const atLimit = usage.limits.maxAutomations !== null && items.length >= usage.limits.maxAutomations;
  const runsPct = usage.limits.monthlyRuns ? Math.min(100, (usage.runsUsed / usage.limits.monthlyRuns) * 100) : 0;
  const recent = runs.filter((r) => r.status !== "skipped" && r.status !== "running").slice(0, 50);
  const successRate = recent.length ? Math.round((recent.filter((r) => r.status === "success").length / recent.length) * 100) : null;
  const byId = useMemo(() => new Map(items.map((a) => [a.id, a])), [items]);

  const open = (a: AutomationView) => setEditing({ id: a.id, name: a.name, description: a.description ?? "", trigger: a.trigger, trigger_config: a.trigger_config ?? {}, conditions: a.conditions ?? { match: "all", rules: [] }, actions: a.actions ?? [], enabled: a.enabled, template_id: null });
  const duplicate = (a: AutomationView) => setEditing({ ...blank(), name: `${a.name} (copy)`.slice(0, 120), description: a.description ?? "", trigger: a.trigger, trigger_config: a.trigger_config, conditions: a.conditions, actions: a.actions.map((x) => ({ ...x, id: newStepId() })) });
  const fromTemplate = (t: AutomationTemplate) => setEditing({ ...blank(), ...draftFromTemplate(t, newStepId) });

  const toggle = async (a: AutomationView, enabled: boolean) => {
    setBusy(a.id);
    setItems((xs) => xs.map((x) => (x.id === a.id ? { ...x, enabled } : x)));
    const res = await setAutomationEnabled(a.id, enabled);
    setBusy(null);
    if (!res.ok) {
      setItems((xs) => xs.map((x) => (x.id === a.id ? { ...x, enabled: !enabled } : x)));
      return void toast.error(res.error);
    }
    toast.success(enabled ? `“${a.name}” is on` : `“${a.name}” is off`);
    router.refresh();
  };

  const reloadRuns = () => startRefresh(async () => {
    const r = await getRuns(null);
    if (r.ok) setRuns(r.runs); else toast.error(r.error);
  });

  if (!ready) {
    return <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-[13.5px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">Automations need the latest database update (<code>20261209000000_integrations.sql</code>). Apply it in Supabase, then reload this page.</div>;
  }

  return (
    <div className="space-y-10">
      {/* Usage */}
      <section className="grid gap-3 sm:grid-cols-3">
        <Meter label="Runs this month" value={usage.runsUsed.toLocaleString("en")} of={usage.limits.monthlyRuns === null ? "Unlimited" : usage.limits.monthlyRuns.toLocaleString("en")} pct={runsPct} warn={runsPct >= 80} />
        <Meter label="Automations" value={String(items.length)} of={usage.limits.maxAutomations === null ? "Unlimited" : String(usage.limits.maxAutomations)} pct={usage.limits.maxAutomations ? (items.length / usage.limits.maxAutomations) * 100 : 0} warn={atLimit} />
        <div className="rounded-xl border bg-card p-4">
          <p className="text-[12px] text-muted-foreground">Success rate · last {recent.length || "—"} runs</p>
          <p className={cn("mt-1 text-2xl font-semibold tabular-nums tracking-tight", successRate !== null && successRate < 90 && "text-amber-600 dark:text-amber-400")}>{successRate === null ? "—" : `${successRate}%`}</p>
          <p className="mt-1 text-[12px] text-muted-foreground">Failed steps retry automatically.</p>
        </div>
      </section>
      {(atLimit || runsPct >= 80) && (
        <p className="-mt-6 text-[13px] text-muted-foreground">{atLimit ? "You've reached your plan's automation limit." : "You're close to this month's run limit."} <Link href="/dashboard/billing" className="font-medium text-primary hover:underline">Compare plans</Link></p>
      )}

      {/* Automations */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">Your automations</h2>
            <p className="text-[13px] text-muted-foreground">When something happens in TripQuote, do the follow-up work for you.</p>
          </div>
          {canManage && <Button size="sm" onClick={() => setEditing(blank())} disabled={atLimit}><Plus className="size-4" /> New automation</Button>}
        </div>
        {items.length === 0 ? (
          <div className="flex animate-fade-up flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary"><Workflow className="size-5" /></span>
            <p className="mt-4 font-medium">No automations yet</p>
            <p className="mt-1 max-w-sm text-sm text-muted-foreground">Start from a template below, or build your own with a trigger, optional conditions and one or more actions.</p>
            {canManage && <Button size="sm" className="mt-5" onClick={() => setEditing(blank())}><Plus className="size-4" /> Build from scratch</Button>}
          </div>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2">
            {items.map((a, i) => {
              const needs = requiredIntegrations(a.actions).filter((x) => !connected.has(x));
              return (
                <li key={a.id} className={cn("group animate-fade-up rounded-xl border bg-card p-4 transition-[border-color,box-shadow] hover:shadow-[0_8px_24px_-14px_rgba(0,0,0,0.2)]", a.enabled && "border-primary/25")} style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                  <div className="flex items-start gap-3">
                    <TriggerIcon trigger={a.trigger} />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => canManage && open(a)} className="block max-w-full truncate text-start text-[14.5px] font-semibold tracking-tight hover:underline" disabled={!canManage}>{a.name}</button>
                      <p className="truncate text-[12.5px] text-muted-foreground">{TRIGGERS[a.trigger].label}{a.trigger === "departure.upcoming" ? ` · ${a.trigger_config.days_before ?? 7} days before` : ""}{a.conditions?.rules?.length ? ` · ${a.conditions.rules.length} condition${a.conditions.rules.length === 1 ? "" : "s"}` : ""}</p>
                    </div>
                    <Switch checked={a.enabled} onChange={(v) => toggle(a, v)} disabled={!canManage} busy={busy === a.id} label={`${a.enabled ? "Turn off" : "Turn on"} ${a.name}`} />
                    {canManage && (
                      <Menu label="Automation actions" items={[
                        { label: "Edit", icon: Pencil, onSelect: () => open(a) },
                        { label: "Duplicate", icon: Copy, onSelect: () => duplicate(a), disabled: atLimit },
                        { label: "View runs", icon: History, onSelect: () => { setFilter(a.id); document.getElementById("runs")?.scrollIntoView({ behavior: "smooth" }); } },
                        { type: "separator" },
                        { label: "Delete", icon: Trash2, danger: true, onSelect: () => setConfirmDelete(a) },
                      ]} trigger={({ ref, props }) => <button ref={ref} {...props} className="-me-1 grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><MoreHorizontal className="size-4" /></button>} />
                    )}
                  </div>
                  {/* Flow chips */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                    <TriggerIcon trigger={a.trigger} size="sm" />
                    {a.actions.map((x) => (
                      <span key={x.id} className="flex items-center gap-1.5">
                        <ArrowRight className="size-3 text-muted-foreground/60" />
                        <span title={ACTIONS[x.type].label}><ActionIcon type={x.type} config={x.config} size="sm" /></span>
                      </span>
                    ))}
                  </div>
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[12px] text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <RunStatusDot status={a.last_status} />
                      {a.last_run_at ? <>{RUN_LABEL[a.last_status ?? ""] ?? "Ran"} <RelativeTime iso={a.last_run_at} /></> : "Hasn't run yet"}
                    </span>
                    <span className="tabular-nums">{a.run_count.toLocaleString("en")} run{a.run_count === 1 ? "" : "s"}</span>
                  </div>
                  {needs.length > 0 && <p className="mt-2 text-[12px] text-amber-700 dark:text-amber-400">Needs {needs.map((n) => n.replace(/-/g, " ")).join(", ")} connected</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Templates */}
      {canManage && (
        <section>
          <div className="mb-4 flex items-baseline gap-2">
            <h2 className="text-[15px] font-semibold tracking-tight">Templates for travel agencies</h2>
            <Sparkles className="size-3.5 text-primary" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {TEMPLATES.map((t, i) => {
              const needs = [...new Set(t.actions.flatMap((a) => ACTIONS[a.type].integrations.length ? [ACTIONS[a.type].providerKey ? String(a.config?.[ACTIONS[a.type].providerKey!] ?? ACTIONS[a.type].integrations[0]) : ACTIONS[a.type].integrations[0]!] : []))] as IntegrationId[];
              const ready = needs.every((n) => connected.has(n));
              return (
                <button key={t.id} type="button" disabled={atLimit} onClick={() => fromTemplate(t)}
                  className="group flex animate-fade-up flex-col rounded-xl border bg-card p-4 text-start transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_10px_28px_-16px_rgba(0,0,0,0.25)] disabled:opacity-50"
                  style={{ animationDelay: `${i * 35}ms` }}>
                  <div className="flex items-center gap-1.5">
                    <TriggerIcon trigger={t.trigger} size="sm" />
                    {t.actions.map((a, j) => <span key={j} className="flex items-center gap-1.5"><ArrowRight className="size-3 text-muted-foreground/50" /><ActionIcon type={a.type} config={a.config ?? {}} size="sm" /></span>)}
                  </div>
                  <p className="mt-3 text-[13.5px] font-semibold tracking-tight">{t.name}</p>
                  <p className="mt-1 flex-1 text-[12.5px] leading-snug text-muted-foreground">{t.description}</p>
                  <p className={cn("mt-3 text-[11.5px] font-medium", ready ? "text-success" : "text-muted-foreground")}>{ready ? "Ready to use" : `Uses ${needs.filter((n) => !connected.has(n)).map((n) => n.replace(/-/g, " ")).join(", ")}`}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Runs */}
      <section id="runs" className="scroll-mt-28">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[15px] font-semibold tracking-tight">Run history</h2>
            {filter && byId.get(filter) && <button type="button" onClick={() => setFilter(null)} className="rounded-full border px-2 py-0.5 text-[12px] text-muted-foreground hover:text-foreground">{byId.get(filter)!.name} ✕</button>}
          </div>
          <Button size="sm" variant="ghost" onClick={reloadRuns} loading={refreshing}><RefreshCw className="size-3.5" /> Refresh</Button>
        </div>
        <RunList runs={filter ? runs.filter((r) => r.automation_id === filter) : runs} names={byId} focus={focusRun} />
      </section>

      {editing && (
        <AutomationBuilder
          initial={editing}
          connected={connected}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}

      <Dialog open={confirmDelete !== null} onClose={() => setConfirmDelete(null)} title="Delete automation?" description={confirmDelete?.name}
        footer={<><Button variant="ghost" size="sm" onClick={() => setConfirmDelete(null)}>Cancel</Button><Button variant="danger" size="sm" loading={deleting} onClick={() => startDelete(async () => {
          const a = confirmDelete!;
          const r = await deleteAutomation(a.id);
          if (!r.ok) return void toast.error(r.error);
          setItems((xs) => xs.filter((x) => x.id !== a.id));
          setConfirmDelete(null);
          toast.success("Automation deleted");
          router.refresh();
        })}>Delete</Button></>}>
        <p className="text-[13.5px] text-muted-foreground">It stops running immediately. Its run history is deleted too.</p>
      </Dialog>
    </div>
  );
}

function Meter({ label, value, of, pct, warn }: { label: string; value: string; of: string; pct: number; warn?: boolean }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}<span className="ms-1 text-[13px] font-normal text-muted-foreground">/ {of}</span></p>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", warn ? "bg-amber-500" : "bg-primary")} style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} />
      </div>
    </div>
  );
}

function RunList({ runs, names, focus }: { runs: RunView[]; names: Map<string, AutomationView>; focus: string | null }) {
  const [open, setOpen] = useState<string | null>(focus);
  if (!runs.length) return <p className="rounded-xl border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">No runs yet. When an automation runs, every step and its result shows up here.</p>;
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {runs.map((r) => {
        const isOpen = open === r.id;
        return (
          <li key={r.id}>
            <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-start transition-colors hover:bg-muted/30">
              <RunStatusDot status={r.status} />
              <span className="min-w-0 flex-1 basis-48">
                <span className="block truncate text-[13.5px] font-medium">{names.get(r.automation_id)?.name ?? "Deleted automation"}</span>
                <span className="block truncate text-[12px] text-muted-foreground">{TRIGGERS[r.trigger]?.label ?? r.trigger}{r.subject?.label ? ` · ${r.subject.label}` : ""}</span>
              </span>
              <span className={cn("text-[12px] font-medium", r.status === "success" ? "text-success" : r.status === "failed" ? "text-danger" : r.status === "partial" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>{RUN_LABEL[r.status]}</span>
              <span className="w-24 text-end text-[12px] text-muted-foreground"><RelativeTime iso={r.started_at} /></span>
              <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
            </button>
            {isOpen && (
              <div className="animate-fade-up border-t bg-muted/20 px-4 py-3">
                {r.status === "skipped" && <p className="text-[13px] text-muted-foreground">{r.error ?? "Skipped."}</p>}
                <ol className="space-y-2">
                  {r.steps.map((s, i) => (
                    <li key={`${s.id}-${i}`} className="flex items-start gap-2.5 text-[13px]">
                      <RunStatusDot status={s.status === "success" ? "success" : s.status === "failed" ? "failed" : null} />
                      <div className="-mt-1 min-w-0 flex-1">
                        <p>{ACTIONS[s.type as keyof typeof ACTIONS]?.label ?? s.type}: <span className="text-muted-foreground">{s.detail}</span></p>
                        {s.error && <p className="text-[12.5px] text-danger">{s.error}</p>}
                        {s.link && <a href={s.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline">Open <ExternalLink className="size-3" /></a>}
                      </div>
                    </li>
                  ))}
                </ol>
                {r.next_retry_at && <p className="mt-2 text-[12px] text-muted-foreground">Failed steps retry <RelativeTime iso={r.next_retry_at} /> (attempt {r.attempts + 1}).</p>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
