import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in", description: "Log in to your TripQuote workspace to create, send and track travel quotations." };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  return <LoginForm next={sp.next} initialError={sp.error === "no_agency" ? "This account isn't linked to an agency." : sp.error === "link" ? "That link is invalid or has expired." : undefined} />;
}
