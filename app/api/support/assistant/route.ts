import { isSameOrigin, readJson } from "@/lib/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { searchArticles, type ArticleLite } from "@/lib/support";
import { markdownToText } from "@/lib/markdown";

/**
 * AI support assistant. Answers ONLY from published help articles (retrieved
 * by search), never sees agency data, and cannot change anything. Responses
 * are labelled as AI-generated in the UI. Requires OPENAI_API_KEY.
 */
const body = z.object({ question: z.string().trim().min(3).max(1000), history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).max(6).default([]) });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: "The assistant is not available right now." }, { status: 503 });
  if (!rateLimit(`assistant:${ctx.userId}`, 20, 60 * 60_000).ok) return NextResponse.json({ error: "You've asked a lot of questions — please try again later or open a ticket." }, { status: 429 });
  const p = body.safeParse(await readJson(req));
  if (!p.success) return NextResponse.json({ error: "Please ask a question." }, { status: 400 });

  const supabase = await createClient();
  const { data } = await supabase.from("help_articles").select("slug, title, summary, category, body").eq("published", true).limit(300);
  const articles = (data ?? []) as ArticleLite[];
  const relevant = searchArticles(articles, `${p.data.question} ${p.data.history.filter((h) => h.role === "user").map((h) => h.content).join(" ")}`, 4);
  const context = relevant.map((a) => `### ${a.title} (/dashboard/support/articles/${a.slug})\n${markdownToText(a.body ?? "").slice(0, 3500)}`).join("\n\n");

  const system = `You are TripQuote's support assistant for travel agents.
Answer ONLY using the documentation below. If the documentation does not cover the question, say you are not sure and suggest opening a support ticket — never invent features, settings, prices or steps.
You cannot see or change the user's account, quotations, customers or billing. Never claim to have done something.
Be concise (under 150 words), use short numbered steps when helpful, and end with the most relevant article link(s) in the form [Title](/dashboard/support/articles/slug).

DOCUMENTATION:
${context || "(no matching articles)"}`;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.2,
        max_tokens: 450,
        messages: [{ role: "system", content: system }, ...p.data.history, { role: "user", content: p.data.question }],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      console.error("[assistant] provider error", res.status);
      return NextResponse.json({ error: "The assistant couldn't answer right now. Try searching the help center or open a ticket." }, { status: 502 });
    }
    const json = await res.json();
    const answer = String(json.choices?.[0]?.message?.content ?? "").slice(0, 4000);
    return NextResponse.json({ answer, sources: relevant.map((a) => ({ slug: a.slug, title: a.title })), grounded: relevant.length > 0 });
  } catch {
    return NextResponse.json({ error: "The assistant timed out. Please try again." }, { status: 504 });
  }
}
