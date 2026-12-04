import type { Metadata, Viewport } from "next";
import { Inter, Fraunces } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "sonner";
import { SuccessMark } from "@/components/motion/primitives";
import { appUrl } from "@/lib/utils";
import "./globals.css";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const display = Fraunces({ subsets: ["latin"], variable: "--font-display", display: "swap", axes: ["opsz"] });

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: {
    default: "TripQuote — Travel quotation & itinerary software for travel agents",
    template: "%s · TripQuote",
  },
  description:
    "Create beautiful travel quotations, day-by-day itineraries and proposals in minutes. Track views, get accepted online and keep your margins private. Built for travel agencies worldwide.",
  keywords: ["travel quotation software", "travel agent itinerary builder", "travel proposal software", "tour operator quotes", "travel agency CRM"],
  openGraph: {
    type: "website",
    siteName: "TripQuote",
    title: "TripQuote — Travel quotations your clients say yes to",
    description: "Professional travel quotations and itineraries in minutes.",
  },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#070d1a" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sans.variable} ${display.variable}`}>
      <body className="min-h-dvh font-sans">
        <a href="#main-content" className="sr-only z-[100] rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4">Skip to content</a>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
          <Toaster richColors position="top-right" closeButton gap={10} icons={{ success: <SuccessMark size="sm" intensity="subtle" /> }} />
        </ThemeProvider>
      </body>
    </html>
  );
}
