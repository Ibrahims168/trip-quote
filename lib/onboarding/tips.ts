/**
 * Contextual learning: a small first-visit introduction per feature, and
 * "what's new" announcements for significant releases. Each is shown at
 * most once — dismissing it (or finishing its tour) stores its id.
 */
import { routeMatches, type Caps } from "./tours";

export interface FeatureIntro {
  id: string;
  /** Route pattern (see routeMatches). */
  route: string;
  /** Feature id recorded in `seen` when the page is opened (feeds the checklist). */
  feature: string;
  title: string;
  body: string;
  /** Example input, shown in a code-style box. */
  example?: string;
  shortcut?: string;
  tour?: string;
  guide?: string;
  when?: (c: Caps) => boolean;
}

export const FEATURE_INTROS: FeatureIntro[] = [
  {
    id: "intro:quick-create", route: "/dashboard/quotes/new", feature: "quick-create",
    title: "Start from a supplier message",
    body: "Paste an offer from a supplier, an email or a WhatsApp message into Smart Paste and apply the details — or just fill in the choices below.",
    example: "Hilton Bangkok, 12–19 March, 2 adults, BB, private transfers, USD 1,450",
    tour: "first-quote", guide: "smart-paste",
  },
  {
    id: "intro:editor", route: "/dashboard/quotes/:quote", feature: "editor",
    title: "The quotation editor",
    body: "Everything saves automatically. Add services, build the itinerary and open the live preview to see the customer's view.",
    shortcut: "Ctrl + S save · Ctrl + Z undo · Ctrl + . preview",
    tour: "quote-builder", guide: "quotation-editor",
  },
  {
    id: "intro:smart-import", route: "/dashboard/ai/import", feature: "smart-import",
    title: "Smart Import reads your documents",
    body: "Drop a flight confirmation, hotel reservation or supplier offer — or paste a screenshot — and check the services it finds. For plain text, Smart Paste in Quick create is instant and free.",
    example: "Screenshot of an airline confirmation email",
    tour: "smart-import", guide: "smart-import",
  },
  {
    id: "intro:ai", route: "/dashboard/ai", feature: "ai",
    title: "Describe the trip, get a draft",
    body: "Paste a customer's request and TripQuote AI drafts the quotation — you review every detail and set the prices.",
    example: "Family of 4 to Dubai, 5 nights in April, 4-star near the beach, budget around $6,000",
    shortcut: "Ctrl + J opens the Copilot on any page",
    tour: "ai-assistant", guide: "ai-assistant",
    when: (c) => c.ai !== "off",
  },
  {
    id: "intro:customers", route: "/dashboard/customers", feature: "customers",
    title: "Your customers in one place",
    body: "Add customers by hand or import a CSV. Segments and follow-up reminders are worked out from their quotations.",
    shortcut: "N add customer · / search",
    tour: "customers", guide: "customers",
  },
  {
    id: "intro:library", route: "/dashboard/library", feature: "library",
    title: "Reuse what you sell often",
    body: "Save hotels, transfers, activities and policies once, then insert them into any quotation with “From library”.",
    tour: "library", guide: "library",
  },
  {
    id: "intro:calendar", route: "/dashboard/calendar", feature: "calendar",
    title: "Your trips by date",
    body: "Departures, returns, follow-ups and expiry dates come straight from your quotations — nothing to enter twice.",
    tour: "calendar", guide: "calendar",
  },
  {
    id: "intro:analytics", route: "/dashboard/analytics", feature: "analytics",
    title: "How your quotations convert",
    body: "Conversion, win rate and revenue update as customers respond to your quotations.",
    tour: "analytics", guide: "analytics",
  },
  {
    id: "intro:marketplace", route: "/dashboard/extensions", feature: "marketplace",
    title: "Connect your tools",
    body: "Bring WhatsApp, calendars and payments into TripQuote, and switch features on or off for your agency.",
    tour: "marketplace", guide: "marketplace",
  },
  {
    id: "intro:settings", route: "/dashboard/settings", feature: "settings",
    title: "Make every quotation yours",
    body: "Your logo, colours, contact details and default terms appear on every quotation you send.",
    tour: "settings", guide: "agency-setup",
  },
];

export interface Announcement {
  id: string;
  title: string;
  body: string;
  /** YYYY-MM-DD. Only people who started before this date see it. */
  releasedAt: string;
  href: string;
  cta: string;
}

/** Significant releases. Add an entry when shipping something people should know about. */
export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: "news:learning-center", releasedAt: "2026-12-03",
    title: "New: Learning Center and guided tours",
    body: "Step-by-step guides and interactive tours for every part of TripQuote — including a practice quotation on sample data.",
    href: "/dashboard/support/learn", cta: "Open the Learning Center",
  },
];

export function introFor(pathname: string, search: string, caps: Caps): FeatureIntro | null {
  return FEATURE_INTROS.find((i) => routeMatches(i.route, pathname, search) && (!i.when || i.when(caps))) ?? null;
}

/**
 * Announcements for someone who was already using TripQuote when the feature
 * shipped. New people get the full onboarding instead, so they never see these.
 */
export function pendingAnnouncements(input: { startedAt: string | null; existingUser: boolean; dismissed: string[] }): Announcement[] {
  return ANNOUNCEMENTS.filter((a) => !input.dismissed.includes(a.id) && (input.existingUser || (input.startedAt !== null && input.startedAt.slice(0, 10) < a.releasedAt)));
}
