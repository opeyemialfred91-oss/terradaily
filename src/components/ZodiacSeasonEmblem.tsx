import { useEffect, useRef, useState } from 'react';
import { getZodiacSeason, ZodiacSignId } from '../lib/zodiac';

interface ZodiacSeasonEmblemProps {
  dateKey: string;
  size?: 'sm' | 'md';
}

function ZodiacGlyphPaths({ sign }: { sign: ZodiacSignId }) {
  switch (sign) {
    case 'aries':
      return (
        <>
          <path d="M18 24V15.2" />
          <path d="M18 15.2C18 11.7 14.3 10.6 12.6 12.6C11.6 13.8 12.6 15.6 14.2 15.2" />
          <path d="M18 15.2C18 11.7 21.7 10.6 23.4 12.6C24.4 13.8 23.4 15.6 21.8 15.2" />
        </>
      );
    case 'taurus':
      return (
        <>
          <circle cx="18" cy="19.6" r="3.9" />
          <path d="M13 11.6C13.6 14.6 15.5 15.6 18 15.6C20.5 15.6 22.4 14.6 23 11.6" />
        </>
      );
    case 'gemini':
      return (
        <>
          <path d="M12.4 12.6Q18 14.3 23.6 12.6" />
          <path d="M12.4 23.4Q18 21.7 23.6 23.4" />
          <path d="M15.6 13.3V22.7" />
          <path d="M20.4 13.3V22.7" />
        </>
      );
    case 'cancer':
      return (
        <>
          <circle cx="14.4" cy="14.9" r="2.1" />
          <path d="M14.4 12.8C17.9 12.4 21 13.4 23.1 15.5" />
          <circle cx="21.6" cy="21.1" r="2.1" />
          <path d="M21.6 23.2C18.1 23.6 15 22.6 12.9 20.5" />
        </>
      );
    case 'leo':
      return (
        <>
          <circle cx="14.5" cy="19.6" r="2.4" />
          <path d="M16.3 17.8C16.6 13 19.6 11.5 21.6 13C23.1 14.2 22.1 17.5 20.6 20C19.6 21.8 20.9 23.8 23.1 22.8" />
        </>
      );
    case 'virgo':
      return (
        <>
          <path d="M11.8 14.2V21.5" />
          <path d="M11.8 16C12.5 13.8 14.8 13.8 15.2 16V21.5" />
          <path d="M15.2 16C16 13.8 18.2 13.8 18.6 16V21.5" />
          <path d="M18.6 16.5C20.5 14.2 22.8 14.8 22.5 17.5C22.2 20.2 19.5 22.2 17 23.2" />
          <path d="M20.2 18.8L23.4 22.6" />
        </>
      );
    case 'libra':
      return (
        <>
          <path d="M11.6 22.5H24.4" />
          <path d="M11.6 19.4H14.8A3.2 3.2 0 1 1 21.2 19.4H24.4" />
        </>
      );
    case 'scorpio':
      return (
        <>
          <path d="M11.8 14.2V21.5" />
          <path d="M11.8 16C12.5 13.8 14.8 13.8 15.2 16V21.5" />
          <path d="M15.2 16C16 13.8 18.2 13.8 18.6 16V20.2C18.6 22.2 20.2 23 22 21.8L23.8 19.8" />
          <path d="M21.5 19.6L24 19.5L23.8 22" />
        </>
      );
    case 'sagittarius':
      return (
        <>
          <path d="M12.9 23.1L23.1 12.9" />
          <path d="M18.6 12.9H23.1V17.4" />
          <path d="M13.6 17.4L18.6 22.4" />
        </>
      );
    case 'capricorn':
      return (
        <path d="M12.2 14.2L15 21.5L17.8 14.8C19.5 14.2 21.2 15.5 21.2 17.5C21.2 19.5 19.2 21 19.5 22.6C19.8 23.8 22.2 23.8 23.2 22.2C24 20.8 22.5 19.2 20.8 19.8" />
      );
    case 'aquarius':
      return (
        <>
          <path d="M11.5 16L13.8 14L16 16L18 14L20.2 16L22.5 14L24.5 15.8" />
          <path d="M11.5 21L13.8 19L16 21L18 19L20.2 21L22.5 19L24.5 20.8" />
        </>
      );
    case 'pisces':
      return (
        <>
          <path d="M13.5 12.2C16.2 15 16.2 21 13.5 23.8" />
          <path d="M22.5 12.2C19.8 15 19.8 21 22.5 23.8" />
          <path d="M12 18H24" />
        </>
      );
  }
}

