import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAgency } from "@/lib/auth";
import { GUIDE_BY_SLUG } from "@/lib/onboarding/guides";
import { GuideView } from "@/components/onboarding/guide-view";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = GUIDE_BY_SLUG.get((await params).slug);
  return { title: g ? `${g.title} · Learning Center` : "Learning Center" };
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAgency();
  const { slug } = await params;
  if (!GUIDE_BY_SLUG.has(slug)) notFound();
  return <GuideView slug={slug} />;
}
