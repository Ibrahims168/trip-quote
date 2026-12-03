"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, Braces, Check, CheckCircle2, Filter, FlaskConical, Plus, Trash2, X, XCircle, Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { getIntegration, type IntegrationId } from "@/lib/integrations/catalog";
import {
  ACTIONS, OPERATORS_BY_TYPE, OPERATOR_LABELS, TRIGGERS, TRIGGER_IDS, actionIntegration, actionsFor, defaultActionConfig, fieldsFor, newStepId,
  operatorNeedsValue, renderTemplate, validateAutomation, variablesFor,
  type ActionField, type ActionType, type ConditionRule, type Conditions, type TriggerId, type WorkflowAction, type WorkflowContext,
} from "@/lib/integrations/workflow";
import { cn } from "@/lib/utils";
import { previewAutomationDraft, saveAutomation } from "./automation-actions";
import { ActionIcon, TriggerIcon } from "./automation-ui";
import { Switch } from "./parts";

export interface Draft {
  id: string | null;
  name: string;
  description: string;
  trigger: TriggerId;
  trigger_config: Record<string, number>;
  conditions: Conditions;
  actions: WorkflowAction[];
  enabled: boolean;
  template_id: string | null;
}

type Sel = { kind: "trigger" } | { kind: "conditions" } | { kind: "action"; id: string };

/** Sample values for live message previews in the inspector. */
const SAMPLE: WorkflowContext = {
  agency: { name: "Your agency", email: "hello@agency.com", phone: "" },
  quote: { id: "", reference: "TQ-1042", title: "Bali Honeymoon", destination: "Ubud, Bali", status: "accepted", total: 4850, currency: "USD", start_date: "2027-03-14", end_date: "2027-03-24", travelers: 2, valid_until: "2027-01-10", link: "https://tripquote.app/q/…", booking_reference: "BK-88213", tags: [] },
  customer: { id: "", name: "Sara Cohen", first_name: "Sara", email: "sara@example.com", phone: "+44 7700 900123", country: "United Kingdom", tags: ["VIP"] },
  payment: { id: "", label: "Deposit", amount: 1455, currency: "USD", due_date: "2027-01-20", status: "pending", days_overdue: 3 },
  days_until: 3,
};

