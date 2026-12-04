import { redirect } from "next/navigation";

/**
 * Smart Import now lives inside the AI workspace on Home. Old links keep
 * working: /dashboard/ai/import?quote=ID opens Home in Smart Import mode with
 * that quotation offered as the destination for the extracted services.
 */
export default async function SmartImportPage({ searchParams }: { searchParams: Promise<{ quote?: string }> }) {
  const sp = await searchParams;
  const quote = sp.quote && /^[0-9a-f-]{36}$/i.test(sp.quote) ? `&quote=${sp.quote}` : "";
  redirect(`/dashboard/home?tool=import${quote}`);
}
