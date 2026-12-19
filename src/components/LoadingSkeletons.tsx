export function SkeletonBlock({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg animate-terra-shimmer ${className}`}
    />
  );
}

export function WeatherForecastSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading local weather forecast"
      className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center py-1"
    >
      <div className="md:col-span-5 flex items-center justify-between md:justify-start md:gap-8">
        <div className="space-y-2">
          <SkeletonBlock className="h-9 w-24 rounded-xl" />
          <SkeletonBlock className="h-3.5 w-36" />
        </div>
        <div className="space-y-1.5">
          <SkeletonBlock className="h-3 w-20" />
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-3 w-18" />
        </div>
      </div>
      <div className="md:col-span-7 rounded-xl border border-[#E5DEC9]/80 dark:border-emerald-900/70 p-3.5 space-y-2">
        <SkeletonBlock className="h-3.5 w-44" />
        <SkeletonBlock className="h-3 w-full" />
        <SkeletonBlock className="h-3 w-3/4" />
      </div>
    </div>
  );
}

export function FriendsCircleSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Friends Circle"
      className="space-y-4"
    >
      <div className="rounded-2xl border border-[#E5DEC9] dark:border-emerald-900/70 bg-white/80 dark:bg-[#0D1F15]/75 p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="space-y-2">
              <SkeletonBlock className="h-3 w-28" />
              <SkeletonBlock className="h-7 w-24 rounded-lg" />
              <SkeletonBlock className="h-3 w-40" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[#E5DEC9] dark:border-emerald-900/70 bg-white/80 dark:bg-[#0D1F15]/75 p-4 flex items-center gap-3"
          >
            <SkeletonBlock className="w-11 h-11 rounded-full shrink-0" />
            <div className="flex-1 space-y-2">
              <SkeletonBlock className="h-3.5 w-32" />
              <SkeletonBlock className="h-3 w-48" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MapLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading 3D Maps"
      className="rounded-2xl border border-[#E5DEC9] dark:border-emerald-900/70 bg-white/90 dark:bg-[#0D1F15]/88 overflow-hidden shadow-sm animate-terra-fade-in"
    >
      <div className="px-4 py-3 border-b border-[#E5DEC9]/80 dark:border-emerald-900/70 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <SkeletonBlock className="h-4 w-40" />
          <SkeletonBlock className="h-3 w-60 max-w-[70vw]" />
        </div>
        <div className="flex items-center gap-2">
          <SkeletonBlock className="h-9 w-24 rounded-xl" />
          <SkeletonBlock className="h-9 w-24 rounded-xl" />
        </div>
      </div>
      <div className="relative h-[420px] sm:h-[480px] flex flex-col items-center justify-center p-6 text-center bg-[#F3EFE3]/55 dark:bg-[#07140D]/70">
        <SkeletonBlock className="absolute inset-4 rounded-2xl opacity-55" />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <img
            src="/assets/aistudio/Terra_Daily_124c8731.png"
            alt="Terra Daily"
            className="w-12 h-12 rounded-2xl object-cover ring-1 ring-amber-500/40 shadow-md"
          />
          <p className="font-botanical italic text-sm font-medium text-emerald-900 dark:text-amber-100">
            Loading 3D Maps &amp; route tools...
          </p>
          <div className="w-36 h-1 rounded-full bg-emerald-900/12 dark:bg-amber-400/15 overflow-hidden relative">
            <div className="absolute inset-y-0 left-0 w-[44%] rounded-full bg-gradient-to-r from-emerald-500 to-amber-400 animate-terra-indeterminate" />
          </div>
        </div>
      </div>
    </div>
  );
}
