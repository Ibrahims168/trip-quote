import { PageHeaderSkeleton, StatRowSkeleton, ListSkeleton } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading customers">
      <PageHeaderSkeleton actions={2} />
      <StatRowSkeleton />
      <ListSkeleton rows={10} />
    </div>
  );
}
