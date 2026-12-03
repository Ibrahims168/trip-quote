"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { emails, sendEmail } from "@/lib/email";
import { notify, recordSubscriptionEvent } from "@/lib/stripe-sync";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const uuid = z.guid();
const STATUSES = ["open", "awaiting_reply", "in_progress", "resolved", "closed"] as const;
const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
const CATEGORIES = ["getting_started", "quotations", "customers", "pricing", "branding", "sharing", "account", "billing", "troubleshooting", "other"] as const;
const HELP_CATS = CATEGORIES.filter((c) => c !== "other") as unknown as readonly [string, ...string[]];
const STATUS_NOTE: Record<string, string> = {
  resolved: "Marked as resolved by TripQuote Support.",
  closed: "Closed by TripQuote Support.",
  in_progress: "TripQuote Support is working on this.",
  open: "Reopened by TripQuote Support.",
};

type Db = ReturnType<typeof createAdminClient>;

/** Status transition with customer-visible system note, email and in-app notification (never automatic). */
async function applyStatus(db: Db, ticketId: string, status: (typeof STATUSES)[number]) {
  const { data: t } = await db.from("support_tickets").select("id, status, reference, subject, email, agency_id").eq("id", ticketId).single();
  if (!t || t.status === status) return;
  const done = status === "resolved" || status === "closed";
  await db.from("support_tickets").update({ status, closed_at: done ? new Date().toISOString() : null, ...(done ? { customer_unread: true } : {}) }).eq("id", ticketId);
  if (STATUS_NOTE[status] && status !== "awaiting_reply") await db.from("ticket_messages").insert({ ticket_id: ticketId, author_type: "system", body: STATUS_NOTE[status] });
  if (status === "resolved") {
    if (t.email) await sendEmail({ to: t.email, ...emails.ticketResolved({ reference: t.reference, subject: t.subject, ticketId }) });
    if (t.agency_id) await notify(db, t.agency_id, { kind: "support", title: `${t.reference} was marked as resolved`, body: "Reply if anything still isn't right — and tell us how we did.", link: `/dashboard/support/tickets/${ticketId}#rate`, key: `ticket-resolved:${ticketId}:${Date.now()}` });
  }
}

export async function staffReply(input: { ticketId: string; body: string; internal: boolean; status?: string }): Promise<Result> {
  const admin = await requirePlatformAdmin();
  const id = uuid.safeParse(input.ticketId);
  const body = z.string().trim().min(1, "Write a message first").max(10000).safeParse(input.body);
  const status = z.enum(STATUSES).optional().safeParse(input.status || undefined);
  if (!id.success || !body.success || !status.success) return { ok: false, error: body.success ? "Invalid request" : body.error.issues[0]!.message };
  const db = createAdminClient();
  const { data: t } = await db.from("support_tickets").select("id, status, reference, subject, email, agency_id, assigned_to").eq("id", id.data).maybeSingle();
  if (!t) return { ok: false, error: "Ticket not found" };
  const { data: msg, error } = await db.from("ticket_messages").insert({ ticket_id: t.id, author_type: "staff", author_id: admin.userId, body: body.data, internal: input.internal }).select("id").single();
  if (error || !msg) return { ok: false, error: error?.message ?? "Could not save" };
  await db.from("support_tickets").update({ staff_unread: false, ...(t.assigned_to ? {} : { assigned_to: admin.userId }) }).eq("id", t.id);

  if (!input.internal) {
    if (t.email) await sendEmail({ to: t.email, ...emails.ticketReply({ reference: t.reference, subject: t.subject, reply: body.data, ticketId: t.id }) });
    if (t.agency_id) await notify(db, t.agency_id, { kind: "support", title: `New reply on ${t.reference}`, body: body.data.slice(0, 160), link: `/dashboard/support/tickets/${t.id}`, key: `ticket-reply:${msg.id}` });
  }
  // Default after a public reply: waiting on the customer. Never auto-resolve.
  const next = status.data ?? (!input.internal && ["open", "in_progress"].includes(t.status) ? "awaiting_reply" : undefined);
  if (next) await applyStatus(db, t.id, next);
  revalidatePath("/admin/support");
  return { ok: true };
}

const metaSchema = z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  category: z.enum(CATEGORIES).optional(),
  assigned_to: uuid.nullable().optional(),
});
export async function updateTicket(ticketId: string, patch: z.input<typeof metaSchema>): Promise<Result> {
  await requirePlatformAdmin();
  const p = metaSchema.safeParse(patch);
  if (!uuid.safeParse(ticketId).success || !p.success) return { ok: false, error: "Invalid request" };
  const db = createAdminClient();
  const { status, ...rest } = p.data;
  if (Object.keys(rest).length) {
    const { error } = await db.from("support_tickets").update(rest).eq("id", ticketId);
    if (error) return { ok: false, error: error.message };
  }
  if (status) await applyStatus(db, ticketId, status);
  revalidatePath("/admin/support");
  return { ok: true };
}

export async function markTicketRead(ticketId: string): Promise<void> {
  await requirePlatformAdmin();
  if (uuid.safeParse(ticketId).success) await createAdminClient().from("support_tickets").update({ staff_unread: false }).eq("id", ticketId);
}

