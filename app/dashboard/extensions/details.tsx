"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, Check, CheckCircle2, Circle, Clock, KeyRound, Lock, Plug, ShieldCheck, Users } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { CATEGORIES, SURFACES, type ExtensionDef, type SettingField } from "@/lib/extensions/registry";
import { planAllows, planLabel, type ExtensionState, type Settings, type SettingValue } from "@/lib/extensions/state";
import type { PlanTier } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { requestEarlyAccess, saveExtensionSettings } from "./actions";
import { ExtIcon, PlanBadge, PreviewMock, StatusPill, Switch } from "./parts";

type Pane = "overview" | "settings" | "permissions";

export function ExtensionDetails({ def, state, plan, canManage, ready, server, busy, onClose, onToggle, onSaved, onEarlyAccess }: {
  def: ExtensionDef; state: ExtensionState; plan: PlanTier; canManage: boolean; ready: boolean; server: { openai: boolean }; busy: boolean;
  onClose: () => void; onToggle: (v: boolean) => void; onSaved: (s: Settings) => void; onEarlyAccess: () => void;
}) {
  const hasSettings = def.settings.length > 0 || Boolean(def.integration);
  const [pane, setPane] = useState<Pane>("overview");
  const [open, setOpen] = useState(true);
  useEffect(() => { setPane("overview"); }, [def.id]);
  const close = () => { setOpen(false); setTimeout(onClose, 200); };

  const panes: { id: Pane; label: string }[] = [{ id: "overview", label: "Overview" }, ...(hasSettings ? [{ id: "settings" as const, label: "Settings" }] : []), { id: "permissions", label: "Permissions" }];

  return (
    <Drawer
      open={open}
      onClose={close}
      width="max-w-[600px]"
      title={<span className="flex items-center gap-2">{def.name}</span>}
      description={<span className="flex items-center gap-2">{CATEGORIES[def.category]} · by TripQuote</span>}
    >
      {/* Hero */}
      <div className="border-b px-5 pt-5 pb-4">
        <div className="flex items-start gap-4">
          <ExtIcon def={def} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] leading-relaxed text-foreground/90">{def.tagline}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><PlanBadge def={def} /><StatusPill state={state} /></div>
          </div>
        </div>
        <PrimaryAction def={def} state={state} plan={plan} canManage={canManage} ready={ready} busy={busy} onToggle={onToggle} onEarlyAccess={onEarlyAccess} />
        {def.requires?.key === "openai" && !server.openai && state.status !== "coming_soon" && (
          <p className="mt-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>No AI provider is connected yet. You can turn the extension on; an owner or admin can add a key in <a href="/dashboard/ai/settings" className="underline">AI settings</a>.</span>
          </p>
        )}
      </div>

      {/* Panes */}
      <div role="tablist" aria-label={`${def.name} sections`} className="sticky top-0 z-10 flex gap-5 border-b bg-background/95 px-5 backdrop-blur">
        {panes.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={pane === p.id} onClick={() => setPane(p.id)}
            className={cn("relative py-3 text-[13px] font-medium transition-colors", pane === p.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {p.label}
            <span className={cn("absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-foreground transition-opacity duration-200", pane === p.id ? "opacity-100" : "opacity-0")} />
          </button>
        ))}
      </div>

      <div key={pane} className="animate-[fade-up_240ms_cubic-bezier(0.2,0.7,0.2,1)_both] px-5 py-5">
        {pane === "overview" && <Overview def={def} />}
        {pane === "settings" && <SettingsPane def={def} state={state} canManage={canManage} ready={ready} onSaved={onSaved} />}
        {pane === "permissions" && <Permissions def={def} plan={plan} server={server} state={state} />}
      </div>
    </Drawer>
  );
}

