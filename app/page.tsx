import type { Metadata } from "next";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight, Check, CreditCard, Download, Fingerprint, KeyRound, Link2, Lock, Play, Puzzle, ShieldCheck, Users, Wallet,
} from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";
import { PricingTable } from "@/components/marketing/pricing-table";
import { LazyAiShowcase, LazyBento, LazyCustomerShowcase, LazyHeroDemo, LazyProductTour, LazySandbox } from "@/components/marketing/lazy";
import { BeforeAfter, HowItWorks, MiniQuoteLoop } from "@/components/marketing/sections";
import { Solutions } from "@/components/marketing/solutions";
import { IntegrationsHub } from "@/components/marketing/integrations-hub";
import { RevealObserver } from "@/components/marketing/reveal";
import { Button } from "@/components/ui/button";
import { PLANS } from "@/lib/plans";
import { CURRENCIES } from "@/lib/currency";
import { AI_OWN_KEY_CEILING, AI_PLAN, aiRequestsFor, liveExtensions } from "@/lib/marketing";
import { hubNodes } from "@/lib/marketing-server";
import { appUrl } from "@/lib/utils";

// Re-check integration availability (OAuth apps being registered) every hour.
export const revalidate = 3600;

const TITLE = "TripQuote — The smarter workspace for travel agencies";
const DESCRIPTION = "Create beautiful travel quotations, manage customers, automate workflows and grow your travel business — all from one intelligent workspace with Smart Paste, TripQuote AI and integrations.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", title: TITLE, description: DESCRIPTION, siteName: "TripQuote" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const HUB_IDS = ["whatsapp-business", "google-calendar", "gmail", "stripe", "zapier", "telegram", "make", "google-drive", "microsoft-outlook", "paypal", "google-sheets", "deepl"];

const FAQ_PRICING = [
  { q: "Can I change plans or cancel at any time?", a: "Yes. Upgrade, downgrade or cancel from Billing in your workspace. Cancelling keeps your paid features until the end of the period you have paid for." },
  { q: "How does the quotation limit work?", a: `The Free plan includes ${PLANS.free.quoteLimit} quotations per calendar month. Professional and Business include unlimited quotations.` },
  { q: "What are AI requests?", a: `Every AI action — a quotation draft, an itinerary, a review, a message or a Copilot answer — uses one request. ${AI_PLAN.name} includes ${aiRequestsFor(AI_PLAN.id).toLocaleString("en-US")} requests per month with TripQuote's AI, resetting on the 1st. You can connect your own Anthropic, OpenAI or Gemini key instead. Smart Paste, daily briefings and follow-up suggestions don't use requests.` },
  { q: "How much do I save with annual billing?", a: "Annual plans cost ten times the monthly price — two months free." },
  { q: "How are payments processed?", a: "Subscriptions are processed by Stripe. Card details never touch TripQuote's servers." },
];

const FAQ = [
  { q: "Can my clients see my supplier costs or margins?", a: "No. Costs and profit are stored in private tables that only your agency can read. Customer pages are produced by a dedicated function that never selects cost fields." },
  { q: "Do my clients need an account to view a quotation?", a: "No. Each quotation gets a unique, unguessable link. Clients open it on any device, accept online or request changes, and can download a PDF on paid plans." },
  { q: "What does Smart Paste do with the text I paste?", a: "It runs in your browser and only extracts what is literally in the text — destination, dates, travelers, hotel, meals, transfers, flights and prices. Nothing is guessed, and you confirm every field." },
  { q: "Does TripQuote AI send anything to my clients?", a: "No. AI results are drafts for you to review. Nothing is priced, saved or sent automatically, and customer emails and phone numbers are removed before a request reaches the AI provider." },
  { q: "Which currencies and languages are supported?", a: `${CURRENCIES.map((c) => c.code).join(", ")}. Customer quotation pages are available in English, Arabic and Hebrew with full right-to-left layout.` },
  { q: "Is the demo on this page real?", a: "The demonstrations use the real interface, pricing engine and customer page with fictional sample data, in an isolated environment. Nothing is saved, sent or tracked." },
];

