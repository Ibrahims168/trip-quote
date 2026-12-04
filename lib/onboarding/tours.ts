/**
 * Product tour registry. Every guided tour in the app is declared here and
 * played by one engine (components/onboarding/tour.tsx) — pages only carry
 * `data-tour="…"` anchors on their real elements.
 *
 * To add a tour for a new feature:
 *   1. put `data-tour="my-anchor"` on the elements you want to highlight;
 *   2. add a TourDef below (and, optionally, a guide in guides.ts with `tour`);
 *   3. tests/onboarding.test.ts checks every target exists in the codebase.
 */

export type ModeValue = "on" | "upsell" | "off";

/** What the current person can see and do — tours and steps adapt to it. */
export interface Caps {
  role: "owner" | "admin" | "agent";
  /** Owners and admins can change agency settings. */
  canManage: boolean;
  plan: string;
  branding: boolean;
  analytics: boolean;
  ai: ModeValue;
  tracking: ModeValue;
  profit: boolean;
}

export type StepAction =
  /** Advance when the person clicks the highlighted element. */
  | { kind: "click"; hint: string }
  /** The step counts as done once a field inside the highlight has a value. */
  | { kind: "input"; hint: string }
  /** Advance when the app reports an event (window "tq:tour" CustomEvent with detail.name). */
  | { kind: "event"; event: string; hint: string };

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** `data-tour` anchor, or `#element-id`. Omitted = a centered card. */
  target?: string;
  /** Page this step lives on. `:quote` is filled from tour variables. A `?key=value` part must also match. */
  route?: string;
  placement?: "top" | "bottom" | "start" | "end" | "auto";
  action?: StepAction;
  /** Skipped silently when the element is not on screen (e.g. only shown in some states or widths). */
  optional?: boolean;
  /** Keyboard shortcut or extra hint shown under the body. */
  tip?: string;
  when?: (c: Caps) => boolean;
}

export type TourCategory = "getting-started" | "quotations" | "customers" | "ai" | "smart-import" | "packages" | "calendar" | "analytics" | "extensions" | "branding";

export interface TourDef {
  id: string;
  title: string;
  summary: string;
  category: TourCategory;
  minutes: number;
  /** Where the tour begins. */
  start: string;
  steps: TourStep[];
  /** Shown in lists, but explains why it can't run for this person. */
  unavailable?: (c: Caps) => string | null;
  /** Practice tours never create records. */
  practice?: boolean;
}