// ── Automation (rules + saved replies) ───────────────────────────────
const ruleSchema = z.object({ keywords: z.array(z.string().trim().toLowerCase().min(2).max(40)).min(1).max(30), category: z.enum(CATEGORIES), priority: z.enum(PRIORITIES) });
const templateSchema = z.object({ name: z.string().trim().min(2).max(80), body: z.string().trim().min(5).max(5000) });
export async function saveSupportAutomation(input: { rules: unknown; templates: unknown }): Promise<Result> {
  await requirePlatformAdmin();
  const rules = z.array(ruleSchema).max(50).safeParse(input.rules);
  const templates = z.array(templateSchema).max(50).safeParse(input.templates);
  if (!rules.success) return { ok: false, error: `Rules: ${rules.error.issues[0]?.message}` };
  if (!templates.success) return { ok: false, error: `Saved replies: ${templates.error.issues[0]?.message}` };
  const now = new Date().toISOString();
  const { error } = await createAdminClient().from("platform_settings").upsert([
    { key: "support_rules", value: rules.data, updated_at: now },
    { key: "support_templates", value: templates.data, updated_at: now },
  ]);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/support");
  revalidatePath("/dashboard/support");
  return { ok: true };
}

// ── Help center articles ─────────────────────────────────────────────
const articleSchema = z.object({
  id: uuid.optional(),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,80}$/, "Slug: 3–80 lowercase letters, numbers or dashes"),
  title: z.string().trim().min(3, "Title is too short").max(200),
  category: z.enum(HELP_CATS),
  summary: z.string().trim().max(300).default(""),
  body: z.string().max(50000).default(""),
  video_url: z.string().trim().regex(/^https:\/\//, "Video link must start with https://").max(500).nullable().optional().or(z.literal("").transform(() => null)),
  published: z.boolean(),
  sort: z.coerce.number().int().min(0).max(10000).default(100),
});
export async function saveArticle(input: z.input<typeof articleSchema>): Promise<Result<{ id: string }>> {
  await requirePlatformAdmin();
  const p = articleSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid article" };
  const { id, ...row } = p.data;
  const db = createAdminClient();
  const q = id ? db.from("help_articles").update(row).eq("id", id) : db.from("help_articles").insert(row);
  const { data, error } = await q.select("id").single();
  if (error || !data) return { ok: false, error: error?.code === "23505" ? "Another article already uses that slug." : error?.message ?? "Could not save" };
  revalidatePath("/admin/help");
  revalidatePath("/dashboard/support", "layout");
  revalidatePath("/help", "layout");
  return { ok: true, id: data.id };
}
export async function deleteArticle(id: string): Promise<Result> {
  await requirePlatformAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found" };
  const { error } = await createAdminClient().from("help_articles").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/help");
  revalidatePath("/dashboard/support", "layout");
  revalidatePath("/help", "layout");
  return { ok: true };
}

// ── Status incidents & maintenance ───────────────────────────────────
const incidentSchema = z.object({
  id: uuid.optional(),
  title: z.string().trim().min(3, "Title is too short").max(200),
  body: z.string().trim().max(5000).default(""),
  kind: z.enum(["incident", "maintenance"]),
  status: z.enum(["investigating", "identified", "monitoring", "resolved", "scheduled", "in_progress", "completed"]),
  impact: z.enum(["none", "minor", "major"]),
  components: z.array(z.string().max(40)).max(10).default([]),
  starts_at: z.string().min(10),
});
export async function saveIncident(input: z.input<typeof incidentSchema>): Promise<Result> {
  await requirePlatformAdmin();
  const p = incidentSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid" };
  const { id, ...row } = p.data;
  const starts = new Date(row.starts_at);
  if (Number.isNaN(starts.getTime())) return { ok: false, error: "Invalid start time" };
  const done = row.status === "resolved" || row.status === "completed";
  const db = createAdminClient();
  const values = { ...row, starts_at: starts.toISOString(), resolved_at: done ? new Date().toISOString() : null };
  const { error } = id ? await db.from("status_incidents").update(values).eq("id", id) : await db.from("status_incidents").insert(values);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/status");
  revalidatePath("/status");
  revalidatePath("/dashboard/support");
  return { ok: true };
}
export async function deleteIncident(id: string): Promise<Result> {
  await requirePlatformAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found" };
  await createAdminClient().from("status_incidents").delete().eq("id", id);
  revalidatePath("/admin/status");
  revalidatePath("/status");
  revalidatePath("/dashboard/support");
  return { ok: true };
}

// ── Complimentary plans ──────────────────────────────────────────────
export async function assignComplimentary(agencyId: string, plan: "free" | "professional" | "business"): Promise<Result> {
  await requirePlatformAdmin();
  if (!uuid.safeParse(agencyId).success || !["free", "professional", "business"].includes(plan)) return { ok: false, error: "Invalid request" };
  const db = createAdminClient();
  const { data: a } = await db.from("agencies").select("stripe_subscription_id, subscription_status").eq("id", agencyId).maybeSingle();
  if (!a) return { ok: false, error: "Agency not found" };
  if (a.stripe_subscription_id && ["active", "trialing", "past_due"].includes(a.subscription_status)) {
    return { ok: false, error: "This agency has an active Stripe subscription — change it in Stripe so billing stays in sync." };
  }
  const { error } = await db.from("agencies").update({ plan, subscription_status: plan === "free" ? "none" : "manual", billing_interval: null, cancel_at_period_end: false }).eq("id", agencyId);
  if (error) return { ok: false, error: error.message };
  await recordSubscriptionEvent(db, { agencyId, type: plan === "free" ? "canceled" : "manual_assigned", plan, source: "admin" });
  if (plan !== "free") await notify(db, agencyId, { kind: "billing", title: `You now have the ${plan === "business" ? "Business" : "Professional"} plan`, body: "Assigned by the TripQuote team — no payment needed.", link: "/dashboard/billing", key: `comp:${plan}:${Date.now()}` });
  revalidatePath("/admin/billing");
  revalidatePath("/admin/agencies");
  return { ok: true };
}
