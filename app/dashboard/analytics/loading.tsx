import { Bone } from "@/components/app/skeletons";

/** Mirrors the Analytics layout (header, filters, tabs, KPI grid, chart, two panels) so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading analytics" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2"><Bone className="h-3 w-28" /><Bone className="h-7 w-40" /><Bone className="h-4 w-80 max-w-full" /></div>
        <div className="flex gap-2"><Bone className="h-8 w-36 rounded-lg" /><Bone className="h-8 w-56 rounded-lg" /></div>
      </div>
      <div className="flex gap-2 border-b pb-2">{Array.from({ length: 7 }, (_, i) => <Bone key={i} className="h-6 w-24" />)}</div>
      <Bone className="h-3 w-64" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Bone key={i} className="h-[92px] rounded-xl" />)}</div>
      <Bone className="h-[320px] w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2"><Bone className="h-72 rounded-xl" /><Bone className="h-72 rounded-xl" /></div>
    </div>
  );
}