const SECURITY: { icon: LucideIcon; t: string; b: string }[] = [
  { icon: Fingerprint, t: "Secure authentication", b: "Hashed passwords, verified sessions, rate-limited sign-in and optional two-factor authentication with an authenticator app." },
  { icon: ShieldCheck, t: "Workspace data isolation", b: "Database row-level security keeps every agency's quotations, customers and library separate." },
  { icon: Users, t: "User permissions", b: "Owner, admin and agent roles decide who can change settings, billing and extensions." },
  { icon: Lock, t: "Private financial information", b: "Supplier costs and margins live in private tables and never reach a customer page." },
  { icon: KeyRound, t: "Secure integrations", b: "Integration credentials are encrypted on the server, OAuth uses PKCE and webhooks are signed." },
  { icon: Link2, t: "Unguessable quotation links", b: "Each proposal has its own long random link. Nobody can browse other quotations." },
  { icon: Wallet, t: "Payments by Stripe", b: "Card details are handled by Stripe and never touch TripQuote's servers." },
  { icon: Download, t: "Data protection controls", b: "Export your data or delete your account from Settings. Messaging consent is recorded per customer." },
];

function Eyebrow({ n, children, light }: { n: string; children: React.ReactNode; light?: boolean }) {
  return (
    <p className={`flex items-center gap-2.5 font-mono text-[11.5px] tracking-[0.12em] uppercase ${light ? "text-white/55" : "text-muted-foreground"}`}>
      <span className={light ? "text-[#a99cff]" : "text-primary"}>{n}</span>
      <span className={`h-px w-6 ${light ? "bg-white/25" : "bg-border"}`} aria-hidden />
      {children}
    </p>
  );
}

function SectionHead({ n, eyebrow, title, accent, body, center, light, id }: { n: string; eyebrow: string; title: string; accent?: string; body?: string; center?: boolean; light?: boolean; id?: string }) {
  return (
    <div data-reveal className={center ? "mx-auto max-w-2xl text-center [&>p:first-child]:justify-center" : "max-w-2xl"}>
      <Eyebrow n={n} light={light}>{eyebrow}</Eyebrow>
      <h2 id={id} className="mt-4 text-[2rem] leading-[1.08] font-semibold tracking-[-0.035em] text-balance sm:text-[2.6rem]">
        {title}{accent && <> <span className="font-display font-normal italic tracking-[-0.02em]">{accent}</span></>}
      </h2>
      {body && <p className={`mt-4 text-[16.5px] leading-relaxed text-pretty ${light ? "text-white/60" : "text-muted-foreground"}`}>{body}</p>}
    </div>
  );
}

