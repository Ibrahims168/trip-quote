"use client";
import { useEffect, useRef, useState } from "react";
import { takeHomeHandoff } from "@/lib/home/handoff";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, Copy, HelpCircle, RotateCcw, ShieldAlert, Sparkles, Square, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CATEGORIES } from "@/lib/quote-config";
import { HOTEL_CLASSES, MEAL_PLAN_LABELS, PACKAGE_TYPES, TRANSFER_DIRECTIONS, addDays, type TripProfile } from "@/lib/trip-profile";
import { aiPost, AiClientError, handoffUrl, writeHandoff, type HandoffItem } from "@/lib/ai/client";
import type { QuoteDraft } from "@/lib/ai/schemas";
import { AiBadge, ErrorNote, Notice, SourceTag, Thinking } from "./parts";

/**
 * AI Quotation Builder. Request → structured draft → the agent reviews and
 * edits every field → opens it in the quotation editor → saves it there.
 * Prices are never generated; the agent adds them in the editor.
 */
const EXAMPLES = [
  "Hi! My husband and I want a romantic 7-night honeymoon in Santorini around 12 June. Sea-view room with breakfast, private transfers, and maybe a sunset catamaran. Budget about €6,000 total.",
  "Family of 4 (kids 8 and 11) from London to Dubai over Easter for 5 nights. 5* beach resort, half board, airport pickup, a desert safari and a waterpark day.",
  "Group of 12 colleagues, 3 nights in Lisbon in October for an offsite. 4* hotel downtown, one team dinner, a walking tour, airport transfers.",
];

const LABEL: Record<string, string> = { title: "Title", destination: "Destination", start_date: "Arrival", end_date: "Departure", nights: "Nights", adults: "Adults", children: "Children", budget: "Budget", trip_profile: "Trip style" };

interface Row { include: boolean; category: HandoffItem["category"]; title: string; description: string; details: Record<string, string>; quantity: string; origin: "requested" | "suggested" }

export const rowsFromDraft = (d: QuoteDraft): Row[] => d.services.map((s) => ({ include: true, category: s.category, title: s.title, description: s.description, details: Object.fromEntries(s.details.map((x) => [x.key, x.value])), quantity: s.quantity ? String(s.quantity) : "1", origin: s.origin }));

