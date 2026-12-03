"use client";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Activity, AlertTriangle, CheckCircle2, ChevronDown, Copy, ExternalLink, Eye, EyeOff, KeyRound, Link2, Lock, LogOut, Plug, RefreshCw,
  ShieldCheck, Sparkles, Users, Wrench, XCircle, Info, Zap,
} from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { RelativeTime } from "@/components/ui/relative-time";
import { BrandTile } from "@/components/integrations/brand";
import { INTEGRATION_CATEGORIES, INTEGRATION_SURFACES, validateCredentials, validateWebhookUrl, type IntegrationDef } from "@/lib/integrations/catalog";
import { ACTIONS } from "@/lib/integrations/workflow";
import type { ActivityView, ConnectionView, IntegrationState, MemberRole } from "@/lib/integrations/types";
import { planLabel, type Settings, type SettingValue } from "@/lib/extensions/state";
import type { SettingField } from "@/lib/extensions/registry";
import { cn } from "@/lib/utils";
import {
  connectPublic, connectWebhook, connectWithCredentials, disconnectIntegration, getActivity, revealSetup, rotateTelegramCode,
  saveIntegrationConfig, setIntegrationRoles, testIntegration, unlinkTelegramChat,
} from "./integration-actions";
import { displayStatus, IntegrationPlanBadge, IntegrationStatus } from "./integration-parts";
import { Switch } from "./parts";

type Pane = "overview" | "connection" | "permissions" | "activity";

export function IntegrationDetails({ def, state, role, plan, ready, redirectBase, initialPane, onClose, onChange }: {
  def: IntegrationDef; state: IntegrationState; role: MemberRole; plan: string; ready: boolean; redirectBase: string;
  initialPane?: Pane; onClose: () => void; onChange: (c: ConnectionView | null) => void;
}) {
  const [pane, setPane] = useState<Pane>(initialPane ?? (state.connection ? "connection" : "overview"));
  const [open, setOpen] = useState(true);
  const close = () => { setOpen(false); setTimeout(onClose, 200); };
  const canManage = role === "owner" || role === "admin";
  const st = displayStatus(state);
  const panes: { id: Pane; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "connection", label: state.connection ? "Connection" : "Connect" },
    { id: "permissions", label: "Permissions" },
    { id: "activity", label: "Activity" },
  ];

  return (
    <Drawer open={open} onClose={close} width="max-w-[640px]" title={def.name} description={<span>{INTEGRATION_CATEGORIES[def.category]} · by {def.vendor}</span>}>
      <div className="relative overflow-hidden border-b px-5 pt-5 pb-4">
        <div aria-hidden className="pointer-events-none absolute -top-24 -end-24 size-64 rounded-full opacity-60 blur-3xl" style={{ background: "radial-gradient(closest-side, color-mix(in srgb, var(--primary) 12%, transparent), transparent)" }} />
        <div className="relative flex items-start gap-4">
          <BrandTile brand={def.brand} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] leading-relaxed text-foreground/90">{def.tagline}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><IntegrationPlanBadge state={state} /><IntegrationStatus state={state} /></div>
          </div>
        </div>
        {st === "available" && pane !== "connection" && (
          <Button size="sm" className="relative mt-4" onClick={() => setPane("connection")}><Plug className="size-3.5" /> {def.connection.type === "public" ? "Enable" : "Connect"} {def.name}</Button>
        )}
      </div>

      <div role="tablist" aria-label={`${def.name} sections`} className="sticky top-0 z-10 flex gap-5 overflow-x-auto border-b bg-background/95 px-5 backdrop-blur">
        {panes.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={pane === p.id} onClick={() => setPane(p.id)}
            className={cn("relative shrink-0 py-3 text-[13px] font-medium transition-colors", pane === p.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            {p.label}
            <span className={cn("absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-foreground transition-opacity duration-200", pane === p.id ? "opacity-100" : "opacity-0")} />
          </button>
        ))}
      </div>

      <div key={pane} className="animate-[fade-up_240ms_cubic-bezier(0.2,0.7,0.2,1)_both] px-5 py-5">
        {pane === "overview" && <Overview def={def} />}
        {pane === "connection" && <ConnectionPane def={def} state={state} canManage={canManage} ready={ready} plan={plan} redirectBase={redirectBase} onChange={onChange} />}
        {pane === "permissions" && <PermissionsPane def={def} state={state} canManage={canManage} onChange={onChange} />}
        {pane === "activity" && <ActivityPane def={def} />}
      </div>
    </Drawer>
  );
}

