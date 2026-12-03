/**
 * Integrations catalog — every external service TripQuote can connect to.
 *
 * Adding an integration:
 *   1. add an entry to INTEGRATIONS below (stable kebab-case id);
 *   2. add an adapter in lib/integrations/providers/ and register it in
 *      lib/integrations/providers/index.ts (verify + any actions);
 *   3. optional: expose automation actions in lib/integrations/workflow.ts.
 * Persistence, encryption, permissions, plan gating, activity logs and the
 * marketplace UI are generic.
 *
 * Honesty rules:
 *   - "live" integrations really call the provider's official API.
 *   - OAuth integrations show "Setup required" until the platform operator
 *     registers the OAuth app (env vars below) — never a fake connection.
 *   - "coming_soon" integrations collect nothing.
 *
 * Client-safe: no secrets, no server imports.
 */
import type { PlanTier } from "@/lib/plans";
import type { SettingField } from "@/lib/extensions/registry";

export type IntegrationId =
  | "google-calendar" | "gmail" | "google-drive" | "google-sheets" | "google-maps"
  | "microsoft-outlook" | "whatsapp-business" | "telegram"
  | "stripe" | "paypal"
  | "zapier" | "make"
  | "currency-rates" | "weather" | "deepl";

export type IntegrationCategory = "messaging" | "productivity" | "files" | "payments" | "automation" | "travel-data";
export const INTEGRATION_CATEGORIES: Record<IntegrationCategory, string> = {
  messaging: "Messaging",
  productivity: "Calendar & email",
  files: "Documents & data",
  payments: "Payments",
  automation: "Automation platforms",
  "travel-data": "Travel data",
};

export type OAuthProvider = "google" | "microsoft";

export type ConnectionKind =
  /** OAuth 2.0 authorization-code flow with PKCE. */
  | { type: "oauth"; provider: OAuthProvider; scopes: string[] }
  /** Workspace pastes credentials; verified against the provider before saving. */
  | { type: "credentials"; fields: CredentialField[] }
  /** Workspace pastes a webhook URL on an allow-listed host. */
  | { type: "webhook"; hosts: RegExp; example: string }
  /** Free public API — no credentials. Enabling is an explicit opt-in to share data with it. */
  | { type: "public" };

export interface CredentialField {
  key: string;
  label: string;
  placeholder?: string;
  hint?: string;
  secret?: boolean;
  /** Client- and server-side shape check. */
  pattern?: RegExp;
  optional?: boolean;
}

/** Where the integration's actions appear outside the marketplace. */
export type IntegrationSurface = "quote_page" | "customer_page" | "payments" | "automations";
export const INTEGRATION_SURFACES: Record<IntegrationSurface, string> = {
  quote_page: "Quotation page",
  customer_page: "Customer page",
  payments: "Booking & payments",
  automations: "Automations",
};

export interface IntegrationDef {
  id: IntegrationId;
  name: string;
  /** Company behind the service, shown as "by …". */
  vendor: string;
  tagline: string;
  description: string;
  category: IntegrationCategory;
  /** Key in BRAND_MARKS, or a fallback mark drawn in the UI. */
  brand: string;
  availability: "live" | "coming_soon";
  plan: PlanTier;
  featured?: boolean;
  /** Shown in "Recommended for travel agencies". */
  recommended?: string;
  connection: ConnectionKind;
  /** Server env vars the platform operator must set (OAuth apps, etc.). Names only. */
  operatorEnv?: string[];
  capabilities: string[];
  surfaces: IntegrationSurface[];
  /** Plain-language data access, shown on the Permissions tab. */
  dataAccess: string[];
  /** OAuth scopes explained, keyed by scope. */
  scopeNotes?: Record<string, string>;
  /** Non-secret per-workspace configuration. */
  config: SettingField[];
  /** Messaging rules surfaced to the user (consent, templates, windows). */
  compliance?: string[];
  docsUrl: string;
  setupSteps?: string[];
}

const GOOGLE_ENV = ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"];
const MS_ENV = ["MICROSOFT_OAUTH_CLIENT_ID", "MICROSOFT_OAUTH_CLIENT_SECRET"];
const GOOGLE_IDENTITY = ["openid", "email"];

