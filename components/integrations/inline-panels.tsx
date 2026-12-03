"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  ArrowRight, BadgeCheck, Check, ChevronDown, CloudRain, Coins, Copy, CreditCard, ExternalLink, Languages, Link2, Mail, Map as MapIcon,
  MoreHorizontal, Plus, Puzzle, Send, ShieldCheck, ShieldOff, Trash2, Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Menu } from "@/components/ui/menu";
import { RelativeTime } from "@/components/ui/relative-time";
import { BrandTile } from "@/components/integrations/brand";
import { getIntegration, type IntegrationId } from "@/lib/integrations/catalog";
import type { InlineIntegrations } from "@/lib/integrations/types";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { convertQuoteTotal, createPaymentLink, quoteWeather, runInlineAction, telegramInvite, translateText } from "@/app/dashboard/extensions/inline-actions";
import { addPayment, deletePayment, getBooking, setBooking, setPaymentStatus, type BookingView, type PaymentView } from "@/app/dashboard/quotes/booking-actions";
import { getMessaging, recordWhatsAppConsent, withdrawWhatsAppConsent, type MessagingView } from "@/app/dashboard/customers/consent-actions";

type Subject = { type: "quote" | "customer" | "payment"; id: string };
const has = (i: InlineIntegrations, id: IntegrationId) => i.available.includes(id);

function ActionButton({ brand, icon: Icon, label, onClick, loading }: { brand?: string; icon?: typeof Mail; label: string; onClick: () => void; loading?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={loading}
      className="group flex w-full items-center gap-2.5 rounded-lg border bg-card px-2.5 py-2 text-start text-[13px] transition-[border-color,background] hover:border-foreground/15 hover:bg-muted/40 disabled:opacity-60">
      {brand ? <BrandTile brand={brand} size="sm" className="size-7 rounded-md [&_svg]:size-3.5" /> : Icon ? <span className="grid size-7 place-items-center rounded-md border bg-muted/50 text-muted-foreground"><Icon className="size-3.5" /></span> : null}
      <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
      {loading ? <span className="size-3.5 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" /> : <ArrowRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />}
    </button>
  );
}

function useRun() {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(async (key: string, type: string, subject: Subject, config: Record<string, unknown> = {}, success?: string) => {
    setBusy(key);
    const r = await runInlineAction({ type, config, subject });
    setBusy(null);
    if (!r.ok) { toast.error(r.error); return false; }
    toast.success(success ?? "Done", { description: r.detail, action: r.link ? { label: "Open", onClick: () => window.open(r.link!, "_blank", "noopener") } : undefined });
    return true;
  }, []);
  return { busy, run };
}

// ── Message composer (email / WhatsApp / Telegram) ──────────────────

type Composer = { kind: "email"; provider: IntegrationId } | { kind: "whatsapp" } | { kind: "telegram" };

