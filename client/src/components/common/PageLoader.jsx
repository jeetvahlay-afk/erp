const PageLoader = ({ label = 'Loading…' }) => (
  <div
    className="min-h-screen w-full bg-[#f8fafc] dark:bg-[#0b0f17] flex items-center justify-center select-none"
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400">
      <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      <span className="text-xs font-medium">{label}</span>
    </div>
  </div>
);

export default PageLoader;
