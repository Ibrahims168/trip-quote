import { PageHeaderSkeleton, FormSkeleton } from "@/components/app/skeletons";

export default function Loading() {
  return (
    <div aria-busy aria-label="Loading settings">
      <PageHeaderSkeleton actions={0} />
      <FormSkeleton sections={3} />
    </div>
  );
}
