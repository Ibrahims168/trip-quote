"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, ChevronDown, FilePlus2, X } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { MultiChips } from "@/components/ui/choice";
import { COUNTRIES, LANGUAGES, SEGMENTS, SEGMENT_ORDER, TAG_PRESETS, isEmail, joinPhone, type Segment } from "@/lib/crm";
import { CURRENCIES } from "@/lib/currency";
import { HOTEL_CLASSES, MEAL_PLAN_LABELS, PACKAGE_ORDER, PACKAGE_TYPES } from "@/lib/trip-profile";
import { cn } from "@/lib/utils";
import type { Customer } from "@/lib/types";
import { findCustomerDuplicates, saveCustomer } from "./actions";
import { notifySuccess } from "@/components/motion/celebrate";

type Dup = Awaited<ReturnType<typeof findCustomerDuplicates>>[number];

interface FormState {
  full_name: string; email: string; dial: string; phone: string; country: string; notes: string; status: Segment | "";
  tags: string[]; preferred_language: string; preferred_currency: string;
  destinations: string; hotel_classes: string[]; meal_plans: string[]; budget_min: string; budget_max: string; travelers: string; styles: string[];
}

function fromCustomer(c?: Customer | null): FormState {
  const p = c?.preferences ?? {};
  const phone = c?.phone ?? "";
  const dialMatch = /^\+(\d{1,3})\s+(.*)$/.exec(phone);
  const known = dialMatch && COUNTRIES.some((x) => x.dial === dialMatch[1]);
  return {
    full_name: c?.full_name ?? "", email: c?.email ?? "",
    dial: known ? dialMatch![1]! : "", phone: known ? dialMatch![2]! : phone,
    country: c?.country ?? "", notes: c?.notes ?? "", status: (c?.status as Segment) ?? "",
    tags: c?.tags ?? [], preferred_language: c?.preferred_language ?? "", preferred_currency: c?.preferred_currency ?? "",
    destinations: (p.destinations ?? []).join(", "), hotel_classes: p.hotel_classes ?? [], meal_plans: p.meal_plans ?? [],
    budget_min: p.budget_min ? String(p.budget_min) : "", budget_max: p.budget_max ? String(p.budget_max) : "", travelers: p.travelers ?? "", styles: p.styles ?? [],
  };
}

