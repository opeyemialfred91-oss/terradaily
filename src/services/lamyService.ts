import { auth, getSageAuthHeaders, SageAuthRequiredError } from '../lib/firebase';
import { trackAnalyticsEvent } from '../lib/monitoring';
import { apiUrl } from '../lib/nativeBridge';
import {
  LamyGuidanceResult,
  LamyLiveUpdateResult,
  LamyRouteOption,
  LamyTravelMode,
} from '../types/telemetry';

export interface AskLamyPayload {
  preferredName?: string;
  origin: {
    lat: number;
    lng: number;
    label?: string;
  };
  destination: {
    name: string;
    lat?: number | null;
    lng?: number | null;
  };
  hasExplicitDestination?: boolean;
  userCity?: string;
  movement: {
    speedKmh: number;
    cadenceSpm: number;
    detectionSource: string;
    classification: string;
  };
  routes: LamyRouteOption[];
  question?: string;
  weatherSummary?: string;
}

export interface LamyLiveUpdatePayload {
  origin: { lat: number; lng: number; label?: string };
  destination: { name: string; lat: number; lng: number };
  activeMode: LamyTravelMode;
  speedKmh: number;
  headingDeg?: number | null;
  baselineDurationSec?: number | null;
  currentGeometry?: [number, number][];
  weatherSummary?: string;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function describeLamyFetchError(err: unknown): string {
  if (err instanceof Error) {
    const cleanName = err.name && err.name !== 'Error' ? err.name : '';
    const cleanMsg = (err.message || '').replace(/\s+/g, ' ').trim();
    if (cleanName && cleanMsg) return `${cleanName}: ${cleanMsg}`;
    return cleanMsg || cleanName || 'network error';
  }
  return String(err || 'network error');
}

async function probeLamyApiHealth(): Promise<{
  kind: 'redirect' | 'html' | 'ok' | 'http_error' | 'unreachable';
  detail: string;
}> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(apiUrl('/api/health'), {
      method: 'GET',
      credentials: 'same-origin',
      redirect: 'manual',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      return { kind: 'redirect', detail: `redirect (type=${res.type}, status=${res.status})` };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      return { kind: 'html', detail: `HTTP ${res.status} text/html` };
    }
    if (res.ok) return { kind: 'ok', detail: `HTTP ${res.status} ok` };
    return { kind: 'http_error', detail: `HTTP ${res.status}` };
  } catch (probeErr) {
    return { kind: 'unreachable', detail: describeLamyFetchError(probeErr) };
  } finally {
    window.clearTimeout(timerId);
  }
}