export const INTEGRATIONS: IntegrationDef[] = [
  // ── Calendar & email ───────────────────────────────────────────────
  {
    id: "google-calendar",
    name: "Google Calendar",
    vendor: "Google",
    tagline: "Put departures, returns and payment deadlines on your calendar.",
    description: "Creates calendar events for trips and payment due dates in the Google Calendar you choose. Events link back to the quotation in TripQuote. TripQuote only creates and updates events it made; it never reads your other events.",
    category: "productivity",
    brand: "google-calendar",
    availability: "live",
    plan: "free",
    featured: true,
    recommended: "Never miss a departure or a balance due date.",
    connection: { type: "oauth", provider: "google", scopes: [...GOOGLE_IDENTITY, "https://www.googleapis.com/auth/calendar.events"] },
    operatorEnv: GOOGLE_ENV,
    capabilities: ["Add a trip to your calendar from any quotation", "Automations: create events on booking or payment triggers", "All-day events with a link back to TripQuote"],
    surfaces: ["quote_page", "payments", "automations"],
    dataAccess: ["Creates events with the trip title, destination, dates and quotation reference", "Does not read existing calendar events"],
    scopeNotes: { "https://www.googleapis.com/auth/calendar.events": "Create and edit events in your calendars", openid: "Identify your Google account", email: "Show which Google account is connected" },
    config: [{ key: "calendar_id", label: "Calendar ID", hint: "“primary” is your main calendar. Find other IDs in Google Calendar → Settings → Integrate calendar.", type: "text", default: "primary", maxLength: 200 }],
    docsUrl: "https://developers.google.com/calendar/api",
  },
  {
    id: "gmail",
    name: "Gmail",
    vendor: "Google",
    tagline: "Email proposals and reminders from your own Gmail address.",
    description: "Sends emails from your Gmail or Google Workspace account, so replies come straight back to your inbox. Used by the quotation page and by automations. TripQuote can send mail only; it cannot read your inbox.",
    category: "productivity",
    brand: "gmail",
    availability: "live",
    plan: "professional",
    recommended: "Clients reply to your real inbox, not a no-reply address.",
    connection: { type: "oauth", provider: "google", scopes: [...GOOGLE_IDENTITY, "https://www.googleapis.com/auth/gmail.send"] },
    operatorEnv: GOOGLE_ENV,
    capabilities: ["Send a quotation by email from your address", "Automations: thank-you, reminder and confirmation emails", "Plain, deliverable messages with your proposal link"],
    surfaces: ["quote_page", "customer_page", "automations"],
    dataAccess: ["Sends email on your behalf", "Cannot read, delete or search your mailbox"],
    scopeNotes: { "https://www.googleapis.com/auth/gmail.send": "Send email on your behalf (no read access)", openid: "Identify your Google account", email: "Show which Google account is connected" },
    config: [],
    compliance: ["Only email clients who expect to hear from you. Every automated email includes your agency name."],
    docsUrl: "https://developers.google.com/gmail/api",
  },
  {
    id: "microsoft-outlook",
    name: "Microsoft Outlook",
    vendor: "Microsoft",
    tagline: "Send email and create calendar events with Microsoft 365.",
    description: "Connects your Outlook or Microsoft 365 account to send email from your address and add trips and payment deadlines to your Outlook calendar.",
    category: "productivity",
    brand: "outlook",
    availability: "live",
    plan: "professional",
    connection: { type: "oauth", provider: "microsoft", scopes: ["openid", "email", "offline_access", "User.Read", "Mail.Send", "Calendars.ReadWrite"] },
    operatorEnv: MS_ENV,
    capabilities: ["Send quotations from your Outlook address", "Create calendar events for trips", "Automations: email and calendar actions"],
    surfaces: ["quote_page", "customer_page", "automations"],
    dataAccess: ["Sends email on your behalf", "Creates calendar events", "Reads your name and email address"],
    scopeNotes: { "Mail.Send": "Send email as you", "Calendars.ReadWrite": "Create events in your calendar", "User.Read": "Read your profile name and email", offline_access: "Stay connected without signing in again" },
    config: [],
    docsUrl: "https://learn.microsoft.com/graph/overview",
  },

  // ── Messaging ──────────────────────────────────────────────────────
  {
    id: "whatsapp-business",
    name: "WhatsApp Business",
    vendor: "Meta",
    tagline: "Send approved WhatsApp messages from your business number.",
    description: "Sends WhatsApp messages through Meta's official WhatsApp Business Cloud API from your own business number. Business-initiated messages use your Meta-approved templates. Clients who reply STOP are opted out automatically. Click-to-chat sharing (WhatsApp Connect) keeps working alongside it.",
    category: "messaging",
    brand: "whatsapp",
    availability: "live",
    plan: "business",
    featured: true,
    recommended: "Your clients already live on WhatsApp.",
    connection: {
      type: "credentials",
      fields: [
        { key: "phone_number_id", label: "Phone number ID", placeholder: "e.g. 106540352242922", pattern: /^\d{6,20}$/, hint: "Meta for Developers → WhatsApp → API setup." },
        { key: "business_account_id", label: "WhatsApp Business account ID", placeholder: "e.g. 102290129340398", pattern: /^\d{6,20}$/ },
        { key: "access_token", label: "Permanent access token", secret: true, pattern: /^[A-Za-z0-9_-]{40,600}$/, hint: "A System User token with whatsapp_business_messaging permission." },
        { key: "app_secret", label: "App secret", secret: true, pattern: /^[a-f0-9]{32}$/i, hint: "App settings → Basic. Used to verify incoming webhooks." },
      ],
    },
    capabilities: ["Send approved template messages from quotations and customers", "Automations: payment reminders, departure messages and confirmations", "Delivery status and automatic STOP opt-outs via verified webhooks", "Free-form replies within the 24-hour customer service window"],
    surfaces: ["quote_page", "customer_page", "automations"],
    dataAccess: ["Sends the customer's phone number and message content to Meta", "Receives delivery statuses and replies through a signed webhook"],
    config: [
      { key: "default_template", label: "Default template name", hint: "Exactly as approved in WhatsApp Manager, e.g. trip_proposal.", type: "text", default: "", maxLength: 120, placeholder: "trip_proposal" },
      { key: "template_language", label: "Template language code", type: "text", default: "en", maxLength: 10, placeholder: "en" },
    ],
    compliance: [
      "Only message customers who have opted in to WhatsApp messages. Record consent on the customer's page first.",
      "Messages you start must use a template approved by Meta. Free-form text is only allowed within 24 hours of the customer's last message.",
      "Customers who reply STOP are opted out automatically and won't be messaged again until they opt back in.",
    ],
    docsUrl: "https://developers.facebook.com/docs/whatsapp/cloud-api",
    setupSteps: [
      "Create a Meta app with the WhatsApp product and add your business phone number.",
      "Create a System User with whatsapp_business_messaging permission and generate a permanent token.",
      "Paste the IDs, token and app secret here and press Connect. TripQuote checks them with Meta.",
      "In Meta → WhatsApp → Configuration, set the callback URL and verify token shown after connecting, and subscribe to “messages”.",
    ],
  },
  {
    id: "telegram",
    name: "Telegram",
    vendor: "Telegram",
    tagline: "Team alerts and client messages through your own Telegram bot.",
    description: "Connect a bot you create with @BotFather. Link your team's group to get instant alerts, and let clients link themselves with a personal invite so you can message them on Telegram. Telegram only lets bots message people who started the chat, so consent is built in.",
    category: "messaging",
    brand: "telegram",
    availability: "live",
    plan: "free",
    recommended: "Instant team alerts when a client accepts or pays.",
    connection: {
      type: "credentials",
      fields: [{ key: "bot_token", label: "Bot token", secret: true, placeholder: "123456789:AA…", pattern: /^\d{5,15}:[A-Za-z0-9_-]{30,64}$/, hint: "From @BotFather → /newbot." }],
    },
    capabilities: ["Team alerts in any group or channel you link", "Send messages to clients who linked their Telegram", "Automations: notify the team or the client", "Verified webhook with a secret token"],
    surfaces: ["quote_page", "customer_page", "automations"],
    dataAccess: ["Sends message content to Telegram", "Stores the chat IDs of groups and clients who linked themselves"],
    config: [],
    compliance: ["Bots can only message people and groups that started a chat with them. Clients link themselves with their personal invite link."],
    docsUrl: "https://core.telegram.org/bots/api",
    setupSteps: ["Open @BotFather in Telegram, send /newbot and follow the steps.", "Paste the bot token here and press Connect.", "To get team alerts, add the bot to your team group and send the link code shown here."],
  },

  // ── Documents & data ───────────────────────────────────────────────
  {
    id: "google-drive",
    name: "Google Drive",
    vendor: "Google",
    tagline: "Save quotation documents to a Drive folder automatically.",
    description: "Exports quotations as Google Docs into a TripQuote folder in your Drive, so every proposal is archived where your team already works. TripQuote can only see files it created.",
    category: "files",
    brand: "google-drive",
    availability: "live",
    plan: "professional",
    connection: { type: "oauth", provider: "google", scopes: [...GOOGLE_IDENTITY, "https://www.googleapis.com/auth/drive.file"] },
    operatorEnv: GOOGLE_ENV,
    capabilities: ["Save a quotation as a Google Doc", "Automations: archive accepted or booked quotations", "Organised in one TripQuote folder"],
    surfaces: ["quote_page", "automations"],
    dataAccess: ["Creates documents with the client-facing quotation content", "Can only access files TripQuote created. Your other files stay private.", "Supplier costs and internal notes are never exported"],
    scopeNotes: { "https://www.googleapis.com/auth/drive.file": "Access only files created by TripQuote" },
    config: [{ key: "folder_name", label: "Folder name", type: "text", default: "TripQuote", maxLength: 100 }],
    docsUrl: "https://developers.google.com/drive/api",
  },
  {
    id: "google-sheets",
    name: "Google Sheets",
    vendor: "Google",
    tagline: "Keep a live spreadsheet of quotations, bookings and customers.",
    description: "Appends a row to a TripQuote spreadsheet in your Google Drive every time you export, or automatically when an automation runs. TripQuote creates the spreadsheet and can only access sheets it created.",
    category: "files",
    brand: "google-sheets",
    availability: "live",
    plan: "professional",
    recommended: "Reporting your accountant can open.",
    connection: { type: "oauth", provider: "google", scopes: [...GOOGLE_IDENTITY, "https://www.googleapis.com/auth/drive.file"] },
    operatorEnv: GOOGLE_ENV,
    capabilities: ["Export a quotation or customer as a row", "Automations: log every booking or payment", "Spreadsheet created and organised for you"],
    surfaces: ["quote_page", "customer_page", "automations"],
    dataAccess: ["Writes quotation totals, dates, status and customer name", "Supplier costs and profit are never exported", "Can only access spreadsheets TripQuote created"],
    scopeNotes: { "https://www.googleapis.com/auth/drive.file": "Access only spreadsheets created by TripQuote" },
    config: [],
    docsUrl: "https://developers.google.com/sheets/api",
  },

  // ── Travel data ────────────────────────────────────────────────────
  {
    id: "google-maps",
    name: "Google Maps",
    vendor: "Google",
    tagline: "Route maps of each itinerary, right in the quotation.",
    description: "Geocodes the places in your itinerary and draws a route map on the quotation page. Map images are fetched on the server, so your API key never reaches the browser.",
    category: "travel-data",
    brand: "google-maps",
    availability: "live",
    plan: "professional",
    connection: {
      type: "credentials",
      fields: [{ key: "api_key", label: "Server API key", secret: true, placeholder: "AIza…", pattern: /^AIza[0-9A-Za-z_-]{35}$/, hint: "Enable Geocoding API and Maps Static API. Restrict the key to those APIs." }],
    },
    capabilities: ["Itinerary route map on the quotation page", "Places geocoded from each day's location"],
    surfaces: ["quote_page"],
    dataAccess: ["Sends itinerary place names to Google"],
    config: [],
    docsUrl: "https://developers.google.com/maps/documentation/maps-static",
  },
  {
    id: "currency-rates",
    name: "Currency Exchange",
    vendor: "Frankfurter · European Central Bank",
    tagline: "Live reference rates to show a quotation in other currencies.",
    description: "Uses the European Central Bank's daily reference rates through the free Frankfurter API. Shows a quotation's total in other currencies for your reference. Rates are informative and update once per working day.",
    category: "travel-data",
    brand: "currency",
    availability: "live",
    plan: "free",
    recommended: "Answer “how much is that in euros?” instantly.",
    connection: { type: "public" },
    capabilities: ["Convert any quotation total", "ECB reference rates, refreshed daily", "No account or API key needed"],
    surfaces: ["quote_page"],
    dataAccess: ["Sends only currency codes, never quotation data"],
    config: [{ key: "currencies", label: "Show these currencies", hint: "Comma-separated ISO codes.", type: "text", default: "USD,EUR,GBP", maxLength: 80 }],
    docsUrl: "https://frankfurter.dev",
  },
  {
    id: "weather",
    name: "Weather",
    vendor: "Open-Meteo",
    tagline: "Destination forecasts for upcoming trips.",
    description: "Shows the forecast at the destination for the travel dates when they are within the next 16 days, using the free Open-Meteo API. When a trip is further out, it tells you when the forecast will be available.",
    category: "travel-data",
    brand: "weather",
    availability: "live",
    plan: "free",
    connection: { type: "public" },
    capabilities: ["Daily forecast for the trip's destination", "Temperatures and precipitation chance", "No account or API key needed"],
    surfaces: ["quote_page"],
    dataAccess: ["Sends only the destination name and dates"],
    config: [{ key: "units", label: "Units", type: "select", default: "celsius", options: [{ value: "celsius", label: "Celsius" }, { value: "fahrenheit", label: "Fahrenheit" }] }],
    docsUrl: "https://open-meteo.com/en/docs",
  },
  {
    id: "deepl",
    name: "DeepL Translation",
    vendor: "DeepL",
    tagline: "Translate proposal text into your client's language.",
    description: "Translates quotation introductions and messages with DeepL. Translations are shown for you to review and copy; nothing is changed or sent automatically.",
    category: "travel-data",
    brand: "deepl",
    availability: "live",
    plan: "professional",
    connection: {
      type: "credentials",
      fields: [{ key: "api_key", label: "DeepL API key", secret: true, placeholder: "xxxxxxxx-xxxx-…:fx", pattern: /^[0-9a-f-]{36}(:fx)?$/i, hint: "Free and Pro keys both work. Free keys end in :fx." }],
    },
    capabilities: ["Translate the quotation introduction", "30+ languages", "Review before you use it"],
    surfaces: ["quote_page"],
    dataAccess: ["Sends the text you choose to translate to DeepL"],
    config: [{ key: "target", label: "Default language", type: "select", default: "EN-GB", options: [
      { value: "EN-GB", label: "English (UK)" }, { value: "EN-US", label: "English (US)" }, { value: "AR", label: "Arabic" }, { value: "HE", label: "Hebrew" }, { value: "FR", label: "French" }, { value: "DE", label: "German" }, { value: "ES", label: "Spanish" }, { value: "IT", label: "Italian" }, { value: "PT-PT", label: "Portuguese" }, { value: "NL", label: "Dutch" }, { value: "RU", label: "Russian" }, { value: "TR", label: "Turkish" }, { value: "ZH", label: "Chinese" }, { value: "JA", label: "Japanese" },
    ] }],
    docsUrl: "https://developers.deepl.com/docs",
  },

  // ── Payments ───────────────────────────────────────────────────────
  {
    id: "stripe",
    name: "Stripe",
    vendor: "Stripe",
    tagline: "Send secure payment links for deposits and balances.",
    description: "Creates Stripe Checkout payment links for scheduled payments on a booking. Money goes straight to your own Stripe account. When the client pays, a signed Stripe webhook marks the payment as received and can trigger your automations.",
    category: "payments",
    brand: "stripe",
    availability: "live",
    plan: "professional",
    featured: true,
    recommended: "Get deposits paid the day the client says yes.",
    connection: {
      type: "credentials",
      fields: [
        { key: "secret_key", label: "Restricted key", secret: true, placeholder: "rk_live_…", pattern: /^(rk|sk)_(live|test)_[A-Za-z0-9]{20,200}$/, hint: "Create a restricted key with write access to Checkout Sessions and read access to Account." },
        { key: "webhook_secret", label: "Webhook signing secret", secret: true, placeholder: "whsec_…", pattern: /^whsec_[A-Za-z0-9]{20,100}$/, optional: true, hint: "Add after creating the webhook endpoint shown below." },
      ],
    },
    capabilities: ["Payment links for any scheduled payment", "Automatic “paid” status from verified webhooks", "Triggers “Payment received” automations"],
    surfaces: ["payments", "automations"],
    dataAccess: ["Sends payment amount, currency and description to Stripe", "Receives payment confirmations through a signed webhook", "Card details go to Stripe only; TripQuote never sees them"],
    config: [],
    docsUrl: "https://docs.stripe.com/payments/checkout",
    setupSteps: [
      "In Stripe → Developers → API keys, create a restricted key (Checkout Sessions: write, Account: read).",
      "Paste it here and press Connect. TripQuote checks it with Stripe.",
      "Add the webhook endpoint shown after connecting (event: checkout.session.completed), then paste its signing secret here.",
    ],
  },
  {
    id: "paypal",
    name: "PayPal",
    vendor: "PayPal",
    tagline: "Accept PayPal for deposits and balances.",
    description: "PayPal payment links for scheduled payments. In development.",
    category: "payments",
    brand: "paypal",
    availability: "coming_soon",
    plan: "professional",
    connection: { type: "public" },
    capabilities: ["PayPal payment links", "Automatic payment status"],
    surfaces: ["payments"],
    dataAccess: ["Will send payment amount and description to PayPal"],
    config: [],
    docsUrl: "https://developer.paypal.com",
  },

  // ── Automation platforms ───────────────────────────────────────────
  {
    id: "zapier",
    name: "Zapier",
    vendor: "Zapier",
    tagline: "Send TripQuote events to 7,000+ apps.",
    description: "Sends signed TripQuote events (quotation accepted, payment received, new customer and more) to a Zapier “Catch Hook” trigger, from your automations. Use the Developer API to read quotations and customers from Zaps.",
    category: "automation",
    brand: "zapier",
    availability: "live",
    plan: "professional",
    connection: { type: "webhook", hosts: /^hooks\.zapier\.com$/, example: "https://hooks.zapier.com/hooks/catch/123456/abcdef/" },
    capabilities: ["Automations: send any event to a Zap", "HMAC-signed payloads", "Pairs with the Developer API"],
    surfaces: ["automations"],
    dataAccess: ["Sends event data (quotation reference, title, totals, customer name and email) to your Zap", "Supplier costs and profit are never included"],
    config: [],
    docsUrl: "https://zapier.com/apps/webhook/integrations",
    setupSteps: ["In Zapier, create a Zap with the “Webhooks by Zapier → Catch Hook” trigger.", "Copy the hook URL, paste it here and press Connect. TripQuote sends a test event.", "Add a “Send to Zapier” step to any automation."],
  },
  {
    id: "make",
    name: "Make",
    vendor: "Make",
    tagline: "Trigger Make scenarios from TripQuote events.",
    description: "Sends signed TripQuote events to a Make “Custom webhook”, so you can build multi-step scenarios with any app Make supports.",
    category: "automation",
    brand: "make",
    availability: "live",
    plan: "professional",
    connection: { type: "webhook", hosts: /^hook\.[a-z0-9]{2,6}\d?\.make\.com$/, example: "https://hook.eu1.make.com/abc123…" },
    capabilities: ["Automations: send any event to a scenario", "HMAC-signed payloads"],
    surfaces: ["automations"],
    dataAccess: ["Sends event data (quotation reference, title, totals, customer name and email) to your scenario", "Supplier costs and profit are never included"],
    config: [],
    docsUrl: "https://www.make.com/en/help/tools/webhooks",
    setupSteps: ["In Make, add a “Webhooks → Custom webhook” module and copy its address.", "Paste it here and press Connect. TripQuote sends a test event.", "Add a “Send to Make” step to any automation."],
  },
];

