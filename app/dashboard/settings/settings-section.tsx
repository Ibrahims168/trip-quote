import type { LucideIcon } from "lucide-react";

/** Card-like settings section. Shared by the server page and the client form, so it has no client-only code. */
export function SettingsSection({ id, title, description, icon: Icon, children, aside }: { id: string; title: React.ReactNode; description?: string; icon: LucideIcon; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 rounded-xl border bg-card">
      <header className="flex items-start justify-between gap-4 border-b px-6 py-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Icon className="size-4" /></span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
        </div>
        {aside}
      </header>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}
