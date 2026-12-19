import { apiUrl } from '../lib/nativeBridge';
import { LamyRouteOption, LamyTravelMode } from '../types/telemetry';

export interface OsmSearchPlace {
  id: string;
  name: string;
  address: string;
  category: string;
  lat: number;
  lng: number;
  distanceMeters?: number;
}

export type QuickNearbyCategory = 'transit' | 'hospital' | 'police' | 'cafe';

async function fetchOsmJsonWithRetry<T extends { error?: string }>(
  path: string,
  init: RequestInit,
  fallbackError: string,
  options: { timeoutMs?: number; maxAttempts?: number; externalSignal?: AbortSignal } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 14_000;
  const maxAttempts = options.maxAttempts ?? 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.externalSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let res: Response;
    try {
      res = await fetch(apiUrl(path), {
        ...init,
        credentials: 'same-origin',
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (err) {
      window.clearTimeout(timerId);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
      if (options.externalSignal?.aborted) throw err;
      if (attempt < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 350 * attempt));
        continue;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Map lookup took a bit too long. Please tap Retry.');
      }
      throw new Error('Connection drop reaching map services. Please check your connection and try again.');
    } finally {
      window.clearTimeout(timerId);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
    }

    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      throw new Error(
        'This app link redirected to a login or security check before reaching maps. Open your public app URL directly (or disable Deployment Protection on Vercel) and try again.'
      );
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      throw new Error(
        'Map server returned a sign-in/refresh page. Reload your public app URL or check Deployment Protection settings on Vercel.'
      );
    }

    const data = (await res.json().catch(() => ({}))) as T;
    if (
      (res.status === 404 || res.status === 408 || res.status === 429 || res.status >= 500) &&
      attempt < maxAttempts
    ) {
      await new Promise((r) => window.setTimeout(r, 350 * attempt));
      continue;
    }

    if (!res.ok) {
      throw new Error(data.error || fallbackError);
    }
    return data;
  }

  throw new Error(fallbackError);
}

export async function searchOsmPlaces(
  query: string,
  originLat?: number,
  originLng?: number,
  signal?: AbortSignal
): Promise<OsmSearchPlace[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const params = new URLSearchParams({ q: trimmed });
  if (typeof originLat === 'number' && Number.isFinite(originLat)) {
    params.set('lat', originLat.toFixed(5));
  }
  if (typeof originLng === 'number' && Number.isFinite(originLng)) {
    params.set('lng', originLng.toFixed(5));
  }

  const data = await fetchOsmJsonWithRetry<{ places?: OsmSearchPlace[]; error?: string }>(
    `/api/maps/search?${params.toString()}`,
    { method: 'GET' },
    'Place search is temporarily busy. Please try again.',
    { timeoutMs: 12_000, maxAttempts: 2, externalSignal: signal }
  );
  return Array.isArray(data.places) ? data.places : [];
}

export async function findNearbyOsmPlaces(
  lat: number,
  lng: number,
  category: QuickNearbyCategory
): Promise<OsmSearchPlace[]> {
  const params = new URLSearchParams({
    lat: lat.toFixed(5),
    lng: lng.toFixed(5),
    category,
  });
  const data = await fetchOsmJsonWithRetry<{ places?: OsmSearchPlace[]; error?: string }>(
    `/api/maps/nearby?${params.toString()}`,
    { method: 'GET' },
    'Unable to scan nearby map places right now. Please try again.',
    { timeoutMs: 14_000, maxAttempts: 2 }
  );
  return Array.isArray(data.places) ? data.places : [];
}

export async function computeFreeOsmRoutes(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  signal?: AbortSignal
): Promise<Partial<Record<LamyTravelMode, LamyRouteOption[]>>> {
  const data = await fetchOsmJsonWithRetry<{
    routes?: Partial<Record<LamyTravelMode, LamyRouteOption[]>>;
    error?: string;
  }>(
    '/api/maps/routes',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ origin, destination }),
    },
    'Unable to calculate routes right now. Please try again.',
    { timeoutMs: 16_000, maxAttempts: 2, externalSignal: signal }
  );
  return data.routes ?? {};
}
