"use client";
import { useEffect, useMemo, useState } from "react";
import { ClipboardPaste, Info, Plane, Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Segmented } from "@/components/ui/choice";
import { countFound, parseTripText, type ParsedTrip } from "@/lib/smart-paste";
import { HOTEL_CLASSES, MEAL_PLAN_LABELS, TRANSFER_DIRECTIONS, TRANSFER_TYPES } from "@/lib/trip-profile";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

export type AmountUse = "cost" | "price";
export interface SmartPasteResult {
  parsed: ParsedTrip;
  /** Keys the agent confirmed. */
  accepted: Set<keyof ParsedTrip>;
  amountUse: AmountUse;
  amountPerPerson: boolean;
}

type Row = { key: keyof ParsedTrip; label: string; value: string; source: string };

function rowsFor(p: ParsedTrip): Row[] {
  const rows: Row[] = [];
  const add = (key: keyof ParsedTrip, label: string, value: string | undefined, source: string | undefined) => {
    if (value !== undefined && source !== undefined) rows.push({ key, label, value, source });
  };
  add("destination", "Destination", p.destination?.value, p.destination?.source);
  add("start_date", "Arrival", p.start_date && formatDate(p.start_date.value, "en", { weekday: "short", day: "numeric", month: "short", year: "numeric" }), p.start_date?.source);
  add("end_date", "Departure", p.end_date && formatDate(p.end_date.value, "en", { weekday: "short", day: "numeric", month: "short", year: "numeric" }), p.end_date?.source);
  add("nights", "Nights", p.nights && String(p.nights.value), p.nights?.source);
  add("adults", "Adults", p.adults && String(p.adults.value), p.adults?.source);
  add("children", "Children", p.children && String(p.children.value), p.children?.source);
  add("hotel_name", "Hotel", p.hotel_name?.value, p.hotel_name?.source);
  add("hotel_class", "Hotel type", p.hotel_class && HOTEL_CLASSES[p.hotel_class.value].label, p.hotel_class?.source);
  add("room_type", "Room", p.room_type?.value, p.room_type?.source);
  add("meal_plan", "Meals", p.meal_plan && MEAL_PLAN_LABELS[p.meal_plan.value], p.meal_plan?.source);
  add("transfer", "Transfers", p.transfer && TRANSFER_DIRECTIONS[p.transfer.value], p.transfer?.source);
  add("transfer_type", "Transfer type", p.transfer_type && TRANSFER_TYPES[p.transfer_type.value], p.transfer_type?.source);
  add("confirmation", "Supplier ref.", p.confirmation?.value, p.confirmation?.source);
  return rows;
}

const SAMPLE = "Bangkok, 7 nights, 2 adults, 5-star hotel, breakfast included, airport transfers, total cost $1,200.";

