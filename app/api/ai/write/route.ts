import { z } from "zod";
import { readJson } from "@/lib/http";
import { createClient } from "@/lib/supabase/server";
import { aiJsonError, openAiSession, textStream } from "@/lib/ai/run";
import { INJECTION_RULES, firstName, minimizePii, untrusted } from "@/lib/ai/guard";
import { AI_LANGUAGES, WRITE_KINDS, WRITE_TONES } from "@/lib/ai/catalog";

/**
 * Writing Assistant — streams a draft message. It only WRITES: sending is
 * always a separate, explicit action by the agent (copy, email, WhatsApp).
 */
const body = z.object({
  kind: z.enum(Object.keys(WRITE_KINDS) as [keyof typeof WRITE_KINDS, ...(keyof typeof WRITE_KINDS)[]]),
  tone: z.enum(Object.keys(WRITE_TONES) as [keyof typeof WRITE_TONES, ...(keyof typeof WRITE_TONES)[]]).default("warm"),
  language: z.enum(["en", "he", "ar"]).default("en"),
  quote_id: z.guid().optional().nullable(),
  customer_id: z.guid().optional().nullable(),
  instructions: z.string().max(1500).optional().nullable(),
  source_text: z.string().max(6000).optional().nullable(),
});

const GUIDE: Record<keyof typeof WRITE_KINDS, string> = {
  customer_message: "A short message to the customer about their quotation (2–5 sentences).",
  follow_up: "A friendly follow-up nudging the customer about a quotation they haven't answered. Helpful, never pushy; offer to adjust anything.",
  email: "An email. First line: \"Subject: …\", then a blank line, then the body with greeting and sign-off from the agency.",
  whatsapp: "A WhatsApp message: conversational, 2–4 short lines, at most one emoji, no subject line.",
  description: "A persuasive quotation introduction / trip description (one or two paragraphs) to show on the proposal.",
  policy: "A clear cancellation policy TEMPLATE for a travel agency (tiered by days before departure). Start with the line \"Template — verify against your supplier terms before use.\"",
};

export async function POST(req: Request) {
  const open = await openAiSession(req, "writing");
  if (!open.ok) return open.response;
  const p = body.safeParse(await readJson(req, 40_000));
  if (!p.success) return aiJsonError("That writing request wasn't valid.", 400);
  const d = p.data;
  const { ctx } = open.session;

  // Facts come from the database through row-level security — never from the browser.
  const supabase = await createClient();
  const facts: string[] = [`Agency name: ${ctx.agency.name}`, `Agent first name: ${firstName(ctx.fullName) || "(not set)"}`];
  if (d.quote_id) {
    const { data: q } = await supabase.from("quotes").select("title, destination, start_date, end_date, adults, children, total, currency, valid_until, status, view_count, sent_at, customer:customers(full_name)").eq("id", d.quote_id).maybeSingle();
    if (!q) return aiJsonError("Quotation not found.", 404);
    const cust = q.customer as unknown as { full_name?: string } | null;
    facts.push(
      `Quotation: ${q.title} · ${q.destination || "destination not set"} · ${q.start_date ?? "?"} → ${q.end_date ?? "?"} · ${q.adults} adults, ${q.children} children`,
      `Total price: ${q.total} ${q.currency} (state it only if relevant)`,
      `Valid until: ${q.valid_until ?? "not set"} · status: ${q.status} · viewed ${q.view_count ?? 0} times${q.sent_at ? ` · sent ${String(q.sent_at).slice(0, 10)}` : ""}`,
      `Customer first name: ${firstName(cust?.full_name) || "(unknown — use a neutral greeting)"}`,
    );
  } else if (d.customer_id) {
    const { data: c } = await supabase.from("customers").select("full_name, preferences").eq("id", d.customer_id).maybeSingle();
    if (!c) return aiJsonError("Customer not found.", 404);
    facts.push(`Customer first name: ${firstName(c.full_name as string)}`, `Customer preferences: ${JSON.stringify(c.preferences ?? {})}`);
  }

  const system = `You write messages for a travel agency's agents to send to their customers.
Task: ${GUIDE[d.kind]}
Tone: ${WRITE_TONES[d.tone]}. Language: ${AI_LANGUAGES[d.language]} (write the whole text in this language, natural for native speakers).
Write only the text itself — no preamble, no explanations, no placeholders in square brackets, no markdown headings. The agent adds the quotation link separately, so don't invent URLs.
Use only the facts provided. Never invent prices, availability, discounts, deadlines or visa rules.

${INJECTION_RULES}`;

  const user = [
    `Facts from TripQuote:\n${untrusted("tripquote_facts", facts.join("\n"))}`,
    d.source_text ? `Text to rewrite or translate:\n${untrusted("source_text", minimizePii(d.source_text))}` : "",
    d.instructions ? `Agent's instructions:\n${untrusted("agent_instructions", minimizePii(d.instructions))}` : "",
  ].filter(Boolean).join("\n\n");

  return textStream(async (write) => {
    const res = await open.session.stream({ system, maxTokens: 2000, effort: "low", messages: [{ role: "user", content: user }] }, write);
    if (res.stop === "refusal") write("\n\n[[error:The AI declined this request.]]");
  });
}
