import { useEffect, useRef } from 'react';

export const SAGE_LOADING_VIDEO_SRC =
  '/assets/aistudio/terra_daily_theme_video_2_59a7c55f.mp4';

interface SageLoadingMotionProps {
  variant?: 'splash' | 'panel' | 'inline' | 'compact';
  title?: string;
  message?: string;
  submessage?: string;
  className?: string;
}

export function SageLoadingMotion({
  variant = 'panel',
  title = 'Terra Daily',
  message = 'Preparing your Terra Daily space',
  submessage,
  className = '',
}: SageLoadingMotionProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = true;
    const playAttempt = el.play();
    if (playAttempt && typeof playAttempt.catch === 'function') {
      playAttempt.catch(() => {
        // Autoplay fallback handled by muted + playsInline attributes
      });
    }
  }, []);

  if (variant === 'compact') {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center w-5 h-5 rounded-full overflow-hidden shrink-0 bg-[#FAF8F3] ${className}`}
      >
        <video
          ref={videoRef}
          src={SAGE_LOADING_VIDEO_SRC}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="w-full h-full object-cover scale-115 sage-video-feather sage-video-blend pointer-events-none"
        />
      </span>
    );
  }

  if (variant === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-3 ${className}`}
      >
        <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="hidden dark:block absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(250,248,243,0.92)_0%,rgba(243,239,227,0.68)_52%,rgba(13,31,21,0.12)_80%,transparent_100%)]"
          />
          <div className="relative w-10 h-10 rounded-full overflow-hidden sage-video-feather flex items-center justify-center">
            <video
              ref={videoRef}
              src={SAGE_LOADING_VIDEO_SRC}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              className="w-full h-full object-cover scale-110 sage-video-blend pointer-events-none"
            />
          </div>
        </div>
        <div className="min-w-0">
          <div className="font-botanical italic text-xs font-medium text-emerald-900 dark:text-amber-100 leading-snug">
            {message}
          </div>
          {submessage && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              {submessage}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'panel') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`flex flex-col sm:flex-row items-center gap-3.5 rounded-2xl border border-[#E5DEC9] dark:border-emerald-800/70 bg-[#FAF8F3]/95 dark:bg-[#0D1F15]/92 px-4 py-3.5 text-center sm:text-left ${className}`}
      >
        <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="hidden dark:block absolute -inset-1 rounded-full bg-[radial-gradient(circle,rgba(250,248,243,0.94)_0%,rgba(243,239,227,0.72)_48%,rgba(13,31,21,0.16)_78%,transparent_100%)]"
          />
          <div className="relative w-16 h-16 rounded-full overflow-hidden sage-video-feather flex items-center justify-center">
            <video
              ref={videoRef}
              src={SAGE_LOADING_VIDEO_SRC}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              className="w-full h-full object-cover scale-110 sage-video-blend pointer-events-none"
            />
          </div>
        </div>

        <div className="min-w-0 space-y-0.5">
          <div className="font-botanical italic text-sm font-medium text-emerald-900 dark:text-amber-100">
            {message}
          </div>
          {submessage && (
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {submessage}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Splash: full-focus app/space launch screen cleanly integrated into canvas
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center max-w-sm w-full px-4 py-6 ${className}`}
    >
      <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
        {/* Soft unified moonlight halo matching the active canvas with zero jarring edge */}
        <div
          aria-hidden="true"
          className="hidden dark:block absolute -inset-3 rounded-full bg-[radial-gradient(circle,rgba(250,248,243,0.96)_0%,rgba(243,239,227,0.78)_44%,rgba(14,35,24,0.22)_74%,transparent_100%)]"
        />
        <div
          aria-hidden="true"
          className="dark:hidden absolute -inset-2 rounded-full bg-[radial-gradient(circle,rgba(250,248,243,0.9)_0%,transparent_75%)]"
        />
        <div className="relative w-full h-full rounded-full overflow-hidden sage-video-feather flex items-center justify-center">
          <video
            ref={videoRef}
            src={SAGE_LOADING_VIDEO_SRC}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className="w-full h-full object-cover scale-108 sage-video-blend pointer-events-none"
          />
        </div>
      </div>

      <div className="mt-4 space-y-1.5 animate-terra-wordmark">
        <div className="font-botanical text-2xl sm:text-[1.75rem] font-semibold tracking-tight text-emerald-900 dark:text-amber-100">
          {title}
        </div>
        <p className="font-botanical italic text-[15px] sm:text-base font-medium tracking-[0.01em] text-emerald-800/85 dark:text-amber-200/90 leading-relaxed max-w-xs mx-auto">
          {message}
        </p>
        {submessage && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {submessage}
          </p>
        )}
      </div>
    </div>
  );
}
