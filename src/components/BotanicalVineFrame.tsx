import { ReactNode } from 'react';

export type BotanicalVineVariant =
  | 'hero'
  | 'thread'
  | 'sage-msg'
  | 'user-msg'
  | 'starter'
  | 'composer'
  | 'subtle'
  | 'home-feature';

interface BotanicalVineFrameProps {
  variant?: BotanicalVineVariant;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
}

function CornerVineBlossom({
  position,
  compact = false,
  goldenFocus = false,
}: {
  position: 'tl' | 'tr' | 'bl' | 'br';
  compact?: boolean;
  goldenFocus?: boolean;
}) {
  const transformClass =
    position === 'tl'
      ? 'top-0 left-0'
      : position === 'tr'
      ? 'top-0 right-0 scale-x-[-1]'
      : position === 'bl'
      ? 'bottom-0 left-0 scale-y-[-1]'
      : 'bottom-0 right-0 scale-x-[-1] scale-y-[-1]';

  const sizeClass = compact
    ? 'w-11 h-11 sm:w-12 sm:h-12'
    : 'w-14 h-14 sm:w-16 sm:h-16';

  const petalColor = goldenFocus ? '#FDE68A' : '#FFF7E6';
  const accentPetalColor = goldenFocus ? '#FBBF24' : '#FBCFE8';

  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none absolute ${transformClass} ${sizeClass} z-20 select-none`}
    >
      {/* Main twisting woody & moss vine wrapping the corner */}
      <path
        d="M3 66 C4 36, 12 16, 34 8 C46 4, 60 5, 74 4"
        stroke="#15803D"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0.92"
      />
      <path
        d="M6 72 C9 46, 17 24, 38 14 C50 8, 63 8, 76 9"
        stroke="#D4A438"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity="0.88"
      />
      {/* Delicate interwoven tendril */}
      <path
        d="M9 50 C2 42, 16 26, 28 28 C37 29, 39 14, 54 11"
        stroke="#42BA76"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.85"
      />

      {/* Botanical leaves echoing Terra Daily crest */}
      <path
        d="M12 40 C6 33, 6 24, 14 21 C18 28, 17 35, 12 40 Z"
        fill="#1D7A46"
        stroke="#DFBC68"
        strokeWidth="0.9"
      />
      <path
        d="M27 17 C25 10, 32 5, 39 8 C37 14, 32 17, 27 17 Z"
        fill="#42BA76"
        stroke="#14532D"
        strokeWidth="0.7"
      />
      <path
        d="M50 8 C54 2, 62 3, 65 9 C59 12, 53 11, 50 8 Z"
        fill="#15803D"
        stroke="#DFBC68"
        strokeWidth="0.7"
      />
      <path
        d="M9 56 C4 58, 3 64, 8 68 C12 64, 12 59, 9 56 Z"
        fill="#22C55E"
        opacity="0.85"
      />

      {/* Primary 5-petal forest blossom in the corner */}
      <g transform="translate(20 20)">
        <circle cx="0" cy="-6" r="3.6" fill={petalColor} stroke="#D4A438" strokeWidth="0.65" />
        <circle cx="5.7" cy="-1.8" r="3.6" fill={petalColor} stroke="#D4A438" strokeWidth="0.65" />
        <circle cx="3.5" cy="4.9" r="3.6" fill={petalColor} stroke="#D4A438" strokeWidth="0.65" />
        <circle cx="-3.5" cy="4.9" r="3.6" fill={petalColor} stroke="#D4A438" strokeWidth="0.65" />
        <circle cx="-5.7" cy="-1.8" r="3.6" fill={petalColor} stroke="#D4A438" strokeWidth="0.65" />
        <circle cx="0" cy="0" r="2.7" fill="#D4A438" />
        <circle cx="-0.6" cy="-0.6" r="0.9" fill="#FEF3C7" />
      </g>

      {/* Secondary small flower bud */}
      <g transform="translate(46 11)">
        <circle cx="0" cy="-3.3" r="2.2" fill={accentPetalColor} />
        <circle cx="3.1" cy="0.8" r="2.2" fill={accentPetalColor} />
        <circle cx="-3.1" cy="0.8" r="2.2" fill={accentPetalColor} />
        <circle cx="0" cy="3.2" r="2.2" fill={accentPetalColor} />
        <circle cx="0" cy="0" r="1.6" fill="#F59E0B" />
      </g>

      {/* Small golden bud along vertical stem */}
      <circle cx="8" cy="46" r="2.3" fill="#FBBF24" stroke="#14532D" strokeWidth="0.6" />
    </svg>
  );
}

const VARIANT_STYLES: Record<
  BotanicalVineVariant,
  {
    wrapper: string;
    rim: string;
    compact: boolean;
    allCorners: boolean;
    goldenFocus: boolean;
  }
> = {
  hero: {
    wrapper:
      'rounded-[26px] border-2 border-[#3C7B52]/65 dark:border-[#DFBC68]/45 bg-[#0A2616] text-white shadow-xl shadow-emerald-950/20',
    rim: 'ring-1 ring-inset ring-amber-300/30',
    compact: false,
    allCorners: true,
    goldenFocus: true,
  },
  'home-feature': {
    wrapper:
      'rounded-[24px] border-2 border-[#4B8A5E]/55 dark:border-[#DFBC68]/45 bg-gradient-to-br from-[#F4F8EF] via-[#FAF8F1] to-[#E9F3E7] dark:from-[#0B2918] dark:via-[#0F331F] dark:to-[#133D24] shadow-md shadow-emerald-950/10',
    rim: 'ring-1 ring-inset ring-amber-500/25',
    compact: true,
    allCorners: true,
    goldenFocus: false,
  },
  thread: {
    wrapper:
      'rounded-[26px] border-2 border-[#6BA27A]/50 dark:border-[#2E6B47]/80 bg-gradient-to-b from-[#F7F8F0]/95 via-[#F2F6EC]/95 to-[#EBF3E8]/95 dark:from-[#081C11]/95 dark:via-[#0A2316]/95 dark:to-[#081B10]/95 shadow-lg shadow-emerald-950/10',
    rim: 'ring-1 ring-inset ring-amber-500/20 dark:ring-amber-300/15',
    compact: false,
    allCorners: true,
    goldenFocus: false,
  },
  'sage-msg': {
    wrapper:
      'rounded-[22px] border-[1.5px] border-[#6FA880]/60 dark:border-[#397E56]/80 bg-gradient-to-br from-[#FFFFFF] via-[#FBFBF5] to-[#EFF6EC] dark:from-[#0E2B1B] dark:via-[#0C2618] dark:to-[#11311F] shadow-sm shadow-emerald-950/5',
    rim: 'ring-1 ring-inset ring-amber-400/20',
    compact: true,
    allCorners: false,
    goldenFocus: false,
  },
  'user-msg': {
    wrapper:
      'rounded-[22px] border-[1.5px] border-[#DFBC68]/70 dark:border-[#DFBC68]/55 bg-gradient-to-br from-[#14532D] via-[#176136] to-[#0F4022] text-white shadow-md shadow-emerald-950/15',
    rim: 'ring-1 ring-inset ring-amber-300/30',
    compact: true,
    allCorners: false,
    goldenFocus: true,
  },
  starter: {
    wrapper:
      'rounded-[22px] border-[1.5px] border-[#6DA77E]/55 dark:border-[#35734E]/80 bg-gradient-to-br from-[#FAF9F2] via-[#F4F8EE] to-[#E9F3E6] dark:from-[#0E2A1A] dark:via-[#123321] dark:to-[#0B2316] shadow-xs hover:border-amber-500/70 dark:hover:border-amber-300/65 hover:shadow-md transition-all duration-200',
    rim: 'ring-1 ring-inset ring-amber-500/15',
    compact: true,
    allCorners: false,
    goldenFocus: false,
  },
  composer: {
    wrapper:
      'rounded-[24px] border-2 border-[#5D996E]/60 dark:border-[#3B7D55]/80 bg-gradient-to-r from-[#FAF9F1] via-[#F6F9F0] to-[#FAF9F1] dark:from-[#0A2215] dark:via-[#0E2B1B] dark:to-[#0A2215] shadow-md shadow-emerald-950/10',
    rim: 'ring-1 ring-inset ring-amber-500/20',
    compact: true,
    allCorners: true,
    goldenFocus: false,
  },
  subtle: {
    wrapper:
      'rounded-[22px] border-[1.5px] border-[#78AE86]/50 dark:border-[#316A48]/75 bg-gradient-to-br from-[#F9F9F2]/92 via-[#F3F7ED]/92 to-[#EBF3E7]/92 dark:from-[#0B2215]/90 dark:via-[#0D2719]/90 dark:to-[#091D12]/90 shadow-xs',
    rim: 'ring-1 ring-inset ring-amber-500/15',
    compact: true,
    allCorners: false,
    goldenFocus: false,
  },
};

export function BotanicalVineFrame({
  variant = 'subtle',
  className = '',
  innerClassName = '',
  children,
}: BotanicalVineFrameProps) {
  const cfg = VARIANT_STYLES[variant];

  return (
    <div className={`relative overflow-hidden ${cfg.wrapper} ${cfg.rim} ${className}`}>
      {/* Horizontal intertwining vine runner along the top edge */}
      <svg
        viewBox="0 0 400 18"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-8 right-8 h-3.5 w-[calc(100%-4rem)] z-10 opacity-75"
      >
        <path
          d="M0 7 Q50 2, 100 8 T200 7 T300 8 T400 6"
          fill="none"
          stroke="#1D7A46"
          strokeWidth="1.6"
        />
        <path
          d="M0 9 Q50 13, 100 6 T200 9 T300 5 T400 9"
          fill="none"
          stroke="#D4A438"
          strokeWidth="1.1"
          opacity="0.8"
        />
      </svg>

      {/* Bottom intertwining vine runner on larger frames */}
      {cfg.allCorners && (
        <svg
          viewBox="0 0 400 18"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-8 right-8 h-3.5 w-[calc(100%-4rem)] z-10 opacity-70"
        >
          <path
            d="M0 11 Q50 15, 100 9 T200 11 T300 9 T400 12"
            fill="none"
            stroke="#1D7A46"
            strokeWidth="1.6"
          />
          <path
            d="M0 9 Q50 5, 100 12 T200 8 T300 13 T400 9"
            fill="none"
            stroke="#D4A438"
            strokeWidth="1.1"
            opacity="0.8"
          />
        </svg>
      )}

      {/* Corner flowering vine clusters */}
      <CornerVineBlossom position="tl" compact={cfg.compact} goldenFocus={cfg.goldenFocus} />
      <CornerVineBlossom position="br" compact={cfg.compact} goldenFocus={cfg.goldenFocus} />
      {cfg.allCorners && (
        <>
          <CornerVineBlossom position="tr" compact={cfg.compact} goldenFocus={cfg.goldenFocus} />
          <CornerVineBlossom position="bl" compact={cfg.compact} goldenFocus={cfg.goldenFocus} />
        </>
      )}

      <div className={`relative z-10 ${innerClassName}`}>{children}</div>
    </div>
  );
}
