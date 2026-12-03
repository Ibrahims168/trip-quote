import { SiteFooter, SiteHeader } from "@/components/marketing/site-header";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-3xl px-5 py-16 text-[15px] leading-relaxed [&_h1]:font-display [&_h1]:text-4xl [&_h1]:text-navy [&_h2]:mt-10 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:mt-3 [&_p]:text-muted-foreground [&_li]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:ps-5">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