// ── First quotation (real and practice share the same steps) ─────────
function firstQuoteSteps(practice: boolean): TourStep[] {
  const qc = practice ? "/dashboard/quotes/new?practice=1" : "/dashboard/quotes/new";
  const steps: TourStep[] = [
    {
      id: "intro", route: qc, target: practice ? "practice-banner" : "qc-header",
      title: practice ? "Practice with sample data" : "Your first quotation",
      body: practice
        ? "This is the real Quick create screen, filled with clearly labelled sample data. Nothing you do here is saved, no customer is created and nothing is sent."
        : "Quick create builds the services, itinerary and inclusions from a few choices. Your quotation is saved as a draft — nothing is sent until you choose to share it.",
    },
    {
      id: "paste", route: qc, target: "qc-paste", optional: true,
      title: "Start from a supplier message",
      body: "Paste a supplier offer, a WhatsApp message or an email. Smart Paste picks out the destination, dates, travelers, hotel and price, and you choose which details to apply.",
      tip: "Smart Paste runs in your browser — no AI credits used.",
    },
    {
      id: "customer", route: qc, target: "qc-customer",
      title: "Select or add the customer",
      body: practice
        ? "Normally you pick an existing customer or type a new name here. In practice mode the customer is a sample, so no customer record is created."
        : "Pick an existing customer, or type a new name and email — they're added to Customers when you create the quotation. You can also leave this for later.",
      tip: "Click the section title to expand it.",
    },
    {
      id: "destination", route: qc, target: "qc-destination",
      title: "Where are they going?",
      body: "Type the destination. Places you've quoted before and destinations saved in your library are suggested as you type.",
      action: { kind: "input", hint: practice ? "Try changing the destination" : "Type a destination to continue" },
    },
    {
      id: "dates", route: qc, target: "qc-dates",
      title: "Travel dates",
      body: "Choose the arrival date and the number of nights — check-out is calculated for you.",
      action: { kind: "input", hint: "Pick an arrival date" },
    },
    {
      id: "travelers", route: qc, target: "qc-travelers",
      title: "Who's travelling",
      body: "Choose a preset like Couple or Family, or set adults and children. A room suggestion appears automatically.",
    },
    {
      id: "hotel", route: qc, target: "qc-hotel",
      title: "Accommodation",
      body: "Choose the hotel type and meal plan. Add the hotel and room name if you know them — otherwise the quotation describes it by type.",
    },
    {
      id: "services", route: qc, target: "qc-services",
      title: "Flights, transfers and activities",
      body: "Choose airport transfers, then tick what else is included — flights, tours, insurance and more. Flight numbers and times are added in the full editor after you create the quotation.",
    },
    {
      id: "price", route: qc, target: "qc-price",
      title: "Price and profit margin",
      body: "Enter the selling price. Add your supplier cost to see the profit — the cost stays private and is never shown to the customer. The wand applies your default markup.",
      tip: "You'll get a warning if the margin is below your minimum.",
    },
    {
      id: "summary", route: qc, target: "qc-summary",
      title: "Review the summary",
      body: "The summary updates as you choose: what's included, the number of services and itinerary days, and the total per traveler.",
    },
  ];

  if (practice) {
    steps.push(
      {
        id: "create", route: qc, target: "qc-create",
        title: "Create the practice quotation",
        body: "Click Create. In practice mode this opens a preview instead of saving anything.",
        action: { kind: "event", event: "practice-preview", hint: "Click “Preview practice quotation”" },
      },
      {
        id: "preview", route: qc, target: "practice-preview",
        title: "What your customer sees",
        body: "This is the real customer page, rendered from the sample. Switch between desktop, mobile and the PDF layout. Supplier costs and your profit never appear here.",
      },
      {
        id: "share", route: qc, target: "practice-share",
        title: "Sharing and tracking",
        body: "For a real quotation you'd copy the link, email it or share it on WhatsApp, and see when the customer opens or accepts it. These buttons are switched off in practice mode — nothing is ever sent.",
      },
      {
        id: "done", route: qc,
        title: "You're ready for the real thing",
        body: "Create your first real quotation whenever you like — it's saved as a draft and nothing goes to the customer until you share it.",
      },
    );
    return steps;
  }

  steps.push(
    {
      id: "create", route: qc, target: "qc-create",
      title: "Create the draft",
      body: "Click Generate quotation. You'll see each step as it happens; it's saved as a draft — nothing is sent to the customer.",
      action: { kind: "event", event: "quote-created", hint: "Click “Generate quotation”" },
    },
    {
      id: "review-services", route: "/dashboard/quotes/:quote", target: "qb-services",
      title: "Add flight and hotel details",
      body: "Every service is listed here. Open a flight to add the flight number and times, adjust hotels, and add transfers or activities with the buttons below the list.",
    },
    {
      id: "review-itinerary", route: "/dashboard/quotes/:quote", target: "qb-itinerary",
      title: "Review the itinerary",
      body: "A day-by-day plan was drafted for you. Edit the text, add photos and drag days to reorder them.",
    },
    {
      id: "pricing", route: "/dashboard/quotes/:quote", target: "qb-pricing",
      title: "Prices and margins",
      body: "Apply one markup to every service, add a discount or tax, and check the total.",
      tip: "The private profit box is only visible to your team.",
    },
    {
      id: "preview", route: "/dashboard/quotes/:quote", target: "qb-preview",
      title: "Preview the customer page",
      body: "This button shows or hides the live preview — exactly what the customer gets, on desktop, on a phone and as a PDF. Supplier costs never appear in it.",
      tip: "Shortcut: Ctrl + .",
    },
    {
      id: "save", route: "/dashboard/quotes/:quote", target: "qb-save",
      title: "Saving",
      body: "Changes save automatically. Use Save (or Ctrl + S) whenever you want to be sure.",
    },
    {
      id: "share", route: "/dashboard/quotes/:quote", target: "qb-share",
      title: "Share when you're ready",
      body: "Copy the link, email it or share it on WhatsApp. Nothing is sent until you click one of these — and once it's out, you'll see when the customer opens, accepts or asks for changes.",
    },
  );
  return steps;
}

