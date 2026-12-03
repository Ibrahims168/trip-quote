"use client";
import { useActionState } from "react";
import { ShieldCheck } from "lucide-react";
import { signOut, verifyMfa } from "../../actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormStatus } from "@/components/auth/form-status";

export function MfaForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(verifyMfa, undefined);
  return (
    <>
      <span className="grid size-11 place-items-center rounded-full bg-primary-soft text-primary"><ShieldCheck className="size-5" /></span>
      <h1 className="mt-4 font-display text-3xl text-navy">Two-factor verification</h1>
      <p className="mt-2 text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
      <form action={action} className="mt-8 space-y-4">
        <input type="hidden" name="next" value={next} />
        <Field label="Authentication code">
          <Input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus className="text-center font-mono text-lg tracking-[0.4em]" />
        </Field>
        <FormStatus state={state} />
        <Button type="submit" className="w-full" loading={pending}>Verify</Button>
      </form>
      <form action={signOut} className="mt-6 text-center">
        <button type="submit" className="text-sm text-muted-foreground hover:text-foreground hover:underline">Use a different account</button>
      </form>
    </>
  );
}
