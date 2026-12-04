/**
 * Getting-started checklist — derived only from real workspace data (and a
 * few recorded actions such as "confirmed the currency"), never stored as
 * hand-ticked booleans. Tasks the person can't do (role or plan) are left out.
 */
import type { Caps } from "./tours";
import type { OnboardingState } from "./state";

export type ChecklistId = "profile" | "logo" | "currency" | "customer" | "quote" | "share" | "ai";

export interface ChecklistFacts {
  agency: { name: string; email: string | null; phone: string | null; whatsapp: string | null; address: string | null; website: string | null; logo_url: string | null; default_currency: string };
  customers: number;
  quotes: number;
  /** Quotations that have been shared with a customer (status beyond draft). */
  shared: number;
  /** This user has made at least one TripQuote AI request in this workspace. */
  aiUsed: boolean;
  /** Most recent draft, so "Share first quotation" opens something shareable. */
  latestDraftId: string | null;
}

export interface ChecklistTask {
  id: ChecklistId;
  label: string;
  hint: string;
  href: string;
  done: boolean;
  /** Optional guided walkthrough for this task. */
  tour?: string;
}

export function profileComplete(a: ChecklistFacts["agency"]): boolean {
  const contacts = [a.email, a.phone || a.whatsapp, a.address || a.website].filter((x) => x && String(x).trim()).length;
  return Boolean(a.name.trim()) && contacts >= 2;
}

export function buildChecklist(f: ChecklistFacts, s: Pick<OnboardingState, "confirmed" | "seen">, caps: Caps): ChecklistTask[] {
  const tasks: ChecklistTask[] = [];
  if (caps.canManage) {
    tasks.push({ id: "profile", label: "Complete agency profile", hint: "Contact details customers see on every quotation", href: "/dashboard/settings#contact", done: profileComplete(f.agency), tour: "settings" });
    if (caps.branding) tasks.push({ id: "logo", label: "Upload company logo", hint: "Shown at the top of every quotation", href: "/dashboard/settings#brand", done: Boolean(f.agency.logo_url) });
    tasks.push({ id: "currency", label: "Configure preferred currency", hint: `New quotations start in ${f.agency.default_currency}`, href: "/dashboard/settings#pricing", done: f.agency.default_currency !== "USD" || s.confirmed.includes("currency") });
  }
  tasks.push(
    { id: "customer", label: "Add first customer", hint: "Or import a list from a spreadsheet", href: "/dashboard/customers?new=1", done: f.customers > 0, tour: "customers" },
    { id: "quote", label: "Create first quotation", hint: "Quick create takes about a minute", href: "/dashboard/quotes/new", done: f.quotes > 0, tour: "first-quote" },
    { id: "share", label: "Share first quotation", hint: "Send the link by email or WhatsApp", href: f.latestDraftId ? `/dashboard/quotes/${f.latestDraftId}` : "/dashboard/quotes", done: f.shared > 0 },
  );
  if (caps.ai !== "off") tasks.push({ id: "ai", label: "Explore AI Assistant", hint: caps.ai === "on" ? "Ask a question or draft a quotation on Home" : "See what TripQuote AI can do", href: "/dashboard/home?tool=ask", done: f.aiUsed || s.seen.includes("ai"), tour: "ai-assistant" });
  return tasks;
}

export function checklistProgress(tasks: ChecklistTask[]): { done: number; total: number; percent: number; complete: boolean } {
  const done = tasks.filter((t) => t.done).length;
  const total = tasks.length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 100, complete: total > 0 && done === total };
}
