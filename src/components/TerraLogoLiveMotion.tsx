interface TerraLogoLiveMotionProps {
  size?: 'sm' | 'md';
  subtitle?: string;
}

export function TerraLogoLiveMotion({
  size = 'md',
  subtitle = 'Live Healthy · Live Better · Live Longer',
}: TerraLogoLiveMotionProps) {
  const boxSize = size === 'sm' ? 'w-11 h-11' : 'w-14 h-14';

  return (
    <div className="flex items-center gap-3.5 min-w-0">
      <div className={`relative ${boxSize} shrink-0 flex items-center justify-center`}>
        <div
          aria-hidden="true"
          className="absolute -inset-0.5 rounded-2xl border border-[#78977B]/35 dark:border-[#91AD94]/30 bg-[#78977B]/10 animate-terra-breath motion-reduce:animate-none"
        />
        <img
          src="/assets/aistudio/Terra_Daily_124c8731.png"
          alt="Terra Daily crest"
          referrerPolicy="no-referrer"
          className={`relative ${boxSize} rounded-2xl object-cover bg-[#FAF9F5] dark:bg-[#132018] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shadow-xs animate-terra-badge motion-reduce:animate-none`}
        />
      </div>

      <div className="min-w-0 animate-terra-wordmark motion-reduce:animate-none">
        <div className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] leading-tight">
          Terra Daily
        </div>
        <div className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] font-normal truncate">
          {subtitle}
        </div>
      </div>
    </div>
  );
}
