"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createCoupon, saveSettings, setPlan, setSuspended, toggleCoupon } from "./actions";

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(r.error ?? "Failed");
      else { toast.success(msg); router.refresh(); }
    });
  return { pending, run };
}

export function AgencyControls({ id, plan, suspended }: { id: string; plan: string; suspended: boolean }) {
  const { pending, run } = useAct();
  return (
    <div className="flex items-center justify-end gap-2">
      <Select value={plan} disabled={pending} onChange={(e) => run(() => setPlan(id, e.target.value as "free"), "Plan updated")} className="h-8 w-36 text-xs" aria-label="Plan">
        <option value="free">Free</option>
        <option value="professional">Professional</option>
        <option value="business">Business</option>
      </Select>
      <Button
        size="sm"
        variant={suspended ? "outline" : "ghost"}
        className={suspended ? "" : "text-danger"}
        disabled={pending}
        onClick={() => {
          if (suspended) return run(() => setSuspended(id, false), "Agency restored");
          const reason = prompt("Reason for suspension (shown to the agency):");
          if (reason !== null) run(() => setSuspended(id, true, reason), "Agency suspended");
        }}
      >
        {suspended ? "Restore" : "Suspend"}
      </Button>
    </div>
  );
}

export function CouponForm() {
  const { pending, run } = useAct();
  const [duration, setDuration] = useState("once");
  return (
    <Card className="self-start">
      <CardHeader><CardTitle>New promotion code</CardTitle></CardHeader>
      <CardContent>
        <form className="space-y-3" action={(fd) => run(() => createCoupon(Object.fromEntries([...fd.entries()].filter(([, v]) => v !== ""))), "Coupon created")}>
          <Field label="Code"><Input name="code" placeholder="SUMMER25" required className="uppercase" /></Field>
          <Field label="Percent off"><Input name="percent_off" type="number" min="1" max="100" required /></Field>
          <Field label="Duration">
            <Select name="duration" value={duration} onChange={(e) => setDuration(e.target.value)}>
              <option value="once">First payment only</option>
              <option value="repeating">Several months</option>
              <option value="forever">Forever</option>
            </Select>
          </Field>
          {duration === "repeating" && <Field label="Months"><Input name="duration_in_months" type="number" min="1" max="36" required /></Field>}
          <Field label="Max redemptions (optional)"><Input name="max_redemptions" type="number" min="1" /></Field>
          <Field label="Expires (optional)"><Input name="expires_at" type="date" /></Field>
          <Button type="submit" className="w-full" loading={pending}>Create code</Button>
          <p className="text-xs text-muted-foreground">With Stripe configured, the code is created in Stripe and accepted at checkout.</p>
        </form>
      </CardContent>
    </Card>
  );
}

export function CouponToggle({ id, active }: { id: string; active: boolean }) {
  const { pending, run } = useAct();
  return <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => toggleCoupon(id, !active), active ? "Deactivated" : "Activated")}>{active ? "Deactivate" : "Activate"}</Button>;
}

export function SettingsForm({ initial }: { initial: { signups_enabled: boolean; announcement: string; support_email: string } }) {
  const { pending, run } = useAct();
  const [s, setS] = useState(initial);
  return (
    <Card className="max-w-2xl">
      <CardHeader><CardTitle>System settings</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.signups_enabled} onChange={(e) => setS({ ...s, signups_enabled: e.target.checked })} className="accent-[var(--primary)]" /> Allow new agency sign-ups</label>
        <Field label="Announcement banner" hint="Shown at the top of every agency dashboard. Leave empty to hide."><Input value={s.announcement} onChange={(e) => setS({ ...s, announcement: e.target.value })} /></Field>
        <Field label="Support email"><Input type="email" value={s.support_email} onChange={(e) => setS({ ...s, support_email: e.target.value })} /></Field>
        <Button loading={pending} onClick={() => run(() => saveSettings(s), "Settings saved")}>Save</Button>
      </CardContent>
    </Card>
  );
}
