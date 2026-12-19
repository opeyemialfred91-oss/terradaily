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

async function postToLamyWithRetry<T extends { error?: string; code?: string }>(
  endpoint: string,
  body: unknown,
  fallbackError: string,
  options: { timeoutMs?: number; maxAttempts?: number; externalSignal?: AbortSignal } = {}
): Promise<T> {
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
        body: JSON.stringify(body),
        signal: controller.signal,
        credentials: 'same-origin',
        cache: 'no-store',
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
      throw new Error('Connection drop reaching Lamy. Please check your internet and try again.');
    } finally {
      window.clearTimeout(timerId);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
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
