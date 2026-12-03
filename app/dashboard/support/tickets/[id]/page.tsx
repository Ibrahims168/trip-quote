import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TicketConversation, type Message } from "./conversation";

export const metadata: Metadata = { title: "Support request" };
export const dynamic = "force-dynamic";

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAgency();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: t }, { data: msgs }] = await Promise.all([
    supabase.from("support_tickets").select("id, reference, subject, category, status, priority, created_at, related_quote_id, satisfaction, satisfaction_comment, customer_unread, quote:quotes(reference, title)").eq("id", id).maybeSingle(),
    supabase.from("ticket_messages").select("id, author_type, body, attachments, created_at").eq("ticket_id", id).order("created_at"),
  ]);
  if (!t) notFound();

  // Short-lived signed links for private attachments (storage rules restrict them to this agency)
  const paths = (msgs ?? []).flatMap((m) => ((m.attachments ?? []) as { path: string }[]).map((a) => a.path));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("support-attachments").createSignedUrls(paths, 60 * 60);
    for (const s of data ?? []) if (s.signedUrl && s.path) signed.set(s.path, s.signedUrl);
  }
  const messages: Message[] = (msgs ?? []).map((m) => ({
    ...m,
    attachments: ((m.attachments ?? []) as { path: string; name: string; size: number; type: string }[]).map((a) => ({ ...a, url: signed.get(a.path) ?? null })),
  })) as Message[];

  return <TicketConversation ticket={t as never} messages={messages} agencyId={ctx.agency.id} />;
}