export const TOURS: TourDef[] = [
  {
    id: "home", title: "Your Home workspace", category: "getting-started", minutes: 2, start: "/dashboard/home",
    summary: "The command center, quick actions, recent work and your week at a glance.",
    steps: [
      { id: "welcome", route: "/dashboard/home", title: "Welcome to Home", body: "Home is your calm starting point: start new work, pick up where you left off and see what's coming up this week." },
      { id: "command", route: "/dashboard/home", target: "home-command", title: "Just type what you need", body: "Search customers and quotations, jump to a page, or describe a trip — “Quote for 2 adults to Bali in May”. Paste a supplier message and it opens in Smart Paste.", tip: "Press / to jump here from anywhere on Home." },
      { id: "shortcuts", route: "/dashboard/home", target: "home-shortcuts", optional: true, title: "Quick actions", body: "Your most-used starting points. Use Customize beside the heading to pin, reorder or replace them." },
      { id: "checklist", route: "/dashboard/home", target: "home-checklist", optional: true, title: "Getting started checklist", body: "A short setup list that ticks itself off as you work. Minimize it or dismiss it whenever you like." },
      { id: "recent", route: "/dashboard/home", target: "home-recent", optional: true, title: "Recent work", body: "Drafts, sent quotations, saved packages and customers you opened — filter by type and continue in one click." },
      { id: "agenda", route: "/dashboard/home", target: "home-agenda", optional: true, title: "This week", body: "Departures, returns, expiring quotations and follow-ups for the next seven days, taken from your own quotations." },
      { id: "nav", route: "/dashboard/home", target: "sidebar-nav", optional: true, title: "Everything else", body: "Quotations, customers, your library, the calendar, AI tools and analytics are all in the sidebar.", tip: "Ctrl + K opens the command menu on any page." },
      { id: "help", route: "/dashboard/home", target: "nav:support", optional: true, title: "Help is always here", body: "Help & support holds the Learning Center with every guide and tour, plus support tickets if you get stuck." },
    ],
  },
  {
    id: "first-quote", title: "Create your first quotation", category: "quotations", minutes: 5, start: "/dashboard/quotes/new",
    summary: "From customer and destination to prices, preview and sharing — using your real workspace.",
    steps: firstQuoteSteps(false),
  },
  {
    id: "first-quote-practice", title: "Practice quotation (sample data)", category: "quotations", minutes: 4, start: "/dashboard/quotes/new?practice=1", practice: true,
    summary: "The same walkthrough with sample data — nothing is saved, no customer is created, nothing is sent.",
    steps: firstQuoteSteps(true),
  },
  {
    id: "quote-builder", title: "The quotation editor", category: "quotations", minutes: 3, start: "/dashboard/quotes/new?mode=advanced",
    summary: "Every part of the full editor: services, itinerary, terms, pricing, preview and sharing.",
    steps: [
      { id: "header", route: "/dashboard/quotes/new?mode=advanced", target: "qb-header", title: "The full editor", body: "Every detail of a quotation in one place. The status shows whether your changes are saved; undo and redo cover every edit.", tip: "Ctrl + Z undo · Ctrl + Shift + Z redo · Ctrl + S save" },
      { id: "customer", route: "/dashboard/quotes/new?mode=advanced", target: "qb-customer", title: "Customer", body: "Choose an existing customer or enter a new one. New customers are added to Customers when the quotation is saved." },
      { id: "trip", route: "/dashboard/quotes/new?mode=advanced", target: "qb-trip", title: "Trip details", body: "Title, destination, dates, travelers, currency, validity, a cover image and the introduction your customer reads first." },
      { id: "services", route: "/dashboard/quotes/new?mode=advanced", target: "qb-services", title: "Services & pricing", body: "Add flights, hotels, transfers, activities and more. Each line has a private supplier cost and a selling price." },
      { id: "library", route: "/dashboard/quotes/new?mode=advanced", target: "qb-library", title: "Reuse from your library", body: "Insert hotels, transfers, activities, policies or a whole saved package instead of typing them again." },
      { id: "itinerary", route: "/dashboard/quotes/new?mode=advanced", target: "qb-itinerary", title: "Day-by-day itinerary", body: "Add days with descriptions, accommodation, transport, activities and photos. Drag to reorder — dates follow the arrival date." },
      { id: "terms", route: "/dashboard/quotes/new?mode=advanced", target: "qb-terms", title: "Inclusions and terms", body: "What's included and excluded, payment terms, cancellation policy and notes. Your defaults from Settings are pre-filled." },
      { id: "pricing", route: "/dashboard/quotes/new?mode=advanced", target: "qb-pricing", title: "Price calculation", body: "Apply a markup to all services, add discounts and tax, and choose whether customers see per-service prices.", tip: "Profit and margin are visible only to your team." },
      { id: "share", route: "/dashboard/quotes/new?mode=advanced", target: "qb-share", title: "Sharing", body: "Once saved, each quotation gets a private customer link you can copy, email or send on WhatsApp." },
      { id: "preview", route: "/dashboard/quotes/new?mode=advanced", target: "qb-preview", title: "Live preview", body: "See the customer page update as you type — desktop, mobile and PDF.", tip: "Shortcut: Ctrl + ." },
      { id: "review", route: "/dashboard/quotes/new?mode=advanced", target: "qb-review", optional: true, title: "AI review", body: "Ask TripQuote AI to check the quotation for missing details and inconsistencies before you send it.", when: (c) => c.ai === "on" },
    ],
  },
  {
    id: "smart-import", title: "Smart Import & Smart Paste", category: "smart-import", minutes: 2, start: "/dashboard/home?tool=import",
    summary: "Turn supplier messages, screenshots and PDFs into quotation services.",
    steps: [
      { id: "intro", route: "/dashboard/home?tool=import", title: "Smart Import lives in your AI workspace", body: "Smart Paste reads text you paste (an email or WhatsApp message) and works on every plan. Smart Import uses TripQuote AI to read screenshots, PDFs and pasted offers — right inside the conversation on Home." },
      { id: "drop", route: "/dashboard/home?tool=import", target: "home-command", title: "Add your documents", body: "Drop flight confirmations, hotel reservations or supplier offers anywhere on Home, attach them with the paperclip, or paste a screenshot. Add a note like “only the return flights” if you like.", when: (c) => c.ai === "on" },
      { id: "mode", route: "/dashboard/home?tool=import", target: "ai-tools", optional: true, title: "Smart Import mode", body: "Auto sends attachments to Smart Import by itself. Choose Smart Import here to read a pasted supplier offer too.", when: (c) => c.ai === "on" },
      { id: "results", route: "/dashboard/home", target: "si-results", optional: true, title: "Check every service", body: "Each flight, hotel, transfer and activity gets its own card with the price, currency and the line it came from. Unclear details are flagged — never guessed. Edit, remove, approve or re-read any of them.", when: (c) => c.ai === "on" },
      { id: "actions", route: "/dashboard/home", target: "si-actions", optional: true, title: "Then act on them", body: "Create a quotation, add the services to an existing one, set prices with a markup or margin, convert the currency, save a package or compare offers. Or just type it: “Add a 15% profit margin”.", tip: "These follow-ups are calculated by TripQuote and use no AI requests.", when: (c) => c.ai === "on" },
      { id: "unavailable", route: "/dashboard/home?tool=import", target: "home-command", optional: true, title: "Smart Import needs TripQuote AI", body: "Reading screenshots and PDFs is part of TripQuote AI. Smart Paste below works on your plan today.", when: (c) => c.ai !== "on" },
      { id: "paste", route: "/dashboard/quotes/new", target: "qc-paste", title: "Smart Paste", body: "Paste any supplier text here and choose which details to apply — destination, dates, travelers, hotel, transfers, flights and price.", tip: "Runs in your browser. Nothing is sent anywhere." },
    ],
  },
  {
    id: "ai-assistant", title: "Your AI workspace", category: "ai", minutes: 2, start: "/dashboard/home",
    summary: "Ask questions, draft quotations and itineraries, and find anything — all from Home.",
    unavailable: (c) => (c.ai === "off" ? "The AI Assistant extension is turned off for your workspace." : null),
    steps: [
      { id: "composer", route: "/dashboard/home", target: "home-command", title: "Everything starts here", body: "Type what you need: “Show my revenue this month”, “Find customers traveling next week”, or a customer's request. Attach screenshots or PDFs to read them.", tip: "Searches, lists and figures are free — AI requests are confirmed first." },
      { id: "tools", route: "/dashboard/home", target: "ai-tools", title: "Pick a tool — or let Auto decide", body: "Auto chooses the right mode for you. Or pick one: Smart Import, Create Quotation, Build Itinerary, Business Analytics or Search Workspace — plus Ask AI and Write a message under More." },
      { id: "suggestions", route: "/dashboard/home", target: "ai-suggestions", optional: true, title: "Not sure where to start?", body: "Tap a suggestion to try it. Results appear as cards you can open, edit and save into the right place." },
      { id: "unavailable", title: "AI isn't switched on yet", body: "Search, lists and business figures already work for free. Drafting with AI needs the Business plan or an AI provider key in AI settings.", when: (c) => c.ai !== "on" },
      { id: "chats", target: "nav:home", optional: true, title: "Your conversations", body: "Chats are saved under Home in the sidebar. Open, rename, search or delete them from “All chats”." },
      { id: "control", title: "You stay in control", body: "Every AI result is a draft for you to review. AI never sets prices, confirms bookings or sends anything to customers on its own.", tip: "Ctrl + J focuses the composer here, and opens the Copilot on other pages." },
    ],
  },
  {
    id: "customers", title: "Customers", category: "customers", minutes: 2, start: "/dashboard/customers",
    summary: "Add, import and find customers, and see their history and next steps.",
    steps: [
      { id: "actions", route: "/dashboard/customers", target: "cust-actions", title: "Add or import", body: "Add a customer by hand, or import a CSV from your current system. Export gives you a copy any time.", tip: "Press N to add a customer." },
      { id: "stats", route: "/dashboard/customers", target: "cust-stats", title: "Your customer base", body: "Totals at a glance. Click a number to filter the list." },
      { id: "segments", route: "/dashboard/customers", target: "cust-segments", title: "Segments", body: "Customers are grouped automatically from their quotations — including the ones that need a follow-up." },
      { id: "search", route: "/dashboard/customers", target: "cust-search", title: "Search and filter", body: "Search by name, email, phone, country or tag, filter by tag or country, and sort.", tip: "Press / to search." },
      { id: "list", route: "/dashboard/customers", target: "cust-list", optional: true, title: "Customer profiles", body: "Open a customer to see their details, travel preferences, every quotation and what to do next." },
    ],
  },
  {
    id: "library", title: "Library & templates", category: "packages", minutes: 2, start: "/dashboard/library",
    summary: "Save hotels, transfers, activities, policies and whole packages to reuse.",
    steps: [
      { id: "intro", route: "/dashboard/library", title: "Build once, reuse forever", body: "Your library holds the services and texts you sell often, so new quotations take seconds." },
      { id: "empty", route: "/dashboard/library", target: "lib-empty", optional: true, title: "Start your library", body: "Add your first hotel, transfer or activity — or save services straight from any quotation with “Save to library”." },
      { id: "types", route: "/dashboard/library", target: "lib-types", optional: true, title: "Browse by type", body: "Hotels, transfers, activities, flights, policies, destinations and complete packages." },
      { id: "search", route: "/dashboard/library", target: "lib-search", optional: true, title: "Search and add", body: "Search by name, sort by most used, and add new items with + Add." },
      { id: "list", route: "/dashboard/library", target: "lib-list", optional: true, title: "Your items", body: "Select an item to see and edit its details, prices and photos. Star favourites to keep them on top." },
      { id: "use", title: "Using it in quotations", body: "In the quotation editor, click “From library” to insert items. Save a finished quotation as a reusable package from its ••• menu, then start new quotations from it on Home." },
    ],
  },
  {
    id: "calendar", title: "Calendar & follow-ups", category: "calendar", minutes: 1, start: "/dashboard/calendar",
    summary: "Departures, returns, follow-ups and expiry dates in one month view.",
    steps: [
      { id: "month", route: "/dashboard/calendar", target: "cal-month", title: "Move between months", body: "Everything here comes from your own quotations: travel dates, follow-ups, payment deadlines and validity dates." },
      { id: "filters", route: "/dashboard/calendar", target: "cal-filters", title: "Choose what to show", body: "Turn event types on and off to focus on departures, follow-ups or expiries." },
      { id: "grid", route: "/dashboard/calendar", target: "cal-grid", title: "Pick a day", body: "Click a day to list its events. Today is highlighted." },
      { id: "agenda", route: "/dashboard/calendar", target: "cal-agenda", title: "Agenda", body: "The events for the selected day — or everything coming up this month — with a link to each quotation." },
    ],
  },
  {
    id: "analytics", title: "Analytics", category: "analytics", minutes: 1, start: "/dashboard/analytics",
    summary: "Conversion, win rate, revenue and trends from your quotations.",
    steps: [
      { id: "kpis", route: "/dashboard/analytics", target: "an-kpis", title: "Key numbers", body: "Conversion and win rates, how many sent quotations were opened, and revenue from accepted quotations." },
      { id: "funnel", route: "/dashboard/analytics", target: "an-funnel", title: "Conversion funnel", body: "How many quotations were sent, viewed and accepted." },
      { id: "trends", route: "/dashboard/analytics", target: "an-trends", title: "Trends and destinations", body: "Monthly activity, your best-converting destinations and private profit figures.", when: (c) => c.analytics },
      { id: "upgrade", route: "/dashboard/analytics", target: "an-trends", title: "More on Business", body: "Monthly trends, destination performance and profit reports are part of the Business plan.", when: (c) => !c.analytics },
      { id: "overview", target: "nav:overview", optional: true, title: "Daily numbers on Overview", body: "The Overview page shows KPIs for any date range, your pipeline and the Action Center." },
    ],
  },
  {
    id: "marketplace", title: "Extensions", category: "extensions", minutes: 2, start: "/dashboard/extensions",
    summary: "Connect WhatsApp, calendars and payments, and switch features on or off.",
    steps: [
      { id: "tabs", route: "/dashboard/extensions", target: "mk-tabs", title: "Four sections", body: "Discover new integrations, manage what's installed, build automations and create API keys." },
      { id: "search", route: "/dashboard/extensions", target: "mk-search", optional: true, title: "Find an integration", body: "Search by name or filter by category — messaging, calendars, payments, AI and more.", tip: "Press / to search." },
      { id: "featured", route: "/dashboard/extensions", target: "mk-featured", optional: true, title: "Open any card for details", body: "Each integration explains what it does and what it needs. Items marked “Coming soon” aren't available yet." },
      { id: "manage", title: "Who can change things", body: "Owners and admins connect integrations and turn extensions on or off. Everyone in the workspace benefits from them.", when: (c) => !c.canManage },
    ],
  },
  {
    id: "settings", title: "Branding & settings", category: "branding", minutes: 2, start: "/dashboard/settings",
    summary: "Logo, colours, quotation design, contact details, pricing defaults and terms.",
    steps: [
      { id: "brand", route: "/dashboard/settings", target: "#brand", title: "Your brand", body: "Agency name, logo and colours appear on every quotation and customer page." },
      { id: "design", route: "/dashboard/settings", target: "#design", title: "Quotation design", body: "Choose the template and the language of your customer pages." },
      { id: "contact", route: "/dashboard/settings", target: "#contact", title: "Contact details", body: "Email, phone, WhatsApp and social links so customers can reach you in one tap." },
      { id: "pricing", route: "/dashboard/settings", target: "#pricing", title: "Pricing defaults", body: "Preferred currency, default markup, tax, validity and the reference prefix used for new quotations." },
      { id: "terms", route: "/dashboard/settings", target: "#terms", title: "Default terms", body: "Payment terms, cancellation policy and general terms are pre-filled on every new quotation." },
      { id: "security", route: "/dashboard/settings", target: "#security", title: "Sign-in security", body: "Turn on two-step verification to protect your account." },
      { id: "readonly", title: "Managed by your agency owner", body: "Only owners and admins can change agency settings. You can still update your own profile and security.", when: (c) => !c.canManage },
    ],
  },
];

