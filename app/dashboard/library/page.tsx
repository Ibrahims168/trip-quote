import type { Metadata } from "next";
import { LibraryScopePage } from "./scope-page";

export const metadata: Metadata = { title: "Library & templates" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams;
  return <LibraryScopePage scope="resources" item={item} />;
}
