"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, Monitor, RotateCcw, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChoiceChips, MultiChips, Segmented } from "@/components/ui/choice";
import { PublicQuoteView } from "@/components/quote/public-quote-view";
import { SafeImage } from "@/components/safe-image";
import { EXTRA_SERVICES, PACKAGE_TYPES, type PackageType, type ServiceKey } from "@/lib/trip-profile";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { IMG, demoQuote } from "./demo/demo-data";
import { Stage } from "./demo/stage";

const DESTINATIONS = [
  { key: "thailand", name: "Bangkok, Thailand", short: "Thailand", img: IMG.bangkok },
  { key: "bali", name: "Ubud, Bali", short: "Bali", img: IMG.bali },
  { key: "dubai", name: "Dubai, UAE", short: "Dubai", img: IMG.dubai },
  { key: "paris", name: "Paris, France", short: "Paris", img: IMG.paris },
] as const;
const TRAVELERS = { solo: [1, 0], couple: [2, 0], family: [2, 2], group: [6, 0] } as const;
const PKG_FOR: Record<keyof typeof TRAVELERS, PackageType> = { solo: "city_break", couple: "honeymoon", family: "family", group: "adventure" };

/**
 * Try-it-yourself sandbox. Runs entirely in the browser with the product's own
 * quotation generator and pricing engine. Nothing is saved, sent or tracked.
 */
export function Sandbox() {
  const [dest, setDest] = useState<(typeof DESTINATIONS)[number]["key"]>("thailand");
  const [nights, setNights] = useState("7");
  const [who, setWho] = useState<keyof typeof TRAVELERS>("couple");
  const [services, setServices] = useState<ServiceKey[]>(["flights"]);
  const [price, setPrice] = useState("3200");
  const [generated, setGenerated] = useState(false);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const d = DESTINATIONS.find((x) => x.key === dest)!;
  const [adults, children] = TRAVELERS[who];
  const priceNum = Math.max(0, Math.min(1_000_000, Number(price) || 0));

  const quote = useMemo(() => demoQuote({
    destination: d.name, cover: d.img, nights: Number(nights), adults, children,
    package_type: PKG_FOR[who], hotel_class: "4", hotel_name: "", meal_plan: "BB", transfer: "round_trip", services,
    cost: 0, markup: 0, price: priceNum, status: "sent", days: 3,
    title: `${PACKAGE_TYPES[PKG_FOR[who]].title.replace("{dest}", d.short)}`,
  }).quote, [d, nights, adults, children, who, services, priceNum]);

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
      <div className="rounded-2xl border bg-card p-5">
        <p className="text-sm font-semibold">1 · Destination</p>
        <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Destination">
          {DESTINATIONS.map((x) => (
            <button key={x.key} type="button" role="radio" aria-checked={dest === x.key} onClick={() => { setDest(x.key); setGenerated(false); }} className={cn("group relative h-20 overflow-hidden rounded-lg text-start ring-offset-2 ring-offset-card transition", dest === x.key ? "ring-2 ring-primary" : "opacity-85 hover:opacity-100")}>
              <SafeImage src={x.img.replace("w=1600", "w=400")} alt="" className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
              <span className="absolute bottom-2 left-2.5 text-[13px] font-semibold text-white">{x.short}</span>
            </button>
          ))}
        </div>
        <p className="mt-5 text-sm font-semibold">2 · Duration</p>
        <ChoiceChips className="mt-2" size="sm" label="Duration" value={nights} onChange={(v) => { if (v) { setNights(v); setGenerated(false); } }} options={["3", "5", "7", "10", "14"].map((n) => ({ value: n, label: `${n} nights` }))} />
        <p className="mt-5 text-sm font-semibold">3 · Travelers</p>
        <ChoiceChips className="mt-2" size="sm" label="Travelers" value={who} onChange={(v) => { if (v) { setWho(v); setGenerated(false); } }} options={[{ value: "solo", label: "Solo" }, { value: "couple", label: "Couple" }, { value: "family", label: "Family" }, { value: "group", label: "Group" }]} />
        <p className="mt-5 text-sm font-semibold">4 · Also included</p>
        <div className="mt-2"><MultiChips label="Services" value={services} onChange={(v) => { setServices(v); setGenerated(false); }} options={(Object.keys(EXTRA_SERVICES) as ServiceKey[]).slice(0, 4).map((k) => ({ value: k, label: EXTRA_SERVICES[k] }))} /></div>
        <label className="mt-5 block text-sm font-semibold" htmlFor="sandbox-price">5 · Package price (USD)</label>
        <input id="sandbox-price" type="number" min="0" inputMode="decimal" value={price} onChange={(e) => { setPrice(e.target.value); setGenerated(false); }} className="mt-2 h-10 w-full rounded-md border border-input bg-card px-3 text-sm tabular-nums outline-none focus:border-primary focus:ring-3 focus:ring-primary/15" />
        <Button className="mt-5 w-full" size="lg" onClick={() => setGenerated(true)}><Sparkles className="size-4" /> {generated ? "Quotation generated" : "Generate quotation"}</Button>
        <p className="mt-3 flex items-start gap-1.5 text-[11.5px] text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" /> Runs in your browser with sample data. Nothing is saved, sent or tracked.</p>
      </div>

      <div className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">{generated ? <>What <b className="font-medium text-foreground">your customer</b> receives — {formatMoney(quote.quote.total, "USD")} total</> : "Your quotation preview appears here."}</p>
          {generated && <Segmented label="Device" value={device} onChange={setDevice} options={[{ value: "desktop", label: "Desktop", icon: Monitor }, { value: "mobile", label: "Mobile", icon: Smartphone }]} />}
        </div>
        <div className={cn("relative overflow-hidden rounded-2xl border bg-muted/40 transition-all", !generated && "grid min-h-[420px] place-items-center")}>
          {!generated ? (
            <div className="px-6 text-center">
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary-soft text-primary"><Sparkles className="size-5" /></span>
              <p className="mt-4 font-medium">Make your selections, then generate.</p>
              <p className="mt-1 text-sm text-muted-foreground">You&apos;ll see the real customer page — itinerary, inclusions and price.</p>
            </div>
          ) : device === "desktop" ? (
            <div className="animate-fade-up">
              <Stage width={1200} height={760} label={`Generated sample quotation for ${d.name}`}>
                <div className="h-full overflow-hidden bg-white"><PublicQuoteView data={quote} token="demo" embedded demo /></div>
              </Stage>
            </div>
          ) : (
            <div className="flex animate-fade-up justify-center py-6">
              <div className="w-[300px] overflow-hidden rounded-[36px] border-[6px] border-foreground/90 bg-white shadow-xl">
                <Stage width={390} height={760} label={`Generated sample quotation for ${d.name}, mobile`}>
                  <div className="h-full overflow-hidden"><PublicQuoteView data={quote} token="demo" embedded demo /></div>
                </Stage>
              </div>
            </div>
          )}
          {generated && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-muted/90 to-transparent" />}
        </div>
        {generated && (
          <div className="mt-4 flex animate-fade-up flex-col items-start justify-between gap-3 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center">
            <div>
              <p className="font-semibold">Like it? Make it yours.</p>
              <p className="text-sm text-muted-foreground">Create a free account to save, brand and send real quotations to your clients.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setGenerated(false)}><RotateCcw className="size-4" /> Start over</Button>
              <Button asChild><Link href="/signup">Create free account <ArrowRight className="size-4" /></Link></Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
