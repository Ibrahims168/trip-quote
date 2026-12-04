/**
 * Home command center router — plain rules, no AI. It reads what the agent
 * typed (and whether files are attached) and proposes workflows, best first.
 * Search and navigation are always free; anything that calls a language
 * model is marked `ai: true` so the UI can show the cost and ask first.
 */

export type SearchScope = "all" | "quotes" | "customers" | "packages";
export type QuoteFilter = "recent" | "draft" | "expiring" | "accepted";

export type HomeIntent =
  | { kind: "navigate"; href: string; label: string }
  | { kind: "search"; scope: SearchScope; term: string }
  | { kind: "quotes"; filter: QuoteFilter }
  | { kind: "departures"; from: string; to: string; label: string }
  | { kind: "package_quote"; term: string }
  | { kind: "smart_paste"; text: string }
  | { kind: "attach" }
  /** Switch Home to Smart Import mode and open the file picker. */
  | { kind: "smart_import" }
  | { kind: "add_customer"; name: string }
  | { kind: "revenue"; from: string; to: string; label: string }
  | { kind: "payments" }
  | { kind: "expiring"; from: string; to: string; label: string }
  | { kind: "continue_last" }
  | { kind: "ai_quote"; request: string }
  | { kind: "ai_itinerary"; request: string }
  /** `text` = a pasted supplier offer to read as a document (instead of, or as well as, files). */
  | { kind: "ai_import"; note: string; text?: string }
  | { kind: "ask_ai"; question: string };

export interface Suggestion {
  intent: HomeIntent;
  label: string;
  hint: string;
  /** Uses one AI request when run. */
  ai: boolean;
}

/** Pages reachable by name. Order matters: longer / more specific names first. */
const PAGES: { words: RegExp; href: string; label: string }[] = [
  { words: /^(overview|dashboard|action cent(er|re))$/, href: "/dashboard", label: "Overview" },
  { words: /^(quotes|quotations|my quotes|my quotations)$/, href: "/dashboard/quotes", label: "Quotations" },
  { words: /^(customers|clients|crm|my customers|my clients)$/, href: "/dashboard/customers", label: "Customers" },
  { words: /^(packages|travel packages|my packages)$/, href: "/dashboard/packages", label: "Travel packages" },
  { words: /^(library|templates|library (and|&) templates|packages (and|&) library)$/, href: "/dashboard/library", label: "Library & templates" },
  { words: /^(calendar|schedule|agenda)$/, href: "/dashboard/calendar", label: "Calendar" },
  { words: /^(analytics|reports|insights|stats|statistics)$/, href: "/dashboard/analytics", label: "Analytics" },
  { words: /^(marketplace|extensions|integrations|apps|connected extensions)$/, href: "/dashboard/extensions", label: "Extensions" },
  { words: /^(support|help|help (and|&) support|tickets)$/, href: "/dashboard/support", label: "Help & support" },
  { words: /^(settings|branding|business profile|profile|company profile|logo)$/, href: "/dashboard/settings", label: "Branding & settings" },
  { words: /^(billing|plan|subscription|invoices|plan (and|&) billing)$/, href: "/dashboard/billing", label: "Plan & billing" },
  { words: /^(compare|compare quotes|compare quotations)$/, href: "/dashboard/quotes/compare", label: "Compare quotations" },
  { words: /^(home)$/, href: "/dashboard/home", label: "Home" },
];

