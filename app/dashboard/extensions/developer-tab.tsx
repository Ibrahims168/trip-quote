"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Code2, Copy, KeyRound, Lock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { RelativeTime } from "@/components/ui/relative-time";
import type { ApiKeyView } from "@/lib/integrations/types";
import { TRIGGER_IDS, TRIGGERS } from "@/lib/integrations/workflow";
import { cn } from "@/lib/utils";
import { createApiKey, revokeApiKey } from "./developer-actions";

const SCOPES = [
  { id: "quotes:read", label: "Read quotations", hint: "List and fetch quotations with services, itinerary and payments. No costs or profit." },
  { id: "customers:read", label: "Read customers", hint: "List and search customers." },
  { id: "customers:write", label: "Create customers", hint: "Add customers, e.g. from a website form. Fires “Customer added” automations." },
] as const;

export function DeveloperTab({ keys, canManage, allowed, ready, baseUrl }: { keys: ApiKeyView[] | null; canManage: boolean; allowed: boolean; ready: boolean; baseUrl: string }) {
  const router = useRouter();
  const [list, setList] = useState<ApiKeyView[]>(keys ?? []);
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<ApiKeyView | null>(null);
  const [pending, start] = useTransition();
  const active = list.filter((k) => !k.revoked_at);

  if (!allowed) {
    return (
      <div className="flex flex-col items-center rounded-xl border bg-gradient-to-b from-primary-soft/40 to-card px-6 py-14 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary"><Code2 className="size-5" /></span>
        <p className="mt-4 font-medium">The Developer API is part of paid plans</p>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">Connect your website, CRM or internal tools to TripQuote with secure, scoped API keys.</p>
        <Button size="sm" className="mt-5" asChild><Link href="/dashboard/billing">See plans</Link></Button>
      </div>
    );
  }

  return (
    <div className="grid gap-8 xl:grid-cols-[1fr_420px]">
      <div className="space-y-8">
        <section>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight">API keys</h2>
              <p className="text-[13px] text-muted-foreground">Keys belong to this workspace. Each one only has the permissions you choose.</p>
            </div>
            {canManage && ready && <Button size="sm" onClick={() => setCreating(true)}><Plus className="size-4" /> Create key</Button>}
          </div>
          {!ready ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">API keys need the latest database update (<code>20261209000000_integrations.sql</code>).</p>
          ) : !canManage ? (
            <p className="rounded-xl border bg-muted/40 px-4 py-3 text-[13px] text-muted-foreground">Only workspace owners and admins can view and create API keys.</p>
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-10 text-center text-[13px] text-muted-foreground">No API keys yet.</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {list.map((k) => {
                const expired = k.expires_at && new Date(k.expires_at) < new Date();
                return (
                  <li key={k.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3", (k.revoked_at || expired) && "opacity-60")}>
                    <KeyRound className="size-4 text-muted-foreground" />
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="text-[13.5px] font-medium">{k.name} {k.revoked_at ? <span className="ms-1 text-[11.5px] font-normal text-danger">Revoked</span> : expired ? <span className="ms-1 text-[11.5px] font-normal text-amber-600">Expired</span> : null}</p>
                      <p className="text-[12px] text-muted-foreground"><code className="font-mono">{k.prefix}…</code> · {k.scopes.join(", ")}</p>
                    </div>
                    <p className="text-[12px] text-muted-foreground">{k.last_used_at ? <>Used <RelativeTime iso={k.last_used_at} /></> : "Never used"}{k.expires_at && !k.revoked_at && <> · expires {new Date(k.expires_at).toLocaleDateString()}</>}</p>
                    {!k.revoked_at && <Button size="sm" variant="ghost" className="text-danger hover:bg-danger/10" onClick={() => setRevoke(k)}><Trash2 className="size-3.5" /> Revoke</Button>}
                  </li>
                );
              })}
            </ul>
          )}
          {active.length > 0 && <p className="mt-2 text-[12px] text-muted-foreground">{active.length} of 20 active keys.</p>}
        </section>

        <section>
          <h2 className="mb-3 text-[15px] font-semibold tracking-tight">Endpoints</h2>
          <div className="divide-y overflow-hidden rounded-xl border bg-card text-[13px]">
            {[
              ["GET", "/api/v1/quotes", "quotes:read", "List quotations. Filters: status, updated_since. Paginate with limit (≤100) and cursor."],
              ["GET", "/api/v1/quotes/{id}", "quotes:read", "One quotation with services (selling prices), itinerary and payments."],
              ["GET", "/api/v1/customers", "customers:read", "List customers. Search with q."],
              ["POST", "/api/v1/customers", "customers:write", "Create a customer: full_name (required), email, phone, country, notes, tags."],
            ].map(([m, p, s, d]) => (
              <div key={p + m} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-3">
                <span className={cn("rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold", m === "GET" ? "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300")}>{m}</span>
                <code className="font-mono text-[12.5px]">{p}</code>
                <span className="ms-auto rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">{s}</span>
                <p className="basis-full text-[12.5px] text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-[15px] font-semibold tracking-tight">Webhook events</h2>
          <p className="mb-3 text-[13px] text-muted-foreground">Add a “Send to Zapier or Make” step to any automation to receive these events, signed with your connection&apos;s secret.</p>
          <div className="flex flex-wrap gap-1.5">{TRIGGER_IDS.map((t) => <code key={t} title={TRIGGERS[t].label} className="rounded-md border bg-card px-2 py-1 font-mono text-[12px]">{t}</code>)}</div>
        </section>
      </div>

      <aside className="space-y-4">
        <CodeBlock title="Authenticate" code={`curl ${baseUrl}/api/v1/quotes?status=accepted \\\n  -H "Authorization: Bearer tq_live_…"`} />
        <CodeBlock title="Create a customer" code={`curl -X POST ${baseUrl}/api/v1/customers \\\n  -H "Authorization: Bearer tq_live_…" \\\n  -H "Content-Type: application/json" \\\n  -d '{"full_name":"Sara Cohen","email":"sara@example.com"}'`} />
        <CodeBlock title="Verify a webhook (Node.js)" code={`import { createHmac, timingSafeEqual } from "node:crypto";\n\nconst [t, v1] = req.headers["x-tripquote-signature"]\n  .split(",").map((p) => p.split("=")[1]);\nconst expected = createHmac("sha256", SECRET)\n  .update(\`\${t}.\${rawBody}\`).digest("hex");\nconst ok = timingSafeEqual(Buffer.from(v1), Buffer.from(expected))\n  && Math.abs(Date.now() / 1000 - Number(t)) < 300;`} />
        <div className="rounded-xl border bg-card p-4 text-[12.5px] text-muted-foreground">
          <p className="flex items-center gap-1.5 font-medium text-foreground"><ShieldCheck className="size-3.5" /> Limits &amp; security</p>
          <ul className="mt-2 space-y-1.5">
            <li>120 requests per minute per key. 429 responses include Retry-After.</li>
            <li>Keys are shown once and stored only as a SHA-256 hash.</li>
            <li>Never put API keys in website or app code that runs in a browser. Call the API from your server.</li>
            <li>Errors: <code className="font-mono">{"{ error: { status, message } }"}</code></li>
          </ul>
        </div>
      </aside>

      <CreateKeyDialog open={creating} onClose={() => setCreating(false)} onCreated={(key, view) => { setCreating(false); setRevealed(key); setList((l) => [view, ...l]); router.refresh(); }} />

      <Dialog open={revealed !== null} onClose={() => setRevealed(null)} title="Copy your API key" description="This is the only time it will be shown.">
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-md border bg-muted/40 py-1.5 ps-3 pe-1.5">
            <code className="min-w-0 flex-1 font-mono text-[12.5px] break-all">{revealed}</code>
            <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(revealed ?? ""); toast.success("API key copied"); }}><Copy className="size-3.5" /> Copy</Button>
          </div>
          <p className="flex items-start gap-2 text-[12.5px] text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Store it in your server&apos;s secret manager. If you lose it, revoke it and create a new one.</p>
        </div>
      </Dialog>

      <Dialog open={revoke !== null} onClose={() => setRevoke(null)} title="Revoke API key?" description={revoke ? `${revoke.name} (${revoke.prefix}…)` : undefined}
        footer={<><Button variant="ghost" size="sm" onClick={() => setRevoke(null)}>Cancel</Button><Button variant="danger" size="sm" loading={pending} onClick={() => start(async () => {
          const k = revoke!;
          const r = await revokeApiKey(k.id);
          if (!r.ok) return void toast.error(r.error);
          setList((l) => l.map((x) => (x.id === k.id ? { ...x, revoked_at: new Date().toISOString() } : x)));
          setRevoke(null);
          toast.success("Key revoked");
        })}>Revoke</Button></>}>
        <p className="text-[13.5px] text-muted-foreground">Anything using this key stops working immediately. This can&apos;t be undone.</p>
      </Dialog>
    </div>
  );
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-[#0d1424] text-[#d6deeb] dark:bg-black/40">
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2">
        <p className="text-[12px] font-medium text-white/70">{title}</p>
        <button type="button" onClick={() => { void navigator.clipboard.writeText(code); toast.success("Copied"); }} className="rounded p-1 text-white/50 hover:bg-white/10 hover:text-white" aria-label={`Copy ${title}`}><Copy className="size-3.5" /></button>
      </div>
      <pre className="scroll-thin overflow-x-auto px-3.5 py-3 font-mono text-[11.5px] leading-relaxed"><code>{code}</code></pre>
    </div>
  );
}

function CreateKeyDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (key: string, view: ApiKeyView) => void }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["quotes:read"]);
  const [expires, setExpires] = useState("90");
  const [pending, start] = useTransition();
  const submit = () => start(async () => {
    const r = await createApiKey({ name, scopes, expiresInDays: Number(expires) });
    if (!r.ok) return void toast.error(r.error);
    setName(""); setScopes(["quotes:read"]); setExpires("90");
    onCreated(r.key, r.view);
  });
  return (
    <Dialog open={open} onClose={onClose} title="Create API key" description="Give it only the permissions it needs."
      footer={<><Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" loading={pending} onClick={submit}><Lock className="size-3.5" /> Create key</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-4">
        <div>
          <label htmlFor="key-name" className="mb-1.5 block text-[13px] font-medium">Name</label>
          <Input id="key-name" value={name} maxLength={80} placeholder="e.g. Website booking form" onChange={(e) => setName(e.target.value)} autoFocus />
        </div>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Permissions</legend>
          <div className="space-y-2">
            {SCOPES.map((s) => (
              <label key={s.id} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors", scopes.includes(s.id) ? "border-primary/50 bg-primary-soft/40" : "hover:bg-muted/40")}>
                <input type="checkbox" checked={scopes.includes(s.id)} onChange={(e) => setScopes((x) => (e.target.checked ? [...x, s.id] : x.filter((y) => y !== s.id)))} className="mt-0.5 accent-[var(--primary)]" />
                <span><span className="block text-[13px] font-medium">{s.label} <code className="ms-1 text-[11px] font-normal text-muted-foreground">{s.id}</code></span><span className="block text-[12px] text-muted-foreground">{s.hint}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor="key-exp" className="mb-1.5 block text-[13px] font-medium">Expires</label>
          <Select id="key-exp" value={expires} onChange={(e) => setExpires(e.target.value)} className="max-w-xs">
            <option value="30">In 30 days</option><option value="90">In 90 days</option><option value="365">In 1 year</option><option value="0">Never</option>
          </Select>
        </div>
      </form>
    </Dialog>
  );
}