const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2.5 text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">{children}</h3>;

function Overview({ def }: { def: IntegrationDef }) {
  const actions = Object.values(ACTIONS).filter((a) => a.integrations.includes(def.id));
  return (
    <div className="space-y-6">
      <p className="text-[14px] leading-relaxed text-muted-foreground">{def.description}</p>
      <div>
        <H>What it does</H>
        <ul className="divide-y rounded-lg border">
          {def.capabilities.map((c) => (
            <li key={c} className="flex items-center gap-2.5 px-3.5 py-2.5 text-[13px]">
              {def.availability === "live" ? <CheckCircle2 className="size-4 shrink-0 text-success" /> : <span className="size-4 shrink-0 rounded-full border-2 border-dashed border-muted-foreground/40" />}
              <span className={cn(def.availability !== "live" && "text-muted-foreground")}>{c}</span>
            </li>
          ))}
        </ul>
      </div>
      {actions.length > 0 && (
        <div>
          <H>Automation actions</H>
          <div className="grid gap-2 sm:grid-cols-2">
            {actions.map((a) => (
              <div key={a.type} className="flex items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5">
                <Zap className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <div><p className="text-[13px] font-medium">{a.label}</p><p className="text-[12px] text-muted-foreground">{a.description}</p></div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <H>Where it appears</H>
        <div className="flex flex-wrap gap-1.5">{def.surfaces.map((s) => <span key={s} className="rounded-md border bg-card px-2.5 py-1 text-[12.5px]">{INTEGRATION_SURFACES[s]}</span>)}</div>
      </div>
      <a href={def.docsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-primary hover:underline">{def.vendor} API documentation <ExternalLink className="size-3" /></a>
    </div>
  );
}

// ── Connection ──────────────────────────────────────────────────────

function Notice({ tone = "info", icon: Icon = Info, children }: { tone?: "info" | "warn" | "danger" | "success"; icon?: typeof Info; children: React.ReactNode }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-[13px]",
      tone === "info" && "bg-muted/40 text-muted-foreground",
      tone === "warn" && "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200",
      tone === "danger" && "border-danger/30 bg-danger/5 text-danger",
      tone === "success" && "border-success/30 bg-success/5 text-foreground")}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="space-y-2.5">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-3 text-[13px] leading-relaxed">
          <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">{i + 1}</span>
          <span className="text-muted-foreground">{s}</span>
        </li>
      ))}
    </ol>
  );
}

