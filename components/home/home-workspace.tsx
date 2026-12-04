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
  DEFAULT_HOME_PREFS, DEFAULT_SHORTCUTS, HOME_SECTIONS, TZ_COOKIE, HOME_SECTION_IDS, greetingFor, homePrefsKey, normalizeHomePrefs,
  type HomePrefs, type HomeSectionId, type Landing,
} from "@/lib/home/prefs";
import type { ContinueItem, GlanceItem, HomeStage } from "@/lib/home/model";
import type { ChecklistFacts } from "@/lib/onboarding/checklist";
import { ChecklistCard } from "@/components/onboarding/checklist-card";
import { useOnboarding } from "@/components/onboarding/provider";
import type { AgendaEvent } from "@/lib/dashboard/metrics";
import { saveHomePrefs, homeCustomersByIds } from "@/app/dashboard/home/actions";
import type { CommandApi, HomeAi } from "./ai/model";
import { AiWorkspace } from "./ai/ai-workspace";
import { CARD_COUNT, Shortcuts } from "./shortcuts";
import { AgendaCard, PinnedTools, RecentWork, RemindersCard } from "./sections";

export interface HomeWorkspaceProps {
  agencyId: string;
  firstName: string;
  stage: HomeStage;
  savedPrefs: HomePrefs | null;
  prefsSynced: boolean;
  examples: string[];
  items: ContinueItem[];
  reminders: { items: GlanceItem[]; more: number };
  agenda: AgendaEvent[];
  /** Today in the viewer's timezone when known (else the client works it out). */
  today: string | null;
  /** Real activity behind the Getting started checklist. */
  checklist: ChecklistFacts;
  currency: string;
  defaultMarkup: number;
  /** Recent quotations, for “insert into…” targets in the AI preview. */
  quotes: { id: string; title: string }[];
  ai: HomeAi;
  /** Greeting computed on the server from the remembered timezone (null on a first visit). */
  initialGreeting: string | null;
  /** "Thursday, December 3" in the viewer's timezone (null on a first visit). */
  initialDate: string | null;
}

