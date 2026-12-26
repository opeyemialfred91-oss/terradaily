import { apiUrl } from '../lib/nativeBridge';
import { WeatherForecast } from '../types/telemetry';

export interface GeoCityResult {
  name: string;
  country: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

function decodeWeatherCode(code: number): {
  label: string;
  isRain: boolean;
  isStorm: boolean;
  isSnow: boolean;
} {
  if (code === 0) return { label: 'Clear Sky', isRain: false, isStorm: false, isSnow: false };
  if (code >= 1 && code <= 3) return { label: 'Partly Cloudy', isRain: false, isStorm: false, isSnow: false };
  if (code === 45 || code === 48) return { label: 'Foggy', isRain: false, isStorm: false, isSnow: false };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', isRain: true, isStorm: false, isSnow: false };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Rain', isRain: true, isStorm: false, isSnow: false };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: 'Snow', isRain: false, isStorm: false, isSnow: true };
  }
  if (code >= 95) return { label: 'Thunderstorm', isRain: true, isStorm: true, isSnow: false };
  return { label: 'Cloudy', isRain: false, isStorm: false, isSnow: false };
}

export function buildWeatherAdvice(params: {
  city: string;
  temperatureC: number;
  apparentTempC: number;
  weatherCode: number;
  precipitationMm: number;
  precipProbabilityPct: number;
  windSpeedKmh: number;
  uvIndex: number;
}): {
  conditionLabel: string;
  needsUmbrella: boolean;
  adviceTitle: string;
  adviceMessage: string;
} {
  const decoded = decodeWeatherCode(params.weatherCode);
  const isHotOrSunny =
    params.temperatureC >= 29 ||
    params.apparentTempC >= 31 ||
    params.uvIndex >= 7;
  const isClearSky = params.weatherCode === 0;
  const hasActiveRain = decoded.isRain || params.precipitationMm >= 0.3;
  // Require stronger probability before raising an umbrella alert when no rain is falling
  // (especially on hot, clear, or partly-cloudy days where tropical models over-predict 40-60% chances).
  const forecastRainThresholdPct = isClearSky
    ? 80
    : isHotOrSunny
    ? 70
    : 65;
  const rainLikely =
    hasActiveRain || params.precipProbabilityPct >= forecastRainThresholdPct;

  if (decoded.isStorm) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: true,
      adviceTitle: `Storm alert in ${params.city}`,
      adviceMessage:
        'Thunderstorms in the forecast. Take a sturdy umbrella or waterproof shell, and shift outdoor walking steps indoors if lightning approaches.',
    };
  }

  if (rainLikely) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: true,
      adviceTitle: `Bring an umbrella in ${params.city}`,
      adviceMessage: `${decoded.label} with a ${params.precipProbabilityPct}% chance of precipitation (${params.temperatureC}°C). Pack an umbrella and water-resistant shoes before heading out.`,
    };
  }

  const strayShowerNote =
    params.precipProbabilityPct >= 40
      ? ` Slight ${params.precipProbabilityPct}% chance of a passing shower later.`
      : '';

  if (decoded.isSnow || params.temperatureC <= 3) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: false,
      adviceTitle: `Bundle up in ${params.city}`,
      adviceMessage: `Cold ${params.temperatureC}°C conditions (feels like ${params.apparentTempC}°C). Wear an insulated coat, gloves, and traction footwear for outdoor walks.${strayShowerNote}`,
    };
  }

  if (params.temperatureC >= 29 || params.uvIndex >= 7) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: false,
      adviceTitle: `Sun & hydration advisory for ${params.city}`,
      adviceMessage: `${params.temperatureC}°C with UV index ${params.uvIndex}. Wear sunglasses, apply SPF 30+, carry water, and schedule brisk walks during cooler hours.${strayShowerNote}`,
    };
  }

  if (params.windSpeedKmh >= 32) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: false,
      adviceTitle: `Windy conditions in ${params.city}`,
      adviceMessage: `Winds reaching ${params.windSpeedKmh} km/h (${params.temperatureC}°C). Layer up with a windbreaker if walking or commuting.${strayShowerNote}`,
    };
  }

  return {
    conditionLabel: decoded.label,
    needsUmbrella: false,
    adviceTitle: `Great walking weather in ${params.city}`,
    adviceMessage: `${decoded.label} and ${params.temperatureC}°C with low precipitation risk (${params.precipProbabilityPct}%). Ideal conditions to hit your daily walking step goal outside.`,
  };
}

