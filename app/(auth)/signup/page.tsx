"use client";
import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { signup } from "../actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { FormStatus } from "@/components/auth/form-status";
import { CURRENCIES } from "@/lib/currency";

function SignupForm() {
  const sp = useSearchParams();
  const plan = sp.get("plan");
  const next = plan ? `/dashboard/billing?upgrade=${plan}&interval=${sp.get("interval") ?? "month"}` : "/dashboard/start";
  const [state, action, pending] = useActionState(signup, undefined);

  if (state?.message) {
    return (
      <div>
        <h1 className="font-display text-3xl text-navy">Check your inbox</h1>
        <div className="mt-6"><FormStatus state={state} /></div>
        <p className="mt-6 text-sm text-muted-foreground">Didn&apos;t get it? Check spam, or <Link className="text-primary hover:underline" href="/signup">try again</Link>.</p>
      </div>
    );
  }

  return (
    <>
      <h1 className="font-display text-3xl text-navy">Create your agency</h1>
      <p className="mt-2 text-sm text-muted-foreground">Free forever for 3 quotations a month. No credit card.</p>
      <form action={action} className="mt-8 space-y-4">
        <input type="hidden" name="next" value={next} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name"><Input name="full_name" autoComplete="name" required /></Field>
          <Field label="Agency name"><Input name="agency_name" autoComplete="organization" required /></Field>
        </div>
        <Field label="Work email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Password" hint="At least 8 characters, with a letter and a number."><Input name="password" type="password" autoComplete="new-password" minLength={8} required /></Field>
        <Field label="Main selling currency">
          <Select name="currency" defaultValue="USD">
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.label}</option>)}
          </Select>
        </Field>
        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <input type="checkbox" name="terms" required className="mt-1 accent-[var(--primary)]" />
          <span>I agree to the <Link href="/terms" className="text-primary hover:underline">Terms</Link> and <Link href="/privacy" className="text-primary hover:underline">Privacy Policy</Link>.</span>
        </label>
        <FormStatus state={state} />
        <Button type="submit" className="w-full" loading={pending}>Create account</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Log in</Link>
      </p>
    </>
  );
}

export default function SignupPage() {
  return <Suspense><SignupForm /></Suspense>;
}
