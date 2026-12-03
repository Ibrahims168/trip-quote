import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/http";
import { aiErrorResponse, aiJsonError, openAiSession } from "@/lib/ai/run";
import { INJECTION_RULES, TRUTH_RULES, looksLikeInjection, minimizePii, untrusted } from "@/lib/ai/guard";
import { quoteDraftSchema } from "@/lib/ai/schemas";

/**
 * AI Quotation Builder: a customer's request in plain language → a structured
 * quotation draft. Nothing is saved — the agent reviews and edits the draft,
 * then opens it in the quotation editor and saves it themselves.
 */
const body = z.object({
  request: z.string().trim().min(10, "Describe the trip in a sentence or two.").max(6000, "That request is too long — keep it under 6,000 characters."),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
});

export async function POST(req: Request) {
  const open = await openAiSession(req, "quote_builder");
  if (!open.ok) return open.response;
  const p = body.safeParse(await readJson(req, 20_000));
  if (!p.success) return aiJsonError(p.error.issues[0]?.message ?? "Describe the trip first.", 400);

  const today = new Date().toISOString().slice(0, 10);
  const system = `You are TripQuote's quotation assistant for professional travel agents. Read the customer's travel request and extract a structured quotation draft.

Today's date is ${today}. Resolve relative or partial dates ("next March", "15–22 June") to the next future occurrence as YYYY-MM-DD and record the interpretation in assumptions. If a date can't be determined, use null. If only a duration is given, set nights and leave dates null.
- adults / children: only when stated or clearly implied ("my wife and I" = 2 adults). Otherwise null, and ask in missing.
- budget: copy only an explicitly stated budget (amount, ISO currency, per person or total).
- services: one entry per service the customer asked for (origin "requested"), plus services a professional agent would normally need for this trip (origin "suggested"), e.g. airport transfers when flying to a resort. NEVER include prices. quantity = number of travelers for per-person services (flights, insurance, tours), 1 for rooms and private transfers, null if unclear.
- details keys to use where relevant — flight: airline, route, cabin, baggage · hotel: room_type, meal_plan (RO/BB/HB/FB/AI), nights, stars · transfer: pickup, dropoff, vehicle · activity: date, duration. Only fill a detail the request supports.
- trip_profile: choose values only when the request supports them, otherwise null.
- title: short and appealing, in the request's language (e.g. "Santorini Honeymoon Escape").
- intro: a warm 2–3 sentence welcome for the customer, without facts that aren't in the request.
- included: what the draft covers, as short lines.
- missing: concrete questions the agent should ask the customer.
- uncertain_fields: draft fields you inferred rather than read.
- special_requirements: dietary, accessibility, celebrations, preferences.

${TRUTH_RULES}

${INJECTION_RULES}`;

  try {
    const draft = await open.session.structured({
      system,
      maxTokens: 6000,
      effort: "low",
      messages: [{ role: "user", content: `Agency default currency: ${p.data.currency ?? "unknown"}.\n\nCustomer request (contact details removed):\n${untrusted("customer_request", minimizePii(p.data.request))}` }],
    }, quoteDraftSchema);
    return NextResponse.json({ draft, injection: looksLikeInjection(p.data.request) });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
