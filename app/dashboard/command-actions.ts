"use server";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export interface CommandResult {
  type: "quote" | "customer" | "library";
  id: string;
  title: string;
  subtitle: string;
  href: string;
}

const clean = (s: string) => s.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);

/** Search across the agency's quotations, customers and library. RLS scopes every query to the agency. */
export async function commandSearch(raw: string): Promise<CommandResult[]> {
  await requireAgency();
  const supabase = await createClient();
  const term = clean(raw);

  if (!term) {
    const { data } = await supabase.from("quotes").select("id, reference, title, destination").order("updated_at", { ascending: false }).limit(6);
    return (data ?? []).map((q) => ({ type: "quote" as const, id: q.id, title: q.title, subtitle: `${q.reference}${q.destination ? ` · ${q.destination}` : ""}`, href: `/dashboard/quotes/${q.id}` }));
  }

  const like = `%${term}%`;
  const [quotes, customers, library] = await Promise.all([
    supabase.from("quotes").select("id, reference, title, destination").or(`title.ilike.${like},reference.ilike.${like},destination.ilike.${like}`).order("updated_at", { ascending: false }).limit(6),
    supabase.from("customers").select("id, full_name, email, phone").or(`full_name.ilike.${like},email.ilike.${like},phone.ilike.${like}`).limit(5),
    supabase.from("library_items").select("id, kind, title, summary").or(`title.ilike.${like},summary.ilike.${like}`).limit(5),
  ]);

  return [
    ...(quotes.data ?? []).map((q) => ({ type: "quote" as const, id: q.id, title: q.title, subtitle: `${q.reference}${q.destination ? ` · ${q.destination}` : ""}`, href: `/dashboard/quotes/${q.id}` })),
    ...(customers.data ?? []).map((c) => ({ type: "customer" as const, id: c.id, title: c.full_name, subtitle: [c.email, c.phone].filter(Boolean).join(" · ") || "Customer", href: `/dashboard/quotes/new?customer=${c.id}` })),
    ...(library.data ?? []).map((l) => ({ type: "library" as const, id: l.id, title: l.title, subtitle: `Library · ${l.kind}${l.summary ? ` · ${l.summary}` : ""}`, href: `/dashboard/library` })),
  ];
}
