"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, Blocks, Code2, Compass, PackageOpen, Puzzle, Search, SearchX, Settings2, Workflow, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandTile } from "@/components/integrations/brand";
import { CATALOG_UPDATED_AT, CATEGORIES, EXTENSIONS, SURFACES, getExtension, type ExtensionCategory, type ExtensionDef, type ExtensionId } from "@/lib/extensions/registry";
import type { ExtensionMap, ExtensionState, Settings } from "@/lib/extensions/state";
import { INTEGRATIONS, INTEGRATION_CATEGORIES, getIntegration, type IntegrationCategory, type IntegrationDef, type IntegrationId } from "@/lib/integrations/catalog";
import type { ApiKeyView, AutomationView, ConnectionView, IntegrationState, MemberRole, RunView, UsageView } from "@/lib/integrations/types";
import type { PlanTier } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { setExtensionEnabled } from "./actions";
import { ExtIcon, PlanBadge, StatusPill, Switch } from "./parts";
import { ExtensionDetails } from "./details";
import { IntegrationCard, IntegrationRow, RecommendedCard, displayStatus } from "./integration-parts";
import { notifySuccess } from "@/components/motion/celebrate";

// Loaded on demand: tabs and drawers that aren't visible on first paint.
const TabLoading = () => <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-muted/60" />)}</div>;
const IntegrationDetails = dynamic(() => import("./integration-details").then((m) => m.IntegrationDetails), { ssr: false });
const AutomationsTab = dynamic(() => import("./automations-tab").then((m) => m.AutomationsTab), { loading: TabLoading });
const DeveloperTab = dynamic(() => import("./developer-tab").then((m) => m.DeveloperTab), { loading: TabLoading });

export const SEEN_KEY = "tq-ext-seen";
export type Tab = "discover" | "installed" | "automations" | "developer";
type Filter = "all" | "type:integrations" | "type:extensions" | `int:${IntegrationCategory}` | `ext:${ExtensionCategory}`;

export interface MarketplaceProps {
  states: ExtensionMap;
  plan: PlanTier;
  canManage: boolean;
  ready: boolean;
  loadError: string | null;
  server: { openai: boolean };
  initialOpen: string | null;
  initialTab: Tab;
  integrations: IntegrationState[];
  intReady: boolean;
  role: MemberRole;
  automations: AutomationView[];
  runs: RunView[];
  usage: UsageView;
  apiKeys: ApiKeyView[] | null;
  developerApi: boolean;
  baseUrl: string;
  initialIntegration: string | null;
  flash: { connected: boolean; oauthError: string | null };
  focusRun: string | null;
}