function CopyRow({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [show, setShow] = useState(!secret);
  return (
    <div>
      <p className="mb-1 text-[12px] font-medium text-muted-foreground">{label}</p>
      <div className="flex items-center gap-1.5 rounded-md border bg-muted/40 py-1 ps-3 pe-1">
        <code className="min-w-0 flex-1 truncate font-mono text-[12px]">{show ? value : "•".repeat(Math.min(32, value.length))}</code>
        {secret && <button type="button" onClick={() => setShow((v) => !v)} className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={show ? "Hide" : "Show"}>{show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</button>}
        <button type="button" onClick={() => { void navigator.clipboard.writeText(value); toast.success(`${label} copied`); }} className="grid size-7 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Copy ${label}`}><Copy className="size-3.5" /></button>
      </div>
    </div>
  );
}

function ConnectionPane({ def, state, canManage, ready, plan, redirectBase, onChange }: {
  def: IntegrationDef; state: IntegrationState; canManage: boolean; ready: boolean; plan: string; redirectBase: string; onChange: (c: ConnectionView | null) => void;
}) {
  const st = displayStatus(state);
  if (st === "coming_soon") return <Notice icon={Sparkles}>{def.name} is in development. Nothing connects yet, and no credentials are collected.</Notice>;
  if (st === "disabled") return <Notice tone="warn">{def.name} has been turned off by the TripQuote platform administrator. Existing automations that use it are paused.</Notice>;
  if (!ready) return <Notice tone="warn">Integrations need the latest database update (<code>20261209000000_integrations.sql</code>). Apply it in Supabase, then reload.</Notice>;
  if (st === "locked" && !state.connection) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-primary-soft/50 px-4 py-3">
        <Lock className="size-4 text-primary" />
        <p className="min-w-0 flex-1 text-[13px]">{def.name} is included with <b className="font-medium">{planLabel(state.plan)}</b>. You&apos;re on {planLabel(plan as "free")}.</p>
        <Button size="sm" asChild><Link href="/dashboard/billing">See plans</Link></Button>
      </div>
    );
  }
  if (state.connection) return <Connected def={def} state={state} canManage={canManage} onChange={onChange} />;
  if (!canManage) return <Notice>Only workspace owners and admins can connect {def.name}. Ask one of them to set it up.</Notice>;
  if (def.connection.type === "oauth" && !state.operatorReady) return <SetupRequired def={def} redirectBase={redirectBase} />;
  if (def.connection.type === "oauth") return <OAuthConnect def={def} />;
  if (def.connection.type === "credentials") return <CredentialsForm def={def} onChange={onChange} />;
  if (def.connection.type === "webhook") return <WebhookForm def={def} onChange={onChange} />;
  return <PublicEnable def={def} onChange={onChange} />;
}

function SetupRequired({ def, redirectBase }: { def: IntegrationDef; redirectBase: string }) {
  const provider = def.connection.type === "oauth" ? def.connection.provider : "google";
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-4">
      <Notice tone="warn" icon={Wrench}>
        <p className="font-medium">Not yet available on this TripQuote installation</p>
        <p className="mt-1">Connecting {def.name} uses {provider === "google" ? "Google" : "Microsoft"} sign-in, which the platform administrator must register once for everyone. Until then, nothing is connected and no data is shared.</p>
      </Notice>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-[13px] font-medium hover:bg-muted/40">
        Technical requirements for the administrator <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="animate-fade-up space-y-3 rounded-lg border bg-muted/20 p-4 text-[13px]">
          <p className="text-muted-foreground">Register an OAuth app with {provider === "google" ? "Google Cloud Console" : "Microsoft Entra ID"}, then set these server environment variables:</p>
          <ul className="space-y-1">{def.operatorEnv?.map((e) => <li key={e}><code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px]">{e}</code></li>)}</ul>
          <CopyRow label="Authorized redirect URI" value={`${redirectBase}/api/integrations/oauth/${provider}/callback`} />
          <p className="text-muted-foreground">Scopes requested:</p>
          <ul className="space-y-1">{def.connection.type === "oauth" && def.connection.scopes.map((s) => <li key={s}><code className="font-mono text-[11.5px] break-all">{s}</code></li>)}</ul>
          {provider === "google" && <p className="text-[12px] text-muted-foreground">Google requires app verification for sensitive scopes (Calendar, Gmail) before external users can connect.</p>}
        </div>
      )}
    </div>
  );
}

