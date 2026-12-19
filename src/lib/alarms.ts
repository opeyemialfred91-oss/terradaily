import {
  isNativeMobile,
  requestNativeNotificationPermission,
  sendNativeNotification,
  triggerNativeHaptic,
} from './nativeBridge';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

export function playAlarmChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const notes = [587.33, 783.99, 987.77, 1174.66]; // D5, G5, B5, D6
  const now = ctx.currentTime;

  for (let repeat = 0; repeat < 2; repeat += 1) {
    notes.forEach((freq, idx) => {
      const start = now + repeat * 1.1 + idx * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }
}

export function playAdvisoryPing(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const freqs = [523.25, 659.25];
  freqs.forEach((freq, i) => {
    const start = now + i * 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.26);
  });
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (isNativeMobile()) {
    return 'granted';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (isNativeMobile()) {
    const granted = await requestNativeNotificationPermission();
    return granted ? 'granted' : 'denied';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.requestPermission();
}

export function sendBrowserNotification(title: string, body: string): boolean {
  // Phone and browser OS notifications are unnecessary once user is already in the app
  if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
    return false;
  }
  if (isNativeMobile()) {
    void triggerNativeHaptic('warning');
    void sendNativeNotification(title, body);
    return true;
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, { body, tag: `terra-daily-${title}` });
    return true;
  } catch {
    return false;
  }
}
