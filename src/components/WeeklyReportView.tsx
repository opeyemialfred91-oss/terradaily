import { useMemo } from 'react';
import { Award, Download, TrendingUp } from 'lucide-react';
import {
  formatDataSize,
  formatDateShort,
  formatDayPill,
  formatDuration,
  formatHourLabel,
} from '../lib/formatters';
import {
  AppDailyUsage,
  DailySnapshot,
  UserSettings,
} from '../types/telemetry';
import { AppLogo } from './AppLogo';

interface WeeklyReportViewProps {
  dateKeys: string[];
  snapshots: Record<string, DailySnapshot>;
  appUsagesByDate: Record<string, AppDailyUsage[]>;
  settings: UserSettings;
}

export function WeeklyReportView({
  dateKeys,
  snapshots,
  appUsagesByDate,
  settings,
}: WeeklyReportViewProps) {
  const weeklyData = useMemo(() => {
    const days = dateKeys.map((dk) => snapshots[dk]).filter(Boolean);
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

    for (const dk of dateKeys) {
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
  }, [dateKeys, snapshots, appUsagesByDate, settings.dailyStepGoal]);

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
        },
        null,
        2
      );
    } else {
      mime = 'text/csv';
      const header =
        'dateKey,steps,distanceKm,activeMinutes,caloriesKcal,screenMinutes,mobileDataMb,wifiDataMb';
      const rows = weeklyData.days.map(
        (d) =>
          `${d.dateKey},${d.totalSteps},${d.distanceKm},${d.activeMinutes},${d.caloriesKcal},${d.totalScreenMinutes},${d.totalMobileDataMb},${d.totalWifiDataMb}`
      );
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
    </div>
  );
}
