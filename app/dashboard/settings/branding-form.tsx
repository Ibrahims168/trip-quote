"use client";
import Link from "next/link";
import { useOnboardingOptional } from "@/components/onboarding/provider";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle, Building2, Check, Contact, ExternalLink, FileSignature, Globe, Hash, Instagram, Library, Linkedin, Lock, Facebook, Mail, MapPin,
  Monitor, Palette, Phone, Receipt, ShieldCheck, Smartphone, User, Wallet,
} from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ChoiceChips, Segmented } from "@/components/ui/choice";
import { ImageField } from "@/components/quote/image-field";
import { PublicQuoteView } from "@/components/quote/public-quote-view";
import { LibraryPicker } from "@/components/quote/library-picker";
import { Stage } from "@/components/marketing/demo/stage";
import { THAILAND, demoQuote } from "@/components/marketing/demo/demo-data";
import { CURRENCIES } from "@/lib/currency";
import { LOCALES } from "@/lib/i18n";
import { BRAND_PRESETS, contrast, isHex } from "@/lib/color";
import type { Agency } from "@/lib/types";
import type { PlanDef } from "@/lib/plans";
import type { LibraryItem } from "@/lib/library";
import { saveBranding } from "./actions";
import { SettingsSection } from "./settings-section";
import { cn, whatsappNumber } from "@/lib/utils";

const TEMPLATES = [
  { id: "classic", name: "Classic", desc: "Full-width cover photo, clean sans-serif", premium: false },
  { id: "editorial", name: "Editorial", desc: "Magazine-style serif headings, framed cover", premium: true },
  { id: "minimal", name: "Minimal", desc: "Typography first, image below the title", premium: true },
] as const;

export const SETTINGS_SECTIONS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "brand", label: "Brand", icon: Palette },
  { id: "design", label: "Quotation design", icon: Monitor },
  { id: "contact", label: "Contact & social", icon: Contact },
  { id: "pricing", label: "Pricing & numbering", icon: Wallet },
  { id: "terms", label: "Default terms", icon: FileSignature },
  { id: "domain", label: "Custom domain", icon: Globe },
  { id: "account", label: "Account & team", icon: User },
  { id: "data", label: "Data & privacy", icon: ShieldCheck },
];

function PlanTag({ children }: { children: React.ReactNode }) {
  return <span className="ms-2 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground"><Lock className="size-3" /> {children}</span>;
}

function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start justify-between gap-4 rounded-lg border px-4 py-3", disabled ? "opacity-60" : "cursor-pointer hover:bg-muted/40")}>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {description && <span className="mt-0.5 block text-[13px] text-muted-foreground">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors", checked ? "bg-primary" : "bg-input")}
      >
        <span className={cn("inline-block size-4 rounded-full bg-white shadow transition-transform", checked ? "translate-x-[18px]" : "translate-x-0.5")} />
      </button>
    </label>
  );
}

function IconInput({ icon: Icon, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { icon: LucideIcon }) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input {...props} className={cn("ps-9", props.className)} />
    </div>
  );
}

const initialForm = (agency: Agency) => ({
  name: agency.name,
  logo_url: agency.logo_url,
  brand_color: agency.brand_color,
  accent_color: agency.accent_color,
  email: agency.email ?? "",
  phone: agency.phone ?? "",
  whatsapp: agency.whatsapp ?? "",
  website: agency.website ?? "",
  address: agency.address ?? "",
  social: { instagram: agency.social?.instagram ?? "", facebook: agency.social?.facebook ?? "", linkedin: agency.social?.linkedin ?? "", tiktok: agency.social?.tiktok ?? "" },
  default_currency: agency.default_currency,
  quote_language: agency.quote_language,
  quote_template: agency.quote_template,
  default_terms: agency.default_terms ?? "",
  default_payment_terms: agency.default_payment_terms ?? "",
  default_cancellation_policy: agency.default_cancellation_policy ?? "",
  default_tax_rate: String(agency.default_tax_rate ?? 0),
  default_markup: String(agency.default_markup ?? 15),
  default_valid_days: String(agency.default_valid_days ?? 14),
  min_margin: String(agency.min_margin ?? 5),
  default_show_item_prices: Boolean(agency.default_show_item_prices),
  quote_prefix: agency.quote_prefix ?? "Q",
  custom_domain: agency.custom_domain ?? "",
});

