import { Bone } from "@/components/app/skeletons";

/** Mirrors Home's layout (greeting, command box, shortcuts, recent work) so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <div aria-busy aria-label="Loading Home" className="mx-auto w-full max-w-[1080px]">
      <div className="mx-auto max-w-[720px] pt-6 [@media(min-height:820px)]:pt-12">
        <div className="flex flex-col items-center gap-2.5"><Bone className="h-7 w-64" /><Bone className="h-4 w-52" /></div>
        <Bone className="mt-6 h-[100px] w-full rounded-2xl" />
        <div className="mt-5 flex flex-wrap justify-center gap-2">{["w-36", "w-32", "w-40", "w-32"].map((w, i) => <Bone key={i} className={`h-9 rounded-full ${w}`} />)}</div>
      </div>
      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <div><Bone className="mb-3 h-4 w-48" /><div className="space-y-px overflow-hidden rounded-xl border">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex items-center gap-3 bg-card px-3.5 py-2.5"><Bone className="size-9 rounded-lg" /><div className="flex-1 space-y-1.5"><Bone className="h-3 w-2/5" /><Bone className="h-2.5 w-1/3" /></div></div>)}</div></div>
        <div><Bone className="mb-3 h-4 w-32" /><Bone className="h-[148px] w-full rounded-xl" /></div>
      </div>
    </div>
  );
}
