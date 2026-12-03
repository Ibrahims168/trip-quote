/**
 * Extension catalog — the single source of truth for every extension.
 *
 * To add an extension:
 *   1. add an entry to EXTENSIONS below (id must be kebab-case and stable);
 *   2. if it changes the app, read it where it belongs with
 *      `ext.on("your-id")` / `ext.settings("your-id")` (see lib/extensions/state.ts);
 *   3. nothing else — persistence, the marketplace, permissions and plan
 *      gating are generic.
 *
 * Honesty rule: an extension is `available` only when every "live" capability
 * genuinely works. Anything needing a partner, API or credentials we don't have
 * yet is `coming_soon` and never shows a connected state.
 *
 * This module is client-safe (no server imports).
 */
import type { LucideIcon } from "lucide-react";
import {
  BadgePercent, BellRing, Camera, Columns3, CreditCard, Eye, FileBadge, Hotel, Languages, Map as MapIcon, MessageCircle, PlaneLanding, Sparkles, TrendingUp, UserRoundCheck,
} from "lucide-react";
import type { PlanTier } from "@/lib/plans";

export type ExtensionId =
  | "ai-assistant" | "whatsapp" | "smart-payments" | "hotel-finder" | "flight-import"
  | "profit-manager" | "client-portal" | "travel-documents" | "smart-follow-ups" | "multi-language"
  | "screenshot-to-quote" | "trip-maps" | "package-comparison" | "smart-upselling" | "activity-tracking";

export type ExtensionCategory = "ai" | "communication" | "sales" | "payments" | "inventory" | "client" | "operations";
export type Availability = "available" | "beta" | "coming_soon";
export type ManagerRole = "owner" | "admin" | "agent";

export const CATEGORIES: Record<ExtensionCategory, string> = {
  ai: "AI & automation",
  communication: "Communication",
  sales: "Sales & revenue",
  payments: "Payments",
  inventory: "Inventory & suppliers",
  client: "Client experience",
  operations: "Operations",
};

/** Where an enabled extension shows up — used for the "Where it appears" list. */
export type Surface = "quote_editor" | "quote_sidebar" | "overview" | "customer_page" | "public_quote" | "settings" | "quotations";
export const SURFACES: Record<Surface, string> = {
  quote_editor: "Quotation editor",
  quote_sidebar: "Quotation sidebar",
  overview: "Overview",
  customer_page: "Customer page",
  public_quote: "Client proposal page",
  settings: "Workspace settings",
  quotations: "Quotations list",
};

export type SettingField =
  | { key: string; label: string; hint?: string; type: "toggle"; default: boolean }
  | { key: string; label: string; hint?: string; type: "number"; default: number; min: number; max: number; suffix?: string }
  | { key: string; label: string; hint?: string; type: "select"; default: string; options: { value: string; label: string }[] }
  | { key: string; label: string; hint?: string; type: "text" | "textarea"; default: string; maxLength: number; placeholder?: string };

/** Credentials/connection form for an external service. Rendered read-only until the integration is live. */
export interface IntegrationSpec {
  provider: string;
  description: string;
  fields: { key: string; label: string; placeholder?: string; secret?: boolean }[];
}

/** Data-driven mini mock shown in the details panel. */
export type Preview =
  | { kind: "message"; from: string; text: string }
  | { kind: "stats"; items: { label: string; value: string; tone?: "good" | "warn" }[] }
  | { kind: "list"; title: string; rows: { label: string; meta: string }[] }
  | { kind: "columns"; columns: { name: string; price: string; highlight?: boolean }[] };

export interface ExtensionDef {
  id: ExtensionId;
  name: string;
  tagline: string;
  description: string;
  category: ExtensionCategory;
  icon: LucideIcon;
  /** Icon tile tint. Kept to a small, muted set. */
  accent: string;
  availability: Availability;
  /** Minimum plan required to enable it. */
  plan: PlanTier;
  /** On for every workspace until someone turns it off. Used for features that existed before Extensions, so nothing disappears. */
  defaultEnabled: boolean;
  featured?: boolean;
  /** ISO date the extension joined the catalog — drives the sidebar "new" dot. */
  addedAt: string;
  capabilities: { label: string; live: boolean }[];
  surfaces: Surface[];
  /** Human-readable data access, shown on the Permissions tab. */
  scopes: string[];
  /** Roles allowed to enable, disable and configure. */
  managedBy: ManagerRole[];
  settings: SettingField[];
  integration?: IntegrationSpec;
  /** A server-side requirement the platform operator must provide. */
  requires?: { key: "openai"; label: string };
  preview?: Preview;
}