export function BrandingForm({ agency, can, readOnly, children, multiLanguage = true }: { agency: Agency; can: PlanDef["can"]; readOnly: boolean; children?: React.ReactNode; multiLanguage?: boolean }) {
  const onboarding = useOnboardingOptional();
  const [saved, setSaved] = useState(() => initialForm(agency));
  const [f, setF] = useState(saved);
  const [pending, start] = useTransition();
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [picker, setPicker] = useState<null | "policy" | "terms">(null);
  const [active, setActive] = useState("brand");
  const prefsReady = "quote_prefix" in agency;

  const set = (patch: Partial<typeof f>) => setF((p) => ({ ...p, ...patch }));
  const dirty = useMemo(() => JSON.stringify(f) !== JSON.stringify(saved), [f, saved]);

  const submit = useCallback(() => {
    if (readOnly) return;
    const payload = { ...f, ...(prefsReady ? {} : { default_valid_days: undefined, min_margin: undefined, default_show_item_prices: undefined, quote_prefix: undefined }) };
    start(async () => {
      const r = await saveBranding(payload);
      // Saving settings confirms the preferred currency (the Getting started checklist counts it).
      if (r.ok) { setSaved(f); toast.success("Settings saved"); onboarding?.confirm("currency"); }
      else toast.error(r.error);
    });
  }, [f, prefsReady, readOnly, onboarding]);

  // Ctrl/⌘+S saves; warn before leaving with unsaved changes
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (dirty) submit(); } };
    const u = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("keydown", k);
    window.addEventListener("beforeunload", u);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("beforeunload", u); };
  }, [dirty, submit]);

  // Highlight the last section whose top has passed the upper third of the screen
  useEffect(() => {
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const line = window.innerHeight * 0.33;
        let current = SETTINGS_SECTIONS[0]!.id;
        for (const s of SETTINGS_SECTIONS) {
          const el = document.getElementById(s.id);
          if (el && el.getBoundingClientRect().top <= line) current = s.id;
        }
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = SETTINGS_SECTIONS.at(-1)!.id;
        setActive(current);
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => { window.removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, []);

  // Live preview with the real customer page
  const brand = can.branding && isHex(f.brand_color) ? f.brand_color : "#1d4ed8";
  const accent = can.branding && isHex(f.accent_color) ? f.accent_color : "#0b1b33";
  const preview = useMemo(() => {
    const q = demoQuote(THAILAND).quote;
    return {
      ...q,
      quote: { ...q.quote, reference: `${(f.quote_prefix || "Q").toUpperCase()}-${(Number((agency as unknown as { quote_seq?: number }).quote_seq) || 1000) + 1}` },
      agency: {
        ...q.agency,
        name: f.name || "Your agency",
        logo_url: can.branding ? f.logo_url : null,
        brand_color: brand,
        accent_color: accent,
        email: f.email || null,
        phone: f.phone || null,
        whatsapp: f.whatsapp || null,
        website: f.website || null,
        address: f.address || null,
        social: Object.fromEntries(Object.entries(f.social).filter(([, v]) => v)),
        plan: agency.plan,
        quote_language: f.quote_language,
        quote_template: can.premiumTemplates ? f.quote_template : "classic",
      },
    };
  }, [f, can, agency, brand, accent]);

  const ratio = contrast(brand, "#ffffff");
  const nextRef = `${(f.quote_prefix || "Q").toUpperCase()}-${(Number((agency as unknown as { quote_seq?: number }).quote_seq) || 1000) + 1}`;
  const wa = whatsappNumber(f.whatsapp);

  function insertFromLibrary(item: LibraryItem) {
    const text = String((item.data as { text?: string }).text ?? "");
    if (item.kind === "policy") set({ default_cancellation_policy: text });
    else set({ default_terms: text });
    toast.success(`Inserted “${item.title}”`);
  }

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[190px_minmax(0,1fr)] 2xl:grid-cols-[190px_minmax(0,1fr)_440px]">
        {/* Section navigation */}
        <nav className="hidden lg:block" aria-label="Settings sections">
          <ul className="sticky top-6 space-y-px">
            {SETTINGS_SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} aria-current={active === s.id ? "true" : undefined} className={cn("flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] transition-colors", active === s.id ? "bg-card font-medium text-foreground shadow-[0_0_0_1px_var(--border)]" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}>
                  <s.icon className={cn("size-3.5", active === s.id && "text-primary")} /> {s.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-6 pb-24">
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-6">
          {readOnly && <p className="rounded-lg border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">Only owners and admins can change agency settings. You can view them here.</p>}
          <fieldset disabled={readOnly} className="min-w-0 space-y-6">
            {/* Brand */}
            <SettingsSection id="brand" icon={Palette} title={<>Brand {!can.branding && <PlanTag>Logo & colors: Professional</PlanTag>}</>} description="Your name, logo and colors on every quotation.">
              <div className="grid gap-5 md:grid-cols-[1fr_1fr]">
                <Field label="Agency name" className="md:col-span-2"><IconInput icon={Building2} value={f.name} onChange={(e) => set({ name: e.target.value })} required /></Field>
                <div className="md:col-span-2">
                  <Field label="Logo" hint="PNG or SVG with a transparent background, at least 200px wide.">
                    {can.branding ? <ImageField value={f.logo_url} onChange={(url) => set({ logo_url: url })} agencyId={agency.id} folder="logos" /> : <p className="text-sm text-muted-foreground"><Link href="/dashboard/billing" className="text-primary hover:underline">Upgrade</Link> to show your logo on quotations.</p>}
                  </Field>
                </div>
                <div className="md:col-span-2">
                  <p className="mb-2 text-[13px] font-medium text-foreground/80">Color presets</p>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color presets">
                    {BRAND_PRESETS.map((p) => {
                      const on = f.brand_color.toLowerCase() === p.brand && f.accent_color.toLowerCase() === p.accent;
                      return (
                        <button key={p.name} type="button" role="radio" aria-checked={on} disabled={!can.branding} onClick={() => set({ brand_color: p.brand, accent_color: p.accent })} className={cn("inline-flex h-9 items-center gap-2 rounded-full border bg-card ps-1.5 pe-3 text-[13px] transition disabled:opacity-50", on ? "border-foreground shadow-[0_0_0_1px_var(--foreground)]" : "hover:border-foreground/30")}>
                          <span className="flex"><span className="size-5 rounded-full ring-2 ring-card" style={{ background: p.brand }} /><span className="-ms-1.5 size-5 rounded-full ring-2 ring-card" style={{ background: p.accent }} /></span>
                          {p.name}
                          {on && <Check className="size-3.5" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {(["brand_color", "accent_color"] as const).map((key) => (
                  <Field key={key} label={key === "brand_color" ? "Brand color" : "Accent color"} hint={key === "brand_color" ? "Buttons, highlights and links" : "Dark tone used in cover gradients"}>
                    <div className="flex gap-2">
                      <input type="color" value={isHex(f[key]) ? f[key] : "#000000"} onChange={(e) => set({ [key]: e.target.value })} disabled={!can.branding} className="h-10 w-12 shrink-0 cursor-pointer rounded-md border bg-card p-1 disabled:opacity-50" aria-label={`${key === "brand_color" ? "Brand" : "Accent"} color picker`} />
                      <Input value={f[key]} onChange={(e) => set({ [key]: e.target.value })} disabled={!can.branding} className={cn("font-mono", !isHex(f[key]) && "border-danger")} maxLength={7} />
                    </div>
                  </Field>
                ))}
                {can.branding && (
                  <p className={cn("flex items-center gap-2 text-[13px] md:col-span-2", ratio >= 4.5 ? "text-success" : "text-amber-700 dark:text-amber-400")}>
                    {ratio >= 4.5 ? <Check className="size-4" /> : <AlertTriangle className="size-4" />}
                    Button text contrast {ratio.toFixed(1)}:1 — {ratio >= 4.5 ? "easy to read" : "white text may be hard to read; choose a darker brand color"}
                  </p>
                )}
              </div>
            </SettingsSection>

            {/* Design */}
            <SettingsSection id="design" icon={Monitor} title="Quotation design" description="How your customer page looks and which language it speaks.">
              <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Template">
                {TEMPLATES.map((t) => {
                  const locked = t.premium && !can.premiumTemplates;
                  const on = f.quote_template === t.id;
                  return (
                    <button type="button" role="radio" aria-checked={on} key={t.id} disabled={locked} onClick={() => set({ quote_template: t.id })} className={cn("overflow-hidden rounded-xl border text-start transition disabled:cursor-not-allowed disabled:opacity-60", on ? "border-primary ring-1 ring-primary" : "hover:border-foreground/25")}>
                      <TemplateThumb id={t.id} brand={brand} accent={accent} />
                      <div className="border-t p-3">
                        <p className="flex items-center text-sm font-medium">{t.name}{locked && <PlanTag>Pro</PlanTag>}{on && <Check className="ms-auto size-4 text-primary" />}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{t.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field label="Customer page language" hint={multiLanguage ? "Dates, labels and buttons are translated. Arabic and Hebrew use right-to-left layout." : "English only. Turn on Multi-language Quotations in Extensions to offer Arabic or Hebrew."}>
                  <Select value={f.quote_language} disabled={!multiLanguage} onChange={(e) => set({ quote_language: e.target.value as Agency["quote_language"] })}>
                    {LOCALES.map((l) => <option key={l.code} value={l.code}>{l.label}{l.dir === "rtl" ? " (RTL)" : ""}</option>)}
                  </Select>
                </Field>
                <div className="rounded-lg border bg-muted/40 px-4 py-3 text-[13px]">
                  <p className="font-medium">{can.whiteLabel ? "White-label is on" : "“Powered by TripQuote” footer"}</p>
                  <p className="mt-0.5 text-muted-foreground">{can.whiteLabel ? "Customers never see TripQuote on your quotations." : <>Shown at the bottom of quotations. <Link href="/dashboard/billing" className="text-primary hover:underline">Remove it on Business</Link>.</>}</p>
                </div>
              </div>
              <div className="mt-5 2xl:hidden">
                <PreviewPanel data={preview} device={device} setDevice={setDevice} />
              </div>
            </SettingsSection>

            {/* Contact */}
            <SettingsSection id="contact" icon={Contact} title="Contact & social" description="Shown on every quotation so customers can reach you in one tap.">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Email"><IconInput icon={Mail} type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} placeholder="hello@youragency.com" /></Field>
                <Field label="Phone"><IconInput icon={Phone} value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+44 20 0000 0000" /></Field>
                <div>
                  <Field label="WhatsApp number" hint="Include the country code, e.g. +44 7700 900123"><IconInput icon={Phone} value={f.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} /></Field>
                  {wa.length >= 8 && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Test this WhatsApp link <ExternalLink className="size-3" /></a>}
                </div>
                <Field label="Website"><IconInput icon={Globe} value={f.website} onChange={(e) => set({ website: e.target.value })} placeholder="https://youragency.com" /></Field>
                <Field label="Address" className="sm:col-span-2"><IconInput icon={MapPin} value={f.address} onChange={(e) => set({ address: e.target.value })} /></Field>
              </div>
              <p className="mt-6 mb-2 text-[13px] font-medium text-foreground/80">Social profiles</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {([["instagram", Instagram], ["facebook", Facebook], ["linkedin", Linkedin], ["tiktok", Hash]] as const).map(([k, Icon]) => (
                  <IconInput key={k} icon={Icon} aria-label={k} value={f.social[k]} onChange={(e) => set({ social: { ...f.social, [k]: e.target.value } })} placeholder={`https://${k}.com/youragency`} />
                ))}
              </div>
            </SettingsSection>

            {/* Pricing & numbering */}
            <SettingsSection id="pricing" icon={Wallet} title="Pricing & numbering" description="Defaults applied to every new quotation — each quotation can still be changed.">
              {!prefsReady && (
                <p className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Validity, minimum margin, price display and numbering need the latest database update (migration 20261203). The other settings save normally.
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Default currency">
                  <Select value={f.default_currency} onChange={(e) => set({ default_currency: e.target.value })}>
                    {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
                  </Select>
                </Field>
                <Field label="Default markup" hint="Used by “apply markup”"><SuffixInput suffix="%" type="number" min="0" value={f.default_markup} onChange={(e) => set({ default_markup: e.target.value })} /></Field>
                <Field label="Low-margin warning" hint="Warn below this margin"><SuffixInput suffix="%" type="number" min="0" max="100" value={f.min_margin} onChange={(e) => set({ min_margin: e.target.value })} disabled={!prefsReady} /></Field>
                <Field label="Tax rate"><SuffixInput suffix="%" type="number" min="0" max="100" step="0.01" value={f.default_tax_rate} onChange={(e) => set({ default_tax_rate: e.target.value })} /></Field>
              </div>
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Quotations are valid for</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <ChoiceChips size="sm" label="Validity" value={["7", "14", "30", "60"].includes(f.default_valid_days) ? f.default_valid_days : "custom"} onChange={(v) => { if (!v || !prefsReady) return; set({ default_valid_days: v === "custom" ? "21" : v }); }} options={[{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }, { value: "30", label: "30 days" }, { value: "60", label: "60 days" }, { value: "custom", label: "Custom" }]} className={cn(!prefsReady && "pointer-events-none opacity-60")} />
                    {!["7", "14", "30", "60"].includes(f.default_valid_days) && <SuffixInput suffix="days" type="number" min="1" max="365" value={f.default_valid_days} onChange={(e) => set({ default_valid_days: e.target.value })} className="w-28" disabled={!prefsReady} />}
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">You get a reminder before a quotation expires.</p>
                </div>
                <div>
                  <Field label="Quotation number prefix" hint={`Next quotation: ${nextRef}`}>
                    <IconInput icon={Receipt} value={f.quote_prefix} onChange={(e) => set({ quote_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) })} disabled={!prefsReady} className="font-mono uppercase" />
                  </Field>
                </div>
              </div>
              <div className="mt-5">
                <Toggle checked={f.default_show_item_prices} onChange={(v) => set({ default_show_item_prices: v })} disabled={!prefsReady || readOnly} label="Show per-service prices to customers" description="Off: customers see one package total. On: each hotel, flight and transfer shows its price. Supplier costs are never shown." />
              </div>
            </SettingsSection>

            {/* Terms */}
            <SettingsSection id="terms" icon={FileSignature} title="Default terms" description="Pre-filled on every new quotation." aside={<Button type="button" variant="outline" size="sm" onClick={() => setPicker("policy")}><Library className="size-3.5" /> From library</Button>}>
              <div className="grid gap-4 lg:grid-cols-3">
                {([["default_payment_terms", "Payment terms", "30% deposit to confirm, balance 45 days before departure."], ["default_cancellation_policy", "Cancellation policy", "Free cancellation up to 30 days before departure…"], ["default_terms", "Terms & conditions", "Prices are subject to availability…"]] as const).map(([k, label, ph]) => (
                  <div key={k}>
                    <Field label={label}><Textarea value={f[k]} onChange={(e) => set({ [k]: e.target.value })} className="min-h-[150px]" placeholder={ph} /></Field>
                    <p className="mt-1 text-end text-[11px] text-muted-foreground">{f[k].trim() ? `${f[k].trim().split(/\s+/).length} words` : "Empty — not shown on quotations"}</p>
                  </div>
                ))}
              </div>
            </SettingsSection>

            {/* Custom domain */}
            <SettingsSection id="domain" icon={Globe} title={<>Custom domain {!can.customDomain && <PlanTag>Business</PlanTag>}<span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Coming soon</span></>} description="Serve quotations from your own address, e.g. quotes.youragency.com.">
              <p className="mb-3 text-[13px] text-muted-foreground">Domain routing is in development. You can save your domain now; quotation links keep using the standard address until routing is available.</p>
              {can.customDomain ? (
                <Field label="Domain"><IconInput icon={Globe} value={f.custom_domain} onChange={(e) => set({ custom_domain: e.target.value })} placeholder="quotes.youragency.com" /></Field>
              ) : (
                <Link href="/dashboard/billing" className="text-sm text-primary hover:underline">Available on Business</Link>
              )}
            </SettingsSection>
          </fieldset>

          {/* Save bar — only rendered while there are unsaved changes */}
          {!readOnly && dirty && (
            <div className="fixed inset-x-0 bottom-0 z-30 animate-[fade-up_180ms_ease-out] lg:start-[var(--sidebar-w,240px)]" role="region" aria-label="Unsaved changes">
              <div className="mx-auto mb-4 flex max-w-xl items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-2.5 shadow-xl backdrop-blur">
                <p className="flex items-center gap-2 text-sm"><span className="size-2 rounded-full bg-amber-500" /> Unsaved changes</p>
                <div className="flex gap-2">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setF(saved)}>Discard</Button>
                  <Button type="submit" size="sm" loading={pending}>Save changes <kbd className="ms-1 hidden rounded bg-white/20 px-1 text-[10px] sm:inline">Ctrl S</kbd></Button>
                </div>
              </div>
            </div>
          )}
        </form>
        {children}
        </div>

        {/* Live preview (wide screens) */}
        <aside className="hidden 2xl:block" aria-label="Live preview">
          <div className="sticky top-6"><PreviewPanel data={preview} device={device} setDevice={setDevice} /></div>
        </aside>
      </div>

      <LibraryPicker open={picker !== null} kinds={["policy", "terms"]} onClose={() => setPicker(null)} onInsert={insertFromLibrary} currency={f.default_currency} />
    </>
  );
}

function SuffixInput({ suffix, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { suffix: string }) {
  return (
    <div className={cn("relative", className)}>
      <Input {...props} className="pe-12 tabular-nums" />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>
    </div>
  );
}

function PreviewPanel({ data, device, setDevice }: { data: ReturnType<typeof demoQuote>["quote"]; device: "desktop" | "mobile"; setDevice: (d: "desktop" | "mobile") => void }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <p className="flex items-center gap-2 text-[13px] font-medium"><span className="size-2 rounded-full bg-success" /> Live preview</p>
        <Segmented label="Preview device" value={device} onChange={setDevice} options={[{ value: "desktop", label: "Desktop", icon: Monitor }, { value: "mobile", label: "Mobile", icon: Smartphone }]} />
      </div>
      <div className="bg-[repeating-linear-gradient(45deg,transparent_0_10px,color-mix(in_srgb,var(--foreground)_3%,transparent)_10px_11px)] p-4">
        {device === "desktop" ? (
          <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
            <Stage width={1200} height={1050} label="Preview of your customer quotation page">
              <div className="h-full overflow-hidden"><PublicQuoteView data={data} token="demo" embedded demo /></div>
            </Stage>
          </div>
        ) : (
          <div className="mx-auto w-[250px] overflow-hidden rounded-[30px] border-[6px] border-foreground/90 bg-white shadow-lg">
            <Stage width={390} height={760} label="Preview of your customer quotation page on a phone">
              <div className="h-full overflow-hidden"><PublicQuoteView data={data} token="demo" embedded demo /></div>
            </Stage>
          </div>
        )}
      </div>
      <p className="border-t px-4 py-2.5 text-[11.5px] text-muted-foreground">Sample trip with your branding. Updates as you type — save to apply it to real quotations.</p>
    </div>
  );
}

function TemplateThumb({ id, brand, accent }: { id: "classic" | "editorial" | "minimal"; brand: string; accent: string }) {
  const bar = <div className="h-1 w-8 rounded-full" style={{ background: brand }} />;
  return (
    <div className="h-24 bg-[#f7f8fb] p-2.5" aria-hidden>
      {id === "classic" && (
        <div className="h-full rounded-md" style={{ background: `linear-gradient(135deg, ${brand}, ${accent})` }}>
          <div className="flex h-full flex-col justify-end gap-1 p-2"><div className="h-2 w-20 rounded bg-white/90" /><div className="h-1.5 w-12 rounded bg-white/60" /></div>
        </div>
      )}
      {id === "editorial" && (
        <div className="flex h-full flex-col gap-1.5 px-2">
          <div className="flex-1 rounded-lg" style={{ background: `linear-gradient(135deg, ${brand}, ${accent})` }}><div className="flex h-full items-end p-1.5"><div className="h-2 w-16 rounded bg-white/90 font-serif" /></div></div>
          {bar}
        </div>
      )}
      {id === "minimal" && (
        <div className="flex h-full flex-col gap-1.5 px-1">
          <div className="h-1 w-10 rounded bg-slate-300" />
          <div className="h-2.5 w-24 rounded bg-slate-800" />
          <div className="mt-auto h-8 rounded" style={{ background: `linear-gradient(135deg, ${brand}, ${accent})` }} />
        </div>
      )}
    </div>
  );
}
