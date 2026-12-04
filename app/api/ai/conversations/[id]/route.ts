import { NextResponse } from "next/server";
import { z } from "zod";
import { getAgencyContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Read one of the signed-in user's AI conversations (RLS keeps it private).
 * A plain GET so the AI workspace can restore a chat on page load without
 * going through the server-action queue.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.guid().safeParse(id).success) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const ctx = await getAgencyContext();
  if (!ctx) return NextResponse.json({ error: "Signed out." }, { status: 401 });
  const supabase = await createClient();
  const [conv, msgs] = await Promise.all([
    supabase.from("ai_conversations").select("title").eq("id", id).eq("user_id", ctx.userId).maybeSingle(),
    supabase.from("ai_messages").select("role, content, meta, created_at").eq("conversation_id", id).order("created_at").limit(200),
  ]);
  if (conv.error || msgs.error || !conv.data) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ title: String(conv.data.title ?? ""), messages: msgs.data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}