const ADMINS: ManagerRole[] = ["owner", "admin"];
export const DEFAULT_WHATSAPP_TEMPLATE = "Hi {first_name}! Here is your travel proposal \"{title}\" from {agency}: {link}";
const LAUNCH = "2026-12-03";

export const EXTENSIONS: ExtensionDef[] = [
  {
    id: "ai-assistant",
    name: "AI Travel Assistant",
    tagline: "TripQuote AI: quotation drafts, itineraries, reviews and customer messages.",
    description: "Powers TripQuote AI — the Copilot panel, the AI Quotation Builder, the Itinerary Generator, Quotation Review and the Writing Assistant. Every result lands as a draft for you to review. Nothing is sent to clients automatically and no prices are invented.",
    category: "ai",
    icon: Sparkles,
    accent: "#7c6cf0",
    availability: "available",
    plan: "business",
    defaultEnabled: true,
    featured: true,
    addedAt: LAUNCH,
    capabilities: [
      { label: "Day-by-day itinerary drafts", live: true },
      { label: "Quotation drafts from a customer request", live: true },
      { label: "Quotation review before sending", live: true },
      { label: "Customer messages in English, Hebrew & Arabic", live: true },
      { label: "Context-aware Copilot panel", live: true },
      { label: "Translate a whole quotation", live: false },
    ],
    surfaces: ["quote_editor", "overview", "customer_page"],
    scopes: ["Reads the page you ask about — only data you can already open", "Sends trip outlines to the AI provider; customer emails, phone numbers and card numbers are removed first", "Can draft and explain, never saves, prices or sends anything on its own"],
    managedBy: ADMINS,
    settings: [
      { key: "days_cap", label: "Longest draft", hint: "Trips longer than this are drafted up to this many days.", type: "number", default: 14, min: 3, max: 21, suffix: "days" },
    ],
    requires: { key: "openai", label: "An AI provider key (TripQuote's, or your own in AI settings)" },
    preview: { kind: "list", title: "Draft · 5 days in Kyoto", rows: [{ label: "Day 1 · Arrival & Gion at dusk", meta: "Kyoto" }, { label: "Day 2 · Fushimi Inari & Nishiki", meta: "Kyoto" }, { label: "Day 3 · Arashiyama bamboo grove", meta: "Arashiyama" }] },
  },
  {
    id: "whatsapp",
    name: "WhatsApp Connect",
    tagline: "Share proposals and follow-ups on WhatsApp with your own message.",
    description: "Adds one-click WhatsApp sharing to every quotation using a message template you control. Messages open in WhatsApp on your device. Nothing is sent without you pressing send. For automatic sending from your business number, connect the WhatsApp Business integration.",
    category: "communication",
    icon: MessageCircle,
    accent: "#2fa46a",
    availability: "available",
    plan: "free",
    defaultEnabled: true,
    addedAt: LAUNCH,
    capabilities: [
      { label: "Click-to-chat sharing with templates", live: true },
      { label: "Follow-up buttons on the Overview", live: true },
      { label: "Automatic sending: see the WhatsApp Business integration", live: true },
    ],
    surfaces: ["quote_sidebar", "overview"],
    scopes: ["Reads the customer's name and phone number to prefill the chat"],
    managedBy: ADMINS,
    settings: [
      { key: "template", label: "Share message", hint: "Placeholders: {first_name} {title} {agency} {link}", type: "textarea", maxLength: 600, default: DEFAULT_WHATSAPP_TEMPLATE },
    ],
    preview: { kind: "message", from: "You", text: "Hi Sara! Here is your travel proposal \"Bali Honeymoon\" from Horizon Travel: tripquote.app/q/…" },
  },
  {
    id: "profit-manager",
    name: "Profit Manager",
    tagline: "See cost, profit and margin on every quotation, privately.",
    description: "Shows supplier cost, profit, margin and markup beside every quotation while you build it, and warns you before you sell below cost or under your minimum margin. Figures are agency-only and never appear on client pages.",
    category: "sales",
    icon: TrendingUp,
    accent: "#2f8f83",
    availability: "available",
    plan: "free",
    defaultEnabled: true,
    addedAt: LAUNCH,
    capabilities: [
      { label: "Live profit, margin and markup", live: true },
      { label: "Below-cost and low-margin warnings", live: true },
      { label: "Per-service markup rules", live: false },
    ],
    surfaces: ["quote_sidebar"],
    scopes: ["Reads supplier costs and selling prices on quotations (agency-only)"],
    managedBy: ADMINS,
    settings: [
      { key: "warn_low_margin", label: "Low-margin warning", hint: "Uses the minimum margin in Branding & settings.", type: "toggle", default: true },
    ],
    preview: { kind: "stats", items: [{ label: "Profit", value: "$1,240", tone: "good" }, { label: "Margin", value: "18.4%" }, { label: "Markup", value: "22.5%" }] },
  },
  {
    id: "activity-tracking",
    name: "Quotation Activity Tracking",
    tagline: "Know when clients open your proposal and how often.",
    description: "Records when a client first opens a proposal, how many times they come back and when they respond. Your own visits are never counted.",
    category: "sales",
    icon: Eye,
    accent: "#4a78d9",
    availability: "available",
    plan: "professional",
    defaultEnabled: true,
    addedAt: LAUNCH,
    capabilities: [
      { label: "View count, first and last opened", live: true },
      { label: "Response timeline", live: true },
      { label: "Section-level reading heatmap", live: false },
    ],
    surfaces: ["quote_sidebar", "overview"],
    scopes: ["Records anonymous open events on client proposal links"],
    managedBy: ADMINS,
    settings: [],
    preview: { kind: "stats", items: [{ label: "Views", value: "7" }, { label: "First opened", value: "2h ago" }, { label: "Last opened", value: "4m ago", tone: "good" }] },
  },
  {
    id: "smart-follow-ups",
    name: "Smart Follow-ups",
    tagline: "Never let a warm lead go quiet. Get nudged at the right moment.",
    description: "Watches every sent quotation and suggests a follow-up on your Overview when a client has viewed but not replied, hasn't opened it, or the offer is about to expire, with a ready-made message.",
    category: "ai",
    icon: BellRing,
    accent: "#c98a2b",
    availability: "available",
    plan: "free",
    defaultEnabled: true,
    addedAt: LAUNCH,
    capabilities: [
      { label: "Follow-up suggestions on the Overview", live: true },
      { label: "Ready-made WhatsApp and email messages", live: true },
      { label: "Scheduled automatic reminders", live: false },
    ],
    surfaces: ["overview"],
    scopes: ["Reads quotation status, sent date and view activity"],
    managedBy: ADMINS,
    settings: [
      { key: "viewed_days", label: "Viewed, no reply after", hint: "Requires Quotation Activity Tracking.", type: "number", default: 2, min: 1, max: 14, suffix: "days" },
      { key: "unopened_days", label: "Not opened after", type: "number", default: 3, min: 1, max: 14, suffix: "days" },
      { key: "messages", label: "Suggest a ready-made message", type: "toggle", default: true },
    ],
    preview: { kind: "list", title: "Needs your attention", rows: [{ label: "Viewed 3 times, no answer yet", meta: "Follow up" }, { label: "Not opened yet · sent 4 days ago", meta: "Resend" }] },
  },
  {
    id: "multi-language",
    name: "Multi-language Quotations",
    tagline: "Present proposals to clients in English, Arabic or Hebrew.",
    description: "Translates every client-facing label on your proposal pages (headings, buttons, totals and terms) and switches to right-to-left layout where needed. Your own content is shown as you wrote it.",
    category: "client",
    icon: Languages,
    accent: "#5a67c8",
    availability: "available",
    plan: "free",
    defaultEnabled: true,
    addedAt: LAUNCH,
    capabilities: [
      { label: "English, Arabic and Hebrew proposal pages", live: true },
      { label: "Right-to-left layout", live: true },
      { label: "Per-quotation language", live: false },
      { label: "Translate your own content", live: false },
    ],
    surfaces: ["public_quote", "settings"],
    scopes: ["Updates your workspace's proposal language"],
    managedBy: ADMINS,
    settings: [
      { key: "language", label: "Proposal language", type: "select", default: "en", options: [{ value: "en", label: "English" }, { value: "ar", label: "العربية (Arabic)" }, { value: "he", label: "עברית (Hebrew)" }] },
    ],
    preview: { kind: "list", title: "Proposal labels", rows: [{ label: "Accept proposal", meta: "EN" }, { label: "قبول العرض", meta: "AR" }, { label: "אישור ההצעה", meta: "HE" }] },
  },

  // ── Coming soon: configuration-ready, never shown as connected ──────
  {
    id: "smart-payments",
    name: "Smart Payments",
    tagline: "Collect deposits and balances straight from the proposal.",
    description: "Let clients pay a deposit right on the proposal page the moment they accept. Today you can already schedule payments and send Stripe payment links from each quotation with the Stripe integration.",
    category: "payments",
    icon: CreditCard,
    accent: "#4a78d9",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "Deposit on acceptance", live: false }, { label: "Balance schedules and reminders", live: false }, { label: "Payment status on quotations", live: false }],
    surfaces: ["public_quote", "quote_sidebar"],
    scopes: ["Creates payment requests for accepted quotations"],
    managedBy: ADMINS,
    settings: [],
    preview: { kind: "stats", items: [{ label: "Deposit", value: "30%" }, { label: "Due", value: "On acceptance" }, { label: "Balance", value: "30 days before" }] },
  },
  {
    id: "hotel-finder",
    name: "Hotel Finder",
    tagline: "Search hotels and add them to a quotation in one click.",
    description: "Search properties by destination and dates, compare options and drop the chosen hotel into a quotation with photos and details.",
    category: "inventory",
    icon: Hotel,
    accent: "#8a6fd1",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "Hotel search by destination", live: false }, { label: "Photos and amenities", live: false }, { label: "Add to quotation", live: false }],
    surfaces: ["quote_editor"],
    scopes: ["Searches hotel content from a supplier partner"],
    managedBy: ADMINS,
    settings: [],
    integration: { provider: "Hotel content partner", description: "Requires a supplier or bed-bank agreement.", fields: [{ key: "supplier", label: "Supplier" }, { key: "agency_code", label: "Agency code" }, { key: "api_key", label: "API key", secret: true }] },
  },
  {
    id: "flight-import",
    name: "Flight Import",
    tagline: "Turn a booking reference or GDS itinerary into flight items.",
    description: "Paste a PNR or itinerary and get clean flight segments (carriers, times and baggage) in your quotation.",
    category: "inventory",
    icon: PlaneLanding,
    accent: "#3f8fc9",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "GDS itinerary parsing", live: false }, { label: "Booking reference lookup", live: false }],
    surfaces: ["quote_editor"],
    scopes: ["Reads flight segments you import"],
    managedBy: ADMINS,
    settings: [],
    integration: { provider: "GDS / flight data provider", description: "Requires credentials from your GDS or flight-data provider.", fields: [{ key: "provider", label: "Provider" }, { key: "pcc", label: "PCC / office ID" }, { key: "secret", label: "API secret", secret: true }] },
  },
  {
    id: "client-portal",
    name: "Client Portal",
    tagline: "One private space for each client's trips, documents and payments.",
    description: "Give every client a single sign-in page listing all their proposals, confirmed trips and documents.",
    category: "client",
    icon: UserRoundCheck,
    accent: "#2f8f83",
    availability: "coming_soon",
    plan: "business",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "All proposals in one place", live: false }, { label: "Passwordless client sign-in", live: false }],
    surfaces: ["public_quote", "customer_page"],
    scopes: ["Shows a client their own quotations"],
    managedBy: ADMINS,
    settings: [],
  },
  {
    id: "travel-documents",
    name: "Travel Documents",
    tagline: "Vouchers, invoices and trip documents generated from the booking.",
    description: "Produce branded vouchers, invoices and pre-departure packs from an accepted quotation. Today's print-ready PDF proposals stay built in.",
    category: "operations",
    icon: FileBadge,
    accent: "#7b8494",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "Branded service vouchers", live: false }, { label: "Invoices", live: false }, { label: "Pre-departure pack", live: false }],
    surfaces: ["quote_sidebar", "customer_page"],
    scopes: ["Reads accepted quotations to build documents"],
    managedBy: ADMINS,
    settings: [],
  },
  {
    id: "screenshot-to-quote",
    name: "Smart Import",
    tagline: "Drop in screenshots or PDFs and get editable quotation services.",
    description: "Reads flight confirmations, hotel reservations, supplier offers and packages from screenshots, photos or PDFs and turns them into editable services. Unclear details are highlighted instead of guessed, and supplier prices are only taken when the document states them. Requires the AI Travel Assistant.",
    category: "ai",
    icon: Camera,
    accent: "#7c6cf0",
    availability: "available",
    plan: "business",
    defaultEnabled: true,
    addedAt: LAUNCH,
    capabilities: [{ label: "Image and PDF reading", live: true }, { label: "Structured services from screenshots", live: true }, { label: "Uncertain fields highlighted", live: true }],
    surfaces: ["quote_editor"],
    scopes: ["Processes the files you upload for that request only — they are not stored", "Does not extract passenger names, passport, ticket or card numbers"],
    requires: { key: "openai", label: "An AI provider key (TripQuote's, or your own in AI settings)" },
    managedBy: ADMINS,
    settings: [],
  },
  {
    id: "trip-maps",
    name: "Interactive Trip Maps",
    tagline: "A route map of the itinerary on every proposal.",
    description: "Plots each day's location on an interactive map your clients can explore on the proposal page. Agency-side route maps are already available with the Google Maps integration.",
    category: "client",
    icon: MapIcon,
    accent: "#3f8fc9",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "Route map on proposals", live: false }, { label: "Day-by-day pins", live: false }],
    surfaces: ["public_quote"],
    scopes: ["Sends itinerary locations to a map provider"],
    managedBy: ADMINS,
    settings: [],
  },
  {
    id: "package-comparison",
    name: "Package Comparison",
    tagline: "Offer Essential, Comfort and Luxury options side by side.",
    description: "Build several tiers of the same trip in one quotation and let the client pick the one they want.",
    category: "sales",
    icon: Columns3,
    accent: "#5a67c8",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "Multiple packages per quotation", live: false }, { label: "Client selects a package", live: false }],
    surfaces: ["quote_editor", "public_quote"],
    scopes: ["Reads and edits quotation packages"],
    managedBy: ADMINS,
    settings: [],
    preview: { kind: "columns", columns: [{ name: "Essential", price: "$2,180" }, { name: "Comfort", price: "$3,050", highlight: true }, { name: "Luxury", price: "$4,900" }] },
  },
  {
    id: "smart-upselling",
    name: "Smart Upselling",
    tagline: "Optional paid upgrades clients can add themselves.",
    description: "Offer room upgrades, private transfers and experiences as optional extras the client can tick on the proposal. The total updates instantly.",
    category: "sales",
    icon: BadgePercent,
    accent: "#c98a2b",
    availability: "coming_soon",
    plan: "professional",
    defaultEnabled: false,
    addedAt: LAUNCH,
    capabilities: [{ label: "Optional extras on proposals", live: false }, { label: "Upgrade suggestions", live: false }],
    surfaces: ["quote_editor", "public_quote"],
    scopes: ["Reads and edits optional quotation items"],
    managedBy: ADMINS,
    settings: [],
  },
];

export const EXTENSION_IDS = EXTENSIONS.map((e) => e.id);
const BY_ID = new Map(EXTENSIONS.map((e) => [e.id, e]));
export const getExtension = (id: string): ExtensionDef | undefined => BY_ID.get(id as ExtensionId);

/** Latest catalog addition, used for the sidebar's "new extensions" dot. */
export const CATALOG_UPDATED_AT = EXTENSIONS.reduce((m, e) => (e.addedAt > m ? e.addedAt : m), "");