function ComposeDialog({ composer, subject, inline, defaults, onClose }: { composer: Composer | null; subject: Subject; inline: InlineIntegrations; defaults: { subject: string; body: string }; onClose: () => void }) {
  const [emailSubject, setEmailSubject] = useState(defaults.subject);
  const [body, setBody] = useState(defaults.body);
  const [template, setTemplate] = useState(inline.whatsappTemplate);
  const [lang, setLang] = useState(inline.whatsappLanguage);
  const [params, setParams] = useState("{customer.first_name}\n{quote.title}\n{quote.link}");
  const [to, setTo] = useState<"customer" | "team">("customer");
  const [pending, start] = useTransition();
  useEffect(() => { setEmailSubject(defaults.subject); setBody(defaults.body); }, [defaults.subject, defaults.body, composer]);
  if (!composer) return null;
  const title = composer.kind === "email" ? `Email with ${getIntegration(composer.provider)!.name}` : composer.kind === "whatsapp" ? "Send a WhatsApp template" : "Send a Telegram message";
  const send = () => start(async () => {
    const cfg = composer.kind === "email"
      ? { provider: composer.provider, to: "customer", subject: emailSubject, body }
      : composer.kind === "whatsapp" ? { template, language: lang, params } : { to, message: body };
    const type = composer.kind === "email" ? "send_email" : composer.kind === "whatsapp" ? "send_whatsapp" : "send_telegram";
    const r = await runInlineAction({ type, config: cfg, subject });
    if (!r.ok) return void toast.error(r.error);
    toast.success("Sent", { description: r.detail });
    onClose();
  });
  return (
    <Dialog open onClose={onClose} title={title} description={composer.kind === "whatsapp" ? "Only sent if the customer has opted in." : undefined}
      footer={<><Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button><Button size="sm" loading={pending} onClick={send}><Send className="size-3.5" /> Send</Button></>}>
      <div className="space-y-3.5">
        {composer.kind === "email" && (
          <>
            <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="c-subj">Subject</label><Input id="c-subj" value={emailSubject} maxLength={200} onChange={(e) => setEmailSubject(e.target.value)} /></div>
            <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="c-body">Message</label><Textarea id="c-body" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} className="min-h-[160px]" /></div>
          </>
        )}
        {composer.kind === "whatsapp" && (
          <>
            <div className="grid grid-cols-[1fr_96px] gap-2">
              <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="c-tpl">Template name</label><Input id="c-tpl" value={template} maxLength={120} placeholder="trip_proposal" onChange={(e) => setTemplate(e.target.value.trim())} className="font-mono text-[13px]" /></div>
              <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="c-lang">Language</label><Input id="c-lang" value={lang} maxLength={10} onChange={(e) => setLang(e.target.value.trim())} /></div>
            </div>
            <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="c-params">Template variables</label><Textarea id="c-params" value={params} maxLength={1000} onChange={(e) => setParams(e.target.value)} className="min-h-[96px] font-mono text-[12.5px]" /><p className="mt-1 text-[12px] text-muted-foreground">One per line, matching {"{{1}}"}, {"{{2}}"}… in your approved template.</p></div>
          </>
        )}
        {composer.kind === "telegram" && (
          <>
            <Select aria-label="Send to" value={to} onChange={(e) => setTo(e.target.value as "customer" | "team")}>
              <option value="customer">The customer (if they linked Telegram)</option>
              <option value="team" disabled={!inline.telegramTeamChats}>Team chats{inline.telegramTeamChats ? ` (${inline.telegramTeamChats})` : " (none linked)"}</option>
            </Select>
            <Textarea aria-label="Message" value={body} maxLength={3000} onChange={(e) => setBody(e.target.value)} className="min-h-[140px]" />
          </>
        )}
        <p className="text-[12px] text-muted-foreground">You can use variables like <code>{"{customer.first_name}"}</code> or <code>{"{quote.link}"}</code>.</p>
      </div>
    </Dialog>
  );
}

// ── Quotation page ──────────────────────────────────────────────────