const NAV_PREFIX = /^(?:go to|goto|open|show me|take me to|navigate to|switch to|jump to|view)\s+(?:the\s+|my\s+)?/;
const TRAVEL = /\b(travel(?:l)?ing|travel(?:l)?ers?|travel|depart(?:ing|ures?)?|leaving|flying|trips?\s+(?:starting|departing))\b/;
const PACKAGE_REF = /\b(?:from|use|using|based on|reuse)\s+(?:a|an|the|my|our|one of (?:my|our))?\s*(?:existing|saved|stored)?\s*(package|template)s?\b/;
const CREATE_VERB = /^(?:please\s+)?(?:create|make|build|plan|draft|prepare|design|put together|quote|new|start)\b/;
const TRIP_WORDS = /\b(trip|package|itinerary|holiday|vacation|honeymoon|getaway|tour|quotation|quote|proposal|stay|break|cruise|safari|retreat)\b/;
const TRIP_DETAIL = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen)[\s-]*(nights?|days?|adults?|people|pax|persons?|guests|kids?|child(ren)?|travell?ers?)\b|\b(couple|family|honeymoon|solo|group)\b|\bto\s+[A-Z]|\bin\s+[A-Z]/i;
const QUESTION = /^(how|what|why|when|which|who|where|can|could|should|would|is|are|do|does|did|explain|summari[sz]e|tell me|help me|suggest|recommend|compare)\b/;
const SUPPLIER_HINTS = /\b(check[- ]?in|check[- ]?out|confirmation|booking ref|room|board|b&b|bb|hb|fb|all[- ]inclusive|per night|rate|net rate|supplier|flight|departure|arrival|transfer|pax|voucher|rooming|allotment|cancellation)\b/i;
const MONEY = /(?:[$€£¥₪]|\b(?:usd|eur|gbp|aed|ils|thb|sar|try)\b)\s*\d|\d[\d,.]*\s*(?:[$€£¥₪]|\b(?:usd|eur|gbp|aed|ils|thb|sar|try)\b)/i;

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

/** Resolves "today", "next week", "this month", "next 10 days"… into a date range (local calendar). */
export function resolvePeriod(text: string, now: Date): { from: string; to: string; label: string } | null {
  const t = text.toLowerCase();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (today.getDay() + 6) % 7; // Monday = 0
  let m: RegExpMatchArray | null;
  if (/\btoday\b/.test(t)) return { from: iso(today), to: iso(today), label: "today" };
  if (/\btomorrow\b/.test(t)) return { from: iso(addDays(today, 1)), to: iso(addDays(today, 1)), label: "tomorrow" };
  if (/\bthis week(end)?\b/.test(t)) return { from: iso(today), to: iso(addDays(today, 6 - dow)), label: "this week" };
  if (/\bnext week\b/.test(t)) return { from: iso(addDays(today, 7 - dow)), to: iso(addDays(today, 13 - dow)), label: "next week" };
  if (/\bthis month\b/.test(t)) return { from: iso(today), to: iso(new Date(today.getFullYear(), today.getMonth() + 1, 0)), label: "this month" };
  if (/\blast week\b/.test(t)) return { from: iso(addDays(today, -7 - dow)), to: iso(addDays(today, -1 - dow)), label: "last week" };
  if (/\blast month\b/.test(t)) return { from: iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: iso(new Date(today.getFullYear(), today.getMonth(), 0)), label: "last month" };
  if (/\bthis year\b/.test(t)) return { from: `${today.getFullYear()}-01-01`, to: iso(today), label: "this year" };
  if (/\bnext month\b/.test(t)) return { from: iso(new Date(today.getFullYear(), today.getMonth() + 1, 1)), to: iso(new Date(today.getFullYear(), today.getMonth() + 2, 0)), label: "next month" };
  if ((m = t.match(/\b(?:next|coming|within)\s+(\d{1,3})\s+days?\b/))) {
    const n = Math.min(365, Math.max(1, Number(m[1])));
    return { from: iso(today), to: iso(addDays(today, n)), label: `the next ${n} days` };
  }
  if (/\b(soon|upcoming|coming up)\b/.test(t)) return { from: iso(today), to: iso(addDays(today, 14)), label: "the next 14 days" };
  return null;
}

