/** The 13 steps of the product demonstration — shared by the desktop stage and the mobile walkthrough. */
export interface StepMeta { id: string; label: string; caption: string; chapter: number; url: string }

export const CHAPTERS = ["Start", "Build", "Organize", "Deliver", "Track"] as const;

export const STEPS: StepMeta[] = [
  { id: "workspace", chapter: 0, label: "Open the workspace", url: "app.tripquote.com/dashboard/home", caption: "Home: one box to create, search or import, plus the work you left unfinished — the first thing you see each morning." },
  { id: "new", chapter: 0, label: "New quotation", url: "app.tripquote.com/dashboard/home", caption: "A new enquiry from Emma. Head for Create quotation." },
  { id: "click", chapter: 0, label: "Start building", url: "app.tripquote.com/dashboard/quotes/new", caption: "One click opens the quotation builder, autosaving as you go." },
  { id: "customer", chapter: 1, label: "Pick the customer", url: "app.tripquote.com/dashboard/quotes/new", caption: "Search your customers — or add a new one without leaving the quotation." },
  { id: "trip", chapter: 1, label: "Destination & dates", url: "app.tripquote.com/dashboard/quotes/new", caption: "Destination, duration and travelers. Check-out and rooms are calculated for you." },
  { id: "paste", chapter: 1, label: "Smart Paste", url: "app.tripquote.com/dashboard/quotes/new", caption: "Paste the supplier's message. Hotel, dates, meals, transfers and net costs become fields you confirm." },
  { id: "ai", chapter: 2, label: "Organize with AI", url: "app.tripquote.com/dashboard/quotes/new", caption: "TripQuote AI drafts the day-by-day plan from the trip details and your notes. You review every line." },
  { id: "services", chapter: 2, label: "Add services", url: "app.tripquote.com/dashboard/quotes/new", caption: "Add flights and activities from your library next to the imported hotel and transfers." },
  { id: "pricing", chapter: 2, label: "Prices & margins", url: "app.tripquote.com/dashboard/quotes/new", caption: "Pick a markup. Selling price, profit and margin update instantly — and stay private." },
  { id: "generate", chapter: 3, label: "Generate", url: "app.tripquote.com/dashboard/quotes/new", caption: "Generate a branded customer quotation. Supplier costs are removed automatically." },
  { id: "preview", chapter: 3, label: "Preview", url: "app.tripquote.com/dashboard/quotes/q-2048/preview", caption: "See exactly what Emma will see, on desktop and on her phone." },
  { id: "share", chapter: 3, label: "Share on WhatsApp", url: "app.tripquote.com/dashboard/quotes/q-2048/preview", caption: "Share one secure link by WhatsApp, email or anywhere — using your own message template." },
  { id: "track", chapter: 4, label: "Track the response", url: "app.tripquote.com/dashboard", caption: "Views, follow-up suggestions and the acceptance arrive on your Overview as they happen." },
];
