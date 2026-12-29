import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CloudRain,
  Compass,
  ExternalLink,
  MapPin,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Umbrella,
} from 'lucide-react';
import {
  GearCategory,
  PARTNER_GEAR_CATALOG,
} from '../lib/monetization';
import { TOOL_IMAGES } from '../lib/toolImages';
import {
  buildOpenMapsStoreUrl,
  formatDistanceLabel,
  lookupNearbyGearStores,
  NearbyStoreMatch,
  resolveCountryOnlineLink,
} from '../services/nearbyGearService';
import { GeoCityResult, searchWeatherCities } from '../services/weatherService';
import {
  HealthAdvisorTelemetry,
  SensorLiveMetrics,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';
import { GuidedSettingsHelp, inferHelpTopicFromMessage } from './GuidedSettingsHelp';
import { WeatherForecastSkeleton } from './LoadingSkeletons';
import { SageLoadingMotion } from './SageLoadingMotion';

export type WeatherToolSpace = 'location' | 'gear';

interface WeatherGearViewProps {
  profile: WellnessProfile;
  viewingCity?: string | null;
  weather: WeatherForecast | null;
  weatherLoading: boolean;
  weatherError: string | null;
  sensors: SensorLiveMetrics;
  telemetry: HealthAdvisorTelemetry;
  onSelectWeatherCity: (city: string, lat: number, lon: number) => void;
  onResetToLockedLocation?: () => void;
  onUseGpsWeather: () => void;
  onRefreshWeatherAndNotify: () => void;
  onOpenMaps: () => void;
}

interface WeatherSpaceMeta {
  id: WeatherToolSpace;
  title: string;
  description: string;
  statText: string;
}

const GEAR_FILTER_TABS: ('All' | GearCategory)[] = [
  'All',
  'Weather',
  'Sensors & Fitness',
  'Screen & Recovery',
];

export function WeatherGearView({
  profile,
  viewingCity = null,
  weather,
  weatherLoading,
  weatherError,
  sensors,
  telemetry,
  onSelectWeatherCity,
  onResetToLockedLocation,
  onUseGpsWeather,
  onRefreshWeatherAndNotify,
  onOpenMaps,
}: WeatherGearViewProps) {
  const [activeSpace, setActiveSpace] = useState<WeatherToolSpace | null>(null);
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeoCityResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [citySearchNotice, setCitySearchNotice] = useState<string | null>(null);
  const [selectedGearCategory, setSelectedGearCategory] = useState<
    'All' | GearCategory
  >('All');
  const [nearbyStores, setNearbyStores] = useState<Record<string, NearbyStoreMatch>>({});
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbySource, setNearbySource] = useState<'idle' | 'osm' | 'unavailable'>('idle');

  const isLocked = Boolean(profile.weatherLocationLocked);
  const rawLockedLabel = profile.lockedWeatherCity || profile.weatherCity;
  const lockedLabel =
    rawLockedLabel &&
    rawLockedLabel.trim().toLowerCase() !== 'current location' &&
    rawLockedLabel.trim().toLowerCase() !== 'gps area'
      ? rawLockedLabel
      : 'Detecting city...';
  const activeDisplayCity = viewingCity || lockedLabel;
  const isCheckingOtherCity = Boolean(viewingCity && isLocked);
  const storeSearchCity = isCheckingOtherCity ? lockedLabel : activeDisplayCity;

  const activeLat =
    typeof profile.weatherLat === 'number' && profile.weatherLat !== 0
      ? profile.weatherLat
      : typeof profile.lockedWeatherLat === 'number'
      ? profile.lockedWeatherLat
      : 0;
  const activeLon =
    typeof profile.weatherLon === 'number' && profile.weatherLon !== 0
      ? profile.weatherLon
      : typeof profile.lockedWeatherLon === 'number'
      ? profile.lockedWeatherLon
      : 0;
  const hasCoords =
    Number.isFinite(activeLat) &&
    Number.isFinite(activeLon) &&
    (activeLat !== 0 || activeLon !== 0);

  useEffect(() => {
    if (activeSpace !== 'gear' || !hasCoords) return;
    let cancelled = false;
    setNearbyLoading(true);
    void lookupNearbyGearStores({
      lat: activeLat,
      lon: activeLon,
      gearSpecs: PARTNER_GEAR_CATALOG.map((item) => ({
        id: item.id,
        osmShopTags: item.osmShopTags,
      })),
    }).then((result) => {
      if (cancelled) return;
      setNearbyStores(result.matches);
      setNearbySource(result.source);
      setNearbyLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSpace, hasCoords, activeLat, activeLon]);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = cityQuery.trim();
    if (q.length < 2) {
      setCityResults([]);
      setCitySearchNotice('Enter at least 2 characters to search for a city.');
      return;
    }
    setCitySearchNotice(null);
    setSearchingCity(true);
    try {
      const results = await searchWeatherCities(q);
      setCityResults(results);
      if (results.length === 0) {
        setCitySearchNotice(`No cities found matching "${q}". Try another city name.`);
      }
    } catch {
      setCityResults([]);
      setCitySearchNotice('Could not look up cities right now. Check your connection and try again.');
    } finally {
      setSearchingCity(false);
    }
  };

  const matchedGearCount = useMemo(
    () =>
      PARTNER_GEAR_CATALOG.filter((item) =>
        Boolean(item.matchReason({ weather, sensors, telemetry }))
      ).length,
    [weather, sensors, telemetry]
  );

  const visibleGear = useMemo(() => {
    const filtered =
      selectedGearCategory === 'All'
        ? PARTNER_GEAR_CATALOG
        : PARTNER_GEAR_CATALOG.filter((item) => item.category === selectedGearCategory);

    return [...filtered].sort((a, b) => {
      const distA = nearbyStores[a.id]?.distanceKm;
      const distB = nearbyStores[b.id]?.distanceKm;
      const hasA = typeof distA === 'number';
      const hasB = typeof distB === 'number';
      if (hasA && hasB && distA !== distB) return distA - distB;
      if (hasA !== hasB) return hasA ? -1 : 1;
      const matchA = a.matchReason({ weather, sensors, telemetry }) ? 1 : 0;
      const matchB = b.matchReason({ weather, sensors, telemetry }) ? 1 : 0;
      return matchB - matchA;
    });
  }, [selectedGearCategory, nearbyStores, weather, sensors, telemetry]);

  const weatherSpaces: WeatherSpaceMeta[] = useMemo(
    () => [
      {
        id: 'location',
        title: 'City & GPS Weather',
        description: isLocked
          ? 'Your default weather stays locked to your GPS location while you check any other city.'
          : 'Search any city to check forecasts or lock your phone GPS as your default weather location.',
        statText: activeDisplayCity.split(',')[0],
      },
      {
        id: 'gear',
        title: 'Weather & Activity Gear',
        description:
          'See outdoor and recovery gear picked around today’s rain, UV, and movement.',
        statText:
          matchedGearCount > 0
            ? `${matchedGearCount} matched`
            : `${PARTNER_GEAR_CATALOG.length} picks`,
      },
    ],
    [activeDisplayCity, isLocked, matchedGearCount]
  );

  const activeSpaceMeta = useMemo(
    () => weatherSpaces.find((item) => item.id === activeSpace) ?? null,
    [weatherSpaces, activeSpace]
  );

  const openSpace = (space: WeatherToolSpace) => {
    setActiveSpace(space);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSpaceIcon = (id: WeatherToolSpace) =>
    id === 'location' ? (
      <MapPin className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
    ) : (
      <ShoppingBag className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
    );

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-terra-fade-in">
      {!activeSpaceMeta ? (
        <>
          {/* Top Live Weather Summary */}
          <section
            aria-label="Live weather summary and advice"
            className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
              <div className="min-w-0">
                <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2">
                  {weather?.needsUmbrella ? (
                    <Umbrella className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
                  ) : (
                    <Sun className="w-5 h-5 text-[#7E622B] dark:text-[#DBC189] shrink-0" aria-hidden="true" />
                  )}
                  <span>Weather Summary &amp; Advice</span>
                </h2>
                <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  {activeDisplayCity}
                  {isLocked && !isCheckingOtherCity ? ' · Default Locked' : ''}
                  {isCheckingOtherCity ? ` · Locked default: ${lockedLabel}` : ''} ·{' '}
                  {weather ? `Updated ${weather.fetchedAt}` : 'Live Open-Meteo feed'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isCheckingOtherCity && onResetToLockedLocation && (
                  <button
                    type="button"
                    onClick={onResetToLockedLocation}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#78977B]/55 bg-[#E6EFE6] dark:bg-[#1E3125] hover:bg-[#ECEAE0] dark:hover:bg-[#243B2D] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>My Locked Location</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefreshWeatherAndNotify}
                  disabled={weatherLoading}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-50 text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Notify</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenMaps}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Compass className="w-4 h-4" aria-hidden="true" />
                  <span>Open 3D Maps</span>
                </button>
              </div>
            </div>

            {weatherError && (
              <div className="space-y-2.5">
                <div
                  role="alert"
                  className="rounded-2xl border border-[#B87B7B]/55 bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-3 text-xs text-[#8F3F3F] dark:text-[#E2A9A9] space-y-2.5"
                >
                  <p className="leading-relaxed">{weatherError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onRefreshWeatherAndNotify}
                      disabled={weatherLoading}
                      className="min-h-[44px] px-4 py-2 rounded-full bg-[#8F3F3F] hover:bg-[#7A3535] disabled:opacity-50 text-[#F6F5EF] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry Weather</span>
                    </button>
                    <button
                      type="button"
                      onClick={onUseGpsWeather}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#B87B7B]/55 hover:bg-[#F4E8E8] dark:hover:bg-[#2D1F1F] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Use GPS</span>
                    </button>
                  </div>
                </div>
                {inferHelpTopicFromMessage(weatherError) === 'location' && (
                  <GuidedSettingsHelp
                    topic="location"
                    compact
                    defaultOpen
                    onActionClick={onUseGpsWeather}
                    actionLabel="Retry GPS"
                  />
                )}
              </div>
            )}

            {weatherLoading && !weather && (
              <div className="space-y-3">
                <SageLoadingMotion
                  variant="inline"
                  message="Loading your local forecast & gear notes..."
                />
                <WeatherForecastSkeleton />
              </div>
            )}

            {weatherLoading && weather && (
              <SageLoadingMotion
                variant="inline"
                message="Refreshing your local forecast..."
                className="py-1"
              />
            )}

            {weather && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center animate-terra-fade-in">
                <div className="md:col-span-5 flex items-baseline justify-between md:justify-start md:gap-8">
                  <div>
                    <div className="font-mono tabular-nums text-4xl sm:text-[2.75rem] font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] leading-none">
                      {weather.temperatureC}°C
                    </div>
                    <div className="mt-1.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      {weather.conditionLabel} · Feels like {weather.apparentTempC}°C
                    </div>
                  </div>
                  <div className="text-right md:text-left text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] space-y-1">
                    <div>Rain: {weather.precipProbabilityPct}%</div>
                    <div>Wind: {weather.windSpeedKmh} km/h</div>
                    <div>UV index: {weather.uvIndex}</div>
                  </div>
                </div>

                <div
                  className={`md:col-span-7 p-4 rounded-2xl border text-xs leading-relaxed ${
                    weather.needsUmbrella
                      ? 'border-[#B6985A]/55 bg-[#F6F5EF] dark:bg-[#0D1611]'
                      : 'border-[#78977B]/55 bg-[#F6F5EF] dark:bg-[#0D1611]'
                  }`}
                >
                  <div
                    className={`font-semibold flex items-center gap-1.5 ${
                      weather.needsUmbrella
                        ? 'text-[#7E622B] dark:text-[#DBC189]'
                        : 'text-[#284B38] dark:text-[#A8C2AA]'
                    }`}
                  >
                    {weather.needsUmbrella && <CloudRain className="w-3.5 h-3.5" aria-hidden="true" />}
                    <span>{weather.adviceTitle}</span>
                  </div>
                  <p className="mt-1 text-[#525F54] dark:text-[#A9B7AA]">
                    {weather.adviceMessage}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Native POI Weather & Gear Directory */}
          <section aria-label="Weather tools and gear" className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                Weather Tools &amp; Gear
              </h3>
              <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                Check any city or review gear matched to today&apos;s forecast
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {weatherSpaces.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openSpace(item.id)}
                  className="group min-h-[120px] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] dark:hover:border-[#78977B] p-5 text-left flex flex-col justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        {renderSpaceIcon(item.id)}
                      </span>
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          {item.title}
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] shrink-0 transition-colors" aria-hidden="true" />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] border-t border-[#DEDCCF]/70 dark:border-[#24352B] pt-3">
                    <span className="truncate">{item.statText}</span>
                    <span className="text-[#525F54] dark:text-[#A9B7AA] font-sans">
                      Open
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </>
      ) : (
        <div className="space-y-5 animate-terra-fade-in">
          {/* Native POI Sub-Space Header & Tab Strip */}
          <div className="border-b border-[#DEDCCF] dark:border-[#24352B] pb-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveSpace(null)}
                  aria-label="Back to Weather Summary"
                  title="Back to Weather Summary"
                  className="min-h-[44px] px-3 py-1.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <ArrowLeft className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
                  <img
                    src={TOOL_IMAGES.weather.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-md object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                  />
                </button>

                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                    {renderSpaceIcon(activeSpaceMeta.id)}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] truncate">
                      {activeSpaceMeta.title}
                    </h2>
                    <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                      {activeSpaceMeta.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="font-mono tabular-nums text-xs sm:text-sm font-medium text-[#284B38] dark:text-[#A8C2AA] shrink-0">
                {activeSpaceMeta.statText}
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pt-1">
              {weatherSpaces.map((item) => {
                const isCurrent = item.id === activeSpaceMeta.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSpace(item.id)}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`min-h-[44px] px-3 inline-flex items-center text-xs whitespace-nowrap shrink-0 border-b-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-xs ${
                      isCurrent
                        ? 'border-[#284B38] dark:border-[#91AD94] text-[#284B38] dark:text-[#F2F0E8] font-semibold'
                        : 'border-transparent text-[#525F54] dark:text-[#A9B7AA] hover:text-[#284B38] dark:hover:text-[#F2F0E8] font-medium'
                    }`}
                  >
                    {item.title}
                  </button>
                );
              })}
            </div>
          </div>

          {activeSpace === 'location' && (
            <section
              aria-label="City search and GPS location"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div className="min-w-0">
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    City Search &amp; GPS Location
                  </h3>
                  <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Viewing: <span className="font-medium text-[#343B35] dark:text-[#F2F0E8]">{activeDisplayCity}</span>
                    {isCheckingOtherCity
                      ? ` · Locked default: ${lockedLabel}`
                      : isLocked
                      ? ' · Locked GPS city'
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isCheckingOtherCity && onResetToLockedLocation && (
                    <button
                      type="button"
                      onClick={onResetToLockedLocation}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#78977B]/55 bg-[#E6EFE6] dark:bg-[#1E3125] hover:bg-[#ECEAE0] dark:hover:bg-[#243B2D] text-[#284B38] dark:text-[#A8C2AA] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Return to Locked Default</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onUseGpsWeather}
                    className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isLocked ? 'Update Locked GPS' : 'Lock Phone GPS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRefreshWeatherAndNotify}
                    disabled={weatherLoading}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-50 text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Refresh &amp; Notify</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCitySearch(e)}
                className="space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-[#525F54] dark:text-[#A9B7AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      type="text"
                      value={cityQuery}
                      onChange={(e) => {
                        setCityQuery(e.target.value);
                        if (citySearchNotice) setCitySearchNotice(null);
                      }}
                      placeholder="Check another city (e.g. Lagos, New York, London)..."
                      aria-label="Search weather city"
                      className="w-full min-h-[44px] pl-9 pr-4 py-2 text-xs rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchingCity}
                    className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-50 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    {searchingCity ? 'Searching...' : 'Find City'}
                  </button>
                </div>

                {citySearchNotice && (
                  <p role="status" className="text-xs text-[#7E622B] dark:text-[#DBC189] px-1">
                    {citySearchNotice}
                  </p>
                )}

                {cityResults.length > 0 && (
                  <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] divide-y divide-[#DEDCCF] dark:divide-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] overflow-hidden">
                    {cityResults.map((c, idx) => (
                      <button
                        key={`${c.name}-${idx}`}
                        type="button"
                        onClick={() => {
                          onSelectWeatherCity(
                            `${c.name}, ${c.country}`,
                            c.latitude,
                            c.longitude
                          );
                          setCityResults([]);
                          setCityQuery('');
                          setCitySearchNotice(null);
                        }}
                        className="w-full min-h-[44px] text-left px-4 py-2.5 text-xs text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        {c.name}
                        {c.admin1 ? `, ${c.admin1}` : ''} · {c.country}
                      </button>
                    ))}
                  </div>
                )}
              </form>

              <button
                type="button"
                onClick={onOpenMaps}
                className="w-full min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#284B38] dark:text-[#A8C2AA] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <Compass className="w-4 h-4" aria-hidden="true" />
                <span>Check Outdoor Route on 3D Maps</span>
              </button>
            </section>
          )}

          {activeSpace === 'gear' && (
            <section
              aria-label="Recommended weather and activity gear"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div>
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    Recommended Gear Picks
                  </h3>
                  <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    {hasCoords && nearbyLoading
                      ? `Checking nearby matching stores around ${storeSearchCity}...`
                      : hasCoords && nearbySource === 'osm' && Object.keys(nearbyStores).length > 0
                      ? `Ordered by nearest likely shop category around ${storeSearchCity} (OpenStreetMap). Live store stock, local prices, and delivery times are not verified.`
                      : hasCoords && nearbySource === 'unavailable'
                      ? `Matched to today’s weather, steps, sensors, and screen exposure. Nearby store lookup is temporarily unavailable.`
                      : 'Matched to today’s weather, steps, sensors, and screen exposure. Enable GPS or pick a city to check nearby store categories.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter gear by category">
                  {GEAR_FILTER_TABS.map((cat) => {
                    const active = selectedGearCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedGearCategory(cat)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-full text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                          active
                            ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                            : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleGear.map((item) => {
                  const liveMatch = item.matchReason({ weather, sensors, telemetry });
                  const nearby = nearbyStores[item.id];
                  const onlineLink = resolveCountryOnlineLink(
                    storeSearchCity,
                    item.searchQuery,
                    item.partnerUrl
                  );
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border overflow-hidden flex flex-col justify-between ${
                        liveMatch
                          ? 'border-[#78977B]/75 bg-[#E6EFE6]/55 dark:bg-[#1E3125]/55'
                          : 'border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611]'
                      }`}
                    >
                      <div>
                        {item.imageSrc && (
                          <div className="aspect-[4/3] w-full overflow-hidden bg-[#ECEAE0] dark:bg-[#16241C] border-b border-[#DEDCCF]/80 dark:border-[#24352B]">
                            <img
                              src={item.imageSrc}
                              alt={item.title}
                              loading="lazy"
                              className="w-full h-full object-cover object-center"
                            />
                          </div>
                        )}
                        <div className="p-4 sm:p-5 space-y-2">
                          <div className="flex items-start justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                              {item.category}
                            </span>
                            <span className="font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                              {item.priceRange}
                            </span>
                          </div>
                          <h4 className="font-[family-name:var(--font-botanical)] text-base font-medium text-[#343B35] dark:text-[#F2F0E8]">
                            {item.title}
                          </h4>
                          <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            {item.subtitle}
                          </p>
                          {liveMatch ? (
                            <div className="text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] flex items-start gap-1.5 pt-1">
                              <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>Matched: {liveMatch}</span>
                            </div>
                          ) : (
                            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                              {item.whyRecommended}
                            </p>
                          )}
                          <div className="pt-2 border-t border-[#DEDCCF]/70 dark:border-[#24352B] text-[11px] text-[#525F54] dark:text-[#A9B7AA] flex items-start gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#78977B]" aria-hidden="true" />
                            <span>
                              {nearby ? (
                                <>
                                  Nearest likely shop: <strong className="text-[#343B35] dark:text-[#E5EBE3]">{nearby.shopName}</strong> ({nearby.shopType}) · <span className="font-mono tabular-nums">{formatDistanceLabel(nearby.distanceKm)}</span>
                                </>
                              ) : item.storeHint ? (
                                <>Likely found at: {item.storeHint}</>
                              ) : (
                                <>Available online or at local specialty stores</>
                              )}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 sm:px-5 sm:pb-5 flex flex-wrap items-center gap-2">
                        {nearby && (
                          <a
                            href={buildOpenMapsStoreUrl(nearby)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[40px] px-3.5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Find near me</span>
                          </a>
                        )}
                        <a
                          href={onlineLink.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] flex-1 px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          <span>{onlineLink.label}</span>
                          <ExternalLink className="w-3.5 h-3.5 text-[#525F54] dark:text-[#A9B7AA]" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
