/**
 * TripQuote AI catalog — providers, models, prices and features.
 * Plain data, safe to import from client and server code.
 *
 * Prices are list prices per 1M tokens in USD, used only to ESTIMATE spend
 * for the usage screen. Unknown models report no estimate rather than a guess.
 */
export type AiProviderId = "anthropic" | "openai" | "gemini";

export interface ModelDef { id: string; label: string; input: number; output: number; note?: string }

export const PROVIDERS: Record<AiProviderId, { label: string; keyPrefix: string; keyHelp: string; defaultModel: string; models: ModelDef[] }> = {
  anthropic: {
    label: "Anthropic Claude",
    keyPrefix: "sk-ant-",
    keyHelp: "Create a key at console.anthropic.com → API keys.",
    defaultModel: "claude-opus-5-5",
    models: [
      { id: "claude-opus-5-5", label: "Claude Opus 5.5", input: 4, output: 20, note: "Most capable — recommended" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", input: 2, output: 10, note: "Faster, lower cost" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", input: 0.1, output: 0.5, note: "Fastest, lowest cost" },
    ],
  },
  openai: {
    label: "OpenAI",
    keyPrefix: "sk-",
    keyHelp: "Create a key at platform.openai.com → API keys.",
    defaultModel: "gpt-4o-mini",
    models: [
      { id: "gpt-4o", label: "GPT-4o", input: 2.5, output: 10 },
      { id: "gpt-4o-mini", label: "GPT-4o mini", input: 0.15, output: 0.6 },
    ],
  },
  gemini: {
    label: "Google Gemini",
    keyPrefix: "",
    keyHelp: "Create a key at aistudio.google.com → Get API key.",
    defaultModel: "gemini-2.5-flash",
    models: [
      { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro", input: 1.25, output: 10 },
      { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", input: 0.3, output: 2.5 },
    ],
  },
};

export const PROVIDER_IDS = Object.keys(PROVIDERS) as AiProviderId[];
export const isProvider = (v: unknown): v is AiProviderId => typeof v === "string" && v in PROVIDERS;
export const MODEL_ID_RE = /^[A-Za-z0-9._:/-]{1,80}$/;

/** Estimated USD cost of one call, or null when the model's price is unknown. */
export function estimateCost(provider: string, model: string, inputTokens: number, outputTokens: number): number | null {
  const def = isProvider(provider) ? PROVIDERS[provider].models.find((m) => m.id === model) : undefined;
  if (!def) return null;
  return Math.round(((inputTokens * def.input + outputTokens * def.output) / 1_000_000) * 1_000_000) / 1_000_000;
}

export type AiFeature = "quote_builder" | "smart_import" | "itinerary" | "review" | "writing" | "copilot";

export const FEATURES: Record<AiFeature, { label: string; description: string; vision?: boolean }> = {
  quote_builder: { label: "AI Quotation Builder", description: "Turns a customer's request into a structured quotation draft." },
  smart_import: { label: "Smart Import", description: "Reads screenshots, PDFs and supplier confirmations into editable services.", vision: true },
  itinerary: { label: "Itinerary Generator", description: "Drafts day-by-day itineraries you can regenerate, shorten or restyle." },
  review: { label: "Quotation Review", description: "Checks a quotation for gaps and inconsistencies before you send it." },
  writing: { label: "Writing Assistant", description: "Customer messages, emails, WhatsApp and descriptions in English, Hebrew or Arabic." },
  copilot: { label: "AI Copilot", description: "A context-aware assistant that knows which page you're on." },
};

/** Requests per calendar month included with the platform's AI key, by plan. */
export const PLATFORM_MONTHLY_REQUESTS: Record<string, number> = { free: 0, professional: 0, business: 1500 };
/** Safety ceiling when a workspace uses its own key and set no limit. */
export const WORKSPACE_KEY_DEFAULT_LIMIT = 5000;

export const WRITE_KINDS = {
  customer_message: "Customer message",
  follow_up: "Follow-up",
  email: "Email",
  whatsapp: "WhatsApp message",
  description: "Quotation description",
  policy: "Cancellation policy template",
} as const;
export type WriteKind = keyof typeof WRITE_KINDS;

export const WRITE_TONES = { warm: "Warm", professional: "Professional", concise: "Concise", luxury: "Luxury", friendly: "Friendly" } as const;
export type WriteTone = keyof typeof WRITE_TONES;

export const AI_LANGUAGES = { en: "English", he: "עברית", ar: "العربية" } as const;
export type AiLanguage = keyof typeof AI_LANGUAGES;
export const isRtl = (l: string) => l === "he" || l === "ar";
