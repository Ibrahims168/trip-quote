import { readJson } from "@/lib/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { limitByIp } from "@/lib/rate-limit";
import { emails, sendEmail } from "@/lib/email";
import { kickAutomations } from "@/lib/integrations/server/kick";

const body = z.object({
  response: z.enum(["accepted", "rejected"]),
  note: z.string().max(2000).optional().default(""),
});

const MESSAGES: Record<string, [number, string]> = {
  EXPIRED: [410, "This quotation has expired."],
  ALREADY_RESPONDED: [409, "This quotation has already been answered."],
  NOT_FOUND: [404, "Quotation not found."],
};

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{20,64}$/.test(token)) return NextResponse.json({ error: "Invalid link" }, { status: 400 });
  if (!(await limitByIp(`respond`, 10, 10 * 60_000)).ok) return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });

  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_to_quote", { p_token: token, p_response: parsed.data.response, p_note: parsed.data.note.trim() || null });

  if (error) {
    const code = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    const [status, msg] = code ? MESSAGES[code]! : [500, "Something went wrong."];
    return NextResponse.json({ error: msg, code }, { status });
  }

  kickAutomations();
  const info = data as { quote_id: string; reference: string; title: string; total: number; currency: string; agency_email: string | null; customer_name: string | null };
  if (info.agency_email) {
    const tpl = emails.quoteResponded({
      accepted: parsed.data.response === "accepted",
      customerName: info.customer_name ?? "",
      reference: info.reference,
      title: info.title,
      total: Number(info.total),
      currency: info.currency,
      note: parsed.data.note,
      quoteId: info.quote_id,
    });
    await sendEmail({ to: info.agency_email, ...tpl });
  }
  return NextResponse.json({ ok: true });
}