export function CustomerForm({ open, onClose, customer, allTags, defaultCurrency, onSaved, initialName }: {
  open: boolean; onClose: () => void; customer?: Customer | null; allTags: string[]; defaultCurrency: string; onSaved?: (id: string) => void;
  /** Pre-fills the name of a new customer (e.g. "add customer Dana Levi" on Home). */
  initialName?: string;
}) {
  const router = useRouter();
  const [f, setF] = useState<FormState>(() => fromCustomer(customer));
  const [dups, setDups] = useState<Dup[]>([]);
  const [more, setMore] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [pending, start] = useTransition();
  const set = (p: Partial<FormState>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (open) { setF(customer ? fromCustomer(customer) : { ...fromCustomer(null), full_name: initialName ?? "" }); setDups([]); setMore(Boolean(customer?.preferences && Object.keys(customer.preferences).length)); }
  }, [open, customer, initialName]);

  // Country picks the dialling code if none chosen yet
  useEffect(() => {
    if (f.dial) return;
    const c = COUNTRIES.find((x) => x.name.toLowerCase() === f.country.trim().toLowerCase());
    if (c) set({ dial: c.dial });
  }, [f.country, f.dial]);

  const phone = f.dial ? joinPhone(f.dial, f.phone) : f.phone.trim();
  const emailBad = f.email.trim() !== "" && !isEmail(f.email);

  // Live duplicate detection (debounced)
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      if (!f.email.trim() && phone.replace(/\D/g, "").length < 7) return setDups([]);
      setDups(await findCustomerDuplicates({ id: customer?.id, email: emailBad ? null : f.email, phone }));
    }, 400);
    return () => clearTimeout(t);
  }, [f.email, phone, open, customer?.id, emailBad]);

  const tagOptions = useMemo(() => [...new Set([...TAG_PRESETS, ...allTags])], [allTags]);
  const addTag = (t: string) => { const v = t.trim().slice(0, 40); if (v && !f.tags.includes(v)) set({ tags: [...f.tags, v] }); setTagInput(""); };

  function submit(then?: "quote") {
    if (!f.full_name.trim()) return toast.error("Add the customer's name.");
    if (emailBad) return toast.error("That email address doesn't look right.");
    const payload = {
      id: customer?.id ?? null, full_name: f.full_name, email: f.email || null, phone: phone || null, country: f.country || null, notes: f.notes || null,
      status: f.status || null, tags: f.tags, preferred_language: f.preferred_language || null, preferred_currency: (f.preferred_currency || null) as never,
      preferences: {
        destinations: f.destinations.split(",").map((d) => d.trim()).filter(Boolean),
        hotel_classes: f.hotel_classes, meal_plans: f.meal_plans, styles: f.styles,
        budget_min: f.budget_min ? Number(f.budget_min) : null, budget_max: f.budget_max ? Number(f.budget_max) : null,
        budget_currency: (f.budget_min || f.budget_max) ? ((f.preferred_currency || defaultCurrency) as never) : null,
        travelers: f.travelers || null,
      },
    };
    start(async () => {
      const res = await saveCustomer(payload, { allowDuplicate: dups.length > 0 });
      if (!res.ok) {
        if ("duplicates" in res) { setDups(res.duplicates); toast.warning("Possible duplicate — review below, then save again to confirm."); }
        else toast.error(res.error);
        return;
      }
      if (customer) notifySuccess("changes_saved", "Customer updated"); else notifySuccess("customer_added", "Customer added");
      onSaved?.(res.id);
      onClose();
      if (then === "quote") router.push(`/dashboard/quotes/new?customer=${res.id}`);
      else router.refresh();
    });
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={customer ? `Edit ${customer.full_name}` : "Add customer"}
      description={customer ? undefined : "Only the name is required — add the rest now or later."}
      width="max-w-[520px]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {!customer && <Button variant="outline" onClick={() => submit("quote")} loading={pending}><FilePlus2 className="size-3.5" /> Save & create quotation</Button>}
          <Button onClick={() => submit()} loading={pending}>{dups.length ? "Save anyway" : customer ? "Save changes" : "Save customer"}</Button>
        </>
      }
    >
      <form className="space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Full name *"><Input autoFocus value={f.full_name} onChange={(e) => set({ full_name: e.target.value })} placeholder="Sarah Mitchell" maxLength={160} /></Field>

        <div>
          <Field label="Email"><Input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} placeholder="sarah@example.com" aria-invalid={emailBad} className={cn(emailBad && "border-danger")} /></Field>
          {emailBad && <p className="mt-1 text-xs text-danger">That email address doesn't look right.</p>}
        </div>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Phone / WhatsApp</p>
          <div className="flex gap-2">
            <Select value={f.dial} onChange={(e) => set({ dial: e.target.value })} className="w-[118px] shrink-0" aria-label="Country calling code">
              <option value="">Code</option>
              {COUNTRIES.map((c) => <option key={c.code} value={c.dial}>{c.code} +{c.dial}</option>)}
            </Select>
            <Input value={f.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="7700 900123" inputMode="tel" aria-label="Phone number" />
          </div>
        </div>

        {dups.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200" role="alert">
            <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" /> Possible duplicate</p>
            <ul className="mt-1.5 space-y-1">
              {dups.slice(0, 3).map((d) => (
                <li key={d.id}><Link href={`/dashboard/customers/${d.id}`} className="font-medium underline">{d.full_name}</Link> — same {d.reason === "email" ? `email (${d.email})` : `phone (${d.phone})`}</li>
              ))}
            </ul>
            <p className="mt-1.5 text-xs">Open the existing customer, or save anyway if this is a different person.</p>
          </div>
        )}

        <Field label="Country">
          <Input value={f.country} onChange={(e) => set({ country: e.target.value })} list="tq-countries" placeholder="Start typing…" maxLength={80} />
        </Field>
        <datalist id="tq-countries">{COUNTRIES.map((c) => <option key={c.code} value={c.name} />)}</datalist>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Tags</p>
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5">
            {f.tags.map((t) => (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 ps-2 pe-1 text-xs">{t}
                <button type="button" onClick={() => set({ tags: f.tags.filter((x) => x !== t) })} className="rounded-full p-0.5 hover:bg-background" aria-label={`Remove ${t}`}><X className="size-3" /></button>
              </span>
            ))}
            <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagInput); } if (e.key === "Backspace" && !tagInput && f.tags.length) set({ tags: f.tags.slice(0, -1) }); }} onBlur={() => tagInput && addTag(tagInput)} list="tq-tag-options" placeholder={f.tags.length ? "" : "Add a tag…"} className="h-6 min-w-[100px] flex-1 bg-transparent text-sm outline-none" aria-label="Add tag" maxLength={40} />
            <datalist id="tq-tag-options">{tagOptions.filter((t) => !f.tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {TAG_PRESETS.filter((t) => !f.tags.includes(t)).slice(0, 7).map((t) => <button key={t} type="button" onClick={() => addTag(t)} className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground hover:border-foreground/30 hover:text-foreground">+ {t}</button>)}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Preferred language">
            <Select value={f.preferred_language} onChange={(e) => set({ preferred_language: e.target.value })}><option value="">—</option>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select>
          </Field>
          <Field label="Preferred currency">
            <Select value={f.preferred_currency} onChange={(e) => set({ preferred_currency: e.target.value })}><option value="">—</option>{CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</Select>
          </Field>
        </div>

        <Field label="Customer type">
          <Select value={f.status} onChange={(e) => set({ status: e.target.value as Segment | "" })}>
            <option value="">Automatic (from quotation history)</option>
            {SEGMENT_ORDER.map((s) => <option key={s} value={s}>{SEGMENTS[s].label}</option>)}
          </Select>
        </Field>

        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-sm font-medium hover:bg-muted/50">
          Travel preferences <ChevronDown className={cn("size-4 text-muted-foreground transition", more && "rotate-180")} />
        </button>
        {more && (
          <div className="space-y-4 rounded-lg border bg-muted/20 p-3.5">
            <Field label="Favourite destinations" hint="Comma-separated"><Input value={f.destinations} onChange={(e) => set({ destinations: e.target.value })} placeholder="Thailand, Maldives, Italy" /></Field>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Travel style</p>
              <MultiChips label="Travel style" value={f.styles} onChange={(v) => set({ styles: v })} options={PACKAGE_ORDER.map((k) => ({ value: k, label: PACKAGE_TYPES[k].label }))} />
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Accommodation</p>
              <MultiChips label="Accommodation" value={f.hotel_classes} onChange={(v) => set({ hotel_classes: v })} options={Object.entries(HOTEL_CLASSES).map(([k, v]) => ({ value: k, label: v.label }))} />
            </div>
            <div>
              <p className="mb-1.5 text-[13px] font-medium text-foreground/80">Meal plans</p>
              <MultiChips label="Meal plans" value={f.meal_plans} onChange={(v) => set({ meal_plans: v })} options={Object.entries(MEAL_PLAN_LABELS).map(([k, v]) => ({ value: k, label: v }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Budget from (${f.preferred_currency || defaultCurrency})`}><Input type="number" min="0" value={f.budget_min} onChange={(e) => set({ budget_min: e.target.value })} /></Field>
              <Field label="Budget to"><Input type="number" min="0" value={f.budget_max} onChange={(e) => set({ budget_max: e.target.value })} /></Field>
            </div>
            <Field label="Usually travels as"><Input value={f.travelers} onChange={(e) => set({ travelers: e.target.value })} placeholder="Couple · 2 adults + 1 child" maxLength={120} /></Field>
          </div>
        )}

        <Field label="Private notes" hint="Only your agency sees these"><Textarea value={f.notes} onChange={(e) => set({ notes: e.target.value })} className="min-h-[80px]" maxLength={5000} /></Field>
        <button type="submit" hidden />
      </form>
    </Drawer>
  );
}