export function SmartPaste({ onApply, onClose, currency, initialText }: { onApply: (r: SmartPasteResult) => void; onClose?: () => void; currency: string; initialText?: string }) {
  const [text, setText] = useState(initialText ?? "");
  const [parsed, setParsed] = useState<ParsedTrip | null>(null);
  const [accepted, setAccepted] = useState<Set<keyof ParsedTrip>>(new Set());
  const [amountUse, setAmountUse] = useState<AmountUse>("cost");
  const [perPerson, setPerPerson] = useState(false);

  const rows = useMemo(() => (parsed ? rowsFor(parsed) : []), [parsed]);
  // Text handed over (e.g. from the Home command center) is extracted right away — rule-based, in the browser; nothing is applied until the agent confirms.
  useEffect(() => { if (initialText?.trim()) extract(initialText); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function extract(source = text) {
    const p = parseTripText(source);
    setParsed(p);
    const keys = new Set<keyof ParsedTrip>(rowsFor(p).map((r) => r.key));
    if (p.amount) keys.add("amount");
    if (p.flights.length) keys.add("flights");
    setAccepted(keys);
    setAmountUse(p.amount?.value.kind === "price" ? "price" : "cost");
    setPerPerson(Boolean(p.amount?.value.per_person));
  }

  const toggle = (k: keyof ParsedTrip) => {
    const next = new Set(accepted);
    if (next.has(k)) next.delete(k); else next.add(k);
    setAccepted(next);
  };

  const found = parsed ? countFound(parsed) : 0;

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><ClipboardPaste className="size-4 text-primary" /> Smart Paste</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">Paste a supplier email, WhatsApp message, hotel confirmation or itinerary. You review everything before it is used.</p>
        </div>
        {onClose && <button type="button" onClick={onClose} className="rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Close Smart Paste"><X className="size-4" /></button>}
      </div>

      <div className="space-y-3 px-5 pb-5">
        <Textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setParsed(null); }}
          onPaste={(e) => { const t = e.clipboardData.getData("text"); if (t && !text) setTimeout(() => extract(t), 0); }}
          placeholder={SAMPLE}
          className="min-h-[96px] font-mono text-[12.5px]"
          aria-label="Text to extract trip details from"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => extract()} disabled={!text.trim()}><Wand2 className="size-3.5" /> Extract details</Button>
          {!text && <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => { setText(SAMPLE); extract(SAMPLE); }}>Try an example</button>}
          <span className="ms-auto flex items-center gap-1 text-[11.5px] text-muted-foreground"><Info className="size-3" /> Processed in your browser. PDFs: copy the text and paste it here.</span>
        </div>

        {parsed && (
          <div className="animate-fade-up rounded-lg border">
            <div className="flex items-center justify-between border-b bg-muted/50 px-3 py-2">
              <p className="text-xs font-medium">{found ? `Found ${found} detail${found > 1 ? "s" : ""} — untick anything that's wrong` : "Nothing recognisable found"}</p>
            </div>
            {found === 0 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground">Try including the destination, number of nights, travelers, hotel type, meals or a price.</p>
            ) : (
              <ul className="divide-y">
                {rows.map((r) => (
                  <li key={r.key} className="flex items-start gap-3 px-3 py-2">
                    <input type="checkbox" checked={accepted.has(r.key)} onChange={() => toggle(r.key)} className="mt-1 accent-[var(--primary)]" aria-label={`Use ${r.label}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm"><span className="text-muted-foreground">{r.label}:</span> <b className="font-medium">{r.value}</b></p>
                      <p className="truncate text-[11.5px] text-muted-foreground" title={r.source}>“{r.source}”</p>
                    </div>
                  </li>
                ))}
                {parsed.amount && (
                  <li className="flex items-start gap-3 px-3 py-2">
                    <input type="checkbox" checked={accepted.has("amount")} onChange={() => toggle("amount")} className="mt-1 accent-[var(--primary)]" aria-label="Use amount" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-sm">
                        <span className="text-muted-foreground">Amount:</span>{" "}
                        <b className="font-medium tabular-nums">{formatMoney(parsed.amount.value.value, parsed.amount.value.currency ?? currency)}</b>
                        {!parsed.amount.value.currency && <span className="ms-1 text-xs text-muted-foreground">(no currency found — using {currency})</span>}
                      </p>
                      <p className="truncate text-[11.5px] text-muted-foreground">“{parsed.amount.source}”</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Segmented label="Use amount as" value={amountUse} onChange={setAmountUse} options={[{ value: "cost", label: "Supplier cost (private)" }, { value: "price", label: "Selling price" }]} />
                        <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={perPerson} onChange={(e) => setPerPerson(e.target.checked)} className="accent-[var(--primary)]" /> Per person</label>
                      </div>
                    </div>
                  </li>
                )}
                {parsed.flights.length > 0 && (
                  <li className="flex items-start gap-3 px-3 py-2">
                    <input type="checkbox" checked={accepted.has("flights")} onChange={() => toggle("flights")} className="mt-1 accent-[var(--primary)]" aria-label="Use flights" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-muted-foreground">Flights</p>
                      <ul className="mt-1 space-y-0.5">
                        {parsed.flights.map((f) => (
                          <li key={f.flight_number} className="flex items-center gap-2 text-sm"><Plane className="size-3.5 text-muted-foreground" /><b className="font-medium">{f.flight_number}</b>{f.route && <span>{f.route}</span>}{f.departure && <span className="text-muted-foreground">{f.departure}</span>}</li>
                        ))}
                      </ul>
                    </div>
                  </li>
                )}
              </ul>
            )}
            {found > 0 && (
              <div className={cn("flex items-center justify-between gap-2 border-t px-3 py-2.5")}>
                <p className="text-[11.5px] text-muted-foreground">Prices and availability are never assumed — missing details stay empty.</p>
                <Button type="button" size="sm" disabled={accepted.size === 0} onClick={() => onApply({ parsed, accepted, amountUse, amountPerPerson: perPerson })}>Apply {accepted.size} selected</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
