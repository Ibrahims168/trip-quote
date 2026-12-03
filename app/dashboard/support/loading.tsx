import { PageHeaderSkeleton, CardGridSkeleton, ListSkeleton } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading support">
      <PageHeaderSkeleton actions={1} />
      <CardGridSkeleton count={3} />
      <div className="mt-6"><ListSkeleton rows={4} /></div>
    </div>
  );
}
