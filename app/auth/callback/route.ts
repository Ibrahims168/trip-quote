import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { welcomeCookie } from "@/lib/motion/welcome";

/**
 * Handles links from Supabase Auth emails:
 *  - PKCE flow:       ?code=…
 *  - Token-hash flow: ?token_hash=…&type=signup|recovery|email_change
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const rawNext = searchParams.get("next") ?? "/dashboard/start";
  const next = safeNextPath(rawNext);
  const supabase = await createClient();

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  }

  if (!ok) return NextResponse.redirect(`${origin}/login?error=link`);
  const dest = type === "recovery" ? "/reset-password" : next;
  const res = NextResponse.redirect(`${origin}${dest}`);
  // A confirmed sign-up or sign-in link gets the one-time welcome; password recovery doesn't.
  if (type !== "recovery") res.cookies.set(welcomeCookie(type === "signup" ? "new" : "back"));
  return res;
}