export function AutomationBuilder({ initial, connected, onClose, onSaved }: {
  initial: Draft; connected: Set<IntegrationId>; onClose: () => void; onSaved: (id: string) => void;
}) {
  const [d, setD] = useState<Draft>(initial);
  const [sel, setSel] = useState<Sel | null>({ kind: "trigger" });
  const [picker, setPicker] = useState<number | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewAutomationDraft>> | null>(null);
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  const [mounted, setMounted] = useState(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const check = useMemo(() => validateAutomation(d), [d]);

  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  const tryClose = () => (dirty ? setConfirmClose(true) : onClose());
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) { e.preventDefault(); if (sel && window.innerWidth < 1024) setSel(null); else tryClose(); }
      if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); save(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const setTrigger = (t: TriggerId) => setD((x) => {
    const fields = new Set(fieldsFor(t).map((f) => f.key));
    const cfg = TRIGGERS[t].config;
    const trigger_config: Record<string, number> = cfg ? { [cfg.key]: x.trigger_config[cfg.key] ?? cfg.default } : {};
    return { ...x, trigger: t, trigger_config, conditions: { ...x.conditions, rules: x.conditions.rules.filter((r) => fields.has(r.field)) } };
  });
  const updateAction = (id: string, patch: Partial<WorkflowAction>) => setD((x) => ({ ...x, actions: x.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
  const moveAction = (i: number, dir: -1 | 1) => setD((x) => {
    const a = [...x.actions];
    const j = i + dir;
    if (j < 0 || j >= a.length) return x;
    [a[i], a[j]] = [a[j]!, a[i]!];
    return { ...x, actions: a };
  });
  const removeAction = (id: string) => { setD((x) => ({ ...x, actions: x.actions.filter((a) => a.id !== id) })); setSel(null); };
  const addAction = (type: ActionType, at: number) => {
    const step: WorkflowAction = { id: newStepId(), type, config: defaultActionConfig(type) };
    // Pre-select a connected provider for multi-provider actions.
    const def = ACTIONS[type];
    if (def.providerKey) {
      const pick = def.integrations.find((i) => connected.has(i));
      if (pick) step.config[def.providerKey] = pick;
    }
    setD((x) => { const a = [...x.actions]; a.splice(at, 0, step); return { ...x, actions: a }; });
    setPicker(null);
    setSel({ kind: "action", id: step.id });
  };

  function save() {
    if (!check.ok) return void toast.error(check.error);
    startSave(async () => {
      const res = await saveAutomation(d);
      if (!res.ok) return void toast.error(res.error);
      if (res.warning) toast.warning(res.warning); else toast.success(d.id ? "Automation saved" : "Automation created", { description: d.enabled ? "It's on and will run on the next matching event." : "It's off. Turn it on when you're ready." });
      onSaved(res.id);
    });
  }
  const test = () => startTest(async () => setPreview(await previewAutomationDraft(d)));

  const selectedAction = sel?.kind === "action" ? d.actions.find((a) => a.id === sel.id) : undefined;
  const missing = (a: WorkflowAction) => { const i = actionIntegration(a.type, a.config); return i && !connected.has(i) ? i : null; };

  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex animate-[fade-up_220ms_cubic-bezier(0.2,0.7,0.2,1)_both] flex-col bg-background" role="dialog" aria-modal="true" aria-label="Automation builder">
      {/* Top bar */}
      <header className="flex items-center gap-2 border-b bg-background/90 px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-5">
        <Button variant="ghost" size="icon" onClick={tryClose} aria-label="Close builder"><ArrowLeft className="size-4" /></Button>
        <div className="min-w-0 flex-1">
          <input
            value={d.name}
            onChange={(e) => setD((x) => ({ ...x, name: e.target.value.slice(0, 120) }))}
            placeholder="Name this automation"
            aria-label="Automation name"
            className="w-full truncate rounded-md bg-transparent px-1.5 py-1 text-[15px] font-semibold tracking-tight outline-none hover:bg-muted/60 focus:bg-muted/60"
          />
          <p className={cn("hidden px-1.5 text-[11.5px] sm:block", check.ok ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400")}>{check.ok ? (dirty ? "Unsaved changes" : "All changes saved") : check.error}</p>
        </div>
        <label className="hidden items-center gap-2 text-[13px] text-muted-foreground sm:flex">
          {d.enabled ? "On" : "Off"}
          <Switch checked={d.enabled} onChange={(v) => setD((x) => ({ ...x, enabled: v }))} label="Turn automation on" />
        </label>
        <Button variant="outline" size="sm" onClick={test} loading={testing} disabled={!check.ok}><FlaskConical className="size-3.5" /><span className="hidden sm:inline">Test run</span></Button>
        <Button size="sm" onClick={save} loading={saving}><Check className="size-3.5" /> Save</Button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Canvas */}
        <div className="flow-canvas min-w-0 flex-1 overflow-y-auto px-4 py-8 sm:py-10" onClick={(e) => { if (e.target === e.currentTarget) setSel(null); }}>
          <div className="mx-auto flex max-w-[440px] flex-col items-stretch">
            <Node
              active={sel?.kind === "trigger"}
              onClick={() => setSel({ kind: "trigger" })}
              eyebrow="When this happens"
              icon={<TriggerIcon trigger={d.trigger} />}
              title={TRIGGERS[d.trigger].label}
              body={d.trigger === "departure.upcoming" ? `${d.trigger_config.days_before ?? 7} days before departure` : TRIGGERS[d.trigger].description}
              accent
            />
            <Connector />
            <Node
              active={sel?.kind === "conditions"}
              onClick={() => setSel({ kind: "conditions" })}
              eyebrow="Only continue if"
              icon={<span className="grid size-10 place-items-center rounded-xl border bg-card text-muted-foreground"><Filter className="size-[18px]" /></span>}
              title={d.conditions.rules.length ? `${d.conditions.match === "all" ? "All" : "Any"} of ${d.conditions.rules.length} condition${d.conditions.rules.length === 1 ? "" : "s"}` : "No conditions"}
              body={d.conditions.rules.length ? d.conditions.rules.map((r) => ruleText(d.trigger, r)).join(d.conditions.match === "all" ? " · and " : " · or ") : "Runs every time. Add conditions to narrow it down."}
              muted={!d.conditions.rules.length}
            />
            {d.actions.map((a, i) => {
              const m = missing(a);
              return (
                <div key={a.id} className="flex flex-col items-stretch">
                  <Connector onAdd={() => setPicker(i)} />
                  <Node
                    active={sel?.kind === "action" && sel.id === a.id}
                    onClick={() => setSel({ kind: "action", id: a.id })}
                    eyebrow={`Step ${i + 1}`}
                    icon={<ActionIcon type={a.type} config={a.config} />}
                    title={ACTIONS[a.type].label}
                    body={summary(a)}
                    warning={m ? `${getIntegration(m)!.name} isn't connected` : undefined}
                    tools={
                      <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 max-lg:opacity-100">
                        <IconBtn label="Move up" disabled={i === 0} onClick={() => moveAction(i, -1)}><ArrowUp className="size-3.5" /></IconBtn>
                        <IconBtn label="Move down" disabled={i === d.actions.length - 1} onClick={() => moveAction(i, 1)}><ArrowDown className="size-3.5" /></IconBtn>
                        <IconBtn label="Delete step" danger onClick={() => removeAction(a.id)}><Trash2 className="size-3.5" /></IconBtn>
                      </span>
                    }
                  />
                </div>
              );
            })}
            <Connector end />
            <button
              type="button"
              onClick={() => setPicker(d.actions.length)}
              disabled={d.actions.length >= 10}
              className="group flex items-center justify-center gap-2 rounded-xl border border-dashed bg-card/60 px-4 py-3.5 text-[13px] font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary-soft/40 hover:text-primary disabled:opacity-50"
            >
              <Plus className="size-4 transition-transform group-hover:rotate-90" /> {d.actions.length ? "Add another action" : "Add an action"}
            </button>
            {d.actions.length >= 10 && <p className="mt-2 text-center text-[12px] text-muted-foreground">Up to 10 actions per automation.</p>}
          </div>
        </div>

        {/* Inspector */}
        {sel && (
          <aside className="fixed inset-x-0 bottom-0 z-10 max-h-[78dvh] animate-[fade-up_200ms_ease-out_both] overflow-y-auto rounded-t-2xl border-t bg-card shadow-[0_-12px_40px_-12px_rgba(0,0,0,0.25)] lg:static lg:max-h-none lg:w-[400px] lg:shrink-0 lg:animate-none lg:rounded-none lg:border-s lg:border-t-0 lg:shadow-none">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-card/95 px-5 py-3 backdrop-blur">
              <p className="text-[13px] font-semibold">{sel.kind === "trigger" ? "Trigger" : sel.kind === "conditions" ? "Conditions" : selectedAction ? ACTIONS[selectedAction.type].label : "Step"}</p>
              <button type="button" onClick={() => setSel(null)} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close panel"><X className="size-4" /></button>
            </div>
            <div className="p-5">
              {sel.kind === "trigger" && <TriggerPanel d={d} setTrigger={setTrigger} setDays={(n) => setD((x) => ({ ...x, trigger_config: { days_before: n } }))} setDescription={(v) => setD((x) => ({ ...x, description: v }))} />}
              {sel.kind === "conditions" && <ConditionsPanel trigger={d.trigger} value={d.conditions} onChange={(c) => setD((x) => ({ ...x, conditions: c }))} />}
              {selectedAction && <ActionPanel trigger={d.trigger} action={selectedAction} connected={connected} onChange={(config) => updateAction(selectedAction.id, { config })} onRemove={() => removeAction(selectedAction.id)} />}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile footer toggle */}
      <div className="flex items-center justify-between border-t px-4 py-2.5 text-[13px] sm:hidden">
        <span className={cn(check.ok ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400", "truncate pe-3")}>{check.ok ? (dirty ? "Unsaved changes" : "Saved") : check.error}</span>
        <label className="flex items-center gap-2">{d.enabled ? "On" : "Off"}<Switch checked={d.enabled} onChange={(v) => setD((x) => ({ ...x, enabled: v }))} label="Turn automation on" /></label>
      </div>

      <ActionPicker open={picker !== null} trigger={d.trigger} connected={connected} onClose={() => setPicker(null)} onPick={(t) => addAction(t, picker ?? d.actions.length)} />

      <Dialog open={confirmClose} onClose={() => setConfirmClose(false)} title="Discard changes?" description="Your edits to this automation haven't been saved."
        footer={<><Button variant="ghost" size="sm" onClick={() => setConfirmClose(false)}>Keep editing</Button><Button variant="danger" size="sm" onClick={onClose}>Discard</Button></>}>
        <p className="text-[13.5px] text-muted-foreground">Closing now loses the changes you made.</p>
      </Dialog>

      <Dialog open={preview !== null} onClose={() => setPreview(null)} title="Test run" description="A dry run against your latest matching record. Nothing was sent." wide>
        {preview && !preview.ok && <p className="text-[13.5px] text-danger">{preview.error}</p>}
        {preview?.ok && (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/30 px-3.5 py-3 text-[13px]">
              <p className="text-muted-foreground">Sample record</p>
              <p className="font-medium">{preview.preview.subjectLabel ?? "None yet"}</p>
              {preview.preview.note && <p className="mt-1 text-[12px] text-muted-foreground">{preview.preview.note}</p>}
            </div>
            {preview.preview.subjectLabel && (
              <p className={cn("flex items-center gap-2 text-[13px] font-medium", preview.preview.matches ? "text-success" : "text-amber-700 dark:text-amber-400")}>
                {preview.preview.matches ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
                {preview.preview.matches ? "Conditions match. These steps would run:" : "Conditions don't match this record, so nothing would run. Steps for reference:"}
              </p>
            )}
            <ol className="space-y-2">
              {preview.preview.steps.map((s, i) => {
                const a = d.actions.find((x) => x.id === s.id);
                return (
                  <li key={s.id} className="flex items-start gap-3 rounded-lg border px-3.5 py-3">
                    {a ? <ActionIcon type={a.type} config={a.config} size="sm" /> : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11.5px] text-muted-foreground">Step {i + 1}</p>
                      <p className="text-[13px]">{s.summary}</p>
                      {s.problem && <p className="mt-1 flex items-center gap-1.5 text-[12px] text-danger"><XCircle className="size-3.5" /> {s.problem}</p>}
                    </div>
                    {s.ready && <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Ready" />}
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </Dialog>
    </div>,
    document.body,
  );
}

// ── Canvas pieces ───────────────────────────────────────────────────

function Node({ eyebrow, icon, title, body, active, onClick, accent, muted, warning, tools }: {
  eyebrow: string; icon: React.ReactNode; title: string; body: string; active: boolean; onClick: () => void; accent?: boolean; muted?: boolean; warning?: string; tools?: React.ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }}
      aria-pressed={active}
      className={cn(
        "group relative cursor-pointer rounded-xl border bg-card p-4 text-start shadow-[0_1px_2px_rgba(0,0,0,0.04)] outline-none transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-px hover:shadow-[0_8px_24px_-14px_rgba(0,0,0,0.25)] focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-primary/60 ring-[3px] ring-primary/15",
        accent && "bg-gradient-to-b from-primary-soft/60 to-card",
        warning && !active && "border-amber-300 dark:border-amber-800",
      )}
    >
      <div className="flex items-start gap-3">
        {icon}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{eyebrow}</p>
            {tools}
          </div>
          <p className="mt-0.5 text-[14px] font-semibold tracking-tight">{title}</p>
          <p className={cn("mt-0.5 line-clamp-2 text-[12.5px] leading-snug", muted ? "text-muted-foreground/80" : "text-muted-foreground")}>{body}</p>
          {warning && <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-amber-700 dark:text-amber-400"><AlertTriangle className="size-3.5" /> {warning}</p>}
        </div>
      </div>
    </div>
  );
}

function Connector({ onAdd, end }: { onAdd?: () => void; end?: boolean }) {
  return (
    <div className="relative flex h-10 justify-center" aria-hidden={!onAdd}>
      <span className="flow-line absolute inset-y-0 w-0.5" />
      {onAdd && (
        <button type="button" onClick={onAdd} aria-label="Insert a step here" className="relative z-10 my-auto grid size-6 place-items-center rounded-full border bg-card text-muted-foreground opacity-0 shadow-sm transition-[opacity,transform,color] hover:scale-110 hover:text-primary focus-visible:opacity-100 [div:hover>&]:opacity-100 max-lg:opacity-100">
          <Plus className="size-3.5" />
        </button>
      )}
      {end && <span className="absolute bottom-0 size-1.5 translate-y-1/2 rounded-full bg-primary/50" />}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={cn("grid size-6 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted disabled:opacity-30", danger ? "hover:text-danger" : "hover:text-foreground")}>
      {children}
    </button>
  );
}

function summary(a: WorkflowAction): string {
  const c = a.config;
  const preview = (k: string) => renderTemplate(String(c[k] ?? ""), SAMPLE).replace(/\s+/g, " ").trim();
  switch (a.type) {
    case "notify_team": return preview("title") || "In-app notification";
    case "create_follow_up": return `Due ${Number(c.days) === 0 ? "the same day" : `after ${c.days} day${Number(c.days) === 1 ? "" : "s"}`}${c.note ? ` · ${preview("note")}` : ""}`;
    case "send_email": return `${c.to === "agency" ? "To your agency" : "To the customer"} · ${preview("subject")}`;
    case "send_whatsapp": return c.template ? `Template “${c.template}” to the customer` : "Choose an approved template";
    case "send_telegram": return `${c.to === "customer" ? "To the customer" : "To team chats"} · ${preview("message")}`;
    case "create_calendar_event": return `${({ trip: "Whole trip", departure: "Departure day", return: "Return day", payment_due: "Payment due date" } as Record<string, string>)[String(c.when)]} · ${preview("title")}`;
    case "append_sheet_row": return "Adds a row to your TripQuote spreadsheet";
    case "save_to_drive": return "Saves the client-facing quotation as a Google Doc";
    case "send_webhook": return `Signed event to ${c.target === "make" ? "Make" : "Zapier"}`;
  }
}

function ruleText(trigger: TriggerId, r: ConditionRule) {
  const f = fieldsFor(trigger).find((x) => x.key === r.field);
  return `${f?.label ?? r.field} ${OPERATOR_LABELS[r.op]}${operatorNeedsValue(r.op) ? ` ${r.value ?? "…"}` : ""}`;
}

// ── Inspector panels ────────────────────────────────────────────────

const Label = ({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) => <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium">{children}</label>;

function TriggerPanel({ d, setTrigger, setDays, setDescription }: { d: Draft; setTrigger: (t: TriggerId) => void; setDays: (n: number) => void; setDescription: (v: string) => void }) {
  const cfg = TRIGGERS[d.trigger].config;
  return (
    <div className="space-y-5">
      <div role="radiogroup" aria-label="Trigger" className="grid gap-2">
        {TRIGGER_IDS.map((t) => (
          <button key={t} type="button" role="radio" aria-checked={d.trigger === t} onClick={() => setTrigger(t)}
            className={cn("flex items-start gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors", d.trigger === t ? "border-primary/60 bg-primary-soft/40" : "hover:bg-muted/50")}>
            <TriggerIcon trigger={t} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">{TRIGGERS[t].label}</span>
              <span className="block text-[12px] leading-snug text-muted-foreground">{TRIGGERS[t].description}</span>
            </span>
            {d.trigger === t && <Check className="mt-0.5 size-4 shrink-0 text-primary" />}
          </button>
        ))}
      </div>
      {cfg && (
        <div>
          <Label htmlFor="days-before">{cfg.label}</Label>
          <div className="flex max-w-[200px] items-center rounded-md border bg-card focus-within:border-ring/60 focus-within:ring-[3px] focus-within:ring-ring/15">
            <input id="days-before" type="number" min={cfg.min} max={cfg.max} value={d.trigger_config.days_before ?? cfg.default} onChange={(e) => setDays(Math.min(cfg.max, Math.max(cfg.min, Number(e.target.value) || 0)))} className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm tabular-nums outline-none" />
            <span className="pe-3 text-[12.5px] text-muted-foreground">{cfg.suffix}</span>
          </div>
          <p className="mt-1.5 text-[12px] text-muted-foreground">Checked once a day for accepted or booked trips.</p>
        </div>
      )}
      <div>
        <Label htmlFor="auto-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Textarea id="auto-desc" value={d.description} maxLength={500} onChange={(e) => setDescription(e.target.value)} placeholder="What this automation is for" className="min-h-[72px]" />
      </div>
    </div>
  );
}

function ConditionsPanel({ trigger, value, onChange }: { trigger: TriggerId; value: Conditions; onChange: (c: Conditions) => void }) {
  const fields = fieldsFor(trigger);
  const setRule = (i: number, patch: Partial<ConditionRule>) => onChange({ ...value, rules: value.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  return (
    <div className="space-y-4">
      <p className="text-[13px] text-muted-foreground">The actions only run when the record matches.</p>
      {value.rules.length > 1 && (
        <div className="inline-flex rounded-lg border bg-muted/50 p-0.5 text-[12.5px]">
          {(["all", "any"] as const).map((m) => (
            <button key={m} type="button" onClick={() => onChange({ ...value, match: m })} className={cn("rounded-md px-3 py-1 font-medium transition-colors", value.match === m ? "bg-card shadow-sm" : "text-muted-foreground")}>{m === "all" ? "Match all" : "Match any"}</button>
          ))}
        </div>
      )}
      {value.rules.map((r, i) => {
        const f = fields.find((x) => x.key === r.field) ?? fields[0]!;
        const ops = OPERATORS_BY_TYPE[f.type];
        return (
          <div key={i} className="animate-fade-up space-y-2 rounded-lg border bg-muted/20 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{i === 0 ? "If" : value.match === "all" ? "And" : "Or"}</span>
              <button type="button" onClick={() => onChange({ ...value, rules: value.rules.filter((_, j) => j !== i) })} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-danger" aria-label="Remove condition"><Trash2 className="size-3.5" /></button>
            </div>
            <Select aria-label="Field" value={r.field} onChange={(e) => { const nf = fields.find((x) => x.key === e.target.value)!; setRule(i, { field: nf.key, op: OPERATORS_BY_TYPE[nf.type][0]!, value: "" }); }}>
              {fields.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </Select>
            <div className="flex gap-2">
              <Select aria-label="Operator" value={r.op} onChange={(e) => setRule(i, { op: e.target.value as ConditionRule["op"] })} className="flex-1">
                {ops.map((o) => <option key={o} value={o}>{OPERATOR_LABELS[o]}</option>)}
              </Select>
              {operatorNeedsValue(r.op) && (
                <Input aria-label="Value" type={f.type === "number" ? "number" : "text"} value={String(r.value ?? "")} onChange={(e) => setRule(i, { value: e.target.value })} placeholder={f.type === "list" ? "tag" : f.type === "number" ? "0" : "value"} className="flex-1" />
              )}
            </div>
          </div>
        );
      })}
      <Button type="button" variant="outline" size="sm" disabled={value.rules.length >= 10} onClick={() => onChange({ ...value, rules: [...value.rules, { field: fields[0]!.key, op: OPERATORS_BY_TYPE[fields[0]!.type][0]!, value: "" }] })}>
        <Plus className="size-3.5" /> Add condition
      </Button>
    </div>
  );
}

function ActionPanel({ trigger, action, connected, onChange, onRemove }: { trigger: TriggerId; action: WorkflowAction; connected: Set<IntegrationId>; onChange: (c: Record<string, string | number>) => void; onRemove: () => void }) {
  const def = ACTIONS[action.type];
  const integration = actionIntegration(action.type, action.config);
  const vars = variablesFor(trigger);
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <ActionIcon type={action.type} config={action.config} />
        <p className="text-[13px] leading-relaxed text-muted-foreground">{def.description}</p>
      </div>
      {integration && !connected.has(integration) && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-3 text-[13px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{getIntegration(integration)!.name} isn&apos;t connected. You can save, but the automation can&apos;t be turned on until it is. <a href={`/dashboard/extensions?i=${integration}`} target="_blank" rel="noreferrer" className="font-medium underline">Connect it</a></span>
        </div>
      )}
      {def.fields.map((f) => <ActionInput key={f.key} field={f} value={action.config[f.key] ?? ""} vars={vars} connected={connected} onChange={(v) => onChange({ ...action.config, [f.key]: v })} />)}
      {def.fields.length === 0 && <p className="rounded-lg bg-muted/40 px-3.5 py-3 text-[13px] text-muted-foreground">Nothing to configure. This step uses the record that triggered the automation.</p>}
      {action.type === "send_whatsapp" && <p className="text-[12px] text-muted-foreground">Only sent to customers who opted in. Others are skipped and shown in the run log.</p>}
      <div className="border-t pt-4"><Button variant="ghost" size="sm" className="text-danger hover:bg-danger/10" onClick={onRemove}><Trash2 className="size-3.5" /> Delete step</Button></div>
    </div>
  );
}

function ActionInput({ field: f, value, vars, connected, onChange }: { field: ActionField; value: string | number; vars: { key: string; label: string }[]; connected: Set<IntegrationId>; onChange: (v: string | number) => void }) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const id = `af-${f.key}`;
  const insert = (key: string) => {
    const el = ref.current;
    const v = String(value);
    const token = `{${key}}`;
    const s = el?.selectionStart ?? v.length;
    const e = el?.selectionEnd ?? v.length;
    onChange(v.slice(0, s) + token + v.slice(e));
    setMenu(false);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(s + token.length, s + token.length); });
  };
  if (f.type === "select") {
    return (
      <div>
        <Label htmlFor={id}>{f.label}</Label>
        <Select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}{o.requires && !connected.has(o.requires) ? " (not connected)" : ""}</option>)}
        </Select>
        {f.hint && <p className="mt-1 text-[12px] text-muted-foreground">{f.hint}</p>}
      </div>
    );
  }
  if (f.type === "number") {
    return (
      <div>
        <Label htmlFor={id}>{f.label}</Label>
        <div className="flex max-w-[200px] items-center rounded-md border bg-card focus-within:border-ring/60 focus-within:ring-[3px] focus-within:ring-ring/15">
          <input id={id} type="number" min={f.min} max={f.max} value={String(value)} onChange={(e) => onChange(Number(e.target.value))} className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm tabular-nums outline-none" />
          {f.suffix && <span className="pe-3 text-[12.5px] text-muted-foreground">{f.suffix}</span>}
        </div>
      </div>
    );
  }
  const preview = f.variables ? renderTemplate(String(value), SAMPLE) : "";
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor={id} className="text-[13px] font-medium">{f.label}{f.optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</label>
        {f.variables && (
          <div className="relative">
            <button type="button" onClick={() => setMenu((m) => !m)} aria-expanded={menu} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-primary hover:bg-primary-soft"><Braces className="size-3.5" /> Insert variable</button>
            {menu && (
              <>
                <button type="button" aria-label="Close" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
                <ul className="absolute end-0 z-20 mt-1 max-h-64 w-60 animate-fade-up overflow-y-auto rounded-lg border bg-card p-1 shadow-lg">
                  {vars.map((v) => (
                    <li key={v.key}><button type="button" onClick={() => insert(v.key)} className="flex w-full flex-col rounded-md px-2.5 py-1.5 text-start hover:bg-muted"><span className="text-[12.5px]">{v.label}</span><code className="text-[11px] text-muted-foreground">{`{${v.key}}`}</code></button></li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
      {f.type === "textarea"
        ? <Textarea ref={ref} id={id} value={String(value)} maxLength={f.maxLength} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} className="min-h-[110px] font-[inherit]" />
        : <Input ref={ref} id={id} value={String(value)} maxLength={f.maxLength} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />}
      {f.hint && <p className="mt-1 text-[12px] text-muted-foreground">{f.hint}</p>}
      {f.variables && String(value).includes("{") && (
        <div className="mt-2 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-[12px] whitespace-pre-line text-muted-foreground"><span className="mb-0.5 block text-[10.5px] font-semibold tracking-wide uppercase">Preview with sample data</span>{preview}</div>
      )}
    </div>
  );
}

function ActionPicker({ open, trigger, connected, onClose, onPick }: { open: boolean; trigger: TriggerId; connected: Set<IntegrationId>; onClose: () => void; onPick: (t: ActionType) => void }) {
  const list = actionsFor(trigger);
  const builtIn = list.filter((a) => !a.integrations.length);
  const ext = list.filter((a) => a.integrations.length);
  const Item = ({ a }: { a: (typeof list)[number] }) => {
    const ready = !a.integrations.length || a.integrations.some((i) => connected.has(i));
    return (
      <button type="button" onClick={() => onPick(a.type)} className="flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-start transition-colors hover:border-primary/40 hover:bg-primary-soft/30">
        <ActionIcon type={a.type} config={{ [a.providerKey ?? "_"]: a.integrations.find((i) => connected.has(i)) ?? a.integrations[0] }} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[13px] font-medium">{a.label}{a.integrations.length > 0 && <span className={cn("text-[11px] font-normal", ready ? "text-success" : "text-muted-foreground")}>{ready ? "Connected" : "Not connected"}</span>}</span>
          <span className="block text-[12px] text-muted-foreground">{a.description}</span>
        </span>
      </button>
    );
  };
  return (
    <Dialog open={open} onClose={onClose} title="Add an action" description="What should happen next?" wide>
      <div className="space-y-5">
        <div><p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold tracking-wide text-muted-foreground uppercase"><Zap className="size-3.5" /> Built in</p><div className="grid gap-2 sm:grid-cols-2">{builtIn.map((a) => <Item key={a.type} a={a} />)}</div></div>
        <div><p className="mb-2 text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">Integrations</p><div className="grid gap-2 sm:grid-cols-2">{ext.map((a) => <Item key={a.type} a={a} />)}</div></div>
      </div>
    </Dialog>
  );
}