export function ZodiacSeasonEmblem({
  dateKey,
  size = 'md',
}: ZodiacSeasonEmblemProps) {
  const season = getZodiacSeason(dateKey);
  const iconSizeClass = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  const [showMeaning, setShowMeaning] = useState(false);
  const perimeterRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    setShowMeaning(false);
  }, [season.id]);

  useEffect(() => {
    if (!showMeaning) return;

    const handleOutsidePointer = (event: PointerEvent) => {
      if (
        perimeterRef.current &&
        !perimeterRef.current.contains(event.target as Node)
      ) {
        setShowMeaning(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowMeaning(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointer);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [showMeaning]);

  return (
    <span
      ref={perimeterRef}
      onMouseLeave={() => setShowMeaning(false)}
      className="relative inline-flex items-center shrink-0 select-none"
    >
      <button
        type="button"
        onClick={() => setShowMeaning((prev) => !prev)}
        onBlur={() => setShowMeaning(false)}
        aria-expanded={showMeaning}
        aria-label={`${season.seasonLabel}. Click for season meaning`}
        className="min-h-[40px] min-w-[40px] -my-2 -ml-2 inline-flex items-center justify-center rounded-full cursor-pointer hover:bg-[#ECEAE0] dark:hover:bg-[#18261E] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
      >
        <span
          key={season.id}
          className={`relative inline-flex items-center justify-center shrink-0 ${iconSizeClass}`}
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 36 36"
            fill="none"
            className="w-full h-full overflow-visible"
          >
            {/* Ambient breathing celestial halo */}
            <circle
              cx="18"
              cy="18"
              r="12.5"
              className={`${season.glowFillClass} animate-zodiac-glow`}
            />

            {/* Outer rotating orbital ring with twin starlets */}
            <g className={`animate-zodiac-orbit ${season.orbitStrokeClass}`}>
              <circle
                cx="18"
                cy="18"
                r="15.2"
                stroke="currentColor"
                strokeWidth="1.05"
                strokeDasharray="16 6 3 6"
                strokeLinecap="round"
                opacity="0.72"
              />
              <circle cx="18" cy="2.8" r="1.25" fill="currentColor" />
              <circle cx="18" cy="33.2" r="0.85" fill="currentColor" opacity="0.75" />
            </g>

            {/* Inner counter-rotating constellation arc */}
            <g className={`animate-zodiac-counter ${season.orbitStrokeClass}`}>
              <circle
                cx="18"
                cy="18"
                r="12"
                stroke="currentColor"
                strokeWidth="0.9"
                strokeDasharray="9 15 4 18"
                strokeLinecap="round"
                opacity="0.52"
              />
            </g>

            {/* Central horoscopic glyph with gentle live breathing motion */}
            <g
              stroke="currentColor"
              strokeWidth="1.85"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`animate-zodiac-glyph ${season.accentTextClass}`}
            >
              <ZodiacGlyphPaths sign={season.id} />
            </g>
          </svg>
        </span>
      </button>

      {showMeaning && (
        <div
          role="status"
          className="pointer-events-none absolute left-0 top-full mt-2 z-50 w-60 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 backdrop-blur-md shadow-lg px-3.5 py-3 text-left"
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`font-sans text-xs font-semibold ${season.accentTextClass}`}>
              {season.seasonLabel}
            </span>
            <span className="text-[10px] font-medium text-[#525F54] dark:text-[#A9B7AA] tabular-nums whitespace-nowrap">
              {season.dateRange}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-snug text-[#4A564C] dark:text-[#DCE4DB] font-normal">
            {season.meaning}
          </p>
          <div className="mt-1 text-[10px] font-medium text-[#5E6B60] dark:text-[#98A89A]">
            {season.element} sign
          </div>
        </div>
      )}
    </span>
  );
}
