/**
 * Home page view-model — pure functions over real workspace data, so the
 * adaptive behaviour (new / returning / established) is unit-testable.
 */
import type { ActionItem, DashQuote } from "@/lib/dashboard/metrics";
import { missingFields } from "@/lib/dashboard/metrics";
import { effectiveStatus } from "@/lib/stats";

const DAY = 86_400_000;

export type HomeStage = "new" | "returning" | "established";

export interface OnboardingStep { id: "profile" | "branding" | "quote" | "customer" | "integrations"; label: string; hint: string; href: string; done: boolean }

export function onboardingSteps(input: {
  agency: { name: string; email: string | null; phone: string | null; whatsapp: string | null; address: string | null; website: string | null; logo_url: string | null; brand_color: string | null };
  quotes: number; customers: number; integrations: boolean;
}): OnboardingStep[] {
  const a = input.agency;
  const contacts = [a.email, a.phone || a.whatsapp, a.address || a.website].filter((x) => x && String(x).trim()).length;
  return [
    { id: "profile", label: "Complete business profile", hint: "Contact details customers see on every quotation", href: "/dashboard/settings", done: contacts >= 2 },
    { id: "branding", label: "Upload company branding", hint: "Logo and brand colour", href: "/dashboard/settings", done: Boolean(a.logo_url) },
    { id: "quote", label: "Create first quotation", hint: "Quick create takes about a minute", href: "/dashboard/quotes/new", done: input.quotes > 0 },
    { id: "customer", label: "Add first customer", hint: "Or import a list", href: "/dashboard/customers?new=1", done: input.customers > 0 },
    { id: "integrations", label: "Explore available integrations", hint: "WhatsApp, calendar, payments and more", href: "/dashboard/extensions", done: input.integrations },
  ];
}

/**
 * - new: a workspace still setting up (no quotations yet, or fewer than 3 setup steps done)
 * - returning: has unfinished drafts edited in the last 14 days
 * - established: everything else
 */
export function homeStage(input: { quotes: DashQuote[]; steps: OnboardingStep[]; now: Date }): HomeStage {
  const done = input.steps.filter((s) => s.done).length;
  if (input.quotes.length === 0 || done < 3) return "new";
  const recentDraft = input.quotes.some((q) => q.status === "draft" && input.now.getTime() - Date.parse(q.updated_at) < 14 * DAY);
  return recentDraft ? "returning" : "established";
}

export type ContinueType = "draft" | "quote" | "package" | "customer";
export interface ContinueItem {
  key: string;
  /** Underlying record id (quote, library item or customer). */
  id: string;
  /** Customer page link for quotations that have been shared. */
  publicPath?: string | null;
  customerId?: string | null;
  type: ContinueType;
  title: string;
  subtitle: string;
  status: string;
  tone: "neutral" | "info" | "success" | "warn" | "danger";
  href: string;
  action: string;
  at: string;
  image: string | null;
  /** Destination or name used for the fallback thumbnail. */
  label: string;
}

export interface HomeQuote extends DashQuote { cover_image_url?: string | null }
export interface HomePackage { id: string; title: string; summary: string | null; updated_at: string; last_used_at: string | null; data: { destination?: string; cover_image_url?: string | null } | null }
export interface HomeCustomer { id: string; full_name: string; email: string | null; phone: string | null; updated_at: string }

const STATUS: Record<string, { label: string; tone: ContinueItem["tone"] }> = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Sent", tone: "info" },
  viewed: { label: "Opened", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  rejected: { label: "Declined", tone: "danger" },
  expired: { label: "Expired", tone: "warn" },
};

