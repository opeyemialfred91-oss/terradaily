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

const SEARCH_CACHE_TTL_MS = 90_000;
const SEARCH_CACHE_MAX_ENTRIES = 40;

const searchResultCache = new Map<string, { expiresAt: number; places: OsmSearchPlace[] }>();
const inFlightSearchRequests = new Map<string, Promise<OsmSearchPlace[]>>();

export function normalizeSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function isValidMapCoordinate(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function buildSearchCacheKey(
  query: string,
  originLat?: number,
  originLng?: number
): string {
  const normalized = normalizeSearchQuery(query).toLowerCase();
  const hasOrigin = isValidMapCoordinate(originLat, originLng);
  const latKey = hasOrigin ? (originLat as number).toFixed(2) : 'global';
  const lngKey = hasOrigin ? (originLng as number).toFixed(2) : 'global';
  return `${normalized}::${latKey},${lngKey}`;
}

export function sanitizeSearchPlaces(rawPlaces: unknown): OsmSearchPlace[] {
  if (!Array.isArray(rawPlaces)) return [];
  const seen = new Set<string>();
  const cleaned: OsmSearchPlace[] = [];

  for (let i = 0; i < rawPlaces.length; i++) {
    const item = rawPlaces[i] as Partial<OsmSearchPlace> | null | undefined;
    if (!item || typeof item !== 'object') continue;
    const lat = Number(item.lat);
    const lng = Number(item.lng);
    if (!isValidMapCoordinate(lat, lng)) continue;

    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    const address = typeof item.address === 'string' ? item.address.trim() : '';
    const category = typeof item.category === 'string' && item.category.trim() ? item.category.trim() : 'place';
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim()
        : `place_${i}_${lat.toFixed(4)}_${lng.toFixed(4)}`;

    const dedupeKey = `${name.toLowerCase()}::${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const distanceMeters =
      typeof item.distanceMeters === 'number' && Number.isFinite(item.distanceMeters) && item.distanceMeters >= 0
        ? item.distanceMeters
        : undefined;

    cleaned.push({ id, name, address, category, lat, lng, distanceMeters });
  }

  return cleaned;
}

export function clearMapSearchCache(): void {
  searchResultCache.clear();
  inFlightSearchRequests.clear();
}

export interface LatestRequestGuard {
  next: () => number;
  isCurrent: (seq: number) => boolean;
  invalidate: () => void;
}

export function createLatestRequestGuard(): LatestRequestGuard {
  let current = 0;
  return {
    next: () => {
      current += 1;
      return current;
    },
    isCurrent: (seq: number) => seq === current,
    invalidate: () => {
      current += 1;
    },
  };
}

function clonePlaces(places: OsmSearchPlace[]): OsmSearchPlace[] {
  return places.map((p) => ({ ...p }));
}

function createAbortError(): DOMException {
  return new DOMException('Aborted', 'AbortError');
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError());

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError());
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchOsmJsonWithRetry<T extends { error?: string }>(
  path: string,
  init: RequestInit,
  fallbackError: string,
  options: {
    timeoutMs?: number;
    maxAttempts?: number;
    externalSignal?: AbortSignal;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 14_000;
  const maxAttempts = options.maxAttempts ?? 2;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.externalSignal?.aborted) {
      throw createAbortError();
    }

    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    options.externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    let res: Response;
    try {
      res = await fetchFn(apiUrl(path), {
        ...init,
        credentials: 'same-origin',
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timerId);
      options.externalSignal?.removeEventListener('abort', onExternalAbort);
      if (options.externalSignal?.aborted) throw createAbortError();
      if (attempt < maxAttempts) {
        await waitMs(350 * attempt, options.externalSignal);
        continue;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Map lookup took a bit too long. Please tap Retry.');
      }
      throw new Error('Connection drop reaching map services. Please check your connection and try again.');
    } finally {
      clearTimeout(timerId);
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
      await waitMs(350 * attempt, options.externalSignal);
      continue;
    }

    if (!res.ok) {
      throw new Error(data.error || fallbackError);
    }
    return data;
  }

  throw new Error(fallbackError);
}

export interface SearchOsmOptions {
  forceFresh?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function searchOsmPlaces(
  query: string,
  originLat?: number,
  originLng?: number,
  signal?: AbortSignal,
  options: SearchOsmOptions = {}
): Promise<OsmSearchPlace[]> {
  const trimmed = normalizeSearchQuery(query);
  if (trimmed.length < 2) return [];
  if (signal?.aborted) throw createAbortError();

  const useCache = !options.forceFresh && !options.fetchImpl;
  const cacheKey = buildSearchCacheKey(trimmed, originLat, originLng);

  if (useCache) {
    const cached = searchResultCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return clonePlaces(cached.places);
    }
    const existing = inFlightSearchRequests.get(cacheKey);
    if (existing) {
      return raceWithAbort(existing.then(clonePlaces), signal);
    }
  }

  const params = new URLSearchParams({ q: trimmed });
  if (isValidMapCoordinate(originLat, originLng)) {
    params.set('lat', (originLat as number).toFixed(5));
    params.set('lng', (originLng as number).toFixed(5));
  }

  const performFetch = async (requestSignal?: AbortSignal): Promise<OsmSearchPlace[]> => {
    const data = await fetchOsmJsonWithRetry<{
      places?: OsmSearchPlace[];
      error?: string;
      degraded?: boolean;
    }>(
      `/api/maps/search?${params.toString()}`,
      { method: 'GET' },
      'Place search is temporarily busy. Please try again.',
      {
        timeoutMs: options.timeoutMs ?? 12_000,
        maxAttempts: 2,
        externalSignal: requestSignal,
        fetchImpl: options.fetchImpl,
      }
    );

    const places = sanitizeSearchPlaces(data.places);
    if (data.degraded && places.length === 0) {
      throw new Error(
        data.error || 'Place search services are temporarily unreachable. Please tap Retry.'
      );
    }

    if (useCache && places.length > 0) {
      if (searchResultCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
        const oldestKey = searchResultCache.keys().next().value;
        if (oldestKey) searchResultCache.delete(oldestKey);
      }
      searchResultCache.set(cacheKey, {
        expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
        places: clonePlaces(places),
      });
    }
    return places;
  };

  if (!useCache) {
    return clonePlaces(await performFetch(signal));
  }

  // Keep shared in-flight request detached from an individual caller's AbortSignal
  // so cancelling a sibling request never kills a newer identical search.
  const sharedPromise = performFetch(undefined).finally(() => {
    inFlightSearchRequests.delete(cacheKey);
  });
  inFlightSearchRequests.set(cacheKey, sharedPromise);

  return raceWithAbort(sharedPromise.then(clonePlaces), signal);
}

export async function findNearbyOsmPlaces(
  lat: number,
  lng: number,
  category: QuickNearbyCategory,
  signal?: AbortSignal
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
    { timeoutMs: 14_000, maxAttempts: 2, externalSignal: signal }
  );
  return sanitizeSearchPlaces(data.places);
}

export async function computeFreeOsmRoutes(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  signal?: AbortSignal,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<Partial<Record<LamyTravelMode, LamyRouteOption[]>>> {
  if (!isValidMapCoordinate(origin.lat, origin.lng) || !isValidMapCoordinate(destination.lat, destination.lng)) {
    throw new Error('Valid origin and destination coordinates are required to calculate a route.');
  }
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
    {
      timeoutMs: options.timeoutMs ?? 16_000,
      maxAttempts: 2,
      externalSignal: signal,
      fetchImpl: options.fetchImpl,
    }
  );
  return data.routes ?? {};
}
