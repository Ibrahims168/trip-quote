import { NextResponse } from "next/server";
import { z } from "zod";
import { getAgencyContext } from "@/lib/auth";
import { isSameOrigin, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { openAiSession } from "@/lib/ai/run";
import { AiError } from "@/lib/ai/providers";
import { INJECTION_RULES, TRUTH_RULES, untrusted } from "@/lib/ai/guard";
import { outlineSchema, outlineToText } from "@/lib/ai/outline";
import { reviewQuote, type ReviewFinding } from "@/lib/ai/review-rules";
import { aiReviewSchema } from "@/lib/ai/schemas";

/**
 * Quotation Review. The rule-based checks always run (any plan, no AI key
 * needed). With `ai: true` and AI available, the model adds qualitative
 * suggestions — clearly marked as AI. Selling prices are shared with the
 * model; supplier costs, internal notes and customer details are not.
 */
const body = z.object({ outline: outlineSchema, ai: z.boolean().default(false) });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Your session expired — please sign in again." }, { status: 401 });
  if (!rateLimit(`review:${ctx.userId}`, 60, 10 * 60_000).ok) return NextResponse.json({ error: "Too many reviews — wait a moment." }, { status: 429 });

  const raw = await readJson(req, 400_000);
  const p = body.safeParse(raw);
  if (!p.success) return NextResponse.json({ error: "That quotation couldn't be read for review." }, { status: 400 });
  const findings: ReviewFinding[] = reviewQuote(p.data.outline, { minMargin: Number(ctx.agency.min_margin ?? 5) });

  if (!p.data.ai) return NextResponse.json({ findings, ai: null });

  const open = await openAiSession(req, "review");
  if (!open.ok) {
    const j = (await open.response.json()) as { error?: string };
    return NextResponse.json({ findings, ai: null, aiUnavailable: j.error ?? "AI review isn't available." });
  }
  try {
    const known = findings.map((f) => `- ${f.title}`).join("\n") || "(none)";
    const out = await open.session.structured({
      system: `You review travel quotations for a professional travel agency before they are sent to the customer. Add up to 6 findings that the automatic checks below did not already cover: missing services a traveler would need, logistics that don't work (e.g. a day trip far from the hotel, arrival late at night with a full day planned), unclear or inconsistent wording, itinerary days that don't match the services, and missing practical information. Be specific and concrete; reference service names or day numbers. Do not repeat automatic findings. Do not comment on supplier costs or recompute totals. Never state visa rules, prices or availability as facts — suggest the agent verify instead.

${TRUTH_RULES}

${INJECTION_RULES}`,
      maxTokens: 3000,
      effort: "medium",
      messages: [{ role: "user", content: `Automatic checks already reported:\n${known}\n\nQuotation:\n${untrusted("quotation", outlineToText(p.data.outline, false))}` }],
    }, aiReviewSchema);
    const aiFindings: ReviewFinding[] = out.findings.map((f, i) => ({ id: `ai-${i}`, severity: f.severity, area: f.area, title: f.title, detail: f.detail, source: "ai" }));
    return NextResponse.json({ findings: [...findings, ...aiFindings], ai: { summary: out.summary } });
  } catch (e) {
    return NextResponse.json({ findings, ai: null, aiUnavailable: e instanceof AiError ? e.message : "The AI review failed — the automatic checks above are still valid." });
  }
}