export function continueItems(input: { quotes: HomeQuote[]; packages: HomePackage[]; customers: HomeCustomer[]; now: Date }): ContinueItem[] {
  const items: ContinueItem[] = [];
  const quotes = [...input.quotes].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  for (const q of quotes.slice(0, 12)) {
    const s = effectiveStatus(q);
    const draft = s === "draft";
    const miss = draft ? missingFields(q) : [];
    const st = STATUS[s] ?? { label: s, tone: "neutral" as const };
    items.push({
      key: `q:${q.id}`,
      id: q.id,
      publicPath: draft ? null : `/q/${q.public_token}`,
      customerId: q.customer_id,
      type: draft ? "draft" : "quote",
      title: q.title || q.reference,
      subtitle: [q.reference, q.customer?.full_name, q.destination].filter(Boolean).join(" · "),
      status: draft && miss.length ? `Missing ${miss.slice(0, 2).join(" & ")}${miss.length > 2 ? "…" : ""}` : st.label,
      tone: draft && miss.length ? "warn" : st.tone,
      href: `/dashboard/quotes/${q.id}`,
      action: draft ? "Resume" : "Open",
      at: q.updated_at,
      image: q.cover_image_url || null,
      label: q.destination || q.title || q.reference,
    });
  }
  for (const p of input.packages.slice(0, 6)) {
    items.push({
      key: `p:${p.id}`,
      id: p.id,
      type: "package",
      title: p.title,
      subtitle: p.summary || p.data?.destination || "Saved package",
      status: "Package",
      tone: "neutral",
      href: `/dashboard/quotes/new?mode=advanced&package=${p.id}`,
      action: "Use",
      at: p.last_used_at && p.last_used_at > p.updated_at ? p.last_used_at : p.updated_at,
      image: p.data?.cover_image_url || null,
      label: p.data?.destination || p.title,
    });
  }
  for (const c of input.customers.slice(0, 6)) {
    items.push({
      key: `c:${c.id}`,
      id: c.id,
      customerId: c.id,
      type: "customer",
      title: c.full_name,
      subtitle: [c.email, c.phone].filter(Boolean).join(" · ") || "Customer",
      status: "Customer",
      tone: "neutral",
      href: `/dashboard/customers/${c.id}`,
      action: "View",
      at: c.updated_at,
      image: null,
      label: c.full_name,
    });
  }
  return items;
}

/** Orders the mixed list for the "All" view: unfinished work first for returning users, otherwise most recent first. */
export function orderContinue(items: ContinueItem[], stage: HomeStage): ContinueItem[] {
  const byTime = [...items].sort((a, b) => b.at.localeCompare(a.at));
  if (stage !== "returning") return byTime;
  return [...byTime.filter((i) => i.type === "draft"), ...byTime.filter((i) => i.type !== "draft")];
}

export interface GlanceItem { key: string; kind: "changes" | "expiring" | "follow_up" | "departure" | "accepted"; title: string; detail: string; href: string; tone: "danger" | "warn" | "info" | "success" }

const GLANCE_KINDS = new Set<ActionItem["kind"]>(["changes", "expiring", "follow_up", "departure", "accepted"]);

/**
 * The handful of things that genuinely need attention today. Financial items
 * (payments) and nudges (unopened, incomplete) stay on the Overview's Action Center.
 */
export function glanceItems(actions: ActionItem[], dismissed: Record<string, string>, limit = 4): { items: GlanceItem[]; more: number } {
  const relevant = actions.filter((a) => {
    if (!GLANCE_KINDS.has(a.kind) || dismissed[a.key]) return false;
    if (a.kind === "follow_up") return a.urgency === "now"; // due today or overdue
    if (a.kind === "departure") return a.urgency !== "later"; // within a week
    return a.urgency !== "later";
  });
  const items = relevant.slice(0, limit).map<GlanceItem>((a) => ({
    key: a.key,
    kind: a.kind as GlanceItem["kind"],
    title: a.title,
    detail: a.detail,
    href: a.quote ? `/dashboard/quotes/${a.quote.id}` : "/dashboard#actions",
    tone: a.kind === "changes" ? "info" : a.kind === "departure" || a.kind === "accepted" ? "success" : a.urgency === "now" ? "danger" : "warn",
  }));
  return { items, more: Math.max(0, relevant.length - items.length) };
}

/**
 * Reminders for Home's right column: things that need a decision rather than a
 * date (those live in the agenda) — customer change requests, fresh acceptances
 * to confirm, and overdue follow-ups.
 */
export function reminderItems(actions: ActionItem[], dismissed: Record<string, string>, today: string, limit = 3): { items: GlanceItem[]; more: number } {
  const relevant = actions.filter((a) => {
    if (dismissed[a.key]) return false;
    if (a.kind === "changes" || a.kind === "accepted") return true;
    if (a.kind === "follow_up") return Boolean(a.due && a.due < today);
    if (a.kind === "expiring") return a.urgency === "now" && a.due === today; // expires today: act now
    return false;
  });
  const items = relevant.slice(0, limit).map<GlanceItem>((a) => ({
    key: a.key, kind: a.kind as GlanceItem["kind"], title: a.title, detail: a.detail,
    href: a.quote ? `/dashboard/quotes/${a.quote.id}` : "/dashboard#actions",
    tone: a.kind === "changes" ? "info" : a.kind === "accepted" ? "success" : "danger",
  }));
  return { items, more: Math.max(0, relevant.length - items.length) };
}

/** Deterministic hue for the fallback thumbnail, so the same destination always gets the same tint. */
export function hueFor(s: string): number {
  let h = 0;
  for (const ch of s.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function initialsOf(s: string): string {
  const w = s.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!w.length) return "·";
  return (w.length === 1 ? w[0]!.slice(0, 2) : w[0]![0]! + w[1]![0]!).toUpperCase();
}
