"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft, ArrowRight, BarChart3, Building2, Check, CheckCircle2, ClipboardPaste, Compass, Eye, FileText, FlaskConical, Library, Link2, Lock, Mail,
  MessageCircle, MessageSquareText, Palette, PartyPopper, ScanLine, Send, Settings2, Sparkles, X, Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { ImageField } from "@/components/quote/image-field";
import { LogoMark } from "@/components/logo";
import { CURRENCIES, formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { profileComplete } from "@/lib/onboarding/checklist";
import { saveAgencyBasics } from "@/app/dashboard/onboarding-actions";
import { useOnboarding, type WizardAgency } from "./provider";

const STEPS = [
  { id: "welcome", label: "Welcome", icon: Sparkles },
  { id: "profile", label: "Agency profile", icon: Building2 },
  { id: "branding", label: "Branding & currency", icon: Palette },
  { id: "quotes", label: "Creating quotations", icon: FileText },
  { id: "ai", label: "Smart Import & AI", icon: ScanLine },
  { id: "share", label: "Share & track", icon: Send },
  { id: "finish", label: "Finish", icon: PartyPopper },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const SWATCHES = ["#3355d6", "#0f766e", "#0b1b33", "#7c3aed", "#be123c", "#b45309"];

type Profile = Pick<WizardAgency, "name" | "email" | "phone" | "whatsapp" | "website" | "address">;
type Brand = Pick<WizardAgency, "logo_url" | "brand_color" | "default_currency">;

export function SetupWizard() {
  const ob = useOnboarding();
  const router = useRouter();
  const path = usePathname();
  const { caps, agency } = ob;
  const [step, setStep] = useState(() => Math.min(ob.state.wizard.status === "completed" ? 0 : ob.state.wizard.step, STEPS.length - 1));
  const [profile, setProfile] = useState<Profile>({ name: agency.name, email: agency.email, phone: agency.phone, whatsapp: agency.whatsapp, website: agency.website, address: agency.address });
  const [brand, setBrand] = useState<Brand>({ logo_url: agency.logo_url, brand_color: agency.brand_color || "#3355d6", default_currency: agency.default_currency });
  const [saved, setSaved] = useState({ profile: profileComplete(agency), logo: Boolean(agency.logo_url), currency: agency.default_currency !== "USD" || ob.state.confirmed.includes("currency") });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(null);
  const current: StepId = STEPS[step]!.id;

  const dirtyProfile = useMemo(() => (Object.keys(profile) as (keyof Profile)[]).some((k) => (profile[k] ?? "") !== (agency[k] ?? "")), [profile, agency]);
  const dirtyBrand = brand.logo_url !== agency.logo_url || brand.brand_color !== (agency.brand_color || "#3355d6") || brand.default_currency !== agency.default_currency;

  // Mark the assistant as started, and remember the step on every move so it can be resumed.
  const record = useCallback((i: number, status: "in_progress" | "skipped" | "completed") => {
    const at = new Date().toISOString();
    ob.update((s) => ({ ...s, wizard: { status, step: i, completed: [...new Set([...s.wizard.completed, ...STEPS.slice(0, status === "completed" ? STEPS.length : i).map((x) => x.id)])], at } }));
  }, [ob]);
  useEffect(() => { record(step, "in_progress"); /* on open */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Focus management: remember the opener, keep focus inside, move it to each step's heading.
  useEffect(() => {
    opener.current = document.activeElement;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
      (opener.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    setError(null);
    const raf = requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(raf);
  }, [step]);

  const goTo = (i: number) => { const n = Math.max(0, Math.min(STEPS.length - 1, i)); setStep(n); record(n, "in_progress"); panel.current?.scrollTo({ top: 0 }); };

  const skipForNow = useCallback(() => {
    record(step, "skipped");
    ob.closeWizard();
    toast("Setup saved for later", { description: "Resume it any time from Help & support → Learning Center." });
  }, [record, step, ob]);

  const finish = (then?: () => void) => {
    record(STEPS.length - 1, "completed");
    ob.closeWizard();
    if (then) then();
    else if (path !== "/dashboard/home") router.push("/dashboard/home");
    toast.success("You're all set", { description: "Your Getting started checklist is on Home." });
  };

  async function saveAndContinue() {
    if (pending) return;
    setError(null);
    const needsSave = caps.canManage && ((current === "profile" && dirtyProfile) || (current === "branding" && dirtyBrand));
    if (needsSave) setPending(true);
    try { await saveStep(); } finally { if (needsSave) setPending(false); }
  }

  async function saveStep() {
    if (current === "profile" && caps.canManage && dirtyProfile) {
      if (!profile.name.trim()) return setError("Add your agency name.");
      const res = await saveAgencyBasics(profile).catch(() => ({ ok: false as const, error: "Connection problem — please try again." }));
      if (!res.ok) return setError(res.error);
      setSaved((s) => ({ ...s, profile: profileComplete({ ...agency, ...profile }) }));
      router.refresh();
    }
    if (current === "branding" && caps.canManage) {
      if (dirtyBrand) {
        const res = await saveAgencyBasics(caps.branding ? brand : { default_currency: brand.default_currency }).catch(() => ({ ok: false as const, error: "Connection problem — please try again." }));
        if (!res.ok) return setError(res.error);
        router.refresh();
      }
      // Continuing past the currency choice is an explicit confirmation, even when it stays USD.
      ob.confirm("currency");
      setSaved((s) => ({ ...s, logo: Boolean(caps.branding ? brand.logo_url : agency.logo_url), currency: true }));
    }
    goTo(step + 1);
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); skipForNow(); return; }
    if (e.key !== "Tab" || !panel.current) return;
    const root = panel.current.closest("[data-wizard]") as HTMLElement;
    const f = [...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select, textarea, [tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0]!, last = f[f.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const pct = Math.round((step / (STEPS.length - 1)) * 100);

  return (
    <div className="fixed inset-0 z-[95] grid place-items-center p-3 sm:p-6" onKeyDown={onKeyDown}>
      <div aria-hidden className="absolute inset-0 animate-[fade-in_200ms_ease-out] bg-black/45 backdrop-blur-[3px] motion-reduce:animate-none" />
      <div data-wizard role="dialog" aria-modal="true" aria-labelledby="wizard-title" className="relative grid h-[min(680px,calc(100dvh-1.5rem))] w-[min(960px,calc(100vw-1.5rem))] animate-[dialog-in_220ms_cubic-bezier(0.2,0.7,0.2,1)] overflow-hidden rounded-2xl border bg-card shadow-[0_32px_80px_-20px_rgba(0,0,0,0.5)] motion-reduce:animate-none md:grid-cols-[248px_minmax(0,1fr)]">
        {/* Step rail */}
        <aside className="relative hidden flex-col overflow-hidden border-e bg-sidebar p-5 md:flex" aria-label="Setup steps">
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-80" style={{ background: "radial-gradient(120% 60% at 0% 0%, color-mix(in srgb, var(--primary) 12%, transparent), transparent 60%)" }} />
          <div className="relative flex items-center gap-2"><LogoMark className="size-7" /><span className="text-[13.5px] font-semibold tracking-tight">Setup</span></div>
          <ol className="relative mt-6 space-y-0.5">
            {STEPS.map((s, i) => {
              const state = i < step ? "done" : i === step ? "current" : "todo";
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => i <= step + 1 && goTo(i)} disabled={i > step + 1} aria-current={state === "current" ? "step" : undefined}
                    className={cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
                      state === "current" ? "bg-card font-medium text-foreground shadow-[0_0_0_1px_var(--border)]" : state === "done" ? "text-foreground/80 hover:bg-card/60" : "text-muted-foreground")}>
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold transition-colors", state === "done" ? "bg-primary text-primary-foreground" : state === "current" ? "bg-primary-soft text-primary ring-1 ring-primary/40" : "bg-muted text-muted-foreground")}>
                      {state === "done" ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                    </span>
                    {s.label}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="relative mt-auto">
            <div className="mb-1.5 flex justify-between text-[11.5px] text-muted-foreground"><span>Progress</span><span className="tabular-nums">{pct}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <div className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">Saved as you go — close any time and resume from Help &amp; support.</p>
          </div>
        </aside>

        <div className="flex min-h-0 flex-col">
          {/* Mobile progress */}
          <div className="border-b ps-5 pe-14 pt-4 pb-3 md:hidden">
            <div className="flex items-center justify-between text-[12px] text-muted-foreground"><span>Step {step + 1} of {STEPS.length} · {STEPS[step]!.label}</span><span className="tabular-nums">{pct}%</span></div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
          </div>
          <button type="button" onClick={skipForNow} aria-label="Close setup (you can resume later)" className="absolute end-3 top-3 z-10 grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button>

          <div ref={panel} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-9 sm:py-8">
            <div key={current} className="mx-auto max-w-[560px] animate-[tour-in_260ms_cubic-bezier(0.2,0.7,0.2,1)] motion-reduce:animate-none">
              {current === "welcome" && <Welcome firstName={ob.firstName} agencyName={agency.name} plan={caps.plan} heading={heading} />}
              {current === "profile" && <ProfileStep heading={heading} value={profile} onChange={setProfile} canManage={caps.canManage} />}
              {current === "branding" && <BrandingStep heading={heading} value={brand} onChange={setBrand} canManage={caps.canManage} branding={caps.branding} agency={agency} name={profile.name} />}
              {current === "quotes" && <QuotesStep heading={heading} onTour={(id) => finish(() => ob.startTour(id))} />}
              {current === "ai" && <AiStep heading={heading} ai={caps.ai} />}
              {current === "share" && <ShareStep heading={heading} tracking={caps.tracking} />}
              {current === "finish" && <FinishStep heading={heading} saved={saved} canManage={caps.canManage} branding={caps.branding} onTour={(id) => finish(() => ob.startTour(id))} />}
              {error && <p role="alert" className="mt-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger">{error}</p>}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t bg-card px-5 py-3 sm:px-9">
            {current !== "finish" ? <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={skipForNow}>Skip setup</Button> : <span />}
            <div className="flex items-center gap-1.5">
              {step > 0 && <Button variant="outline" size="sm" onClick={() => goTo(step - 1)}><ArrowLeft className="size-3.5" /> Back</Button>}
              {(current === "profile" || current === "branding") && caps.canManage && <Button variant="ghost" size="sm" onClick={() => goTo(step + 1)}>Skip</Button>}
              {current === "finish" ? (
                <Button size="sm" onClick={() => finish()}>Finish <Check className="size-3.5" /></Button>
              ) : (
                <Button size="sm" loading={pending} onClick={() => void saveAndContinue()}>
                  {!pending && <>{current === "welcome" ? "Get started" : (current === "profile" && dirtyProfile) || (current === "branding" && dirtyBrand) ? "Save & continue" : "Continue"} <ArrowRight className="size-3.5" /></>}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Steps ─────────────────────────────────────────────────────────────

function Title({ heading, eyebrow, title, body }: { heading: React.RefObject<HTMLHeadingElement | null>; eyebrow: string; title: string; body: string }) {
  return (
    <header>
      <p className="text-[11.5px] font-semibold tracking-[0.08em] text-primary uppercase">{eyebrow}</p>
      <h2 id="wizard-title" ref={heading} tabIndex={-1} className="mt-1.5 text-[22px] font-semibold tracking-[-0.01em] text-balance outline-none sm:text-[24px]">{title}</h2>
      <p className="mt-1.5 text-[14px] leading-relaxed text-muted-foreground">{body}</p>
    </header>
  );
}

function Welcome({ firstName, agencyName, plan, heading }: { firstName: string; agencyName: string; plan: string; heading: React.RefObject<HTMLHeadingElement | null> }) {
  const points = [
    { icon: Zap, title: "Professional quotations in minutes", body: "Quick create builds services, itinerary and inclusions from a few choices." },
    { icon: ClipboardPaste, title: "Start from what suppliers send", body: "Paste a supplier message and apply the details in one click." },
    { icon: Eye, title: "Share and follow up", body: "Send a branded link, see when it's opened and get answers online." },
  ];
  return (
    <>
      <Title heading={heading} eyebrow="Welcome" title={`Welcome to TripQuote${firstName ? `, ${firstName}` : ""}`} body={`Let's get ${agencyName} ready. It takes about three minutes, everything is saved as you go, and you can change it all later in Settings.`} />
      <ul className="mt-6 space-y-2.5">
        {points.map((p) => (
          <li key={p.title} className="flex items-start gap-3 rounded-xl border bg-background/60 p-3.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><p.icon className="size-4" /></span>
            <span><span className="block text-[14px] font-medium">{p.title}</span><span className="mt-0.5 block text-[13px] text-muted-foreground">{p.body}</span></span>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[12.5px] text-muted-foreground">You're on the <b className="font-medium text-foreground">{plan}</b> plan. Features outside your plan are labelled — nothing is hidden.</p>
    </>
  );
}

function ReadOnly({ title }: { title: string }) {
  return (
    <div className="mt-6 flex items-start gap-3 rounded-xl border border-dashed bg-muted/40 p-4">
      <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="text-[13px] text-muted-foreground"><b className="font-medium text-foreground">{title} are managed by your agency owner.</b> If something needs changing, ask an owner or admin — you can keep going.</p>
    </div>
  );
}

function ProfileStep({ heading, value, onChange, canManage }: { heading: React.RefObject<HTMLHeadingElement | null>; value: Profile; onChange: (p: Profile) => void; canManage: boolean }) {
  const set = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <>
      <Title heading={heading} eyebrow="Step 2 · Agency profile" title="How customers reach you" body="These details appear on every quotation, so customers can reply or call in one tap." />
      {!canManage ? <ReadOnly title="Agency details" /> : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field label="Agency name" className="sm:col-span-2"><Input value={value.name} onChange={set("name")} required maxLength={120} autoComplete="organization" /></Field>
          <Field label="Email"><Input type="email" value={value.email ?? ""} onChange={set("email")} placeholder="hello@youragency.com" autoComplete="email" /></Field>
          <Field label="Phone"><Input type="tel" value={value.phone ?? ""} onChange={set("phone")} placeholder="+44 20 7946 0000" autoComplete="tel" /></Field>
          <Field label="WhatsApp" hint="Optional"><Input type="tel" value={value.whatsapp ?? ""} onChange={set("whatsapp")} placeholder="+44 7700 900000" /></Field>
          <Field label="Website" hint="Optional"><Input type="url" value={value.website ?? ""} onChange={set("website")} placeholder="https://youragency.com" /></Field>
          <Field label="Address" hint="Optional" className="sm:col-span-2"><Textarea value={value.address ?? ""} onChange={set("address")} className="min-h-[64px]" placeholder="Street, city, country" /></Field>
        </div>
      )}
    </>
  );
}

function BrandingStep({ heading, value, onChange, canManage, branding, agency, name }: { heading: React.RefObject<HTMLHeadingElement | null>; value: Brand; onChange: (b: Brand) => void; canManage: boolean; branding: boolean; agency: WizardAgency; name: string }) {
  const color = /^#[0-9a-f]{6}$/i.test(value.brand_color) ? value.brand_color : "#3355d6";
  return (
    <>
      <Title heading={heading} eyebrow="Step 3 · Branding & currency" title="Make quotations look like yours" body="Your logo and colour go on every quotation. The currency is used for new quotations — each one can still use another." />
      {!canManage ? <ReadOnly title="Branding and currency" /> : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div className="space-y-5">
            {branding ? (
              <>
                <Field label="Company logo" hint="PNG, JPG or WEBP up to 5 MB"><ImageField value={value.logo_url} onChange={(url) => onChange({ ...value, logo_url: url })} agencyId={agency.id} folder="logos" /></Field>
                <div>
                  <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Brand colour</p>
                  <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Brand colour">
                    {SWATCHES.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={color.toLowerCase() === c} aria-label={c} onClick={() => onChange({ ...value, brand_color: c })}
                        className={cn("size-8 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.12)] ring-offset-2 ring-offset-card transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)]", color.toLowerCase() === c && "ring-2 ring-foreground")} style={{ background: c }} />
                    ))}
                    <label className="flex h-8 items-center gap-1.5 rounded-full border px-2 text-[12px] text-muted-foreground">
                      <input type="color" value={color} onChange={(e) => onChange({ ...value, brand_color: e.target.value })} className="size-5 cursor-pointer rounded-full border-0 bg-transparent p-0" aria-label="Custom brand colour" />
                      Custom
                    </label>
                  </div>
                </div>
              </>
            ) : (
              <p className="rounded-xl border border-dashed bg-muted/40 p-3.5 text-[13px] text-muted-foreground">A logo and brand colours are part of the Professional plan. <a href="/dashboard/billing" className="font-medium text-primary hover:underline">See plans</a> — your quotations use TripQuote's clean default design meanwhile.</p>
            )}
            <Field label="Preferred currency" hint="Used for new quotations">
              <Select value={value.default_currency} onChange={(e) => onChange({ ...value, default_currency: e.target.value })}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
              </Select>
            </Field>
          </div>
          {/* Live mini preview of a quotation header. */}
          <div aria-label="Preview" className="self-start overflow-hidden rounded-xl border bg-white text-[#0f1117] shadow-sm">
            <div className="h-1.5" style={{ background: color }} />
            <div className="p-3.5">
              <div className="flex items-center gap-2">
                {value.logo_url && branding ? <img src={value.logo_url} alt="" className="h-7 max-w-[90px] object-contain" /> : <span className="grid size-7 place-items-center rounded-md text-[11px] font-bold text-white" style={{ background: color }}>{(name || "A").slice(0, 1).toUpperCase()}</span>}
                <span className="truncate text-[12px] font-semibold">{name || "Your agency"}</span>
              </div>
              <p className="mt-3 text-[10px] tracking-wide text-[#62666f] uppercase">Quotation</p>
              <p className="text-[13px] font-semibold">Bali Honeymoon Escape</p>
              <div className="mt-3 flex items-baseline justify-between border-t pt-2"><span className="text-[10.5px] text-[#62666f]">Total</span><span className="text-[14px] font-semibold tabular-nums" style={{ color }}>{formatMoney(2450, value.default_currency)}</span></div>
            </div>
            <p className="border-t bg-[#f8f8f9] px-3.5 py-1.5 text-[10px] text-[#62666f]">Preview · sample quotation</p>
          </div>
        </div>
      )}
    </>
  );
}

function QuotesStep({ heading, onTour }: { heading: React.RefObject<HTMLHeadingElement | null>; onTour: (id: string) => void }) {
  const ways = [
    { icon: Zap, title: "Quick create", body: "A few choices — destination, dates, travelers, hotel and price. About a minute.", tag: "Most used" },
    { icon: Settings2, title: "Full editor", body: "Every service, a day-by-day itinerary, terms and pricing in detail." },
    { icon: Library, title: "From a saved package", body: "Start from a trip you've sold before and adjust dates and prices." },
  ];
  return (
    <>
      <Title heading={heading} eyebrow="Step 4 · Creating quotations" title="Three ways to build a quotation" body="Every quotation starts as a private draft. Nothing reaches the customer until you share it." />
      <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
        {ways.map((w) => (
          <div key={w.title} className="rounded-xl border bg-background/60 p-3.5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary-soft text-primary"><w.icon className="size-4" /></span>
            <p className="mt-2.5 flex items-center gap-1.5 text-[13.5px] font-medium">{w.title}{w.tag && <span className="rounded-full bg-primary-soft px-1.5 py-px text-[10px] font-semibold text-primary">{w.tag}</span>}</p>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{w.body}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 rounded-xl border border-primary/25 bg-primary-soft/40 p-4">
        <p className="text-[13.5px] font-medium">Want to see it in action?</p>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">A guided walkthrough uses the real screens, step by step. The practice version uses sample data and saves nothing.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onTour("first-quote")}><Compass className="size-3.5" /> Guide me through my first quotation</Button>
          <Button size="sm" variant="outline" onClick={() => onTour("first-quote-practice")}><FlaskConical className="size-3.5" /> Practice with sample data</Button>
        </div>
      </div>
    </>
  );
}

function AiStep({ heading, ai }: { heading: React.RefObject<HTMLHeadingElement | null>; ai: "on" | "upsell" | "off" }) {
  const status = ai === "on" ? { label: "Included in your plan", cls: "bg-success/10 text-success" } : ai === "upsell" ? { label: "Business plan", cls: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" } : { label: "Turned off for your workspace", cls: "bg-muted text-muted-foreground" };
  return (
    <>
      <Title heading={heading} eyebrow="Step 5 · Smart Import & AI" title="Turn supplier messages into quotations" body="Most trips start as a message from a supplier. TripQuote reads it so you don't have to retype it." />
      {/* Illustrative example: what Smart Paste picks out of a pasted message. */}
      <div className="mt-6 grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="rounded-xl border bg-background/60 p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><MessageSquareText className="size-3.5" /> Pasted supplier message</p>
          <p className="font-mono text-[11.5px] leading-relaxed text-foreground/80">Hilton Bangkok, 12–19 March, 2 adults, BB, private transfers, USD 1,450</p>
        </div>
        <ArrowRight className="mx-auto size-4 rotate-90 text-muted-foreground sm:rotate-0" aria-hidden />
        <div className="flex flex-wrap gap-1.5 rounded-xl border bg-background/60 p-3">
          {["Bangkok", "12–19 Mar · 7 nights", "2 adults", "Hilton Bangkok", "Breakfast", "Private transfers", "USD 1,450"].map((c) => (
            <span key={c} className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[11.5px] font-medium text-primary"><Check className="size-3" />{c}</span>
          ))}
        </div>
      </div>
      <p className="mt-1.5 text-center text-[11px] text-muted-foreground">Example</p>
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <div className="rounded-xl border p-3.5">
          <p className="flex items-center justify-between gap-2 text-[13.5px] font-medium"><span className="flex items-center gap-2"><ClipboardPaste className="size-4 text-primary" /> Smart Paste</span><span className="rounded-full bg-success/10 px-1.5 py-px text-[10.5px] font-semibold text-success">Every plan</span></p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">Paste text in Quick create. Runs in your browser — no AI credits.</p>
        </div>
        <div className="rounded-xl border p-3.5">
          <p className="flex items-center justify-between gap-2 text-[13.5px] font-medium"><span className="flex items-center gap-2"><Sparkles className="size-4 text-[#7c6cf0]" /> Smart Import & AI</span><span className={cn("rounded-full px-1.5 py-px text-[10.5px] font-semibold", status.cls)}>{status.label}</span></p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">Read screenshots and PDFs, draft quotations and itineraries. You review everything — AI never sets prices or sends messages.</p>
        </div>
      </div>
    </>
  );
}

function ShareStep({ heading, tracking }: { heading: React.RefObject<HTMLHeadingElement | null>; tracking: "on" | "upsell" | "off" }) {
  const timeline = [
    { icon: Send, label: "Sent", detail: "Link, email or WhatsApp" },
    { icon: Eye, label: "Opened", detail: tracking === "on" ? "See when and how often" : tracking === "upsell" ? "Professional plan" : "Tracking turned off" },
    { icon: CheckCircle2, label: "Accepted", detail: "Or declined, or changes requested" },
  ];
  return (
    <>
      <Title heading={heading} eyebrow="Step 6 · Share & track" title="Share in one click, then follow up" body="Each quotation has its own private, mobile-friendly page with your branding. Customers answer right on it." />
      <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
        {[{ icon: Link2, t: "Copy the link", b: "Paste it anywhere." }, { icon: Mail, t: "Email", b: "Sent from TripQuote with your message." }, { icon: MessageCircle, t: "WhatsApp", b: "Opens WhatsApp with the link ready." }].map((x) => (
          <div key={x.t} className="rounded-xl border bg-background/60 p-3.5"><x.icon className="size-4 text-primary" /><p className="mt-2 text-[13.5px] font-medium">{x.t}</p><p className="mt-0.5 text-[12.5px] text-muted-foreground">{x.b}</p></div>
        ))}
      </div>
      <ol className="mt-5 flex flex-col gap-0 rounded-xl border p-4 sm:flex-row sm:items-start">
        {timeline.map((t, i) => (
          <li key={t.label} className="flex flex-1 items-start gap-2.5 sm:flex-col sm:items-center sm:text-center">
            <span className="flex items-center sm:w-full">
              <span className={cn("hidden h-px flex-1 sm:block", i === 0 ? "bg-transparent" : "bg-border")} />
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-primary"><t.icon className="size-4" /></span>
              <span className={cn("hidden h-px flex-1 sm:block", i === timeline.length - 1 ? "bg-transparent" : "bg-border")} />
            </span>
            <span className="pb-3 sm:pb-0 sm:pt-2"><span className="block text-[13px] font-medium">{t.label}</span><span className="block text-[12px] text-muted-foreground">{t.detail}</span></span>
          </li>
        ))}
      </ol>
      <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted-foreground"><BarChart3 className="size-3.5" /> Replies and change requests show up on Home and in Analytics.</p>
    </>
  );
}

function FinishStep({ heading, saved, canManage, branding, onTour }: { heading: React.RefObject<HTMLHeadingElement | null>; saved: { profile: boolean; logo: boolean; currency: boolean }; canManage: boolean; branding: boolean; onTour: (id: string) => void }) {
  const items = [
    ...(canManage ? [{ label: "Agency profile", done: saved.profile }, ...(branding ? [{ label: "Company logo", done: saved.logo }] : []), { label: "Preferred currency", done: saved.currency }] : []),
    { label: "How quotations work", done: true },
    { label: "Smart Import & AI", done: true },
    { label: "Sharing & tracking", done: true },
  ];
  return (
    <>
      <Title heading={heading} eyebrow="All set" title="Your workspace is ready" body="Your Getting started checklist on Home keeps track of what's left and ticks itself off as you work." />
      <ul className="mt-6 grid gap-1.5 sm:grid-cols-2">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-2 text-[13px]">
            {i.done ? <span className="grid size-5 place-items-center rounded-full bg-success text-white"><Check className="size-3" strokeWidth={3} /></span> : <span className="size-5 rounded-full border-2 border-dashed border-border" />}
            <span className={i.done ? "" : "text-muted-foreground"}>{i.label}{!i.done && " — on your checklist"}</span>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[13px] font-medium">What would you like to do next?</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {[
          { id: "first-quote", icon: Compass, t: "Create my first quotation", b: "Guided, on the real screens" },
          { id: "first-quote-practice", icon: FlaskConical, t: "Practice first", b: "Sample data, nothing saved" },
          { id: "home", icon: Sparkles, t: "Tour my workspace", b: "Two minutes around Home" },
        ].map((x) => (
          <button key={x.id} type="button" onClick={() => onTour(x.id)} className="group rounded-xl border bg-background/60 p-3.5 text-start transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_10%,transparent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <x.icon className="size-4 text-primary" />
            <span className="mt-2 block text-[13px] font-medium">{x.t}</span>
            <span className="mt-0.5 block text-[12px] text-muted-foreground">{x.b}</span>
          </button>
        ))}
      </div>
    </>
  );
}
