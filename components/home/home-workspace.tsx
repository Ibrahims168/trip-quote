"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { SlidersHorizontal } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/choice";
import { cn } from "@/lib/utils";
import { readRecent } from "@/lib/recent";
import {
  DEFAULT_HOME_PREFS, DEFAULT_SHORTCUTS, HOME_SECTIONS, HOME_SECTION_IDS, greetingFor, homePrefsKey, normalizeHomePrefs,
  type HomePrefs, type HomeSectionId, type Landing,
} from "@/lib/home/prefs";
import type { ContinueItem, GlanceItem, HomeStage, OnboardingStep } from "@/lib/home/model";
import { saveHomePrefs, homeCustomersByIds } from "@/app/dashboard/home/actions";
import { CommandCenter, type CommandApi, type HomeAi } from "./command-center";
import { Shortcuts } from "./shortcuts";
import { ContinueSection, GlanceSection, OnboardingSection } from "./sections";

export interface HomeWorkspaceProps {
  agencyId: string;
  firstName: string;
  stage: HomeStage;
  savedPrefs: HomePrefs | null;
  prefsSynced: boolean;
  examples: string[];
  items: ContinueItem[];
  glance: { items: GlanceItem[]; more: number };
  steps: OnboardingStep[];
  ai: HomeAi;
}

export function HomeWorkspace(p: HomeWorkspaceProps) {
  const [prefs, setPrefs] = useState<HomePrefs>(() => p.savedPrefs ?? normalizeHomePrefs(null));
  const [where, setWhere] = useState<"account" | "device">(p.prefsSynced ? "account" : "device");
  const [customize, setCustomize] = useState(false);
  const [hello, setHello] = useState<string | null>(null);
  const [items, setItems] = useState(p.items);
  const cmd = useRef<CommandApi>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const key = homePrefsKey(p.agencyId);

  // Greeting in the viewer's local time (computed after mount so server and client agree).
  useEffect(() => { setHello(greetingFor(new Date().getHours())); }, []);

  // Device copy wins only when the account has nothing (or the migration isn't applied yet).
  useEffect(() => {
    if (p.savedPrefs) return;
    try { const raw = window.localStorage.getItem(key); if (raw) setPrefs(normalizeHomePrefs(JSON.parse(raw))); } catch { /* ignore */ }
  }, [p.savedPrefs, key]);

  // Recently opened customers on this device (resolved server-side, so other workspaces' records never show).
  useEffect(() => {
    const ids = readRecent().filter((r) => r.type === "customer").map((r) => r.id);
    if (!ids.length) return;
    let live = true;
    homeCustomersByIds(ids).then((rows) => {
      if (!live || !rows.length) return;
      const now = Date.now();
      const opened: ContinueItem[] = rows.map((c, i) => ({
        key: `c:${c.id}`, type: "customer", title: c.full_name, subtitle: [c.email, c.phone].filter(Boolean).join(" · ") || "Customer",
        status: "Recently opened", tone: "neutral", href: `/dashboard/customers/${c.id}`, action: "View",
        // Keep the device's order; place them just behind work edited in the last few hours.
        at: new Date(Math.max(Date.parse(c.updated_at), now - 6 * 3_600_000 - i * 60_000)).toISOString(), image: null, label: c.full_name,
      }));
      setItems((cur) => [...cur.filter((x) => !opened.some((o) => o.key === x.key)), ...opened]);
    }).catch(() => { /* recent customers are a nicety */ });
    return () => { live = false; };
  }, []);

  const update = useCallback((fn: (x: HomePrefs) => HomePrefs) => {
    setPrefs((cur) => {
      const next = normalizeHomePrefs(fn(cur));
      try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* ignore */ }
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        const res = await saveHomePrefs(next).catch(() => null);
        setWhere(res?.ok ? "account" : "device");
      }, 500);
      return next;
    });
  }, [key]);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const show = (s: HomeSectionId) => !prefs.hidden.includes(s);
  const compact = prefs.density === "compact";
  const showOnboarding = show("onboarding") && !prefs.onboardingDismissed && p.steps.some((s) => !s.done) && p.stage === "new";
  const resume = useMemo(() => (p.stage === "returning" ? p.items.find((i) => i.type === "draft") : undefined), [p.stage, p.items]);
  const name = p.firstName;

  const side = (
    <>
      {showOnboarding && <OnboardingSection steps={p.steps} delay={260} onDismiss={() => { update((x) => ({ ...x, onboardingDismissed: true })); toast("Getting started hidden", { description: "Bring it back from Customize.", action: { label: "Undo", onClick: () => update((x) => ({ ...x, onboardingDismissed: false })) } }); }} />}
      {show("glance") && <GlanceSection items={p.glance.items} more={p.glance.more} delay={300} />}
    </>
  );
  const hasSide = showOnboarding || show("glance");

  return (
    <div className={cn("relative mx-auto w-full max-w-[1080px]", compact ? "pb-6" : "pb-10")}>
      <div className="absolute end-0 -top-1 z-10 sm:top-0">
        <Button variant="ghost" size="sm" onClick={() => setCustomize(true)} className="text-muted-foreground" aria-label="Customize Home">
          <SlidersHorizontal className="size-3.5" /><span className="hidden sm:inline">Customize</span>
        </Button>
      </div>

      {/* Welcome + command center: one calm, centred column. */}
      <div className={cn("mx-auto max-w-[720px]", compact ? "pt-4 [@media(min-height:820px)]:pt-8" : "pt-6 [@media(min-height:820px)]:pt-12")}>
        <header className="animate-fade-up text-center motion-reduce:animate-none">
          <h1 className={cn("font-semibold tracking-tight text-balance", compact ? "text-[22px]" : "text-2xl sm:text-[28px]")}>
            <span className={cn("transition-opacity duration-300", hello ? "opacity-100" : "opacity-0")}>{hello ?? "Hello"}</span>{name ? `, ${name}` : ""}
          </h1>
          <p className="mt-1.5 text-[15px] text-muted-foreground">What would you like to do today?</p>
        </header>

        <div className={cn("animate-fade-up motion-reduce:animate-none", compact ? "mt-4" : "mt-6")} style={{ animationDelay: "60ms" }}>
          <CommandCenter ai={p.ai} examples={p.examples} apiRef={cmd} />
        </div>

        {resume && (
          <p className="mt-3 animate-fade-up text-center text-[13px] text-muted-foreground motion-reduce:animate-none" style={{ animationDelay: "100ms" }}>
            You were working on <Link href={resume.href} className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">{resume.title}</Link> — pick up where you left off.
          </p>
        )}

        {show("shortcuts") && (
          <div className={cn(compact ? "mt-4" : "mt-5")}>
            <Shortcuts ids={prefs.shortcuts} onChange={(ids) => update((x) => ({ ...x, shortcuts: ids }))} onAction={(a) => (a === "attach" ? cmd.current?.attach() : cmd.current?.choosePackage())} />
          </div>
        )}
      </div>

      {(show("continue") || hasSide) && (
        <div className={cn("grid items-start", compact ? "mt-6 gap-4" : "mt-8 gap-6 [@media(min-height:820px)]:mt-10", show("continue") && hasSide && "lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]")}>
          {show("continue") && <ContinueSection items={items} stage={p.stage} compact={compact} delay={200} />}
          {hasSide && <div className={cn("grid items-start", compact ? "gap-4" : "gap-6", !show("continue") && "sm:grid-cols-2")}>{side}</div>}
        </div>
      )}

      <CustomizeDialog open={customize} onClose={() => setCustomize(false)} prefs={prefs} update={update} where={where} stage={p.stage} />
    </div>
  );
}