async function fetchWeatherJsonWithRetry<T>(
  url: string,
  fallbackError: string,
  timeoutMs = 9000,
  maxAttempts = 2
): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timerId);
      if (!res.ok) {
        if ((res.status === 429 || res.status >= 500) && attempt < maxAttempts) {
          await new Promise((r) => window.setTimeout(r, 400 * attempt));
          continue;
        }
        throw new Error(fallbackError);
      }
      return (await res.json()) as T;
    } catch (err) {
      window.clearTimeout(timerId);
      if (attempt < maxAttempts) {
        await new Promise((r) => window.setTimeout(r, 400 * attempt));
        continue;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('You appear to be offline. Reconnect to load live weather.');
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Weather service took too long to respond. Please tap Retry.');
      }
      throw err instanceof Error ? err : new Error(fallbackError);
    }
  }
  throw new Error(fallbackError);
}

export function formatResolvedWeatherCityLabel(
  cityRaw: unknown,
  countryRaw?: unknown,
  stateRaw?: unknown
): string | null {
  const cleanPart = (val: unknown, maxLen = 60): string => {
    if (typeof val !== 'string') return '';
    const cleaned = val.replace(/\s+/g, ' ').trim();
    const lower = cleaned.toLowerCase();
    if (
      !cleaned ||
      lower === 'current location' ||
      lower === 'gps area' ||
      lower === 'current gps'
    ) {
      return '';
    }
    return cleaned.slice(0, maxLen).trim();
  };

  const city = cleanPart(cityRaw, 56);
  const state = cleanPart(stateRaw, 48);
  const country = cleanPart(countryRaw, 36);
  const primary = city || state;

  if (!primary) {
    return null;
  }

  if (country && primary.toLowerCase() === country.toLowerCase() && !city) {
    return null;
  }

  let label = '';
  if (country && primary.toLowerCase() !== country.toLowerCase()) {
    const combined = `${primary}, ${country}`;
    label = combined.length <= 80 ? combined : primary.slice(0, 80).trim();
  } else if (city) {
    label = city.slice(0, 80).trim();
  }

  return label || null;
}

export function isPlaceholderWeatherCity(city?: string | null): boolean {
  if (typeof city !== 'string') return true;
  const normalized = city.trim().toLowerCase();
  return (
    !normalized ||
    normalized === 'current location' ||
    normalized === 'gps area' ||
    normalized === 'current gps' ||
    normalized === 'detecting city...'
  );
}

const KNOWN_CITY_STATES = new Set(['singapore', 'monaco', 'gibraltar', 'vatican city']);

export function isSpecificWeatherCityLabel(city?: string | null): boolean {
  if (isPlaceholderWeatherCity(city)) return false;
  const trimmed = (city as string).trim();
  if (trimmed.includes(',')) {
    const [first, second] = trimmed.split(',').map((s) => s.trim());
    return Boolean(first && second);
  }
  return KNOWN_CITY_STATES.has(trimmed.toLowerCase());
}

export function calculateWeatherDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return Infinity;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const rKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return rKm * c;
}

const REVERSE_CITY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const reverseCityCache = new Map<string, { expiresAt: number; label: string }>();
const reverseCityInFlight = new Map<string, Promise<string | null>>();

export function clearWeatherReverseCacheForTests(): void {
  reverseCityCache.clear();
  reverseCityInFlight.clear();
}