export function QuoteIntegrations({ quoteId, inline, intro, onUseTranslation }: { quoteId: string; inline: InlineIntegrations; intro: string; onUseTranslation?: (text: string) => void }) {
  const { busy, run } = useRun();
  const [composer, setComposer] = useState<Composer | null>(null);
  const [tool, setTool] = useState<"fx" | "weather" | "map" | null>(null);
  const [translate, setTranslate] = useState(false);
  const subject: Subject = { type: "quote", id: quoteId };
  const a = (id: IntegrationId) => has(inline, id);
  const any = inline.available.length > 0;

  if (!inline.ready) return null;
  if (!any) {
    return (
      <Link href="/dashboard/extensions" className="group flex items-center gap-3 rounded-xl border border-dashed bg-card/60 px-4 py-3.5 transition-colors hover:border-primary/40 hover:bg-primary-soft/30">
        <div className="flex -space-x-2">{["google-calendar", "whatsapp", "stripe"].map((b) => <BrandTile key={b} brand={b} size="sm" className="size-7 rounded-full ring-2 ring-card [&_svg]:size-3.5" />)}</div>
        <span className="min-w-0 flex-1 text-[13px]"><span className="block font-medium">Connect your tools</span><span className="text-muted-foreground">Calendar, WhatsApp, payments and more</span></span>
        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2"><Puzzle className="size-4 text-muted-foreground" /> Integrations</CardTitle>
        <Link href="/dashboard/extensions" className="text-xs font-medium text-primary hover:underline">Manage</Link>
      </CardHeader>
      <CardContent className="space-y-2">
        {a("google-calendar") && <ActionButton brand="google-calendar" label="Add trip to Google Calendar" loading={busy === "gcal"} onClick={() => run("gcal", "create_calendar_event", subject, { provider: "google-calendar", when: "trip", title: "{quote.title} · {customer.name}" }, "Added to Google Calendar")} />}
        {a("microsoft-outlook") && <ActionButton brand="outlook" label="Add trip to Outlook calendar" loading={busy === "ocal"} onClick={() => run("ocal", "create_calendar_event", subject, { provider: "microsoft-outlook", when: "trip", title: "{quote.title} · {customer.name}" }, "Added to Outlook")} />}
        {a("gmail") && <ActionButton brand="gmail" label="Email with Gmail" onClick={() => setComposer({ kind: "email", provider: "gmail" })} />}
        {a("microsoft-outlook") && <ActionButton brand="outlook" label="Email with Outlook" onClick={() => setComposer({ kind: "email", provider: "microsoft-outlook" })} />}
        {a("whatsapp-business") && <ActionButton brand="whatsapp" label="Send WhatsApp template" onClick={() => setComposer({ kind: "whatsapp" })} />}
        {a("telegram") && <ActionButton brand="telegram" label="Send on Telegram" onClick={() => setComposer({ kind: "telegram" })} />}
        {a("google-sheets") && <ActionButton brand="google-sheets" label="Export to Google Sheets" loading={busy === "sheet"} onClick={() => run("sheet", "append_sheet_row", subject, {}, "Exported to Google Sheets")} />}
        {a("google-drive") && <ActionButton brand="google-drive" label="Save to Google Drive" loading={busy === "drive"} onClick={() => run("drive", "save_to_drive", subject, {}, "Saved to Google Drive")} />}
        {a("deepl") && <ActionButton brand="deepl" label="Translate introduction" onClick={() => setTranslate(true)} />}

        {(a("currency-rates") || a("weather") || a("google-maps")) && (
          <div className="space-y-2 border-t pt-3">
            {a("currency-rates") && <Tool open={tool === "fx"} onToggle={() => setTool(tool === "fx" ? null : "fx")} icon={Coins} label="Total in other currencies">{tool === "fx" && <FxTool quoteId={quoteId} />}</Tool>}
            {a("weather") && <Tool open={tool === "weather"} onToggle={() => setTool(tool === "weather" ? null : "weather")} icon={CloudRain} label="Destination weather">{tool === "weather" && <WeatherTool quoteId={quoteId} />}</Tool>}
            {a("google-maps") && <Tool open={tool === "map"} onToggle={() => setTool(tool === "map" ? null : "map")} icon={MapIcon} label="Route map">{tool === "map" && <MapTool quoteId={quoteId} />}</Tool>}
          </div>
        )}
      </CardContent>
      <ComposeDialog composer={composer} subject={subject} inline={inline} onClose={() => setComposer(null)}
        defaults={{ subject: "{quote.title}: your travel proposal", body: composer?.kind === "telegram" ? "Hi {customer.first_name}! Your proposal “{quote.title}” is ready: {quote.link}" : "Hi {customer.first_name},\n\nHere is your travel proposal for {quote.title}:\n{quote.link}\n\nLet me know if you'd like any changes.\n\n{agency.name}" }} />
      {translate && <TranslateDialog intro={intro} target={inline.deeplTarget} onClose={() => setTranslate(false)} onUse={onUseTranslation} />}
    </Card>
  );
}

function Tool({ open, onToggle, icon: Icon, label, children }: { open: boolean; onToggle: () => void; icon: typeof Coins; label: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium hover:bg-muted/40">
        <span className="grid size-7 place-items-center rounded-md bg-muted/60 text-muted-foreground"><Icon className="size-3.5" /></span>
        <span className="flex-1 text-start">{label}</span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="animate-fade-up border-t bg-muted/20 px-3 py-3">{children}</div>}
    </div>
  );
}

const Skeleton = () => <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-5 animate-pulse rounded bg-muted" />)}</div>;