function OAuthConnect({ def }: { def: IntegrationDef }) {
  const provider = def.connection.type === "oauth" ? def.connection.provider : "google";
  const [going, setGoing] = useState(false);
  const scopes = def.connection.type === "oauth" ? def.connection.scopes.filter((s) => def.scopeNotes?.[s]) : [];
  return (
    <div className="space-y-5">
      <p className="text-[13.5px] text-muted-foreground">You&apos;ll sign in with {provider === "google" ? "Google" : "Microsoft"} and approve these permissions. TripQuote never sees your password.</p>
      <ul className="divide-y rounded-lg border">
        {scopes.map((s) => <li key={s} className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px]"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />{def.scopeNotes![s]}</li>)}
      </ul>
      <Button
        onClick={() => { setGoing(true); window.location.href = `/api/integrations/oauth/${provider}/start?integration=${def.id}`; }}
        loading={going}
        className="w-full sm:w-auto"
      >
        <BrandTile brand={provider === "google" ? "google-drive" : "outlook"} size="sm" className="-ms-1 size-5 rounded border-0 bg-transparent shadow-none [&_svg]:size-3.5" />
        Continue with {provider === "google" ? "Google" : "Microsoft"}
      </Button>
      <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><Lock className="size-3" /> Tokens are encrypted (AES-256-GCM) and stay on our servers.</p>
    </div>
  );
}

function CredentialsForm({ def, onChange, update }: { def: IntegrationDef; onChange: (c: ConnectionView | null) => void; update?: boolean }) {
  const fields = def.connection.type === "credentials" ? def.connection.fields : [];
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const submit = () => start(async () => {
    if (!update) {
      const bad = validateCredentials(def, values);
      if (bad) return void toast.error(bad);
    }
    const res = await connectWithCredentials(def.id, values);
    if (!res.ok) return void toast.error(res.error);
    toast.success(update ? `${def.name} updated` : `${def.name} connected`, { description: res.connection?.account_label ?? undefined });
    setValues({});
    onChange(res.connection);
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-5">
      {!update && def.setupSteps && <Steps steps={def.setupSteps} />}
      <fieldset className="space-y-3.5" disabled={pending}>
        <legend className="sr-only">{def.name} credentials</legend>
        {fields.map((f) => (
          <div key={f.key}>
            <label htmlFor={`cred-${f.key}`} className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium">{f.secret && <KeyRound className="size-3 text-muted-foreground" />}{f.label}{f.optional && <span className="font-normal text-muted-foreground">(optional)</span>}</label>
            <Input id={`cred-${f.key}`} type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} placeholder={update ? (f.secret ? "Leave blank to keep the current value" : f.placeholder) : f.placeholder} value={values[f.key] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} className="font-mono text-[13px]" />
            {f.hint && <p className="mt-1 text-[12px] text-muted-foreground">{f.hint}</p>}
          </div>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground"><Lock className="size-3" /> Checked with {def.vendor}, then encrypted. Never shown again.</p>
        <Button type="submit" size="sm" loading={pending}>{update ? "Verify & update" : "Verify & connect"}</Button>
      </div>
    </form>
  );
}

function WebhookForm({ def, onChange }: { def: IntegrationDef; onChange: (c: ConnectionView | null) => void }) {
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const example = def.connection.type === "webhook" ? def.connection.example : "";
  const submit = () => start(async () => {
    const bad = validateWebhookUrl(def, url);
    if (bad) return void toast.error(bad);
    const res = await connectWebhook(def.id, url);
    if (!res.ok) return void toast.error(res.error);
    setSecret(res.signingSecret);
    toast.success(`${def.name} connected`, { description: "A test event was delivered." });
    onChange(res.connection);
  });
  if (secret) {
    return (
      <div className="space-y-4">
        <Notice tone="success" icon={CheckCircle2}>Connected. A test event was delivered to your {def.name} hook.</Notice>
        <CopyRow label="Signing secret (verify X-TripQuote-Signature)" value={secret} secret />
      </div>
    );
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-5">
      {def.setupSteps && <Steps steps={def.setupSteps} />}
      <div>
        <label htmlFor="hook-url" className="mb-1.5 block text-[13px] font-medium">Webhook URL</label>
        <Input id="hook-url" type="url" inputMode="url" placeholder={example} value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono text-[13px]" disabled={pending} />
      </div>
      <div className="flex justify-end border-t pt-4"><Button type="submit" size="sm" loading={pending}>Send test & connect</Button></div>
    </form>
  );
}

function PublicEnable({ def, onChange }: { def: IntegrationDef; onChange: (c: ConnectionView | null) => void }) {
  const [pending, start] = useTransition();
  return (
    <div className="space-y-4">
      <p className="text-[13.5px] text-muted-foreground">{def.name} uses a free public API with no account or key. Enabling it lets TripQuote send {def.dataAccess[0]?.replace(/^Sends /, "").toLowerCase()} to {def.vendor}.</p>
      <Button size="sm" loading={pending} onClick={() => start(async () => {
        const res = await connectPublic(def.id);
        if (!res.ok) return void toast.error(res.error);
        toast.success(`${def.name} enabled`, { description: "Now available on your quotation pages." });
        onChange(res.connection);
      })}><Plug className="size-3.5" /> Enable {def.name}</Button>
    </div>
  );
}

function Connected({ def, state, canManage, onChange }: { def: IntegrationDef; state: IntegrationState; canManage: boolean; onChange: (c: ConnectionView | null) => void }) {
  const c = state.connection!;
  const [testing, startTest] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [leaving, startLeave] = useTransition();
  const [showUpdate, setShowUpdate] = useState(false);
  const [setup, setSetup] = useState<{ label: string; value: string; secret?: boolean }[] | null>(null);
  const [revealing, startReveal] = useTransition();
  const provider = def.connection.type === "oauth" ? def.connection.provider : null;

  return (
    <div className="space-y-6">
      {/* Status */}
      <section className="overflow-hidden rounded-xl border">
        <div className="flex items-start gap-3 px-4 py-3.5">
          <span className={cn("mt-0.5 grid size-8 place-items-center rounded-full", c.status === "connected" ? "bg-success/10 text-success" : c.status === "expired" ? "bg-amber-500/10 text-amber-600" : "bg-danger/10 text-danger")}>
            {c.status === "connected" ? <CheckCircle2 className="size-4" /> : c.status === "expired" ? <RefreshCw className="size-4" /> : <AlertTriangle className="size-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium">{c.account_label ?? def.name}</p>
            <p className="text-[12px] text-muted-foreground">Connected <RelativeTime iso={c.connected_at} />{c.last_sync_at && <> · last activity <RelativeTime iso={c.last_sync_at} /></>}</p>
          </div>
        </div>
        {c.last_error && c.status !== "connected" && (
          <div className="border-t bg-danger/5 px-4 py-2.5 text-[12.5px] text-danger">{c.last_error}{c.last_error_at && <span className="text-danger/70"> · <RelativeTime iso={c.last_error_at} /></span>}</div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t bg-muted/20 px-4 py-2.5">
          {c.status === "expired" && provider && canManage && (
            <Button size="sm" onClick={() => { window.location.href = `/api/integrations/oauth/${provider}/start?integration=${def.id}`; }}><RefreshCw className="size-3.5" /> Reconnect</Button>
          )}
          <Button size="sm" variant="outline" loading={testing} onClick={() => startTest(async () => {
            const res = await testIntegration(def.id);
            if (!res.ok) { toast.error("Connection test failed", { description: res.error }); return; }
            toast.success("Connection works", { description: res.message });
            onChange(res.connection);
          })}><Activity className="size-3.5" /> Test connection</Button>
          {canManage && def.connection.type === "credentials" && <Button size="sm" variant="ghost" onClick={() => setShowUpdate((v) => !v)}><KeyRound className="size-3.5" /> Update credentials</Button>}
          {canManage && <Button size="sm" variant="ghost" className="ms-auto text-danger hover:bg-danger/10" onClick={() => setConfirm(true)}><LogOut className="size-3.5" /> Disconnect</Button>}
        </div>
      </section>

      {showUpdate && <div className="animate-fade-up rounded-xl border p-4"><CredentialsForm def={def} onChange={(x) => { setShowUpdate(false); onChange(x); }} update /></div>}

      {/* Provider-side setup values */}
      {canManage && ["whatsapp-business", "stripe", "zapier", "make", "telegram"].includes(def.id) && (
        <section>
          <H>Provider setup</H>
          {def.id === "stripe" && <p className="mb-3 text-[13px] text-muted-foreground">Add this endpoint in Stripe → Developers → Webhooks, then paste its signing secret using “Update credentials”. Until then, payments won&apos;t be marked paid automatically.</p>}
          {def.id === "whatsapp-business" && <p className="mb-3 text-[13px] text-muted-foreground">In Meta → WhatsApp → Configuration, set this callback URL and verify token, then subscribe to <b>messages</b> so opt-outs and delivery failures reach TripQuote.</p>}
          {setup ? (
            <div className="animate-fade-up space-y-3">{setup.map((i) => <CopyRow key={i.label} {...i} />)}</div>
          ) : (
            <Button size="sm" variant="outline" loading={revealing} onClick={() => startReveal(async () => {
              const res = await revealSetup(def.id);
              if (!res.ok) return void toast.error(res.error);
              setSetup(res.items);
            })}><Eye className="size-3.5" /> Show setup details</Button>
          )}
        </section>
      )}

      {def.id === "telegram" && <TelegramChats state={state} canManage={canManage} onChange={onChange} />}

      {def.config.length > 0 && <ConfigForm def={def} config={c.config} canManage={canManage} onChange={onChange} />}

      {c.config.spreadsheet_url ? <a href={String(c.config.spreadsheet_url)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] text-primary hover:underline">Open your TripQuote spreadsheet <ExternalLink className="size-3" /></a> : null}

      <Dialog open={confirm} onClose={() => setConfirm(false)} title={`Disconnect ${def.name}?`} description="Stored credentials are deleted immediately."
        footer={<>
          <Button variant="ghost" size="sm" onClick={() => setConfirm(false)}>Cancel</Button>
          <Button variant="danger" size="sm" loading={leaving} onClick={() => startLeave(async () => {
            const res = await disconnectIntegration(def.id);
            if (!res.ok) return void toast.error(res.error);
            setConfirm(false);
            toast.success(`${def.name} disconnected`);
            onChange(null);
          })}>Disconnect</Button>
        </>}>
        <p className="text-[13.5px] text-muted-foreground">Automations that use {def.name} will fail until you connect it again. {provider === "google" && "TripQuote also asks Google to revoke its access."}</p>
      </Dialog>
    </div>
  );
}

function TelegramChats({ state, canManage, onChange }: { state: IntegrationState; canManage: boolean; onChange: (c: ConnectionView | null) => void }) {
  const cfg = state.connection!.config;
  const chats = (cfg.team_chats as { id: string; title: string; linked_at: string }[] | undefined) ?? [];
  const [code, setCode] = useState(String(cfg.link_code ?? ""));
  const [pending, start] = useTransition();
  return (
    <section>
      <H>Team chats</H>
      {cfg.webhook === "needs_public_url" && <div className="mb-3"><Notice tone="warn">Linking chats needs TripQuote running on a public HTTPS address. It will activate automatically after deployment when you reconnect the bot.</Notice></div>}
      {cfg.webhook === "failed" && <div className="mb-3"><Notice tone="warn">Telegram didn&apos;t accept the webhook, so chats can&apos;t be linked yet. Sending still works. Use “Update credentials” to retry.</Notice></div>}
      {chats.length ? (
        <ul className="mb-3 divide-y rounded-lg border">
          {chats.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-3.5 py-2.5 text-[13px]">
              <Users className="size-4 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{c.title}</span>
              <span className="text-[11.5px] text-muted-foreground">linked <RelativeTime iso={c.linked_at} /></span>
              {canManage && <button type="button" onClick={() => start(async () => { const r = await unlinkTelegramChat(c.id); if (!r.ok) return void toast.error(r.error); onChange(r.connection); })} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-danger" aria-label={`Unlink ${c.title}`}><XCircle className="size-4" /></button>}
            </li>
          ))}
        </ul>
      ) : <p className="mb-3 text-[13px] text-muted-foreground">No team chat linked yet.</p>}
      {canManage && code && (
        <div className="rounded-lg border bg-muted/30 p-3.5 text-[13px]">
          <p className="text-muted-foreground">Add <b className="text-foreground">@{String(cfg.bot_username)}</b> to your team group, then send:</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="rounded-md border bg-card px-2.5 py-1.5 font-mono text-[13px]">/link {code}</code>
            <Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(`/link ${code}`); toast.success("Copied"); }}><Copy className="size-3.5" /></Button>
            <Button size="sm" variant="ghost" loading={pending} onClick={() => start(async () => { const r = await rotateTelegramCode(); if (r.ok) setCode(r.code); else toast.error(r.error); })}><RefreshCw className="size-3.5" /> New code</Button>
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">Each code works once.</p>
        </div>
      )}
    </section>
  );
}

function ConfigForm({ def, config, canManage, onChange }: { def: IntegrationDef; config: Record<string, unknown>; canManage: boolean; onChange: (c: ConnectionView | null) => void }) {
  const initial = useMemo(() => Object.fromEntries(def.config.map((f) => [f.key, (config[f.key] as SettingValue | undefined) ?? f.default])) as Settings, [def.config, config]);
  const [values, setValues] = useState<Settings>(initial);
  const [pending, start] = useTransition();
  useEffect(() => setValues(initial), [initial]);
  const dirty = def.config.some((f) => values[f.key] !== initial[f.key]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveIntegrationConfig(def.id, values); if (!r.ok) return void toast.error(r.error); toast.success("Settings saved"); onChange(r.connection); }); }} className="space-y-4">
      <H>Settings</H>
      {def.config.map((f) => <Field key={f.key} f={f} value={values[f.key]!} disabled={!canManage || pending} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />)}
      {canManage && <div className="flex justify-end gap-2">{dirty && <Button type="button" variant="ghost" size="sm" onClick={() => setValues(initial)}>Discard</Button>}<Button type="submit" size="sm" disabled={!dirty} loading={pending}>Save settings</Button></div>}
    </form>
  );
}

function Field({ f, value, disabled, onChange }: { f: SettingField; value: SettingValue; disabled: boolean; onChange: (v: SettingValue) => void }) {
  const id = `cfg-${f.key}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{f.label}</label>
      {f.type === "select" ? (
        <Select id={id} value={String(value)} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="max-w-xs">{f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
      ) : f.type === "textarea" ? (
        <Textarea id={id} value={String(value)} maxLength={f.maxLength} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      ) : f.type === "toggle" ? (
        <Switch checked={Boolean(value)} onChange={onChange} disabled={disabled} label={f.label} />
      ) : (
        <Input id={id} value={String(value)} maxLength={f.type === "text" ? f.maxLength : undefined} placeholder={f.type === "text" ? f.placeholder : undefined} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      )}
      {f.hint && <p className="mt-1 text-[12px] text-muted-foreground">{f.hint}</p>}
    </div>
  );
}

// ── Permissions ─────────────────────────────────────────────────────

function PermissionsPane({ def, state, canManage, onChange }: { def: IntegrationDef; state: IntegrationState; canManage: boolean; onChange: (c: ConnectionView | null) => void }) {
  const c = state.connection;
  const [roles, setRoles] = useState<MemberRole[]>(c?.allowed_roles ?? ["owner", "admin", "agent"]);
  const [pending, start] = useTransition();
  useEffect(() => setRoles(c?.allowed_roles ?? ["owner", "admin", "agent"]), [c?.allowed_roles]);
  const toggle = (r: MemberRole, on: boolean) => {
    const next = on ? [...new Set([...roles, r])] : roles.filter((x) => x !== r);
    setRoles(next);
    start(async () => {
      const res = await setIntegrationRoles(def.id, next);
      if (!res.ok) { toast.error(res.error); setRoles(c?.allowed_roles ?? roles); return; }
      toast.success("Permissions updated");
      onChange(res.connection);
    });
  };
  const scopes = def.connection.type === "oauth" ? def.connection.scopes : [];
  return (
    <div className="space-y-6">
      <section>
        <H>Who can use it</H>
        <div className="divide-y rounded-lg border">
          {(["owner", "admin", "agent"] as MemberRole[]).map((r) => (
            <div key={r} className="flex items-center justify-between gap-3 px-3.5 py-3">
              <div>
                <p className="text-[13px] font-medium capitalize">{r}s</p>
                <p className="text-[12px] text-muted-foreground">{r === "owner" ? "Always allowed" : r === "admin" ? "Can also connect and configure" : "Can use its actions on quotations and customers"}</p>
              </div>
              <Switch checked={roles.includes(r)} onChange={(v) => toggle(r, v)} disabled={!c || !canManage || r === "owner" || pending} label={`${r}s can use ${def.name}`} />
            </div>
          ))}
        </div>
        {!c && <p className="mt-2 text-[12px] text-muted-foreground">Available after connecting.</p>}
        <p className="mt-2 text-[12px] text-muted-foreground">Automations run on behalf of the workspace and aren&apos;t limited by these roles.</p>
      </section>

      {scopes.length > 0 && (
        <section>
          <H>Permissions requested from {def.vendor}</H>
          <ul className="divide-y rounded-lg border">
            {scopes.map((s) => (
              <li key={s} className="px-3.5 py-2.5 text-[13px]">
                <p>{def.scopeNotes?.[s] ?? s}</p>
                <code className="text-[11px] break-all text-muted-foreground">{s}</code>
                {c && c.scopes.length > 0 && <span className="ms-2 text-[11px] text-success">{c.scopes.some((g) => g.toLowerCase().endsWith(s.toLowerCase())) || ["openid", "email", "offline_access"].includes(s) ? "granted" : ""}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <H>Data access</H>
        <ul className="space-y-2">{def.dataAccess.map((s) => <li key={s} className="flex items-start gap-2 text-[13px] text-muted-foreground"><span className="mt-[7px] size-1 shrink-0 rounded-full bg-muted-foreground/60" />{s}</li>)}</ul>
      </section>

      {def.compliance && (
        <section>
          <H>Messaging rules</H>
          <div className="space-y-2">{def.compliance.map((s) => <Notice key={s} icon={ShieldCheck}>{s}</Notice>)}</div>
        </section>
      )}

      <section className="rounded-lg border bg-muted/20 p-4 text-[12.5px] text-muted-foreground">
        <p className="flex items-center gap-1.5 font-medium text-foreground"><Lock className="size-3.5" /> Security</p>
        <ul className="mt-2 space-y-1.5">
          <li>Credentials and tokens are encrypted with AES-256-GCM, bound to your workspace, and never sent to the browser.</li>
          <li>Every connection, change and action is recorded in the Activity log.</li>
          <li>Supplier costs, profit and internal notes are never shared with any integration.</li>
        </ul>
      </section>
    </div>
  );
}

// ── Activity ────────────────────────────────────────────────────────

const KIND_ICON: Record<string, typeof Activity> = { connect: Plug, disconnect: LogOut, configure: Wrench, permission: Users, sync: RefreshCw, action: Zap, webhook: Link2, error: AlertTriangle, consent: ShieldCheck, automation: Zap, api_key: KeyRound };

export function ActivityList({ items }: { items: ActivityView[] }) {
  return (
    <ol className="relative space-y-0">
      {items.map((a, i) => {
        const Icon = KIND_ICON[a.kind] ?? Activity;
        return (
          <li key={a.id} className="relative flex animate-fade-up gap-3 pb-4" style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}>
            {i < items.length - 1 && <span aria-hidden className="absolute start-[13px] top-7 bottom-0 w-px bg-border" />}
            <span className={cn("relative grid size-7 shrink-0 place-items-center rounded-full border bg-card", a.level === "error" ? "text-danger" : a.level === "warn" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}><Icon className="size-3.5" /></span>
            <div className="min-w-0 pt-0.5">
              <p className={cn("text-[13px] leading-snug", a.level === "error" && "text-danger")}>{a.message}</p>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground"><RelativeTime iso={a.created_at} /></p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function ActivityPane({ def }: { def: IntegrationDef }) {
  const [items, setItems] = useState<ActivityView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = useCallback(() => start(async () => {
    const r = await getActivity(def.id);
    if (!r.ok) { setError(r.error); return; }
    setError(null);
    setItems(r.items);
  }), [def.id]);
  useEffect(() => { load(); }, [load]);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <H>Recent activity</H>
        <Button size="sm" variant="ghost" onClick={load} loading={pending}><RefreshCw className="size-3.5" /> Refresh</Button>
      </div>
      {error ? <Notice tone="warn">{error}</Notice> : items === null ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-md bg-muted/60" />)}</div>
      ) : items.length === 0 ? (
        <p className="rounded-lg border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">No activity yet. Connections, settings changes and every action will show up here.</p>
      ) : <ActivityList items={items} />}
    </div>
  );
}
