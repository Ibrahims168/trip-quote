import { NextResponse } from "next/server";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { missingAiTable } from "@/lib/ai/config";

/** The signed-in user's AI conversations in this workspace, newest first. `?q=` searches titles. */
export async function GET(req: Request) {
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Signed out." }, { status: 401 });
  const url = new URL(req.url);
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit")) || 30));
  const term = (url.searchParams.get("q") ?? "").replace(/[%,()*\:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const supabase = await createClient();
  let q = supabase.from("ai_conversations").select("id, title, updated_at, context").eq("user_id", ctx.userId).eq("agency_id", ctx.agency.id);
  if (term.length >= 2) q = q.ilike("title", `%${term}%`);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(limit);
  if (error) return missingAiTable(error.message) ? NextResponse.json({ items: [] }) : NextResponse.json({ error: "Couldn't load conversations." }, { status: 500 });
  return NextResponse.json({ items: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
