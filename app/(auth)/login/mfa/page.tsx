import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { needsMfa } from "@/lib/mfa";
import { safeNextPath } from "@/lib/safe-redirect";
import { MfaForm } from "./mfa-form";

export const metadata: Metadata = { title: "Two-factor verification", robots: { index: false } };

export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNextPath((await searchParams).next);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  if (!(await needsMfa(supabase))) redirect(next);
  return <MfaForm next={next} />;
}
