"use client";
import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset } from "../actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormStatus } from "@/components/auth/form-status";

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(requestPasswordReset, undefined);
  return (
    <>
      <h1 className="font-display text-3xl text-navy">Reset your password</h1>
      <p className="mt-2 text-sm text-muted-foreground">We&apos;ll email you a secure link to choose a new password.</p>
      <form action={action} className="mt-8 space-y-4">
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <FormStatus state={state} />
        <Button type="submit" className="w-full" loading={pending}>Send reset link</Button>
      </form>
      <p className="mt-6 text-center text-sm"><Link href="/login" className="text-primary hover:underline">Back to log in</Link></p>
    </>
  );
}
