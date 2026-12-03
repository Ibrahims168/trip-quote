import type { Metadata } from "next";
import { requireAgency } from "@/lib/auth";
import { LearningCenter } from "@/components/onboarding/learning-center";

export const metadata: Metadata = { title: "Learning Center" };

export default async function LearningCenterPage() {
  await requireAgency();
  return <LearningCenter />;
}
