import { PageHeaderSkeleton, StatRowSkeleton, ListSkeleton } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading customer">
      <PageHeaderSkeleton actions={2} />
      <StatRowSkeleton />
      <ListSkeleton rows={5} />
    </div>
  );
}