export function HomeWorkspace(p: HomeWorkspaceProps) {
  const [prefs, setPrefs] = useState<HomePrefs>(() => p.savedPrefs ?? normalizeHomePrefs(null));
  const [where, setWhere] = useState<"account" | "device">(p.prefsSynced ? "account" : "device");
  const [customize, setCustomize] = useState(false);
  const [hello, setHello] = useState<string | null>(p.initialGreeting);
  const [dateLabel, setDateLabel] = useState<string | null>(p.initialDate);
  const [items, setItems] = useState(p.items);
  const cmd = useRef<CommandApi>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const key = homePrefsKey(p.agencyId);

  // Greeting in the viewer's local time (computed after mount so server and client agree).
  useEffect(() => {
    setHello(greetingFor(new Date().getHours()));
    setDateLabel(new Date().toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" }));
    try { document.cookie = `${TZ_COOKIE}=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}; path=/; max-age=31536000; samesite=lax`; } catch { /* ignore */ }
  }, []);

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
        key: `c:${c.id}`, id: c.id, customerId: c.id, type: "customer", title: c.full_name, subtitle: [c.email, c.phone].filter(Boolean).join(" · ") || "Customer",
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
  const ob = useOnboarding();
  // New people (and anyone who restarted onboarding) get the checklist; long-time users aren't nagged with it.
  const showOnboarding = show("onboarding") && !prefs.onboardingDismissed && (p.stage === "new" || ob.state.wizard.status !== "not_needed");
  const resume = useMemo(() => (p.stage === "returning" ? p.items.find((i) => i.type === "draft") : undefined), [p.stage, p.items]);
  const onAction = (a: "attach" | "package" | "import") => (a === "attach" ? cmd.current?.attach() : a === "import" ? cmd.current?.startImport() : cmd.current?.choosePackage());
  const extraTools = show("shortcuts") ? prefs.shortcuts.slice(CARD_COUNT) : [];
  const name = p.firstName;
  const gap = compact ? "gap-3" : "gap-4";

  // Right column adapts to what exists: onboarding (new workspaces), the week, reminders (only when any), extra pinned tools.
  const side = [
    showOnboarding && <ChecklistCard key="onb" facts={p.checklist} delay={260} />,
    show("agenda") && <AgendaCard key="agenda" events={p.agenda} today={p.today} delay={280} />,
    show("glance") && p.reminders.items.length > 0 && <RemindersCard key="rem" items={p.reminders.items} more={p.reminders.more} delay={320} />,
    extraTools.length > 0 && <PinnedTools key="tools" ids={extraTools} onAction={onAction} delay={340} />,
  ].filter(Boolean);
  const hasSide = side.length > 0;

  // Dashboard shown under the composer until a conversation starts.
  const dashboard = (
    <div className={cn("flex flex-col", gap)}>
      {show("shortcuts") && <Shortcuts ids={prefs.shortcuts} onChange={(ids) => update((x) => ({ ...x, shortcuts: ids }))} onAction={onAction} />}
      {(show("continue") || hasSide) && (
        <div className={cn("grid items-start", gap, show("continue") && hasSide && "lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]")}>
          {show("continue") && <RecentWork items={items} stage={p.stage} compact={compact} delay={200} />}
          {hasSide && <div className={cn("grid min-w-0 items-start", gap, side.length > 1 && !show("continue") && "md:grid-cols-2", side.length > 1 && show("continue") && "md:max-lg:grid-cols-2")}>{side}</div>}
        </div>
      )}
    </div>
  );

  const greeting = (
    <header className="relative w-full">
      <div className="absolute end-0 -top-2 sm:top-0">
        <Button variant="ghost" size="sm" onClick={() => setCustomize(true)} className="h-7 gap-1.5 px-2 text-[12px] text-muted-foreground" aria-label="Customize Home" data-tour="home-customize">
          <SlidersHorizontal className="size-3.5" /><span className="hidden sm:inline">Customize</span>
        </Button>
      </div>
      <p className={cn("inline-flex items-center gap-1.5 rounded-full border bg-card/60 px-2.5 py-0.5 text-[11.5px] font-medium text-muted-foreground backdrop-blur transition-opacity duration-300", dateLabel ? "opacity-100" : "opacity-0")}>
        <span className="size-1.5 rounded-full bg-gradient-to-r from-primary to-[#7c6cf0]" aria-hidden />{dateLabel ?? "Today"}
      </p>
      {/* The greeting depends on the viewer's clock: rendered server-side when the timezone is known, else it fades in. */}
      <h1 id="home-hello" className={cn("mt-3 text-[30px] font-semibold tracking-[-0.03em] text-balance transition-opacity duration-300 sm:text-[40px]", hello ? "opacity-100" : "opacity-0")}>
        {hello ?? "Welcome"}{name ? <>, <span className="ai-gradient-text">{name}</span></> : ""}
      </h1>
      <p className="mt-2 text-[15px] text-muted-foreground sm:text-[16px]">What can I help you with today?</p>
    </header>
  );

  return (
    <div data-home className={cn("mx-auto flex w-full max-w-[1180px] flex-col", compact ? "pb-4" : "pb-8")}>
      <AiWorkspace
        apiRef={cmd}
        greeting={greeting}
        examples={p.examples}
        ai={p.ai}
        currency={p.currency}
        defaultMarkup={p.defaultMarkup}
        quotes={p.quotes}
        dashboard={dashboard}
        resume={resume && (
          <p className="text-center text-[12.5px] text-muted-foreground">
            You were working on <Link href={resume.href} className="font-medium text-foreground underline decoration-primary/30 underline-offset-4 transition-colors hover:decoration-primary">{resume.title}</Link> — pick up where you left off.
          </p>
        )}
      />
      <CustomizeDialog open={customize} onClose={() => setCustomize(false)} prefs={prefs} update={update} where={where} stage={p.stage} />
    </div>
  );
}

function CustomizeDialog({ open, onClose, prefs, update, where, stage }: { open: boolean; onClose: () => void; prefs: HomePrefs; update: (fn: (x: HomePrefs) => HomePrefs) => void; where: "account" | "device"; stage: HomeStage }) {
  const ob = useOnboarding();
  const checklistDismissed = ob.state.checklist.dismissed;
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
              const on = !prefs.hidden.includes(s) && !(s === "onboarding" && (prefs.onboardingDismissed || checklistDismissed));
              return (
                <li key={s} className="flex items-center gap-3 px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{HOME_SECTIONS[s].title}</span>
                    <span className="block text-xs text-muted-foreground">{HOME_SECTIONS[s].description}{s === "onboarding" && stage !== "new" ? " · shown to new workspaces" : ""}</span>
                  </span>
                  <Switch checked={on} onChange={() => { if (s === "onboarding" && !on) ob.update((x) => ({ ...x, checklist: { ...x.checklist, dismissed: false } })); if (s === "onboarding" && (prefs.onboardingDismissed || checklistDismissed)) update((x) => ({ ...x, onboardingDismissed: false, hidden: x.hidden.filter((h) => h !== s) })); else toggle(s); }} label={`Show ${HOME_SECTIONS[s].title}`} />
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-xs text-muted-foreground">Pin, reorder or replace shortcuts with “Customize” beside Quick actions.</p>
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
