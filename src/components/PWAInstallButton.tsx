import { useEffect, useState } from 'react';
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

  useEffect(() => {
    if (!showGuideModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowGuideModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuideModal]);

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
            ? 'w-full min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]'
            : 'min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]'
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
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#132018] p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <MonitorSmartphone className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA] shrink-0" />
                <h3
                  id="pwa-install-guide-title"
                  className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]"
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
                className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-xs sm:text-sm text-[#343B35] dark:text-[#DDE3DC]">
                <li className="flex items-start gap-3">
                  <span className="font-mono font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                    1.
                  </span>
                  <span>
                    Open Terra Daily in <strong>Safari</strong> and tap the{' '}
                    <strong className="inline-flex items-center gap-1">
                      <Share className="w-3.5 h-3.5 inline text-[#284B38] dark:text-[#A8C2AA]" />
                      Share
                    </strong>{' '}
                    button in the toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                    2.
                  </span>
                  <span>
                    Scroll down and tap{' '}
                    <strong className="inline-flex items-center gap-1">
                      <PlusSquare className="w-3.5 h-3.5 inline text-[#284B38] dark:text-[#A8C2AA]" />
                      Add to Home Screen
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                    3.
                  </span>
                  <span>
                    Tap <strong>Add</strong> to launch Terra Daily full-screen from your Home Screen with offline support.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs sm:text-sm text-[#343B35] dark:text-[#DDE3DC]">
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#0D1611] p-3.5 space-y-1">
                  <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    Android &amp; Desktop (Chrome / Edge)
                  </div>
                  <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                    On <strong>Android Chrome</strong>, open the browser menu (<strong>&#8942;</strong>) and tap{' '}
                    <strong>Install app</strong> or <strong>Add to Home screen</strong>. On Desktop, click the{' '}
                    <strong>Install App</strong> icon in the address bar.
                  </p>
                </div>
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#0D1611] p-3.5 space-y-1">
                  <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    iPhone, iPad &amp; macOS Safari
                  </div>
                  <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                    On iOS Safari, tap <strong>Share &rarr; Add to Home Screen</strong>. On macOS Safari, choose{' '}
                    <strong>File &rarr; Add to Dock</strong>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[44px] rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
