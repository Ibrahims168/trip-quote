import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Puzzle } from "lucide-react";
import { PageIntro } from "@/components/marketing/page-intro";
import { BrandTile } from "@/components/integrations/brand";
import { StatusDot, STATUS_HINT, STATUS_LABEL } from "@/components/marketing/status";
import { Button } from "@/components/ui/button";
import { INTEGRATIONS, INTEGRATION_CATEGORIES, type IntegrationCategory } from "@/lib/integrations/catalog";
import { CATEGORIES as EXT_CATEGORIES, EXTENSIONS } from "@/lib/extensions/registry";
import { PLANS } from "@/lib/plans";
import type { HubStatus } from "@/lib/marketing";
import { integrationStatus } from "@/lib/marketing-server";
import { cn } from "@/lib/utils";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Integrations & extensions",
  description: "Connect TripQuote to WhatsApp, Telegram, Stripe, Zapier, Make and more, and turn on extensions like profit management, activity tracking and TripQuote AI. Every status is shown honestly.",
  alternates: { canonical: "/integrations" },
};

const ORDER: IntegrationCategory[] = ["messaging", "payments", "automation", "productivity", "files", "travel-data"];
const planLabel = (p: keyof typeof PLANS) => (p === "free" ? "All plans" : `${PLANS[p].name} plan`);

function Status({ status }: { status: HubStatus }) {
  return (
    <span title={STATUS_HINT[status]} className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", status === "available" ? "text-emerald-700 dark:text-emerald-400" : status === "development" ? "text-sky-700 dark:text-sky-400" : "text-muted-foreground")}>
      <StatusDot status={status} className="size-1.5" />{STATUS_LABEL[status]}
    </span>
  );
}

export default function IntegrationsPage() {
  const withStatus = INTEGRATIONS.map((d) => ({ d, status: integrationStatus(d) }));
  const counts = { available: 0, development: 0, planned: 0 } as Record<HubStatus, number>;
  withStatus.forEach((x) => counts[x.status]++);
  const extAvailable = EXTENSIONS.filter((e) => e.availability !== "coming_soon");
  const extPlanned = EXTENSIONS.filter((e) => e.availability === "coming_soon");

  return (
    <>
      <PageIntro eyebrow="Integrations & extensions" title="Connect the tools your agency already uses." body="Integrations link TripQuote to outside services. Extensions are features you turn on inside your workspace. Statuses below come straight from the product.">
        <div className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[13px] text-muted-foreground">
          {(["available", "development", "planned"] as HubStatus[]).map((s) => <span key={s} className="inline-flex items-center gap-2"><StatusDot status={s} /><b className="font-medium text-foreground tabular-nums">{counts[s]}</b> {STATUS_LABEL[s].toLowerCase()}</span>)}
        </div>
      </PageIntro>

      <div className="mx-auto max-w-[1200px] px-5 pb-24">
        <nav aria-label="Categories" className="mb-10 flex flex-wrap justify-center gap-1.5">
          {ORDER.map((c) => <a key={c} href={`#${c}`} className="rounded-full border bg-card px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground">{INTEGRATION_CATEGORIES[c]}</a>)}
          <a href="#extensions" className="rounded-full border border-foreground bg-foreground px-3 py-1.5 text-[13px] text-background">Extensions</a>
        </nav>

        {ORDER.map((c) => {
          const list = withStatus.filter((x) => x.d.category === c);
          if (!list.length) return null;
          return (
            <section key={c} id={c} className="scroll-mt-24 border-t py-10">
              <h2 className="text-[1.35rem] font-semibold tracking-tight">{INTEGRATION_CATEGORIES[c]}</h2>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {list.map(({ d, status }) => (
                  <li key={d.id} className={cn("flex flex-col rounded-2xl border bg-card p-5", status === "planned" && "bg-card/60")}>
                    <div className="flex items-start gap-3">
                      <BrandTile brand={d.brand} className={status === "planned" ? "opacity-60 grayscale" : undefined} />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{d.name}</p>
                        <p className="text-[12px] text-muted-foreground">by {d.vendor} · {planLabel(d.plan)}</p>
                      </div>
                      <Status status={status} />
                    </div>
                    <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">{d.tagline}</p>
                    <ul className="mt-3 space-y-1.5 text-[13px]">
                      {d.capabilities.slice(0, 3).map((cap) => <li key={cap} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-primary" />{cap}</li>)}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <section id="extensions" className="scroll-mt-24 border-t py-10">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-[1.35rem] font-semibold tracking-tight">Extensions</h2>
              <p className="mt-1 max-w-xl text-[14px] text-muted-foreground">Owners and admins turn these on and off in the Marketplace. Each one lists exactly what data it can access.</p>
            </div>
          </div>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[...extAvailable, ...extPlanned].map((e) => {
              const soon = e.availability === "coming_soon";
              return (
                <li key={e.id} className={cn("rounded-2xl border bg-card p-5", soon && "bg-card/60")}>
                  <div className="flex items-start gap-3">
                    <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", soon && "opacity-60")} style={{ background: `color-mix(in srgb, ${e.accent} 14%, transparent)`, color: e.accent }}><e.icon className="size-5" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{e.name}</p>
                      <p className="text-[12px] text-muted-foreground">{EXT_CATEGORIES[e.category]} · {planLabel(e.plan)}</p>
                    </div>
                    <Status status={soon ? "planned" : "available"} />
                  </div>
                  <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground">{e.tagline}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="mt-6 flex flex-col items-center gap-4 rounded-3xl border bg-card px-6 py-12 text-center">
          <Puzzle className="size-7 text-primary" />
          <h2 className="text-[1.6rem] font-semibold tracking-tight">Open the Marketplace in your workspace</h2>
          <p className="max-w-md text-[14.5px] text-muted-foreground">Connect integrations, turn on extensions and build automations from <b className="font-medium text-foreground">Marketplace</b> in the sidebar.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button asChild size="lg" className="group"><Link href="/signup">Get started free <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/login?next=%2Fdashboard%2Fextensions">Sign in to the Marketplace</Link></Button>
          </div>
        </div>
      </div>
    </>
  );
}
