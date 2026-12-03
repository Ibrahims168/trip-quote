import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** True when this session still has to pass the two-factor step (account has a verified factor, session is aal1). */
export async function needsMfa(supabase: SupabaseClient) {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
}
