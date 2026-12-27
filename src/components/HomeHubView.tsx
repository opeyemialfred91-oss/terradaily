import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Droplets, Plus, X } from 'lucide-react';
import { formatFluidVolumeDisplay } from '../lib/fluidVolumeUnits';
import { formatDateShort } from '../lib/formatters';
import { buildStatusTickerQueue, StatusTickerTarget } from '../lib/statusTicker';
import { TOOL_IMAGES } from '../lib/toolImages';
import {
  CalorieGoalMode,
  CalorieLog,
  NavTab,
  WeatherForecast,
} from '../types/telemetry';
import {
  CalorieEnergyVessel,
  formatNetCaloriesValue,
  resolveCalorieEnergyState,
} from './CalorieEnergyVessel';
import {
  HydrationFluidComposition,
  HydrationVessel,
} from './HydrationVessel';

export interface ToolDirectoryEntry {
  id: Exclude<NavTab, 'home'>;
  title: string;
  subtitle: string;
}

export const ALL_TOOL_METADATA: ToolDirectoryEntry[] = [
  {
    id: 'health',
    title: 'Health & Body',
    subtitle: 'Steps, Sage advisor, meals, hydration & vitals',
  },
  {
    id: 'maps',
    title: '3D Maps',
    subtitle: 'Explore the globe and follow step-by-step routes',
  },
  {
    id: 'apps',
    title: '24h Apps',
    subtitle: 'Screen time, mobile & Wi-Fi data usage',
  },
  {
    id: 'planner',
    title: 'Plans & Goals',
    subtitle: 'Daily schedule, alarms & long-term goals',
  },
  {
    id: 'weather',
    title: 'Weather & Gear',
    subtitle: 'Live local forecast, rain alerts & outdoor gear picks',
  },
  {
    id: 'friends',
    title: 'Friends',
    subtitle: 'Accountability partners & shared milestones',
  },
  {
    id: 'weekly',
    title: 'Weekly Report',
    subtitle: '7-day steps, energy & screen-balance trends',
  },
  {
    id: 'permissions',
    title: 'Permissions & Sync',
    subtitle: 'Device sensors, usage access & notification permissions',
  },
  {
    id: 'sync',
    title: 'Cloud & Plus',
    subtitle: 'Encrypted backup, device sync & partner perks',
  },
  {
    id: 'settings',
    title: 'Settings',
    subtitle: 'Profile, daily targets, theme & account access',
  },
  {
    id: 'guide',
    title: 'App Guide',
    subtitle: 'About Terra Daily & how every tool works',
  },
  {
    id: 'sage',
    title: 'Ask Sage',
    subtitle: 'Personal wellness companion & guidance',
  },
];

// Keep Ask Sage listed cleanly in the directory alongside all Home features
export const TOOL_DIRECTORY: ToolDirectoryEntry[] = ALL_TOOL_METADATA.filter(
  (item) => item.id !== 'weekly' && item.id !== 'permissions'
);

const WORKSPACE_GROUPS: {
  heading: string;
  ids: Exclude<NavTab, 'home'>[];
}[] = [
  {
    heading: 'Daily wellness',
    ids: ['health', 'planner', 'weather', 'sage'],
  },
  {
    heading: 'Explore & balance',
    ids: ['maps', 'apps', 'friends'],
  },
  {
    heading: 'Account & guide',
    ids: ['sync', 'settings', 'guide'],
  },
];

const QUICK_WATER_AMOUNTS = [250, 500] as const;

export type QuickWaterSyncStatus = 'pending' | 'saved_local' | 'synced' | 'failed';

export interface QuickWaterResult {
  status: QuickWaterSyncStatus;
  message: string;
}

