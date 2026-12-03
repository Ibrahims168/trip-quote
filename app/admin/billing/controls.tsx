"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Select } from "@/components/ui/input";
import { assignComplimentary } from "../ops-actions";

/** Admin plan assignment. Stripe-managed subscriptions must be changed in Stripe to keep billing consistent. */
export function CompControl({ id, plan, stripeManaged }: { id: string; plan: string; stripeManaged: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (stripeManaged) return <span className="text-xs text-muted-foreground">Managed in Stripe</span>;
  return (
    <Select value={plan} disabled={pending} aria-label="Assign plan" className="ml-auto h-8 w-40 text-xs"
      onChange={(e) => {
        const next = e.target.value as "free" | "professional" | "business";
        if (!confirm(next === "free" ? "Move this agency to the Free plan?" : `Give this agency a complimentary ${next} plan? They won't be charged.`)) return;
        start(async () => {
          const r = await assignComplimentary(id, next);
          if (r.ok) { toast.success("Plan updated"); router.refresh(); } else toast.error(r.error);
        });
      }}>
      <option value="free">Free</option>
      <option value="professional">Professional (comp)</option>
      <option value="business">Business (comp)</option>
    </Select>
  );
}
