import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { limitByIp } from "@/lib/rate-limit";
import { emails, sendEmail } from "@/lib/email";

export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{20,64}$/.test(token)) return NextResponse.json({ ok: false }, { status: 400 });
  if (!(await limitByIp(`view:${token}`, 20, 60_000)).ok) return NextResponse.json({ ok: false }, { status: 429 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("track_quote_view", { p_token: token });
  if (error || !data) return NextResponse.json({ ok: false }, { status: 404 });

  const info = data as { first_view?: boolean; skipped?: boolean; plan?: string; agency_email?: string; customer_name?: string; reference?: string; title?: string; quote_id?: string };
  // First-view notification is a tracking feature (Professional+)
  if (info.first_view && info.plan !== "free" && info.agency_email) {
    const tpl = emails.quoteViewed({ customerName: info.customer_name ?? "", reference: info.reference ?? "", title: info.title ?? "", quoteId: info.quote_id ?? "" });
    await sendEmail({ to: info.agency_email, ...tpl });
  }
  return NextResponse.json({ ok: true });
}
