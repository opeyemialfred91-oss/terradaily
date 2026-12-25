import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {installGlobalCrashHandlers} from './lib/monitoring';
import './index.css';

installGlobalCrashHandlers();
if (import.meta.env.PROD) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration || typeof document === 'undefined') return;
      let lastUpdateCheckMs = Date.now();
      const checkForUpdate = () => {
        if (document.visibilityState !== 'visible') return;
        const now = Date.now();
        if (now - lastUpdateCheckMs < 15 * 60 * 1000) return;
        lastUpdateCheckMs = now;
        void registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', checkForUpdate);
    },
  });
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .getRegistrations()
    .then((regs) => Promise.all(regs.map((r) => r.unregister())))
    .catch(() => {});
  if (typeof caches !== 'undefined') {
    void caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
