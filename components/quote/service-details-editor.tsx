"use client";
import { useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, CalendarDays, Globe, Luggage, Minus, Moon, Plus, Star, X } from "lucide-react";
import { Input, Label, Select } from "@/components/ui/input";
import { DatePicker, Panel, TimePicker, usePopover } from "@/components/ui/date-picker";
import { cn } from "@/lib/utils";
import { CATEGORIES, type DetailField, type ItemCategory } from "@/lib/quote-config";
import {
  CHECKED_WEIGHTS, addDaysIso, allTimeZones, decodeBaggage, detailIssues, flightMinutes, formatDateTimeDisplay, formatDuration, isValidDate, isValidTimeZone,
  joinDateTime, nightsBetween, offsetLabel, splitDateTime, tzCity, withBaggage, withFlightTime, withMoment, withStay, type Baggage, type DetailIssue,
} from "@/lib/service-details";

type Details = Record<string, string>;
export interface TripDates { start?: string; end?: string }

/**
 * Structured editor for a service's details. Every picker also writes the
 * readable text customers see (departure, check_in, baggage…), so the
 * customer page, PDF and older quotations keep working unchanged.
 */
export function ServiceDetailsEditor({ category, details, onChange, trip }: { category: ItemCategory; details: Details; onChange: (d: Details) => void; trip?: TripDates }) {
  const fields = CATEGORIES[category].fields;
  const issues = useMemo(() => detailIssues(category, details, trip), [category, details, trip]);
  if (!fields.length) return null;
  const set = (key: string, v: string) => { const next = { ...details }; if (v.trim()) next[key] = v; else delete next[key]; onChange(next); };

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {fields.map((f) => {
        const fieldIssues = issues.filter((i) => i.key === f.key);
        const span = f.kind === "baggage" ? "sm:col-span-2 lg:col-span-4" : f.wide ? "sm:col-span-2" : "";
        return (
          <div key={f.key} className={cn("min-w-0", span)}>
            <FieldControl f={f} category={category} details={details} onChange={onChange} set={set} trip={trip} invalid={fieldIssues.some((i) => i.severity === "error")} />
            <Issues list={fieldIssues} />
          </div>
        );
      })}
    </div>
  );
}

function Issues({ list }: { list: DetailIssue[] }) {
  if (!list.length) return null;
  return (
    <ul className="mt-1 space-y-0.5" aria-live="polite">
      {list.map((i) => (
        <li key={i.message} className={cn("flex items-start gap-1 text-[11.5px]", i.severity === "error" ? "text-danger" : "text-amber-700 dark:text-amber-400")}>
          {i.severity === "error" ? <AlertCircle className="mt-px size-3 shrink-0" /> : <AlertTriangle className="mt-px size-3 shrink-0" />}{i.message}
        </li>
      ))}
    </ul>
  );
}

