import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-full border border-[#4A564C] dark:border-[#2F4538] bg-[#343B35] dark:bg-[#1E2C23] px-4 py-2 text-xs font-medium text-[#F6F5EF] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0 text-[#DBC189]" />
      <span>Offline Mode — Local telemetry &amp; cached data active</span>
    </div>
  );
}
