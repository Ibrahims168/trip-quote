import type { Metadata } from "next";

export const metadata: Metadata = { title: "Create your account", description: "Start free with TripQuote — beautiful travel quotations, itineraries and proposals your clients can accept online." };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
