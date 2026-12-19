interface TerraLogoLiveMotionProps {
  size?: 'sm' | 'md';
  subtitle?: string;
}

export function TerraLogoLiveMotion({
  size = 'md',
  subtitle = 'Live Healthy · Live Better · Live Longer',
}: TerraLogoLiveMotionProps) {
  const boxSize = size === 'sm' ? 'w-12 h-12' : 'w-16 h-16';

  return (
    <div className="flex items-center gap-3.5">
      <div className={`relative ${boxSize} shrink-0 flex items-center justify-center`}>
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl bg-gradient-to-br from-amber-400/40 via-emerald-500/20 to-amber-500/35 blur-md animate-terra-breath"
        />
        <img
          src="/assets/aistudio/Terra_Daily_124c8731.png"
          alt="Terra Daily crest"
          className={`relative ${boxSize} rounded-2xl object-cover bg-[#FAF8F3] ring-1 ring-amber-500/45 shadow-lg shadow-emerald-950/20 animate-terra-badge`}
        />
      </div>

      <div className="min-w-0 animate-terra-wordmark">
        <div className="font-display text-base sm:text-lg font-bold tracking-tight text-emerald-700 dark:text-amber-100 leading-tight">
          Terra Daily
        </div>
        <div className="text-xs text-amber-600 dark:text-amber-300 font-medium truncate">
          {subtitle}
        </div>
      </div>
    </div>
  );
}
