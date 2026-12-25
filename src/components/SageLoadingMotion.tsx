import { useEffect, useRef, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export const SAGE_LOADING_VIDEO_SRC =
  '/assets/aistudio/terra_daily_theme_video_2_59a7c55f.mp4';
export const TERRA_CREST_SRC = '/assets/aistudio/terra_daily_new_logo_50c47092.png';

interface SageLoadingMotionProps {
  variant?: 'splash' | 'panel' | 'inline' | 'compact';
  title?: string;
  message?: string;
  submessage?: string;
  error?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

function CrestWithOptionalVideo({
  videoRef,
  videoReady,
  onVideoReady,
  sizeClass,
  roundedClass = 'rounded-full',
  imgClass = 'object-contain',
  videoClass = 'w-full h-full object-cover scale-110 sage-video-blend pointer-events-none',
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  videoReady: boolean;
  onVideoReady: () => void;
  sizeClass: string;
  roundedClass?: string;
  imgClass?: string;
  videoClass?: string;
}) {
  return (
    <div className={`relative ${sizeClass} ${roundedClass} overflow-hidden flex items-center justify-center`}>
      <img
        src={TERRA_CREST_SRC}
        alt="Terra Daily crest"
        className={`absolute inset-0 w-full h-full ${imgClass} bg-[#FDFAF3] transition-opacity duration-300 ${
          videoReady ? 'opacity-0' : 'opacity-100'
        }`}
      />
      <video
        ref={videoRef}
        src={SAGE_LOADING_VIDEO_SRC}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        onCanPlay={onVideoReady}
        onPlaying={onVideoReady}
        className={`relative transition-opacity duration-300 ${videoReady ? 'opacity-100' : 'opacity-0'} ${videoClass}`}
      />
    </div>
  );
}

export function SageLoadingMotion({
  variant = 'panel',
  title = 'Terra Daily',
  message = 'Preparing your Terra Daily experience...',
  submessage,
  error = null,
  onRetry,
  retryLabel = 'Try Again',
  secondaryAction,
  className = '',
}: SageLoadingMotionProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.readyState >= 2) {
      setVideoReady(true);
    }
    el.muted = true;
    const playAttempt = el.play();
    if (playAttempt && typeof playAttempt.catch === 'function') {
      playAttempt.catch(() => {
        // Autoplay fallback cleanly keeps the crisp Terra Daily crest visible
      });
    }
  }, []);

  if (variant === 'compact') {
    return (
      <span
        aria-hidden="true"
        className={`relative inline-flex items-center justify-center w-5 h-5 rounded-full overflow-hidden shrink-0 bg-[#F6F5EF] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] ${className}`}
      >
        <img
          src={TERRA_CREST_SRC}
          alt=""
          className={`absolute inset-0 w-full h-full object-contain bg-[#FDFAF3] transition-opacity duration-200 ${
            videoReady ? 'opacity-0' : 'opacity-100'
          }`}
        />
        <video
          ref={videoRef}
          src={SAGE_LOADING_VIDEO_SRC}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          onCanPlay={() => setVideoReady(true)}
          className={`w-full h-full object-cover scale-115 sage-video-feather sage-video-blend pointer-events-none transition-opacity duration-200 ${
            videoReady ? 'opacity-100' : 'opacity-0'
          }`}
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
          <CrestWithOptionalVideo
            videoRef={videoRef}
            videoReady={videoReady}
            onVideoReady={() => setVideoReady(true)}
            sizeClass="w-10 h-10 sage-video-feather"
            videoClass="w-full h-full object-cover scale-110 sage-video-blend pointer-events-none"
          />
        </div>
        <div className="min-w-0">
          <div className="font-[family-name:var(--font-botanical)] text-xs font-medium text-[#284B38] dark:text-[#F2F0E8] leading-snug">
            {message}
          </div>
          {submessage && (
            <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] leading-snug">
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
        className={`flex flex-col sm:flex-row items-center gap-3.5 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/92 px-4 py-3.5 text-center sm:text-left ${className}`}
      >
        <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
          <div
            aria-hidden="true"
            className="hidden dark:block absolute -inset-1 rounded-full bg-[radial-gradient(circle,rgba(246,245,239,0.92)_0%,rgba(236,234,224,0.68)_48%,rgba(19,32,24,0.16)_78%,transparent_100%)]"
          />
          <CrestWithOptionalVideo
            videoRef={videoRef}
            videoReady={videoReady}
            onVideoReady={() => setVideoReady(true)}
            sizeClass="w-16 h-16 sage-video-feather"
            videoClass="w-full h-full object-cover scale-110 sage-video-blend pointer-events-none"
          />
        </div>

        <div className="min-w-0 space-y-0.5">
          <div className="font-[family-name:var(--font-botanical)] text-sm font-medium text-[#284B38] dark:text-[#F2F0E8]">
            {message}
          </div>
          {submessage && (
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
              {submessage}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Splash: full-focus app launch screen with instant crest, smooth indeterminate bar, and optional error recovery
  return (
    <div
      role={error ? 'alert' : 'status'}
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center max-w-sm w-full px-4 py-6 ${className}`}
    >
      <div className="relative w-28 h-28 sm:w-32 sm:h-32 flex items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute -inset-3 rounded-full bg-[radial-gradient(circle,rgba(120,151,123,0.24)_0%,rgba(40,75,56,0.1)_55%,transparent_75%)] animate-terra-breath"
        />
        <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-3xl overflow-hidden bg-[#F6F5EF] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shadow-lg shadow-[#284B38]/10 flex items-center justify-center">
          <img
            src={TERRA_CREST_SRC}
            alt="Terra Daily crest"
            className={`absolute inset-0 w-full h-full object-contain bg-[#FDFAF3] transition-opacity duration-500 ${
              videoReady && !error ? 'opacity-0' : 'opacity-100'
            }`}
          />
          {!error && (
            <video
              ref={videoRef}
              src={SAGE_LOADING_VIDEO_SRC}
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              onCanPlay={() => setVideoReady(true)}
              onPlaying={() => setVideoReady(true)}
              className={`relative w-full h-full object-cover scale-108 sage-video-blend pointer-events-none transition-opacity duration-500 ${
                videoReady ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )}
        </div>
      </div>

      <div className="mt-5 space-y-2 animate-terra-wordmark w-full">
        <div className="font-[family-name:var(--font-botanical)] text-2xl sm:text-[1.75rem] font-medium tracking-[-0.02em] text-[#284B38] dark:text-[#F2F0E8]">
          {title}
        </div>

        {error ? (
          <div className="space-y-3 pt-1">
            <div className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] px-3.5 py-2.5 text-left flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189] shrink-0 mt-0.5" />
              <p className="text-xs leading-relaxed text-[#343B35] dark:text-[#F2F0E8]">
                {error}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{retryLabel}</span>
                </button>
              )}
              {secondaryAction && (
                <button
                  type="button"
                  onClick={secondaryAction.onClick}
                  className="min-h-[44px] px-5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  {secondaryAction.label}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <p className="font-[family-name:var(--font-botanical)] text-[15px] sm:text-base font-normal text-[#343B35] dark:text-[#DDE3DC] leading-relaxed max-w-xs mx-auto">
              {message}
            </p>
            {submessage && (
              <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                {submessage}
              </p>
            )}
            <div
              aria-hidden="true"
              className="mx-auto mt-3 w-44 h-1 rounded-full bg-[#DEDCCF] dark:bg-[#24352B] overflow-hidden relative"
            >
              <div className="absolute inset-y-0 left-0 w-[44%] rounded-full bg-[#78977B] animate-terra-indeterminate" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
