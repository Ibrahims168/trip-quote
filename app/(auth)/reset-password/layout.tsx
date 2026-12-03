import type { Metadata } from "next";

export const metadata: Metadata = { title: "Choose a new password", description: "Set a new password for your TripQuote account.", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
