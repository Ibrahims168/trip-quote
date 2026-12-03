/** Skeleton while the marketplace loads. */
export default function Loading() {
  return (
    <div aria-busy aria-label="Loading extensions">
      <div className="mb-7 space-y-2">
        <div className="h-7 w-40 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded bg-muted/70" />
      </div>
      <div className="mb-8 h-[188px] animate-pulse rounded-xl border bg-muted/50" />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="h-9 w-52 animate-pulse rounded-lg bg-muted" />
        <div className="h-9 flex-1 animate-pulse rounded-lg bg-muted/60" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="rounded-xl border bg-card p-5">
            <div className="flex items-center gap-3"><div className="size-10 animate-pulse rounded-lg bg-muted" /><div className="h-4 w-32 animate-pulse rounded bg-muted" /></div>
            <div className="mt-4 h-3 w-full animate-pulse rounded bg-muted/70" />
            <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-muted/70" />
            <div className="mt-6 h-5 w-24 animate-pulse rounded-full bg-muted/70" />
          </div>
        ))}
      </div>
    </div>
  );
}