export const TOUR_BY_ID = new Map(TOURS.map((t) => [t.id, t]));

/** The steps this person will actually see. */
export function stepsFor(tour: TourDef, caps: Caps): TourStep[] {
  return tour.steps.filter((s) => !s.when || s.when(caps));
}

/** Suggested follow-up after finishing a tour. */
export const NEXT_TOUR: Record<string, string> = {
  home: "first-quote",
  "first-quote-practice": "first-quote",
  "first-quote": "customers",
  "quote-builder": "smart-import",
  customers: "library",
  library: "calendar",
};

// ── Routes ────────────────────────────────────────────────────────────

/** Fills `:name` placeholders; null when a value is missing. */
export function resolveRoute(route: string, vars: Record<string, string>): string | null {
  let missing = false;
  const out = route.replace(/:([a-z]+)/g, (_, k: string) => {
    const v = vars[k];
    if (!v || !/^[\w-]{1,64}$/.test(v)) { missing = true; return ""; }
    return v;
  });
  return missing ? null : out;
}

/**
 * Whether the current location satisfies a step's route. `:name` matches one
 * path segment; any `?key=value` in the pattern must be present, and a page
 * pattern without `practice=1` never matches practice mode (so the real
 * walkthrough is never shown on sample data, and vice versa).
 */