const cleanTerm = (s: string) => s.replace(/[“”"'.!?]+/g, " ").replace(/\s+/g, " ").trim();

/** Looks like pasted supplier content rather than an instruction. */
export function looksLikeSupplierText(text: string): boolean {
  const lines = text.split(/\n/).filter((l) => l.trim()).length;
  const hints = (text.match(new RegExp(SUPPLIER_HINTS.source, "gi")) ?? []).length;
  if (lines >= 3 && (hints >= 1 || MONEY.test(text))) return true;
  if (text.length >= 160 && hints >= 2) return true;
  if (text.length >= 80 && hints >= 2 && MONEY.test(text)) return true;
  return false;
}

/**
 * Proposed workflows for a command, best first. `files` = number of attached files.
 * Never empty for non-empty input: unknown text falls back to search + ask AI.
 */
export function routeCommand(raw: string, opts: { files?: number; now?: Date } = {}): Suggestion[] {
  const text = raw.trim().slice(0, 4000);
  const files = opts.files ?? 0;
  const now = opts.now ?? new Date();
  const t = text.toLowerCase().replace(/\s+/g, " ");
  const out: Suggestion[] = [];
  const push = (s: Suggestion) => { if (!out.some((o) => JSON.stringify(o.intent) === JSON.stringify(s.intent))) out.push(s); };

  // 1. Attachments always go through Smart Import (the only tool that reads files).
  if (files > 0) {
    push({ intent: { kind: "ai_import", note: text }, label: /\bcompare\b/i.test(text) && files > 1 ? `Read and compare ${files} offers with Smart Import` : `Read ${files === 1 ? "this file" : `${files} files`} with Smart Import`, hint: "Extracts flights, hotels and services into an editable quotation", ai: true });
    return out;
  }
  if (!text) return out;

  // 2. Pasted supplier offers / confirmations → Smart Paste (rule-based, runs in the browser).
  if (looksLikeSupplierText(text) && !CREATE_VERB.test(t) && !QUESTION.test(t)) {
    push({ intent: { kind: "smart_paste", text }, label: "Extract trip details with Smart Paste", hint: "Free · runs in your browser · you review every field", ai: false });
    push({ intent: { kind: "ai_import", note: "", text }, label: "Extract the services here with Smart Import", hint: "Editable flight, hotel and transfer cards in this chat", ai: true });
    push({ intent: { kind: "ai_quote", request: text }, label: "Build a full quotation draft with AI", hint: "Reads the text and proposes services and an itinerary", ai: true });
    return out;
  }

  // 2b. "Smart Import" by name → Smart Import mode on Home (no separate page any more).
  if (/^(?:open |use |start |go to )?(?:the )?smart[- ]?import(?:er)?(?: mode)?[.!]?$/.test(t)) {
    push({ intent: { kind: "smart_import" }, label: "Smart Import — attach screenshots or PDFs", hint: "Reads supplier documents into editable services", ai: false });
    return out;
  }

  // 3. "Import this supplier offer" / "a quotation from this screenshot" without a file → ask for it.
  if ((/^(?:please\s+)?(?:import|upload|scan|read|attach)\b/.test(t) || /\bfrom (?:this|a|the|my) (?:screenshot|pdf|image|photo|picture|file|document|voucher|confirmation)\b/.test(t)) && text.length < 120) {
    push({ intent: { kind: "attach" }, label: "Attach a screenshot or PDF of the offer", hint: "Then Smart Import reads it", ai: false });
    push({ intent: { kind: "smart_paste", text: "" }, label: "Paste the offer text into Smart Paste", hint: "Free · no AI needed for plain text", ai: false });
    push({ intent: { kind: "smart_import" }, label: "Switch to Smart Import", hint: "Screenshots, photos, PDFs or pasted text", ai: false });
    return out;
  }

  // 4. Plain navigation: "settings", "go to calendar", "open the library".
  const bare = t.replace(NAV_PREFIX, "").replace(/\s+page$/, "").replace(/[.!?]+$/, "").trim();
  const page = PAGES.find((p) => p.words.test(bare));
  if (page) {
    push({ intent: { kind: "navigate", href: page.href, label: page.label }, label: `Open ${page.label}`, hint: "Go to page", ai: false });
    return out;
  }

  const period = resolvePeriod(t, now);

  // 4b. Business numbers (free — calculated by TripQuote, never by AI).
  if (/\b(revenue|sales|income|turnover|earn(?:ed|ings)?|takings|how much (?:did|have) (?:we|i) (?:make|made|earn|earned|sell|sold))\b/.test(t) && !CREATE_VERB.test(t)) {
    const p = period ?? resolvePeriod("this month", now)!;
    const monthStart = `${p.from.slice(0, 8)}01`;
    const range = p.label === "this month" ? { ...p, from: monthStart, to: iso(now) } : p;
    push({ intent: { kind: "revenue", from: range.from, to: range.to, label: range.label }, label: `Revenue ${range.label}`, hint: "Accepted quotations · calculated by TripQuote", ai: false });
    return out;
  }
  if (/\b(unpaid|outstanding|owed|overdue|not (?:yet )?paid|balance due|payments? (?:due|pending|outstanding)|pending payments?)\b/.test(t)) {
    push({ intent: { kind: "payments" }, label: "Unpaid and upcoming payments", hint: "From your payment schedules", ai: false });
    return out;
  }
  if (/\bexpir/.test(t) && period && period.label !== "the next 14 days") {
    push({ intent: { kind: "expiring", from: period.from, to: period.to, label: period.label }, label: `Quotations expiring ${period.label}`, hint: "Sent quotations by validity date", ai: false });
    return out;
  }
  if (/\b(continue|resume|pick up|back to|reopen)\b/.test(t) && /\b(last|latest|recent|previous|my)\b/.test(t) && /\b(quotes?|quotations?|drafts?|work|proposal)\b/.test(t) || /\bwhere (?:was|were) (?:i|we)\b/.test(t)) {
    push({ intent: { kind: "continue_last" }, label: "Continue your last quotation", hint: "Opens the draft you edited most recently", ai: false });
    return out;
  }

  // 5. Departures: "customers traveling next week", "who departs this month".
  if (TRAVEL.test(t) && (period || /\b(customers?|clients?|who)\b/.test(t))) {
    const p = period ?? resolvePeriod("next 14 days", now)!;
    push({ intent: { kind: "departures", from: p.from, to: p.to, label: p.label }, label: `Customers travelling ${p.label}`, hint: "From your quotations' travel dates", ai: false });
    return out;
  }

  // 6. Quotation lists: "find my recent quotations", "show drafts", "expiring quotes".
  if (/\b(quotes?|quotations?|proposals?|drafts?)\b/.test(t) && /\b(recent|latest|last|my|show|list|find|open|unfinished|drafts?|expiring|expire|accepted|won|pending)\b/.test(t) && !CREATE_VERB.test(t)) {
    const filter: QuoteFilter = /\b(drafts?|unfinished|incomplete)\b/.test(t) ? "draft" : /\bexpir/.test(t) ? "expiring" : /\b(accepted|won|confirmed)\b/.test(t) ? "accepted" : "recent";
    const rest = cleanTerm(t.replace(/\b(find|search|show|list|open|get|me|my|our|the|all|recent|latest|last|unfinished|incomplete|drafts?|expiring|expire|soon|accepted|won|pending|quotes?|quotations?|proposals?|for|with|about)\b/g, " "));
    if (rest.length >= 2 && filter === "recent") push({ intent: { kind: "search", scope: "quotes", term: rest }, label: `Search quotations for “${rest}”`, hint: "Title, reference or destination", ai: false });
    push({ intent: { kind: "quotes", filter }, label: { recent: "Your recent quotations", draft: "Your unfinished drafts", expiring: "Quotations expiring soon", accepted: "Recently accepted quotations" }[filter], hint: "From your workspace", ai: false });
    return out;
  }

  // 7. A quotation from a saved package.
  const named = t.match(/^(?:please\s+)?(?:use|reuse|start from|start with|quote from)\s+(?:the|my|our|a|an)?\s*(.+?)\s+(?:package|template)s?[.!]?$/);
  if (PACKAGE_REF.test(t) || named) {
    const term = cleanTerm((named ? named[1]! : t).replace(PACKAGE_REF, " ").replace(/\b(create|make|build|start|new|a|an|the|quotation|quote|proposal|for|named|called|with)\b/g, " "));
    push({ intent: { kind: "package_quote", term }, label: term ? `Choose a saved package matching “${term}”` : "Choose a saved package", hint: "Starts a quotation with its services and itinerary", ai: false });
    return out;
  }

  // 8. Add a customer: "add customer Dana Levi".
  const cust = text.match(/^(?:please\s+)?(?:add|new|create|save)\s+(?:a\s+)?(?:new\s+)?(?:customer|client|contact)\b(?:\s+(?:named|called))?\s*(.*)$/i);
  if (cust) {
    const name = cleanTerm(cust[1] ?? "").slice(0, 120);
    push({ intent: { kind: "add_customer", name }, label: name ? `Add “${name}” as a customer` : "Add a customer", hint: "Opens the customer form", ai: false });
    return out;
  }

  // 9. Explicit search: "find Dana", "search Bali packages", "look up customer Cohen".
  const find = t.match(/^(?:find|search(?: for)?|look ?up|show|where is|locate)\s+(.+)$/);
  if (find) {
    let rest = find[1]!;
    let scope: SearchScope = "all";
    if (/\b(customers?|clients?|contacts?)\b/.test(rest)) scope = "customers";
    else if (/\b(packages?|templates?|library)\b/.test(rest)) scope = "packages";
    else if (/\b(quotes?|quotations?)\b/.test(rest)) scope = "quotes";
    rest = cleanTerm(rest.replace(/\b(customers?|clients?|contacts?|packages?|templates?|library|quotes?|quotations?|my|our|the|all|named|called|for|in|from)\b/g, " "));
    if (rest.length >= 2) {
      push({ intent: { kind: "search", scope, term: rest }, label: `Search ${scope === "all" ? "everything" : scope} for “${rest}”`, hint: "Quotations, customers and packages in your workspace", ai: false });
      return out;
    }
    const list = { all: null, quotes: "/dashboard/quotes", customers: "/dashboard/customers", packages: "/dashboard/packages" }[scope];
    if (list) { push({ intent: { kind: "navigate", href: list, label: scope }, label: `Open ${scope}`, hint: "Go to page", ai: false }); return out; }
  }

  // 9b. Day-by-day itineraries.
  if (/\bitinerar(?:y|ies)\b/.test(t) && (CREATE_VERB.test(t) || TRIP_DETAIL.test(text) || /\bfor\b/.test(t))) {
    push({ intent: { kind: "ai_itinerary", request: text }, label: "Build this itinerary with AI", hint: "Day-by-day plan you can edit and insert into a quotation", ai: true });
    push({ intent: { kind: "navigate", href: "/dashboard/quotes/new?mode=advanced", label: "New quotation" }, label: "Write it yourself in the editor", hint: "Free", ai: false });
    return out;
  }

  // 10. Creating a trip / quotation.
  const isCreate = CREATE_VERB.test(t) && (TRIP_WORDS.test(t) || TRIP_DETAIL.test(text));
  const isRequest = !QUESTION.test(t) && TRIP_WORDS.test(t) && TRIP_DETAIL.test(text);
  if (isCreate || isRequest) {
    const detailed = TRIP_DETAIL.test(text) || text.split(/\s+/).length >= 6;
    if (detailed) {
      push({ intent: { kind: "ai_quote", request: text }, label: "Draft this quotation with AI", hint: "Services, itinerary and trip details — you review before anything is saved", ai: true });
      push({ intent: { kind: "smart_paste", text }, label: "Start Quick Create with these details", hint: "Free · fills destination, nights and travellers it recognises", ai: false });
    } else {
      push({ intent: { kind: "navigate", href: "/dashboard/quotes/new", label: "New quotation" }, label: "Create a new quotation", hint: "Quick create in a few clicks", ai: false });
      push({ intent: { kind: "ai_quote", request: text }, label: "Describe the trip and let AI draft it", hint: "From a customer request", ai: true });
    }
    return out;
  }

  // 11. Questions → Copilot (AI), with free help as the alternative.
  if (text.endsWith("?") || QUESTION.test(t)) {
    push({ intent: { kind: "ask_ai", question: text }, label: "Ask TripQuote AI", hint: "Answers using your workspace data", ai: true });
    const term = cleanTerm(t.replace(QUESTION, " ").replace(/\b(i|my|me|the|a|an|to|do|is|are|of|for|in|on|we|our|can|how|what)\b/g, " "));
    if (term.length >= 3 && term.split(" ").length <= 4) push({ intent: { kind: "search", scope: "all", term }, label: `Search your workspace for “${term}”`, hint: "Free", ai: false });
    push({ intent: { kind: "navigate", href: "/dashboard/support", label: "Help & support" }, label: "Browse the help center", hint: "Guides and answers", ai: false });
    return out;
  }

  // 12. Anything else: search first (free), AI as an option.
  const term = cleanTerm(text).slice(0, 80);
  push({ intent: { kind: "search", scope: "all", term }, label: `Search for “${term}”`, hint: "Quotations, customers and packages", ai: false });
  push({ intent: { kind: "ask_ai", question: text }, label: "Ask TripQuote AI", hint: "Answers using your workspace data", ai: true });
  return out;
}

/** Example commands shown in the empty command center. Personalised with the agency's own destinations when available. */
export function exampleCommands(destinations: string[]): string[] {
  const d = destinations.find((x) => x.length <= 24);
  return [
    d ? `Create a 7-day ${d} package for two adults` : "Create a 7-day Thailand package for two adults",
    "Show my revenue this month",
    "Which quotations are expiring tomorrow?",
    "Find customers traveling next week",
    "Build a 10-day Japan itinerary",
    "Continue my last quotation",
    "Show me all unpaid quotations",
  ];
}