function FxTool({ quoteId }: { quoteId: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof convertQuoteTotal>> | null>(null);
  useEffect(() => { void convertQuoteTotal(quoteId).then(setData); }, [quoteId]);
  if (!data) return <Skeleton />;
  if (!data.ok) return <p className="text-[12.5px] text-danger">{data.error}</p>;
  const entries = Object.entries(data.rates);
  return (
    <div className="space-y-1.5 text-[13px]">
      {entries.length === 0 && <p className="text-muted-foreground">Choose other currencies in the Currency Exchange settings.</p>}
      {entries.map(([cur, rate]) => (
        <div key={cur} className="flex justify-between"><span className="text-muted-foreground">{cur}</span><span className="font-medium tabular-nums">{formatMoney(data.amount * rate, cur)}</span></div>
      ))}
      <p className="pt-1 text-[11px] text-muted-foreground">ECB reference rates{data.date ? ` · ${data.date}` : ""}. For reference only.</p>
    </div>
  );
}

function WeatherTool({ quoteId }: { quoteId: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof quoteWeather>> | null>(null);
  useEffect(() => { void quoteWeather(quoteId).then(setData); }, [quoteId]);
  if (!data) return <Skeleton />;
  if (!data.ok) return <p className="text-[12.5px] text-danger">{data.error}</p>;
  const f = data.forecast;
  if (f.status === "unknown_place") return <p className="text-[12.5px] text-muted-foreground">Couldn&apos;t find the destination. Try a city name.</p>;
  if (f.status === "past") return <p className="text-[12.5px] text-muted-foreground">This trip has already ended.</p>;
  if (f.status === "too_early") return <p className="text-[12.5px] text-muted-foreground">Forecast for {f.place.name} will be available from {new Date(`${f.availableFrom}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}.</p>;
  return (
    <div>
      <p className="mb-2 text-[12px] text-muted-foreground">{f.place.name}{f.place.country ? `, ${f.place.country}` : ""}</p>
      <ul className="space-y-1.5">
        {f.days.slice(0, 7).map((d) => (
          <li key={d.date} className="flex items-center justify-between gap-2 text-[12.5px]">
            <span className="w-16 text-muted-foreground">{new Date(`${d.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}</span>
            <span className="flex-1 truncate">{d.summary}</span>
            {d.rain !== null && <span className="w-10 text-end text-[11.5px] text-sky-600 dark:text-sky-400">{d.rain}%</span>}
            <span className="w-16 text-end font-medium tabular-nums">{d.max}° / {d.min}°</span>
          </li>
        ))}
      </ul>
      {f.partial && <p className="mt-2 text-[11px] text-muted-foreground">Later days appear as they come within 16 days.</p>}
      <p className="mt-1 text-[11px] text-muted-foreground">Forecast by Open-Meteo · {f.unit}</p>
    </div>
  );
}

