export default function ActivityLoading() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading activity">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-zinc-200/80" />
      <div className="h-4 w-72 animate-pulse rounded bg-zinc-200/70" />
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="h-16 animate-pulse rounded-xl bg-zinc-200/70" />
        ))}
      </div>
    </div>
  );
}
