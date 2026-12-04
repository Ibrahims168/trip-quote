"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Copy, Download, Eye, Mail, MapPin, PencilLine, Send, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { ProcessingDialog, ProcessingHeader, ProgressChecklist, SuccessMark, ErrorState, useRevealedSteps } from "@/components/motion";
import { runPipeline, initialStates, findPrivateKeys, type PipelineStep, type StepState } from "@/lib/motion/pipeline";
import { calculateQuote } from "@/lib/pricing";
import { formatMoney } from "@/lib/currency";
import { CATEGORIES } from "@/lib/quote-config";
import { publicDetails } from "@/lib/service-details";
import { saveQuote, sendQuote } from "@/app/dashboard/quotes/actions";
import { verifyGeneratedQuote, type GeneratedQuote } from "@/app/dashboard/quotes/generate-actions";
import type { QuoteInput } from "@/lib/validation";

/** What the form hands over. Every step below does real work on it. */
export interface GenerateSource {
  /** Returns an error message, or null when the trip is valid. */
  validate: () => string | null;
  /** Trip fields without services, itinerary or agency defaults. */
  base: () => Omit<QuoteInput, "items" | "days" | "cancellation_policy" | "payment_terms" | "terms" | "tax_rate" | "show_item_prices">;
  services: () => QuoteInput["items"];
  itinerary: () => QuoteInput["days"];
  branding: { cancellation_policy: string; payment_terms: string; terms: string; tax_rate: number; show_item_prices: boolean };
  /** Called once the quotation really exists (e.g. onboarding events). */
  onCreated?: (id: string) => void;
}

interface Ctx {
  src: GenerateSource;
  items?: QuoteInput["items"];
  days?: QuoteInput["days"];
  payload?: QuoteInput;
  id?: string;
  result?: GeneratedQuote;
}

const num = (v: unknown) => Number(v) || 0;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function steps(): PipelineStep<Ctx>[] {
  return [
    {
      id: "validate", label: "Validating travel information",
      run: ({ src }) => {
        const err = src.validate();
        if (err) throw new Error(err);
        const b = src.base();
        return [b.destination, plural(num(b.adults) + num(b.children), "traveler")].filter(Boolean).join(" · ");
      },
    },
    {
      id: "services", label: "Preparing flights, hotels and services",
      run: (c) => {
        c.items = c.src.services();
        const byCat = new Map<string, number>();
        for (const i of c.items) byCat.set(CATEGORIES[i.category]?.label ?? i.category, (byCat.get(CATEGORIES[i.category]?.label ?? i.category) ?? 0) + 1);
        return c.items.length ? [...byCat].map(([k, n]) => `${n} ${k.toLowerCase()}`).join(" · ") : "No services yet";
      },
    },
    {
      id: "itinerary", label: "Organizing the itinerary",
      run: (c) => {
        c.days = c.src.itinerary();
        return c.days.length ? plural(c.days.length, "day") + " planned" : "No day-by-day plan";
      },
    },
    {
      id: "pricing", label: "Calculating customer pricing",
      run: (c) => {
        const b = c.src.base();
        const t = calculateQuote({ items: c.items!.map((i) => ({ quantity: num(i.quantity), unit_cost: num(i.unit_cost), unit_price: num(i.unit_price) })), discount_type: b.discount_type ?? "amount", discount_value: num(b.discount_value), tax_rate: c.src.branding.tax_rate, adults: num(b.adults), children: num(b.children) });
        if (!Number.isFinite(t.total) || t.total < 0) throw new Error("The price couldn't be calculated — check the amounts.");
        return t.total > 0 ? `Customer total ${formatMoney(t.total, b.currency)}` : "No price yet — you can add it in the editor";
      },
    },
    {
      id: "branding", label: "Applying agency branding",
      run: (c) => {
        const br = c.src.branding;
        c.payload = { ...c.src.base(), ...br, items: c.items!, days: c.days! };
        const applied = [br.payment_terms && "payment terms", br.cancellation_policy && "cancellation policy", br.terms && "terms"].filter(Boolean);
        return applied.length ? `Your logo, colours and ${applied.join(", ")}` : "Your logo and colours";
      },
    },
    {
      id: "privacy", label: "Removing private supplier costs and margins",
      run: (c) => {
        // The customer-facing projection — the same fields the customer page receives.
        const p = c.payload!;
        const projection = {
          quote: { title: p.title, destination: p.destination, intro: p.intro, included: p.included, excluded: p.excluded, notes_customer: p.notes_customer },
          items: p.items.map((i) => ({ category: i.category, title: i.title, description: i.description, details: publicDetails(i.details as Record<string, string>), quantity: i.quantity })),
          days: p.days,
        };
        const leaks = findPrivateKeys(projection);
        if (leaks.length) throw new Error("Private pricing data would have been shown to the customer. Nothing was saved.");
        const hidden = p.items.filter((i) => num(i.unit_cost) > 0).length;
        return hidden ? `Supplier costs hidden on ${plural(hidden, "service")}` : "Nothing private to hide";
      },
    },
    {
      id: "save", label: "Generating the customer quotation", uninterruptible: true,
      run: async (c) => {
        let res: Awaited<ReturnType<typeof saveQuote>>;
        try { res = await saveQuote(c.payload!); } catch { throw new Error("Connection problem — check your internet and try again."); }
        if (!res.ok) throw new Error(res.error);
        c.id = res.id;
        c.src.onCreated?.(res.id);
        return "Saved as a draft — nothing sent";
      },
    },
    {
      id: "verify", label: "Completing final validation",
      run: async (c) => {
        let r: Awaited<ReturnType<typeof verifyGeneratedQuote>>;
        try { r = await verifyGeneratedQuote(c.id!, { items: c.payload!.items.length, days: c.payload!.days.length }); } catch { throw new Error("Connection problem during the final check. Try again."); }
        if (!r.ok) throw new Error(r.error);
        c.result = r.quote;
        return `${r.quote.reference} · customer page checked`;
      },
    },
  ];
}

