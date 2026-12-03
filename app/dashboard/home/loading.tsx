import { Bone } from "@/components/app/skeletons";

/** Mirrors Home's layout (welcome panel, action cards, recent work + this week) so nothing jumps when data arrives. */
export default function Loading() {
  return (
    <div data-home aria-busy aria-label="Loading Home" className="mx-auto flex w-full max-w-[1120px] flex-col gap-4 pb-8">
      <div className="home-welcome home-card px-4 py-5 sm:px-8 sm:py-6">
        <div className="mx-auto flex max-w-[680px] flex-col items-center gap-2">
          <Bone className="h-3 w-32" /><Bone className="h-7 w-64" /><Bone className="h-4 w-52" />
          <Bone className="mt-3 h-[96px] w-full rounded-[14px]" />
          <div className="mt-1 flex gap-1.5"><Bone className="h-6 w-40 rounded-full" /><Bone className="h-6 w-36 rounded-full" /><Bone className="hidden h-6 w-44 rounded-full sm:block" /></div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2.5 min-[480px]:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="home-card flex items-center gap-3 p-3"><Bone className="size-9 rounded-[10px]" /><div className="flex-1 space-y-1.5"><Bone className="h-3 w-24" /><Bone className="h-2.5 w-32" /></div></div>)}
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className="home-card overflow-hidden">
          <div className="flex h-11 items-center justify-between border-b border-[var(--home-line)] px-4"><Bone className="h-3.5 w-28" /><Bone className="h-6 w-56" /></div>
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="flex items-center gap-3 px-4 py-2.5"><Bone className="size-10 rounded-[10px]" /><div className="flex-1 space-y-1.5"><Bone className="h-3 w-2/5" /><Bone className="h-2.5 w-1/3" /></div><Bone className="hidden h-2.5 w-20 sm:block" /></div>)}
        </div>
        <div className="home-card overflow-hidden">
          <div className="flex h-11 items-center border-b border-[var(--home-line)] px-4"><Bone className="h-3.5 w-24" /></div>
          <div className="grid grid-cols-7 gap-1 p-3">{Array.from({ length: 7 }).map((_, i) => <Bone key={i} className="h-[52px] rounded-lg" />)}</div>
          <div className="space-y-2 px-4 pb-4">{Array.from({ length: 3 }).map((_, i) => <Bone key={i} className="h-8 w-full rounded-lg" />)}</div>
        </div>
      </div>
    </div>
  );
}
