import type { Metadata } from "next";
import Link from "next/link";
import { Eye, Lock, Sparkles } from "lucide-react";
import { PageIntro } from "@/components/marketing/page-intro";

export const metadata: Metadata = { title: "About TripQuote", description: "TripQuote is quotation and proposal software for travel agents, agencies and tour operators." };

const PRINCIPLES = [
  { icon: Sparkles, t: "Remove the repetitive work", b: "Agents should spend their time understanding travelers, not retyping supplier emails into Word templates." },
  { icon: Lock, t: "Protect the business", b: "Costs and margins belong to the agency. They stay private by design, and every agency's data is isolated." },
  { icon: Eye, t: "Be honest", b: "No invented statistics, fake reviews or features that don't exist yet. When something is coming, we say so." },
];

export default function About() {
  return (
    <>
      <PageIntro eyebrow="About" title="Software that sells trips, not spreadsheets." body="TripQuote is the workspace travel professionals use to create proposals, price trips, manage customers and get quotations accepted." />
      <div className="mx-auto max-w-4xl px-5 pb-24">
        <div className="grid gap-4 sm:grid-cols-3">
          {PRINCIPLES.map((p) => (
            <div key={p.t} className="rounded-2xl border bg-card p-6">
              <p.icon className="size-5 text-primary" />
              <h2 className="mt-4 font-semibold">{p.t}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.b}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 space-y-4 text-[16px] leading-relaxed text-muted-foreground">
          <p>Most travel quotations are still assembled by hand: a supplier message here, a spreadsheet for the margin, a document template, a PDF attachment and a WhatsApp thread to follow up. It is slow, error-prone and it looks the same as everyone else&apos;s.</p>
          <p>TripQuote brings that work into one flow. Quick Create and Smart Paste build the first draft, pricing is calculated automatically, and customers receive a branded, interactive page they can accept online — in English, Arabic or Hebrew.</p>
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/signup" className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">Start free</Link>
          <Link href="/contact" className="rounded-lg border px-5 py-2.5 text-sm font-medium hover:bg-muted">Contact us</Link>
        </div>
      </div>
    </>
  );
}