/** `initial` opens straight on a draft the AI workspace already generated (no second AI request). */
export function QuoteDraftTool({ currency, initial }: { currency: string; initial?: { request: string; draft: QuoteDraft; injection?: boolean } }) {
  const router = useRouter();
  const [request, setRequest] = useState(initial?.request ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<QuoteDraft | null>(initial?.draft ?? null);
  const [injection, setInjection] = useState(Boolean(initial?.injection));
  const [rows, setRows] = useState<Row[]>(() => (initial ? rowsFromDraft(initial.draft) : []));
  const abort = useRef<AbortController | null>(null);

  // Hand-off from the Home command center: prefill the request, and run it if the agent already confirmed the AI request there.
  useEffect(() => {
    const h = takeHomeHandoff("ai_quote");
    if (!h) return;
    setRequest(h.text);
    if (h.autorun && h.text.trim().length >= 10) void generate(h.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function generate(text: string = request) {
    setBusy(true);
    setError("");
    const ac = new AbortController();
    abort.current = ac;
    try {
      const res = await aiPost<{ draft: QuoteDraft; injection: boolean }>("/api/ai/quote-draft", { request: text, currency }, ac.signal);
      const d = res.draft;
      if (d.start_date && !d.end_date && d.nights) d.end_date = addDays(d.start_date, d.nights);
      setDraft(d);
      setInjection(res.injection);
      setRows(rowsFromDraft(d));
    } catch (e) {
      if (!(e instanceof AiClientError && e.code === "aborted")) setError(e instanceof Error ? e.message : "Couldn't build the draft.");
    } finally {
      setBusy(false);
    }
  }

  const set = (patch: Partial<QuoteDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const unsure = (f: string) => draft?.uncertain_fields.includes(f as QuoteDraft["uncertain_fields"][number]);
  const flag = (f: string) => unsure(f) && "border-amber-400 bg-amber-50/60 dark:border-amber-700 dark:bg-amber-950/30";

  function openInEditor() {
    if (!draft) return;
    const tp: TripProfile = {};
    for (const [k, v] of Object.entries(draft.trip_profile)) if (v !== null) (tp as Record<string, unknown>)[k] = v;
    if (draft.nights) tp.nights = draft.nights;
    const notes = [
      draft.budget_amount ? `Customer budget: ${draft.budget_amount} ${draft.budget_currency ?? ""} ${draft.budget_per_person ? "per person" : "total"}`.trim() : "",
      draft.children_ages.length ? `Children's ages: ${draft.children_ages.join(", ")}` : "",
      ...draft.special_requirements.map((s) => `Requirement: ${s}`),
      draft.missing.length ? `Open questions:\n${draft.missing.map((m) => `- ${m.question}`).join("\n")}` : "",
      "Drafted with TripQuote AI from the customer's request.",
    ].filter(Boolean).join("\n");
    writeHandoff({
      target: "new",
      source: "quote_builder",
      fields: { title: draft.title, destination: draft.destination, start_date: draft.start_date, end_date: draft.end_date, adults: draft.adults, children: draft.children, intro: draft.intro, included: draft.included, notes_internal: notes, trip_profile: tp },
      items: rows.filter((r) => r.include && r.title.trim()).map((r) => ({ category: r.category, title: r.title, description: r.description, details: r.details, quantity: Number(r.quantity) || 1 })),
      checks: [
        ...draft.uncertain_fields.map((f) => `${LABEL[f] ?? f} was inferred — confirm it`),
        ...draft.missing.slice(0, 4).map((m) => m.question),
        "Add supplier costs and selling prices — AI never sets prices.",
      ],
    });
    router.push(handoffUrl("new"));
  }

  if (!draft) {
    return (
      <div className="space-y-4">
        <Field label="Customer request" hint="Paste an email, WhatsApp message or call notes. Emails and phone numbers are removed before anything is sent to the AI.">
          <Textarea value={request} onChange={(e) => setRequest(e.target.value)} maxLength={6000} placeholder="e.g. “We're a couple looking for 10 days in Japan in April…”" className="min-h-[150px] text-[14px]" />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex, i) => <button key={i} type="button" onClick={() => setRequest(ex)} className="rounded-full border bg-card px-2.5 py-1 text-[11.5px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">Example: {ex.split(" ").slice(0, 5).join(" ")}…</button>)}
        </div>
        <div className="flex gap-2">
          {busy ? <Button variant="outline" onClick={() => abort.current?.abort()}><Square className="size-4" /> Cancel</Button> : <Button onClick={() => generate()} disabled={request.trim().length < 10}><Sparkles className="size-4" /> Build quotation draft</Button>}
        </div>
        {busy && <Thinking label="Reading the request and structuring the trip…" lines={4} />}
        {error && <ErrorNote message={error} />}
      </div>
    );
  }

  const tp = draft.trip_profile;
  const style = [tp.package_type && PACKAGE_TYPES[tp.package_type]?.label, tp.hotel_class && HOTEL_CLASSES[tp.hotel_class]?.label, tp.meal_plan && MEAL_PLAN_LABELS[tp.meal_plan], tp.transfer && tp.transfer !== "none" && TRANSFER_DIRECTIONS[tp.transfer]].filter(Boolean);

  return (
    <div className="animate-[fade-up_250ms_ease-out] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><AiBadge /><span className="text-xs text-muted-foreground">Review and edit — nothing is saved until you save the quotation.</span></div>
        <div className="flex gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => { setDraft(null); }}><RotateCcw className="size-3.5" /> Edit request</Button>
          <Button size="sm" variant="outline" loading={busy} onClick={() => generate()}>{!busy && <Sparkles className="size-3.5" />} Regenerate</Button>
        </div>
      </div>
      {injection && <Notice tone="warn"><span className="flex items-start gap-1.5"><ShieldAlert className="mt-0.5 size-3.5 shrink-0" />The request contained text that looks like instructions to an AI. It was treated as customer text only.</span></Notice>}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={`Title${unsure("title") ? " · check" : ""}`} className="sm:col-span-2"><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} className={cn(flag("title"))} /></Field>
        <Field label={`Destination${unsure("destination") ? " · check" : ""}`} className="sm:col-span-2"><Input value={draft.destination} onChange={(e) => set({ destination: e.target.value })} className={cn(flag("destination"))} /></Field>
        <Field label={`Arrival${unsure("start_date") ? " · check" : ""}`}><Input type="date" value={draft.start_date ?? ""} onChange={(e) => set({ start_date: e.target.value || null })} className={cn(flag("start_date"))} /></Field>
        <Field label={`Departure${unsure("end_date") ? " · check" : ""}`}><Input type="date" value={draft.end_date ?? ""} min={draft.start_date ?? undefined} onChange={(e) => set({ end_date: e.target.value || null })} className={cn(flag("end_date"))} /></Field>
        <Field label={`Adults${unsure("adults") ? " · check" : ""}`}><Input type="number" min="0" value={draft.adults ?? ""} onChange={(e) => set({ adults: e.target.value === "" ? null : Number(e.target.value) })} placeholder="?" className={cn(flag("adults"), draft.adults === null && "border-amber-400")} /></Field>
        <Field label={`Children${unsure("children") ? " · check" : ""}`}><Input type="number" min="0" value={draft.children ?? ""} onChange={(e) => set({ children: e.target.value === "" ? null : Number(e.target.value) })} placeholder="0" className={cn(flag("children"))} /></Field>
      </section>

      {(style.length > 0 || draft.budget_amount) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          {style.map((s) => <span key={String(s)} className="rounded-full bg-muted px-2 py-0.5">{s}</span>)}
          {draft.budget_amount && <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5"><Wallet className="size-3" /> Budget {draft.budget_amount.toLocaleString()} {draft.budget_currency ?? ""} {draft.budget_per_person ? "pp" : "total"} · saved to internal notes</span>}
        </div>
      )}

      <section>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Services ({rows.filter((r) => r.include).length})</p>
        <ul className="space-y-2">
          {rows.map((r, i) => {
            const C = CATEGORIES[r.category];
            return (
              <li key={i} className={cn("flex items-start gap-2.5 rounded-lg border bg-card p-2.5", !r.include && "opacity-55")}>
                <input type="checkbox" checked={r.include} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, include: e.target.checked } : x)))} className="mt-2 accent-[var(--primary)]" aria-label={`Include ${r.title}`} />
                <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"><C.icon className="size-3.5" /></span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex gap-2">
                    <Input value={r.title} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} aria-label="Service" className="h-8 text-[13px]" />
                    <Input value={r.quantity} type="number" min="0" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} aria-label="Quantity" title="Quantity" className="h-8 w-16 text-[13px]" />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <SourceTag source={r.origin} />
                    {Object.entries(r.details).map(([k, v]) => <span key={k}>{k.replace(/_/g, " ")}: {v}</span>)}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[11.5px] text-muted-foreground">Prices stay empty — add supplier costs and selling prices in the editor.</p>
      </section>

      {draft.missing.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/30">
          <div className="mb-1.5 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-amber-950 dark:text-amber-100"><HelpCircle className="size-4" /> Ask the customer</p>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={async () => { await navigator.clipboard.writeText(draft.missing.map((m) => `• ${m.question}`).join("\n")); toast.success("Questions copied"); }}><Copy className="size-3.5" /> Copy</Button>
          </div>
          <ul className="list-disc space-y-0.5 ps-5 text-[12.5px] text-amber-950 dark:text-amber-100">{draft.missing.map((m, i) => <li key={i}>{m.question}</li>)}</ul>
        </section>
      )}
      {draft.assumptions.length > 0 && (
        <section className="text-[12px] text-muted-foreground">
          <p className="mb-1 flex items-center gap-1.5 font-medium"><AlertTriangle className="size-3.5" /> Assumptions the AI made</p>
          <ul className="list-disc space-y-0.5 ps-5">{draft.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </section>
      )}

      <Field label="Introduction for the customer"><Textarea value={draft.intro} onChange={(e) => set({ intro: e.target.value })} className="min-h-[90px]" /></Field>

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button onClick={openInEditor} disabled={!draft.title.trim()}>Open in quotation editor <ArrowRight className="size-4" /></Button>
        <span className="text-xs text-muted-foreground">You&apos;ll add prices and save it there.</span>
      </div>
    </div>
  );
}