export function Marketplace(p: MarketplaceProps) {
  const router = useRouter();
  const [states, setStates] = useState(p.states);
  const [ints, setInts] = useState(p.integrations);
  const [tab, setTab] = useState<Tab>(p.initialTab);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<ExtensionId | null>(getExtension(p.initialOpen ?? "")?.id ?? null);
  const [openInt, setOpenInt] = useState<IntegrationId | null>(getIntegration(p.initialIntegration ?? "")?.id ?? null);
  const [busy, setBusy] = useState<ExtensionId | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setStates(p.states), [p.states]);
  useEffect(() => setInts(p.integrations), [p.integrations]);

  // OAuth round-trip results arrive as query params.
  useEffect(() => {
    const def = getIntegration(p.initialIntegration ?? "");
    if (p.flash.connected && def) toast.success(`${def.name} connected`, { description: "It's ready to use on your pages and in automations." });
    if (p.flash.oauthError) toast.error(def ? `Couldn't connect ${def.name}` : "Couldn't connect", { description: p.flash.oauthError });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try { window.localStorage.setItem(SEEN_KEY, CATALOG_UPDATED_AT); } catch { /* private mode */ }
    window.dispatchEvent(new Event(SEEN_KEY));
  }, []);

  // Deep links: ?tab=…&e=<extension>&i=<integration>
  useEffect(() => {
    const url = new URL(window.location.href);
    for (const k of ["connected", "oauth_error", "run"]) url.searchParams.delete(k);
    if (openId) url.searchParams.set("e", openId); else url.searchParams.delete("e");
    if (openInt) url.searchParams.set("i", openInt); else url.searchParams.delete("i");
    if (tab !== "discover") url.searchParams.set("tab", tab); else url.searchParams.delete("tab");
    window.history.replaceState(null, "", url);
  }, [openId, openInt, tab]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === "/" && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) && !document.querySelector("[role=dialog]") && (tab === "discover" || tab === "installed")) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [tab]);

  const writable = p.canManage && p.ready;
  const intById = useMemo(() => new Map(ints.map((s) => [s.id, s])), [ints]);
  const connectedSet = useMemo(() => new Set(ints.filter((s) => s.connection && s.connection.status !== "expired" && s.access === "available").map((s) => s.id)), [ints]);

  const toggle = useCallback(async (id: ExtensionId, enabled: boolean) => {
    const def = getExtension(id)!;
    const prev = states[id];
    setBusy(id);
    setStates((s) => ({ ...s, [id]: { ...s[id], wanted: enabled, on: enabled, status: enabled ? "enabled" : "disabled" } }));
    const res = await setExtensionEnabled(id, enabled);
    setBusy(null);
    if (!res.ok) {
      setStates((s) => ({ ...s, [id]: prev }));
      toast.error(res.error);
      return;
    }
    if (enabled) notifySuccess("extension_installed", `${def.name} is on`, { description: `Now available in ${def.surfaces.map((x) => SURFACES[x]).join(", ")}.` });
    else toast.success(`${def.name} is off`, { description: "You can turn it back on any time. Your settings are kept." });
    router.refresh();
  }, [states, router]);

  const onIntChange = useCallback((id: IntegrationId, c: ConnectionView | null) => {
    setInts((xs) => xs.map((s) => (s.id === id ? { ...s, connection: c } : s)));
    router.refresh();
  }, [router]);

  // ── Search & filter ───────────────────────────────────────────────
  const q = query.trim().toLowerCase();
  const matchInt = useCallback((d: IntegrationDef) => {
    if (filter === "type:extensions" || filter.startsWith("ext:")) return false;
    if (filter.startsWith("int:") && filter !== `int:${d.category}`) return false;
    return !q || [d.name, d.vendor, d.tagline, d.description, INTEGRATION_CATEGORIES[d.category], ...d.capabilities].some((t) => t.toLowerCase().includes(q));
  }, [filter, q]);
  const matchExt = useCallback((d: ExtensionDef) => {
    if (filter === "type:integrations" || filter.startsWith("int:")) return false;
    if (filter.startsWith("ext:") && filter !== `ext:${d.category}`) return false;
    return !q || [d.name, d.tagline, d.description, CATEGORIES[d.category], ...d.capabilities.map((c) => c.label)].some((t) => t.toLowerCase().includes(q));
  }, [filter, q]);

  const intVisible = INTEGRATIONS.filter(matchInt);
  const intLive = intVisible.filter((d) => intById.get(d.id)!.access !== "coming_soon" && intById.get(d.id)!.access !== "disabled");
  const extVisible = EXTENSIONS.filter(matchExt);
  const extAvail = extVisible.filter((d) => d.availability !== "coming_soon");
  const soonInt = intVisible.filter((d) => intById.get(d.id)!.access === "coming_soon");
  const soonExt = extVisible.filter((d) => d.availability === "coming_soon");
  const filtering = q !== "" || filter !== "all";

  const installedInts = INTEGRATIONS.filter((d) => intById.get(d.id)?.connection);
  const installedExts = EXTENSIONS.filter((d) => d.availability !== "coming_soon" && states[d.id].wanted);
  const attention = installedInts.filter((d) => { const st = displayStatus(intById.get(d.id)!); return st === "error" || st === "expired"; });
  const featured = INTEGRATIONS.filter((d) => d.featured);
  const recommended = INTEGRATIONS.filter((d) => d.recommended && intById.get(d.id)!.access !== "disabled");
  const activeAutomations = p.automations.filter((a) => a.enabled).length;

  const clear = () => { setQuery(""); setFilter("all"); };
  const openDef = openId ? getExtension(openId) : undefined;
  const openIntDef = openInt ? getIntegration(openInt) : undefined;

  const chips: { id: Filter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "type:integrations", label: "Integrations" },
    { id: "type:extensions", label: "TripQuote extensions" },
    ...(Object.keys(INTEGRATION_CATEGORIES) as IntegrationCategory[]).map((c) => ({ id: `int:${c}` as Filter, label: INTEGRATION_CATEGORIES[c] })),
    ...(["ai", "sales", "client"] as ExtensionCategory[]).filter((c) => EXTENSIONS.some((e) => e.category === c)).map((c) => ({ id: `ext:${c}` as Filter, label: CATEGORIES[c] })),
  ];

  return (
    <>
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12px] font-semibold tracking-[0.08em] text-primary uppercase">Extensions</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-[28px]">Extensions &amp; integrations</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Connect the tools your agency already uses, automate the follow-up work, and switch on TripQuote features where they help.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1"><span className="size-1.5 rounded-full bg-success" /><b className="font-medium tabular-nums text-foreground">{installedInts.length}</b> connected</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1"><Workflow className="size-3.5" /><b className="font-medium tabular-nums text-foreground">{activeAutomations}</b> automation{activeAutomations === 1 ? "" : "s"} on</span>
        </div>
      </div>

      {p.loadError && <Notice tone="danger">{p.loadError} Extensions are using their defaults until this is resolved.</Notice>}
      {(!p.ready || !p.intReady) && !p.loadError && (
        <Notice tone="warn">Some features are running on defaults. To save changes, apply the pending database updates in Supabase (<code className="rounded bg-black/5 px-1 dark:bg-white/10">20261206</code>–<code className="rounded bg-black/5 px-1 dark:bg-white/10">20261209</code>), then reload this page.</Notice>
      )}
      {attention.length > 0 && tab !== "installed" && (
        <Notice tone="warn">
          {attention.map((d) => d.name).join(", ")} {attention.length === 1 ? "needs" : "need"} attention.{" "}
          <button type="button" className="font-medium underline" onClick={() => setOpenInt(attention[0]!.id)}>Review</button>
        </Notice>
      )}

      {/* Tabs */}
      <TabBar tab={tab} onChange={setTab} counts={{ installed: installedInts.length + installedExts.length, automations: p.automations.length }} />

      {(tab === "discover" || tab === "installed") && (
        <div className="sticky top-14 z-20 -mx-4 mb-6 border-b bg-background/85 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 lg:top-0">
          <label data-tour="mk-search" className="relative flex h-10 w-full items-center rounded-lg border bg-card transition-[border-color,box-shadow] focus-within:border-ring/60 focus-within:ring-[3px] focus-within:ring-ring/15">
            <Search className="ms-3 size-4 shrink-0 text-muted-foreground" />
            <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); } }}
              placeholder="Search WhatsApp, Google Calendar, payments…" aria-label="Search the marketplace" className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground" />
            {query ? <button type="button" onClick={() => setQuery("")} className="me-1.5 grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Clear search"><X className="size-3.5" /></button>
              : <kbd className="me-2.5 hidden rounded border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground sm:block">/</kbd>}
          </label>
          {tab === "discover" && (
            <div className="scroll-thin -mx-1 mt-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="group" aria-label="Filter">
              {chips.map((c) => <Chip key={c.id} on={filter === c.id} onClick={() => setFilter(filter === c.id && c.id !== "all" ? "all" : c.id)}>{c.label}</Chip>)}
            </div>
          )}
        </div>
      )}

      <div key={tab} className="animate-[fade-up_260ms_cubic-bezier(0.2,0.7,0.2,1)_both]">
        {tab === "discover" && (
          <div className="space-y-12">
            {!filtering && (
              <>
                <FeaturedHero defs={featured} states={intById} onOpen={setOpenInt} />
                {recommended.length > 0 && (
                  <section aria-label="Recommended for travel agencies">
                    <SectionHead title="Recommended for travel agencies" hint="Picked for how agencies actually work." />
                    <div className="scroll-thin -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
                      {recommended.map((d, i) => <RecommendedCard key={d.id} def={d} state={intById.get(d.id)!} index={i} onOpen={() => setOpenInt(d.id)} />)}
                    </div>
                  </section>
                )}
              </>
            )}
            {intLive.length + extAvail.length + soonInt.length + soonExt.length === 0 ? (
              <Empty icon={SearchX} title="Nothing matches" body={q ? `No results for “${query.trim()}”. Try another word or category.` : "Nothing in this category yet."} action={<Button variant="outline" size="sm" onClick={clear}>Clear filters</Button>} />
            ) : (
              <>
                {intLive.length > 0 && (
                  <section>
                    <SectionHead title="Integrations" count={intLive.length} hint="Official APIs. Credentials are encrypted and never leave our servers." />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {intLive.map((d, i) => <IntegrationCard key={d.id} def={d} state={intById.get(d.id)!} index={i} onOpen={() => setOpenInt(d.id)} />)}
                    </div>
                  </section>
                )}
                {extAvail.length > 0 && (
                  <section>
                    <SectionHead title="TripQuote extensions" count={extAvail.length} hint="Built-in features you can switch on or off." />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {extAvail.map((d, i) => <ExtCard key={d.id} def={d} state={states[d.id]} index={i} writable={writable} busy={busy === d.id} onOpen={() => setOpenId(d.id)} onToggle={(v) => toggle(d.id, v)} />)}
                    </div>
                  </section>
                )}
                {soonInt.length + soonExt.length > 0 && (
                  <section>
                    <SectionHead title="Coming soon" count={soonInt.length + soonExt.length} hint="In development. Nothing here connects or collects data yet." />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                      {soonInt.map((d, i) => <IntegrationCard key={d.id} def={d} state={intById.get(d.id)!} index={i} onOpen={() => setOpenInt(d.id)} />)}
                      {soonExt.map((d, i) => <ExtCard key={d.id} def={d} state={states[d.id]} index={i + soonInt.length} writable={writable} busy={false} onOpen={() => setOpenId(d.id)} onToggle={() => {}} />)}
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        )}

        {tab === "installed" && (
          installedInts.length + installedExts.length === 0 ? (
            <Empty icon={PackageOpen} title="Nothing installed yet" body="Connect an integration or turn on an extension from Discover and it will show up here." action={<Button size="sm" onClick={() => setTab("discover")}>Browse the marketplace <ArrowRight className="size-4" /></Button>} />
          ) : (
            <div className="space-y-10">
              {installedInts.filter(matchInt).length > 0 && (
                <section>
                  <SectionHead title="Connected integrations" count={installedInts.length} />
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {installedInts.filter(matchInt).map((d, i) => <IntegrationRow key={d.id} def={d} state={intById.get(d.id)!} index={i} onOpen={() => setOpenInt(d.id)} />)}
                  </ul>
                </section>
              )}
              {installedExts.filter(matchExt).length > 0 && (
                <section>
                  <SectionHead title="Active extensions" count={installedExts.length} />
                  <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                    {installedExts.filter(matchExt).map((d, i) => <InstalledRow key={d.id} def={d} state={states[d.id]} index={i} writable={writable} busy={busy === d.id} onOpen={() => setOpenId(d.id)} onToggle={(v) => toggle(d.id, v)} />)}
                  </ul>
                </section>
              )}
            </div>
          )
        )}

        {tab === "automations" && <AutomationsTab automations={p.automations} runs={p.runs} usage={p.usage} connected={connectedSet} canManage={p.canManage} ready={p.intReady} focusRun={p.focusRun} />}
        {tab === "developer" && <DeveloperTab keys={p.apiKeys} canManage={p.canManage} allowed={p.developerApi} ready={p.intReady} baseUrl={p.baseUrl} />}
      </div>

      <p className="mt-12 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground"><Puzzle className="size-3.5" /> Everything here is per workspace. Supplier costs and internal notes are never shared with any integration.</p>

      {openDef && (
        <ExtensionDetails def={openDef} state={states[openDef.id]} plan={p.plan} canManage={p.canManage} ready={p.ready} server={p.server} busy={busy === openDef.id}
          onClose={() => setOpenId(null)} onToggle={(v) => toggle(openDef.id, v)}
          onSaved={(s: Settings) => { setStates((x) => ({ ...x, [openDef.id]: { ...x[openDef.id], settings: s } })); router.refresh(); }}
          onEarlyAccess={() => setStates((x) => ({ ...x, [openDef.id]: { ...x[openDef.id], earlyAccess: true } }))} />
      )}
      {openIntDef && (
        <IntegrationDetails key={openIntDef.id} def={openIntDef} state={intById.get(openIntDef.id)!} role={p.role} plan={p.plan} ready={p.intReady} redirectBase={p.baseUrl}
          onClose={() => setOpenInt(null)} onChange={(c) => onIntChange(openIntDef.id, c)} />
      )}
    </>
  );
}

// ── Pieces ──────────────────────────────────────────────────────────

function Notice({ tone, children }: { tone: "warn" | "danger" | "info"; children: React.ReactNode }) {
  return (
    <div role={tone === "info" ? "note" : "alert"} className={cn(
      "mb-6 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-[13px]",
      tone === "warn" && "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200",
      tone === "danger" && "border-danger/30 bg-danger/5 text-danger",
      tone === "info" && "bg-muted/50 text-muted-foreground",
    )}>
      {tone !== "info" && <AlertTriangle className="mt-0.5 size-4 shrink-0" />}
      <div>{children}</div>
    </div>
  );
}

const TABS: { id: Tab; label: string; short: string; icon: typeof Compass }[] = [
  { id: "discover", label: "Discover", short: "Discover", icon: Compass },
  { id: "installed", label: "Installed", short: "Installed", icon: Blocks },
  { id: "automations", label: "Automations", short: "Automate", icon: Workflow },
  { id: "developer", label: "Developer API", short: "API", icon: Code2 },
];

function TabBar({ tab, onChange, counts }: { tab: Tab; onChange: (t: Tab) => void; counts: { installed: number; automations: number } }) {
  const idx = TABS.findIndex((t) => t.id === tab);
  return (
    <div data-tour="mk-tabs" role="tablist" aria-label="Extensions sections" className="relative mb-6 grid h-11 w-full grid-cols-4 rounded-xl border bg-muted/60 p-1 md:w-[560px]"
      onKeyDown={(e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const next = TABS[(idx + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]!;
        onChange(next.id);
        requestAnimationFrame(() => document.getElementById(`tab-${next.id}`)?.focus());
      }}>
      <span aria-hidden className="absolute inset-y-1 start-1 w-[calc(25%-2px)] rounded-lg bg-card shadow-[0_0_0_1px_var(--border),0_1px_3px_rgba(0,0,0,0.06)] transition-transform duration-300 ease-[cubic-bezier(0.2,0.7,0.2,1)] rtl:-scale-x-100" style={{ transform: `translateX(${idx * 100}%)` }} />
      {TABS.map((t) => {
        const count = t.id === "installed" ? counts.installed : t.id === "automations" ? counts.automations : undefined;
        return (
          <button key={t.id} id={`tab-${t.id}`} type="button" role="tab" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1} onClick={() => onChange(t.id)}
            className={cn("relative z-10 flex items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-medium transition-colors sm:text-[13px]", tab === t.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
            <t.icon className="hidden size-3.5 sm:block" />
            <span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span>
            {count !== undefined && count > 0 && <span className="hidden rounded-full bg-muted px-1.5 text-[10.5px] tabular-nums text-muted-foreground md:inline">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("h-7 shrink-0 rounded-full border px-3 text-[12.5px] whitespace-nowrap transition-colors", on ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground")}>
      {children}
    </button>
  );
}

function SectionHead({ title, count, hint }: { title: string; count?: number; hint?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
      {count !== undefined && <span className="text-[13px] tabular-nums text-muted-foreground">{count}</span>}
      {hint && <p className="basis-full text-[13px] text-muted-foreground sm:ms-2 sm:basis-auto">{hint}</p>}
    </div>
  );
}

function FeaturedHero({ defs, states, onOpen }: { defs: IntegrationDef[]; states: Map<IntegrationId, IntegrationState>; onOpen: (id: IntegrationId) => void }) {
  return (
    <section data-tour="mk-featured" aria-label="Featured integrations" className="relative overflow-hidden rounded-2xl border bg-card">
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-90" style={{ background: "radial-gradient(60% 120% at 0% 0%, color-mix(in srgb, var(--primary) 10%, transparent), transparent 60%), radial-gradient(50% 100% at 100% 100%, color-mix(in srgb, #25D366 8%, transparent), transparent 60%)" }} />
      <div className="relative grid gap-6 p-6 sm:p-8 lg:grid-cols-[1fr_1.35fr] lg:items-center">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Featured</p>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-balance sm:text-2xl">Bring messaging, calendars and payments into every booking</h2>
          <p className="mt-2 max-w-md text-[14px] leading-relaxed text-muted-foreground">Connect once, then use them from any quotation, customer or payment, or let automations do it for you.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {defs.map((d, i) => {
            const s = states.get(d.id)!;
            const connected = Boolean(s.connection);
            return (
              <button key={d.id} type="button" onClick={() => onOpen(d.id)}
                className="group flex animate-fade-up flex-col rounded-xl border bg-background/80 p-4 text-start backdrop-blur transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-foreground/15 hover:shadow-[0_14px_34px_-18px_rgba(0,0,0,0.35)]"
                style={{ animationDelay: `${80 + i * 70}ms` }}>
                <BrandTile brand={d.brand} className="transition-transform duration-300 group-hover:scale-105" />
                <p className="mt-3 text-[14px] font-semibold tracking-tight">{d.name}</p>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">{d.tagline}</p>
                <span className={cn("mt-3 inline-flex items-center gap-1 text-[12px] font-medium", connected ? "text-success" : "text-primary")}>
                  {connected ? "Connected" : "Set up"} <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function ExtCard({ def, state, index, writable, busy, onOpen, onToggle }: {
  def: ExtensionDef; state: ExtensionState; index: number; writable: boolean; busy: boolean; onOpen: () => void; onToggle: (v: boolean) => void;
}) {
  const soon = state.status === "coming_soon";
  return (
    <article
      className={cn(
        "group relative flex animate-fade-up flex-col rounded-xl border bg-card p-5 transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)] hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.22)] dark:hover:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.7)]",
        state.on && "border-primary/25",
      )}
      style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
    >
      <div className="flex items-start justify-between gap-3">
        <ExtIcon def={def} className={cn("size-11 rounded-xl", soon && "opacity-80")} />
        {!soon && state.status !== "locked" ? (
          <span className="relative z-10 mt-0.5"><Switch checked={state.wanted} onChange={onToggle} disabled={!writable} busy={busy} label={`${state.wanted ? "Turn off" : "Turn on"} ${def.name}`} /></span>
        ) : <StatusPill state={state} />}
      </div>
      <h3 className="mt-4 text-[15px] font-semibold tracking-tight">
        <button type="button" onClick={onOpen} className="text-start outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring">{def.name}</button>
      </h3>
      <p className="text-[12px] text-muted-foreground">by TripQuote</p>
      <p className="mt-2.5 line-clamp-2 min-h-[2.6em] text-[13px] leading-relaxed text-muted-foreground">{def.tagline}</p>
      <div className="mt-4 flex items-center justify-between gap-2 border-t pt-3.5">
        <PlanBadge def={def} />
        {!soon && state.status !== "locked" ? <StatusPill state={state} /> : <span className="text-[11.5px] text-muted-foreground">{CATEGORIES[def.category]}</span>}
      </div>
    </article>
  );
}

function InstalledRow({ def, state, index, writable, busy, onOpen, onToggle }: {
  def: ExtensionDef; state: ExtensionState; index: number; writable: boolean; busy: boolean; onOpen: () => void; onToggle: (v: boolean) => void;
}) {
  return (
    <li className="flex animate-fade-up flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 transition-colors hover:bg-muted/30" style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}>
      <ExtIcon def={def} size="sm" />
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpen} className="text-[14px] font-semibold tracking-tight hover:underline">{def.name}</button>
          <StatusPill state={state} />
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-muted-foreground">Appears in {def.surfaces.map((s) => SURFACES[s]).join(" · ")}</p>
      </div>
      <div className="flex items-center gap-3">
        <Button variant="outline" size="sm" onClick={onOpen}><Settings2 className="size-3.5" /> {def.settings.length ? "Configure" : "Details"}</Button>
        {state.status !== "locked" && <Switch checked={state.wanted} onChange={onToggle} disabled={!writable} busy={busy} label={`${state.wanted ? "Turn off" : "Turn on"} ${def.name}`} />}
      </div>
    </li>
  );
}

function Empty({ icon: Icon, title, body, action }: { icon: typeof Search; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex animate-fade-up flex-col items-center rounded-xl border border-dashed px-6 py-16 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="size-5" /></span>
      <p className="mt-4 font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
