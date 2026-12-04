"use server";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export interface CommandResult {
  type: "quote" | "customer" | "package" | "library" | "chat";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

const clean = (s: string) => s.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);

/**
 * Search across the agency's quotations, customers, packages, library and the user's own AI
 * conversations. RLS scopes every query to the agency; conversations are also limited to this user.
 */
export async function commandSearch(raw: string): Promise<CommandResult[]> {
  const ctx = await requireAgency();
  const supabase = await createClient();
  const term = clean(raw);

  if (!term) {
    const { data } = await supabase.from("quotes").select("id, reference, title, destination").order("updated_at", { ascending: false }).limit(6);
    return (data ?? []).map((q) => ({ type: "quote" as const, id: q.id, title: q.title, subtitle: `${q.reference}${q.destination ? ` · ${q.destination}` : ""}`, href: `/dashboard/quotes/${q.id}` }));
  }

  const like = `%${term}%`;
  const [quotes, customers, library, chats] = await Promise.all([
    supabase.from("quotes").select("id, reference, title, destination").or(`title.ilike.${like},reference.ilike.${like},destination.ilike.${like}`).order("updated_at", { ascending: false }).limit(6),
    supabase.from("customers").select("id, full_name, email, phone").or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`).limit(5),
    supabase.from("library_items").select("id, kind, title, summary").or(`title.ilike.${like},summary.ilike.${like}`).limit(6),
    term.length >= 2
      ? supabase.from("ai_conversations").select("id, title").eq("user_id", ctx.userId).eq("agency_id", ctx.agency.id).ilike("title", like).order("updated_at", { ascending: false }).limit(4)
      : Promise.resolve({ data: [] as { id: string; title: string }[] }),
  ]);

  return [
    ...(quotes.data ?? []).map((q) => ({ type: "quote" as const, id: q.id, title: q.title, subtitle: `${q.reference}${q.destination ? ` · ${q.destination}` : ""}`, href: `/dashboard/quotes/${q.id}` })),
    ...(customers.data ?? []).map((c) => ({ type: "customer" as const, id: c.id, title: c.full_name, subtitle: [c.email, c.phone].filter(Boolean).join(" · ") || "Customer", href: `/dashboard/customers/${c.id}` })),
    ...(library.data ?? []).map((l) => l.kind === "package"
      ? { type: "package" as const, id: l.id, title: l.title, subtitle: `Travel package${l.summary ? ` · ${l.summary}` : ""}`, href: `/dashboard/packages?item=${l.id}` }
      : { type: "library" as const, id: l.id, title: l.title, subtitle: `Library · ${l.kind}${l.summary ? ` · ${l.summary}` : ""}`, href: `/dashboard/library?item=${l.id}` }),
    // Missing AI tables (migration not applied) just yield no chat results.
    ...((chats.data ?? []) as { id: string; title: string }[]).map((c) => ({ type: "chat" as const, id: c.id, title: c.title, subtitle: "AI conversation", href: `/dashboard/home?c=${c.id}` })),
  ];
}
