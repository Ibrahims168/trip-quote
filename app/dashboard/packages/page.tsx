import type { Metadata } from "next";
import { LibraryScopePage } from "../library/scope-page";

export const metadata: Metadata = { title: "Travel packages" };

export default async function PackagesPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams;
  return <LibraryScopePage scope="packages" item={item} />;
}
