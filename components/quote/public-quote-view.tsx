import { BedDouble, CalendarDays, Car, Check, Globe, Mail, MapPin, Phone, Sparkles, Users, UtensilsCrossed, X } from "lucide-react";
import { readTripProfile } from "@/lib/trip-profile";
import { publicDetails } from "@/lib/service-details";
import type { PublicQuote } from "@/lib/types";
import { getDictionary, dirFor, t } from "@/lib/i18n";
import { formatDate, formatMoney, nightsBetween } from "@/lib/currency";
import { CATEGORIES, CATEGORY_ORDER } from "@/lib/quote-config";
import { SafeImage } from "@/components/safe-image";
import { QuoteResponse, ViewTracker } from "./quote-response";
import { cn, safeUrl, whatsappNumber } from "@/lib/utils";

const CAT_KEY: Record<string, "flights" | "hotels" | "transfers" | "activities" | "insurance" | "extras" | "other"> = {
  flight: "flights", hotel: "hotels", transfer: "transfers", activity: "activities", insurance: "insurance", service: "extras", other: "other",
};

/**
 * `embedded`: rendered inside another page (editor preview, marketing demo) — no full-height layout or banners.
 * `demo`: fictional data on the marketing site — never tracks views or calls the API.
 */
export function PublicQuoteView({ data, token, embedded = false, demo = false }: { data: PublicQuote; token: string; embedded?: boolean; demo?: boolean }) {
  const { quote: q, agency: a, items, days, customer } = data;
  const profile = readTripProfile(q.trip_profile);
  const lang = a.quote_language ?? "en";
  const d = getDictionary(lang);
  const dir = dirFor(lang);
  const brand = a.brand_color;
  const tpl = a.quote_template;
  const nights = nightsBetween(q.start_date, q.end_date);
  const travelers = (q.adults || 0) + (q.children || 0);
  const perTraveler = travelers ? q.total / travelers : q.total;
  const money = (v: number) => formatMoney(v, q.currency, lang);
  const showPdf = a.plan !== "free";
  const whiteLabel = a.plan === "business";
  const wa = whatsappNumber(a.whatsapp || a.phone);

  const grouped = CATEGORY_ORDER.map((c) => ({ c, list: items.filter((i) => i.category === c) })).filter((g) => g.list.length);
  const dateRange = q.start_date ? `${formatDate(q.start_date, lang)}${q.end_date ? ` – ${formatDate(q.end_date, lang)}` : ""}` : null;
  const serif = tpl === "editorial" ? "font-display" : "";

  const highlights = [
    profile.package_type && { icon: Sparkles, label: d.trip.package[profile.package_type] },
    profile.hotel_class && { icon: BedDouble, label: d.trip.hotel[profile.hotel_class] },
    profile.meal_plan && profile.meal_plan !== "RO" && { icon: UtensilsCrossed, label: d.meal[profile.meal_plan] ?? profile.meal_plan },
    profile.transfer && profile.transfer !== "none" && { icon: Car, label: `${d.trip.transfer[profile.transfer]}${profile.transfer_type ? ` · ${d.trip.transferType[profile.transfer_type]}` : ""}` },
    profile.rooms && { icon: Users, label: profile.rooms },
  ].filter(Boolean) as { icon: typeof Sparkles; label: string }[];
  const canRespond = q.status === "sent" || q.status === "viewed" || q.status === "draft";

  return (
    <div className="@container">
    <div dir={dir} lang={lang} className={cn("bg-[#f7f8fb] text-[#0b1b33] dark:bg-[#f7f8fb]", !embedded && "min-h-dvh pb-20 @5xl:pb-0")} style={{ ["--brand" as string]: brand, ["--border" as string]: "#e6e9f0", ["--muted" as string]: "#f4f6fa" }}>
      {!data.is_preview && !demo && <ViewTracker token={token} />}
      {data.is_preview && !embedded && <div className="no-print bg-amber-100 px-4 py-2 text-center text-xs text-amber-900">{d.previewBanner}</div>}

      {/* Agency bar */}
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-center gap-3">
            {a.logo_url && a.plan !== "free" ? (
              <SafeImage src={a.logo_url} alt={a.name} className="h-10 w-auto max-w-[160px] object-contain" fallbackClassName="size-10 rounded" />
            ) : (
              <span className="grid size-10 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: brand }}>{a.name.slice(0, 2).toUpperCase()}</span>
            )}
            <div>
              <p className="font-semibold leading-tight">{a.name}</p>
              {a.website && <p className="text-xs text-slate-500">{a.website.replace(/^https?:\/\//, "")}</p>}
            </div>
          </div>
          <div className="no-print hidden items-center gap-2 @2xl:flex">
            {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(`${q.reference} — ${q.title}`)}`} target="_blank" rel="noreferrer" className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">{d.contactWhatsApp}</a>}
            {a.email && <a href={`mailto:${a.email}?subject=${encodeURIComponent(`${q.reference} — ${q.title}`)}`} className="rounded-md border px-3 py-1.5 text-sm hover:bg-slate-50">{d.contactEmail}</a>}
          </div>
        </div>
      </header>

      {/* Hero — varies per template */}
      {tpl === "minimal" ? (
        <section className="mx-auto max-w-5xl px-5 pt-12">
          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{d.proposal} · {q.reference}</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight @2xl:text-5xl">{q.title}</h1>
          {customer && <p className="mt-3 text-slate-600">{d.preparedFor} {customer.full_name}</p>}
          {q.cover_image_url && <SafeImage src={q.cover_image_url} alt={q.destination} className="mt-8 aspect-[21/9] w-full rounded-2xl" />}
        </section>
      ) : (
        <section className="relative">
          <div className={cn("relative overflow-hidden", tpl === "editorial" ? "mx-auto mt-6 max-w-5xl rounded-3xl px-0 @2xl:px-5" : "")}>
            <div className={cn("relative", tpl === "editorial" ? "overflow-hidden rounded-3xl" : "")}>
              {q.cover_image_url ? (
                <SafeImage src={q.cover_image_url} alt={q.destination} className="h-[380px] w-full @2xl:h-[460px]" />
              ) : (
                <div className="h-[300px] w-full" style={{ background: `linear-gradient(135deg, ${brand}, ${a.accent_color})` }} />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
              <div className="absolute inset-x-0 bottom-0">
                <div className="mx-auto max-w-5xl px-5 pb-10 text-white @2xl:px-8">
                  {customer && <p className="text-xs uppercase tracking-[0.22em] opacity-85">{d.preparedFor} {customer.full_name}</p>}
                  <h1 className={cn("mt-2 text-4xl leading-tight @2xl:text-6xl", serif || "font-semibold tracking-tight")}>{q.title}</h1>
                  {q.destination && <p className="mt-3 flex items-center gap-2 opacity-90"><MapPin className="size-4" /> {q.destination}</p>}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      <main id="main-content" tabIndex={-1} className="mx-auto grid max-w-5xl gap-8 px-5 py-10 @5xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-10">
          {/* Key facts */}
          <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
            {[
              { icon: CalendarDays, label: d.dates, value: dateRange ?? "—" },
              { icon: CalendarDays, label: d.detail.nights ?? "Nights", value: nights ? t(d.nights, { n: nights }) : "—" },
              { icon: Users, label: d.travelers, value: [q.adults ? t(d.adults, { n: q.adults }) : null, q.children ? t(d.children, { n: q.children }) : null].filter(Boolean).join(", ") || "—" },
              { icon: Check, label: d.reference, value: q.reference },
            ].map((f, i) => (
              <div key={i} className="rounded-xl border bg-white p-4">
                <f.icon className="size-4" style={{ color: brand }} />
                <p className="mt-2 text-[11px] uppercase tracking-wider text-slate-500">{f.label}</p>
                <p className="mt-0.5 text-sm font-medium">{f.value}</p>
              </div>
            ))}
          </div>

          {highlights.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={d.trip.highlights}>
              {highlights.map((h) => (
                <li key={h.label} className="inline-flex items-center gap-1.5 rounded-full border bg-white px-3 py-1.5 text-[13px] font-medium text-slate-700">
                  <h.icon className="size-3.5" style={{ color: brand }} /> {h.label}
                </li>
              ))}
            </ul>
          )}

          {q.intro && <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{q.intro}</p>}

          {/* Itinerary */}
          {days.length > 0 && (
            <section>
              <h2 className={cn("mb-6 text-2xl", serif || "font-semibold tracking-tight")}>{d.yourJourney}</h2>
              <ol className="relative space-y-6 border-s-2 ps-6" style={{ borderColor: `${brand}33` }}>
                {days.map((day, i) => (
                  <li key={i} className="avoid-break relative">
                    <span className="absolute -start-[33px] top-1 grid size-4 place-items-center rounded-full ring-4 ring-[#f7f8fb]" style={{ background: brand }} />
                    <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: brand }}>
                      {t(d.day, { n: i + 1 })}
                      {q.start_date && ` · ${formatDate(new Date(new Date(q.start_date + "T00:00:00").getTime() + i * 86_400_000), lang, { weekday: "short", day: "numeric", month: "short" })}`}
                    </p>
                    <h3 className="mt-1 text-lg font-semibold">{day.title}</h3>
                    {day.location && <p className="flex items-center gap-1 text-sm text-slate-500"><MapPin className="size-3.5" /> {day.location}</p>}
                    <div className={cn("mt-3 overflow-hidden rounded-xl border bg-white", day.image_url && "@2xl:grid @2xl:grid-cols-[220px_1fr]")}>
                      {day.image_url && <SafeImage src={day.image_url} alt={day.title} className="h-44 w-full @2xl:h-full" />}
                      <div className="space-y-3 p-4 text-sm">
                        {day.description && <p className="whitespace-pre-line leading-relaxed text-slate-700">{day.description}</p>}
                        {day.activities?.length > 0 && (
                          <ul className="space-y-1">{day.activities.map((act, j) => <li key={j} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0" style={{ color: brand }} />{act}</li>)}</ul>
                        )}
                        {(day.accommodation || day.transport) && (
                          <div className="flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-slate-500">
                            {day.accommodation && <span><b className="font-medium text-slate-700">{d.accommodation}:</b> {day.accommodation}</span>}
                            {day.transport && <span><b className="font-medium text-slate-700">{d.transport}:</b> {day.transport}</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Services */}
          {grouped.length > 0 && (
            <section className="print-break">
              <h2 className={cn("mb-6 text-2xl", serif || "font-semibold tracking-tight")}>{d.services}</h2>
              <div className="space-y-6">
                {grouped.map((g) => {
                  const Icon = CATEGORIES[g.c].icon;
                  return (
                    <div key={g.c}>
                      <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600"><Icon className="size-3.5" /> {d[CAT_KEY[g.c]!]}</p>
                      <div className="space-y-3">
                        {g.list.map((it, i) => (
                          <div key={i} className="avoid-break flex gap-4 overflow-hidden rounded-xl border bg-white p-4">
                            {it.image_url && <SafeImage src={it.image_url} alt={it.title} className="hidden h-24 w-32 shrink-0 rounded-lg @2xl:block" />}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-3">
                                <p className="font-semibold">{it.title}</p>
                                {it.line_total !== null && <p className="shrink-0 text-sm font-medium tabular-nums">{money(it.line_total)}</p>}
                              </div>
                              {it.description && <p className="mt-1 text-sm text-slate-600">{it.description}</p>}
                              {Object.keys(publicDetails(it.details)).length > 0 && (
                                <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                                  {Object.entries(publicDetails(it.details)).map(([k, v]) => (
                                    <div key={k} className="flex gap-1"><dt className="text-slate-500">{d.detail[k] ?? k}:</dt><dd className="font-medium">{k === "meal_plan" ? d.meal[v] ?? v : v}</dd></div>
                                  ))}
                                </dl>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Inclusions */}
          {(q.included.length > 0 || q.excluded.length > 0) && (
            <section className="avoid-break grid gap-4 @2xl:grid-cols-2">
              {q.included.length > 0 && (
                <div className="rounded-xl border bg-white p-5">
                  <h3 className="mb-3 font-semibold">{d.included}</h3>
                  <ul className="space-y-2 text-sm">{q.included.map((x, i) => <li key={i} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{x}</li>)}</ul>
                </div>
              )}
              {q.excluded.length > 0 && (
                <div className="rounded-xl border bg-white p-5">
                  <h3 className="mb-3 font-semibold">{d.notIncluded}</h3>
                  <ul className="space-y-2 text-sm">{q.excluded.map((x, i) => <li key={i} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-rose-500" />{x}</li>)}</ul>
                </div>
              )}
            </section>
          )}

          {/* Terms */}
          <section className="space-y-5 text-sm">
            {q.notes_customer && <Block title={d.notes} body={q.notes_customer} />}
            {q.payment_terms && <Block title={d.paymentTerms} body={q.payment_terms} />}
            {q.cancellation_policy && <Block title={d.cancellationPolicy} body={q.cancellation_policy} />}
            {q.terms && <Block title={d.terms} body={q.terms} />}
          </section>
        </div>

        {/* Price & actions */}
        <aside className="space-y-4 @5xl:sticky @5xl:top-6 @5xl:self-start">
          <div className="avoid-break overflow-hidden rounded-2xl border bg-white shadow-sm">
            <div className="h-1.5" style={{ background: brand }} />
            <div className="p-6">
              <p className="text-xs uppercase tracking-wider text-slate-500">{d.priceSummary}</p>
              {(q.discount_amount > 0 || q.tax_amount > 0) && (
                <dl className="mt-4 space-y-1.5 text-sm">
                  <div className="flex justify-between"><dt className="text-slate-500">{d.subtotal}</dt><dd className="tabular-nums">{money(q.subtotal)}</dd></div>
                  {q.discount_amount > 0 && <div className="flex justify-between text-emerald-700"><dt>{d.discount}</dt><dd className="tabular-nums">−{money(q.discount_amount)}</dd></div>}
                  {q.tax_amount > 0 && <div className="flex justify-between"><dt className="text-slate-500">{t(d.tax, { rate: q.tax_rate })}</dt><dd className="tabular-nums">{money(q.tax_amount)}</dd></div>}
                </dl>
              )}
              <p className="mt-4 text-sm text-slate-500">{d.totalPrice}</p>
              <p className="text-3xl font-semibold tracking-tight tabular-nums">{money(q.total)}</p>
              {travelers > 1 && <p className="mt-1 text-sm text-slate-500">{t(d.perTraveler, { amount: money(perTraveler) })}</p>}
              {q.valid_until && <p className="mt-3 text-xs text-slate-500">{t(d.validUntil, { date: formatDate(q.valid_until, lang) })}</p>}
              <div id="respond" className="no-print mt-6 scroll-mt-6">
                <QuoteResponse token={token} status={q.status} brand={brand} agencyName={a.name} lang={lang} showPdf={showPdf} disabled={data.is_preview} />
              </div>
            </div>
          </div>

          <div className="avoid-break rounded-2xl border bg-white p-5 text-sm">
            <p className="font-semibold">{a.name}</p>
            <div className="mt-3 space-y-2 text-slate-600">
              {a.phone && <a href={`tel:${a.phone.replace(/\s/g, "")}`} className="flex items-center gap-2 hover:underline"><Phone className="size-4" /> {a.phone}</a>}
              {a.email && <a href={`mailto:${a.email}`} className="flex items-center gap-2 hover:underline"><Mail className="size-4" /> {a.email}</a>}
              {safeUrl(a.website) && <a href={safeUrl(a.website)!} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:underline"><Globe className="size-4" /> {a.website!.replace(/^https?:\/\//, "")}</a>}
              {a.address && <p className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0" /> {a.address}</p>}
            </div>
            {wa && (
              <a href={`https://wa.me/${wa}?text=${encodeURIComponent(`${q.reference} — ${q.title}`)}`} target="_blank" rel="noreferrer" className="no-print mt-4 flex items-center justify-center gap-2 rounded-lg bg-[#25D366] py-2.5 font-semibold text-[#06301a] hover:opacity-90">
                {d.contactWhatsApp}
              </a>
            )}
            {Object.entries(a.social ?? {}).filter(([, v]) => safeUrl(v)).length > 0 && (
              <div className="no-print mt-4 flex flex-wrap gap-3 text-xs">
                {Object.entries(a.social).filter(([, v]) => safeUrl(v)).map(([k, v]) => (
                  <a key={k} href={safeUrl(v)!} target="_blank" rel="noreferrer" className="capitalize text-slate-500 hover:text-slate-900">{k}</a>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>

      {!whiteLabel && (
        <footer className="pb-10 text-center text-xs text-slate-400">
          <a href="/" className="hover:text-slate-600">{d.poweredBy}</a>
        </footer>
      )}

      {/* Mobile: price + primary action always in reach */}
      {!embedded && canRespond && !data.is_preview && (
        <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t bg-white/95 px-4 py-3 backdrop-blur @5xl:hidden">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">{d.totalPrice}</p>
              <p className="truncate text-lg font-semibold tabular-nums">{money(q.total)}</p>
            </div>
            <a href="#respond" className="shrink-0 rounded-lg px-5 py-2.5 text-sm font-semibold text-white" style={{ background: brand }}>{d.reviewAndRespond}</a>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

function Block({ title, body }: { title: string; body: string }) {
  return (
    <div className="avoid-break">
      <h3 className="mb-1.5 font-semibold">{title}</h3>
      <p className="whitespace-pre-line leading-relaxed text-slate-600">{body}</p>
    </div>
  );
}
