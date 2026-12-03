import { Bone } from "@/components/app/skeletons";

/** Mirrors the default Overview layout so nothing jumps when data arrives. */
export default function Loading() {
  const card = (rows: number, className = "") => (
    <div className={`rounded-xl border bg-card ${className}`}>
      <div className="flex h-11 items-center justify-between border-b px-4"><Bone className="h-3.5 w-32" /><Bone className="h-5 w-24" /></div>
      <div className="space-y-3 p-4">{Array.from({ length: rows }).map((_, i) => <div key={i} className="flex items-center gap-3"><Bone className="size-7 shrink-0 rounded-lg" /><div className="flex-1 space-y-1.5"><Bone className="h-3 w-3/5" /><Bone className="h-2.5 w-2/5" /></div></div>)}</div>
    </div>
  );
  return (
    <div aria-busy aria-label="Loading dashboard" className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2"><Bone className="h-3 w-28" /><Bone className="h-6 w-56" /><Bone className="h-3.5 w-80 max-w-full" /></div>
        <div className="flex gap-2"><Bone className="h-8 w-52" /><Bone className="h-8 w-20" /><Bone className="h-8 w-36" /></div>
      </div>
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(168px,1fr))]">{Array.from({ length: 5 }).map((_, i) => <Bone key={i} className="h-[44px] rounded-lg" />)}</div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="space-y-2.5 bg-card p-4"><Bone className="h-3 w-24" /><Bone className="h-6 w-28" /><Bone className="h-7 w-full" /><Bone className="h-2.5 w-32" /></div>)}
      </div>
      <div className="grid grid-cols-12 gap-4">
        {card(6, "col-span-12 lg:col-span-6 xl:col-span-8")}
        {card(5, "col-span-12 lg:col-span-6 xl:col-span-4")}
      </div>
    </div>
  );
}