interface HomeHubViewProps {
  greetingHeadline?: string;
  callName?: string;
  selectedDate: string;
  todayKey: string;
  waterIntakeMl: number;
  waterGoalMl: number;
  waterLogCount: number;
  hydrationStatusLabel?: string;
  hydrationStatus?: 'too_small' | 'optimal' | 'too_much' | null;
  hydrationRangeMinL?: number;
  hydrationRangeMaxL?: number;
  effectiveHydrationL?: number;
  fluidComposition?: HydrationFluidComposition | null;
  profileGender?: string | null;
  hasBodyMeasurements?: boolean;
  caloriesLoggedKcal: number;
  caloriesBurntKcal: number;
  bmrKcal?: number;
  calorieGoalMode?: CalorieGoalMode;
  mealLogCount: number;
  recentMeals?: CalorieLog[];
  steps?: number;
  stepGoal?: number;
  distanceKm?: number;
  weather?: WeatherForecast | null;
  bannerSlot?: ReactNode;
  onLogWater: () => void;
  onQuickAddWater?: (amountMl: number) => void | Promise<QuickWaterResult>;
  onLogMeal: () => void;
  onOpenMealHistory?: (editLogId?: string) => void;
  onOpenBodyMeasurement?: () => void;
  onOpenTool: (tab: NavTab) => void;
}