function FieldControl({ f, category, details: d, onChange, set, trip, invalid }: {
  f: DetailField; category: ItemCategory; details: Details; onChange: (d: Details) => void; set: (k: string, v: string) => void; trip?: TripDates; invalid: boolean;
}) {
  const id = `sd-${category}-${f.key}`;
  switch (f.kind) {
    case "select": {
      const v = d[f.key] ?? "";
      const known = f.options?.some((o) => o.value === v);
      return (
        <>
          <Label htmlFor={id}>{f.label}</Label>
          <Select id={id} value={v} onChange={(e) => set(f.key, e.target.value)}>
            <option value="">—</option>
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            {v && !known && <option value={v}>{v}</option>}
          </Select>
        </>
      );
    }
    case "choice":
      return <ChoiceField id={id} label={f.label} value={d[f.key] ?? ""} choices={f.choices ?? []} onChange={(v) => set(f.key, v)} />;
    case "stars":
      return <StarsField label={f.label} value={d[f.key] ?? ""} onChange={(v) => set(f.key, v)} />;
    case "baggage":
      return <BaggageField label={f.label} details={d} onChange={onChange} />;
    case "datetime":
      return category === "flight"
        ? <FlightTimeField label={f.label} side={f.key === "arrival" ? "arr" : "dep"} details={d} onChange={onChange} trip={trip} invalid={invalid} />
        : <MomentField label={f.label} fieldKey={f.key} details={d} onChange={onChange} trip={trip} invalid={invalid} />;
    case "check_in":
    case "check_out":
      return <StayDateField which={f.kind} label={f.label} details={d} onChange={onChange} trip={trip} invalid={invalid} />;
    case "nights":
      return <NightsField label={f.label} details={d} set={set} />;
    default:
      return (
        <>
          <Label htmlFor={id}>{f.label}</Label>
          <Input id={id} value={d[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
        </>
      );
  }
}

// ── Choice with “Custom…” ─────────────────────────────────────────────
function ChoiceField({ id, label, value, choices, onChange }: { id: string; label: string; value: string; choices: readonly string[]; onChange: (v: string) => void }) {
  const preset = choices.find((c) => c.toLowerCase() === value.trim().toLowerCase());
  const [custom, setCustom] = useState(Boolean(value) && !preset);
  return (
    <>
      <Label htmlFor={id}>{label}</Label>
      {custom ? (
        <div className="relative">
          <Input id={id} autoFocus={!value} value={value} onChange={(e) => onChange(e.target.value)} placeholder={`Custom ${label.toLowerCase()}`} className="pe-8" />
          <button type="button" onClick={() => { setCustom(false); if (!preset) onChange(""); }} aria-label="Back to the list" title="Back to the list" className="absolute end-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3.5" /></button>
        </div>
      ) : (
        <Select id={id} value={preset ?? ""} onChange={(e) => { if (e.target.value === "__custom") { setCustom(true); onChange(""); } else onChange(e.target.value); }}>
          <option value="">—</option>
          {choices.map((c) => <option key={c} value={c}>{c}</option>)}
          <option value="__custom">Custom…</option>
        </Select>
      )}
    </>
  );
}

// ── Stars ─────────────────────────────────────────────────────────────
function StarsField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const n = Math.max(0, Math.min(5, Number(value) || 0));
  const [hover, setHover] = useState(0);
  const shown = hover || n;
  return (
    <>
      <Label>{label}</Label>
      <div role="radiogroup" aria-label={label} className="flex h-10 items-center gap-0.5" onMouseLeave={() => setHover(0)}
        onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onChange(String(Math.min(5, n + 1))); } if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onChange(n > 1 ? String(n - 1) : ""); } }}>
        {[1, 2, 3, 4, 5].map((s) => (
          <button key={s} type="button" role="radio" aria-checked={n === s} aria-label={`${s} star${s > 1 ? "s" : ""}`} tabIndex={(n || 1) === s ? 0 : -1}
            onMouseEnter={() => setHover(s)} onClick={() => onChange(n === s ? "" : String(s))}
            className="grid size-8 place-items-center rounded-md transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:scale-100">
            <Star className={cn("size-5 transition-colors", s <= shown ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
          </button>
        ))}
      </div>
    </>
  );
}

