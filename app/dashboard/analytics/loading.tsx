import { PageHeaderSkeleton, StatRowSkeleton, Bone } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading analytics">
      <PageHeaderSkeleton />
      <StatRowSkeleton />
      <Bone className="h-72 w-full rounded-xl" />
    </div>
  );
}
