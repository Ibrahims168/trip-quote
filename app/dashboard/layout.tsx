import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ShieldAlert } from "lucide-react";
import { requireAgency } from "@/lib/auth";
import { Sidebar } from "@/components/app/sidebar";
import { NAV_PREFS_COOKIE, SIDEBAR_COOKIE, parseNavPrefs } from "@/lib/sidebar";
import { CommandMenuProvider } from "@/components/app/command-menu";
import { createClient } from "@/lib/supabase/server";
import { CopilotProvider } from "@/components/ai/copilot-context";
import { CopilotPanelLazy } from "@/components/ai/copilot-lazy";
import { TopBar } from "@/components/app/top-bar";
import { OnboardingProvider } from "@/components/onboarding/provider";
import { loadOnboarding } from "@/lib/onboarding/server";
import { WelcomeTransition } from "@/components/motion/welcome";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false } };

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAgency();
  const supabase = await createClient();
  // Independent loads run together (each is a network round trip to the database).
  const [{ data: ann }, onboarding] = await Promise.all([
    supabase.from("platform_settings").select("value").eq("key", "announcement").maybeSingle(),
    ctx.agency.suspended ? Promise.resolve(null) : loadOnboarding(ctx),
  ]);
  const announcement = typeof ann?.value === "string" ? ann.value : "";
  const jar = await cookies();
  const collapsed = jar.get(SIDEBAR_COOKIE)?.value === "collapsed";
  const navPrefs = parseNavPrefs(jar.get(NAV_PREFS_COOKIE)?.value);
  const a = ctx.agency;

  if (ctx.agency.suspended) {
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="max-w-md text-center">
          <ShieldAlert className="mx-auto size-10 text-danger" />
          <h1 className="mt-4 text-xl font-semibold">This agency account is suspended</h1>
          <p className="mt-2 text-sm text-muted-foreground">{ctx.agency.suspended_reason || "Please contact support to restore access."}</p>
        </div>
      </div>
    );
  }

  return (
    <CommandMenuProvider>
      <CopilotProvider>
        <OnboardingProvider
          boot={onboarding!}
          userId={ctx.userId}
          firstName={ctx.fullName ? ctx.fullName.trim().split(/\s+/)[0]! : ""}
          agency={{ id: a.id, name: a.name, email: a.email, phone: a.phone, whatsapp: a.whatsapp, website: a.website, address: a.address, logo_url: a.logo_url, brand_color: a.brand_color, default_currency: a.default_currency }}
        >
        <div data-app-shell className="flex min-h-dvh flex-col bg-background lg:flex-row" style={{ ["--sidebar-w" as string]: collapsed ? "64px" : "240px" }}>
          <Sidebar agencyName={ctx.agency.name} userName={ctx.fullName} email={ctx.email} planName={ctx.plan.name} defaultCollapsed={collapsed} defaultNav={navPrefs} />
          <div data-app-main className="min-w-0 flex-1 transition-[padding] duration-[260ms] ease-[cubic-bezier(0.2,0.7,0.2,1)]">
            {announcement && <div className="border-b bg-primary px-4 py-2 text-center text-sm text-white">{announcement}</div>}
            <TopBar />
            <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1400px] px-4 py-5 sm:px-6 sm:py-6 lg:px-8">{children}</main>
          </div>
        </div>
        <CopilotPanelLazy defaultMarkup={Number(ctx.agency.default_markup ?? 15)} />
        <WelcomeTransition firstName={ctx.fullName ? ctx.fullName.trim().split(/\s+/)[0]! : ""} />
        </OnboardingProvider>
      </CopilotProvider>
    </CommandMenuProvider>
  );
}
