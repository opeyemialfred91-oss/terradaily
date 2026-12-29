export interface NearbyStoreMatch {
  gearId: string;
  shopName: string;
  shopType: string;
  distanceKm: number;
  lat: number;
  lon: number;
}

export interface NearbyGearLookupResult {
  matches: Record<string, NearbyStoreMatch>;
  source: 'osm' | 'unavailable';
  checkedAtMs: number;
}

interface OverpassElement {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const cache = new Map<string, NearbyGearLookupResult>();

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatShopTypeLabel(tag: string): string {
  const map: Record<string, string> = {
    supermarket: 'Supermarket',
    department_store: 'Department store',
    convenience: 'Convenience shop',
    variety_store: 'General store',
    mall: 'Shopping mall',
    sports: 'Sports shop',
    shoes: 'Shoe store',
    optician: 'Optician',
    pharmacy: 'Pharmacy',
    electronics: 'Electronics store',
    mobile_phone: 'Tech & accessories shop',
    fashion: 'Apparel store',
    clothes: 'Clothing store',
  };
  return map[tag] || tag.replace(/_/g, ' ');
}

export function formatDistanceLabel(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.max(50, Math.round((distanceKm * 1000) / 50) * 50)} m`;
  }
  return `${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} km`;
}

export async function lookupNearbyGearStores(params: {
  lat: number;
  lon: number;
  gearSpecs: { id: string; osmShopTags?: string[] }[];
  radiusMeters?: number;
}): Promise<NearbyGearLookupResult> {
  const { lat, lon, gearSpecs, radiusMeters = 12000 } = params;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
    return { matches: {}, source: 'unavailable', checkedAtMs: Date.now() };
  }

  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.checkedAtMs < CACHE_TTL_MS) {
    return cached;
  }

  const uniqueTags = Array.from(
    new Set(gearSpecs.flatMap((g) => g.osmShopTags ?? []))
  );
  if (uniqueTags.length === 0) {
    return { matches: {}, source: 'unavailable', checkedAtMs: Date.now() };
  }

  const tagRegex = uniqueTags.join('|');
  const query = `[out:json][timeout:6];(node["shop"~"^(${tagRegex})$"](around:${radiusMeters},${lat.toFixed(5)},${lon.toFixed(5)});way["shop"~"^(${tagRegex})$"](around:${radiusMeters},${lat.toFixed(5)},${lon.toFixed(5)}););out center tags 80;`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Overpass HTTP ${res.status}`);
    }
    const json = (await res.json()) as { elements?: OverpassElement[] };
    const elements = Array.isArray(json.elements) ? json.elements : [];

    const matches: Record<string, NearbyStoreMatch> = {};
    for (const spec of gearSpecs) {
      const wanted = new Set(spec.osmShopTags ?? []);
      if (wanted.size === 0) continue;

      let best: NearbyStoreMatch | null = null;
      for (const el of elements) {
        const shopTag = el.tags?.shop;
        if (!shopTag || !wanted.has(shopTag)) continue;
        const elLat = el.lat ?? el.center?.lat;
        const elLon = el.lon ?? el.center?.lon;
        if (!Number.isFinite(elLat) || !Number.isFinite(elLon)) continue;

        const distanceKm = haversineKm(lat, lon, elLat!, elLon!);
        if (!best || distanceKm < best.distanceKm) {
          best = {
            gearId: spec.id,
            shopName: el.tags?.name?.trim() || formatShopTypeLabel(shopTag),
            shopType: formatShopTypeLabel(shopTag),
            distanceKm,
            lat: elLat!,
            lon: elLon!,
          };
        }
      }
      if (best) matches[spec.id] = best;
    }

    const result: NearbyGearLookupResult = {
      matches,
      source: 'osm',
      checkedAtMs: Date.now(),
    };
    cache.set(key, result);
    return result;
  } catch {
    return { matches: {}, source: 'unavailable', checkedAtMs: Date.now() };
  } finally {
    window.clearTimeout(timer);
  }
}

export function resolveCountryOnlineLink(
  cityLabel: string,
  searchQuery: string | undefined,
  fallbackUrl: string
): { label: string; url: string } {
  const q = encodeURIComponent(searchQuery || '').replace(/%20/g, '+');
  if (!q) return { label: 'Browse Online', url: fallbackUrl };

  const lower = (cityLabel || '').toLowerCase();
  if (lower.includes('nigeria') || lower.includes('lagos') || lower.includes('abuja') || lower.includes('ibadan') || lower.includes('port harcourt')) {
    return { label: 'Search Jumia NG', url: `https://www.jumia.com.ng/catalog/?q=${q}` };
  }
  if (lower.includes('kenya') || lower.includes('nairobi') || lower.includes('mombasa')) {
    return { label: 'Search Jumia KE', url: `https://www.jumia.co.ke/catalog/?q=${q}` };
  }
  if (lower.includes('ghana') || lower.includes('accra')) {
    return { label: 'Search Jumia GH', url: `https://www.jumia.com.gh/catalog/?q=${q}` };
  }
  if (lower.includes('south africa') || lower.includes('johannesburg') || lower.includes('cape town')) {
    return { label: 'Search Takealot', url: `https://www.takealot.com/all?qsearch=${q}` };
  }
  if (lower.includes('united kingdom') || lower.includes(', uk') || lower.includes('london') || lower.includes('manchester')) {
    return { label: 'Search Amazon UK', url: `https://www.amazon.co.uk/s?k=${q}` };
  }
  if (lower.includes('canada') || lower.includes('toronto') || lower.includes('vancouver')) {
    return { label: 'Search Amazon CA', url: `https://www.amazon.ca/s?k=${q}` };
  }
  if (lower.includes('india') || lower.includes('mumbai') || lower.includes('delhi') || lower.includes('bengaluru')) {
    return { label: 'Search Amazon IN', url: `https://www.amazon.in/s?k=${q}` };
  }
  if (lower.includes('australia') || lower.includes('sydney') || lower.includes('melbourne')) {
    return { label: 'Search Amazon AU', url: `https://www.amazon.com.au/s?k=${q}` };
  }
  if (lower.includes('germany') || lower.includes('berlin') || lower.includes('munich')) {
    return { label: 'Search Amazon DE', url: `https://www.amazon.de/s?k=${q}` };
  }
  if (lower.includes('france') || lower.includes('paris')) {
    return { label: 'Search Amazon FR', url: `https://www.amazon.fr/s?k=${q}` };
  }
  return { label: 'Search Amazon', url: fallbackUrl };
}

export function buildOpenMapsStoreUrl(match: NearbyStoreMatch): string {
  return `https://www.openstreetmap.org/?mlat=${match.lat.toFixed(5)}&mlon=${match.lon.toFixed(5)}#map=16/${match.lat.toFixed(5)}/${match.lon.toFixed(5)}`;
}