// ── Legacy text → picker switch ──────────────────────────────────────
function LegacyText({ label, value, onText, onPicker, pickerLabel = "Use calendar" }: { label: string; value: string; onText: (v: string) => void; onPicker: () => void; pickerLabel?: string }) {
  return (
    <>
      <Label>{label}</Label>
      <div className="flex gap-1.5">
        <Input value={value} onChange={(e) => onText(e.target.value)} aria-label={label} className="min-w-0 flex-1" />
        <button type="button" onClick={onPicker} title={pickerLabel} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-[12px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"><CalendarDays className="size-3.5" /><span className="hidden sm:inline">{pickerLabel}</span></button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Typed text — switch to the calendar for exact dates and checks.</p>
    </>
  );
}

// ── Flight departure / arrival ───────────────────────────────────────
function FlightTimeField({ label, side, details: d, onChange, trip, invalid }: { label: string; side: "dep" | "arr"; details: Details; onChange: (d: Details) => void; trip?: TripDates; invalid: boolean }) {
  const textKey = side === "dep" ? "departure" : "arrival";
  const [picker, setPicker] = useState(Boolean(d[`_${side}`]) || !d[textKey]);
  const local = d[`_${side}`] ?? "";
  const tz = d[`_${side}_tz`] ?? "";
  const { date, time } = splitDateTime(local);
  const write = (nextLocal: string, nextTz: string) => onChange(withFlightTime(d, side, nextLocal, nextTz));

  if (!picker) return <LegacyText label={label} value={d[textKey] ?? ""} onText={(v) => { const n = { ...d }; if (v) n[textKey] = v; else delete n[textKey]; onChange(n); }} onPicker={() => setPicker(true)} />;

  const depDate = d._dep?.slice(0, 10);
  const mins = side === "arr" ? flightMinutes(d) : null;
  return (
    <>
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-1.5">
        <DatePicker className="min-w-[150px] flex-1" label={`${label} date`} value={date} invalid={invalid}
          min={side === "arr" && isValidDate(depDate) ? depDate : undefined}
          defaultMonth={side === "arr" ? depDate ?? trip?.start : trip?.start}
          onChange={(v) => write(joinDateTime(v, v ? time : ""), tz)} />
        <TimePicker className="w-[96px]" label={`${label} time`} value={time} disabled={!date}
          onChange={(v) => write(joinDateTime(date, v), tz)} />
        <TimeZonePicker label={`${label} time zone`} value={tz} at={local} onChange={(v) => write(local, v)} />
      </div>
      {local && <p className="mt-1 truncate text-[11px] text-muted-foreground" title={d[textKey]}>Shows as: {d[textKey]}</p>}
      {mins !== null && mins > 0 && (
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
          Flight time {formatDuration(mins)}{d._arr && d._dep && d._arr.slice(0, 10) > d._dep.slice(0, 10) && <span className="inline-flex items-center gap-0.5 rounded bg-primary-soft px-1 font-medium text-primary"><Moon className="size-2.5" />overnight</span>}
        </p>
      )}
    </>
  );
}

function TimeZonePicker({ label, value, at, onChange }: { label: string; value: string; at: string; onChange: (tz: string) => void }) {
  const p = usePopover();
  const [q, setQ] = useState("");
  const zones = useMemo(() => (p.open ? allTimeZones() : []), [p.open]);
  const ref = Date.now();
  const list = useMemo(() => {
    const term = q.trim().toLowerCase().replace(/\s+/g, "_");
    return zones.filter((z) => !term || z.toLowerCase().includes(term)).slice(0, 60);
  }, [zones, q]);
  const valid = isValidTimeZone(value);
  return (
    <>
      <button ref={p.btn} type="button" aria-haspopup="dialog" aria-expanded={p.open} aria-label={`${label}: ${valid ? value : "local time"}`} onClick={() => p.setOpen(!p.open)} title={valid ? value : "Time zone — local time"}
        className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-[12px] font-medium transition-colors hover:bg-muted focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15", valid ? "text-foreground" : "text-muted-foreground")}>
        <Globe className="size-3.5" />
        <span className="max-w-[110px] truncate">{valid ? `${tzCity(value)} · ${offsetLabel(value, ref)}` : "Local"}</span>
      </button>
      <Panel p={p} label={label} className="w-[min(300px,calc(100vw-16px))] p-2">
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a city, e.g. Dubai" aria-label="Search time zones" className="h-9" />
        <ul className="scroll-thin mt-1.5 max-h-60 overflow-y-auto" role="listbox" aria-label="Time zones">
          <li>
            <button type="button" role="option" aria-selected={!valid} onClick={() => { onChange(""); p.close(); }} className={cn("flex w-full items-center justify-between rounded-md px-2 py-1.5 text-start text-[13px] hover:bg-muted", !valid && "bg-muted font-medium")}>
              Local time <span className="text-[11px] text-muted-foreground">no conversion</span>
            </button>
          </li>
          {list.map((z) => {
            const t = at ? formatDateTimeDisplay(at, z) : "";
            const off = offsetLabel(z, ref);
            return (
              <li key={z}>
                <button type="button" role="option" aria-selected={z === value} onClick={() => { onChange(z); p.close(); }} title={t || z}
                  className={cn("flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-[13px] hover:bg-muted", z === value && "bg-muted font-medium")}>
                  <span className="min-w-0 truncate">{tzCity(z)} <span className="text-[11px] text-muted-foreground">{z.split("/")[0]}</span></span>
                  <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{off}</span>
                </button>
              </li>
            );
          })}
          {!list.length && <li className="px-2 py-3 text-center text-[12px] text-muted-foreground">No time zone matches “{q}”.</li>}
        </ul>
      </Panel>
    </>
  );
}

// ── Transfer pick-up / activity date (date + optional time) ──────────
function MomentField({ label, fieldKey, details: d, onChange, trip, invalid }: { label: string; fieldKey: string; details: Details; onChange: (d: Details) => void; trip?: TripDates; invalid: boolean }) {
  const [picker, setPicker] = useState(Boolean(d[`_${fieldKey}`]) || !d[fieldKey]);
  const { date, time } = splitDateTime(d[`_${fieldKey}`]);
  if (!picker) return <LegacyText label={label} value={d[fieldKey] ?? ""} onText={(v) => { const n = { ...d }; if (v) n[fieldKey] = v; else delete n[fieldKey]; onChange(n); }} onPicker={() => setPicker(true)} />;
  return (
    <>
      <Label>{label}</Label>
      <div className="flex gap-1.5">
        <DatePicker className="min-w-0 flex-1" label={`${label} date`} value={date} invalid={invalid} defaultMonth={trip?.start} onChange={(v) => onChange(withMoment(d, fieldKey, joinDateTime(v, v ? time : "")))} />
        <TimePicker className="w-[96px]" label={`${label} time`} value={time} disabled={!date} placeholder="Time" onChange={(v) => onChange(withMoment(d, fieldKey, joinDateTime(date, v)))} />
      </div>
    </>
  );
}

// ── Hotel stay ───────────────────────────────────────────────────────
function StayDateField({ which, label, details: d, onChange, trip, invalid }: { which: "check_in" | "check_out"; label: string; details: Details; onChange: (d: Details) => void; trip?: TripDates; invalid: boolean }) {
  const machine = which === "check_in" ? "_in" : "_out";
  const [picker, setPicker] = useState(Boolean(d[machine]) || !d[which]);
  const inn = d._in ?? "", out = d._out ?? "";
  if (!picker) return <LegacyText label={label} value={d[which] ?? ""} onText={(v) => { const n = { ...d }; if (v) n[which] = v; else delete n[which]; onChange(n); }} onPicker={() => setPicker(true)} />;

  const tripReady = isValidDate(trip?.start) && isValidDate(trip?.end) && trip!.end! > trip!.start!;
  if (which === "check_in") {
    return (
      <>
        <Label>{label}</Label>
        <DatePicker label={label} value={inn} invalid={invalid} defaultMonth={trip?.start}
          onChange={(v) => {
            // Keep the stay length when moving check-in; never leave check-out on or before check-in.
            const len = nightsBetween(inn, out);
            const nextOut = v && out && out <= v ? addDaysIso(v, len && len > 0 ? len : 1) : out;
            onChange(withStay(d, v, nextOut));
          }} />
        {tripReady && !inn && !out && (
          <button type="button" onClick={() => onChange(withStay(d, trip!.start!, trip!.end!))} className="mt-1 text-[11.5px] font-medium text-primary hover:underline">Use trip dates</button>
        )}
      </>
    );
  }
  return (
    <>
      <Label>{label}</Label>
      <DatePicker label={label} value={out} invalid={invalid} rangeStart={isValidDate(inn) ? inn : undefined}
        min={isValidDate(inn) ? addDaysIso(inn, 1) : undefined} defaultMonth={isValidDate(inn) ? inn : trip?.end}
        onChange={(v) => onChange(withStay(d, inn, v))} />
    </>
  );
}

function NightsField({ label, details: d, set }: { label: string; details: Details; set: (k: string, v: string) => void }) {
  const auto = nightsBetween(d._in, d._out);
  const n = Number(d.nights) || 0;
  if (auto !== null && auto > 0) {
    return (
      <>
        <Label>{label}</Label>
        <p className="flex h-10 items-center gap-2 rounded-md border border-dashed bg-muted/40 px-3 text-sm" aria-live="polite">
          <Moon className="size-4 text-muted-foreground" /><b className="font-semibold tabular-nums">{auto}</b> night{auto === 1 ? "" : "s"}
          <span className="ms-auto rounded bg-primary-soft px-1.5 py-px text-[10.5px] font-medium text-primary">Auto</span>
        </p>
      </>
    );
  }
  return (
    <>
      <Label>{label}</Label>
      <div className="flex h-10 items-center rounded-md border border-input bg-card">
        <button type="button" onClick={() => set("nights", n > 1 ? String(n - 1) : "")} aria-label="Fewer nights" className="grid h-full w-9 place-items-center text-muted-foreground hover:text-foreground"><Minus className="size-3.5" /></button>
        <input value={d.nights ?? ""} onChange={(e) => set("nights", e.target.value.replace(/[^\d]/g, "").slice(0, 3))} inputMode="numeric" aria-label={label} placeholder="—" className="h-full min-w-0 flex-1 bg-transparent text-center text-sm tabular-nums outline-none" />
        <button type="button" onClick={() => set("nights", String(Math.min(365, n + 1)))} aria-label="More nights" className="grid h-full w-9 place-items-center text-muted-foreground hover:text-foreground"><Plus className="size-3.5" /></button>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Calculated automatically once both dates are set.</p>
    </>
  );
}

// ── Baggage ──────────────────────────────────────────────────────────
function BaggageField({ label, details: d, onChange }: { label: string; details: Details; onChange: (d: Details) => void }) {
  const structured = Boolean(d._bag || d._bag_note) || !d.baggage;
  const [picker, setPicker] = useState(structured);
  if (!picker) return <LegacyText label={label} value={d.baggage ?? ""} pickerLabel="Quick options" onText={(v) => { const n = { ...d }; if (v) n.baggage = v; else delete n.baggage; onChange(n); }} onPicker={() => { setPicker(true); onChange(withBaggage(d, decodeBaggage({}))); }} />;

  const b = decodeBaggage(d);
  const write = (patch: Partial<Baggage>) => onChange(withBaggage(d, { ...b, ...patch }));
  const chip = (on: boolean) => cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary/50 bg-primary-soft text-primary" : "bg-card text-muted-foreground hover:text-foreground");
  return (
    <>
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={b.personal} onClick={() => write({ personal: !b.personal })} className={chip(b.personal)}>Personal item</button>
        <button type="button" aria-pressed={b.cabin} onClick={() => write({ cabin: !b.cabin })} className={chip(b.cabin)}><Luggage className="size-3.5" />Cabin bag</button>
        <span className="mx-1 hidden h-5 w-px bg-border sm:block" aria-hidden />
        <span className="text-[12px] text-muted-foreground">Checked:</span>
        <div role="radiogroup" aria-label="Checked baggage weight" className="flex flex-wrap gap-1">
          {CHECKED_WEIGHTS.map((kg) => (
            <button key={kg} type="button" role="radio" aria-checked={b.checkedKg === kg} onClick={() => write({ checkedKg: b.checkedKg === kg ? null : kg })} className={cn(chip(b.checkedKg === kg), "px-2.5 tabular-nums")}>{kg} kg</button>
          ))}
        </div>
        {b.checkedKg && (
          <span className="inline-flex h-8 items-center rounded-full border bg-card" aria-label="Checked bags per person">
            <button type="button" onClick={() => write({ checkedPieces: Math.max(1, b.checkedPieces - 1) })} aria-label="Fewer checked bags" className="grid h-full w-7 place-items-center text-muted-foreground hover:text-foreground"><Minus className="size-3" /></button>
            <span className="min-w-[2.2rem] text-center text-[12.5px] tabular-nums">{b.checkedPieces} pc</span>
            <button type="button" onClick={() => write({ checkedPieces: Math.min(5, b.checkedPieces + 1) })} aria-label="More checked bags" className="grid h-full w-7 place-items-center text-muted-foreground hover:text-foreground"><Plus className="size-3" /></button>
          </span>
        )}
      </div>
      <Input value={b.custom} onChange={(e) => write({ custom: e.target.value })} placeholder="Custom allowance (optional), e.g. ski bag up to 10 kg" aria-label="Custom baggage allowance" className="mt-2 h-9 text-[13px]" maxLength={120} />
      {d.baggage && <p className="mt-1 text-[11px] text-muted-foreground">Shows as: {d.baggage}</p>}
    </>
  );
}
