export default function Loading() {
  return (
    <section role="status" aria-label="Loading workspace" aria-busy="true" className="space-y-5">
      <div className="skeleton-block h-8 w-52" />
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div className="card p-5 space-y-4" key={i}>
            <div className="skeleton-block h-5 w-24" />
            <div className="skeleton-block h-10 w-16" />
            <div className="skeleton-block h-3 w-full" />
          </div>
        ))}
      </div>
      <div className="card p-5 space-y-3">
        {Array.from({ length: 7 }, (_, i) => (
          <div className="skeleton-block h-8 w-full" key={i} />
        ))}
      </div>
    </section>
  );
}
