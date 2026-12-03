import type { Metadata } from "next";
import { PageIntro } from "@/components/marketing/page-intro";

export const metadata: Metadata = { title: "Changelog", description: "New features and improvements shipped in TripQuote." };

/** Only features that exist in the product. Newest first. */
const ENTRIES: { month: string; title: string; tag: "New" | "Improved"; points: string[] }[] = [
  {
    month: "December 2026", tag: "New", title: "Help Center, support conversations and billing center",
    points: [
      "Public Help Center with searchable step-by-step guides",
      "Support requests with references, attachments, replies, close/reopen and satisfaction ratings",
      "Plan & billing page: usage, plan changes with a clear preview, invoices and secure payment management",
      "In-app notifications for billing and support",
      "Live system status with incident history",
    ],
  },
  {
    month: "December 2026", tag: "Improved", title: "Account menu, keyboard shortcuts and a collapsible sidebar",
    points: ["Account menu with appearance (light, dark, system)", "Keyboard shortcuts sheet — press ? anywhere in the dashboard", "Collapsible sidebar that remembers your choice"],
  },
  {
    month: "December 2026", tag: "New", title: "Quotations and Customers workspaces",
    points: ["Pipeline board with drag-and-drop between stages", "Filters, saved views and bulk actions", "Customer import, tags, follow-ups and full profiles"],
  },
  {
    month: "December 2026", tag: "New", title: "Smart builder",
    points: ["Quick Create — a full quotation from a few choices", "Smart Paste — supplier messages become structured fields", "Split-screen editor with live customer preview, autosave and undo", "Agency library of hotels, services and packages", "Command menu (Ctrl/⌘ K)"],
  },
  {
    month: "December 2026", tag: "New", title: "TripQuote launches",
    points: ["Quotations with private costs and automatic margins", "Branded customer pages in English, Arabic and Hebrew", "Online acceptance and change requests", "Six currencies"],
  },
];

export default function Changelog() {
  return (
    <>
      <PageIntro eyebrow="Changelog" title="What we shipped" body="New features and improvements to TripQuote, newest first." />
      <ol className="relative mx-auto max-w-3xl px-5 pb-24">
        {ENTRIES.map((e, i) => (
          <li key={i} className="relative grid gap-4 pb-12 sm:grid-cols-[150px_1fr]">
            <div className="text-sm text-muted-foreground sm:pt-1 sm:text-end">{e.month}</div>
            <div className="relative border-s ps-6 sm:ps-8">
              <span className="absolute top-2 -start-[5px] size-2.5 rounded-full bg-primary ring-4 ring-background" aria-hidden />
              <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${e.tag === "New" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{e.tag}</span>
              <h2 className="mt-2 text-xl font-semibold tracking-tight">{e.title}</h2>
              <ul className="mt-3 space-y-1.5 text-[15px] text-muted-foreground">
                {e.points.map((p) => <li key={p} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />{p}</li>)}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
