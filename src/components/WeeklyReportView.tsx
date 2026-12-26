import { useMemo } from 'react';
import { Award, Download, Droplets, Moon, TrendingUp, Utensils } from 'lucide-react';
import {
  formatDataSize,
  formatDateShort,
  formatDayPill,
  formatDuration,
  formatHourLabel,
} from '../lib/formatters';
import { MACRO_FIELD_KEYS, validateCalorieLogNutrition } from '../lib/foodNutritionUtils';
import type { LongitudinalLifestyleSummary } from '../lib/longitudinalProfile';
import { formatSleepMinutes } from '../lib/sleepFormUtils';
import { computeSleepEfficiencyPct, validateSleepLog } from '../lib/sleepUtils';
import {
  AppDailyUsage,
  CalorieLog,
  DailySnapshot,
  MacroFieldKey,
  SleepLog,
  UserSettings,
  WaterLog,
} from '../types/telemetry';
import { AppLogo } from './AppLogo';

const MACRO_LABELS: Record<MacroFieldKey, { label: string; unit: string }> = {
  proteinG: { label: 'Protein', unit: 'g' },
  carbsG: { label: 'Carbs', unit: 'g' },
  fatG: { label: 'Fat', unit: 'g' },
  fiberG: { label: 'Fiber', unit: 'g' },
  sugarG: { label: 'Sugar', unit: 'g' },
  sodiumMg: { label: 'Sodium', unit: 'mg' },
};

const RECOVERY_STATUS_LABELS: Record<string, string> = {
  balanced_pattern: 'Balanced pattern',
  attention_pattern: 'Needs gentle attention',
  limited_observation: 'Limited observation',
  insufficient_data: 'No data',
};

function formatConfidenceLabel(conf?: string): string {
  if (conf === 'consistent') return 'Consistent coverage';
  if (conf === 'limited') return 'Limited coverage';
  return 'Insufficient data';
}

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface WeeklyReportViewProps {
  dateKeys: string[];
  snapshots: Record<string, DailySnapshot>;
  appUsagesByDate: Record<string, AppDailyUsage[]>;
  settings: UserSettings;
  calorieLogs?: CalorieLog[];
  waterLogs?: WaterLog[];
  sleepLogs?: SleepLog[];
  longitudinalSummary?: LongitudinalLifestyleSummary;
}

