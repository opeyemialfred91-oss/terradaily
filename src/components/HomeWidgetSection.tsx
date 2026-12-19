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
  Sparkles,
} from 'lucide-react';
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

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeFiveMinCountdown = (() => {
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

  const helpfulSuggestion = (() => {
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
        aria-label="Home Widget Access"
        className="rounded-xl border border-amber-500/35 bg-amber-500/8 dark:bg-amber-950/25 backdrop-blur-md p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
          <Lock className="w-4 h-4 shrink-0" />
          <span>Enable Home Glance Widget &amp; Lock-Screen Alerts</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGrantWidgetAccess}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
          >
            Allow Home Widget
          </button>
          <button
            type="button"
            onClick={onRequestLockScreenPermission}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg border border-amber-500/40 bg-white/80 dark:bg-slate-900/70 text-xs font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 transition-colors"
          >
            Allow Alerts
          </button>
          {notificationPermission === 'denied' && onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline px-1.5"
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
      aria-label="Terra Daily Home Summary Widget"
      className="rounded-2xl border border-emerald-500/30 bg-white/90 dark:bg-[#0D1F15]/88 backdrop-blur-md p-4 sm:p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-500" />
          <span className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
            Daily Glance
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings.lockScreenAffirmationAllowed && notificationPermission === 'granted' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Lock-Screen On</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onRequestLockScreenPermission}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[11px] font-medium text-amber-700 dark:text-amber-300 inline-flex items-center gap-1 hover:bg-amber-500/20 transition-colors"
            >
              <Bell className="w-3 h-3" />
              <span>Turn On Lock-Screen Access</span>
            </button>
          )}
          {notificationPermission === 'denied' && onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline px-1"
            >
              Help
            </button>
          )}
          <button
            type="button"
            onClick={onRevokeWidgetAccess}
            className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 px-1.5 py-1"
          >
            Hide
          </button>
        </div>
      </div>

      {/* 5-minute countdown only when a scheduled task is due */}
      {activeFiveMinCountdown && (
        <div className="rounded-xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              {activeFiveMinCountdown.task.title} ({activeFiveMinCountdown.task.timeHHMM})
            </span>
          </div>
          <span className="font-mono text-base font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {formatCountdownMMSS(activeFiveMinCountdown.secondsLeft)}
          </span>
        </div>
      )}

      {/* Daily Glance: Net Calorie, Net Blood Fluid Concentration, Steps & Distance, Heart Rate */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {/* 1. Net Calorie */}
        <div className="rounded-xl border border-amber-500/20 bg-gradient-to-br from-amber-500/8 to-transparent dark:from-amber-500/10 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Net Calorie</span>
            <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          </div>
          <div className="mt-1 font-display text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {netCalories >= 0 ? '+' : ''}
            {netCalories.toLocaleString()}{' '}
            <span className="text-[11px] font-medium text-slate-500">kcal</span>
          </div>
          <div className="mt-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {caloriesTaken.toLocaleString()} in · {totalCaloriesBurnt.toLocaleString()} out
          </div>
        </div>

        {/* 2. Net Blood Fluid Concentration */}
        <div className="rounded-xl border border-sky-500/20 bg-gradient-to-br from-sky-500/8 to-transparent dark:from-sky-500/10 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Net Blood Fluid</span>
            <Droplets className="w-3.5 h-3.5 text-sky-500 shrink-0" />
          </div>
          <div className="mt-1 font-display text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
            {fluidConcentrationPct}%{' '}
            <span className="text-[11px] font-medium text-slate-500">conc.</span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${fluidBarPct}%` }}
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400"
              />
            </div>
            <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              {netFluidL.toFixed(2)} L net equilibrium
            </div>
          </div>
        </div>

        {/* 3. Steps & Distance */}
        <div className="rounded-xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/8 to-transparent dark:from-emerald-500/10 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate inline-flex items-center gap-1.5">
              <span>Steps &amp; Dist</span>
              {stepsLiveActive && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {cadenceSpm > 0 ? `${cadenceSpm}` : 'Live'}
                </span>
              )}
            </span>
            <Footprints className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-1.5 flex-wrap">
            <span className="font-display text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {stepsToday.toLocaleString()}
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums text-sky-600 dark:text-sky-400">
              {distanceKmToday.toFixed(2)} km
            </span>
          </div>
          <div className="mt-2 space-y-1">
            <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((stepsToday / Math.max(1, settings.dailyStepGoal)) * 100)
                  )}%`,
                }}
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
              />
            </div>
            {!isNativeMobile() &&
              browserNeedsMotionTap &&
              !stepsLiveActive &&
              onEnableAccelerometer && (
                <button
                  type="button"
                  onClick={onEnableAccelerometer}
                  className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 underline"
                >
                  Tap to resume Safari live steps
                </button>
              )}
          </div>
        </div>

        {/* 4. Heart Rate */}
        <div className="rounded-xl border border-rose-500/20 bg-gradient-to-br from-rose-500/8 to-transparent dark:from-rose-500/10 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400 gap-1">
            <span className="truncate">Heart Rate</span>
            <Heart className="w-3.5 h-3.5 text-rose-500 shrink-0" />
          </div>
          <div className="mt-1 font-display text-lg sm:text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {heartRate > 0 ? heartRate : '--'}{' '}
            <span className="text-[11px] font-medium text-slate-500">bpm</span>
          </div>
          <div className="mt-1.5 space-y-0.5">
            <svg
              viewBox="0 0 120 22"
              className="w-full h-4 text-rose-500/80"
              aria-hidden="true"
            >
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-ecg-trace"
                points="0,12 22,12 29,5 36,19 43,3 50,16 56,12 82,12 89,7 95,18 101,5 107,12 120,12"
              />
            </svg>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
              {bleConnected
                ? 'Live BLE BPM'
                : restingHeartRate > 0
                ? `Rest ${restingHeartRate} BPM`
                : 'Pair HR or sync'}
            </div>
          </div>
        </div>
      </div>

      <div className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2 pt-0.5">
        <span className="font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
          Tip:
        </span>
        <span>{helpfulSuggestion}</span>
      </div>
    </section>
  );
}
