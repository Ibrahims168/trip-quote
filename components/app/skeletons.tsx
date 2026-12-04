import { cn } from "@/lib/utils";

/** Shimmer block. Reduced-motion users get a static block (global CSS rule). */
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cn("tq-skeleton rounded-md", className)} />;
}

export function PageHeaderSkeleton({ actions = 1 }: { actions?: number }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-2">
        <Bone className="h-7 w-48" />
        <Bone className="h-4 w-72 max-w-full" />
      </div>
      <div className="flex gap-2">{Array.from({ length: actions }).map((_, i) => <Bone key={i} className="h-9 w-28" />)}</div>
    </div>
  );
}

export function StatRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border bg-card p-4">
          <Bone className="h-3 w-20" />
          <Bone className="mt-3 h-7 w-24" />
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex h-14 items-center gap-3 border-b px-4 last:border-0">
          <Bone className="size-9 shrink-0 rounded-full" />
          <Bone className="h-3 flex-1" />
          <Bone className="hidden h-3 w-24 sm:block" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-3"><Bone className="size-10 rounded-lg" /><Bone className="h-4 w-32" /></div>
          <Bone className="mt-4 h-3 w-full" />
          <Bone className="mt-2 h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export function FormSkeleton({ sections = 3 }: { sections?: number }) {
  return (
    <div className="space-y-6">
      {Array.from({ length: sections }).map((_, i) => (
        <div key={i} className="rounded-xl border bg-card p-5">
          <Bone className="h-5 w-40" />
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, j) => <div key={j} className="space-y-2"><Bone className="h-3 w-24" /><Bone className="h-10 w-full" /></div>)}
          </div>
        </div>
      ))}
    </div>
  );
}

export function EditorSkeleton() {
  return (
    <div aria-busy aria-label="Loading quotation editor">
      <div className="-mx-4 mb-6 flex items-center justify-between border-b px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex items-center gap-3"><Bone className="size-9" /><div className="space-y-1.5"><Bone className="h-5 w-56 max-w-[50vw]" /><Bone className="h-3 w-32" /></div></div>
        <div className="hidden gap-2 sm:flex"><Bone className="h-8 w-24" /><Bone className="h-8 w-20" /><Bone className="h-8 w-20" /></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <FormSkeleton sections={3} />
        <div className="space-y-6"><div className="rounded-xl border bg-card p-5"><Bone className="h-5 w-36" /><Bone className="mt-4 h-10 w-full" /><Bone className="mt-3 h-24 w-full" /></div></div>
      </div>
    </div>
  );
}