export function WeeklyReportView({
  dateKeys,
  snapshots,
  appUsagesByDate,
  settings,
  calorieLogs = [],
  waterLogs = [],
  sleepLogs = [],
  longitudinalSummary,
}: WeeklyReportViewProps) {
  const uniqueDateKeys = useMemo(() => Array.from(new Set(dateKeys)), [dateKeys]);

  const weeklyData = useMemo(() => {
    const days = uniqueDateKeys.map((dk) => snapshots[dk]).filter(Boolean);
    const totalSteps = days.reduce((s, d) => s + d.totalSteps, 0);
    const totalDistanceKm = days.reduce((s, d) => s + d.distanceKm, 0);
    const totalCalories = days.reduce((s, d) => s + d.caloriesKcal, 0);
    const totalActiveMin = days.reduce((s, d) => s + d.activeMinutes, 0);
    const totalScreenMin = days.reduce((s, d) => s + d.totalScreenMinutes, 0);
    const totalMobileMb = days.reduce((s, d) => s + d.totalMobileDataMb, 0);
    const totalWifiMb = days.reduce((s, d) => s + d.totalWifiDataMb, 0);
    const stepGoalDays = days.filter((d) => d.totalSteps >= settings.dailyStepGoal).length;

    const bestStepDay = days.reduce<DailySnapshot | null>(
      (best, cur) => (!best || cur.totalSteps > best.totalSteps ? cur : best),
      null
    );
    const heaviestScreenDay = days.reduce<DailySnapshot | null>(
      (max, cur) =>
        !max || cur.totalScreenMinutes > max.totalScreenMinutes ? cur : max,
      null
    );
    const heaviestDataDay = days.reduce<DailySnapshot | null>(
      (max, cur) =>
        !max || cur.totalMobileDataMb > max.totalMobileDataMb ? cur : max,
      null
    );

    // Aggregate hourly screen time across all 7 days to find peak window
    const hourlyScreenTotals = new Array<number>(24).fill(0);
    for (const d of days) {
      for (let h = 0; h < 24; h += 1) {
        hourlyScreenTotals[h] += d.hourlyScreenMinutes[h] ?? 0;
      }
    }
    const maxHourlyScreen = Math.max(...hourlyScreenTotals);
    const peakUsageHour =
      maxHourlyScreen > 0 ? hourlyScreenTotals.indexOf(maxHourlyScreen) : -1;

    // Aggregate top apps across the week
    const appTotals = new Map<
      string,
      {
        appId: string;
        name: string;
        category: string;
        screenMinutes: number;
        mobileDataMb: number;
        wifiDataMb: number;
      }
    >();

    for (const dk of uniqueDateKeys) {
      const list = appUsagesByDate[dk] ?? [];
      for (const app of list) {
        const cur = appTotals.get(app.appId) ?? {
          appId: app.appId,
          name: app.name,
          category: app.category,
          screenMinutes: 0,
          mobileDataMb: 0,
          wifiDataMb: 0,
        };
        cur.screenMinutes += app.screenMinutes;
        cur.mobileDataMb += app.foregroundDataMb + app.backgroundDataMb;
        cur.wifiDataMb += app.wifiDataMb;
        appTotals.set(app.appId, cur);
      }
    }

    const sortedByTime = Array.from(appTotals.values()).sort(
      (a, b) => b.screenMinutes - a.screenMinutes
    );
    const sortedByData = Array.from(appTotals.values()).sort(
      (a, b) => b.mobileDataMb - a.mobileDataMb
    );

    return {
      days,
      totalSteps,
      avgSteps: Math.round(totalSteps / Math.max(1, days.length)),
      totalDistanceKm: Math.round(totalDistanceKm * 10) / 10,
      totalCalories,
      totalActiveMin,
      totalScreenMin,
      avgScreenMin: Math.round(totalScreenMin / Math.max(1, days.length)),
      totalMobileMb,
      totalWifiMb,
      stepGoalDays,
      bestStepDay,
      heaviestScreenDay,
      heaviestDataDay,
      peakUsageHour,
      topAppsByTime: sortedByTime.slice(0, 5),
      topAppByData: sortedByData[0] ?? null,
    };
  }, [uniqueDateKeys, snapshots, appUsagesByDate, settings.dailyStepGoal]);

  const maxDailySteps = Math.max(
    settings.dailyStepGoal,
    ...weeklyData.days.map((d) => d.totalSteps),
    1
  );
  const maxDailyScreen = Math.max(
    settings.dailyScreenLimitMin,
    ...weeklyData.days.map((d) => d.totalScreenMinutes),
    1
  );
  const maxDailyMobileMb = Math.max(
    1,
    ...weeklyData.days.map((d) => d.totalMobileDataMb)
  );

  // Per-day lifestyle breakdown (used for CSV/JSON export without re-running full longitudinal synthesis)
  const dailyLifestyle = useMemo(() => {
    const validSleepByDate = new Map<string, SleepLog[]>();
    const seenSleepIds = new Set<string>();
    for (const s of sleepLogs) {
      if (!s || !validateSleepLog(s).valid || seenSleepIds.has(s.sleepId)) continue;
      seenSleepIds.add(s.sleepId);
      const list = validSleepByDate.get(s.dateKey) ?? [];
      list.push(s);
      validSleepByDate.set(s.dateKey, list);
    }

    const calByDate = new Map<string, CalorieLog[]>();
    for (const c of calorieLogs) {
      if (!c) continue;
      const list = calByDate.get(c.dateKey) ?? [];
      list.push(c);
      calByDate.set(c.dateKey, list);
    }

    const waterByDate = new Map<string, WaterLog[]>();
    for (const w of waterLogs) {
      if (!w) continue;
      const list = waterByDate.get(w.dateKey) ?? [];
      list.push(w);
      waterByDate.set(w.dateKey, list);
    }

    const sleep7 = longitudinalSummary?.sleep?.windows.d7;
    const recoveryStatus = longitudinalSummary?.recovery?.status ?? 'insufficient_data';

    return uniqueDateKeys.map((dk) => {
      const sLogs = validSleepByDate.get(dk) ?? [];
      const overnight = sLogs.filter((l) => !l.isNap);
      const naps = sLogs.filter((l) => l.isNap);
      const overnightMin = overnight.reduce((sum, l) => sum + l.durationMinutes, 0);
      const napMin = naps.reduce((sum, l) => sum + l.durationMinutes, 0);
      const totalSleepMin = overnightMin + napMin;
      const totalBedMin = sLogs.reduce((sum, l) => sum + l.timeInBedMinutes, 0);
      const effPct =
        totalBedMin > 0 ? computeSleepEfficiencyPct(totalSleepMin, totalBedMin) : null;
      const qualityVals = sLogs
        .map((l) => l.qualityRating)
        .filter((q): q is number => typeof q === 'number' && Number.isFinite(q));
      const sleepQualityAvg =
        qualityVals.length > 0
          ? Math.round((qualityVals.reduce((a, b) => a + b, 0) / qualityVals.length) * 10) / 10
          : null;
      const sleepProvParts = Array.from(new Set(sLogs.map((l) => l.durationSource)));

      const cLogs = (calByDate.get(dk) ?? []).filter((l) => l.entryType === 'intake');
      const intakeKcal = cLogs.reduce((sum, l) => sum + l.calories, 0);
      let macrosReportedMeals = 0;
      const nutrProvSet = new Set<string>();
      for (const m of cLogs) {
        if (!validateCalorieLogNutrition(m).valid) continue;
        if (m.macros && Object.keys(m.macros).length > 0) macrosReportedMeals += 1;
        if (m.nutritionSource) nutrProvSet.add(m.nutritionSource);
      }

      const wLogs = waterByDate.get(dk) ?? [];
      const hydrationRawMl = wLogs.reduce((sum, l) => sum + l.amountMl, 0);

      return {
        dateKey: dk,
        overnightSleepMin: sLogs.length > 0 ? overnightMin : null,
        overnightSessions: overnight.length,
        napSleepMin: sLogs.length > 0 ? napMin : null,
        napCount: naps.length,
        totalSleepMin: sLogs.length > 0 ? totalSleepMin : null,
        sleepEfficiencyPct: effPct,
        sleepQualityAvg,
        sleepConfidence: sleep7?.confidence ?? (sLogs.length > 0 ? 'limited' : 'insufficient'),
        sleepProvenance: sleepProvParts.join('|'),
        intakeKcal: cLogs.length > 0 ? intakeKcal : null,
        mealCount: cLogs.length,
        macrosReportedMeals,
        nutritionProvenance: Array.from(nutrProvSet).join('|'),
        hydrationRawMl: wLogs.length > 0 ? hydrationRawMl : null,
        hydrationLogCount: wLogs.length,
        recoveryStatus,
      };
    });
  }, [uniqueDateKeys, sleepLogs, calorieLogs, waterLogs, longitudinalSummary]);

  const lifestyleByDate = useMemo(
    () => new Map(dailyLifestyle.map((row) => [row.dateKey, row])),
    [dailyLifestyle]
  );

  const sleep7 = longitudinalSummary?.sleep?.windows.d7;
  const sleepMeta = longitudinalSummary?.sleep;
  const sleepAvailable = Boolean(longitudinalSummary?.dataQuality.sleepDataAvailable && sleep7);
  const recovery = longitudinalSummary?.recovery;
  const macros7 = longitudinalSummary?.nutrition.macros?.d7;
  const mealTiming = longitudinalSummary?.nutrition.timing;
  const foodGroups = longitudinalSummary?.nutrition.foodGroups ?? [];
  const topIngredients = longitudinalSummary?.nutrition.topIngredients ?? [];
  const nutrProv = longitudinalSummary?.nutrition.provenance;
  const hyd7 = longitudinalSummary?.hydration.windows.d7;
  const fluidMix = longitudinalSummary?.hydration.fluidMix ?? [];

  const handleExportReport = (format: 'json' | 'csv') => {
    const startKey = dateKeys[0] ?? 'week';
    const endKey = dateKeys[dateKeys.length - 1] ?? 'end';

    let content = '';
    let mime = 'application/json';
    if (format === 'json') {
      content = JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          deviceName: settings.deviceName,
          period: `${startKey} to ${endKey}`,
          summary: {
            totalSteps: weeklyData.totalSteps,
            avgDailySteps: weeklyData.avgSteps,
            totalDistanceKm: weeklyData.totalDistanceKm,
            totalCaloriesKcal: weeklyData.totalCalories,
            totalScreenMinutes: weeklyData.totalScreenMin,
            avgDailyScreenMinutes: weeklyData.avgScreenMin,
            totalMobileDataMb: weeklyData.totalMobileMb,
            totalWifiDataMb: weeklyData.totalWifiMb,
            stepGoalDaysAchieved: weeklyData.stepGoalDays,
          },
          dailyBreakdown: weeklyData.days,
          lifestyleInsights: {
            sleepSummary: sleepAvailable && sleep7 && sleepMeta
              ? {
                  window: 'd7',
                  avgOvernightMin: sleep7.avgDurationMin,
                  overnightDays: sleep7.overnightDays,
                  overnightSessions: sleep7.overnightSessions,
                  avgEfficiencyPct: sleep7.avgEfficiencyPct,
                  avgQuality: sleep7.avgQuality,
                  qualityCount: sleep7.qualityCount,
                  avgBedtimeHHMM: sleep7.avgBedtimeHHMM,
                  bedtimeStdMin: sleep7.bedtimeStdMin,
                  napCount: sleep7.napCount,
                  totalNapMin: sleep7.totalNapMin,
                  avgNapMin: sleep7.avgNapMin,
                  confidence: sleep7.confidence,
                  provenance: {
                    measuredSessions: sleepMeta.measuredSessions,
                    userReportedSessions: sleepMeta.userReportedSessions,
                    estimatedSessions: sleepMeta.estimatedSessions,
                    durationSourceTotals: sleepMeta.durationSourceTotals,
                  },
                }
              : null,
            recoverySummary: recovery ?? null,
            nutritionSummary: longitudinalSummary
              ? {
                  d7: longitudinalSummary.nutrition.windows.d7,
                  macrosD7: macros7 ?? null,
                  timing: mealTiming ?? null,
                  foodGroups,
                  topIngredients,
                  provenance: nutrProv ?? null,
                }
              : null,
            hydrationSummary: longitudinalSummary
              ? {
                  d7: longitudinalSummary.hydration.windows.d7,
                  fluidMix,
                  baselineDirection: longitudinalSummary.hydration.baseline.direction,
                }
              : null,
            dataQuality: longitudinalSummary?.dataQuality ?? null,
          },
          dailyLifestyleBreakdown: dailyLifestyle,
        },
        null,
        2
      );
    } else {
      mime = 'text/csv';
      const header =
        'dateKey,steps,distanceKm,activeMinutes,caloriesKcal,screenMinutes,mobileDataMb,wifiDataMb,overnightSleepMin,overnightSessions,napSleepMin,napCount,totalSleepMin,sleepEfficiencyPct,sleepQualityAvg,sleepConfidence,sleepProvenance,intakeKcal,mealCount,macrosReportedMeals,nutritionProvenance,hydrationRawMl,hydrationLogCount,recoveryStatus';
      const rows = weeklyData.days.map((d) => {
        const life = lifestyleByDate.get(d.dateKey);
        return [
          d.dateKey,
          d.totalSteps,
          d.distanceKm,
          d.activeMinutes,
          d.caloriesKcal,
          d.totalScreenMinutes,
          d.totalMobileDataMb,
          d.totalWifiDataMb,
          life?.overnightSleepMin ?? null,
          life?.overnightSessions ?? 0,
          life?.napSleepMin ?? null,
          life?.napCount ?? 0,
          life?.totalSleepMin ?? null,
          life?.sleepEfficiencyPct ?? null,
          life?.sleepQualityAvg ?? null,
          life?.sleepConfidence ?? 'insufficient',
          life?.sleepProvenance ?? '',
          life?.intakeKcal ?? null,
          life?.mealCount ?? 0,
          life?.macrosReportedMeals ?? 0,
          life?.nutritionProvenance ?? '',
          life?.hydrationRawMl ?? null,
          life?.hydrationLogCount ?? 0,
          life?.recoveryStatus ?? 'insufficient_data',
        ]
          .map(csvCell)
          .join(',');
      });
      content = [header, ...rows].join('\n');
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `terra-daily-weekly-report-${endKey}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const milestones = [
    {
      title: 'Daily Step Goal Consistency',
      metric: `${weeklyData.stepGoalDays} / ${weeklyData.days.length} days`,
      detail: `Target ${settings.dailyStepGoal.toLocaleString()} steps/day`,
      status: weeklyData.stepGoalDays >= 4 ? 'Achieved' : 'In Progress',
    },
    {
      title: 'Weekly Distance Covered',
      metric: `${weeklyData.totalDistanceKm} km`,
      detail: `${weeklyData.totalSteps.toLocaleString()} total steps`,
      status: weeklyData.totalSteps >= 50000 ? 'Achieved' : 'In Progress',
    },
    {
      title: 'Peak Movement Day',
      metric:
        weeklyData.bestStepDay && weeklyData.bestStepDay.totalSteps > 0
          ? `${weeklyData.bestStepDay.totalSteps.toLocaleString()} steps`
          : '0 steps',
      detail:
        weeklyData.bestStepDay && weeklyData.bestStepDay.totalSteps > 0
          ? formatDateShort(weeklyData.bestStepDay.dateKey)
          : 'Sync device to track',
      status:
        (weeklyData.bestStepDay?.totalSteps ?? 0) >= 12000
          ? 'Achieved'
          : (weeklyData.bestStepDay?.totalSteps ?? 0) > 0
          ? 'Building'
          : 'Ready',
    },
    {
      title: 'Wi-Fi Data Offload Discipline',
      metric: `${Math.round(
        (weeklyData.totalWifiMb /
          Math.max(1, weeklyData.totalWifiMb + weeklyData.totalMobileMb)) *
          100
      )}% Wi-Fi`,
      detail: `${formatDataSize(weeklyData.totalMobileMb)} cellular used`,
      status:
        weeklyData.totalMobileMb <= settings.dailyDataCapMb * 7
          ? 'Within Cap'
          : 'Over Cap',
    },
  ];

  return (
    <div className="space-y-6 animate-terra-fade-in">
      <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] text-balance">
              Weekly Usage &amp; Fitness Summary
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
              7-day behavioral patterns, cellular consumption trends, and step milestones for{' '}
              {formatDateShort(dateKeys[0] ?? '')} –{' '}
              {formatDateShort(dateKeys[dateKeys.length - 1] ?? '')}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExportReport('csv')}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportReport('json')}
              className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-xs font-semibold text-[#F6F5EF] dark:text-[#0D1611] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>
      </section>

      {/* Weekly Executive Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5">
          <div className="text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA]">
            Total Weekly Steps
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-medium tracking-[-0.02em] text-[#284B38] dark:text-[#A8C2AA]">
            {weeklyData.totalSteps.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
            Avg {weeklyData.avgSteps.toLocaleString()} steps/day ·{' '}
            {weeklyData.totalDistanceKm} km
          </div>
        </div>

        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5">
          <div className="text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA]">
            Weekly Screen Time
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
            {formatDuration(weeklyData.totalScreenMin)}
          </div>
          <div className="mt-2 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
            Avg {formatDuration(weeklyData.avgScreenMin)} / day
          </div>
        </div>

        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5">
          <div className="text-xs font-semibold text-[#7E622B] dark:text-[#DBC189]">
            Weekly Mobile Data
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-medium tracking-[-0.02em] text-[#7E622B] dark:text-[#DBC189]">
            {formatDataSize(weeklyData.totalMobileMb)}
          </div>
          <div className="mt-2 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
            + {formatDataSize(weeklyData.totalWifiMb)} on Wi-Fi
          </div>
        </div>

        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5">
          <div className="text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA]">
            Weekly Active Burn
          </div>
          <div className="mt-2 font-mono tabular-nums text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
            {weeklyData.totalCalories.toLocaleString()} kcal
          </div>
          <div className="mt-2 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
            {weeklyData.totalActiveMin} active minutes
          </div>
        </div>
      </div>

      {/* 7-Day Comparative Chart: Screen Time vs Walking Steps */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <div>
              <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                7-Day Steps vs. Screen Time Balance
              </h2>
              <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                Daily walking steps paired with total phone screen hours.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#525F54] dark:text-[#A9B7AA] shrink-0">
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs bg-[#284B38] dark:bg-[#78977B] inline-block"
                />
                Steps
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-xs bg-[#B99755] dark:bg-[#DBC189] inline-block"
                />
                Screen Time
              </span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-7 gap-1.5 sm:gap-4 items-end h-52">
            {weeklyData.days.map((d) => {
              const { weekday, day } = formatDayPill(d.dateKey);
              const stepPct =
                d.totalSteps > 0
                  ? Math.max(6, Math.round((d.totalSteps / maxDailySteps) * 100))
                  : 2;
              const screenPct =
                d.totalScreenMinutes > 0
                  ? Math.max(6, Math.round((d.totalScreenMinutes / maxDailyScreen) * 100))
                  : 2;
              return (
                <div
                  key={d.dateKey}
                  className="h-full min-w-0 flex flex-col justify-end items-center gap-2"
                >
                  <div className="w-full flex-1 flex items-end justify-center gap-1 sm:gap-1.5">
                    <div
                      title={`${d.dateKey}: ${d.totalSteps.toLocaleString()} steps`}
                      style={{ height: `${stepPct}%` }}
                      className="w-2.5 sm:w-4 rounded-t-sm bg-[#284B38] dark:bg-[#78977B]"
                    />
                    <div
                      title={`${d.dateKey}: ${formatDuration(d.totalScreenMinutes)}`}
                      style={{ height: `${screenPct}%` }}
                      className="w-2.5 sm:w-4 rounded-t-sm bg-[#B99755] dark:bg-[#DBC189]"
                    />
                  </div>
                  <div className="text-center">
                    <div className="text-[11px] font-medium text-[#343B35] dark:text-[#DDE3DC]">
                      {weekday}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                      {day}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Daily Cellular Data Trend */}
        <section className="lg:col-span-5 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6">
          <div className="pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
              Daily Cellular Data Consumption
            </h2>
            <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
              Mobile radio traffic by day across the 7-day report window.
            </p>
          </div>

          <div className="mt-5 space-y-3">
            {weeklyData.days.map((d) => {
              const pct =
                d.totalMobileDataMb > 0
                  ? Math.max(4, Math.round((d.totalMobileDataMb / maxDailyMobileMb) * 100))
                  : 0;
              const overCap = d.totalMobileDataMb > settings.dailyDataCapMb;
              return (
                <div key={d.dateKey} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#525F54] dark:text-[#A9B7AA]">
                      {formatDateShort(d.dateKey)}
                    </span>
                    <span className="font-mono tabular-nums font-medium text-[#343B35] dark:text-[#F2F0E8]">
                      {formatDataSize(d.totalMobileDataMb)}
                      {overCap && (
                        <span className="ml-1.5 text-[#8F3F3F] dark:text-[#E2A9A9] font-semibold">
                          (Over cap)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        overCap
                          ? 'bg-[#8F3F3F] dark:bg-[#C97B7B]'
                          : 'bg-[#9A7B3B] dark:bg-[#DBC189]'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Usage Patterns & Fitness Milestones */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-6 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <TrendingUp
              className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
              Detected Usage Patterns
            </h2>
          </div>

          <div className="divide-y divide-[#DEDCCF]/80 dark:divide-[#24352B]">
            <div className="py-3 first:pt-0">
              <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Peak Phone Window:{' '}
                <span className="font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
                  {weeklyData.peakUsageHour >= 0
                    ? formatHourLabel(weeklyData.peakUsageHour)
                    : 'No activity yet'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                {weeklyData.peakUsageHour >= 0
                  ? `Across the last 7 days, your highest concentration of foreground screen sessions occurs around ${formatHourLabel(
                      weeklyData.peakUsageHour
                    )}.`
                  : 'Log an app session or sync your device to reveal your peak usage hours.'}
              </p>
            </div>

            <div className="py-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] min-w-0">
                {weeklyData.topAppByData && (
                  <AppLogo
                    appId={weeklyData.topAppByData.appId}
                    name={weeklyData.topAppByData.name}
                    size="xs"
                  />
                )}
                <span className="truncate">
                  Highest Cellular Consumer:{' '}
                  {weeklyData.topAppByData?.name ?? 'None yet'}
                </span>
              </div>
              <p className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed tabular-nums">
                {weeklyData.topAppByData
                  ? `${weeklyData.topAppByData.name} consumed ${formatDataSize(
                      weeklyData.topAppByData.mobileDataMb
                    )} of cellular data over 7 days (${Math.round(
                      (weeklyData.topAppByData.mobileDataMb /
                        Math.max(1, weeklyData.totalMobileMb)) *
                        100
                    )}% of weekly mobile traffic).`
                  : 'No mobile data usage recorded yet.'}
              </p>
            </div>

            <div className="py-3 last:pb-0">
              <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Top 5 Time-Consuming Apps
              </div>
              <div className="mt-2.5 space-y-2.5">
                {weeklyData.topAppsByTime.length === 0 ? (
                  <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    No app sessions logged in the last 7 days yet.
                  </p>
                ) : (
                  weeklyData.topAppsByTime.map((app) => (
                    <div
                      key={app.appId}
                      className="flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <AppLogo appId={app.appId} name={app.name} size="sm" />
                        <span className="text-[#525F54] dark:text-[#A9B7AA] truncate">
                          <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                            {app.name}
                          </span>{' '}
                          ·{' '}
                          <span>{app.category}</span>
                        </span>
                      </div>
                      <span className="font-mono tabular-nums font-medium text-[#343B35] dark:text-[#F2F0E8] shrink-0">
                        {formatDuration(app.screenMinutes)} ·{' '}
                        {formatDataSize(app.mobileDataMb)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <Award
              className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
              Fitness &amp; Digital Balance Milestones
            </h2>
          </div>

          <div className="divide-y divide-[#DEDCCF]/80 dark:divide-[#24352B]">
            {milestones.map((m) => (
              <div
                key={m.title}
                className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    {m.title}
                  </div>
                  <div className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                    {m.detail}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    {m.metric}
                  </div>
                  <div
                    className={`mt-0.5 text-[11px] font-semibold ${
                      m.status === 'Achieved' || m.status === 'Within Cap'
                        ? 'text-[#284B38] dark:text-[#A8C2AA]'
                        : m.status === 'Over Cap'
                        ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                        : 'text-[#7E622B] dark:text-[#DBC189]'
                    }`}
                  >
                    {m.status}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Sleep & Recovery + Nutrition + Hydration (Stage 12 Phase 3) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-6 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <div className="flex items-center gap-2 min-w-0">
              <Moon
                className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                aria-hidden="true"
              />
              <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                Sleep &amp; Recovery
              </h2>
            </div>
            <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
              {sleepAvailable && sleep7
                ? `${formatConfidenceLabel(sleep7.confidence)} · ${sleep7.overnightDays}/7d`
                : 'No data'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Avg overnight sleep (7d)
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {sleepAvailable && sleep7 && sleep7.avgDurationMin !== null
                  ? formatSleepMinutes(sleep7.avgDurationMin)
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                {sleepAvailable && sleep7 && sleep7.overnightSessions > 0
                  ? `${sleep7.overnightSessions} overnight session${
                      sleep7.overnightSessions === 1 ? '' : 's'
                    }`
                  : 'No overnight logs'}
              </div>
            </div>

            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Naps total (separate)
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {sleepAvailable && sleep7
                  ? sleep7.napCount > 0
                    ? formatSleepMinutes(sleep7.totalNapMin)
                    : '—'
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                {sleepAvailable && sleep7 && sleep7.napCount > 0
                  ? `${sleep7.napCount} nap${sleep7.napCount === 1 ? '' : 's'} · excl. from avg`
                  : 'Excluded from overnight avg'}
              </div>
            </div>

            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Bedtime consistency
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {sleepAvailable && sleep7?.avgBedtimeHHMM
                  ? sleep7.avgBedtimeHHMM
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                {sleepAvailable && sleep7 && sleep7.bedtimeStdMin !== null
                  ? `±${sleep7.bedtimeStdMin} min spread`
                  : 'Needs more overnight logs'}
              </div>
            </div>

            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Efficiency &amp; quality
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {sleepAvailable && sleep7 && sleep7.avgEfficiencyPct !== null
                  ? `${sleep7.avgEfficiencyPct}%`
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                {sleepAvailable && sleep7 && sleep7.avgQuality !== null
                  ? `Quality ${sleep7.avgQuality}/5 (${sleep7.qualityCount})`
                  : 'Quality: —'}
              </div>
            </div>
          </div>

          {sleepAvailable && sleepMeta && (
            <p className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
              Provenance: {sleepMeta.measuredSessions} measured · {sleepMeta.userReportedSessions}{' '}
              user-reported · {sleepMeta.estimatedSessions} estimated.
            </p>
          )}

          <div className="pt-3 border-t border-[#DEDCCF]/80 dark:border-[#24352B] space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Recovery observation
              </span>
              <span className="text-[#284B38] dark:text-[#A8C2AA] font-medium">
                {recovery ? RECOVERY_STATUS_LABELS[recovery.status] ?? 'No data' : 'No data'}
              </span>
            </div>
            {recovery && recovery.indicators.length > 0 ? (
              <ul className="space-y-1 text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                {recovery.indicators.slice(0, 3).map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                No data — log more sleep, hydration, and activity days to surface descriptive patterns.
              </p>
            )}
            {recovery && recovery.limitations.length > 0 && (
              <p className="text-[11px] text-[#7E622B] dark:text-[#DBC189]">
                {recovery.limitations[0]}
              </p>
            )}
          </div>
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B]">
            <div className="flex items-center gap-2 min-w-0">
              <Utensils
                className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189] shrink-0"
                aria-hidden="true"
              />
              <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                Nutrition Insights
              </h2>
            </div>
            <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
              {macros7
                ? `${macros7.logsWithAnyMacro}/${macros7.intakeLogCount} meals with macros`
                : 'No data'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {MACRO_FIELD_KEYS.map((key) => {
              const entry = macros7?.byField[key];
              const meta = MACRO_LABELS[key];
              const hasReported = Boolean(
                entry && entry.reportedCount > 0 && entry.averagePerReported !== null
              );
              return (
                <div
                  key={key}
                  className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3"
                >
                  <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                    {meta.label}
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    {hasReported && entry
                      ? `${entry.averagePerReported}${meta.unit} avg`
                      : '—'}
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                    {hasReported && entry
                      ? `${entry.total}${meta.unit} · ${entry.reportedCount}/${macros7?.intakeLogCount ?? 0} (${entry.coveragePct}%)`
                      : 'No data'}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#DEDCCF]/80 dark:border-[#24352B] text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                User-reported meal timing
              </div>
              <p className="text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                {mealTiming && mealTiming.actualTimedMeals > 0
                  ? `${mealTiming.avgFirstMealHHMM ?? '—'} – ${
                      mealTiming.avgLastMealHHMM ?? '—'
                    }${
                      mealTiming.avgEatingSpanMin !== null
                        ? ` (${formatDuration(mealTiming.avgEatingSpanMin)} span, ${
                            mealTiming.timedSpanDays
                          }d)`
                        : ''
                    }`
                  : 'No data (estimated/logged times excluded)'}
              </p>
              {mealTiming && (
                <p className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                  {mealTiming.actualTimedMeals} reported · {mealTiming.estimatedOrLoggedOnlyMeals}{' '}
                  estimated/logged · {mealTiming.untimedMeals} untimed
                </p>
              )}
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Source provenance
              </div>
              <p className="text-[#525F54] dark:text-[#A9B7AA]">
                {nutrProv
                  ? `${nutrProv.labelOrUserEnteredCount} label/user-entered · ${nutrProv.estimatedCount} estimated · ${nutrProv.unspecifiedCount} unspecified`
                  : 'No data'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#DEDCCF]/80 dark:border-[#24352B] text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Food groups
              </div>
              <p className="text-[#525F54] dark:text-[#A9B7AA]">
                {foodGroups.length > 0
                  ? foodGroups
                      .slice(0, 5)
                      .map((g) => `${g.tag} (${g.count}x, ${g.sharePct}%)`)
                      .join(', ')
                  : 'No data'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Frequent ingredients
              </div>
              <p className="text-[#525F54] dark:text-[#A9B7AA]">
                {topIngredients.length > 0
                  ? topIngredients
                      .slice(0, 6)
                      .map((i) => `${i.name} (${i.count}x)`)
                      .join(', ')
                  : 'No data'}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Compact 7-day Hydration Summary */}
      <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B]">
          <div className="flex items-center gap-2">
            <Droplets
              className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
              aria-hidden="true"
            />
            <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
              Hydration Summary (7d)
            </h2>
          </div>
          <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
            {hyd7 ? `${formatConfidenceLabel(hyd7.confidence)} · ${hyd7.loggedDays}/7d` : 'No data'}
          </span>
        </div>
        {hyd7 && hyd7.loggedDays > 0 ? (
          <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">Avg effective</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {hyd7.avgEffectiveMl !== null
                  ? `${(hyd7.avgEffectiveMl / 1000).toFixed(2)} L`
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                Raw {hyd7.avgRawMl !== null ? `${(hyd7.avgRawMl / 1000).toFixed(2)} L` : '—'}
              </div>
            </div>
            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">Goal consistency</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {hyd7.goalPct !== null ? `${hyd7.goalPct}%` : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                {hyd7.goalMetDays}/{hyd7.loggedDays} logged days
              </div>
            </div>
            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">Longest dry gap</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                {hyd7.maxDryGapMin !== null ? formatDuration(hyd7.maxDryGapMin) : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                {hyd7.timedGapDays} timed day{hyd7.timedGapDays === 1 ? '' : 's'}
              </div>
            </div>
            <div className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-3.5">
              <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">Top fluid mix</div>
              <div className="mt-1 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] leading-snug">
                {fluidMix.length > 0
                  ? fluidMix
                      .slice(0, 2)
                      .map((f) => `${f.title} ${f.sharePct}%`)
                      .join(', ')
                  : '—'}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                Sugary {hyd7.sugaryCount} · Caffeine {hyd7.caffeineCount} · Alcohol {hyd7.alcoholCount}
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#525F54] dark:text-[#A9B7AA]">
            No data — log drinks across the week to populate hydration averages and fluid mix.
          </p>
        )}
      </section>
    </div>
  );
}
