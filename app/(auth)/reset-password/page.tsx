"use client";
import { useActionState } from "react";
import { updatePassword } from "../actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormStatus } from "@/components/auth/form-status";

export default function ResetPasswordPage() {
  const [state, action, pending] = useActionState(updatePassword, undefined);
  return (
    <>
      <h1 className="font-display text-3xl text-navy">Choose a new password</h1>
      <form action={action} className="mt-8 space-y-4">
        <Field label="New password" hint="At least 8 characters, with a letter and a number."><Input name="password" type="password" autoComplete="new-password" required /></Field>
        <Field label="Confirm password"><Input name="confirm" type="password" autoComplete="new-password" required /></Field>
        <FormStatus state={state} />
        <Button type="submit" className="w-full" loading={pending}>Update password</Button>
      </form>
    </>
  );
}
