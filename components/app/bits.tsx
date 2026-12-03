import Link from "next/link";
import { Lock } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { STATUS_META, type QuoteStatus } from "@/lib/quote-config";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon: Icon, tone }: { label: string; value: string; hint?: string; icon: LucideIcon; tone?: string }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="flex items-center justify-between">
        <p className="text-[13px] text-muted-foreground">{label}</p>
        <span className={cn("grid size-8 place-items-center rounded-md bg-primary-soft text-primary", tone)}><Icon className="size-4" /></span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StatusBadge({ status }: { status: QuoteStatus }) {
  const m = STATUS_META[status] ?? STATUS_META.draft;
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11.5px] font-medium", m.tone)}>{m.label}</span>;
}

export function UpgradeNotice({ feature, plan = "Professional" }: { feature: string; plan?: string }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-muted/40 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="grid size-9 place-items-center rounded-md bg-primary-soft text-primary"><Lock className="size-4" /></span>
        <div>
          <p className="font-medium">{feature} is available on {plan}</p>
          <p className="text-sm text-muted-foreground">Upgrade to unlock it — your existing data is kept.</p>
        </div>
      </div>
      <Button asChild><Link href="/dashboard/billing">See plans</Link></Button>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-lg border border-dashed px-6 py-14 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-primary-soft text-primary"><Icon className="size-5" /></span>
      <p className="mt-4 font-medium">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