export async function reverseGeocodeWeatherCity(
  lat: number,
  lon: number,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }

  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = reverseCityCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.label;
  }

  const pending = reverseCityInFlight.get(cacheKey);
  if (pending) {
    return pending;
  }

  const task = (async (): Promise<string | null> => {
    const controller = new AbortController();
    const timerId = globalThis.setTimeout(() => controller.abort(), 5500);
    try {
      const url = apiUrl(
        `/api/weather/reverse?lat=${encodeURIComponent(lat.toFixed(5))}&lon=${encodeURIComponent(
          lon.toFixed(5)
        )}`
      );
      const res = await fetchImpl(url, { signal: controller.signal });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        label?: unknown;
        city?: unknown;
        country?: unknown;
      };
      const candidate =
        formatResolvedWeatherCityLabel(data.city, data.country) ||
        formatResolvedWeatherCityLabel(data.label);
      const resolved = candidate && isSpecificWeatherCityLabel(candidate) ? candidate : null;
      if (!resolved) return null;
      if (reverseCityCache.size >= 100) {
        const oldestKey = reverseCityCache.keys().next().value;
        if (oldestKey) reverseCityCache.delete(oldestKey);
      }
      reverseCityCache.set(cacheKey, {
        expiresAt: Date.now() + REVERSE_CITY_CACHE_TTL_MS,
        label: resolved,
      });
      return resolved;
    } catch {
      return null;
    } finally {
      globalThis.clearTimeout(timerId);
      reverseCityInFlight.delete(cacheKey);
    }
  })();

  reverseCityInFlight.set(cacheKey, task);
  return task;
}

export async function searchWeatherCities(queryText: string): Promise<GeoCityResult[]> {
  const q = queryText.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    q
  )}&count=5&language=en&format=json`;
  const data = await fetchWeatherJsonWithRetry<{ results?: GeoCityResult[] }>(
    url,
    'Unable to search city coordinates.'
  );
  return data.results ?? [];
}

export async function fetchLiveWeatherForecast(
  lat: number,
  lon: number,
  cityLabel: string
): Promise<WeatherForecast> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
    `&hourly=precipitation_probability,uv_index&forecast_days=1&timezone=auto`;

  const json = await fetchWeatherJsonWithRetry<{
    current?: {
      time?: string;
      temperature_2m?: number;
      apparent_temperature?: number;
      precipitation?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    hourly?: {
      time?: string[];
      precipitation_probability?: number[];
      uv_index?: number[];
    };
  }>(url, 'Weather service request failed.');

  const current = json.current ?? {};
  const hourlyTimes = json.hourly?.time ?? [];
  const currentHourPrefix = typeof current.time === 'string' ? current.time.slice(0, 13) : '';
  const matchedHourIdx = currentHourPrefix
    ? hourlyTimes.findIndex((t) => typeof t === 'string' && t.startsWith(currentHourPrefix))
    : -1;
  const hourIndex = matchedHourIdx >= 0 ? matchedHourIdx : new Date().getHours();
  const precipProbabilityPct = Math.round(
    json.hourly?.precipitation_probability?.[hourIndex] ??
      (current.precipitation && current.precipitation > 0 ? 80 : 10)
  );
  const uvIndex = Math.round((json.hourly?.uv_index?.[hourIndex] ?? 2) * 10) / 10;

  const temperatureC = Math.round((current.temperature_2m ?? 18) * 10) / 10;
  const apparentTempC = Math.round((current.apparent_temperature ?? temperatureC) * 10) / 10;
  const precipitationMm = Math.round((current.precipitation ?? 0) * 10) / 10;
  const weatherCode = current.weather_code ?? 0;
  const windSpeedKmh = Math.round(current.wind_speed_10m ?? 10);

  const advice = buildWeatherAdvice({
    city: cityLabel,
    temperatureC,
    apparentTempC,
    weatherCode,
    precipitationMm,
    precipProbabilityPct,
    windSpeedKmh,
    uvIndex,
  });

  return {
    city: cityLabel,
    temperatureC,
    apparentTempC,
    weatherCode,
    conditionLabel: advice.conditionLabel,
    precipitationMm,
    precipProbabilityPct,
    windSpeedKmh,
    uvIndex,
    needsUmbrella: advice.needsUmbrella,
    adviceTitle: advice.adviceTitle,
    adviceMessage: advice.adviceMessage,
    fetchedAt: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}
