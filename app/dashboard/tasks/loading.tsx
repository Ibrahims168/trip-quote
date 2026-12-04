import { PageHeaderSkeleton, ListSkeleton } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading tasks">
      <PageHeaderSkeleton actions={1} />
      <ListSkeleton rows={6} />
    </div>
  );
}
