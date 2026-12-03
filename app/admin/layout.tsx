import type { Metadata } from "next";
import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/auth";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { signOut } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { integrations } from "@/lib/env";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const NAV = [
  ["/admin", "Overview"],
  ["/admin/agencies", "Agencies"],
  ["/admin/billing", "Billing"],
  ["/admin/coupons", "Plans & coupons"],
  ["/admin/integrations", "Integrations"],
  ["/admin/support", "Support inbox"],
  ["/admin/help", "Help center"],
  ["/admin/status", "Status"],
  ["/admin/settings", "Settings"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requirePlatformAdmin();
  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="sticky top-0 z-30 border-b bg-card">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-5">
          <Logo href="/admin" />
          <span className="rounded bg-[#0b1b33] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white dark:bg-white dark:text-[#0b1b33]">Admin</span>
          <nav className="scroll-thin flex flex-1 gap-1 overflow-x-auto text-sm">
            {NAV.map(([href, label]) => <Link key={href} href={href} className="rounded-md px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">{label}</Link>)}
          </nav>
          <span className="hidden text-xs text-muted-foreground md:inline">{admin.email}</span>
          <ThemeToggle />
          <form action={signOut}><Button variant="ghost" size="sm">Sign out</Button></form>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-5 py-8">
        {!integrations.serviceRole() ? (
          <div className="rounded-lg border bg-card p-6 text-sm">Set <code>SUPABASE_SERVICE_ROLE_KEY</code> to use the admin dashboard.</div>
        ) : children}
      </main>
    </div>
  );
}