export function routeMatches(pattern: string, pathname: string, search: string): boolean {
  const [path, query = ""] = pattern.split("?");
  // Placeholders stand for record ids (uuids), so "/quotes/:quote" never matches "/quotes/new".
  const re = new RegExp(`^${path!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:[a-z]+/g, "[0-9a-fA-F-]{8,64}")}/?$`);
  if (!re.test(pathname)) return false;
  const have = new URLSearchParams(search);
  const want = new URLSearchParams(query);
  for (const [k, v] of want) if (have.get(k) !== v) return false;
  if (!want.has("practice") && have.get("practice") === "1") return false;
  if (!want.has("mode") && have.get("mode") === "advanced" && /\/quotes\/new$/.test(path!)) return false;
  return true;
}

/** CSS selector for a step target: `#id` as is, otherwise a `data-tour` anchor. */
export function targetSelector(target: string): string {
  return target.startsWith("#") ? target : `[data-tour~="${target.replace(/["\\]/g, "")}"]`;
}

// ── Placement (pure, so it is unit-tested) ──────────────────────────
export interface Rect { top: number; left: number; width: number; height: number }
export type Side = "top" | "bottom" | "start" | "end";

/**
 * Where to put a card of size `card` next to `target` inside `view`. Tries
 * the preferred side, then the others, and falls back to the side with the
 * most room; the result is always clamped inside the viewport.
 */
