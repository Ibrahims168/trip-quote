"use client";
import Link from "next/link";
import { useActionState } from "react";
import { login } from "../actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormStatus } from "@/components/auth/form-status";

export function LoginForm({ next, initialError }: { next?: string; initialError?: string }) {
  const [state, action, pending] = useActionState(login, initialError ? { error: initialError } : undefined);
  return (
    <>
      <h1 className="font-display text-3xl text-navy">Welcome back</h1>
      <p className="mt-2 text-sm text-muted-foreground">Log in to your agency workspace.</p>
      <form action={action} className="mt-8 space-y-4">
        <input type="hidden" name="next" value={next ?? "/dashboard/start"} />
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <div>
          <div className="mb-1.5 flex justify-between text-[13px]">
            <label htmlFor="password" className="font-medium text-foreground/80">Password</label>
            <Link href="/forgot-password" className="text-primary hover:underline">Forgot password?</Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <FormStatus state={state} />
        <Button type="submit" className="w-full" loading={pending}>Log in</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New to TripQuote? <Link href="/signup" className="font-medium text-primary hover:underline">Create an account</Link>
      </p>
    </>
  );
}