function MapTool({ quoteId }: { quoteId: string }) {
  const { resolvedTheme } = useTheme();
  const [err, setErr] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const src = `/api/integrations/maps?quote=${quoteId}&theme=${resolvedTheme === "dark" ? "dark" : "light"}`;
  useEffect(() => {
    setErr(null); setLoaded(false);
    // Surface the server's message if the image request fails.
    fetch(src, { method: "GET" }).then(async (r) => { if (!r.ok) { const j = await r.json().catch(() => null); setErr(j?.error ?? "Couldn't load the map."); } }).catch(() => setErr("Couldn't load the map."));
  }, [src]);
  if (err) return <p className="text-[12.5px] text-danger">{err}</p>;
  return (
    <div className="relative aspect-[16/9] overflow-hidden rounded-md border bg-muted">
      {!loaded && <div className="absolute inset-0 animate-pulse bg-muted" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Route map of the itinerary" className={cn("size-full object-cover transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")} onLoad={() => setLoaded(true)} />
    </div>
  );
}

const LANGS = [["EN-GB", "English (UK)"], ["EN-US", "English (US)"], ["AR", "Arabic"], ["HE", "Hebrew"], ["FR", "French"], ["DE", "German"], ["ES", "Spanish"], ["IT", "Italian"], ["PT-PT", "Portuguese"], ["NL", "Dutch"], ["RU", "Russian"], ["TR", "Turkish"], ["ZH", "Chinese"], ["JA", "Japanese"]];

function TranslateDialog({ intro, target: initialTarget, onClose, onUse }: { intro: string; target: string; onClose: () => void; onUse?: (t: string) => void }) {
  const [text, setText] = useState(intro);
  const [target, setTarget] = useState(initialTarget);
  const [out, setOut] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onClose={onClose} title="Translate with DeepL" description="Review the translation before using it. Nothing changes until you choose." wide
      footer={<>
        <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
        {out && <Button variant="outline" size="sm" onClick={() => { void navigator.clipboard.writeText(out); toast.success("Copied"); }}><Copy className="size-3.5" /> Copy</Button>}
        {out && onUse && <Button size="sm" onClick={() => { onUse(out); toast.success("Introduction replaced", { description: "Undo with Ctrl+Z if needed." }); onClose(); }}><Check className="size-3.5" /> Use as introduction</Button>}
      </>}>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Languages className="size-4 text-muted-foreground" />
          <Select aria-label="Target language" value={target} onChange={(e) => setTarget(e.target.value)} className="max-w-[220px]">{LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
          <Button size="sm" loading={pending} disabled={!text.trim()} onClick={() => start(async () => { const r = await translateText(text, target); if (!r.ok) return void toast.error(r.error); setOut(r.text); })}>Translate</Button>
        </div>
        <Textarea aria-label="Text to translate" value={text} onChange={(e) => setText(e.target.value)} className="min-h-[120px]" placeholder="Write an introduction in the editor first, or paste text here." />
        {out && <div dir="auto" className="animate-fade-up rounded-lg border bg-muted/30 px-3.5 py-3 text-[13.5px] whitespace-pre-line">{out}</div>}
      </div>
    </Dialog>
  );
}

// ── Booking & payments ──────────────────────────────────────────────

export function BookingPayments({ quoteId, inline }: { quoteId: string; inline: InlineIntegrations }) {
  const [data, setData] = useState<{ booking: BookingView; payments: PaymentView[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ref, setRef] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ label: "", amount: "", due_date: "" });
  const [pending, start] = useTransition();
  const [linkBusy, setLinkBusy] = useState<string | null>(null);
  const load = useCallback(() => { void getBooking(quoteId).then((r) => { if (r.ok) { setData(r); setRef(r.booking.booking_reference ?? ""); setError(null); } else setError(r.error); }); }, [quoteId]);
  useEffect(() => { load(); }, [load]);
  const stripe = has(inline, "stripe");

  if (error) return <Card><CardContent className="text-[13px] text-muted-foreground">{error}</CardContent></Card>;
  if (!data) return <Card><CardContent><Skeleton /></CardContent></Card>;
  const b = data.booking;
  const paid = data.payments.filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0);
  const scheduled = data.payments.filter((p) => p.status !== "cancelled").reduce((s, p) => s + p.amount, 0);
  const pct = b.total > 0 ? Math.min(100, (paid / b.total) * 100) : 0;
  const today = new Date().toISOString().slice(0, 10);

  const confirm = (status: "confirmed" | "none" | "cancelled") => start(async () => {
    const r = await setBooking(quoteId, { status, reference: ref });
    if (!r.ok) return void toast.error(r.error);
    toast.success(status === "confirmed" ? "Booking confirmed" : status === "cancelled" ? "Booking cancelled" : "Booking reset");
    load();
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2"><BadgeCheck className="size-4 text-muted-foreground" /> Booking &amp; payments</CardTitle>
        {b.booking_status === "confirmed" && <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11.5px] font-medium text-success"><Check className="size-3" /> Booked</span>}
        {b.booking_status === "cancelled" && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11.5px] font-medium text-danger">Cancelled</span>}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {/* Booking */}
        {b.booking_status === "none" ? (
          b.status === "accepted" ? (
            <div className="space-y-2">
              <Input aria-label="Booking reference" value={ref} maxLength={80} placeholder="Supplier booking reference (optional)" onChange={(e) => setRef(e.target.value)} />
              <Button size="sm" className="w-full" loading={pending} onClick={() => confirm("confirmed")}><BadgeCheck className="size-3.5" /> Confirm booking</Button>
            </div>
          ) : <p className="text-[13px] text-muted-foreground">Confirm the booking once the client accepts.</p>
        ) : (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-[13px]">
            <span className="min-w-0 truncate">{b.booking_reference ? <>Ref <b className="font-medium">{b.booking_reference}</b></> : "No reference"}{b.booked_at && <span className="text-muted-foreground"> · <RelativeTime iso={b.booked_at} /></span>}</span>
            <Menu label="Booking options" items={[
              ...(b.booking_status === "confirmed" ? [{ label: "Cancel booking", icon: Trash2, danger: true, onSelect: () => confirm("cancelled") }] : []),
              { label: "Reset booking status", icon: Undo2, onSelect: () => confirm("none") },
            ]} trigger={({ ref: r, props }) => <button ref={r} {...props} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-4" /></button>} />
          </div>
        )}

        {/* Progress */}
        {data.payments.length > 0 && (
          <div>
            <div className="mb-1.5 flex justify-between text-[12px]"><span className="text-muted-foreground">Paid</span><span className="font-medium tabular-nums">{formatMoney(paid, b.currency)} <span className="font-normal text-muted-foreground">of {formatMoney(b.total, b.currency)}</span></span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-success transition-[width] duration-700" style={{ width: `${pct}%` }} /></div>
            {Math.abs(scheduled - b.total) > 0.01 && b.total > 0 && <p className="mt-1.5 text-[11.5px] text-amber-700 dark:text-amber-400">Scheduled payments total {formatMoney(scheduled, b.currency)}, which differs from the quotation total.</p>}
          </div>
        )}

        {/* Payments */}
        <ul className="space-y-2">
          {data.payments.map((p) => {
            const overdue = p.status === "pending" && p.due_date && p.due_date < today;
            return (
              <li key={p.id} className={cn("rounded-lg border px-3 py-2.5", p.status === "cancelled" && "opacity-60")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{p.label}</p>
                    <p className={cn("text-[12px]", overdue ? "font-medium text-danger" : "text-muted-foreground")}>
                      {p.status === "paid" ? <>Paid{p.paid_at && <> · <RelativeTime iso={p.paid_at} /></>}{p.method ? ` · ${p.method}` : ""}</> : p.status === "cancelled" ? "Cancelled" : p.due_date ? `${overdue ? "Overdue · " : "Due "}${new Date(`${p.due_date}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}` : "No due date"}
                    </p>
                  </div>
                  <span className={cn("shrink-0 text-[13px] font-semibold tabular-nums", p.status === "paid" && "text-success")}>{formatMoney(p.amount, p.currency)}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {p.status === "pending" && <Button size="sm" variant="outline" className="h-7 px-2 text-[12px]" onClick={() => start(async () => { const r = await setPaymentStatus(p.id, "paid"); if (!r.ok) return void toast.error(r.error); toast.success("Marked paid"); load(); })}><Check className="size-3" /> Mark paid</Button>}
                  {p.status === "pending" && stripe && (
                    p.checkout_url
                      ? <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" onClick={() => { void navigator.clipboard.writeText(p.checkout_url!); toast.success("Payment link copied"); }}><Copy className="size-3" /> Copy pay link</Button>
                      : <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" loading={linkBusy === p.id} onClick={async () => { setLinkBusy(p.id); const r = await createPaymentLink(p.id); setLinkBusy(null); if (!r.ok) return void toast.error(r.error); void navigator.clipboard.writeText(r.url); toast.success("Stripe payment link created", { description: "Copied to your clipboard." }); load(); }}><CreditCard className="size-3" /> Stripe link</Button>
                  )}
                  <span className="ms-auto">
                    <Menu label="Payment options" items={[
                      ...(p.status !== "pending" ? [{ label: "Mark pending", icon: Undo2, onSelect: () => start(async () => { const r = await setPaymentStatus(p.id, "pending"); if (!r.ok) return void toast.error(r.error); load(); }) }] : []),
                      ...(p.status === "pending" ? [{ label: "Cancel payment", icon: Trash2, onSelect: () => start(async () => { const r = await setPaymentStatus(p.id, "cancelled"); if (!r.ok) return void toast.error(r.error); load(); }) }] : []),
                      ...(p.checkout_url ? [{ label: "Open payment page", icon: ExternalLink, onSelect: () => window.open(p.checkout_url!, "_blank", "noopener") }] : []),
                      ...(p.status !== "paid" ? [{ type: "separator" as const }, { label: "Delete", icon: Trash2, danger: true, onSelect: () => start(async () => { const r = await deletePayment(p.id); if (!r.ok) return void toast.error(r.error); load(); }) }] : []),
                    ]} trigger={({ ref: r, props }) => <button ref={r} {...props} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted"><MoreHorizontal className="size-4" /></button>} />
                  </span>
                </div>
              </li>
            );
          })}
        </ul>

        {adding ? (
          <form className="animate-fade-up space-y-2 rounded-lg border bg-muted/20 p-3" onSubmit={(e) => { e.preventDefault(); start(async () => {
            const r = await addPayment(quoteId, { label: form.label, amount: form.amount, due_date: form.due_date || null });
            if (!r.ok) return void toast.error(r.error);
            setForm({ label: "", amount: "", due_date: "" }); setAdding(false); load();
          }); }}>
            <div className="flex flex-wrap gap-1.5">{["Deposit", "Balance", "Final payment"].map((l) => <button key={l} type="button" onClick={() => setForm((f) => ({ ...f, label: l, amount: f.amount || (l === "Deposit" ? String(Math.round(b.total * 0.3)) : l === "Balance" ? String(Math.max(0, Math.round(b.total - scheduled))) : f.amount) }))} className="rounded-full border bg-card px-2.5 py-0.5 text-[12px] hover:border-foreground/30">{l}</button>)}</div>
            <Input aria-label="Payment name" placeholder="Payment name" value={form.label} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} />
            <div className="grid grid-cols-2 gap-2">
              <Input aria-label={`Amount in ${b.currency}`} type="number" min="0.01" step="0.01" placeholder={`Amount (${b.currency})`} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
              <Input aria-label="Due date" type="date" value={form.due_date} onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" size="sm" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" size="sm" loading={pending}>Add payment</Button></div>
          </form>
        ) : (
          <Button variant="outline" size="sm" className="w-full" onClick={() => setAdding(true)}><Plus className="size-3.5" /> Schedule a payment</Button>
        )}
        {!stripe && data.payments.some((p) => p.status === "pending") && (
          <Link href="/dashboard/extensions?i=stripe" className="flex items-center gap-2 text-[12px] text-muted-foreground hover:text-foreground"><BrandTile brand="stripe" size="sm" className="size-5 rounded [&_svg]:size-3" /> Connect Stripe to send payment links</Link>
        )}
      </CardContent>
    </Card>
  );
}

// ── Customer page ───────────────────────────────────────────────────

export function CustomerIntegrations({ customerId, inline, hasPhone, hasEmail }: { customerId: string; inline: InlineIntegrations; hasPhone: boolean; hasEmail: boolean }) {
  const [m, setM] = useState<MessagingView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [source, setSource] = useState("");
  const [composer, setComposer] = useState<Composer | null>(null);
  const [pending, start] = useTransition();
  const { busy, run } = useRun();
  const load = useCallback(() => { void getMessaging(customerId).then((r) => (r.ok ? setM(r.messaging) : setError(r.error))); }, [customerId]);
  useEffect(() => { load(); }, [load]);
  const a = (id: IntegrationId) => has(inline, id);
  const subject: Subject = { type: "customer", id: customerId };
  if (!inline.ready) return null;

  const consent = m && m.whatsapp_consent_at && (!m.whatsapp_opted_out_at || new Date(m.whatsapp_consent_at) > new Date(m.whatsapp_opted_out_at));
  const optedOut = m && m.whatsapp_opted_out_at && !consent;

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <p className="flex items-center gap-2 text-[14px] font-semibold tracking-tight"><ShieldCheck className="size-4 text-muted-foreground" /> Messaging &amp; integrations</p>
        <Link href="/dashboard/extensions" className="text-xs font-medium text-primary hover:underline">Marketplace</Link>
      </div>
      <div className="space-y-4 p-4 text-[13px]">
        {error ? <p className="text-muted-foreground">{error}</p> : !m ? <Skeleton /> : (
          <>
            {/* WhatsApp consent */}
            <div className="flex items-start gap-3">
              <BrandTile brand="whatsapp" size="sm" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">WhatsApp</p>
                {consent ? <p className="text-success">Opted in <span className="text-muted-foreground">· <RelativeTime iso={m.whatsapp_consent_at!} /></span></p>
                  : optedOut ? <p className="text-danger">Opted out <span className="text-muted-foreground">· <RelativeTime iso={m.whatsapp_opted_out_at!} /></span></p>
                  : <p className="text-muted-foreground">No consent recorded</p>}
                {consent && m.whatsapp_consent_source && <p className="truncate text-[12px] text-muted-foreground">“{m.whatsapp_consent_source}”</p>}
              </div>
              {consent
                ? <Button size="sm" variant="ghost" className="h-7 px-2 text-[12px]" loading={pending} onClick={() => start(async () => { const r = await withdrawWhatsAppConsent(customerId); if (!r.ok) return void toast.error(r.error); toast.success("Consent withdrawn"); load(); })}><ShieldOff className="size-3" /> Withdraw</Button>
                : <Button size="sm" variant="outline" className="h-7 px-2 text-[12px]" onClick={() => setConsentOpen(true)}>Record consent</Button>}
            </div>
            {/* Telegram link */}
            {a("telegram") && (
              <div className="flex items-start gap-3">
                <BrandTile brand="telegram" size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">Telegram</p>
                  {m.telegram_linked ? <p className="text-success">Linked {m.telegram_linked_at && <span className="text-muted-foreground">· <RelativeTime iso={m.telegram_linked_at} /></span>}</p> : <p className="text-muted-foreground">Not linked. Send them their invite link.</p>}
                </div>
                {!m.telegram_linked && <Button size="sm" variant="outline" className="h-7 px-2 text-[12px]" onClick={async () => { const r = await telegramInvite(customerId); if (!r.ok) return void toast.error(r.error); void navigator.clipboard.writeText(r.url); toast.success("Invite link copied", { description: "Send it to the customer. Opening it and pressing Start links their Telegram." }); }}><Link2 className="size-3" /> Invite link</Button>}
              </div>
            )}
          </>
        )}

        {(a("whatsapp-business") || a("telegram") || a("gmail") || a("microsoft-outlook") || a("google-sheets")) && (
          <div className="space-y-2 border-t pt-3">
            {a("whatsapp-business") && <ActionButton brand="whatsapp" label={hasPhone ? "Send WhatsApp template" : "WhatsApp (no phone number)"} onClick={() => setComposer({ kind: "whatsapp" })} />}
            {a("telegram") && <ActionButton brand="telegram" label="Send on Telegram" onClick={() => setComposer({ kind: "telegram" })} />}
            {a("gmail") && <ActionButton brand="gmail" label={hasEmail ? "Email with Gmail" : "Gmail (no email address)"} onClick={() => setComposer({ kind: "email", provider: "gmail" })} />}
            {a("microsoft-outlook") && <ActionButton brand="outlook" label="Email with Outlook" onClick={() => setComposer({ kind: "email", provider: "microsoft-outlook" })} />}
            {a("google-sheets") && <ActionButton brand="google-sheets" label="Add to Google Sheets" loading={busy === "sheet"} onClick={() => run("sheet", "append_sheet_row", subject, {}, "Added to Google Sheets")} />}
          </div>
        )}
        {inline.available.length === 0 && <p className="text-[12.5px] text-muted-foreground">Connect WhatsApp Business, Telegram or Gmail in the <Link href="/dashboard/extensions" className="text-primary hover:underline">Marketplace</Link> to message customers from here.</p>}
      </div>

      <Dialog open={consentOpen} onClose={() => setConsentOpen(false)} title="Record WhatsApp consent" description="WhatsApp requires customers to opt in before businesses message them."
        footer={<><Button variant="ghost" size="sm" onClick={() => setConsentOpen(false)}>Cancel</Button><Button size="sm" loading={pending} onClick={() => start(async () => {
          const r = await recordWhatsAppConsent(customerId, { source });
          if (!r.ok) return void toast.error(r.error);
          toast.success("Consent recorded"); setConsentOpen(false); setSource(""); load();
        })}>Record consent</Button></>}>
        <div className="space-y-3">
          <p className="text-[13px] text-muted-foreground">Only record consent the customer actually gave, for example by ticking a box on your booking form or asking you in writing. We store when and how, and they can opt out at any time by replying STOP.</p>
          {optedOut && <p className="rounded-md bg-danger/5 px-3 py-2 text-[12.5px] text-danger">This customer opted out. Only record new consent if they asked to receive messages again.</p>}
          <div><label htmlFor="consent-src" className="mb-1.5 block text-[13px] font-medium">How did they agree?</label><Input id="consent-src" value={source} maxLength={200} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Ticked “WhatsApp updates” on our booking form" /></div>
        </div>
      </Dialog>
      <ComposeDialog composer={composer} subject={subject} inline={inline} onClose={() => setComposer(null)} defaults={{ subject: "A message from {agency.name}", body: "Hi {customer.first_name},\n\n\n{agency.name}" }} />
    </div>
  );
}