type Phase = "running" | "success" | "error" | "send" | "sent";

/**
 * "Generate quotation": a centered progress modal driven by real work, then
 * a success screen with next actions. Nothing is sent without confirmation.
 */
export function GenerateQuotation({ source, onClosed }: { source: GenerateSource | null; onClosed: () => void }) {
  const router = useRouter();
  const STEPS = useRef(steps()).current;
  const ctx = useRef<Ctx | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [states, setStates] = useState<StepState[]>(() => initialStates(STEPS));
  const [locked, setLocked] = useState(false);
  const [phase, setPhase] = useState<Phase>("running");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { revealed, caughtUp } = useRevealedSteps(states);
  const [finished, setFinished] = useState(false);

  const run = useCallback(async (previous?: StepState[]) => {
    if (!ctx.current) return;
    const ac = new AbortController();
    abort.current = ac;
    setPhase("running"); setError(""); setFinished(false);
    const out = await runPipeline(STEPS, ctx.current, { signal: ac.signal, previous, onUpdate: (s, l) => { setStates(s); setLocked(l); } });
    setLocked(false);
    if (out.ok) { setFinished(true); return; }
    if (out.cancelled) return;
    setError(out.error);
    setPhase("error");
  }, [STEPS]);

  useEffect(() => {
    if (!source) return;
    ctx.current = { src: source };
    setStates(initialStates(STEPS));
    setSentTo(null); setMessage("");
    void run();
  }, [source, STEPS, run]);

  // Success only once the work is truly done AND every check is on screen.
  useEffect(() => { if (finished && caughtUp && phase === "running") setPhase("success"); }, [finished, caughtUp, phase]);

  const q = ctx.current?.result;
  const editorUrl = (id: string, preview = false) => `/dashboard/quotes/${id}${preview ? "?preview=1" : ""}`;

  function close() {
    const id = ctx.current?.id;
    if (phase === "running") {
      if (locked) return;
      abort.current?.abort();
    }
    onClosed();
    // Once the quotation exists, leaving the dialog opens it (prevents creating it twice from the form).
    if (id) router.push(editorUrl(id));
  }

  const link = q ? `${window.location.origin}/q/${q.public_token}` : "";
  async function copyLink() {
    try { await navigator.clipboard.writeText(link); } catch { return void toast.error("Couldn't copy — open the quotation and copy the link there."); }
    toast.success(q?.status === "draft" ? "Link copied — customers can open it once the quotation is sent." : "Customer link copied");
  }
  async function confirmSend() {
    if (!q) return;
    setSending(true);
    const email = Boolean(q.customer?.email);
    const r = await sendQuote(q.id, { email, message }).catch(() => ({ ok: false as const, error: "Connection problem — nothing was sent. Try again." }));
    setSending(false);
    if (!r.ok) return void toast.error(r.error);
    if (email && !r.emailed) toast.warning("Marked as sent, but the email could not be delivered.");
    setSentTo(email && r.emailed ? q.customer!.email! : null);
    ctx.current!.result = { ...q, status: "sent" };
    setPhase("sent");
  }

  const open = Boolean(source);
  const closable = !(phase === "running" && locked) && !sending;

  return (
    <ProcessingDialog open={open} label="Generating quotation" onClose={close} closable={closable}>
      {phase === "running" || phase === "error" ? (
        <div className="p-6">
          <ProcessingHeader title={phase === "error" ? "Couldn't finish the quotation" : "Generating your quotation"} states={states} revealed={revealed} busy={phase === "running"} failed={phase === "error"} />
          <ProgressChecklist className="mt-5" states={states} revealed={revealed} />
          {phase === "error" ? (
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t pt-4">
              {ctx.current?.id ? <Button variant="ghost" size="sm" onClick={close}>Open the quotation</Button> : <Button variant="ghost" size="sm" onClick={close}>Back to the form</Button>}
              <Button size="sm" autoFocus onClick={() => void run(states)}>Try again</Button>
            </div>
          ) : (
            <div className="mt-5 flex items-center justify-between gap-3 border-t pt-4">
              <p className="text-[11.5px] text-muted-foreground">{locked ? "Saving — this can't be interrupted." : "Nothing is sent to the customer."}</p>
              <Button variant="ghost" size="sm" onClick={close} disabled={locked}><Square className="size-3" /> Cancel</Button>
            </div>
          )}
        </div>
      ) : phase === "success" && q ? (
        <SuccessScreen q={q} onView={() => window.open(`/q/${q.public_token}`, "_blank", "noopener")} onPdf={() => window.open(`/q/${q.public_token}?print=1`, "_blank", "noopener")} onCopy={copyLink} onSend={() => setPhase("send")} onEdit={() => { onClosed(); router.push(editorUrl(q.id, true)); }} />
      ) : phase === "send" && q ? (
        <div className="tq-enter p-6">
          <button type="button" onClick={() => setPhase("success")} className="mb-3 inline-flex items-center gap-1 text-[12.5px] text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Back</button>
          <h2 className="text-[16px] font-semibold tracking-tight">Send to {q.customer?.full_name || "the customer"}?</h2>
          {q.customer?.email ? (
            <p className="mt-1 text-[13px] text-muted-foreground">TripQuote will email the quotation link to <b className="font-medium text-foreground">{q.customer.email}</b> and mark it as sent.</p>
          ) : (
            <p className="mt-1 text-[13px] text-muted-foreground">This customer has no email address. Confirming marks the quotation as sent so the link opens for them — then share the link yourself.</p>
          )}
          {q.customer?.email && <Textarea className="mt-4 min-h-[76px]" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Optional personal message…" maxLength={2000} aria-label="Personal message" />}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPhase("success")} disabled={sending}>Cancel</Button>
            <Button onClick={confirmSend} loading={sending} autoFocus>{!sending && (q.customer?.email ? <Mail className="size-4" /> : <Send className="size-4" />)} {q.customer?.email ? "Send email" : "Mark as sent"}</Button>
          </div>
        </div>
      ) : phase === "sent" && q ? (
        <div className="tq-enter flex flex-col items-center p-8 text-center" role="status">
          <SuccessMark size="md" intensity="standard" />
          <p className="mt-4 text-[16px] font-semibold tracking-tight">{sentTo ? `Sent to ${sentTo}` : "Marked as sent"}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">{sentTo ? "You'll see when they open it." : "The customer link now opens for them."}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={copyLink}><Copy className="size-4" /> Copy link</Button>
            <Button autoFocus onClick={() => { onClosed(); router.push(editorUrl(q.id)); }}>Open quotation</Button>
          </div>
        </div>
      ) : (
        <div className="p-6"><ErrorState message="Something unexpected happened." onRetry={() => void run(states)} /></div>
      )}
    </ProcessingDialog>
  );
}

function SuccessScreen({ q, onView, onPdf, onCopy, onSend, onEdit }: { q: GeneratedQuote; onView: () => void; onPdf: () => void; onCopy: () => void; onSend: () => void; onEdit: () => void }) {
  return (
    <div role="status" aria-live="polite">
      <div className="relative h-36">
        <div className="absolute inset-0 overflow-hidden">
          {q.cover_image_url ? (
            <img src={q.cover_image_url} alt="" className="tq-enter-fade h-full w-full object-cover" />
          ) : (
            <div className="tq-enter-fade h-full w-full bg-[radial-gradient(80%_120%_at_20%_0%,color-mix(in_srgb,var(--primary)_38%,transparent),transparent_60%),radial-gradient(70%_120%_at_100%_100%,color-mix(in_srgb,#7c6cf0_30%,transparent),transparent_60%)] bg-primary-soft" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
        </div>
        <div className="absolute inset-x-0 bottom-0 z-10 flex translate-y-1/2 justify-center"><span className="rounded-full bg-card p-1.5"><SuccessMark size="md" intensity="celebrate" /></span></div>
      </div>
      <div className="px-6 pt-9 pb-6 text-center">
        <p className="tq-enter text-[12px] font-medium tracking-wide text-success uppercase" style={{ ["--i" as string]: 2 }}>Quotation ready</p>
        <h2 className="tq-enter mt-1 text-[19px] font-semibold tracking-tight" style={{ ["--i" as string]: 3 }}>{q.title}</h2>
        <p className="tq-enter mt-1 flex items-center justify-center gap-1.5 text-[13px] text-muted-foreground" style={{ ["--i" as string]: 4 }}>
          {q.destination && <><MapPin className="size-3.5" />{q.destination} · </>}{q.reference}
        </p>
        {q.total > 0 ? (
          <>
            <p className="tq-enter mt-4 text-[28px] font-semibold tracking-tight tabular-nums" style={{ ["--i" as string]: 5 }}>{formatMoney(q.total, q.currency)}</p>
            <p className="tq-enter text-[11.5px] text-muted-foreground" style={{ ["--i" as string]: 5 }}>Customer price · supplier costs stay private</p>
          </>
        ) : (
          <p className="tq-enter mt-4 text-[13px] text-muted-foreground" style={{ ["--i" as string]: 5 }}>Price not set yet — add it in the editor before sending.</p>
        )}

        <div className="tq-enter mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3" style={{ ["--i" as string]: 6 }}>
          <Button variant="outline" size="sm" onClick={onView}><Eye className="size-3.5" /> View</Button>
          <Button variant="outline" size="sm" onClick={onPdf}><Download className="size-3.5" /> PDF</Button>
          <Button variant="outline" size="sm" onClick={onCopy} className="col-span-2 sm:col-span-1"><Copy className="size-3.5" /> Copy link</Button>
        </div>
        <div className="tq-enter mt-2 grid grid-cols-2 gap-2" style={{ ["--i" as string]: 7 }}>
          <Button variant="secondary" onClick={onEdit} autoFocus><PencilLine className="size-4" /> Continue editing</Button>
          <Button onClick={onSend}><Send className="size-4" /> Send to customer</Button>
        </div>
      </div>
    </div>
  );
}
