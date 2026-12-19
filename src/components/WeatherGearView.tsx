import { useMemo, useState } from 'react';
import {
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
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';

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
  const [selectedGearCategory, setSelectedGearCategory] = useState<
    'All' | GearCategory
  >('All');

  const isLocked = Boolean(profile.weatherLocationLocked);
  const lockedLabel = profile.lockedWeatherCity || profile.weatherCity;
  const activeDisplayCity = viewingCity || lockedLabel;
  const isCheckingOtherCity = Boolean(viewingCity && isLocked);

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = cityQuery.trim();
    if (q.length < 2) return;
    setSearchingCity(true);
    try {
      const results = await searchWeatherCities(q);
      setCityResults(results);
    } catch {
      setCityResults([]);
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

  const visibleGear =
    selectedGearCategory === 'All'
      ? PARTNER_GEAR_CATALOG
      : PARTNER_GEAR_CATALOG.filter((item) => item.category === selectedGearCategory);

  const weatherSpaces: ToolSpaceItem<WeatherToolSpace>[] = useMemo(
    () => [
      {
        id: 'location',
        title: 'City & GPS Weather',
        description: isLocked
          ? 'Your default weather stays locked to your GPS location while you check any other city.'
          : 'Search any city to check forecasts or lock your phone GPS as your default weather location.',
        statText: activeDisplayCity.split(',')[0],
        artwork: 'location',
        tone: 'sky',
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
        artwork: 'gear',
        tone: 'emerald',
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

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {!activeSpaceMeta ? (
        <>
          {/* Top Live Weather Summary Card */}
          <section className="rounded-2xl border border-[#DFD5BC] dark:border-emerald-800/75 bg-white/90 dark:bg-[#0D1F15]/86 backdrop-blur-md p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  {weather?.needsUmbrella ? (
                    <Umbrella className="w-5 h-5 text-sky-500" />
                  ) : (
                    <Sun className="w-5 h-5 text-amber-500" />
                  )}
                  <span>Weather Summary &amp; Advice</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {activeDisplayCity}
                  {isLocked && !isCheckingOtherCity ? ' (Default Locked)' : ''} ·{' '}
                  {weather ? `Updated ${weather.fetchedAt}` : 'Live Open-Meteo feed'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isCheckingOtherCity && onResetToLockedLocation && (
                  <button
                    type="button"
                    onClick={onResetToLockedLocation}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-semibold text-sky-700 dark:text-sky-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>My Locked Location</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefreshWeatherAndNotify}
                  disabled={weatherLoading}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                  />
                  <span>Notify</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenMaps}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Compass className="w-4 h-4" />
                  <span>Open 3D Maps</span>
                </button>
              </div>
            </div>

            {weatherError && (
              <div className="space-y-2">
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-2"
                >
                  <p className="leading-relaxed">{weatherError}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={onRefreshWeatherAndNotify}
                      disabled={weatherLoading}
                      className="min-h-[30px] px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry Weather</span>
                    </button>
                    <button
                      type="button"
                      onClick={onUseGpsWeather}
                      className="min-h-[30px] px-2.5 py-1 rounded-md border border-rose-500/40 hover:bg-rose-500/15 text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
                    >
                      <MapPin className="w-3 h-3" />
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
              <div className="space-y-2.5">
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
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center animate-terra-fade-in">
                <div className="md:col-span-5 flex items-baseline justify-between md:justify-start md:gap-8">
                  <div>
                    <div className="font-mono tabular-nums text-4xl font-bold text-slate-900 dark:text-slate-50">
                      {weather.temperatureC}°C
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {weather.conditionLabel} · Feels like {weather.apparentTempC}°C
                    </div>
                  </div>
                  <div className="text-right md:text-left text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 space-y-0.5">
                    <div>Rain: {weather.precipProbabilityPct}%</div>
                    <div>Wind: {weather.windSpeedKmh} km/h</div>
                    <div>UV index: {weather.uvIndex}</div>
                  </div>
                </div>

                <div
                  className={`md:col-span-7 p-3.5 rounded-xl border text-xs leading-relaxed ${
                    weather.needsUmbrella
                      ? 'border-sky-500/30 bg-sky-500/10 text-sky-900 dark:text-sky-200'
                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    {weather.needsUmbrella && <CloudRain className="w-3.5 h-3.5" />}
                    <span>{weather.adviceTitle}</span>
                  </div>
                  <p className="mt-1 opacity-90">{weather.adviceMessage}</p>
                </div>
              </div>
            )}
          </section>

          <ToolSpaceLauncherGrid
            heading="Weather Tools & Gear"
            subheading="Pick a space to check any city or see today’s gear picks"
            items={weatherSpaces}
            onSelect={openSpace}
          />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={weatherSpaces}
          parentTab="weather"
          backLabel="Back to Weather Summary"
          onBack={() => setActiveSpace(null)}
          onSelectTool={openSpace}
        >
          {activeSpace === 'location' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-sky-500" />
                    <span>City Search &amp; GPS Location</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Viewing: {activeDisplayCity}
                    {isLocked
                      ? ` · Locked default: ${lockedLabel}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isCheckingOtherCity && onResetToLockedLocation && (
                    <button
                      type="button"
                      onClick={onResetToLockedLocation}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Return to Locked Default</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onUseGpsWeather}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{isLocked ? 'Update Locked GPS' : 'Lock Phone GPS'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRefreshWeatherAndNotify}
                    disabled={weatherLoading}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh &amp; Notify</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleCitySearch(e)}
                className="space-y-2.5"
              >
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={cityQuery}
                      onChange={(e) => setCityQuery(e.target.value)}
                      placeholder="Check another city (e.g. Lagos, New York, London)..."
                      aria-label="Search weather city"
                      className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchingCity}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold shrink-0"
                  >
                    {searchingCity ? 'Searching...' : 'Find City'}
                  </button>
                </div>

                {cityResults.length > 0 && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50 dark:bg-slate-900 overflow-hidden">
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
                        }}
                        className="w-full text-left px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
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
                className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Compass className="w-4 h-4" />
                <span>Check Outdoor Route on 3D Maps</span>
              </button>
            </section>
          )}

          {activeSpace === 'gear' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <ShoppingBag className="w-4 h-4 text-emerald-500" />
                    <span>Recommended Gear Picks</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Matched dynamically to today&apos;s weather, steps, sensors, and screen exposure.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {GEAR_FILTER_TABS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedGearCategory(cat)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                        selectedGearCategory === cat
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {visibleGear.map((item) => {
                  const liveMatch = item.matchReason({ weather, sensors, telemetry });
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                        liveMatch
                          ? 'border-emerald-500/45 bg-emerald-500/8 dark:bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                            {item.category}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {item.priceRange}
                          </span>
                        </div>
                        <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.subtitle}
                        </p>
                        {liveMatch ? (
                          <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 pt-0.5">
                            <Sparkles className="w-3 h-3 shrink-0" />
                            <span>Matched: {liveMatch}</span>
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                            {item.whyRecommended}
                          </p>
                        )}
                      </div>

                      <a
                        href={item.partnerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 inline-flex items-center justify-between gap-2 transition-colors"
                      >
                        <span>{item.partnerLabel}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      </a>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </ToolSpaceShell>
      )}
    </div>
  );
}
