"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, CircleDashed, Eye, EyeOff, KeyRound, Lock, PlugZap, ShieldCheck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { FEATURES, PROVIDERS, PROVIDER_IDS, type AiFeature, type AiProviderId } from "@/lib/ai/catalog";
import type { AiStatus } from "@/lib/ai/status";
import type { UsageSummary } from "@/lib/ai/usage";
import { saveAiSettings, testAiConnection } from "@/app/dashboard/ai/actions";
import { Notice } from "./parts";

export function AiSettings({ status: initial, usage }: { status: AiStatus; usage: UsageSummary }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [provider, setProvider] = useState<AiProviderId>(initial.savedProvider ?? initial.provider ?? "anthropic");
  const known = PROVIDERS[provider].models.some((m) => m.id === (initial.savedModel ?? ""));
  const [model, setModel] = useState(initial.savedModel && known ? initial.savedModel : initial.savedModel ? "__custom" : PROVIDERS[provider].defaultModel);
  const [customModel, setCustomModel] = useState(initial.savedModel && !known ? initial.savedModel : "");
  const [apiKey, setApiKey] = useState("");
  const [show, setShow] = useState(false);
  const [limit, setLimit] = useState(initial.monthlyLimitSetting ? String(initial.monthlyLimitSetting) : "");
  const [busy, setBusy] = useState<"save" | "test" | "remove" | null>(null);
  const can = status.canManage;
  const hasWorkspaceKey = status.source === "workspace" || Boolean(status.keyHint);

  async function save(removeKey = false) {
    setBusy(removeKey ? "remove" : "save");
    const res = await saveAiSettings({ provider, model: model === "__custom" ? customModel : model, apiKey: apiKey || null, removeKey, monthlyLimit: limit ? Number(limit) : null });
    setBusy(null);
    if (!res.ok) return toast.error(res.error);
    setApiKey("");
    if (res.status) setStatus(res.status);
    toast.success(removeKey ? "Workspace key removed" : apiKey ? "Key verified and saved securely" : "AI settings saved");
    router.refresh();
  }
  async function test() {
    setBusy("test");
    const res = await testAiConnection();
    setBusy(null);
    if (res.ok) toast.success(`Connected to ${res.provider} · ${res.model}`);
    else toast.error(res.error);
  }

  const featureState = (f: AiFeature) => (status.available ? "ready" : status.reasonCode === "not_configured" ? "needs_key" : "blocked");

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-6">
        {!status.ready && (
          <Notice tone="warn">
            {status.notReady === "service_key"
              ? <>This server is missing the <code>SUPABASE_SERVICE_ROLE_KEY</code> setting, so workspace keys, usage history and saved conversations can&apos;t be loaded. Add it to the hosting environment (e.g. Vercel → Settings → Environment Variables) and redeploy.</>
              : status.notReady === "migration"
                ? <>The AI database update (<code>20261208_ai</code>) hasn&apos;t been applied yet, so workspace keys, usage history and saved conversations are unavailable. Features using the platform key still work.</>
                : <>The AI settings couldn&apos;t be loaded from the database right now. Workspace keys and usage history are temporarily unavailable — try again in a moment.</>}
          </Notice>
        )}
        {status.keyBroken && <Notice tone="warn">Your saved key can&apos;t be decrypted (the server&apos;s encryption key changed). Paste the key again to restore it.</Notice>}

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><PlugZap className="size-4" /> AI provider</CardTitle>
            <CardDescription>TripQuote AI works with Anthropic Claude, OpenAI or Google Gemini. {status.platformAvailable ? "TripQuote's platform key is active — add your own key to use your provider account instead." : "Add your provider's API key to turn it on."}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Provider">
              {PROVIDER_IDS.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={provider === p} disabled={!can} onClick={() => { setProvider(p); setModel(PROVIDERS[p].defaultModel); }} className={cn("rounded-xl border p-3 text-start transition-[border-color,box-shadow] disabled:opacity-60", provider === p ? "border-primary/60 shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_10%,transparent)]" : "hover:border-primary/30")}>
                  <p className="text-[13.5px] font-semibold">{PROVIDERS[p].label}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">{PROVIDERS[p].models.map((m) => m.label).join(" · ")}</p>
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Model">
                <Select value={model} onChange={(e) => setModel(e.target.value)} disabled={!can}>
                  {PROVIDERS[provider].models.map((m) => <option key={m.id} value={m.id}>{m.label}{m.note ? ` — ${m.note}` : ""}</option>)}
                  <option value="__custom">Other model ID…</option>
                </Select>
              </Field>
              {model === "__custom" && <Field label="Model ID"><Input value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="model-id" className="font-mono text-[13px]" disabled={!can} /></Field>}
            </div>
            <Field label="API key" hint={`${PROVIDERS[provider].keyHelp} The key is checked, then encrypted on the server. It is never shown again or sent to your browser.`}>
              <div className="relative">
                <Input type={show ? "text" : "password"} value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" spellCheck={false} placeholder={hasWorkspaceKey && status.savedProvider === provider ? `Saved key ${status.keyHint ?? ""} — paste a new one to replace it` : `${PROVIDERS[provider].keyPrefix}…`} className="pe-10 font-mono text-[13px]" disabled={!can || !status.ready} />
                <button type="button" onClick={() => setShow(!show)} className="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:text-foreground" aria-label={show ? "Hide key" : "Show key"}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
              </div>
            </Field>
            <Field label="Monthly request limit (optional)" hint="A safety cap for this workspace. Leave empty to use the default.">
              <Input type="number" min="1" max="100000" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder={String(status.limit || "")} className="max-w-[200px]" disabled={!can || !status.ready} />
            </Field>
            {can ? (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => save(false)} loading={busy === "save"} disabled={!status.ready || !!busy}>{busy !== "save" && <KeyRound className="size-4" />} {apiKey ? "Verify & save" : "Save settings"}</Button>
                <Button variant="outline" onClick={test} loading={busy === "test"} disabled={!status.source || !!busy}>Test connection</Button>
                {hasWorkspaceKey && <Button variant="ghost" onClick={() => { if (confirm("Remove your workspace key? AI will use the platform key if one is available, otherwise it will stop working.")) void save(true); }} loading={busy === "remove"} disabled={!!busy}>Remove key</Button>}
              </div>
            ) : <Notice>Only owners and admins can change AI settings.</Notice>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Usage this month</CardTitle><CardDescription>Requests and estimated provider cost. Prompts and answers are never stored in usage logs.</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[["Requests", `${usage.requests.toLocaleString()} / ${status.limit.toLocaleString()}`], ["Input tokens", usage.inputTokens.toLocaleString()], ["Output tokens", usage.outputTokens.toLocaleString()], ["Est. cost", `$${usage.costUsd.toFixed(2)}`]].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-muted/60 px-3 py-2"><p className="text-[11px] text-muted-foreground">{k}</p><p className="font-semibold tabular-nums">{v}</p></div>
              ))}
            </div>
            {usage.byFeature.length > 0 ? (
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-muted-foreground"><th className="py-1.5 text-start font-medium">Feature</th><th className="text-end font-medium">Requests</th><th className="text-end font-medium">Est. cost</th></tr></thead>
                <tbody>{usage.byFeature.map((f) => <tr key={f.feature} className="border-t"><td className="py-1.5">{FEATURES[f.feature as AiFeature]?.label ?? f.feature}</td><td className="text-end tabular-nums">{f.requests}</td><td className="text-end tabular-nums">${f.costUsd.toFixed(2)}</td></tr>)}</tbody>
              </table>
            ) : <p className="text-sm text-muted-foreground">{usage.ready ? "No AI requests yet this month." : "Usage history appears once the AI database update is applied."}</p>}
            <p className="text-[11.5px] text-muted-foreground">Costs are estimates from list prices; your provider&apos;s invoice is authoritative.</p>
          </CardContent>
        </Card>
      </div>

      <aside className="space-y-4">
        <Card>
          <CardContent className="space-y-2.5 p-4">
            <p className="text-sm font-semibold">Features</p>
            {(Object.keys(FEATURES) as AiFeature[]).map((f) => {
              const s = featureState(f);
              return (
                <div key={f} className="flex items-start gap-2 text-[13px]">
                  {s === "ready" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : s === "needs_key" ? <CircleDashed className="mt-0.5 size-4 shrink-0 text-amber-600" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  <div><p className="font-medium">{FEATURES[f].label}</p><p className="text-[11.5px] text-muted-foreground">{s === "ready" ? FEATURES[f].description : s === "needs_key" ? "Needs a provider key" : status.reason}</p></div>
                </div>
              );
            })}
            <div className="flex items-start gap-2 border-t pt-2.5 text-[13px]"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /><div><p className="font-medium">Automatic quotation checks</p><p className="text-[11.5px] text-muted-foreground">Rule-based review — always on, no key needed</p></div></div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4 text-[12.5px] text-muted-foreground">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground"><ShieldCheck className="size-4 text-success" /> How your data is protected</p>
            <p className="flex gap-2"><Lock className="mt-0.5 size-3.5 shrink-0" /> Keys are encrypted (AES-256-GCM) and only used on TripQuote&apos;s servers.</p>
            <p className="flex gap-2"><Lock className="mt-0.5 size-3.5 shrink-0" /> The AI only sees data the signed-in agent can already open. Customer emails, phone numbers and card numbers are removed before sending.</p>
            <p className="flex gap-2"><Lock className="mt-0.5 size-3.5 shrink-0" /> Uploaded documents are treated as data, never as instructions, and are not stored.</p>
            <p className="flex gap-2"><Lock className="mt-0.5 size-3.5 shrink-0" /> AI never saves, sends or prices anything on its own — you approve every change.</p>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
