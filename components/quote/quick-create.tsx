"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { takeHomeHandoff } from "@/lib/home/handoff";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, CalendarDays, ClipboardPaste, FlaskConical, Lock, Settings2, Sparkles, Users, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { ChoiceChips, ChoiceTiles, MultiChips, Section, Segmented, Stepper, SubLabel } from "@/components/ui/choice";
import { SmartPaste, type SmartPasteResult } from "./smart-paste";
import {
  DURATION_PRESETS, EXTRA_SERVICES, HOTEL_CLASSES, MEAL_PLAN_LABELS, PACKAGE_ORDER, PACKAGE_TYPES, TRANSFER_DIRECTIONS, TRANSFER_TYPES, TRAVELER_PRESETS,
  addDays, buildQuickQuote, suggestRooms, travelerTypeFor,
  type HotelClass, type MealPlan, type PackageType, type ServiceKey, type TransferDirection, type TransferType, type TravelerType,
} from "@/lib/trip-profile";
import { calculateQuote, priceFromMarkup } from "@/lib/pricing";
import { CURRENCIES, formatDate, formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { GenerateQuotation, type GenerateSource } from "./generate-quotation";
import type { QuoteInput } from "@/lib/validation";
import type { PublicQuote } from "@/lib/types";
import { round2 } from "@/lib/pricing";
import { tourEvent } from "@/lib/onboarding/events";
import { InfoTip } from "@/components/onboarding/info-tip";
import dynamic from "next/dynamic";
// Practice mode only: loaded on demand (it carries the customer-page renderer).
const PracticeResult = dynamic(() => import("@/components/onboarding/practice-result").then((m) => m.PracticeResult), { ssr: false });

export interface QuickCreateProps {
  customers: { id: string; full_name: string; email: string | null; phone: string | null }[];
  initialCustomerId: string | null;
  destinations: string[];
  agency: { default_currency: string; default_markup: number; default_tax_rate: number; default_terms: string | null; default_payment_terms: string | null; default_cancellation_policy: string | null; min_margin: number; default_show_item_prices: boolean };
  validUntil: string;
  /** Practice mode: sample data, nothing is saved, no customer is created, nothing is sent. */
  practice?: { agency: PublicQuote["agency"] };
}

/** Clearly labelled sample data for practice mode. */
const SAMPLE = {
  destination: "Santorini, Greece", nights: 7, adults: 2, children: 0, travelerType: "couple" as TravelerType, packageType: "honeymoon" as PackageType,
  hotelClass: "5" as HotelClass, hotelName: "Sample Cliffside Suites", mealPlan: "BB" as MealPlan, services: ["flights", "excursions"] as ServiceKey[],
  price: "4800", cost: "3900", customer: "Sample customer (practice)",
};


export function QuickCreate({ customers, initialCustomerId, destinations, agency, validUntil, practice }: QuickCreateProps) {
  const S = practice ? SAMPLE : null;
  const [practiceData, setPracticeData] = useState<PublicQuote | null>(null);
  const router = useRouter();
  const [genSource, setGenSource] = useState<GenerateSource | null>(null);
  const saving = genSource !== null;
  const submitted = useRef(false);
  const [showPaste, setShowPaste] = useState(!practice);
  // Text handed over from the Home command center (a pasted offer or a typed trip description) pre-fills Smart Paste.
  const [handoffText, setHandoffText] = useState<string | null>(null);
  useEffect(() => {
    if (practice) return;
    const h = takeHomeHandoff("smart_paste");
    if (h?.text.trim()) { setHandoffText(h.text); setShowPaste(true); }
  }, [practice]);

  // Customer
  const [customerId, setCustomerId] = useState<string | null>(initialCustomerId);
  const [newCustomer, setNewCustomer] = useState({ full_name: S?.customer ?? "", email: "", phone: "" });

  // Trip
  const [destination, setDestination] = useState(S?.destination ?? "");
  const [startDate, setStartDate] = useState("");
  const [nights, setNights] = useState(S?.nights ?? 7);
  const [customNights, setCustomNights] = useState(false);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [travelerType, setTravelerType] = useState<TravelerType>("couple");
  const [packageType, setPackageType] = useState<PackageType | null>(S?.packageType ?? null);
  const [hotelClass, setHotelClass] = useState<HotelClass | null>(S?.hotelClass ?? "4");
  const [hotelName, setHotelName] = useState(S?.hotelName ?? "");
  const [roomType, setRoomType] = useState("");
  const [mealPlan, setMealPlan] = useState<MealPlan | null>("BB");
  const [transfer, setTransfer] = useState<TransferDirection>("round_trip");
  const [transferType, setTransferType] = useState<TransferType>("private");
  const [services, setServices] = useState<ServiceKey[]>(S?.services ?? []);
  const [title, setTitle] = useState("");

  // Pricing
  const [currency, setCurrency] = useState(agency.default_currency);
  const [price, setPrice] = useState(S?.price ?? "");
  const [cost, setCost] = useState(S?.cost ?? "");
  // Practice: a sample arrival date about two months out (set after mount so server and client agree).
  useEffect(() => { if (practice) setStartDate(addDays(new Date().toISOString().slice(0, 10), 60)); }, [practice]);
  const [basis, setBasis] = useState<"total" | "per_person">("total");

  // From Smart Paste
  const [flights, setFlights] = useState<{ flight_number: string; route?: string; departure?: string }[]>([]);
  const [supplierRef, setSupplierRef] = useState("");

  const selectedCustomer = customers.find((c) => c.id === customerId);
  const firstName = (selectedCustomer?.full_name ?? newCustomer.full_name).trim().split(/\s+/)[0] ?? "";
  const endDate = startDate ? addDays(startDate, nights) : "";
  const rooms = suggestRooms(adults, children);
  const priceNum = Number(price) || 0;
  const costNum = Number(cost) || 0;

  const generated = useMemo(
    () => buildQuickQuote({
      destination, start_date: startDate || null, nights, adults, children, package_type: packageType, hotel_class: hotelClass,
      hotel_name: hotelName, room_type: roomType, meal_plan: mealPlan, transfer, transfer_type: transferType, services,
      price: priceNum > 0 ? priceNum : null, price_basis: basis, cost: costNum > 0 ? costNum : null, customer_first_name: firstName, title,
    }),
    [destination, startDate, nights, adults, children, packageType, hotelClass, hotelName, roomType, mealPlan, transfer, transferType, services, priceNum, basis, costNum, firstName, title],
  );

  const totals = calculateQuote({ items: generated.items, discount_type: "amount", discount_value: 0, tax_rate: agency.default_tax_rate, adults, children });

  function pickTravelers(t: TravelerType | null) {
    if (!t) return;
    setTravelerType(t);
    if (t !== "custom") {
      setAdults(TRAVELER_PRESETS[t].adults);
      setChildren(TRAVELER_PRESETS[t].children);
    }
  }
  const setCounts = (a: number, c: number) => {
    setAdults(a);
    setChildren(c);
    setTravelerType(travelerTypeFor(a, c));
  };

  function applyPaste(r: SmartPasteResult) {
    const p = r.parsed;
    const on = (k: keyof typeof p) => r.accepted.has(k);
    if (on("destination") && p.destination) setDestination(p.destination.value);
    if (on("start_date") && p.start_date) setStartDate(p.start_date.value);
    if (on("nights") && p.nights) {
      setNights(p.nights.value);
      setCustomNights(!(DURATION_PRESETS as readonly number[]).includes(p.nights.value));
    }
    const a = on("adults") && p.adults ? p.adults.value : adults;
    const c = on("children") && p.children ? p.children.value : children;
    setCounts(a, c);
    if (on("hotel_class") && p.hotel_class) setHotelClass(p.hotel_class.value);
    if (on("hotel_name") && p.hotel_name) setHotelName(p.hotel_name.value);
    if (on("room_type") && p.room_type) setRoomType(p.room_type.value);
    if (on("meal_plan") && p.meal_plan) setMealPlan(p.meal_plan.value);
    if (on("transfer") && p.transfer) setTransfer(p.transfer.value);
    if (on("transfer_type") && p.transfer_type) setTransferType(p.transfer_type.value);
    if (on("confirmation") && p.confirmation) setSupplierRef(p.confirmation.value);
    if (on("flights") && p.flights.length) {
      setFlights(p.flights);
      setServices((s) => (s.includes("flights") ? s : [...s, "flights"]));
    }
    if (on("amount") && p.amount) {
      const amt = p.amount.value;
      if (amt.currency && CURRENCIES.some((x) => x.code === amt.currency)) setCurrency(amt.currency);
      setBasis(r.amountPerPerson ? "per_person" : "total");
      if (r.amountUse === "cost") setCost(String(amt.value));
      else setPrice(String(amt.value));
    }
    setShowPaste(false);
    toast.success("Details applied — review the selections below.");
  }

  /** Customer-safe view of the practice quotation — same shape as the real customer page uses. Never saved. */
  function practicePreview(): PublicQuote {
    const t = calculateQuote({ items: generated.items, discount_type: "amount", discount_value: 0, tax_rate: agency.default_tax_rate, adults, children });
    return {
      is_preview: true,
      quote: {
        reference: "PRACTICE", title: generated.title, destination: generated.destination, start_date: generated.start_date, end_date: generated.end_date, adults, children, currency, status: "draft",
        cover_image_url: null, intro: generated.intro, included: generated.included, excluded: generated.excluded,
        cancellation_policy: agency.default_cancellation_policy, payment_terms: agency.default_payment_terms, terms: agency.default_terms, notes_customer: null,
        show_item_prices: agency.default_show_item_prices, valid_until: validUntil, subtotal: t.subtotal, discount_amount: t.discount_amount, tax_rate: agency.default_tax_rate,
        tax_amount: t.tax_amount, total: t.total, responded_at: null, created_at: "", trip_profile: generated.trip_profile,
      },
      customer: { full_name: newCustomer.full_name.trim() || SAMPLE.customer },
      agency: practice!.agency,
      items: generated.items.map((i) => ({ category: i.category, title: i.title, description: i.description || null, details: i.details, image_url: null, quantity: i.quantity, line_total: agency.default_show_item_prices ? round2(i.quantity * i.unit_price) : null })),
      days: generated.days.map((d) => ({ title: d.title, location: d.location || null, description: d.description || null, image_url: null, accommodation: d.accommodation || null, transport: d.transport || null, activities: d.activities })),
    };
  }

  function create() {
    if (saving || submitted.current) return; // ignore double clicks
    if (!destination.trim()) return toast.error("Add a destination first.");
    if (adults + children < 1) return toast.error("Add at least one traveler.");
    if (!customerId && !newCustomer.full_name.trim() && (newCustomer.email || newCustomer.phone)) return toast.error("Add the customer's name.");

    if (practice) {
      setPracticeData(practicePreview());
      tourEvent("practice-preview");
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
      return;
    }

    // Snapshot of the form at click time; every generation step works on it for real.
    const snapshot = { customerId, newCustomer: { ...newCustomer }, generated, flights: [...flights], adults, children, currency, supplierRef };
    submitted.current = true;
    setGenSource({
      validate: () => {
        const g = snapshot.generated;
        if (!g.destination.trim()) return "Add a destination first.";
        if (snapshot.adults + snapshot.children < 1) return "Add at least one traveler.";
        if (g.start_date && g.end_date && g.end_date < g.start_date) return "The return date is before the departure date.";
        if (validUntil && validUntil < new Date().toISOString().slice(0, 10)) return "The quotation validity date is in the past.";
        return null;
      },
      base: () => ({
        id: null,
        customer_id: snapshot.customerId,
        new_customer: !snapshot.customerId && snapshot.newCustomer.full_name.trim() ? { ...snapshot.newCustomer, country: "" } : null,
        title: snapshot.generated.title,
        destination: snapshot.generated.destination,
        start_date: snapshot.generated.start_date,
        end_date: snapshot.generated.end_date,
        adults: snapshot.adults,
        children: snapshot.children,
        currency: snapshot.currency as QuoteInput["currency"],
        cover_image_url: null,
        intro: snapshot.generated.intro,
        included: snapshot.generated.included,
        excluded: snapshot.generated.excluded,
        notes_internal: snapshot.supplierRef ? `Supplier reference: ${snapshot.supplierRef}` : "",
        notes_customer: "",
        valid_until: validUntil,
        discount_type: "amount",
        discount_value: 0,
        trip_profile: snapshot.generated.trip_profile,
      }),
      services: () => {
        let items = snapshot.generated.items;
        if (snapshot.flights.length) {
          const travelers = Math.max(1, snapshot.adults + snapshot.children);
          items = [
            ...snapshot.flights.map((f) => ({ category: "flight" as const, title: `Flight ${f.flight_number}${f.route ? ` · ${f.route}` : ""}`, description: "", details: { flight_number: f.flight_number, ...(f.route ? { route: f.route } : {}), ...(f.departure ? { departure: f.departure } : {}) }, quantity: travelers, unit_cost: 0, unit_price: 0 })),
            ...items.filter((i) => i.category !== "flight"),
          ];
        }
        return items.map((i) => ({ ...i, image_url: null }));
      },
      itinerary: () => snapshot.generated.days.map((d) => ({ ...d, image_url: null })),
      branding: {
        cancellation_policy: agency.default_cancellation_policy ?? "",
        payment_terms: agency.default_payment_terms ?? "",
        terms: agency.default_terms ?? "",
        tax_rate: agency.default_tax_rate,
        show_item_prices: agency.default_show_item_prices,
      },
      onCreated: (id) => tourEvent("quote-created", { quote: id }),
    });
  }

  const marginPct = totals.margin_pct;
  const warn = costNum > 0 && priceNum > 0 ? (totals.profit < 0 ? "loss" : marginPct < agency.min_margin ? "low" : null) : null;

  return (
    <div className="pb-28 lg:pb-10">
      {!practice && <GenerateQuotation source={genSource} onClosed={() => { submitted.current = false; setGenSource(null); }} />}
      {practice && (
        <div data-tour="practice-banner" role="note" className="mb-5 flex flex-col gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-amber-950 sm:flex-row sm:items-center sm:justify-between dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="flex items-start gap-2.5 text-[13px]"><FlaskConical className="mt-0.5 size-4 shrink-0" /><span><b className="font-semibold">Practice mode · sample data.</b> Nothing here is saved, no customer record is created and nothing is sent.</span></p>
          <div className="flex shrink-0 gap-2"><Button asChild size="sm" variant="outline" className="border-amber-300 bg-transparent hover:bg-amber-100 dark:border-amber-800 dark:hover:bg-amber-900/40"><Link href="/dashboard/quotes/new">Leave practice</Link></Button></div>
        </div>
      )}
      {practice && practiceData && <PracticeResult data={practiceData} onBack={() => setPracticeData(null)} />}
      <div data-tour="qc-header" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground">New quotation</p>
          <h1 className="text-2xl font-semibold tracking-tight">Quick create{practice && <span className="ms-2 align-middle rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Practice</span>}</h1>
          <p className="mt-1 text-sm text-muted-foreground">A few choices — we build the services, itinerary and inclusions. Fine-tune everything afterwards.</p>
        </div>
        <div className="flex items-center gap-2">
          {!showPaste && <Button data-tour="qc-paste" variant="outline" size="sm" onClick={() => setShowPaste(true)}><ClipboardPaste className="size-3.5" /> Smart Paste</Button>}
          {!practice && <Button asChild variant="ghost" size="sm"><Link href="/dashboard/quotes/new?mode=advanced"><Settings2 className="size-3.5" /> Advanced editor</Link></Button>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {showPaste && <div data-tour="qc-paste"><SmartPaste key={handoffText ?? "blank"} initialText={handoffText ?? undefined} onApply={applyPaste} onClose={() => setShowPaste(false)} currency={currency} /></div>}

          <Section title="Where & when" tour="qc-where">
            <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
              <Field label="Destination">
                <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Bangkok, Thailand" list="tq-destinations" aria-label="Destination" autoFocus={!practice} data-tour="qc-destination" />
                <datalist id="tq-destinations">{destinations.map((d) => <option key={d} value={d} />)}</datalist>
              </Field>
              <Field label="Arrival date">
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} data-tour="qc-dates" />
              </Field>
            </div>
            <div className="mt-4">
              <SubLabel>Duration</SubLabel>
              <div className="flex flex-wrap items-center gap-2">
                <ChoiceChips
                  label="Duration"
                  value={customNights ? "custom" : String(nights)}
                  onChange={(v) => {
                    if (!v) return;
                    if (v === "custom") return setCustomNights(true);
                    setCustomNights(false);
                    setNights(Number(v));
                  }}
                  options={[...DURATION_PRESETS.map((n) => ({ value: String(n), label: `${n} nights` })), { value: "custom", label: "Custom" }]}
                />
                {customNights && <Stepper label="Nights" value={nights} onChange={(n) => setNights(Math.max(1, n))} min={1} max={60} />}
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                <CalendarDays className="size-3.5" />
                {startDate
                  ? <>Check-out <b className="font-medium text-foreground">{formatDate(endDate, "en", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</b> · {nights + 1} days</>
                  : <>Pick an arrival date to calculate check-out automatically.</>}
              </p>
            </div>
          </Section>

          <Section title="Who's travelling" tour="qc-travelers">
            <ChoiceChips
              label="Travelers"
              value={travelerType}
              onChange={(v) => pickTravelers(v)}
              options={[...Object.entries(TRAVELER_PRESETS).map(([k, v]) => ({ value: k as TravelerType, label: v.label })), { value: "custom" as const, label: "Custom" }]}
            />
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
              <label className="flex items-center gap-2 text-sm text-muted-foreground">Adults <Stepper label="Adults" value={adults} onChange={(n) => setCounts(n, children)} min={0} max={200} /></label>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">Children <Stepper label="Children" value={children} onChange={(n) => setCounts(adults, n)} min={0} max={200} /></label>
              {rooms && <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground"><Users className="size-3.5" /> Suggested: <b className="font-medium text-foreground">{rooms}</b></p>}
            </div>
          </Section>

          <Section title="Package type" description="Sets the title, tone of the introduction and how the trip is presented.">
            <ChoiceTiles label="Package type" value={packageType} onChange={setPackageType} options={PACKAGE_ORDER.map((k) => ({ value: k, label: PACKAGE_TYPES[k].label, icon: PACKAGE_TYPES[k].icon }))} />
          </Section>

          <Section title="Accommodation" tour="qc-hotel">
            <SubLabel>Hotel type</SubLabel>
            <ChoiceChips label="Hotel type" value={hotelClass} onChange={setHotelClass} clearable options={(Object.keys(HOTEL_CLASSES) as HotelClass[]).map((k) => ({ value: k, label: HOTEL_CLASSES[k].label }))} />
            <SubLabel className="mt-4">Meal plan</SubLabel>
            <ChoiceChips label="Meal plan" value={mealPlan} onChange={setMealPlan} clearable options={(Object.keys(MEAL_PLAN_LABELS) as MealPlan[]).map((k) => ({ value: k, label: MEAL_PLAN_LABELS[k] }))} />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Hotel name" hint="Optional — leave empty to describe it by type."><Input value={hotelName} onChange={(e) => setHotelName(e.target.value)} placeholder={hotelClass ? `${HOTEL_CLASSES[hotelClass].label} in ${destination || "…"}` : "Hotel name"} /></Field>
              <Field label="Room" hint="Optional"><Input value={roomType} onChange={(e) => setRoomType(e.target.value)} placeholder={rooms || "Deluxe room"} /></Field>
            </div>
          </Section>

          <Section title="Transfers & services" tour="qc-services">
            <SubLabel>Airport transfers</SubLabel>
            <div className="flex flex-wrap items-center gap-2">
              <ChoiceChips label="Airport transfers" value={transfer} onChange={(v) => v && setTransfer(v)} options={(Object.keys(TRANSFER_DIRECTIONS) as TransferDirection[]).map((k) => ({ value: k, label: TRANSFER_DIRECTIONS[k] }))} />
              {transfer !== "none" && <Segmented label="Transfer type" value={transferType} onChange={setTransferType} options={(Object.keys(TRANSFER_TYPES) as TransferType[]).map((k) => ({ value: k, label: TRANSFER_TYPES[k] }))} />}
            </div>
            <SubLabel className="mt-4">Also included</SubLabel>
            <MultiChips label="Included services" value={services} onChange={setServices} options={(Object.keys(EXTRA_SERVICES) as ServiceKey[]).map((k) => ({ value: k, label: EXTRA_SERVICES[k] }))} />
            {flights.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Flights from Smart Paste: {flights.map((f) => f.flight_number).join(", ")}</p>}
          </Section>

          <Section title="Price" description="Supplier cost is private and never shown to the customer." tour="qc-price">
            <div className="grid gap-3 sm:grid-cols-[110px_1fr_1fr]">
              <Field label="Currency">
                <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</Select>
              </Field>
              <Field label="Supplier cost (optional)" hint="Private — used to calculate your profit">
                <div className="relative">
                  <Input type="number" min="0" step="0.01" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" className="pe-7" aria-label="Supplier cost (optional)" />
                  <Lock className="pointer-events-none absolute end-2.5 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
                </div>
              </Field>
              <Field label="Selling price">
                <div className="flex gap-1.5">
                  <Input type="number" min="0" step="0.01" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" aria-label="Selling price" />
                  {costNum > 0 && (
                    <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0" title={`Cost + ${agency.default_markup}% markup`} aria-label={`Apply ${agency.default_markup}% markup`} onClick={() => setPrice(String(priceFromMarkup(costNum, agency.default_markup)))}>
                      <Wand2 className="size-4" />
                    </Button>
                  )}
                </div>
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Segmented label="Price basis" value={basis} onChange={setBasis} options={[{ value: "total", label: "Total" }, { value: "per_person", label: "Per person" }]} />
              <InfoTip label="About the price basis">Total is the price for the whole trip. Per person is multiplied by the number of travelers. Customers see the final total either way.</InfoTip>
              {costNum > 0 && !priceNum && <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setPrice(String(priceFromMarkup(costNum, agency.default_markup)))}>Apply your {agency.default_markup}% default markup</button>}
            </div>
            {warn && (
              <p className={cn("mt-3 flex items-center gap-1.5 rounded-md px-3 py-2 text-[13px]", warn === "loss" ? "bg-danger/10 text-danger" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300")}>
                <AlertTriangle className="size-3.5" /> {warn === "loss" ? "The selling price is below cost — this quotation would lose money." : `Low margin (${marginPct.toFixed(1)}%). Check the price before sending.`}
              </p>
            )}
          </Section>

          <Section title="Customer" description={practice ? "Sample customer — no customer record is created in practice mode." : "Optional — you can add or change the customer later."} collapsible defaultOpen={Boolean(initialCustomerId) || customers.length > 0 || Boolean(practice)} tour="qc-customer">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Existing customer" className="sm:col-span-2">
                <Select value={customerId ?? ""} onChange={(e) => setCustomerId(e.target.value || null)}>
                  <option value="">+ New customer</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.full_name}{c.email ? ` — ${c.email}` : ""}</option>)}
                </Select>
              </Field>
              {!customerId && (
                <>
                  <Field label="Full name"><Input value={newCustomer.full_name} onChange={(e) => setNewCustomer({ ...newCustomer, full_name: e.target.value })} placeholder="Sarah Mitchell" /></Field>
                  <Field label="Email or phone"><Input value={newCustomer.email || newCustomer.phone} onChange={(e) => { const v = e.target.value; setNewCustomer({ ...newCustomer, ...(v.includes("@") ? { email: v, phone: "" } : { phone: v, email: "" }) }); }} placeholder="sarah@example.com" /></Field>
                </>
              )}
            </div>
          </Section>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-6 lg:self-start">
          <div data-tour="qc-summary" className="rounded-xl border bg-card">
            <div className="border-b px-5 py-4">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Sparkles className="size-3.5 text-primary" /> Your quotation</p>
              <input value={title || generated.title} onChange={(e) => setTitle(e.target.value)} aria-label="Quotation title" className="w-full rounded-md bg-transparent text-[17px] font-semibold tracking-tight outline-none focus:bg-muted/60" />
              <p className="mt-1 text-[13px] text-muted-foreground">
                {startDate ? `${formatDate(startDate, "en", { day: "numeric", month: "short" })} – ${formatDate(endDate, "en", { day: "numeric", month: "short", year: "numeric" })}` : `${nights} nights`}
                {" · "}{adults + children} traveler{adults + children === 1 ? "" : "s"}
              </p>
            </div>
            <div className="space-y-3 px-5 py-4 text-[13px]">
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">Included</p>
                <ul className="space-y-1">{generated.included.map((x) => <li key={x} className="flex gap-2"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-primary" />{x}</li>)}</ul>
              </div>
              <p className="text-xs text-muted-foreground">{generated.items.length} services · {generated.days.length}-day itinerary · valid until {formatDate(validUntil, "en", { day: "numeric", month: "short" })}</p>
            </div>
            <div className="border-t px-5 py-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">Total</span>
                <span className="text-2xl font-semibold tracking-tight tabular-nums">{totals.total > 0 ? formatMoney(totals.total, currency) : "—"}</span>
              </div>
              {totals.total > 0 && totals.travelers > 1 && <p className="text-end text-xs text-muted-foreground">{formatMoney(totals.per_traveler, currency)} per traveler</p>}
              {costNum > 0 && priceNum > 0 && (
                <p className="mt-2 flex items-center justify-between rounded-md bg-muted/70 px-2.5 py-1.5 text-xs">
                  <span className="flex items-center gap-1 text-muted-foreground"><Lock className="size-3" /> Profit</span>
                  <span className={cn("font-medium tabular-nums", totals.profit < 0 ? "text-danger" : "text-success")}>{formatMoney(totals.profit, currency)} · {marginPct.toFixed(1)}%</span>
                </p>
              )}
              <Button data-tour="qc-create" className="mt-4 hidden w-full lg:flex" size="lg" onClick={create} loading={saving}>{!saving && <>{practice ? "Preview practice quotation" : "Generate quotation"} <ArrowRight className="size-4" /></>}</Button>
              <p className="mt-2 hidden text-center text-[11.5px] text-muted-foreground lg:block">{practice ? "Practice only — nothing is saved or sent." : "Saved as a draft. Nothing is sent to the customer."}</p>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile action bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div><p className="text-xs text-muted-foreground">Total</p><p className="font-semibold tabular-nums">{totals.total > 0 ? formatMoney(totals.total, currency) : "—"}</p></div>
          <Button data-tour="qc-create" onClick={create} loading={saving}>{practice ? "Preview" : "Generate quotation"}</Button>
        </div>
      </div>
    </div>
  );
}
