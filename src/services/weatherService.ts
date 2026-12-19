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
  const rainLikely =
    decoded.isRain ||
    params.precipitationMm > 0.2 ||
    params.precipProbabilityPct >= 40;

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

  if (decoded.isSnow || params.temperatureC <= 3) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: false,
      adviceTitle: `Bundle up in ${params.city}`,
      adviceMessage: `Cold ${params.temperatureC}°C conditions (feels like ${params.apparentTempC}°C). Wear an insulated coat, gloves, and traction footwear for outdoor walks.`,
    };
  }

  if (params.temperatureC >= 29 || params.uvIndex >= 7) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: false,
      adviceTitle: `Sun & hydration advisory for ${params.city}`,
      adviceMessage: `${params.temperatureC}°C with UV index ${params.uvIndex}. Wear sunglasses, apply SPF 30+, carry water, and schedule brisk walks during cooler hours.`,
    };
  }

  if (params.windSpeedKmh >= 32) {
    return {
      conditionLabel: decoded.label,
      needsUmbrella: false,
      adviceTitle: `Windy conditions in ${params.city}`,
      adviceMessage: `Winds reaching ${params.windSpeedKmh} km/h (${params.temperatureC}°C). Layer up with a windbreaker if walking or commuting.`,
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
      temperature_2m?: number;
      apparent_temperature?: number;
      precipitation?: number;
      weather_code?: number;
      wind_speed_10m?: number;
    };
    hourly?: {
      precipitation_probability?: number[];
      uv_index?: number[];
    };
  }>(url, 'Weather service request failed.');

  const current = json.current ?? {};
  const hourNow = new Date().getHours();
  const precipProbabilityPct = Math.round(
    json.hourly?.precipitation_probability?.[hourNow] ??
      (current.precipitation && current.precipitation > 0 ? 80 : 10)
  );
  const uvIndex = Math.round((json.hourly?.uv_index?.[hourNow] ?? 2) * 10) / 10;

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
