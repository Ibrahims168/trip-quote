"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, ShieldCheck, Smartphone } from "lucide-react";
// The browser Supabase client is loaded only when needed (uploads / sign-in security), keeping it out of the page bundle.
const browserClient = () => import("@/lib/supabase/client").then((m) => m.createClient());
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { recordMfaChange } from "./actions";

type Factor = { id: string; friendly_name?: string | null; status: string; created_at: string };
type Enrollment = { factorId: string; qr: string; secret: string };

/**
 * Two-factor authentication with an authenticator app (TOTP), backed by
 * Supabase Auth MFA. Once enabled, sign-in requires a 6-digit code and the
 * database refuses agency data to sessions that haven't passed it.
 */
export function TwoFactor() {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [enrolling, setEnrolling] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await (await browserClient()).auth.mfa.listFactors();
    if (error) { setUnavailable(true); setFactors([]); return; }
    setFactors((data?.totp ?? []).filter((f) => f.status === "verified") as Factor[]);
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function start() {
    setBusy(true);
    const supabase = (await browserClient());
    // Clear abandoned, unverified attempts so a fresh QR code can be issued.
    const { data: existing } = await supabase.auth.mfa.listFactors();
    for (const f of existing?.all ?? []) if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toLocaleDateString()}` });
    setBusy(false);
    if (error || !data) {
      toast.error("Two-factor authentication isn't available right now. Please try again later.");
      return;
    }
    setEnrolling({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    setCode("");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!enrolling || busy) return;
    setBusy(true);
    const { error } = await (await browserClient()).auth.mfa.challengeAndVerify({ factorId: enrolling.factorId, code: code.trim() });
    setBusy(false);
    if (error) return void toast.error("That code didn't match. Check the time on your phone and try the newest code.");
    await recordMfaChange(true);
    setEnrolling(null);
    toast.success("Two-factor authentication is on");
    void load();
  }

  async function remove(f: Factor) {
    if (!confirm("Turn off two-factor authentication? Your account will only be protected by your password.")) return;
    setBusy(true);
    const { error } = await (await browserClient()).auth.mfa.unenroll({ factorId: f.id });
    setBusy(false);
    if (error) return void toast.error("Couldn't turn it off. Sign out and back in with your code, then try again.");
    await recordMfaChange(false);
    toast.success("Two-factor authentication turned off");
    void load();
  }

  if (factors === null) return <div className="h-16 animate-pulse rounded-lg bg-muted" aria-busy aria-label="Loading security settings" />;
  if (unavailable) return <p className="text-sm text-muted-foreground">Two-factor authentication isn&apos;t available for this workspace yet.</p>;

  if (enrolling) {
    return (
      <form onSubmit={verify} className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={enrolling.qr} alt="QR code to add TripQuote to your authenticator app" width={176} height={176} className="size-44 rounded-lg border bg-white p-2" />
        <div className="space-y-3 text-sm">
          <ol className="list-decimal space-y-1 ps-5 text-muted-foreground">
            <li>Open an authenticator app (Google Authenticator, 1Password, Microsoft Authenticator…).</li>
            <li>Scan the QR code, or enter this key: <code className="break-all rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground">{enrolling.secret}</code></li>
            <li>Type the 6-digit code it shows.</li>
          </ol>
          <div className="flex items-end gap-2">
            <Field label="6-digit code" className="w-40">
              <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required autoFocus />
            </Field>
            <Button type="submit" loading={busy} disabled={code.length !== 6}>Turn on</Button>
            <Button type="button" variant="ghost" onClick={() => setEnrolling(null)}>Cancel</Button>
          </div>
        </div>
      </form>
    );
  }

  if (factors.length) {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
          <span><span className="font-medium">Two-factor authentication is on.</span> <span className="text-muted-foreground">Signing in needs your password and a code from your authenticator app.</span></span>
        </p>
        <Button variant="outline" size="sm" onClick={() => remove(factors[0]!)} loading={busy}>Turn off</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2 text-sm">
        <Smartphone className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span><span className="font-medium">Two-factor authentication</span> <span className="text-muted-foreground">— protect your agency&apos;s customers and quotations with a code from your phone at sign-in.</span></span>
      </p>
      <Button variant="outline" size="sm" onClick={start} loading={busy}><KeyRound className="size-3.5" /> Set up</Button>
    </div>
  );
}
