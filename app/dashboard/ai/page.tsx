import { redirect } from "next/navigation";

/**
 * The AI Copilot now lives on Home — one AI-first workspace. Old links keep
 * working: /dashboard/ai?tool=itinerary opens Home with that tool selected.
 */
const TOOLS: Record<string, string> = { builder: "quote", quote: "quote", itinerary: "itinerary", writing: "write", write: "write", ask: "ask", import: "import", analytics: "analytics" };

export default async function AiPage({ searchParams }: { searchParams: Promise<{ tool?: string; tab?: string }> }) {
  const sp = await searchParams;
  const tool = TOOLS[sp.tool ?? sp.tab ?? ""];
  redirect(tool ? `/dashboard/home?tool=${tool}` : "/dashboard/home");
}
