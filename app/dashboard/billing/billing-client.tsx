"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowRight, BellRing, Bot, Building2, Check, CheckCircle2, ChevronDown, CreditCard, Download, ExternalLink, FileText, HardDrive, Info,
  Lock, Mail, MapPin, Receipt, Sparkles, Users, UsersRound, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Dialog } from "@/components/ui/dialog";
import { PlanComparison } from "@/components/marketing/pricing-table";
import { PLANS, type PlanTier } from "@/lib/plans";
import { CAPABILITY_LABELS, COMING_SOON, KIND_LABEL, annualSavings, rank, type SubscriptionKind } from "@/lib/billing-rules";
import type { BillingSnapshot } from "@/lib/billing";
import { formatDate, formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { changePlan, listInvoices, openPaymentPortal, previewPlanChange, setCancelAtPeriodEnd, type ChangePreview, type InvoiceRow } from "./actions";

type Interval = "month" | "year";
interface Props {
  agency: { plan: PlanTier; interval: string | null; status: string; periodEnd: string | null; cancelAtPeriodEnd: boolean; hasSubscription: boolean; hasCustomer: boolean };
  kind: SubscriptionKind;
  manager: boolean;
  snapshot: BillingSnapshot;
  testMode: boolean;
  usage: { quotes: { used: number; limit: number | null; remaining: number | null; near: boolean; reached: boolean }; resetsOn: string; customers: number; members: number };
  notifications: { id: string; title: string; body: string | null; created_at: string; read_at: string | null; link: string | null }[];
  checkout: string | null;
  autoPlan: string | null;
  autoInterval: string | null;
}

async function checkout(plan: string, interval: Interval) {
  const res = await fetch("/api/stripe/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, interval }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) throw new Error("We couldn't open the secure checkout right now. Please try again.");
  window.location.href = data.url;
}

export function BillingCenter(p: Props) {
  const router = useRouter();
  const [yearly, setYearly] = useState(p.agency.interval === "year" || p.autoInterval === "year");
  const [confirm, setConfirm] = useState<{ plan: PlanTier; interval: Interval } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [pending, start] = useTransition();
  const plansRef = useRef<HTMLElement>(null);
  const autoStarted = useRef(false);
  const def = PLANS[p.agency.plan];
  const available = p.snapshot.available;
  const kindMeta = KIND_LABEL[p.kind];
  const canChange = p.manager && available;

  // Arriving from "Start with Professional" on the pricing page → straight to checkout
  useEffect(() => {
    if (autoStarted.current || !canChange || p.agency.hasSubscription || p.agency.plan !== "free") return;
    if (p.autoPlan === "professional" || p.autoPlan === "business") {
      autoStarted.current = true;
      checkout(p.autoPlan, p.autoInterval === "year" ? "year" : "month").catch((e) => toast.error(e.message));
    }
  }, [canChange, p.agency.hasSubscription, p.agency.plan, p.autoPlan, p.autoInterval]);

  const portal = (flow?: "payment_method_update") => start(async () => {
    const r = await openPaymentPortal(flow);
    if (r.ok) window.location.href = r.url; else toast.error(r.error);
  });

  const price = p.snapshot.subscription?.amount ?? (p.agency.interval === "year" ? def.yearly : p.agency.interval === "month" ? def.monthly : null);
  const priceCurrency = p.snapshot.subscription?.currency ?? "USD";
  const scrollToPlans = () => plansRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Plan & billing</h1>
          <p className="mt-1 text-sm text-muted-foreground">Your subscription, usage, payment details and invoices.</p>
        </div>
        {canChange && <Button variant="outline" size="sm" onClick={scrollToPlans}>Compare plans</Button>}
      </div>

      {/* Banners */}
      {p.checkout === "success" && <Banner tone="success" icon={CheckCircle2}>Payment received — your plan activates as soon as the payment provider confirms (usually a few seconds). Refresh if it hasn&apos;t updated.</Banner>}
      {p.checkout === "cancelled" && <Banner tone="info" icon={Info}>Checkout was cancelled. Nothing was charged.</Banner>}
      {p.kind === "past_due" && <Banner tone="danger" icon={AlertTriangle} action={p.manager && available && <Button size="sm" variant="outline" onClick={() => portal("payment_method_update")}>Update payment method</Button>}>Your last payment failed. Update your payment method to keep your plan.</Banner>}
      {!available && <Banner tone="info" icon={Info}>Online subscription management is temporarily unavailable. Your current plan is not affected. For changes, <Link href="/dashboard/support" className="font-medium underline">contact support</Link>.</Banner>}
      {available && !p.snapshot.reachable && <Banner tone="info" icon={Info}>Some billing details couldn&apos;t be loaded right now. Please refresh in a moment.</Banner>}
      {p.testMode && <Banner tone="info" icon={Info}>Test mode — use card 4242 4242 4242 4242 with any future date and any CVC. No real charges are made.</Banner>}
      {!p.manager && <Banner tone="info" icon={Lock}>Only the agency owner or an admin can change the plan or view invoices.</Banner>}

      {/* Subscription overview */}
      <section className="overflow-hidden rounded-xl border bg-card" aria-labelledby="sub-title">
        <div className="grid gap-px bg-border lg:grid-cols-[1.3fr_1fr]">
          <div className="bg-card p-6">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-medium text-muted-foreground">Current plan</p>
              <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", kindMeta.tone)}>{kindMeta.label}</span>
            </div>
            <h2 id="sub-title" className="mt-1 text-3xl font-semibold tracking-tight">{def.name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{def.tagline}</p>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
              <Fact label="Price">{p.kind === "complimentary" ? "Complimentary" : p.agency.plan === "free" ? "Free" : price !== null ? `${formatMoney(price, priceCurrency).replace(/\.00$/, "")}/${p.agency.interval === "year" ? "yr" : "mo"}` : "—"}</Fact>
              <Fact label="Billing">{p.kind === "complimentary" || p.kind === "free" ? "Not billed" : p.agency.interval === "year" ? "Annual" : p.agency.interval === "month" ? "Monthly" : "—"}</Fact>
              <Fact label={p.kind === "canceling" ? "Ends on" : p.kind === "trial" ? "Trial ends" : "Next billing"}>
                {p.kind === "trial" && p.snapshot.subscription?.trialEnd ? formatDate(p.snapshot.subscription.trialEnd) : p.agency.periodEnd && p.kind !== "complimentary" && p.kind !== "free" ? formatDate(p.agency.periodEnd) : "—"}
              </Fact>
              <Fact label="Started">{p.snapshot.subscription?.start ? formatDate(p.snapshot.subscription.start) : "—"}</Fact>
            </dl>
            {p.snapshot.nextInvoice && p.kind !== "canceling" && (
              <p className="mt-4 text-sm text-muted-foreground">Next charge: <b className="font-medium text-foreground">{formatMoney(p.snapshot.nextInvoice.amount, p.snapshot.nextInvoice.currency)}</b>{p.snapshot.nextInvoice.date && ` on ${formatDate(p.snapshot.nextInvoice.date)}`}</p>
            )}
            {p.kind === "complimentary" && <p className="mt-4 text-sm text-muted-foreground">This plan was assigned by the TripQuote team and isn&apos;t billed through a subscription.</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              {canChange && <Button size="sm" onClick={scrollToPlans}>Change plan</Button>}
              {canChange && p.agency.hasCustomer && <Button size="sm" variant="outline" onClick={() => portal()} loading={pending}>Manage subscription <ExternalLink className="size-3.5" /></Button>}
              {canChange && p.kind === "canceling" && <Button size="sm" variant="outline" onClick={() => start(async () => { const r = await setCancelAtPeriodEnd(false); if (r.ok) { toast.success("Subscription reactivated"); router.refresh(); } else toast.error(r.error); })}>Reactivate subscription</Button>}
              {canChange && (p.kind === "paid" || p.kind === "trial" || p.kind === "past_due") && <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setCancelOpen(true)}>Cancel subscription</Button>}
            </div>
          </div>
          <div className="bg-card p-6">
            <p className="mb-3 text-xs font-medium text-muted-foreground">Included in {def.name}</p>
            <ul className="space-y-2 text-sm">
              {def.quoteLimit === null ? <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />Unlimited quotations</li> : <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{def.quoteLimit} quotations per month</li>}
              {(Object.keys(CAPABILITY_LABELS) as (keyof typeof CAPABILITY_LABELS)[]).map((k) => (
                <li key={k} className={cn("flex gap-2", !def.can[k] && "text-muted-foreground/60")}>
                  {def.can[k] ? <Check className="mt-0.5 size-4 shrink-0 text-primary" /> : <X className="mt-0.5 size-4 shrink-0" />}
                  <span>{CAPABILITY_LABELS[k]}{COMING_SOON.has(k) && def.can[k] && <Soon />}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Usage */}
      <section className="rounded-xl border bg-card" aria-labelledby="usage-title">
        <header className="border-b px-6 py-4"><h2 id="usage-title" className="text-[15px] font-semibold tracking-tight">Usage & limits</h2><p className="text-[13px] text-muted-foreground">Only the limits your plan actually has.</p></header>
        <div className="grid gap-px bg-border sm:grid-cols-2 xl:grid-cols-3">
          <Usage icon={FileText} label="Quotations this month" value={p.usage.quotes.limit === null ? `${p.usage.quotes.used}` : `${p.usage.quotes.used} of ${p.usage.quotes.limit}`} meter={p.usage.quotes.limit !== null ? p.usage.quotes.used / p.usage.quotes.limit : null} sub={p.usage.quotes.limit === null ? "Unlimited on your plan" : p.usage.quotes.reached ? `Limit reached — resets ${formatDate(p.usage.resetsOn, "en", { day: "numeric", month: "short" })}` : `${p.usage.quotes.remaining} left · resets ${formatDate(p.usage.resetsOn, "en", { day: "numeric", month: "short" })}`} warn={p.usage.quotes.near} />
          <Usage icon={Users} label="Customers" value={def.can.customers ? String(p.usage.customers) : "Not included"} sub={def.can.customers ? "Unlimited" : "Available on Professional"} />
          <Usage icon={UsersRound} label="Team members" value={String(p.usage.members)} sub={def.can.team ? "Team invitations are coming soon" : "Multiple members on Business (coming soon)"} />
          <Usage icon={Bot} label="AI itinerary drafts" value={def.can.ai ? "Included" : "Not included"} sub={def.can.ai ? "Up to 10 drafts per hour" : "Available on Business"} />
          <Usage icon={HardDrive} label="Image storage" value="No quota" sub="Images up to 5 MB each" />
          <Usage icon={Sparkles} label="Premium features" value={`${Object.values(def.can).filter(Boolean).length} of ${Object.keys(def.can).length}`} sub={p.agency.plan === "business" ? "Everything is included" : "See plans below"} />
        </div>
        {p.usage.quotes.near && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-amber-50/60 px-6 py-3 text-sm dark:bg-amber-950/20">
            <p>{p.usage.quotes.reached ? "You've used all free quotations this month." : "You have 1 free quotation left this month."} You can wait until {formatDate(p.usage.resetsOn, "en", { day: "numeric", month: "long" })}, or upgrade for unlimited quotations.</p>
            {canChange && <Button size="sm" onClick={scrollToPlans}>See plans</Button>}
          </div>
        )}
      </section>

      {/* Plans */}
      <section ref={plansRef} id="plans" className="scroll-mt-6" aria-labelledby="plans-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div><h2 id="plans-title" className="text-lg font-semibold tracking-tight">Plans</h2><p className="text-[13px] text-muted-foreground">Prices in USD. Change or cancel any time.</p></div>
          <div className="inline-flex items-center rounded-full border bg-card p-1 text-sm" role="radiogroup" aria-label="Billing period">
            <button role="radio" aria-checked={!yearly} onClick={() => setYearly(false)} className={cn("rounded-full px-4 py-1.5 transition", !yearly && "bg-foreground text-background")}>Monthly</button>
            <button role="radio" aria-checked={yearly} onClick={() => setYearly(true)} className={cn("rounded-full px-4 py-1.5 transition", yearly && "bg-foreground text-background")}>Annual</button>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {Object.values(PLANS).map((pl) => {
            const interval: Interval = yearly ? "year" : "month";
            const isCurrent = pl.id === p.agency.plan && (pl.id === "free" || p.agency.interval === interval || p.kind === "complimentary");
            const perMonth = yearly ? Math.round((pl.yearly / 12) * 100) / 100 : pl.monthly;
            const savings = annualSavings(pl);
            const dir = rank(pl.id) > rank(p.agency.plan) ? "Upgrade" : rank(pl.id) < rank(p.agency.plan) ? "Downgrade" : yearly ? "Switch to annual" : "Switch to monthly";
            return (
              <article key={pl.id} className={cn("relative flex flex-col rounded-xl border bg-card p-6", isCurrent && "border-primary ring-1 ring-primary", pl.id === "professional" && !isCurrent && "border-foreground/20")}>
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">{pl.name}</h3>
                  {isCurrent ? <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-medium text-primary">Current plan</span> : pl.id === "professional" ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">Recommended</span> : null}
                </div>
                <p className="mt-1 min-h-10 text-[13px] text-muted-foreground">{pl.tagline}</p>
                <p className="mt-4 flex items-baseline gap-1"><span className="text-3xl font-semibold tracking-tight tabular-nums">${Number.isInteger(perMonth) ? perMonth : perMonth.toFixed(2)}</span><span className="text-sm text-muted-foreground">/month</span></p>
                <p className="h-5 text-xs text-muted-foreground">{pl.monthly === 0 ? "Free forever" : yearly ? `$${pl.yearly} billed yearly · save $${savings}` : `or $${pl.yearly}/year (save $${savings})`}</p>
                <ul className="my-5 space-y-2 text-sm">
                  {pl.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" /><span>{f}{(f === "Multiple team members" || f === "Custom domain") && <Soon />}</span></li>)}
                </ul>
                <div className="mt-auto">
                  {isCurrent ? <Button variant="secondary" className="w-full" disabled>Your current plan</Button>
                    : !canChange ? <Button variant="outline" className="w-full" disabled>{p.manager ? "Unavailable right now" : "Owner or admin only"}</Button>
                    : pl.id === "free" ? (p.agency.hasSubscription ? <Button variant="outline" className="w-full" onClick={() => setCancelOpen(true)}>Downgrade to Free</Button> : <Button variant="outline" className="w-full" disabled>Free plan</Button>)
                    : <Button className="w-full" variant={rank(pl.id) > rank(p.agency.plan) ? "default" : "outline"} onClick={() => setConfirm({ plan: pl.id, interval })}>{dir}</Button>}
                </div>
              </article>
            );
          })}
        </div>
        <details className="group mt-4 overflow-hidden rounded-xl border bg-card">
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 text-sm font-medium">Compare all features <ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" /></summary>
          <div className="border-t"><PlanComparison current={p.agency.plan} /></div>
        </details>
      </section>

      {/* Payment & invoices (managers only) */}
      {p.manager && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <section id="payment" className="scroll-mt-6 rounded-xl border bg-card" aria-labelledby="pay-title">
            <header className="flex items-center justify-between border-b px-6 py-4">
              <div><h2 id="pay-title" className="text-[15px] font-semibold tracking-tight">Payment details</h2><p className="flex items-center gap-1 text-[13px] text-muted-foreground"><Lock className="size-3" /> Handled by our secure payment provider</p></div>
              {available && p.agency.hasCustomer && <Button size="sm" variant="outline" onClick={() => portal("payment_method_update")} loading={pending}>Update</Button>}
            </header>
            <div className="space-y-4 p-6 text-sm">
              {!available ? <p className="text-muted-foreground">Payment details can&apos;t be shown right now.</p> : !p.agency.hasCustomer ? <p className="text-muted-foreground">No payment method on file. You&apos;ll add one at checkout when you choose a paid plan.</p> : (
                <>
                  <Row icon={CreditCard} label="Payment method">
                    {p.snapshot.paymentMethod ? <span>{cap(p.snapshot.paymentMethod.brand)} •••• {p.snapshot.paymentMethod.last4} <span className={cn("text-muted-foreground", p.snapshot.paymentMethod.expiringSoon && "font-medium text-amber-700 dark:text-amber-400")}>· expires {String(p.snapshot.paymentMethod.expMonth).padStart(2, "0")}/{p.snapshot.paymentMethod.expYear}{p.snapshot.paymentMethod.expiringSoon && " (soon)"}</span></span> : <span className="text-muted-foreground">None on file</span>}
                  </Row>
                  <Row icon={Mail} label="Billing email">{p.snapshot.details?.email ?? <span className="text-muted-foreground">—</span>}</Row>
                  <Row icon={Building2} label="Company">{p.snapshot.details?.name ?? <span className="text-muted-foreground">—</span>}</Row>
                  <Row icon={MapPin} label="Billing address">{p.snapshot.details?.address ?? <span className="text-muted-foreground">—</span>}</Row>
                  <Row icon={Receipt} label="Tax ID">{p.snapshot.details?.taxIds.length ? p.snapshot.details.taxIds.join(", ") : <span className="text-muted-foreground">—</span>}</Row>
                  <p className="text-xs text-muted-foreground">Card numbers are never stored by TripQuote. Edit details on the secure page via <b className="font-medium">Update</b>.</p>
                </>
              )}
            </div>
          </section>
          <Invoices available={available && p.agency.hasCustomer} />
        </div>
      )}

      {/* Notifications */}
      <section className="rounded-xl border bg-card" aria-labelledby="bn-title">
        <header className="border-b px-6 py-4"><h2 id="bn-title" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight"><BellRing className="size-4 text-muted-foreground" /> Billing notifications</h2></header>
        {p.notifications.length === 0 ? <p className="px-6 py-6 text-sm text-muted-foreground">Payments, renewals and plan changes will appear here. You&apos;ll also receive them by email.</p> : (
          <ul className="divide-y">
            {p.notifications.map((n) => (
              <li key={n.id} className="flex items-start gap-3 px-6 py-3 text-sm">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-border" : "bg-primary")} aria-hidden />
                <div className="min-w-0 flex-1"><p className="font-medium">{n.title}</p>{n.body && <p className="text-muted-foreground">{n.body}</p>}</div>
                <span className="shrink-0 text-xs text-muted-foreground"><RelativeTime iso={n.created_at} /></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirm && <ConfirmChange target={confirm} hasSubscription={p.agency.hasSubscription && p.kind !== "complimentary"} onClose={() => setConfirm(null)} onDone={() => { setConfirm(null); router.refresh(); }} />}
      <CancelDialog open={cancelOpen} onClose={() => setCancelOpen(false)} plan={p.agency.plan} periodEnd={p.agency.periodEnd} onDone={() => { setCancelOpen(false); router.refresh(); }} />
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const Soon = () => <span className="ms-1.5 rounded-full bg-amber-100 px-1.5 py-px align-middle text-[10px] font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">Soon</span>;

function Banner({ tone, icon: Icon, children, action }: { tone: "success" | "danger" | "info"; icon: typeof Info; children: React.ReactNode; action?: React.ReactNode }) {
  const t = { success: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200", danger: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200", info: "border bg-muted/50 text-foreground" }[tone];
  return <div className={cn("flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm", t)} role={tone === "danger" ? "alert" : "status"}><Icon className="size-4 shrink-0" /><p className="min-w-0 flex-1">{children}</p>{action}</div>;
}
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 font-medium">{children}</dd></div>;
}
function Row({ icon: Icon, label, children }: { icon: typeof Info; label: string; children: React.ReactNode }) {
  return <div className="flex gap-3"><Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><div className="break-words">{children}</div></div></div>;
}
function Usage({ icon: Icon, label, value, sub, meter, warn }: { icon: typeof Info; label: string; value: string; sub: string; meter?: number | null; warn?: boolean }) {
  return (
    <div className="bg-card px-6 py-4">
      <p className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      {meter !== undefined && meter !== null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={Math.round(meter * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
          <div className={cn("h-full rounded-full", warn ? "bg-amber-500" : "bg-primary")} style={{ width: `${Math.min(100, meter * 100)}%` }} />
        </div>
      )}
      <p className={cn("mt-1.5 text-xs text-muted-foreground", warn && "text-amber-700 dark:text-amber-400")}>{sub}</p>
    </div>
  );
}

function ConfirmChange({ target, hasSubscription, onClose, onDone }: { target: { plan: PlanTier; interval: Interval }; hasSubscription: boolean; onClose: () => void; onDone: () => void }) {
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => { previewPlanChange(target).then((r) => (r.ok ? setPreview(r.preview) : setError(r.error))); }, [target]);
  const pl = PLANS[target.plan];
  const go = () => start(async () => {
    if (!hasSubscription || preview?.mode === "checkout") {
      try { await checkout(target.plan, target.interval); } catch (e) { toast.error((e as Error).message); }
      return;
    }
    const r = await changePlan(target);
    if (r.ok) { toast.success(`You're now on ${pl.name}`); onDone(); } else toast.error(r.error);
  });
  return (
    <Dialog open onClose={onClose} title={`Change to ${pl.name} · ${target.interval === "year" ? "annual" : "monthly"}`} description="Review the details before confirming."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={go} loading={pending} disabled={!preview}>{preview?.mode === "update" ? "Confirm change" : "Continue to secure checkout"} <ArrowRight className="size-4" /></Button></>}>
      {error ? <p className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p> : !preview ? <div className="h-40 animate-pulse rounded-lg bg-muted" /> : (
        <div className="space-y-4 text-sm">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border p-4">
            <div><dt className="text-xs text-muted-foreground">New price</dt><dd className="font-semibold">{formatMoney(preview.newPrice, preview.currency).replace(/\.00$/, "")}/{target.interval === "year" ? "year" : "month"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Takes effect</dt><dd className="font-semibold">{preview.mode === "update" ? "Immediately" : "When checkout completes"}</dd></div>
            {preview.mode === "update" && <>
              <div><dt className="text-xs text-muted-foreground">Charged now (prorated)</dt><dd className="font-semibold">{formatMoney(preview.dueNow ?? 0, preview.currency)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Next billing</dt><dd className="font-semibold">{preview.nextAmount !== null ? formatMoney(preview.nextAmount, preview.currency) : "—"}{preview.nextDate && <span className="block text-xs font-normal text-muted-foreground">on {formatDate(preview.nextDate)}</span>}</dd></div>
            </>}
          </dl>
          {preview.mode === "update" && <p className="text-xs text-muted-foreground">Prorated amounts are calculated by our payment provider for the rest of your current period. Unused time on your old plan is credited.</p>}
          {preview.gained.length > 0 && <div><p className="mb-1.5 text-xs font-medium text-muted-foreground">You gain</p><ul className="space-y-1">{preview.gained.map((g) => <li key={g} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" />{g}</li>)}</ul></div>}
          {preview.lost.length > 0 && <div><p className="mb-1.5 text-xs font-medium text-muted-foreground">You lose</p><ul className="space-y-1">{preview.lost.map((g) => <li key={g} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-danger" />{g}</li>)}</ul><p className="mt-2 text-xs text-muted-foreground">Your quotations, customers and settings are kept.</p></div>}
        </div>
      )}
    </Dialog>
  );
}

function CancelDialog({ open, onClose, plan, periodEnd, onDone }: { open: boolean; onClose: () => void; plan: PlanTier; periodEnd: string | null; onDone: () => void }) {
  const [pending, start] = useTransition();
  const lost = (Object.keys(CAPABILITY_LABELS) as (keyof typeof CAPABILITY_LABELS)[]).filter((k) => PLANS[plan].can[k] && !PLANS.free.can[k]).map((k) => CAPABILITY_LABELS[k]);
  return (
    <Dialog open={open} onClose={onClose} title="Cancel subscription" description="You keep everything until the end of the period you paid for."
      footer={<><Button variant="ghost" onClick={onClose}>Keep my plan</Button><Button variant="danger" loading={pending} onClick={() => start(async () => { const r = await setCancelAtPeriodEnd(true); if (r.ok) { toast.success("Your subscription will end at the period end"); onDone(); } else toast.error(r.error); })}>Cancel at period end</Button></>}>
      <div className="space-y-3 text-sm">
        <p>Your {PLANS[plan].name} plan stays active until <b>{periodEnd ? formatDate(periodEnd) : "the end of the current period"}</b>, then your agency moves to Free. You won&apos;t be charged again.</p>
        <div><p className="mb-1.5 text-xs font-medium text-muted-foreground">After that you&apos;ll lose</p><ul className="space-y-1">{["Unlimited quotations (Free includes 3 per month)", ...lost].map((l) => <li key={l} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{l}</li>)}</ul></div>
        <p className="text-muted-foreground">All quotations, customers and settings are kept. You can reactivate any time before the end date.</p>
      </div>
    </Dialog>
  );
}

function Invoices({ available }: { available: boolean }) {
  const [rows, setRows] = useState<InvoiceRow[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<"" | "paid" | "open" | "void">("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const load = async (after?: string) => {
    setLoading(true);
    const r = await listInvoices({ startingAfter: after, status });
    setLoading(false);
    if (!r.ok) return setError(r.error);
    setRows((prev) => (after ? [...(prev ?? []), ...r.invoices] : r.invoices));
    setHasMore(r.hasMore);
  };
  useEffect(() => { if (available) void load(); else setRows([]); }, [available, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const tone = (s: string) => (s === "paid" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : s === "open" ? "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "bg-muted text-muted-foreground");
  return (
    <section id="invoices" className="scroll-mt-6 rounded-xl border bg-card" aria-labelledby="inv-title">
      <header className="flex items-center justify-between gap-3 border-b px-6 py-4">
        <h2 id="inv-title" className="text-[15px] font-semibold tracking-tight">Invoices</h2>
        {available && <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="h-8 w-32 text-xs" aria-label="Filter invoices"><option value="">All</option><option value="paid">Paid</option><option value="open">Open</option><option value="void">Void</option></Select>}
      </header>
      {error ? <p className="px-6 py-6 text-sm text-muted-foreground">{error}</p> : rows === null ? <div className="m-6 h-24 animate-pulse rounded-lg bg-muted" /> : rows.length === 0 ? <p className="px-6 py-6 text-sm text-muted-foreground">{available ? "No invoices yet." : "Invoices appear here once you have a paid subscription."}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground"><tr><th className="px-6 py-2 font-medium">Invoice</th><th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 font-medium">Plan</th><th className="px-3 py-2 text-end font-medium">Amount</th><th className="px-3 py-2 font-medium">Status</th><th className="px-6 py-2"><span className="sr-only">Download</span></th></tr></thead>
            <tbody className="divide-y">
              {rows.map((i) => (
                <tr key={i.id}>
                  <td className="px-6 py-2.5 font-mono text-xs">{i.number ?? "—"}</td>
                  <td className="px-3 py-2.5">{formatDate(i.date)}</td>
                  <td className="max-w-[200px] truncate px-3 py-2.5 text-muted-foreground" title={i.description}>{i.description}</td>
                  <td className="px-3 py-2.5 text-end tabular-nums">{formatMoney(i.amount, i.currency)}</td>
                  <td className="px-3 py-2.5"><span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium capitalize", tone(i.status))}>{i.status}</span></td>
                  <td className="px-6 py-2.5 text-end">{i.pdf ? <a href={i.pdf} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"><Download className="size-3.5" /> PDF</a> : i.url ? <a href={i.url} target="_blank" rel="noreferrer" className="text-xs font-medium text-primary hover:underline">View</a> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMore && <div className="border-t px-6 py-2.5"><Button variant="ghost" size="sm" loading={loading} onClick={() => void load(rows.at(-1)!.id)}>Load more</Button></div>}
        </div>
      )}
    </section>
  );
}
