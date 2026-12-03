/** Skeleton while the quotations workspace loads. */
export default function Loading() {
  return (
    <div aria-busy aria-label="Loading quotations">
      <div className="mb-5 h-12 w-64 animate-pulse rounded-lg bg-muted" />
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border sm:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[72px] animate-pulse bg-muted/60" />)}
      </div>
      <div className="mb-3 h-9 animate-pulse rounded-lg bg-muted/60" />
      <div className="overflow-hidden rounded-xl border">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="flex h-14 items-center gap-3 border-b px-4 last:border-0"><div className="size-9 animate-pulse rounded-md bg-muted" /><div className="h-3 flex-1 animate-pulse rounded bg-muted" /><div className="h-3 w-24 animate-pulse rounded bg-muted" /></div>)}
      </div>
    </div>
  );
}
