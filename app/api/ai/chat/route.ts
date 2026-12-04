import { z } from "zod";
import { readJson } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";
import { log } from "@/lib/logger";
import { aiJsonError, openAiSession, textStream } from "@/lib/ai/run";
import { INJECTION_RULES, TRUTH_RULES, minimizePii, untrusted } from "@/lib/ai/guard";
import { buildPageContext, type PageKind } from "@/lib/ai/context";
import { outlineSchema } from "@/lib/ai/outline";
import { missingAiTable } from "@/lib/ai/config";
import type { AiMessage } from "@/lib/ai/providers";

/**
 * AI Copilot chat. Context-aware: the server loads what the agent is looking
 * at (through row-level security) and streams an answer. The Copilot can
 * explain and draft, but it cannot change data — actions stay with the agent.
 * Conversations are saved per user once the AI migration is applied.
 */
export const maxDuration = 90;

const KINDS = ["quote", "new_quote", "quotes", "customer", "customers", "analytics", "library", "overview", "ai", "other"] as const;
const body = z.object({
  conversation_id: z.guid().optional().nullable(),
  message: z.string().trim().min(1).max(4000),
  page: z.object({ kind: z.enum(KINDS).catch("other"), id: z.string().max(40).optional().nullable() }).default({ kind: "other" }),
  draft: outlineSchema.optional().nullable(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) })).max(12).default([]),
});

export async function POST(req: Request) {
  const open = await openAiSession(req, "copilot");
  if (!open.ok) return open.response;
  const p = body.safeParse(await readJson(req, 400_000));
  if (!p.success) return aiJsonError("Message is empty or too long.", 400);
  const d = p.data;
  const { ctx } = open.session;
  const supabase = await createClient();

  const page = await buildPageContext(supabase, { kind: d.page.kind as PageKind, id: d.page.id }, { draft: d.draft ?? null, minMargin: Number(ctx.agency.min_margin ?? 5) });

  // Conversation persistence (private to this user; RLS-enforced).
  let conversationId = d.conversation_id ?? null;
  let history: AiMessage[] = d.history.map((h) => ({ role: h.role, content: h.content }));
  let persist = true;
  if (conversationId) {
    const { data, error } = await supabase.from("ai_messages").select("role, content").eq("conversation_id", conversationId).order("created_at", { ascending: false }).limit(12);
    if (error) persist = false;
    else if (data) history = data.reverse().map((m) => ({ role: m.role as "user" | "assistant", content: String(m.content) }));
  } else {
    const { data, error } = await supabase.from("ai_conversations")
      .insert({ agency_id: ctx.agency.id, user_id: ctx.userId, title: d.message.replace(/\s+/g, " ").slice(0, 80), context: { kind: d.page.kind, id: d.page.id ?? null, label: page.label.slice(0, 200) } })
      .select("id").single();
    if (error) {
      persist = false;
      if (!missingAiTable(error.message)) log.warn("ai.conversation_create_failed", { code: error.code });
    } else conversationId = data.id as string;
  }
  if (persist && conversationId) {
    await supabase.from("ai_messages").insert({ conversation_id: conversationId, agency_id: ctx.agency.id, user_id: ctx.userId, role: "user", content: d.message, meta: { page: d.page.kind } });
  }

  const system = `You are TripQuote AI, the copilot inside TripQuote — a quotation platform for travel agencies. You help the agents of ${ctx.agency.name} work faster: improving quotations, summarizing customers, explaining business performance, and drafting reusable templates and messages.

The agent is currently viewing ${page.label}. TripQuote data for this page is provided below; it has already been limited to what this agent is allowed to see.

How to answer:
- Be concise and practical. Use short markdown bullets and **bold** for key points. No tables wider than 4 columns.
- Refer to concrete items from the context (service names, day numbers, figures).
- Every financial figure in the context was calculated by TripQuote. Quote figures exactly as given; never recompute totals, margins or conversions yourself.
- Supplier costs, profit and margin are private to the agency — fine to discuss with the agent, but never put them in text meant for the customer.
- You cannot change quotations, send messages or save anything. When you recommend a change, describe it; the agent applies it with TripQuote's buttons (e.g. "Review quotation", "Insert itinerary").
- If the context doesn't contain what's asked, say so instead of guessing.
- For business questions (performance, conversion, margins, destinations, forecasts, what-ifs): name the figures, periods and definitions behind every conclusion (e.g. "win rate 32% → 27%, last 30 days vs the 30 before"). Keep conversion rate and win rate distinct, and accepted value distinct from confirmed bookings and collected cash. Priority scores are rankings, not probabilities. Never invent a trend or a cause the figures don't show — offer possible explanations as possibilities to check.

${TRUTH_RULES}

${INJECTION_RULES}

TRIPQUOTE CONTEXT:
${untrusted("tripquote_context", page.text, 30_000)}`;

  const messages: AiMessage[] = [...history.slice(-12), { role: "user", content: minimizePii(d.message) }];
  // Providers require the first message to be from the user.
  while (messages.length && messages[0]!.role !== "user") messages.shift();

  return textStream(async (write) => {
    const res = await open.session.stream({ system, messages, maxTokens: 3000, effort: "low" }, write);
    const answer = res.stop === "refusal" ? "The AI declined this request." : res.text;
    if (res.stop === "refusal") write("\n\n[[error:The AI declined this request.]]");
    if (persist && conversationId && answer.trim()) {
      await supabase.from("ai_messages").insert({ conversation_id: conversationId, agency_id: ctx.agency.id, user_id: ctx.userId, role: "assistant", content: answer.slice(0, 20_000), meta: { model: open.session.conn.model } });
      await supabase.from("ai_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
    }
  }, conversationId ? { "X-Conversation-Id": conversationId } : {});
}
