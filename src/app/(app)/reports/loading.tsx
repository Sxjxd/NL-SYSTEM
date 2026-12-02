export default function ReportsLoading() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading sales and profit">
      <div className="h-10 w-64 animate-pulse rounded-lg bg-zinc-200/80" />
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-28 animate-pulse rounded-xl bg-zinc-200/70" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-16 animate-pulse rounded-xl bg-zinc-200/60" />
        ))}
      </div>
      <div className="h-56 animate-pulse rounded-xl bg-zinc-200/70" />
    </div>
  );
}
