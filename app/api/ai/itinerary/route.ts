import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson } from "@/lib/http";
import { getExtensionAccess } from "@/lib/extensions/server";
import { aiErrorResponse, aiJsonError, openAiSession } from "@/lib/ai/run";
import { INJECTION_RULES, TRUTH_RULES, minimizePii, untrusted } from "@/lib/ai/guard";
import { itineraryDaySchema, itinerarySchema } from "@/lib/ai/schemas";

/**
 * AI Itinerary Generator.
 *  full    — a complete day-by-day draft from destination, dates and preferences
 *  day     — regenerate one day, keeping the rest of the trip in mind
 *  shorten — tighten every description
 *  restyle — rewrite the itinerary in a different travel style
 * Output is a draft for the editor; nothing is sent or saved automatically.
 */
const day = z.object({
  title: z.string().max(200).default(""),
  location: z.string().max(200).default(""),
  description: z.string().max(5000).default(""),
  accommodation: z.string().max(200).default(""),
  transport: z.string().max(200).default(""),
  activities: z.array(z.string().max(200)).max(30).default([]),
});
const optionalText = (max: number) => z.string().max(max).optional().nullable();

const fullInput = z.object({
  mode: z.literal("full").optional(),
  destination: z.string().trim().min(2, "Add a destination first.").max(200),
  title: optionalText(200),
  start_date: z.string().optional().nullable(),
  end_date: z.string().optional().nullable(),
  days: z.number().int().min(1).max(30).optional().nullable(),
  adults: z.number().int().min(0).max(50).default(2),
  children: z.number().int().min(0).max(50).default(0),
  interests: z.array(z.string().max(40)).max(12).default([]),
  budget: z.enum(["budget", "mid", "luxury"]).optional().nullable(),
  pace: z.enum(["relaxed", "balanced", "packed"]).optional().nullable(),
  style: optionalText(80),
  hotels: z.array(z.string().max(200)).max(10).default([]),
  notes: optionalText(1500),
});
const editInput = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("day"), destination: z.string().max(200).default(""), days: z.array(day).min(1).max(30), index: z.number().int().min(0), instruction: optionalText(500) }),
  z.object({ mode: z.literal("shorten"), destination: z.string().max(200).default(""), days: z.array(day).min(1).max(30) }),
  z.object({ mode: z.literal("restyle"), destination: z.string().max(200).default(""), days: z.array(day).min(1).max(30), style: z.string().trim().min(2).max(80) }),
]);

const SYSTEM = `You are an expert travel designer writing itineraries for a professional travel agency's quotations.
Write warm, specific, realistic days. Respect travel times between places. Each description is 2–3 sentences unless asked otherwise. activities: 2–4 short items.
accommodation: only use hotel names the agent provided; otherwise leave it empty. transport: how the travelers move that day (e.g. "Private transfer", "Ferry to Naxos"), or empty.
Never mention prices, availability, opening hours or entry/visa rules as facts.

${TRUTH_RULES}

${INJECTION_RULES}`;

const daysText = (days: z.output<typeof day>[]) => JSON.stringify(days.map((d, i) => ({ day: i + 1, ...d })));

export async function POST(req: Request) {
  const raw = await readJson(req, 120_000);
  const mode = (raw as { mode?: string } | null)?.mode ?? "full";

  const open = await openAiSession(req, "itinerary");
  if (!open.ok) return open.response;
  const { session } = open;

  try {
    if (mode === "full") {
      const p = fullInput.safeParse(raw);
      if (!p.success) return aiJsonError(p.error.issues[0]?.message ?? "Add a destination first.", 400);
      const d = p.data;
      const cap = Number((await getExtensionAccess()).settings("ai-assistant").days_cap) || 14;
      let n = d.days ?? 5;
      if (d.start_date && d.end_date) {
        const diff = Math.round((Date.parse(d.end_date) - Date.parse(d.start_date)) / 86_400_000) + 1;
        if (diff > 0) n = diff;
      }
      n = Math.max(1, Math.min(n, cap, 30));
      const brief = [
        `Destination: ${d.destination}`,
        d.title ? `Trip title: ${d.title}` : "",
        d.start_date ? `Arrival date: ${d.start_date}` : "",
        `Travelers: ${d.adults} adults${d.children ? `, ${d.children} children` : ""}`,
        d.interests.length ? `Interests: ${d.interests.join(", ")}` : "",
        d.budget ? `Budget level: ${d.budget}` : "",
        d.pace ? `Pace: ${d.pace}` : "",
        d.style ? `Travel style: ${d.style}` : "",
        d.hotels.length ? `Hotels booked (agent-provided): ${d.hotels.join("; ")}` : "",
      ].filter(Boolean).join("\n");
      const result = await session.structured({
        system: SYSTEM,
        maxTokens: 9000,
        effort: "low",
        messages: [{ role: "user", content: `Create exactly ${n} days (day 1 is arrival, day ${n} is departure when the trip is longer than 2 days).\n${untrusted("trip_brief", brief)}${d.notes ? `\nAgent notes:\n${untrusted("agent_notes", minimizePii(d.notes))}` : ""}` }],
      }, itinerarySchema);
      return NextResponse.json({ days: result.days.slice(0, n) });
    }

    const p = editInput.safeParse(raw);
    if (!p.success) return aiJsonError("That itinerary request wasn't valid.", 400);
    const e = p.data;
    if (e.mode === "day") {
      if (e.index >= e.days.length) return aiJsonError("That day doesn't exist.", 400);
      const one = await session.structured({
        system: SYSTEM,
        maxTokens: 2500,
        effort: "low",
        messages: [{ role: "user", content: `Rewrite only day ${e.index + 1} of this ${e.destination || ""} itinerary so it fits between the days around it. Return it as a single object.${e.instruction ? `\nAgent's instruction for this day:\n${untrusted("instruction", minimizePii(e.instruction))}` : ""}\nCurrent itinerary:\n${untrusted("itinerary", daysText(e.days))}` }],
      }, itineraryDaySchema);
      return NextResponse.json({ days: [one], index: e.index });
    }
    const task = e.mode === "shorten"
      ? "Shorten every day's description to one or two crisp sentences. Keep titles, locations, accommodation, transport and the same number of days; keep at most 3 activities per day."
      : `Rewrite the itinerary in a "${e.style}" travel style. Keep the same number of days, the same locations and any accommodation names; adjust tone, activities and pacing to the style.`;
    const result = await session.structured({
      system: SYSTEM,
      maxTokens: 9000,
      effort: "low",
      messages: [{ role: "user", content: `${task}\n${untrusted("itinerary", daysText(e.days))}` }],
    }, itinerarySchema);
    return NextResponse.json({ days: result.days.slice(0, e.days.length) });
  } catch (err) {
    return aiErrorResponse(err);
  }
}
