"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { emails, sendEmail } from "@/lib/email";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_MAX_FILES, ATTACHMENT_TYPES } from "@/lib/support";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const MIGRATION_HINT = "Support needs the latest database update (migration 20261205).";
const friendly = (msg?: string) => (msg && /does not exist|schema cache|ticket_messages|customer_ticket_action/.test(msg) ? MIGRATION_HINT : "Something went wrong. Please try again.");

const attachment = z.object({
  path: z.string().max(300),
  name: z.string().trim().min(1).max(160),
  size: z.number().int().min(1).max(ATTACHMENT_MAX_BYTES),
  type: z.enum(ATTACHMENT_TYPES as [string, ...string[]]),
});
const attachments = z.array(attachment).max(ATTACHMENT_MAX_FILES).default([]);
const APP_VERSION = process.env.npm_package_version ?? "0.1.0";

/** Only safe, non-sensitive context is stored with a ticket — never passwords, keys or payment data. */
function safeContext(input: { page?: string; userAgent?: string }) {
  const page = (input.page ?? "").startsWith("/") ? (input.page ?? "").split("?")[0]!.slice(0, 200) : null;
  const ua = (input.userAgent ?? "").slice(0, 200);
  return { page, app_version: APP_VERSION, browser: ua || null };
}

const ticketInput = z.object({
  subject: z.string().trim().min(3, "Add a short subject").max(200),
  message: z.string().trim().min(5, "Describe the issue in a few words").max(5000),
  category: z.enum(["getting_started", "quotations", "customers", "pricing", "branding", "sharing", "account", "billing", "troubleshooting", "other"]).default("other"),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  related_quote_id: z.guid().nullable().optional(),
  attachments,
  page: z.string().max(500).optional(),
  userAgent: z.string().max(500).optional(),
});

export async function createTicket(input: z.input<typeof ticketInput>): Promise<Result<{ id: string; reference: string }>> {
  const ctx = await requireAgency();
  if (!rateLimit(`ticket:${ctx.userId}`, 5, 60 * 60_000).ok) return { ok: false, error: "You've opened several requests recently. Please add to an existing one or wait a little." };
  const p = ticketInput.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid request" };
  const d = p.data;
  if (d.attachments.some((a) => !a.path.startsWith(`${ctx.agency.id}/`))) return { ok: false, error: "Invalid attachment." };
  const supabase = await createClient();
  if (d.related_quote_id) {
    const { data } = await supabase.from("quotes").select("id").eq("id", d.related_quote_id).maybeSingle();
    if (!data) return { ok: false, error: "That quotation wasn't found." };
  }
  const { data, error } = await supabase
    .from("support_tickets")
    .insert({
      agency_id: ctx.agency.id, user_id: ctx.userId, email: ctx.email, subject: d.subject, message: d.message,
      category: d.category, priority: d.priority, related_quote_id: d.related_quote_id ?? null,
      context: { ...safeContext(d), attachments: d.attachments },
    })
    .select("id, reference")
    .single();
  if (error || !data) return { ok: false, error: friendly(error?.message) };
  await sendEmail({ to: ctx.email, ...emails.ticketReceived({ reference: data.reference, subject: d.subject, ticketId: data.id }) });
  revalidatePath("/dashboard/support");
  return { ok: true, id: data.id, reference: data.reference };
}

export async function replyToTicket(input: { ticketId: string; body: string; attachments?: z.input<typeof attachments> }): Promise<Result> {
  const ctx = await requireAgency();
  if (!rateLimit(`ticket-reply:${ctx.userId}`, 30, 60 * 60_000).ok) return { ok: false, error: "Please slow down a little." };
  const id = z.guid().safeParse(input.ticketId);
  const body = z.string().trim().min(1, "Write a message first").max(10000).safeParse(input.body);
  const files = attachments.safeParse(input.attachments ?? []);
  if (!id.success || !body.success || !files.success) return { ok: false, error: body.success ? "Invalid request" : body.error.issues[0]!.message };
  if (files.data.some((a) => !a.path.startsWith(`${ctx.agency.id}/`))) return { ok: false, error: "Invalid attachment." };
  const supabase = await createClient();
  const { error } = await supabase.from("ticket_messages").insert({ ticket_id: id.data, author_type: "customer", author_id: ctx.userId, body: body.data, attachments: files.data });
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath(`/dashboard/support/tickets/${id.data}`);
  revalidatePath("/dashboard/support");
  return { ok: true };
}

export async function ticketAction(ticketId: string, action: "read" | "close" | "reopen" | "rate", score?: number, comment?: string): Promise<Result> {
  await requireAgency();
  if (!z.guid().safeParse(ticketId).success) return { ok: false, error: "Not found" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("customer_ticket_action", { p_ticket: ticketId, p_action: action, p_score: score ?? null, p_comment: comment?.slice(0, 1000) ?? null });
  if (error) return { ok: false, error: /NOT_RESOLVED/.test(error.message) ? "You can rate a request once it's resolved." : friendly(error.message) };
  if (action !== "read") { revalidatePath(`/dashboard/support/tickets/${ticketId}`); revalidatePath("/dashboard/support"); }
  return { ok: true };
}

export async function articleFeedback(articleId: string, helpful: boolean, comment?: string): Promise<Result> {
  const ctx = await requireAgency();
  if (!z.guid().safeParse(articleId).success) return { ok: false, error: "Not found" };
  const supabase = await createClient();
  const { error } = await supabase.from("help_feedback").upsert(
    { article_id: articleId, agency_id: ctx.agency.id, user_id: ctx.userId, helpful, comment: comment?.trim().slice(0, 1000) || null },
    { onConflict: "article_id,user_id" },
  );
  return error ? { ok: false, error: friendly(error.message) } : { ok: true };
}
