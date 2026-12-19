import { useState } from 'react';
import { Download, MonitorSmartphone, PlusSquare, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  showFallbackGuide?: boolean;
  variant?: 'toolbar' | 'card';
}

export function PWAInstallButton({
  showFallbackGuide = false,
  variant = 'toolbar',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleInstallClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    setShowGuideModal(true);
  };

  const shouldRenderTrigger = isInstallable || isIOS || showFallbackGuide;
  if (!shouldRenderTrigger) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={
          variant === 'card'
            ? 'w-full min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap'
            : 'min-h-[40px] px-3 py-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>
          {isInstallable
            ? 'Install App'
            : isIOS
            ? 'Install on iOS'
            : 'Install Guide'}
        </span>
      </button>

      {showGuideModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1F15] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <MonitorSmartphone className="w-5 h-5 text-emerald-500 shrink-0" />
                <h3
                  id="pwa-install-guide-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-slate-50"
                >
                  {isIOS
                    ? 'Install Terra Daily on iPhone / iPad'
                    : 'Install Terra Daily on Your Device'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-3">
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    1.
                  </span>
                  <span>
                    Open Terra Daily in <strong>Safari</strong> and tap the{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share className="w-3.5 h-3.5 inline text-sky-500" />
                      Share
                    </strong>{' '}
                    button in the toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    2.
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="inline-flex items-center gap-1">
                      <PlusSquare className="w-3.5 h-3.5 inline text-emerald-500" />
                      Add to Home Screen
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    3.
                  </span>
                  <span>
                    Tap <strong>Add</strong> to launch Terra Daily full-screen from your Home Screen with offline support.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Android &amp; Desktop (Chrome / Edge)
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Open Terra Daily in its own browser tab (outside an embedded preview) and click the{' '}
                    <strong>Install App</strong> icon in the address bar or browser menu.
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    iPhone, iPad &amp; macOS Safari
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    On iOS Safari, tap <strong>Share &rarr; Add to Home Screen</strong>. On macOS Safari, choose{' '}
                    <strong>File &rarr; Add to Dock</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[42px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 transition-opacity"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
