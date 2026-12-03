/** Support & help-center helpers (pure, unit-tested). */
import type { LucideIcon } from "lucide-react";
import { BookOpen, CreditCard, FileText, Palette, Percent, Rocket, Send, ShieldCheck, Users, Wrench } from "lucide-react";

export type HelpCategory = "getting_started" | "quotations" | "customers" | "pricing" | "branding" | "sharing" | "account" | "billing" | "troubleshooting";
export type TicketCategory = HelpCategory | "other";
export const HELP_CATEGORIES: Record<HelpCategory, { label: string; icon: LucideIcon; blurb: string }> = {
  getting_started: { label: "Getting started", icon: Rocket, blurb: "Your first quotation in minutes" },
  quotations: { label: "Creating quotations", icon: FileText, blurb: "Quick Create, Smart Paste, the editor" },
  customers: { label: "Customer management", icon: Users, blurb: "CRM, import, tags and follow-ups" },
  pricing: { label: "Pricing & calculations", icon: Percent, blurb: "Costs, markup, margin and discounts" },
  branding: { label: "Templates & branding", icon: Palette, blurb: "Logo, colours, templates, language" },
  sharing: { label: "Sharing quotations", icon: Send, blurb: "Links, email, WhatsApp and PDF" },
  account: { label: "Account & security", icon: ShieldCheck, blurb: "Passwords, data and privacy" },
  billing: { label: "Plans & billing", icon: CreditCard, blurb: "Subscriptions, invoices, payments" },
  troubleshooting: { label: "Troubleshooting", icon: Wrench, blurb: "Quick fixes for common issues" },
};
export const HELP_ORDER = Object.keys(HELP_CATEGORIES) as HelpCategory[];
export const TICKET_CATEGORIES: Record<TicketCategory, string> = { ...Object.fromEntries(HELP_ORDER.map((k) => [k, HELP_CATEGORIES[k].label])), other: "Something else" } as Record<TicketCategory, string>;
export const OtherIcon = BookOpen;

export type TicketStatus = "open" | "awaiting_reply" | "in_progress" | "resolved" | "closed";
export const TICKET_STATUS: Record<TicketStatus, { label: string; customerLabel: string; tone: string }> = {
  open: { label: "Open", customerLabel: "Open", tone: "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300" },
  awaiting_reply: { label: "Awaiting customer", customerLabel: "Awaiting your reply", tone: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  in_progress: { label: "In progress", customerLabel: "In progress", tone: "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  resolved: { label: "Resolved", customerLabel: "Resolved", tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  closed: { label: "Closed", customerLabel: "Closed", tone: "bg-muted text-muted-foreground" },
};
export const TICKET_STATUS_ORDER = Object.keys(TICKET_STATUS) as TicketStatus[];

export type Priority = "low" | "normal" | "high" | "urgent";
export const PRIORITIES: Record<Priority, { label: string; tone: string }> = {
  low: { label: "Low", tone: "text-muted-foreground" },
  normal: { label: "Normal", tone: "text-foreground" },
  high: { label: "High", tone: "text-amber-700 dark:text-amber-400" },
  urgent: { label: "Urgent", tone: "text-danger" },
};

export interface SupportRule { keywords: string[]; category: TicketCategory; priority: Priority }

/** First matching admin-configured rule → suggested category & priority. Only a suggestion; the customer can change it. */
export function suggestTicketMeta(text: string, rules: SupportRule[]): { category: TicketCategory; priority: Priority } | null {
  const t = ` ${text.toLowerCase()} `;
  for (const r of rules) {
    if (r.keywords.some((k) => k.trim() && t.includes(k.toLowerCase().trim()))) return { category: r.category, priority: r.priority };
  }
  return null;
}

export interface ArticleLite { slug: string; title: string; summary: string; category: HelpCategory; body?: string; updated_at?: string }

const STOP = new Set(["the", "a", "an", "to", "my", "i", "how", "do", "can", "is", "it", "of", "in", "on", "for", "and", "or", "with", "what", "why", "not", "does", "me", "you", "your"]);
export const tokens = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w));

/** Simple ranked search: title > summary > body; partial words count (pdf ↔ pdfs). */
export function searchArticles<T extends ArticleLite>(articles: T[], query: string, limit = 8): T[] {
  const q = tokens(query);
  if (!q.length) return [];
  return articles
    .map((a) => {
      const title = tokens(a.title), summary = tokens(a.summary), body = tokens(a.body ?? "");
      let score = 0;
      for (const w of q) {
        const hit = (list: string[]) => list.some((x) => x.startsWith(w) || w.startsWith(x) && x.length >= 4);
        if (hit(title)) score += 5;
        else if (hit(summary)) score += 3;
        else if (hit(body)) score += 1;
      }
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map((x) => x.a);
}

/** Allowed attachments for tickets (also enforced by the storage bucket). */
export const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain", "text/csv"];
export const ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const ATTACHMENT_MAX_FILES = 5;
export function validateAttachment(f: { name: string; size: number; type: string }): string | null {
  if (!ATTACHMENT_TYPES.includes(f.type)) return `${f.name}: use an image, PDF, TXT or CSV file.`;
  if (f.size > ATTACHMENT_MAX_BYTES) return `${f.name}: files must be 5 MB or smaller.`;
  return null;
}