export default function LandingPage() {
  const nodes = hubNodes(HUB_IDS);
  const allNodes = hubNodes();
  const availableIntegrations = allNodes.filter((n) => n.status === "available").length;
  const extensionsLive = liveExtensions().length;

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "TripQuote",
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Travel agency software",
      operatingSystem: "Web",
      url: appUrl(),
      description: DESCRIPTION,
      offers: Object.values(PLANS).map((p) => ({ "@type": "Offer", name: p.name, price: String(p.monthly), priceCurrency: "USD" })),
      featureList: ["Travel quotation builder", "Smart Paste supplier import", "AI itinerary drafts", "Customer management", "Quotation tracking", "Branded customer pages", "Integrations and automations"],
    },
    { "@context": "https://schema.org", "@type": "Organization", name: "TripQuote", url: appUrl(), logo: appUrl("/icon.svg"), email: "support@tripquote.app" },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [...FAQ_PRICING, ...FAQ].map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  ];

  const faqList = (list: { q: string; a: string }[]) => (
    <div className="divide-y rounded-2xl border bg-card">
      {list.map((f) => (
        <details key={f.q} className="group px-5 py-4 sm:px-6 [&[open]_.faq-a]:grid-rows-[1fr]">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium transition-colors hover:text-primary">
            {f.q}
            <span className="grid size-6 shrink-0 place-items-center rounded-full border text-muted-foreground transition-transform duration-300 group-open:rotate-45" aria-hidden>+</span>
          </summary>
          <div className="faq-a grid grid-rows-[0fr] transition-[grid-template-rows] duration-300"><p className="overflow-hidden pt-2.5 text-[14px] leading-relaxed text-muted-foreground">{f.a}</p></div>
        </details>
      ))}
    </div>
  );

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <RevealObserver />
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="overflow-x-clip">
        {/* ── Hero ─────────────────────────────────────────────── */}
        <section className="relative">
          <div className="bg-architect pointer-events-none absolute inset-x-0 top-0 h-[760px] opacity-70" aria-hidden />
          <div className="relative mx-auto max-w-[1200px] px-5 pt-12 sm:pt-16">
            <div className="mx-auto max-w-[860px] text-center">
              <Link href="/changelog" className="group inline-flex animate-[blur-in_700ms_cubic-bezier(0.2,0.7,0.2,1)_both] items-center gap-2 rounded-full border bg-card/70 py-1 ps-1 pe-3 text-[12.5px] text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground">
                <span className="rounded-full bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">New</span>
                <span className="sm:hidden">TripQuote AI & Extensions</span><span className="hidden sm:inline">TripQuote AI and the Extensions Marketplace</span>
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <h1 className="mt-6 animate-[blur-in_800ms_cubic-bezier(0.2,0.7,0.2,1)_both] text-[2.6rem] leading-[1.02] font-semibold tracking-[-0.045em] text-balance [animation-delay:80ms] sm:text-[3.8rem] lg:text-[4.4rem]">
                The smarter workspace for <span className="font-display font-normal italic tracking-[-0.03em]">travel agencies.</span>
              </h1>
              <p className="mx-auto mt-6 max-w-[640px] animate-[blur-in_800ms_cubic-bezier(0.2,0.7,0.2,1)_both] text-[17px] leading-relaxed text-muted-foreground text-pretty [animation-delay:160ms] sm:text-[18.5px]">
                Create beautiful travel quotations, manage customers, automate workflows, and grow your travel business — all from one intelligent workspace.
              </p>
              <div className="mt-8 flex animate-[blur-in_800ms_cubic-bezier(0.2,0.7,0.2,1)_both] flex-col items-center justify-center gap-3 [animation-delay:240ms] sm:flex-row">
                <Button asChild size="lg" className="group h-12 w-full px-6 sm:w-auto"><Link href="/signup">Get started <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></Link></Button>
                <Button asChild size="lg" variant="outline" className="h-12 w-full bg-card/70 px-6 backdrop-blur sm:w-auto"><a href="#live-demo"><Play className="size-4" /> Explore live demo</a></Button>
              </div>
              <p className="mt-4 animate-[blur-in_800ms_cubic-bezier(0.2,0.7,0.2,1)_both] text-[12.5px] text-muted-foreground [animation-delay:300ms]">Free plan · No credit card required</p>
            </div>

            <div id="demo" className="mx-auto mt-12 max-w-[1120px] scroll-mt-20 animate-[blur-in_1000ms_cubic-bezier(0.2,0.7,0.2,1)_both] [animation-delay:360ms] sm:mt-14">
              <h2 className="sr-only">Product demonstration</h2>
              <LazyHeroDemo />
            </div>

            {/* Verifiable facts instead of logos we haven't earned */}
            <ul className="mx-auto mt-16 grid max-w-[1120px] grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border text-center sm:grid-cols-4">
              {[
                [String(extensionsLive), "extensions to turn on"],
                [String(availableIntegrations), "integrations available today"],
                [String(CURRENCIES.length), "currencies on every quotation"],
                ["3", "customer languages, incl. RTL"],
              ].map(([v, l]) => (
                <li key={l} className="bg-background px-4 py-5"><p className="text-[1.6rem] font-semibold tracking-tight tabular-nums">{v}</p><p className="mt-0.5 text-[12.5px] text-muted-foreground">{l}</p></li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── Product tour ─────────────────────────────────────── */}
        <section id="product" className="scroll-mt-16">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead center n="01" eyebrow="Product tour" title="One workspace." accent="Every part of the job." body="Pick an area to see the interface — and what it changes for your agency." />
            <div className="mt-12"><LazyProductTour /></div>
          </div>
        </section>

        {/* ── AI ───────────────────────────────────────────────── */}
        <section id="ai" className="dark scroll-mt-16 bg-[#0b0c0f] text-white [color-scheme:dark]">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <div className="grid items-end gap-8 lg:grid-cols-[1.1fr_0.9fr]">
              <SectionHead light n="02" eyebrow="TripQuote AI" title="Less manual work." accent="More intelligent travel planning." />
              <p data-reveal className="text-[16px] leading-relaxed text-white/60">
                TripQuote AI turns requests and supplier messages into drafts you can send — itineraries, quotations, reviews and customer messages. It never invents prices and never sends anything on its own. Available on the {AI_PLAN.name} plan.
              </p>
            </div>
            <div className="mt-12"><LazyAiShowcase allowance={aiRequestsFor(AI_PLAN.id)} planName={AI_PLAN.name} ownKeyCeiling={AI_OWN_KEY_CEILING} /></div>
          </div>
        </section>

        {/* ── Features ─────────────────────────────────────────── */}
        <section id="features" className="scroll-mt-16 bg-sidebar">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead n="03" eyebrow="Features" title="Everything a travel business runs on," accent="working together." body="Each card is a small, working piece of the product. Hover, tap and try them." />
            <div className="mt-14"><LazyBento /></div>
          </div>
        </section>

        {/* ── How it works ─────────────────────────────────────── */}
        <section id="how-it-works" className="scroll-mt-16">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead center n="04" eyebrow="How it works" title="Three steps from enquiry" accent="to answer." />
            <div className="mt-14"><HowItWorks /></div>
          </div>
        </section>

        {/* ── Customer experience ──────────────────────────────── */}
        <section id="customer" className="scroll-mt-16 border-y bg-sidebar">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead n="05" eyebrow="What your customers receive" title="Not a PDF." accent="A travel page they'll remember." body="A fast, branded page with the itinerary, hotels, flights, inclusions and one clear price — on any device, with online acceptance." />
            <div className="mt-14"><LazyCustomerShowcase /></div>
          </div>
        </section>

        {/* ── Integrations ─────────────────────────────────────── */}
        <section id="integrations" className="scroll-mt-16">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead center n="06" eyebrow="Extensions & integrations" title="Connected to the tools" accent="you already use." body="Messaging, payments, calendars and automation platforms around one workspace. Every status below is live — nothing is shown as available before you can connect it." />
            <div data-reveal className="mt-14"><IntegrationsHub nodes={nodes} /></div>
            <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="group h-11"><Link href="/integrations"><Puzzle className="size-4" /> Explore the Extensions Marketplace <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></Link></Button>
            </div>
          </div>
        </section>

        {/* ── Before / after ───────────────────────────────────── */}
        <section id="compare" className="border-y bg-sidebar">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead center n="07" eyebrow="Why switch" title="From scattered tools" accent="to one workspace." />
            <div className="mt-12"><BeforeAfter /></div>
          </div>
        </section>

        {/* ── Sandbox ──────────────────────────────────────────── */}
        <section id="live-demo" className="scroll-mt-16">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead n="08" eyebrow="Live demo" title="Build a sample quotation" accent="right now." body="No sign-up. Choose a trip, set a price and see exactly what your customer would receive. It runs in your browser — nothing is saved or sent." />
            <div data-reveal className="mt-12"><LazySandbox /></div>
          </div>
        </section>

        {/* ── Solutions ────────────────────────────────────────── */}
        <section id="solutions" className="scroll-mt-16 border-t bg-sidebar">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead n="09" eyebrow="Solutions" title="Built for every kind of" accent="travel business." body="The same workspace, shaped to how you sell." />
            <div className="mt-12"><Solutions /></div>
          </div>
        </section>

        {/* ── Pricing ──────────────────────────────────────────── */}
        <section id="pricing" className="scroll-mt-16">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <SectionHead center n="10" eyebrow="Pricing" title="Simple plans." accent="Transparent limits." body="Start free. Upgrade when TripQuote is closing deals for you." />
            <div data-reveal className="mt-12"><PricingTable /></div>
            <p className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><CreditCard className="size-4" /> Secure payments by Stripe · Cancel anytime · Prices in USD</p>
            <div className="mx-auto mt-16 max-w-3xl">
              <h3 className="mb-5 text-center text-[1.25rem] font-semibold tracking-tight">Pricing questions</h3>
              {faqList(FAQ_PRICING)}
            </div>
          </div>
        </section>

        {/* ── Trust & security ─────────────────────────────────── */}
        <section id="security" className="dark scroll-mt-16 bg-[#0b0c0f] text-white [color-scheme:dark]">
          <div className="mx-auto max-w-[1200px] px-5 py-24 sm:py-32">
            <div className="grid items-end gap-8 lg:grid-cols-[1.1fr_0.9fr]">
              <SectionHead light n="11" eyebrow="Trust, privacy & security" title="Your business data," accent="protected by design." />
              <p data-reveal className="text-[16px] leading-relaxed text-white/60">These are the protections built into TripQuote today, described plainly — no badges or certifications we haven&apos;t earned.</p>
            </div>
            <ul className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
              {SECURITY.map((f, i) => (
                <li key={f.t} data-reveal style={{ "--reveal-delay": `${i * 50}ms` } as React.CSSProperties} className="bg-[#0d0e12] p-6 transition-colors hover:bg-[#121319]">
                  <f.icon className="size-5 text-[#9db1ff]" />
                  <h3 className="mt-4 font-medium">{f.t}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-white/55">{f.b}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ── FAQ ──────────────────────────────────────────────── */}
        <section id="faq" className="scroll-mt-16">
          <div className="mx-auto max-w-3xl px-5 py-24 sm:py-32">
            <SectionHead center n="12" eyebrow="FAQ" title="Questions," accent="answered." />
            <div data-reveal className="mt-10">{faqList(FAQ)}</div>
            <p className="mt-6 text-center text-[14px] text-muted-foreground">More in the <Link href="/help" className="font-medium text-foreground underline-offset-4 hover:underline">Help Center</Link> or <Link href="/contact" className="font-medium text-foreground underline-offset-4 hover:underline">contact us</Link>.</p>
          </div>
        </section>

        {/* ── Final CTA ────────────────────────────────────────── */}
        <section className="px-5 pb-24">
          <div data-reveal className="grain relative mx-auto grid max-w-[1200px] items-center gap-10 overflow-hidden rounded-3xl bg-[#0b0c0f] px-7 py-14 text-white sm:px-12 sm:py-16 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="bg-architect pointer-events-none absolute inset-0 opacity-30" aria-hidden />
            <div className="relative">
              <h2 className="text-[2.2rem] leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-[3rem]">Your next quotation <span className="font-display font-normal italic">starts here.</span></h2>
              <p className="mt-4 max-w-md text-[16px] leading-relaxed text-white/65">Everything your travel agency needs to create, manage, and grow — in one intelligent workspace.</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="group h-12 bg-white px-6 text-[#0f1117] hover:bg-white/90"><Link href="/signup">Get started <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></Link></Button>
                <a href="#demo" className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-white/15 px-5 text-sm font-medium text-white/85 transition-colors hover:bg-white/5 hover:text-white"><Play className="size-4" /> Explore demo</a>
              </div>
              <p className="mt-5 flex items-center gap-2 text-xs text-white/55"><Check className="size-3.5" /> Free plan · No credit card required</p>
            </div>
            <div className="relative"><MiniQuoteLoop /></div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}