export function placeCard(target: Rect, card: { width: number; height: number }, view: { width: number; height: number }, prefer: Side | "auto" = "auto", gap = 14, margin = 12): { top: number; left: number; side: Side } {
  const room: Record<Side, number> = {
    top: target.top - margin,
    bottom: view.height - (target.top + target.height) - margin,
    start: target.left - margin,
    end: view.width - (target.left + target.width) - margin,
  };
  const fits = (s: Side) => (s === "top" || s === "bottom" ? room[s] >= card.height + gap : room[s] >= card.width + gap);
  const order: Side[] = prefer === "auto" ? ["bottom", "top", "end", "start"] : [prefer, ...(["bottom", "top", "end", "start"] as Side[]).filter((s) => s !== prefer)];
  const side = order.find(fits) ?? (Object.entries(room).sort((a, b) => b[1] - a[1])[0]![0] as Side);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, Math.max(min, max)));
  const cx = target.left + target.width / 2 - card.width / 2;
  const cy = target.top + target.height / 2 - card.height / 2;
  let top: number, left: number;
  if (side === "bottom") { top = target.top + target.height + gap; left = cx; }
  else if (side === "top") { top = target.top - gap - card.height; left = cx; }
  else if (side === "end") { left = target.left + target.width + gap; top = cy; }
  else { left = target.left - gap - card.width; top = cy; }
  return {
    side,
    top: clamp(top, margin, view.height - card.height - margin),
    left: clamp(left, margin, view.width - card.width - margin),
  };
}
