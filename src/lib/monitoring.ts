import { Capacitor } from '@capacitor/core';
import { apiUrl } from './nativeBridge';

export type CrashSource =
  | 'errorboundary'
  | 'window_error'
  | 'unhandled_rejection'
  | 'handled_api';

export type AnalyticsEventName =
  | 'auth_signup'
  | 'auth_login'
  | 'auth_logout'
  | 'password_reset'
  | 'account_deleted'
  | 'sage_analysis'
  | 'sage_chat'
  | 'sage_voice_transcribe'
  | 'sage_voice_speak'
  | 'sage_action_executed'
  | 'calorie_estimate'
  | 'calorie_estimate_batch'
  | 'meal_organize'
  | 'meal_timetable_generate'
  | 'cloud_sync_success'
  | 'cloud_sync_error'
  | 'monetization_support'
  | 'monetization_b2b'
  | 'monetization_waitlist'
  | 'lamy_guide'
  | 'tab_view';

const APP_VERSION = '1.1.0';
const seenErrorSignatures = new Set<string>();
let globalHandlersInstalled = false;

function getMonitoringPlatform(): 'web' | 'ios' | 'android' {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'ios' || p === 'android') return p;
  } catch {
    // Web fallback
  }
  return 'web';
}

export function scrubTelemetryText(input: string, maxLen = 300): string {
  return String(input ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted-token]')
    .replace(
      /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g,
      '[redacted-jwt]'
    )
    .replace(/(\bhttps?:\/\/[^\s?#]+)[?#][^\s]*/gi, '$1')
    .trim()
    .slice(0, maxLen);
}

function scrubStack(stack: string, maxLen = 1200): string {
  return String(stack ?? '')
    .split('\n')
    .slice(0, 8)
    .map((line) => scrubTelemetryText(line, 180))
    .join('\n')
    .slice(0, maxLen);
}

export function reportCrashError(
  error: unknown,
  source: CrashSource,
  componentStack = ''
): void {
  if (typeof window === 'undefined') return;

  const rawName =
    error instanceof Error && error.name ? error.name : 'Error';
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === 'string'
      ? error
      : 'Unexpected runtime error';
  const message = scrubTelemetryText(rawMessage, 300);
  if (!message) return;

  // Ignore benign browser ResizeObserver loop notifications
  if (/ResizeObserver loop/i.test(message)) return;

  const name = scrubTelemetryText(rawName, 60) || 'Error';
  const signature = `${source}:${name}:${message.slice(0, 80)}`;
  if (seenErrorSignatures.has(signature)) return;
  if (seenErrorSignatures.size >= 40) {
    seenErrorSignatures.clear();
  }
  seenErrorSignatures.add(signature);

  const rawStack =
    error instanceof Error && error.stack
      ? error.stack
      : componentStack || '';
  const stack = scrubStack(
    componentStack ? `${rawStack}\n${componentStack}` : rawStack,
    1200
  );

  const viewport = `${window.innerWidth}x${window.innerHeight}`;
  const path = scrubTelemetryText(window.location.pathname || '/', 120);

  void fetch(apiUrl('/api/monitoring/error'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      source,
      name,
      message,
      stack,
      appVersion: APP_VERSION,
      platform: getMonitoringPlatform(),
      viewport,
      path,
    }),
  }).catch(() => {
    // Telemetry failures must never impact user flow
  });
}

export function trackAnalyticsEvent(
  event: AnalyticsEventName,
  props?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;

  const cleanProps: Record<string, string | number | boolean> = {};
  if (props && typeof props === 'object') {
    for (const [k, v] of Object.entries(props).slice(0, 8)) {
      if (!/^[a-zA-Z0-9_]{1,32}$/.test(k)) continue;
      if (typeof v === 'string') {
        cleanProps[k] = scrubTelemetryText(v, 64);
      } else if (typeof v === 'number' && Number.isFinite(v)) {
        cleanProps[k] = Math.round(v * 100) / 100;
      } else if (typeof v === 'boolean') {
        cleanProps[k] = v;
      }
    }
  }

  void fetch(apiUrl('/api/monitoring/event'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      event,
      appVersion: APP_VERSION,
      platform: getMonitoringPlatform(),
      props: cleanProps,
    }),
  }).catch(() => {
    // Non-blocking analytics
  });
}

export function installGlobalCrashHandlers(): void {
  if (typeof window === 'undefined' || globalHandlersInstalled) return;
  globalHandlersInstalled = true;

  window.addEventListener('error', (event) => {
    const err = event.error ?? event.message ?? 'Uncaught window error';
    reportCrashError(err, 'window_error');
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportCrashError(
      event.reason ?? 'Unhandled promise rejection',
      'unhandled_rejection'
    );
  });
}