function PrimaryAction({ def, state, plan, canManage, ready, busy, onToggle, onEarlyAccess }: {
  def: ExtensionDef; state: ExtensionState; plan: PlanTier; canManage: boolean; ready: boolean; busy: boolean; onToggle: (v: boolean) => void; onEarlyAccess: () => void;
}) {
  const [pending, start] = useTransition();
  const blocked = !canManage ? "Only owners and admins can change this." : !ready ? "Apply the extensions database update to save changes." : null;

  if (state.status === "coming_soon") {
    const register = () => start(async () => {
      const res = await requestEarlyAccess(def.id);
      if (!res.ok) return void toast.error(res.error);
      onEarlyAccess();
      toast.success("Interest registered", { description: `${def.name} will appear here, ready to turn on, as soon as it ships.` });
    });
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-dashed bg-muted/30 px-4 py-3">
        <Clock className="size-4 text-muted-foreground" />
        <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">In development and not available yet. Nothing here connects or runs today.</p>
        {state.earlyAccess
          ? <span className="inline-flex items-center gap-1.5 text-[13px] font-medium"><CheckCircle2 className="size-4 text-success" /> Interest registered</span>
          : <Button size="sm" variant="outline" onClick={register} loading={pending} disabled={Boolean(blocked)} title={blocked ?? undefined}>Register interest</Button>}
      </div>
    );
  }

  if (state.status === "locked") {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border bg-primary-soft/50 px-4 py-3">
        <Lock className="size-4 text-primary" />
        <p className="min-w-0 flex-1 text-[13px]">Included with <b className="font-medium">{planLabel(def.plan)}</b>. You&apos;re on {planLabel(plan)}.</p>
        <Button size="sm" asChild><Link href="/dashboard/billing">See plans</Link></Button>
      </div>
    );
  }

  return (
    <div className="mt-4 flex items-center gap-3 rounded-lg border bg-card px-4 py-3">
      <span className={cn("grid size-7 place-items-center rounded-full", state.on ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
        {state.on ? <Check className="size-3.5" /> : <Circle className="size-3.5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{state.on ? "Active in this workspace" : "Turned off"}</p>
        <p className="text-[12px] text-muted-foreground">{blocked ?? (state.on ? "Turning it off hides it everywhere. Settings are kept." : `Appears in ${def.surfaces.map((s) => SURFACES[s]).join(", ")}.`)}</p>
      </div>
      <Switch checked={state.wanted} onChange={onToggle} disabled={Boolean(blocked)} busy={busy} label={`${state.wanted ? "Turn off" : "Turn on"} ${def.name}`} />
    </div>
  );
}

function Overview({ def }: { def: ExtensionDef }) {
  return (
    <div className="space-y-6">
      <p className="text-[14px] leading-relaxed text-muted-foreground">{def.description}</p>
      {def.preview && (
        <div>
          <H>Preview</H>
          <PreviewMock preview={def.preview} def={def} />
        </div>
      )}
      <div>
        <H>What&apos;s included</H>
        <ul className="divide-y rounded-lg border">
          {def.capabilities.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px]">
              <span className="flex items-center gap-2.5">
                {c.live ? <CheckCircle2 className="size-4 text-success" /> : <Clock className="size-4 text-muted-foreground" />}
                <span className={cn(!c.live && "text-muted-foreground")}>{c.label}</span>
              </span>
              {!c.live && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Coming soon</span>}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <H>Where it appears</H>
        <div className="flex flex-wrap gap-1.5">
          {def.surfaces.map((s) => <span key={s} className="rounded-md border bg-card px-2.5 py-1 text-[12.5px]">{SURFACES[s]}</span>)}
        </div>
      </div>
    </div>
  );
}

function SettingsPane({ def, state, canManage, ready, onSaved }: { def: ExtensionDef; state: ExtensionState; canManage: boolean; ready: boolean; onSaved: (s: Settings) => void }) {
  const [values, setValues] = useState<Settings>(state.settings);
  const [pending, start] = useTransition();
  useEffect(() => setValues(state.settings), [state.settings]);
  const dirty = useMemo(() => def.settings.some((f) => values[f.key] !== state.settings[f.key]), [def.settings, values, state.settings]);
  const editable = canManage && ready && (state.status === "enabled" || state.status === "disabled");

  const save = () => start(async () => {
    const res = await saveExtensionSettings(def.id, values);
    if (!res.ok) return void toast.error(res.error);
    setValues(res.settings);
    onSaved(res.settings);
    toast.success("Settings saved");
  });

  return (
    <div className="space-y-6">
      {def.settings.length > 0 && (
        <form onSubmit={(e) => { e.preventDefault(); if (dirty) save(); }} className="space-y-5">
          {!editable && (
            <p className="rounded-md bg-muted/60 px-3 py-2 text-[12.5px] text-muted-foreground">
              {!canManage ? "Only owners and admins can change settings." : !ready ? "Apply the extensions database update to save settings." : state.status === "locked" ? `Available after upgrading to ${planLabel(def.plan)}.` : "Settings become available when this extension ships."}
            </p>
          )}
          {state.status === "disabled" && editable && <p className="rounded-md bg-muted/60 px-3 py-2 text-[12.5px] text-muted-foreground">This extension is off. Settings you save now apply when you turn it on.</p>}
          {def.settings.map((f) => <SettingInput key={f.key} field={f} value={values[f.key]!} disabled={!editable || pending} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />)}
          <div className="flex items-center justify-end gap-2 border-t pt-4">
            {dirty && <Button type="button" variant="ghost" size="sm" onClick={() => setValues(state.settings)} disabled={pending}>Discard</Button>}
            <Button type="submit" size="sm" loading={pending} disabled={!dirty || !editable}>Save settings</Button>
          </div>
        </form>
      )}
      {def.integration && <Integration def={def} />}
    </div>
  );
}

function SettingInput({ field: f, value, disabled, onChange }: { field: SettingField; value: SettingValue; disabled: boolean; onChange: (v: SettingValue) => void }) {
  const id = `ext-${f.key}`;
  if (f.type === "toggle") {
    return (
      <div className="flex items-start justify-between gap-4">
        <div>
          <label htmlFor={id} className="text-[13px] font-medium">{f.label}</label>
          {f.hint && <p className="mt-0.5 text-[12px] text-muted-foreground">{f.hint}</p>}
        </div>
        <span id={id}><Switch checked={Boolean(value)} onChange={onChange} disabled={disabled} label={f.label} /></span>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{f.label}</label>
      {f.type === "number" && (
        <div className="flex max-w-[200px] items-center rounded-md border bg-card focus-within:border-ring/60 focus-within:ring-[3px] focus-within:ring-ring/15">
          <input id={id} type="number" min={f.min} max={f.max} value={String(value)} disabled={disabled} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm tabular-nums outline-none disabled:opacity-60" />
          {f.suffix && <span className="pe-3 text-[12.5px] text-muted-foreground">{f.suffix}</span>}
        </div>
      )}
      {f.type === "select" && (
        <Select id={id} value={String(value)} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="max-w-xs">
          {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
      )}
      {f.type === "text" && <Input id={id} value={String(value)} maxLength={f.maxLength} placeholder={f.placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} />}
      {f.type === "textarea" && (
        <>
          <Textarea id={id} value={String(value)} maxLength={f.maxLength} placeholder={f.placeholder} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="min-h-[96px]" />
          <p className="mt-1 text-end text-[11px] tabular-nums text-muted-foreground">{String(value).length}/{f.maxLength}</p>
        </>
      )}
      {f.hint && <p className="mt-1.5 text-[12px] text-muted-foreground">{f.hint}</p>}
    </div>
  );
}

/** Connection form for an external service. Read-only until the integration genuinely works — never shows "connected". */
function Integration({ def }: { def: ExtensionDef }) {
  const spec = def.integration!;
  return (
    <section className="rounded-lg border">
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid size-7 place-items-center rounded-md bg-muted text-muted-foreground"><Plug className="size-3.5" /></span>
          <div>
            <p className="text-[13px] font-medium">{spec.provider}</p>
            <p className="text-[12px] text-muted-foreground">{spec.description}</p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"><Clock className="size-3" /> Coming soon</span>
      </div>
      <fieldset disabled className="space-y-3 px-4 py-4">
        <legend className="sr-only">{spec.provider} connection</legend>
        {spec.fields.map((f) => (
          <div key={f.key}>
            <label className="mb-1 flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground">{f.secret && <KeyRound className="size-3" />}{f.label}</label>
            <Input type={f.secret ? "password" : "text"} placeholder={f.placeholder ?? "Not connected"} autoComplete="off" className="opacity-60" />
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><Lock className="size-3" /> Credentials aren&apos;t collected or stored until this integration is live.</p>
          <Button size="sm" variant="outline" disabled>Connect</Button>
        </div>
      </fieldset>
    </section>
  );
}

function Permissions({ def, plan, server, state }: { def: ExtensionDef; plan: PlanTier; server: { openai: boolean }; state: ExtensionState }) {
  const planOk = planAllows(plan, def.plan);
  const rows: { icon: typeof Users; label: string; value: React.ReactNode }[] = [
    { icon: Users, label: "Who can manage", value: def.managedBy.map((r) => r[0]!.toUpperCase() + r.slice(1) + "s").join(" and ") },
    { icon: ShieldCheck, label: "Plan", value: <span className="flex items-center gap-1.5">{planLabel(def.plan)}{def.plan !== "free" && " or higher"} {planOk ? <Check className="size-3.5 text-success" aria-label="Included in your plan" /> : <span className="text-muted-foreground">· you&apos;re on {planLabel(plan)}</span>}</span> },
  ];
  if (def.requires) rows.push({ icon: KeyRound, label: "Platform requirement", value: <span className="flex items-center gap-1.5">{def.requires.label} {def.requires.key === "openai" && (server.openai ? <Check className="size-3.5 text-success" aria-label="Configured" /> : <span className="text-amber-700 dark:text-amber-400">· not configured</span>)}</span> });
  if (def.integration) rows.push({ icon: Plug, label: "External service", value: `${def.integration.provider} (coming soon)` });

  return (
    <div className="space-y-6">
      <dl className="divide-y rounded-lg border">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-3 text-[13px]">
            <dt className="flex items-center gap-2 text-muted-foreground"><r.icon className="size-3.5" />{r.label}</dt>
            <dd className="font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <H>Data access</H>
        <ul className="space-y-2">
          {def.scopes.map((s) => <li key={s} className="flex items-start gap-2 text-[13px] text-muted-foreground"><span className="mt-[7px] size-1 shrink-0 rounded-full bg-muted-foreground/60" />{s}</li>)}
        </ul>
        <p className="mt-4 text-[12px] text-muted-foreground">Supplier costs and internal notes never reach clients, whatever is enabled.</p>
      </div>
      {state.updatedAt && <p className="text-[12px] text-muted-foreground">Last changed {new Date(state.updatedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</p>}
    </div>
  );
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2.5 text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{children}</h3>;
