import type { Metadata } from "next";
import Link from "next/link";
import { Activity, BookOpen, LifeBuoy, Mail } from "lucide-react";
import { createPublicClient } from "@/lib/supabase/public";
import { PageIntro } from "@/components/marketing/page-intro";

export const metadata: Metadata = { title: "Contact", description: "Get in touch with the TripQuote team." };
export const revalidate = 600;

export default async function Contact() {
  const supabase = createPublicClient();
  const { data } = await supabase.from("platform_settings").select("value").eq("key", "support_email").maybeSingle();
  const email = typeof data?.value === "string" && data.value.includes("@") ? data.value : "support@tripquote.app";
  const cards = [
    { icon: Mail, t: "Email us", b: "Questions about TripQuote, sales or partnerships.", href: `mailto:${email}`, cta: email },
    { icon: LifeBuoy, t: "Existing customers", b: "Open a support request from your dashboard — we reply there and by email.", href: "/login?next=/dashboard/support", cta: "Open a request" },
    { icon: BookOpen, t: "Help Center", b: "Step-by-step guides for every part of the product.", href: "/help", cta: "Browse guides" },
    { icon: Activity, t: "System status", b: "Live checks and incident updates.", href: "/status", cta: "View status" },
  ];
  return (
    <>
      <PageIntro eyebrow="Contact" title="Talk to the TripQuote team" body="We read every message. Customers with an account get the fastest answers through Support in the dashboard." />
      <div className="mx-auto grid max-w-4xl gap-4 px-5 pb-24 sm:grid-cols-2">
        {cards.map((c) => (
          <Link key={c.t} href={c.href} className="group rounded-2xl border bg-card p-6 transition-[border-color,transform] hover:-translate-y-0.5 hover:border-primary/30">
            <c.icon className="size-5 text-primary" />
            <h2 className="mt-4 font-semibold">{c.t}</h2>
            <p className="mt-1.5 text-sm text-muted-foreground">{c.b}</p>
            <p className="mt-4 text-sm font-medium text-primary group-hover:underline">{c.cta} →</p>
          </Link>
        ))}
      </div>
    </>
  );
}