export function HomeHubView({
  greetingHeadline,
  callName = 'friend',
  selectedDate,
  todayKey,
  waterIntakeMl,
  waterGoalMl,
  waterLogCount,
  hydrationStatusLabel,
  hydrationStatus = null,
  hydrationRangeMinL,
  hydrationRangeMaxL,
  effectiveHydrationL,
  fluidComposition = null,
  profileGender,
  hasBodyMeasurements = true,
  caloriesLoggedKcal,
  caloriesBurntKcal,
  bmrKcal = 0,
  calorieGoalMode = '',
  mealLogCount,
  recentMeals = [],
  steps = 0,
  stepGoal = 10000,
  distanceKm = 0,
  weather = null,
  bannerSlot,
  onLogWater,
  onQuickAddWater,
  onLogMeal,
  onOpenMealHistory,
  onOpenBodyMeasurement,
  onOpenTool,
}: HomeHubViewProps) {
  const [quickWaterNotice, setQuickWaterNotice] = useState<QuickWaterResult | null>(null);
  const quickWaterSeqRef = useRef(0);
  const [weatherDismissed, setWeatherDismissed] = useState(false);
  const [tickerIndex, setTickerIndex] = useState(0);
  const [tickerFading, setTickerFading] = useState(false);
  const tickerSwapTimerRef = useRef<number | null>(null);
  const [mealPhotoFailed, setMealPhotoFailed] = useState(false);

  useEffect(() => {
    if (!quickWaterNotice) return;
    const delayMs = quickWaterNotice.status === 'synced' ? 3200 : 6000;
    const timer = window.setTimeout(() => setQuickWaterNotice(null), delayMs);
    return () => window.clearTimeout(timer);
  }, [quickWaterNotice]);

  const safeWaterGoalMl = waterGoalMl > 0 ? waterGoalMl : 2500;
  const safeWaterIntakeMl = Math.max(0, waterIntakeMl);
  const waterRatio = Math.min(1, safeWaterIntakeMl / safeWaterGoalMl);
  const waterPct = Math.min(
    100,
    Math.max(0, Math.round((safeWaterIntakeMl / safeWaterGoalMl) * 100))
  );
  const waterRemainingL = Math.max(
    0,
    (safeWaterGoalMl - safeWaterIntakeMl) / 1000
  ).toFixed(2);
  const waterConsumedL = (safeWaterIntakeMl / 1000).toFixed(2);
  const waterGoalL = (safeWaterGoalMl / 1000).toFixed(2);
  const showEffectiveNote =
    typeof effectiveHydrationL === 'number' &&
    Number.isFinite(effectiveHydrationL) &&
    safeWaterIntakeMl > 0 &&
    Math.abs(effectiveHydrationL - safeWaterIntakeMl / 1000) >= 0.05;

  const safeStepGoal = stepGoal > 0 ? stepGoal : 10000;
  const safeSteps = Math.max(0, steps);
  const stepRatio = Math.min(1, safeSteps / safeStepGoal);
  const stepPct = Math.round((safeSteps / safeStepGoal) * 100);
  const stepsRemaining = Math.max(0, safeStepGoal - safeSteps);

  const isToday = selectedDate === todayKey;
  const dateDisplay = isToday
    ? `Today · ${formatDateShort(selectedDate)}`
    : formatDateShort(selectedDate);

  const hasTrackerRange =
    typeof hydrationRangeMinL === 'number' &&
    typeof hydrationRangeMaxL === 'number' &&
    hydrationRangeMaxL > 0;

  const waterStatusBase =
    safeWaterIntakeMl === 0
      ? 'Start with a fresh glass'
      : hydrationStatusLabel && hasTrackerRange
      ? `${hydrationStatusLabel} · ${hydrationRangeMinL.toFixed(2)}–${hydrationRangeMaxL.toFixed(2)} L`
      : safeWaterIntakeMl >= safeWaterGoalMl
      ? 'Daily hydration goal reached'
      : `${waterRemainingL} L left to reach ${waterGoalL} L`;

  const waterStatusText = showEffectiveNote
    ? `${waterStatusBase} · ${effectiveHydrationL!.toFixed(2)} L effective`
    : waterStatusBase;

  const mealCountLabel =
    mealLogCount === 0
      ? 'No meals yet'
      : mealLogCount === 1
      ? '1 meal logged'
      : `${mealLogCount} meals logged`;

  const safeIntakeKcal = Math.max(0, Math.round(caloriesLoggedKcal));
  const safeActiveBurnKcal = Math.max(0, Math.round(caloriesBurntKcal));
  const safeBmrKcal = Math.max(0, Math.round(bmrKcal));
  const totalBurntKcal = safeBmrKcal + safeActiveBurnKcal;
  const hasCalorieEnergyData = safeIntakeKcal > 0 || totalBurntKcal > 0;
  const netCaloriesKcal = safeIntakeKcal - totalBurntKcal;
  const netCaloriesDisplay = formatNetCaloriesValue(netCaloriesKcal);
  const calorieEnergyState = resolveCalorieEnergyState(
    netCaloriesKcal,
    hasCalorieEnergyData,
    calorieGoalMode
  );

  const weatherText = weather
    ? `${Math.round(weather.temperatureC)}°C ${weather.conditionLabel}${
        weather.city ? ` in ${weather.city}` : ''
      }`
    : null;

  const tickerQueue = useMemo(
    () =>
      isToday
        ? buildStatusTickerQueue({
            weatherText,
            callName,
            hasBodyMeasurements,
            calorieBand: calorieEnergyState.band,
            calorieGoalMode,
            hydrationStatus,
          })
        : [],
    [
      isToday,
      weatherText,
      callName,
      hasBodyMeasurements,
      calorieEnergyState.band,
      calorieGoalMode,
      hydrationStatus,
    ]
  );

  const tickerSignature = useMemo(
    () => tickerQueue.map((item) => item.id).join('|'),
    [tickerQueue]
  );

  useEffect(() => {
    setTickerIndex(0);
    setTickerFading(false);
  }, [tickerSignature]);

  const tickerCount = tickerQueue.length;
  const activeTickerItem =
    tickerCount > 0 ? tickerQueue[tickerIndex % tickerCount] : null;
  const activeTickerId = activeTickerItem?.id ?? '';
  const activeTickerDurationMs = activeTickerItem?.durationMs ?? 0;

  useEffect(() => {
    if (
      weatherDismissed ||
      tickerCount <= 1 ||
      !activeTickerId ||
      activeTickerDurationMs <= 0
    ) {
      return;
    }
    const holdTimer = window.setTimeout(() => {
      setTickerFading(true);
      tickerSwapTimerRef.current = window.setTimeout(() => {
        setTickerIndex((prev) => (prev + 1) % tickerCount);
        setTickerFading(false);
        tickerSwapTimerRef.current = null;
      }, 500);
    }, activeTickerDurationMs);
    return () => {
      window.clearTimeout(holdTimer);
      if (tickerSwapTimerRef.current !== null) {
        window.clearTimeout(tickerSwapTimerRef.current);
        tickerSwapTimerRef.current = null;
      }
    };
  }, [
    weatherDismissed,
    tickerCount,
    activeTickerId,
    activeTickerDurationMs,
    tickerIndex,
  ]);

  const handleTickerClick = (target: StatusTickerTarget) => {
    if (target === 'weather') {
      onOpenTool('weather');
      return;
    }
    if (target === 'body') {
      if (onOpenBodyMeasurement) {
        onOpenBodyMeasurement();
        return;
      }
      onOpenTool('health');
      return;
    }
    if (target === 'hydration') {
      onLogWater();
      return;
    }
    if (target === 'meal') {
      onLogMeal();
      return;
    }
    onOpenTool('health');
  };

  const handleOpenHistory = (editLogId?: string) => {
    if (onOpenMealHistory) {
      onOpenMealHistory(editLogId);
      return;
    }
    onLogMeal();
  };

  const handleQuickWater = (amountMl: number) => {
    if (!onQuickAddWater) {
      onLogWater();
      return;
    }
    const seq = (quickWaterSeqRef.current += 1);
    const maybeResult = onQuickAddWater(amountMl);
    const volLabel = formatFluidVolumeDisplay(amountMl, 'cl');
    if (maybeResult && typeof (maybeResult as Promise<QuickWaterResult>).then === 'function') {
      setQuickWaterNotice({
        status: 'pending',
        message: `Added ${volLabel} locally — syncing…`,
      });
      void (maybeResult as Promise<QuickWaterResult>).then((result) => {
        if (quickWaterSeqRef.current !== seq) return;
        setQuickWaterNotice(result);
      });
      return;
    }
    setQuickWaterNotice({
      status: 'saved_local',
      message: `Saved ${volLabel} locally${isToday ? ' today' : ` for ${formatDateShort(selectedDate)}`}.`,
    });
  };

  return (
    <div className="pt-2 sm:pt-4 pb-6 space-y-10 sm:space-y-14">
      {/* A. Welcome Experience & Primary Daily Actions */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
            <span className="font-sans font-medium tabular-nums">
              {dateDisplay}
            </span>

            {activeTickerItem && !weatherDismissed && isToday && (
              <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                <span aria-hidden="true" className="text-[#C8C5B8] dark:text-[#354C3E] shrink-0">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => handleTickerClick(activeTickerItem.target)}
                  aria-live="polite"
                  className={`min-h-[44px] -my-2 inline-flex items-center text-left font-sans hover:text-[#284B38] dark:hover:text-[#E5EBE3] transition-[opacity,transform,color] duration-500 ease-in-out motion-reduce:transition-none motion-reduce:transform-none leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-xs ${
                    tickerFading
                      ? 'opacity-0 -translate-y-0.5'
                      : 'opacity-100 translate-y-0'
                  }`}
                >
                  {activeTickerItem.text}
                </button>
                <button
                  type="button"
                  onClick={() => setWeatherDismissed(true)}
                  aria-label="Dismiss status announcement"
                  className="min-h-[44px] min-w-[44px] -my-2 -mr-2 inline-flex items-center justify-center shrink-0 text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] transition-colors rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </span>
            )}
          </div>

          {(() => {
            const headlineText = greetingHeadline || 'A calm check-in for your day';
            const nameMatch = headlineText.match(/,\s*(.+?)[!?]?$/);
            const nameLength = nameMatch ? nameMatch[1].trim().length : 0;
            const totalLen = headlineText.length;
            const shouldFitSingleLine = nameLength > 0 && nameLength <= 14;
            const headlineSizeClass = !shouldFitSingleLine
              ? 'text-[clamp(2rem,4.2vw,3.15rem)] tracking-[-0.025em] text-balance'
              : totalLen <= 23
                ? 'whitespace-nowrap text-[clamp(1.55rem,7.2vw,3.15rem)] sm:text-[clamp(2.2rem,4.2vw,3.15rem)] lg:text-[clamp(2.2rem,3.8vw,3.1rem)] tracking-[-0.03em]'
                : totalLen <= 27
                  ? 'whitespace-nowrap text-[clamp(1.3rem,5.9vw,2.75rem)] sm:text-[clamp(2rem,4vw,2.75rem)] lg:text-[clamp(2rem,3.4vw,2.75rem)] tracking-[-0.03em]'
                  : 'whitespace-nowrap text-[clamp(1.15rem,5.15vw,2.45rem)] sm:text-[clamp(1.75rem,3.7vw,2.45rem)] lg:text-[clamp(1.85rem,3vw,2.45rem)] tracking-[-0.035em]';

            return (
              <h1
                className={`font-[family-name:var(--font-botanical)] font-medium text-[#343B35] dark:text-[#F2F0E8] leading-[1.08] ${headlineSizeClass}`}
              >
                {headlineText}
              </h1>
            );
          })()}
        </div>

        {/* Immediate Daily Action Bar */}
        <div
          aria-label="Daily Action Bar"
          className="flex flex-wrap items-center gap-2.5 shrink-0"
        >
          <button
            type="button"
            onClick={onLogWater}
            className="min-h-[46px] flex-1 sm:flex-initial px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A68C] text-[#F6F5EF] dark:text-[#0E1712] font-sans text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#78977B] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F5EF] dark:focus-visible:ring-offset-[#0D1611]"
          >
            <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Log Water</span>
          </button>

          <button
            type="button"
            onClick={onLogMeal}
            className="min-h-[46px] flex-1 sm:flex-initial px-5 py-2.5 rounded-full border border-[#343B35]/22 dark:border-[#78977B]/45 bg-transparent hover:bg-[#284B38]/6 dark:hover:bg-[#78977B]/12 text-[#343B35] dark:text-[#EDF0E9] font-sans text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#78977B]"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Log Meal</span>
          </button>
        </div>
      </header>

      {/* B & C. Asymmetric Daily Ritual Spread: Sculptural Hydration + Editorial Food Journal */}
      <section
        aria-label="Hydration and meal journal"
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start"
      >
        {/* Hydration — tactile vessel experience (tonal surface, no harsh outer border) */}
        <div className="lg:col-span-5 rounded-3xl bg-[#ECEAE0] dark:bg-[#132018] p-6 sm:p-8 flex flex-col justify-between gap-7">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="font-sans text-xs font-medium text-[#4D5C4F] dark:text-[#A9B7AA]">
                Hydration
              </p>
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="font-[family-name:var(--font-botanical)] text-4xl sm:text-[2.75rem] font-medium tracking-[-0.03em] text-[#1F5E82] dark:text-[#D5EAF5] leading-none">
                  {waterConsumedL}
                </span>
                <span className="font-sans text-sm text-[#525F54] dark:text-[#A9B7AA]">
                  / {waterGoalL} L
                </span>
              </div>
              <p className="pt-1 font-sans text-xs text-[#4D5C4F] dark:text-[#A9B7AA] leading-relaxed tabular-nums">
                {waterStatusText}
              </p>
            </div>

            {/* Minimal water hydration vessel (adapts outline to profile gender) */}
            <HydrationVessel
              waterRatio={waterRatio}
              waterPct={waterPct}
              gender={profileGender}
              fluidComposition={fluidComposition}
            />
          </div>

          <div className="space-y-3 pt-4 border-t border-[#D6D3C5] dark:border-[#23342A]">
            <div className="flex flex-wrap items-center gap-2">
              {QUICK_WATER_AMOUNTS.map((ml) => (
                <button
                  key={ml}
                  type="button"
                  onClick={() => handleQuickWater(ml)}
                  className="min-h-[44px] flex-1 sm:flex-initial px-4 py-2 rounded-full bg-[#F6F5EF] dark:bg-[#1A2B21] hover:bg-[#EDF6FA] dark:hover:bg-[#1A303D] text-[#1F5E82] dark:text-[#A9D5EC] font-mono tabular-nums text-xs font-semibold whitespace-nowrap transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A688A] dark:focus-visible:ring-[#7BB8DA]"
                >
                  +{formatFluidVolumeDisplay(ml, 'cl')}
                </button>
              ))}

              <button
                type="button"
                onClick={onLogWater}
                className="min-h-[44px] px-3 py-2 font-sans text-xs font-semibold text-[#1F5E82] dark:text-[#9FD0EB] hover:underline underline-offset-4 inline-flex items-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2A688A] dark:focus-visible:ring-[#7BB8DA] rounded-sm"
              >
                <span>More drinks</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {quickWaterNotice ? (
              <p
                role="status"
                aria-live="polite"
                className={`font-sans text-xs font-medium animate-terra-fade-in ${
                  quickWaterNotice.status === 'failed'
                    ? 'text-rose-700 dark:text-rose-300'
                    : quickWaterNotice.status === 'synced'
                    ? 'text-[#284B38] dark:text-[#C8DEC7]'
                    : 'text-[#6A5A32] dark:text-[#E2C98A]'
                }`}
              >
                {quickWaterNotice.message}
              </p>
            ) : (
              <p className="font-sans text-xs text-[#525F54] dark:text-[#98A89A] tabular-nums">
                {waterLogCount === 0
                  ? 'Tap +25 cl or +50 cl to record plain water immediately.'
                  : `${waterLogCount} ${waterLogCount === 1 ? 'drink' : 'drinks'} recorded ${isToday ? 'today' : `on ${formatDateShort(selectedDate)}`}.`}
              </p>
            )}
          </div>
        </div>

        {/* Nutrition & Food Journal — open editorial canvas (no surrounding card box) */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-6 lg:pt-2">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <div className="space-y-1 min-w-0">
              <p className="font-sans text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Food journal
                <span aria-hidden="true" className="mx-1.5 text-[#C8C5B8] dark:text-[#354C3E]">
                  ·
                </span>
                <span className="tabular-nums">{mealCountLabel}</span>
              </p>
              <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
                <h2 className="font-[family-name:var(--font-botanical)] text-4xl sm:text-[2.75rem] font-medium tracking-[-0.03em] text-[#343B35] dark:text-[#F2F0E8] leading-none">
                  {netCaloriesDisplay}
                </h2>
                <span className="font-sans text-sm text-[#525F54] dark:text-[#A9B7AA]">
                  net kcal
                </span>
              </div>
              <p
                className={`pt-0.5 font-sans text-xs font-medium ${calorieEnergyState.textClass}`}
              >
                {calorieEnergyState.label}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={onLogMeal}
                  className="min-h-[44px] px-1 font-sans text-xs font-semibold text-[#284B38] dark:text-[#B9CEBA] hover:underline underline-offset-4 inline-flex items-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-sm"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add meal</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenHistory()}
                  className="min-h-[44px] px-1 font-sans text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] inline-flex items-center gap-1 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-sm"
                >
                  <span>History &amp; edit</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <CalorieEnergyVessel
              netCalories={netCaloriesKcal}
              hasData={hasCalorieEnergyData}
              gender={profileGender}
              goalMode={calorieGoalMode}
            />
          </div>

          {recentMeals.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center py-2">
              {!mealPhotoFailed && (
                <div className="sm:col-span-5 aspect-[16/10] rounded-2xl overflow-hidden bg-[#ECEAE0] dark:bg-[#16241C]">
                  <img
                    src="/src/assets/images/health_fresh_meals_1797327856799.jpg"
                    alt="Fresh balanced meal bowl with greens, avocado, and water"
                    referrerPolicy="no-referrer"
                    onError={() => setMealPhotoFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                </div>
              )}
              <div
                className={`${
                  mealPhotoFailed ? 'sm:col-span-12' : 'sm:col-span-7'
                } space-y-3`}
              >
                <p className="font-[family-name:var(--font-botanical)] text-lg text-[#343B35] dark:text-[#EDF0E9] leading-snug">
                  {isToday
                    ? 'What nourished you today?'
                    : `No meals recorded for ${formatDateShort(selectedDate)}.`}
                </p>
                <p className="font-sans text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                  Keep a simple log of meals and snacks. You can edit entries or look back at any day whenever you like.
                </p>
                <button
                  type="button"
                  onClick={onLogMeal}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#284B38]/30 dark:border-[#78977B]/45 text-[#284B38] dark:text-[#E5EBE3] hover:bg-[#284B38]/6 dark:hover:bg-[#78977B]/12 font-sans text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Log your first meal</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-5">
                <ul className="flex-1 min-w-0 divide-y divide-[#DEDCCF]/85 dark:divide-[#24352B]">
                  {recentMeals.slice(0, 4).map((meal) => (
                    <li key={meal.logId}>
                      <button
                        type="button"
                        onClick={() => handleOpenHistory(meal.logId)}
                        className="w-full min-h-[56px] py-3.5 flex items-baseline justify-between gap-4 text-left group transition-colors hover:bg-[#ECEAE0]/45 dark:hover:bg-[#132018]/60 -mx-2 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        <div className="min-w-0">
                          <span className="font-sans text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] group-hover:text-[#284B38] dark:group-hover:text-[#C8DEC7] truncate block">
                            {meal.label}
                          </span>
                          <span className="font-sans text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            {meal.category}
                            {meal.portion ? (
                              <>
                                <span aria-hidden="true" className="mx-1.5">
                                  ·
                                </span>
                                {meal.portion}
                              </>
                            ) : null}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-sm font-medium text-[#343B35] dark:text-[#DCE4DB] whitespace-nowrap shrink-0">
                          {meal.calories.toLocaleString()} kcal
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>

                {!mealPhotoFailed && (
                  <div className="hidden sm:block w-24 h-24 rounded-2xl overflow-hidden shrink-0 bg-[#ECEAE0] dark:bg-[#16241C] mt-1">
                    <img
                      src="/src/assets/images/health_fresh_meals_1797327856799.jpg"
                      alt="Fresh seasonal meal inspiration"
                      referrerPolicy="no-referrer"
                      onError={() => setMealPhotoFailed(true)}
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                )}
              </div>

              {mealLogCount > 4 && (
                <button
                  type="button"
                  onClick={() => handleOpenHistory()}
                  className="min-h-[44px] inline-flex items-center font-sans text-xs font-medium text-[#284B38] dark:text-[#A8C2AA] hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-sm"
                >
                  View all {mealLogCount} meals and edit history →
                </button>
              )}
            </div>
          )}

          <p className="pt-3 border-t border-[#DEDCCF]/70 dark:border-[#24352B] font-sans text-xs text-[#525F54] dark:text-[#98A89A] tabular-nums">
            {totalBurntKcal > 0
              ? safeBmrKcal > 0
                ? `${safeIntakeKcal.toLocaleString()} kcal intake · ${totalBurntKcal.toLocaleString()} kcal burnt (${safeBmrKcal.toLocaleString()} BMR + ${safeActiveBurnKcal.toLocaleString()} active)`
                : `${safeIntakeKcal.toLocaleString()} kcal intake · ${safeActiveBurnKcal.toLocaleString()} kcal active burn`
              : `${safeIntakeKcal.toLocaleString()} kcal intake · No burn recorded yet`}
          </p>
        </div>
      </section>

      {/* D. Quiet Steps & Movement Band (secondary hierarchy, unboxed hairline strip) */}
      <section
        aria-label="Daily steps and movement"
        className="py-5 border-y border-[#DEDCCF] dark:border-[#24352B] flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 min-w-0">
          <span className="font-sans text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
            Movement
          </span>
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="font-mono text-xl sm:text-2xl font-medium tracking-tight text-[#343B35] dark:text-[#F2F0E8]">
              {safeSteps.toLocaleString()}
            </span>
            <span className="font-sans text-xs text-[#525F54] dark:text-[#A9B7AA]">
              / {safeStepGoal.toLocaleString()} steps
            </span>
          </div>
          <span className="font-sans text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
            {distanceKm.toFixed(2)} km
            <span aria-hidden="true" className="mx-1.5 text-[#C8C5B8] dark:text-[#354C3E]">
              ·
            </span>
            {safeSteps >= safeStepGoal
              ? 'Goal reached'
              : `${stepsRemaining.toLocaleString()} to go`}
          </span>
        </div>

        <div className="flex items-center gap-4 md:w-72 shrink-0">
          <div
            role="progressbar"
            aria-label="Daily steps progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, stepPct)}
            className="h-[3px] flex-1 rounded-full bg-[#DEDCCF] dark:bg-[#24352B] overflow-hidden"
          >
            <div
              className="h-full w-full bg-[#78977B] dark:bg-[#91AD94] origin-left transition-transform duration-300 ease-out"
              style={{ transform: `scaleX(${stepRatio})` }}
            />
          </div>
          <button
            type="button"
            onClick={() => onOpenTool('health')}
            className="min-h-[44px] px-1 font-sans text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline underline-offset-4 inline-flex items-center gap-1 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-sm"
          >
            <span>Activity</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* E. Sage & Daily Insights Feature */}
      {bannerSlot}

      {/* F. Organized Editorial Workspace Directory */}
      <section aria-label="Home tools" className="space-y-6 pt-2">
        <h2 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
          Explore Terra Daily
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
          {WORKSPACE_GROUPS.map((group) => {
            const entries = group.ids
              .map((id) => TOOL_DIRECTORY.find((item) => item.id === id))
              .filter((item): item is ToolDirectoryEntry => Boolean(item));

            return (
              <div key={group.heading} className="space-y-2">
                <h3 className="font-sans text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA] pb-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
                  {group.heading}
                </h3>

                <ul className="divide-y divide-[#DEDCCF]/70 dark:divide-[#24352B]/80">
                  {entries.map((tool) => {
                    const img = TOOL_IMAGES[tool.id];
                    const isSage = tool.id === 'sage';
                    return (
                      <li key={tool.id}>
                        <button
                          type="button"
                          onClick={() => onOpenTool(tool.id)}
                          aria-label={tool.title}
                          className="group w-full py-3.5 min-h-[60px] flex items-center gap-3.5 text-left transition-colors hover:bg-[#ECEAE0]/50 dark:hover:bg-[#132018]/70 -mx-2 px-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#78977B]"
                        >
                          <div
                            className={`w-10 h-10 overflow-hidden shrink-0 bg-[#E6E4DA] dark:bg-[#1B2B22] ${
                              isSage ? 'rounded-full ring-1 ring-[#78977B]/50' : 'rounded-xl'
                            }`}
                          >
                            <img
                              src={img.src}
                              alt={img.alt}
                              referrerPolicy="no-referrer"
                              className={`w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-105 ${
                                tool.id === 'settings' ? 'scale-[1.15]' : ''
                              }`}
                            />
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <span
                              className={`font-sans text-sm font-semibold block truncate ${
                                isSage
                                  ? 'text-[#284B38] dark:text-[#C8DEC7]'
                                  : 'text-[#343B35] dark:text-[#F2F0E8]'
                              }`}
                            >
                              {tool.title}
                            </span>
                            <span className="font-sans text-xs text-[#525F54] dark:text-[#A9B7AA] line-clamp-1 block">
                              {tool.subtitle}
                            </span>
                          </div>

                          <ArrowUpRight
                            className="w-4 h-4 shrink-0 text-[#78977B] dark:text-[#91AD94] opacity-55 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform duration-150"
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