async function postToLamyWithRetry<T extends { error?: string; code?: string }>(
  endpoint: string,
  body: unknown,
  fallbackError: string,
  options: { timeoutMs?: number; maxAttempts?: number; externalSignal?: AbortSignal } = {}
): Promise<T> {
  let serializedBody: string;
  try {
    serializedBody = JSON.stringify(body);
  } catch (serializeErr) {
    throw new Error(
      `Unable to prepare your Lamy request (${describeLamyFetchError(serializeErr)}).`
    );
  }
  const sizeKb = Math.max(1, Math.round(serializedBody.length / 1024));

  const timeoutMs = options.timeoutMs ?? 24_000;
  const maxAttempts = options.maxAttempts ?? 3;
  let forceRefresh = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.externalSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const headers = await getSageAuthHeaders(forceRefresh);
    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let res: Response;
    try {
      res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers,
        body: serializedBody,
        signal: controller.signal,
        credentials: 'same-origin',
        redirect: 'manual',
        ...(attempt < maxAttempts ? { cache: 'no-store' as RequestCache } : {}),
      });
    } catch (err) {
      window.clearTimeout(timerId);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
      if (options.externalSignal?.aborted) {
        throw err;
      }
      if (attempt < maxAttempts) {
        await waitMs(attempt * 360 + Math.round(Math.random() * 140));
        continue;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Lamy took a bit too long scanning nearby routes. Please tap Retry.');
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Your device appears to be offline. Reconnect and tap Retry.');
      }
      const probe = await probeLamyApiHealth();
      if (probe.kind === 'redirect' || probe.kind === 'html') {
        throw new Error(
          'This app link redirected to a login or security check before reaching Lamy. Open your public app URL directly in a browser tab (or turn off Vercel Deployment Protection for testers) and try again.'
        );
      }
      if (probe.kind === 'http_error') {
        throw new Error(
          `Lamy could not reach the app server right now (${probe.detail}). Please refresh the page once and tap Retry.`
        );
      }
      if (probe.kind === 'ok') {
        throw new Error(
          `The server is online, but your browser blocked the Lamy request (~${sizeKb} KB). Try refreshing once or opening the app directly in a new tab.`
        );
      }
      const inIframe = typeof window !== 'undefined' && window.top !== window.self;
      throw new Error(
        inIframe
          ? 'This preview window is blocking connections to the app server. Open the public app URL directly in its own browser tab (and allow cookies or pause any ad blocker/VPN for this site), then try Lamy again.'
          : 'Your browser could not connect to the app server. Check that no ad blocker, VPN, or firewall is blocking this site, refresh the page, and tap Retry.'
      );
    } finally {
      window.clearTimeout(timerId);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      throw new Error('Your session needs a quick refresh—please reload this page once and try again.');
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      if (attempt < maxAttempts) {
        await waitMs(attempt * 380 + Math.round(Math.random() * 140));
        continue;
      }
      throw new Error('The server returned a web page instead of a Lamy reply. Please reload this page once and try again.');
    }

    const data = (await res.json().catch(() => ({}))) as T;

    if (
      (res.status === 401 ||
        (res.status === 403 && data.code === 'email_not_verified')) &&
      auth.currentUser &&
      !forceRefresh
    ) {
      forceRefresh = true;
      await waitMs(180);
      continue;
    }

    if (
      (res.status === 404 || res.status === 408 || res.status === 429 || res.status >= 500) &&
      attempt < maxAttempts
    ) {
      await waitMs(attempt * 380 + Math.round(Math.random() * 140));
      continue;
    }

    if (!res.ok) {
      const msg =
        res.status === 404
          ? 'Lamy route service was briefly reconnecting. Please tap Retry.'
          : data.error || fallbackError;
      if (res.status === 401) {
        throw new SageAuthRequiredError('signin', msg);
      }
      if (res.status === 403 && data.code === 'email_not_verified') {
        throw new SageAuthRequiredError('unverified', msg);
      }
      throw new Error(msg);
    }

    return data;
  }

  throw new Error(fallbackError);
}

export async function askLamyForGuidance(
  payload: AskLamyPayload
): Promise<LamyGuidanceResult> {
  const data = await postToLamyWithRetry<{
    guidance?: LamyGuidanceResult;
    error?: string;
    code?: string;
  }>(
    '/api/lamy/guide',
    payload,
    'Lamy could not calculate route guidance right now.',
    { timeoutMs: 26_000, maxAttempts: 3 }
  );

  if (!data.guidance) {
    throw new Error('Lamy returned an empty route brief. Please try again.');
  }

  trackAnalyticsEvent('lamy_guide', {
    mode: data.guidance.recommendedMode,
    routes: payload.routes.length,
  });
  return data.guidance;
}

export async function fetchLamyLiveUpdate(
  payload: LamyLiveUpdatePayload,
  signal?: AbortSignal
): Promise<LamyLiveUpdateResult> {
  const data = await postToLamyWithRetry<{
    liveUpdate?: LamyLiveUpdateResult;
    error?: string;
    code?: string;
  }>(
    '/api/lamy/live-update',
    payload,
    'Live route update unavailable right now.',
    { timeoutMs: 14_000, maxAttempts: 2, externalSignal: signal }
  );

  if (!data.liveUpdate) {
    throw new Error('Empty live route update received.');
  }
  return data.liveUpdate;
}

export async function speakLamyDirections(
  text: string
): Promise<{ audioBase64: string; mimeType: string }> {
  const cleaned = text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
    .slice(0, 1500);

  if (!cleaned) {
    throw new Error('No route directions ready for Lamy to read aloud.');
  }

  const payload = await postToLamyWithRetry<{
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    code?: string;
  }>(
    '/api/lamy/speak',
    { text: cleaned },
    'Lamy voice directions are temporarily unavailable.',
    { timeoutMs: 30_000, maxAttempts: 2 }
  );

  if (!payload.audioBase64) {
    throw new Error('Lamy returned empty voice audio.');
  }

  return {
    audioBase64: payload.audioBase64,
    mimeType: payload.mimeType || 'audio/wav',
  };
}
