import { PageHeaderSkeleton, CardGridSkeleton } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading packages">
      <PageHeaderSkeleton actions={2} />
      <CardGridSkeleton count={9} />
    </div>
  );
}
