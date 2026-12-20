import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  Droplets,
  Flame,
  Footprints,
  Heart,
  Lock,
} from 'lucide-react';
import { formatDateShort } from '../lib/formatters';
import { isNativeMobile } from '../lib/nativeBridge';
import { PlannerTask, UserSettings, WeatherForecast } from '../types/telemetry';

function formatCountdownMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function HomeWidgetSection({
  settings,
  todayKey,
  selectedDate,
  dailyTasks,
  netCalories,
  caloriesTaken,
  totalCaloriesBurnt,
  netFluidL,
  stepsToday,
  distanceKmToday,
  waterIntakeMl,
  dailyWaterGoalMl,
  heartRate,
  restingHeartRate = 0,
  bleConnected = false,
  weather,
  continuousScreenMinutes,
  notificationPermission,
  stepsLiveActive,
  cadenceSpm = 0,
  browserNeedsMotionTap = false,
  onEnableAccelerometer,
  onGrantWidgetAccess,
  onRequestLockScreenPermission,
  onRevokeWidgetAccess,
  onOpenGuide,
}: {
  settings: UserSettings;
  todayKey: string;
  selectedDate?: string;
  dailyTasks: PlannerTask[];
  netCalories: number;
  caloriesTaken: number;
  totalCaloriesBurnt: number;
  netFluidL: number;
  stepsToday: number;
  distanceKmToday: number;
  waterIntakeMl: number;
  dailyWaterGoalMl: number;
  heartRate: number;
  restingHeartRate?: number;
  bleConnected?: boolean;
  weather: WeatherForecast | null;
  continuousScreenMinutes: number;
  notificationPermission: 'default' | 'granted' | 'denied' | 'unsupported';
  stepsLiveActive?: boolean;
  cadenceSpm?: number;
  browserNeedsMotionTap?: boolean;
  onEnableAccelerometer?: () => void;
  onGrantWidgetAccess: () => void;
  onRequestLockScreenPermission: () => void;
  onRevokeWidgetAccess: () => void;
  onOpenGuide?: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const activeDateKey = selectedDate ?? todayKey;
  const isHistoricalDate = activeDateKey !== todayKey;

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeFiveMinCountdown = (() => {
    if (isHistoricalDate) return null;
    const now = new Date(nowMs);
    let soonest: { task: PlannerTask; secondsLeft: number } | null = null;

    for (const task of dailyTasks) {
      if (task.dateKey !== todayKey || !task.alarmEnabled || task.completed) continue;
      const [hh, mm] = task.timeHHMM.split(':').map((v) => Number(v));
      if (Number.isNaN(hh) || Number.isNaN(mm)) continue;
      const target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      const diffSec = Math.floor((target.getTime() - nowMs) / 1000);
      if (diffSec > 0 && diffSec <= 300) {
        if (!soonest || diffSec < soonest.secondsLeft) {
          soonest = { task, secondsLeft: diffSec };
        }
      }
    }
    return soonest;
  })();

  const safeWaterGoalL = Math.max(0.5, (dailyWaterGoalMl || 2500) / 1000);
  const fluidConcentrationPct = Math.round((netFluidL / safeWaterGoalL) * 100);
  const fluidBarPct = Math.min(100, Math.max(0, fluidConcentrationPct));
  const stepGoalPct = Math.min(
    100,
    Math.max(0, Math.round((stepsToday / Math.max(1, settings.dailyStepGoal)) * 100))
  );

  const helpfulSuggestion = (() => {
    if (isHistoricalDate) {
      return `Reviewing saved records for ${formatDateShort(activeDateKey)}.`;
    }
    if (weather?.needsUmbrella) {
      return `Rain likely (${weather.precipProbabilityPct}%) — bring an umbrella outdoors.`;
    }
    const waterRemaining = Math.max(0, (dailyWaterGoalMl || 2500) - waterIntakeMl);
    if (waterRemaining > 0) {
      return `Drink ${Math.min(500, waterRemaining)} ml water (${waterRemaining.toLocaleString()} ml left today).`;
    }
    if (continuousScreenMinutes >= 120) {
      return 'Take a 5-minute eye break and stretch.';
    }
    const stepsLeft = Math.max(0, settings.dailyStepGoal - stepsToday);
    if (stepsLeft > 0) {
      return `${stepsLeft.toLocaleString()} steps left to hit your ${settings.dailyStepGoal.toLocaleString()} target.`;
    }
    return 'Hydration and step goals are on track.';
  })();

  if (!settings.affirmationWidgetAllowed) {
    return (
      <section
        aria-label="Daily Glance Access"
        className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="flex items-center gap-2.5 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8]">
          <Lock className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189] shrink-0" />
          <span>Show Daily Glance vitals &amp; enable optional lock-screen alerts</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGrantWidgetAccess}
            className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            Show Daily Glance
          </button>
          <button
            type="button"
            onClick={onRequestLockScreenPermission}
            className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            Allow Alerts
          </button>
          {notificationPermission === 'denied' && onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="min-h-[44px] px-2.5 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-md"
            >
              Setup Guide
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Terra Daily Health Glance"
      className="border-y border-[#DEDCCF] dark:border-[#24352B] py-5 sm:py-6 space-y-5"
    >
      {/* Editorial Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2.5 min-w-0">
          <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
            Daily Glance
          </h2>
          <span className="font-mono text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
            {isHistoricalDate ? formatDateShort(activeDateKey) : 'Today'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {settings.lockScreenAffirmationAllowed && notificationPermission === 'granted' ? (
            <span className="inline-flex items-center gap-1.5 px-2 text-xs font-medium text-[#284B38] dark:text-[#A8C2AA]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Alerts On</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onRequestLockScreenPermission}
              className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <Bell className="w-3.5 h-3.5 text-[#7E622B] dark:text-[#DBC189] shrink-0" />
              <span>Enable Alerts</span>
            </button>
          )}
          {notificationPermission === 'denied' && onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="min-h-[44px] px-2.5 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-md"
            >
              Help
            </button>
          )}
          <button
            type="button"
            onClick={onRevokeWidgetAccess}
            className="min-h-[44px] px-3 rounded-full text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0]/70 dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            Hide
          </button>
        </div>
      </div>

      {/* 5-minute countdown only when a scheduled task is due today */}
      {activeFiveMinCountdown && (
        <div className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7E622B] dark:text-[#DBC189]">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {activeFiveMinCountdown.task.title} ({activeFiveMinCountdown.task.timeHHMM})
            </span>
          </div>
          <span className="font-mono text-base font-bold tabular-nums text-[#343B35] dark:text-[#F2F0E8]">
            {formatCountdownMMSS(activeFiveMinCountdown.secondsLeft)}
          </span>
        </div>
      )}

      {/* Unboxed 4-Column Hairline Vitals Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-6 lg:gap-x-0 lg:divide-x lg:divide-[#DEDCCF]/80 dark:lg:divide-[#24352B]">
        {/* 1. Net Energy */}
        <div className="lg:pr-6 flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA] gap-1.5">
            <span className="truncate">Net Energy</span>
            <Flame className="w-3.5 h-3.5 text-[#7E622B] dark:text-[#DBC189] shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[#343B35] dark:text-[#F2F0E8] leading-tight">
            {netCalories >= 0 ? '+' : ''}
            {netCalories.toLocaleString()}{' '}
            <span className="text-xs font-sans font-normal text-[#525F54] dark:text-[#A9B7AA]">
              kcal
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] truncate">
            {caloriesTaken.toLocaleString()} in · {totalCaloriesBurnt.toLocaleString()} out
          </div>
        </div>

        {/* 2. Effective Hydration */}
        <div className="lg:px-6 flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA] gap-1.5">
            <span className="truncate">Hydration</span>
            <Droplets className="w-3.5 h-3.5 text-[#284B38] dark:text-[#91AD94] shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[#343B35] dark:text-[#F2F0E8] leading-tight">
            {netFluidL.toFixed(2)}{' '}
            <span className="text-xs font-sans font-normal text-[#525F54] dark:text-[#A9B7AA]">
              L net · {fluidConcentrationPct}%
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="h-1 rounded-full bg-[#DEDCCF]/90 dark:bg-[#24352B] overflow-hidden">
              <div
                style={{ width: `${fluidBarPct}%` }}
                className="h-full rounded-full bg-[#78977B] transition-all duration-300"
              />
            </div>
            <div className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] truncate">
              {(waterIntakeMl / 1000).toFixed(2)} L raw of {safeWaterGoalL.toFixed(2)} L
            </div>
          </div>
        </div>

        {/* 3. Steps & Distance */}
        <div className="lg:px-6 flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA] gap-1.5">
            <span className="truncate inline-flex items-center gap-1.5">
              <span>Steps</span>
              {stepsLiveActive && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold normal-case tracking-normal text-[#284B38] dark:text-[#A8C2AA]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#284B38] dark:bg-[#91AD94] animate-pulse" />
                  {cadenceSpm > 0 ? `${cadenceSpm}` : 'Live'}
                </span>
              )}
            </span>
            <Footprints className="w-3.5 h-3.5 text-[#284B38] dark:text-[#91AD94] shrink-0" />
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <span className="font-mono text-2xl sm:text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[#343B35] dark:text-[#F2F0E8] leading-tight">
              {stepsToday.toLocaleString()}
            </span>
            <span className="font-mono text-xs font-medium tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
              {distanceKmToday.toFixed(2)} km
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="h-1 rounded-full bg-[#DEDCCF]/90 dark:bg-[#24352B] overflow-hidden">
              <div
                style={{ width: `${stepGoalPct}%` }}
                className="h-full rounded-full bg-[#284B38] dark:bg-[#78977B] transition-all duration-300"
              />
            </div>
            {!isHistoricalDate &&
            !isNativeMobile() &&
            browserNeedsMotionTap &&
            !stepsLiveActive &&
            onEnableAccelerometer ? (
              <button
                type="button"
                onClick={onEnableAccelerometer}
                className="min-h-[44px] -my-2 inline-flex items-center text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-xs"
              >
                Tap to resume Safari live steps
              </button>
            ) : (
              <div className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] truncate">
                {stepGoalPct}% of {settings.dailyStepGoal.toLocaleString()}
              </div>
            )}
          </div>
        </div>

        {/* 4. Heart Rate */}
        <div className="lg:pl-6 flex flex-col justify-between gap-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA] gap-1.5">
            <span className="truncate">Heart Rate</span>
            <Heart className="w-3.5 h-3.5 text-[#8F3F3F] dark:text-[#E2A9A9] shrink-0" />
          </div>
          <div className="font-mono text-2xl sm:text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[#343B35] dark:text-[#F2F0E8] leading-tight">
            {heartRate > 0 ? heartRate : '--'}{' '}
            <span className="text-xs font-sans font-normal text-[#525F54] dark:text-[#A9B7AA]">
              bpm
            </span>
          </div>
          <div className="space-y-1">
            <svg
              viewBox="0 0 120 20"
              className="w-full h-3.5 text-[#78977B]/85 dark:text-[#91AD94]/80"
              aria-hidden="true"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-ecg-trace"
                points="0,11 22,11 29,4 36,17 43,3 50,14 56,11 82,11 89,6 95,16 101,4 107,11 120,11"
              />
            </svg>
            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate tabular-nums">
              {bleConnected
                ? 'Live BLE reading'
                : restingHeartRate > 0
                ? `Resting ${restingHeartRate} bpm`
                : 'Pair strap or sync'}
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Guidance Note */}
      <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
        <span className="font-semibold text-[#284B38] dark:text-[#A8C2AA] mr-1.5">
          Note:
        </span>
        {helpfulSuggestion}
      </p>
    </section>
  );
}