function CustomizeDialog({ open, onClose, prefs, update, where, stage }: { open: boolean; onClose: () => void; prefs: HomePrefs; update: (fn: (x: HomePrefs) => HomePrefs) => void; where: "account" | "device"; stage: HomeStage }) {
  const toggle = (s: HomeSectionId) => update((x) => {
    const hidden = x.hidden.includes(s) ? x.hidden.filter((h) => h !== s) : [...x.hidden, s];
    return { ...x, hidden, ...(s === "onboarding" && !hidden.includes(s) ? { onboardingDismissed: false } : {}) };
  });
  return (
    <Dialog open={open} onClose={onClose} title="Customize Home" description="Keep Home simple — show only what helps you start working."
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { update(() => ({ ...DEFAULT_HOME_PREFS, shortcuts: [...DEFAULT_SHORTCUTS] })); toast.success("Home preferences reset"); }}>Reset Home preferences</Button>
          <Button size="sm" onClick={onClose}>Done</Button>
        </div>
      }>
      <div className="space-y-5">
        <fieldset>
          <legend className="mb-2 text-[13px] font-semibold">Sections</legend>
          <ul className="divide-y rounded-lg border">
            {HOME_SECTION_IDS.map((s) => {
              const on = !prefs.hidden.includes(s) && !(s === "onboarding" && prefs.onboardingDismissed);
              return (
                <li key={s} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{HOME_SECTIONS[s].title}</span>
                    <span className="block text-xs text-muted-foreground">{HOME_SECTIONS[s].description}{s === "onboarding" && stage !== "new" ? " · shown to new workspaces" : ""}</span>
                  </span>
                  <Switch checked={on} onChange={() => (s === "onboarding" && prefs.onboardingDismissed ? update((x) => ({ ...x, onboardingDismissed: false, hidden: x.hidden.filter((h) => h !== s) })) : toggle(s))} label={`Show ${HOME_SECTIONS[s].title}`} />
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-xs text-muted-foreground">Edit shortcuts with the pencil next to them on Home.</p>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold">Spacing</p>
            <p className="text-xs text-muted-foreground">Compact fits more on small screens.</p>
          </div>
          <Segmented label="Spacing" value={prefs.density} onChange={(v) => update((x) => ({ ...x, density: v }))} options={[{ value: "comfortable", label: "Comfortable" }, { value: "compact", label: "Compact" }]} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold">Open after sign-in</p>
            <p className="text-xs text-muted-foreground">Links to a specific page always open that page.</p>
          </div>
          <Segmented<Landing> label="Default landing page" value={prefs.landing} onChange={(v) => update((x) => ({ ...x, landing: v }))} options={[{ value: "home", label: "Home" }, { value: "overview", label: "Overview" }]} />
        </div>

        <p className="text-xs text-muted-foreground">{where === "account" ? "Saved to your account for this workspace." : "Saved on this device. They'll sync to your account once the latest database update is applied."}</p>
      </div>
    </Dialog>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={onChange}
      className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card", checked ? "bg-primary" : "bg-input")}>
      <span className={cn("absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-[inset-inline-start] duration-200", checked ? "start-[18px]" : "start-0.5")} />
    </button>
  );
}