export const INTEGRATION_IDS = INTEGRATIONS.map((i) => i.id);
const BY_ID = new Map(INTEGRATIONS.map((i) => [i.id, i]));
export const getIntegration = (id: string): IntegrationDef | undefined => BY_ID.get(id as IntegrationId);
export const isIntegrationId = (id: string): id is IntegrationId => BY_ID.has(id as IntegrationId);

/** OAuth scopes requested for an integration (empty for non-OAuth). */
export const oauthScopes = (def: IntegrationDef) => (def.connection.type === "oauth" ? def.connection.scopes : []);

/** Validates a credentials form against the field definitions. Returns an error message or null. */
export function validateCredentials(def: IntegrationDef, values: Record<string, string>): string | null {
  if (def.connection.type !== "credentials") return null;
  for (const f of def.connection.fields) {
    const v = (values[f.key] ?? "").trim();
    if (!v) {
      if (f.optional) continue;
      return `${f.label} is required.`;
    }
    if (v.length > 1000) return `${f.label} is too long.`;
    if (f.pattern && !f.pattern.test(v)) return `${f.label} doesn't look right. Check you copied the whole value.`;
  }
  return null;
}

/** Validates a webhook URL for webhook-kind integrations (https + allow-listed host). */
export function validateWebhookUrl(def: IntegrationDef, raw: string): string | null {
  if (def.connection.type !== "webhook") return "This integration doesn't use a webhook URL.";
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return "Enter a valid URL."; }
  if (u.protocol !== "https:") return "The URL must start with https://.";
  if (u.username || u.password || u.port) return "The URL can't include credentials or a port.";
  if (!def.connection.hosts.test(u.hostname)) return `Use a ${def.name} webhook URL, like ${def.connection.example}`;
  if (raw.length > 500) return "That URL is too long.";
  return null;
}
