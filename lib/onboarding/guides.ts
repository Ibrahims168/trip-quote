/**
 * Learning Center guides. Only features that exist in the product are
 * documented here; a guide with `tour` gets a "Start tour" button.
 * Keep steps short and literal — they name real buttons and pages.
 */
import type { Caps, TourCategory } from "./tours";

export type GuideCategory = TourCategory | "shortcuts";

export const GUIDE_CATEGORIES: Record<GuideCategory, { title: string; blurb: string }> = {
  "getting-started": { title: "Getting started", blurb: "Your workspace, profile and first steps" },
  quotations: { title: "Creating quotations", blurb: "Quick create, the editor, pricing and sharing" },
  customers: { title: "Managing customers", blurb: "Add, import and follow up with travelers" },
  ai: { title: "AI Assistant", blurb: "Drafts, itineraries and messages with TripQuote AI" },
  "smart-import": { title: "Smart Import", blurb: "Supplier messages, screenshots and PDFs" },
  packages: { title: "Travel packages", blurb: "Your library and reusable packages" },
  calendar: { title: "Calendar and follow-ups", blurb: "Departures, reminders and expiries" },
  analytics: { title: "Analytics", blurb: "Conversion, revenue and trends" },
  extensions: { title: "Extensions", blurb: "Integrations, automations and the API" },
  branding: { title: "Branding and customization", blurb: "Logo, colours, templates and defaults" },
  shortcuts: { title: "Tips and keyboard shortcuts", blurb: "Work faster with the keyboard" },
};
export const GUIDE_ORDER = Object.keys(GUIDE_CATEGORIES) as GuideCategory[];

export interface Guide {
  slug: string;
  title: string;
  category: GuideCategory;
  summary: string;
  minutes: number;
  /** Interactive tour that teaches this guide in the app. */
  tour?: string;
  /** Where the feature lives. */
  href?: string;
  steps: string[];
  tips?: string[];
  keywords?: string;
  /** Shown as a note when the person can't use it right now (plan, role). */
  note?: (c: Caps) => string | null;
  /** Renders the shared keyboard-shortcut table. */
  shortcuts?: boolean;
}

const managersOnly = (c: Caps) => (c.canManage ? null : "Only owners and admins can change these settings. Ask your agency owner if something needs updating.");
const aiNote = (c: Caps) => (c.ai === "on" ? null : c.ai === "upsell" ? "TripQuote AI is part of the Business plan." : "The AI Assistant extension is turned off for your workspace.");

