export const Skeleton = ({ className = '', style }) => (
  <div
    aria-hidden="true"
    style={{ borderRadius: 'var(--erp-radius, 10px)', ...style }}
    className={`animate-pulse bg-slate-200/75 dark:bg-slate-800/80 ${className}`.trim()}
  />
);

export const MetricCardSkeleton = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        style={{ borderRadius: 'var(--erp-radius, 10px)' }}
        className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 flex items-center gap-3 shadow-2xs"
      >
        <Skeleton className="w-10 h-10 shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-20 rounded-md" />
          <Skeleton className="h-6 w-14 rounded-md" />
          <Skeleton className="h-2.5 w-28 rounded-md" />
        </div>
      </div>
    ))}
  </div>
);

export const TableSkeleton = ({ rows = 6, cols = 5 }) => (
  <div
    style={{ borderRadius: 'var(--erp-radius, 10px)' }}
    className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden"
  >
    <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1.5">
        <Skeleton className="h-4 w-40 rounded-md" />
        <Skeleton className="h-3 w-56 rounded-md" />
      </div>
      <Skeleton className="h-8 w-52" />
    </div>
    <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="px-4 py-3 flex items-center gap-4">
          <Skeleton className="w-8 h-8 rounded-full shrink-0" />
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-4 gap-3 items-center">
            {Array.from({ length: Math.min(cols, 4) }).map((__, cIdx) => (
              <Skeleton
                key={cIdx}
                className={`h-3 rounded-md ${cIdx === 0 ? 'w-32' : cIdx === 1 ? 'w-24' : 'w-20'}`}
              />
            ))}
          </div>
          <Skeleton className="h-6 w-16 rounded-full shrink-0" />
        </div>
      ))}
    </div>
  </div>
);

export const PageSkeleton = ({ label = 'Loading…', compact = false }) => (
  <div
    className="w-full max-w-[1920px] mx-auto p-3.5 sm:p-5 lg:p-6 space-y-4 sm:space-y-5"
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <span className="sr-only">{label}</span>
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div className="space-y-2">
        <Skeleton className="h-7 w-52 rounded-lg" />
        <Skeleton className="h-3 w-36 rounded-md" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 w-28" />
        <Skeleton className="h-9 w-24" />
      </div>
    </div>
    {!compact && <MetricCardSkeleton count={4} />}
    <TableSkeleton rows={compact ? 4 : 7} />
  </div>
);

export default PageSkeleton;
