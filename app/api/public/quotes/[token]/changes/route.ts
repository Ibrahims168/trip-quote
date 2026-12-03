import { readJson } from "@/lib/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { limitByIp } from "@/lib/rate-limit";
import { emails, sendEmail } from "@/lib/email";

/** Customer asks for changes. Does NOT change the quotation status — it is a request, not a booking. */
const body = z.object({ note: z.string().trim().min(3).max(2000) });

const MESSAGES: Record<string, [number, string]> = {
  EXPIRED: [410, "This quotation has expired."],
  ALREADY_RESPONDED: [409, "This quotation has already been answered."],
  NOT_FOUND: [404, "Quotation not found."],
  TOO_MANY: [429, "Too many requests for this quotation today."],
  NOTE_REQUIRED: [400, "Please describe the changes you would like."],
};

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{20,64}$/.test(token)) return NextResponse.json({ error: "Invalid link" }, { status: 400 });
  if (!(await limitByIp("changes", 10, 10 * 60_000)).ok) return NextResponse.json({ error: "Too many requests. Please try again shortly.", code: "TOO_MANY" }, { status: 429 });

  const parsed = body.safeParse(await readJson(req));
  if (!parsed.success) return NextResponse.json({ error: "Please describe the changes you would like.", code: "NOTE_REQUIRED" }, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_quote_changes", { p_token: token, p_note: parsed.data.note });
  if (error) {
    const code = Object.keys(MESSAGES).find((k) => error.message.includes(k));
    const [status, msg] = code ? MESSAGES[code]! : [500, "Something went wrong."];
    if (!code) console.error("[changes] rpc failed", error.message);
    return NextResponse.json({ error: msg, code }, { status });
  }

  const info = data as { quote_id: string; reference: string; title: string; agency_email: string | null; customer_name: string | null };
  if (info.agency_email) {
    await sendEmail({ to: info.agency_email, ...emails.changesRequested({ customerName: info.customer_name ?? "", reference: info.reference, title: info.title, note: parsed.data.note, quoteId: info.quote_id }) });
  }
  return NextResponse.json({ ok: true });
}
