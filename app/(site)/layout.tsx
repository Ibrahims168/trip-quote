import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="relative min-h-[60vh] overflow-hidden">
        <div className="bg-architect pointer-events-none absolute inset-x-0 top-0 h-[520px]" aria-hidden />
        <div className="relative">{children}</div>
      </main>
      <SiteFooter />
    </>
  );
}