export const GUIDES: Guide[] = [
  // Getting started
  {
    slug: "welcome", title: "A tour of your workspace", category: "getting-started", minutes: 2, tour: "home", href: "/dashboard/home",
    summary: "Where everything lives: Home, the sidebar, the command menu and help.",
    steps: [
      "Home is your starting point. Type in the command box to search, open a page or describe a trip.",
      "Quick actions start the things you do most. Recent work lets you continue a draft in one click.",
      "The sidebar starts with AI Workspace (your chats and Smart Import), then Workspace (Overview, Quotations, Customers, Calendar, Tasks), Tools (Travel packages, Library & templates, Extensions), Business (Analytics) and Help. Fold any section, or pin the pages you use most to the top.",
      "Press Ctrl + K (⌘ K on Mac) on any page to open the command menu.",
    ],
    keywords: "home dashboard sidebar navigation overview start",
  },
  {
    slug: "agency-setup", title: "Set up your agency profile and branding", category: "getting-started", minutes: 3, tour: "settings", href: "/dashboard/settings",
    summary: "Name, contact details, logo, colours and preferred currency.",
    steps: [
      "Open Branding & settings from the sidebar (or the setup assistant from Help & support).",
      "Under Brand, set your agency name, upload a logo and choose your brand colour.",
      "Under Contact & social, add the email, phone or WhatsApp customers should use.",
      "Under Pricing & numbering, choose the preferred currency for new quotations and your default markup.",
      "Click Save. Every new quotation and customer page uses these settings.",
    ],
    note: managersOnly,
    keywords: "profile logo colour color currency contact settings setup",
  },
  // Quotations
  {
    slug: "first-quotation", title: "Create your first quotation", category: "quotations", minutes: 5, tour: "first-quote", href: "/dashboard/quotes/new",
    summary: "Customer, destination, dates, services, price, preview and sharing.",
    steps: [
      "Click New quotation (or press N). Quick create opens.",
      "Choose the destination, arrival date and number of nights, then who's travelling.",
      "Pick the hotel type, meal plan, transfers and anything else included, such as flights or tours.",
      "Enter the selling price. Add the supplier cost to see your profit — it is never shown to the customer.",
      "Optionally choose or add the customer, then click Generate quotation. It's saved as a draft.",
      "In the editor, add flight numbers and hotel details, review the itinerary and open Preview.",
      "When you're happy, share it from the Send to customer panel.",
    ],
    tips: ["Prefer to learn without touching real data? Try the practice quotation with sample data."],
    keywords: "new quote create quick create draft",
  },
  {
    slug: "practice-quotation", title: "Practice with sample data", category: "quotations", minutes: 4, tour: "first-quote-practice", href: "/dashboard/quotes/new?practice=1",
    summary: "Walk through a quotation on sample data. Nothing is saved or sent.",
    steps: [
      "Start the practice tour. Quick create opens with a clearly labelled practice banner.",
      "Change anything you like — the sample customer, destination, dates or price.",
      "Click Preview practice quotation to see the real customer page built from the sample.",
      "Leave practice mode at any time. No quotation or customer record is created and nothing is sent.",
    ],
    keywords: "sandbox practice sample demo tutorial safe",
  },
  {
    slug: "quotation-editor", title: "Using the full quotation editor", category: "quotations", minutes: 3, tour: "quote-builder", href: "/dashboard/quotes/new?mode=advanced",
    summary: "Services, itinerary, terms, pricing, preview and autosave.",
    steps: [
      "Open any quotation, or choose Advanced editor from Quick create.",
      "Add services with the Flight, Hotel, Transfer, Activity and other buttons — or insert them From library.",
      "Build the day-by-day itinerary; drag days to reorder them.",
      "Fill in inclusions, payment terms and the cancellation policy (your defaults are pre-filled).",
      "Changes save automatically. Use Undo and Redo freely.",
    ],
    tips: ["Ctrl + S saves, Ctrl + Z undoes, Ctrl + . opens the live preview."],
    keywords: "editor builder services itinerary terms undo autosave",
  },
  {
    slug: "pricing-and-margins", title: "Prices, markups and profit", category: "quotations", minutes: 2, href: "/dashboard/quotes",
    summary: "Supplier costs, markup, discounts, tax and private profit.",
    steps: [
      "Each service has a unit cost (private) and a unit price (what the customer pays).",
      "In Price calculation, enter a markup and click Apply to set every price to cost + markup.",
      "Add a discount (amount or %) and a tax rate if needed.",
      "Choose whether customers see the price of each service or only the total.",
      "Profit and margin are shown only to your team, with a warning if the margin is below your minimum.",
    ],
    note: (c) => (c.profit ? null : "The profit box appears when the Profit Manager extension is on."),
    keywords: "price markup margin profit cost discount tax",
  },
  {
    slug: "share-and-track", title: "Share a quotation and track responses", category: "quotations", minutes: 2, href: "/dashboard/quotes",
    summary: "Links, email, WhatsApp, views, acceptances and change requests.",
    steps: [
      "Open a saved quotation. The Send to customer panel shows its private link.",
      "Copy the link, click Email quotation, or Share via WhatsApp. Nothing is sent until you click.",
      "Customers can accept, decline or request changes from their page.",
      "The Activity card shows when it was sent, opened and answered. Change requests also appear on Home.",
    ],
    note: (c) => (c.tracking === "on" ? null : c.tracking === "upsell" ? "Seeing when customers open a quotation is part of the Professional plan." : "View tracking is off — turn on Quotation Activity Tracking in Extensions."),
    keywords: "send share email whatsapp link track views accept decline",
  },
  {
    slug: "compare-quotations", title: "Compare quotations side by side", category: "quotations", minutes: 1, href: "/dashboard/quotes/compare",
    summary: "Put two or more quotations next to each other.",
    steps: [
      "Press Ctrl + K and choose Compare quotations side by side — or press M on the Overview.",
      "Pick up to three quotations to compare.",
      "Dates, services and totals are shown side by side.",
    ],
    keywords: "compare side by side options",
  },
  // Customers
  {
    slug: "customers", title: "Add and organise customers", category: "customers", minutes: 2, tour: "customers", href: "/dashboard/customers",
    summary: "Profiles, segments, search and history.",
    steps: [
      "Open Customers and click Add customer (or press N on that page).",
      "The tabs group customers into segments based on their quotations, including those that need a follow-up.",
      "Search by name, email, phone, country or tag.",
      "Open a customer for their details, travel preferences and every quotation.",
    ],
    keywords: "customer client crm segment profile",
  },
  {
    slug: "import-customers", title: "Import customers from a spreadsheet", category: "customers", minutes: 2, href: "/dashboard/customers",
    summary: "Bring your list from Excel, Google Sheets or another CRM.",
    steps: [
      "Export your list as a CSV file.",
      "In Customers, click Import and choose the file.",
      "Match each column to a TripQuote field.",
      "Check the preview — invalid rows and duplicates are flagged — then import.",
    ],
    keywords: "import csv excel spreadsheet upload",
  },
  // AI
  {
    slug: "ai-assistant", title: "Get started with the AI workspace", category: "ai", minutes: 2, tour: "ai-assistant", href: "/dashboard/home?tool=ask",
    summary: "Ask questions, draft quotations and itineraries, and find anything from Home.",
    steps: [
      "Open Home and type in the composer — for example “Show my revenue this month” or “Find customers traveling next week”. These are free.",
      "Paste a customer request to get a quotation draft, or ask for “a 10-day Japan itinerary”. AI requests are confirmed before they run.",
      "Results appear as cards: open a draft beside the chat, edit it and send it to the quotation editor to add prices and save.",
      "Attach screenshots or PDFs of confirmations to read them, or choose Write a message for emails and WhatsApp in English, Hebrew or Arabic.",
      "Your chats are saved under Home in the sidebar. Everything is a draft — AI never sets prices or sends messages by itself.",
    ],
    note: aiNote,
    keywords: "ai assistant copilot draft generate gpt",
  },
  {
    slug: "ai-copilot", title: "The Copilot inside a quotation", category: "ai", minutes: 1, href: "/dashboard/quotes",
    summary: "Review a quotation and draft its itinerary without leaving it.",
    steps: [
      "Open a quotation and press Ctrl + J (or click Review in the top bar).",
      "Ask for a review to find missing details, or for an itinerary draft.",
      "Results are inserted as normal edits — Ctrl + Z undoes them.",
    ],
    note: aiNote,
    keywords: "copilot review ctrl j",
  },
  // Smart Import
  {
    slug: "smart-paste", title: "Turn a supplier message into a quotation", category: "smart-import", minutes: 2, tour: "smart-import", href: "/dashboard/quotes/new",
    summary: "Paste an email or WhatsApp message and apply the details.",
    steps: [
      "Click New quotation. The Smart Paste box is at the top.",
      "Paste the supplier's message — for example “Hilton Bangkok, 12–19 March, 2 adults, BB, USD 1,450”.",
      "TripQuote picks out the destination, dates, travelers, hotel, meal plan, transfers, flights and price.",
      "Untick anything you don't want, then click Apply. Check the selections before creating.",
    ],
    tips: ["Smart Paste runs in your browser and uses no AI credits."],
    keywords: "smart paste supplier message email whatsapp parse text",
  },
  {
    slug: "smart-import", title: "Import screenshots and PDFs", category: "smart-import", minutes: 2, tour: "smart-import", href: "/dashboard/home?tool=import",
    summary: "Read flight and hotel confirmations with TripQuote AI.",
    steps: [
      "On Home, drop up to five screenshots or PDFs into the AI composer (or choose Smart Import mode and paste the offer text).",
      "Optionally add a note about what to take, then send. Smart Import asks before using an AI request.",
      "Check each service card. Unclear details are flagged, never guessed — edit, remove, approve or re-read any of them.",
      "Choose a new or existing quotation and add the services.",
    ],
    note: aiNote,
    keywords: "smart import screenshot pdf confirmation ocr extract",
  },
  // Packages
  {
    slug: "library", title: "Build your library", category: "packages", minutes: 2, tour: "library", href: "/dashboard/library",
    summary: "Save hotels, transfers, activities and policies you sell often.",
    steps: [
      "Open Library & templates and use + Add to save an item.",
      "In any quotation, click Save to library on a service to keep it.",
      "Insert saved items with From library in the editor.",
      "Star favourites to keep them at the top.",
    ],
    keywords: "library hotel transfer activity policy reuse",
  },
  {
    slug: "packages", title: "Save and reuse whole packages", category: "packages", minutes: 1, href: "/dashboard/packages",
    summary: "Turn a finished quotation into a reusable package.",
    steps: [
      "Open a quotation and choose ••• → Save as reusable package.",
      "Start a new quotation from it with Use saved package on Home, or from Travel packages.",
      "The new quotation gets the package's services and itinerary — adjust dates and prices as needed.",
    ],
    keywords: "package template reuse saved",
  },
  // Calendar
  {
    slug: "calendar", title: "Use the calendar", category: "calendar", minutes: 1, tour: "calendar", href: "/dashboard/calendar",
    summary: "Departures, returns, follow-ups and expiries by month.",
    steps: [
      "Open Calendar from the sidebar.",
      "Turn event types on or off with the coloured filters.",
      "Click a day to see its events and open the quotation.",
    ],
    keywords: "calendar departures returns schedule",
  },
  {
    slug: "follow-ups", title: "Follow-ups and reminders", category: "calendar", minutes: 2, href: "/dashboard",
    summary: "Never miss a reply, an expiry or a change request.",
    steps: [
      "The Overview's Action Center lists change requests, acceptances, expiring quotations and follow-ups that are due.",
      "Home shows the most urgent reminders and the next seven days.",
      "Smart Follow-ups (in Extensions) decides when to nudge about unopened or viewed quotations.",
    ],
    keywords: "follow up reminder action center overdue expiry",
  },
  // Analytics
  {
    slug: "analytics", title: "Understand your analytics", category: "analytics", minutes: 1, tour: "analytics", href: "/dashboard/analytics",
    summary: "Conversion, win rate, revenue and destinations.",
    steps: [
      "Open Analytics for conversion and win rates, view rate and revenue from accepted quotations.",
      "The funnel shows sent, viewed and accepted quotations.",
      "Overview shows KPIs for any date range and your pipeline.",
    ],
    note: (c) => (c.analytics ? null : "Trends, destinations and profit reports are part of the Business plan."),
    keywords: "analytics reports kpi conversion revenue",
  },
  // Extensions
  {
    slug: "marketplace", title: "Explore Extensions", category: "extensions", minutes: 2, tour: "marketplace", href: "/dashboard/extensions",
    summary: "Integrations and extensions for your agency.",
    steps: [
      "Open Extensions from the sidebar.",
      "Discover lists integrations such as WhatsApp, calendars and payments; open a card for details.",
      "Installed shows what's connected and switched on.",
      "Items marked Coming soon aren't available yet.",
    ],
    note: (c) => (c.canManage ? null : "Owners and admins connect integrations and switch extensions on or off."),
    keywords: "extensions integrations marketplace whatsapp google stripe",
  },
  {
    slug: "automations", title: "Automate routine work", category: "extensions", minutes: 2, href: "/dashboard/extensions?tab=automations",
    summary: "Run actions when something happens, e.g. a quotation is accepted.",
    steps: [
      "Open Extensions → Automations.",
      "Create an automation: choose a trigger, optional conditions and one or more actions.",
      "Turn it on. Recent runs show what happened each time.",
    ],
    note: (c) => (c.canManage ? null : "Only owners and admins can create automations."),
    keywords: "automation workflow trigger zapier",
  },
  // Branding
  {
    slug: "branding", title: "Brand your quotations", category: "branding", minutes: 2, tour: "settings", href: "/dashboard/settings#brand",
    summary: "Logo, colours, template and language.",
    steps: [
      "In Branding & settings → Brand, upload your logo and choose your colours.",
      "In Quotation design, choose a template and the language of the customer page.",
      "Open any quotation's Preview to see the result.",
    ],
    note: (c) => (!c.canManage ? managersOnly(c) : c.branding ? null : "Logo and colours are part of the Professional plan."),
    keywords: "brand logo colour template design language",
  },
  {
    slug: "defaults", title: "Default terms and pricing", category: "branding", minutes: 2, href: "/dashboard/settings#pricing",
    summary: "Currency, markup, tax, validity and terms for every new quotation.",
    steps: [
      "In Pricing & numbering, set your preferred currency, default markup, tax and validity.",
      "Set the minimum margin that triggers a low-margin warning.",
      "In Default terms, add payment terms, cancellation policy and general terms.",
    ],
    note: managersOnly,
    keywords: "default currency markup tax validity terms policy",
  },
  // Shortcuts
  {
    slug: "keyboard-shortcuts", title: "Keyboard shortcuts", category: "shortcuts", minutes: 1, shortcuts: true,
    summary: "Every shortcut in one place.",
    steps: ["Press ? anywhere (outside a text field) to see this list."],
    keywords: "keyboard shortcuts hotkeys keys",
  },
  {
    slug: "command-menu", title: "The command menu", category: "shortcuts", minutes: 1,
    summary: "Search and jump anywhere with Ctrl + K.",
    steps: [
      "Press Ctrl + K (⌘ K on Mac) on any page.",
      "Type a customer, quotation or page name and press Enter.",
      "Recently opened items appear first.",
    ],
    keywords: "command menu search ctrl k",
  },
];

export const GUIDE_BY_SLUG = new Map(GUIDES.map((g) => [g.slug, g]));

/** Ranked search across title, summary, keywords and steps. */
export function searchGuides(term: string, guides: Guide[] = GUIDES): Guide[] {
  const words = term.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return guides;
  const scored = guides.map((g) => {
    const title = g.title.toLowerCase();
    const rest = `${g.summary} ${g.keywords ?? ""} ${GUIDE_CATEGORIES[g.category].title}`.toLowerCase();
    const body = g.steps.join(" ").toLowerCase();
    let score = 0;
    for (const w of words) {
      if (title.includes(w)) score += 5;
      else if (rest.includes(w)) score += 3;
      else if (body.includes(w)) score += 1;
      else return { g, score: 0 };
    }
    return { g, score };
  });
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.g);
}

/** A guide counts as done when its tour was completed or the person marked it done. */
export function guideDone(g: Guide, s: { tours: Record<string, { status: string }>; learn: { completed: string[] } }): boolean {
  return s.learn.completed.includes(g.slug) || (g.tour ? s.tours[g.tour]?.status === "completed" : false);
}
