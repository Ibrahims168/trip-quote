"use server";
import { revalidatePath } from "next/cache";
import { requireAgency } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { firstError } from "@/lib/validation";
import { type LibraryItem, type LibraryItemInput } from "@/lib/library";
import { libraryItemSchema } from "@/lib/library-schema";
import { rateLimit } from "@/lib/rate-limit";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const COLUMNS = "id, kind, title, summary, data, favorite, use_count, last_used_at, updated_at";

function friendly(msg: string) {
  if (/library_items/.test(msg) && /does not exist|schema cache/.test(msg)) return "The library needs the latest database update. Run the Phase 1 migration in Supabase.";
  return "Could not save to the library. Please try again.";
}

export async function listLibrary(): Promise<Result<{ items: LibraryItem[] }>> {
  await requireAgency();
  const supabase = await createClient();
  const { data, error } = await supabase.from("library_items").select(COLUMNS).order("favorite", { ascending: false }).order("last_used_at", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }).limit(1000);
  if (error) return { ok: false, error: friendly(error.message) };
  return { ok: true, items: (data ?? []) as LibraryItem[] };
}

export async function saveLibraryItem(input: LibraryItemInput): Promise<Result<{ item: LibraryItem }>> {
  const ctx = await requireAgency();
  if (!rateLimit(`lib:${ctx.userId}`, 60, 60_000).ok) return { ok: false, error: "Too many changes — slow down a little." };
  const parsed = libraryItemSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const d = parsed.data;
  const supabase = await createClient();
  const row = { kind: d.kind, title: d.title, summary: d.summary, favorite: d.favorite, data: d.data };

  const q = d.id
    ? supabase.from("library_items").update(row).eq("id", d.id).select(COLUMNS).single()
    : supabase.from("library_items").insert({ ...row, agency_id: ctx.agency.id, created_by: ctx.userId }).select(COLUMNS).single();
  const { data, error } = await q;
  if (error || !data) return { ok: false, error: friendly(error?.message ?? "") };
  revalidatePath("/dashboard/library");
  return { ok: true, item: data as LibraryItem };
}

export async function toggleLibraryFavorite(id: string, favorite: boolean): Promise<Result> {
  await requireAgency();
  const supabase = await createClient();
  const { error } = await supabase.from("library_items").update({ favorite }).eq("id", id);
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/dashboard/library");
  return { ok: true };
}

export async function deleteLibraryItem(id: string): Promise<Result> {
  await requireAgency();
  const supabase = await createClient();
  const { error } = await supabase.from("library_items").delete().eq("id", id);
  if (error) return { ok: false, error: friendly(error.message) };
  revalidatePath("/dashboard/library");
  return { ok: true };
}

/** Records usage so "Recently used" and ranking stay useful. */
export async function markLibraryUsed(id: string): Promise<void> {
  await requireAgency();
  const supabase = await createClient();
  const { data } = await supabase.from("library_items").select("use_count").eq("id", id).maybeSingle();
  if (!data) return;
  await supabase.from("library_items").update({ use_count: (data.use_count ?? 0) + 1, last_used_at: new Date().toISOString() }).eq("id", id);
}
