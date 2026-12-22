import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronRight,
  Clock,
  Plus,
  Search,
  Signal,
  SlidersHorizontal,
  Wifi,
  X,
} from 'lucide-react';
import {
  formatDataSize,
  formatDateShort,
  formatDuration,
  formatHourLabel,
} from '../lib/formatters';
import {
  AppCategory,
  AppDailyUsage,
  DailySnapshot,
  TrackedAppConfig,
  UserSettings,
} from '../types/telemetry';
import { AppLogo } from './AppLogo';
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';

export type AppsToolSpace = 'apps' | 'trends' | 'log';

interface AppAnalyticsViewProps {
  snapshot: DailySnapshot;
  appUsages: AppDailyUsage[];
  trackedApps: TrackedAppConfig[];
  settings: UserSettings;
  onUpdateAppLimits: (
    appId: string,
    dailyTimeLimitMin: number,
    dailyDataCapMb: number
  ) => void;
  onOpenLogModal: () => void;
}

type SortKey =
  | 'screenMinutes'
  | 'mobileData'
  | 'backgroundDataMb'
  | 'wifiDataMb'
  | 'launches';
type HourlyMetricMode = 'screen' | 'data';

const CATEGORIES: ('All' | AppCategory)[] = [
  'All',
  'Streaming',
  'Social',
  'Messaging',
  'Productivity',
  'Navigation',
  'Fitness',
  'Gaming',
  'Utilities',
];

const WAKING_DAY_MINUTES = 16 * 60;

export function AppAnalyticsView({
  snapshot,
  appUsages,
  trackedApps,
  settings,
  onUpdateAppLimits,
  onOpenLogModal,
}: AppAnalyticsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | AppCategory>('All');
  const [sortBy, setSortBy] = useState<SortKey>('screenMinutes');
  const [hourlyMode, setHourlyMode] = useState<HourlyMetricMode>('screen');
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [activeSpace, setActiveSpace] = useState<AppsToolSpace | null>(null);

  const appConfigMap = useMemo(() => {
    const map = new Map<string, TrackedAppConfig>();
    for (const app of trackedApps) {
      map.set(app.appId, app);
    }
    return map;
  }, [trackedApps]);

  const usageTotals = useMemo(() => {
    let launches = 0;
    let foregroundMb = 0;
    let backgroundMb = 0;
    let topBgApp: { name: string; bgMb: number } | null = null;

    for (const item of appUsages) {
      launches += item.launches;
      foregroundMb += item.foregroundDataMb;
      backgroundMb += item.backgroundDataMb;
      if (!topBgApp || item.backgroundDataMb > topBgApp.bgMb) {
        if (item.backgroundDataMb > 0) {
          topBgApp = { name: item.name, bgMb: item.backgroundDataMb };
        }
      }
    }

    return {
      launches,
      foregroundMb,
      backgroundMb,
      topBgApp,
    };
  }, [appUsages]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      AppCategory,
      {
        category: AppCategory;
        minutes: number;
        mobileMb: number;
        bgMb: number;
        wifiMb: number;
      }
    >();

    for (const app of appUsages) {
      const mobileMb = app.foregroundDataMb + app.backgroundDataMb;
      const cur = map.get(app.category) ?? {
        category: app.category,
        minutes: 0,
        mobileMb: 0,
        bgMb: 0,
        wifiMb: 0,
      };
      cur.minutes += app.screenMinutes;
      cur.mobileMb += mobileMb;
      cur.bgMb += app.backgroundDataMb;
      cur.wifiMb += app.wifiDataMb;
      map.set(app.category, cur);
    }

    return Array.from(map.values())
      .filter((c) => c.minutes > 0 || c.mobileMb > 0)
      .sort((a, b) => b.minutes - a.minutes || b.mobileMb - a.mobileMb)
      .slice(0, 5);
  }, [appUsages]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appUsages
      .filter((app) => {
        if (selectedCategory !== 'All' && app.category !== selectedCategory) {
          return false;
        }
        if (!q) return true;
        const cfg = appConfigMap.get(app.appId);
        return (
          app.name.toLowerCase().includes(q) ||
          app.category.toLowerCase().includes(q) ||
          (cfg?.packageName.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'mobileData') {
          return (
            b.foregroundDataMb +
            b.backgroundDataMb -
            (a.foregroundDataMb + a.backgroundDataMb)
          );
        }
        return b[sortBy] - a[sortBy];
      });
  }, [appUsages, selectedCategory, searchQuery, sortBy, appConfigMap]);

  const hourlySeries =
    hourlyMode === 'screen'
      ? snapshot.hourlyScreenMinutes
      : snapshot.hourlyMobileDataMb;

  const maxHourlyVal = Math.max(1, ...hourlySeries);
  const peakHourIdx = hourlySeries.indexOf(Math.max(...hourlySeries));
  const activeHourIdx = hoveredHour !== null ? hoveredHour : peakHourIdx;

  const selectedApp = useMemo(
    () => appUsages.find((a) => a.appId === selectedAppId) ?? null,
    [appUsages, selectedAppId]
  );
  const selectedAppConfig = selectedApp
    ? appConfigMap.get(selectedApp.appId) ?? null
    : null;

  const screenBudgetPct = Math.round(
    (snapshot.totalScreenMinutes / Math.max(1, settings.dailyScreenLimitMin)) * 100
  );
  const dataBudgetPct = Math.round(
    (snapshot.totalMobileDataMb / Math.max(1, settings.dailyDataCapMb)) * 100
  );
  const wakingDayPct = Math.min(
    100,
    Math.round((snapshot.totalScreenMinutes / WAKING_DAY_MINUTES) * 100)
  );
  const avgMinutesPerOpen =
    usageTotals.launches > 0
      ? Math.round((snapshot.totalScreenMinutes / usageTotals.launches) * 10) / 10
      : 0;
  const totalTrafficMb = snapshot.totalWifiDataMb + snapshot.totalMobileDataMb;
  const wifiOffloadPct =
    totalTrafficMb > 0
      ? Math.round((snapshot.totalWifiDataMb / totalTrafficMb) * 100)
      : 0;
  const bgDrainSharePct =
    snapshot.totalMobileDataMb > 0
      ? Math.round((usageTotals.backgroundMb / snapshot.totalMobileDataMb) * 100)
      : 0;

  const toolSpaces = useMemo<ToolSpaceItem<AppsToolSpace>[]>(
    () => [
      {
        id: 'apps',
        title: 'Installed Apps',
        description:
          'Inspect every app, sort by screen time or background data, and set daily limits.',
        artwork: 'apps_list',
        statText: `${appUsages.length} apps`,
        tone: 'emerald',
      },
      {
        id: 'trends',
        title: 'Categories & 24h Rhythm',
        description:
          'See which categories use your attention and inspect hour-by-hour activity.',
        artwork: 'apps_trends',
        statText: `Peak ${formatHourLabel(peakHourIdx)}`,
        tone: 'sky',
      },
      {
        id: 'log',
        title: 'Log & Import Usage',
        description:
          'Add an app session manually or record screen time and cellular data.',
        artwork: 'apps_log',
        statText: `${usageTotals.launches} opens`,
        tone: 'amber',
      },
    ],
    [appUsages.length, peakHourIdx, usageTotals.launches]
  );

  const activeSpaceMeta =
    toolSpaces.find((space) => space.id === activeSpace) ?? null;

  return (
    <div className="space-y-6 animate-terra-fade-in">
      {!activeSpaceMeta ? (
        <>
          {/* Page Intro */}
          <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div className="min-w-0">
                <h1 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] text-balance">
                  24h Screen Time &amp; Mobile Data Usage
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                  Exact time spent per app, foreground vs. background cellular consumption, and Wi-Fi offload for{' '}
                  {formatDateShort(snapshot.dateKey)}.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="flex items-center gap-2 text-xs text-[#525F54] dark:text-[#A9B7AA] whitespace-nowrap">
                  <span className="font-mono tabular-nums text-[#343B35] dark:text-[#F2F0E8] font-semibold">
                    {appUsages.length} apps tracked
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {usageTotals.launches} opens
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogModal}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Log App Session</span>
                </button>
              </div>
            </div>
          </section>

          {/* 4-column Screen Time & Mobile Data Accuracy Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                  <span>Screen Time (24h)</span>
                  <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                </div>
                <div className="mt-2.5 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                  {formatDuration(snapshot.totalScreenMinutes)}
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <div className="h-1.5 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, screenBudgetPct)}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      screenBudgetPct > 100
                        ? 'bg-[#8F3F3F] dark:bg-[#C97B7B]'
                        : 'bg-[#284B38] dark:bg-[#78977B]'
                    }`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                  <span>{wakingDayPct}% of 16h day</span>
                  <span
                    className={
                      screenBudgetPct > 100
                        ? 'text-[#8F3F3F] dark:text-[#E2A9A9] font-semibold'
                        : 'text-[#284B38] dark:text-[#A8C2AA] font-semibold'
                    }
                  >
                    {screenBudgetPct}% of {formatDuration(settings.dailyScreenLimitMin)} limit
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#7E622B] dark:text-[#DBC189]">
                  <span>Mobile Data (Cellular)</span>
                  <Signal className="w-4 h-4 shrink-0" aria-hidden="true" />
                </div>
                <div className="mt-2.5 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                  {formatDataSize(snapshot.totalMobileDataMb)}
                </div>
              </div>
              <div className="mt-4 space-y-2">
                <div className="h-1.5 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, dataBudgetPct)}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      dataBudgetPct > 100
                        ? 'bg-[#8F3F3F] dark:bg-[#C97B7B]'
                        : 'bg-[#9A7B3B] dark:bg-[#DBC189]'
                    }`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                  <span>{Math.round(usageTotals.foregroundMb)} MB active</span>
                  <span
                    className={
                      dataBudgetPct > 100
                        ? 'text-[#8F3F3F] dark:text-[#E2A9A9] font-semibold'
                        : 'text-[#7E622B] dark:text-[#DBC189] font-semibold'
                    }
                  >
                    {dataBudgetPct}% of {formatDataSize(settings.dailyDataCapMb)} cap
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#7E622B] dark:text-[#DBC189]">
                  <span>Background Data Drain</span>
                  <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
                </div>
                <div className="mt-2.5 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                  {formatDataSize(usageTotals.backgroundMb)}
                </div>
              </div>
              <div className="mt-4 space-y-1 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                <div>{bgDrainSharePct}% of cellular used in background</div>
                <div className="truncate">
                  {usageTotals.topBgApp
                    ? `Top drain: ${usageTotals.topBgApp.name} (${Math.round(
                        usageTotals.topBgApp.bgMb
                      )} MB)`
                    : 'No silent cellular drain recorded'}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                  <span>Wi-Fi Offload &amp; Opens</span>
                  <Wifi className="w-4 h-4 shrink-0" aria-hidden="true" />
                </div>
                <div className="mt-2.5 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                  {formatDataSize(snapshot.totalWifiDataMb)}
                </div>
              </div>
              <div className="mt-4 space-y-1 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                <div>{wifiOffloadPct}% of all device traffic on Wi-Fi</div>
                <div>
                  {usageTotals.launches > 0
                    ? `${avgMinutesPerOpen} min/open · peak ${formatHourLabel(peakHourIdx)}`
                    : 'Waiting for first app session'}
                </div>
              </div>
            </div>
          </div>

          {/* App Usage Tool Spaces */}
          <ToolSpaceLauncherGrid
            heading="App Usage & Data Tools"
            subheading="Open an interactive space below to inspect installed apps, view hourly patterns, or log a new session."
            items={toolSpaces}
            onSelect={(id) => setActiveSpace(id)}
          />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={toolSpaces}
          parentTab="apps"
          onSelectTool={(id) => setActiveSpace(id)}
          onBack={() => setActiveSpace(null)}
          backLabel="Back to App Summary"
        >
          {activeSpaceMeta.id === 'trends' && (
            <div className="space-y-6">
              {/* Category Time & Cellular Share Breakdown */}
              {categoryBreakdown.length > 0 && (
                <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                        Where Your Screen Time &amp; Mobile Data Went
                      </h2>
                      <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                        Tap any category to open it inside Installed Apps.
                      </p>
                    </div>
                    {selectedCategory !== 'All' && (
                      <button
                        type="button"
                        onClick={() => setSelectedCategory('All')}
                        className="min-h-[44px] px-3 -my-2 rounded-full text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        Show All Categories
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {categoryBreakdown.map((item) => {
                      const timeSharePct =
                        snapshot.totalScreenMinutes > 0
                          ? Math.round((item.minutes / snapshot.totalScreenMinutes) * 100)
                          : 0;
                      const isSelected = selectedCategory === item.category;
                      return (
                        <button
                          key={item.category}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedCategory(isSelected ? 'All' : item.category);
                            if (!isSelected) {
                              setActiveSpace('apps');
                            }
                          }}
                          className={`min-h-[44px] text-left rounded-2xl border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                            isSelected
                              ? 'border-[#284B38] dark:border-[#78977B] bg-[#E6EFE6]/75 dark:bg-[#1E3125]/75'
                              : 'border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] hover:border-[#78977B]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] truncate">
                              {item.category}
                            </span>
                            <span className="font-mono tabular-nums text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] shrink-0">
                              {timeSharePct}% time
                            </span>
                          </div>
                          <div className="mt-2.5 h-1.5 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
                            <div
                              style={{ width: `${Math.max(8, timeSharePct)}%` }}
                              className="h-full rounded-full bg-[#284B38] dark:bg-[#78977B]"
                            />
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                            <span>{formatDuration(item.minutes)}</span>
                            <span className="text-[#7E622B] dark:text-[#DBC189]">
                              {formatDataSize(item.mobileMb)} cell
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 24-Hour Hourly Timeline Chart */}
              <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#DEDCCF] dark:border-[#24352B]">
                  <div>
                    <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                      24-Hour Hourly Distribution
                    </h2>
                    <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                      {formatHourLabel(activeHourIdx)} —{' '}
                      <span className="font-mono font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        {formatDuration(snapshot.hourlyScreenMinutes[activeHourIdx] ?? 0)}
                      </span>{' '}
                      screen time ·{' '}
                      <span className="font-mono font-semibold text-[#7E622B] dark:text-[#DBC189]">
                        {formatDataSize(snapshot.hourlyMobileDataMb[activeHourIdx] ?? 0)}
                      </span>{' '}
                      mobile data
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Hourly metric mode"
                    className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] border border-[#DEDCCF] dark:border-[#24352B] self-start sm:self-auto"
                  >
                    <button
                      type="button"
                      aria-pressed={hourlyMode === 'screen'}
                      onClick={() => setHourlyMode('screen')}
                      className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        hourlyMode === 'screen'
                          ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#F2F0E8] shadow-xs'
                          : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                      }`}
                    >
                      Screen Time (min)
                    </button>
                    <button
                      type="button"
                      aria-pressed={hourlyMode === 'data'}
                      onClick={() => setHourlyMode('data')}
                      className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        hourlyMode === 'data'
                          ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#F2F0E8] shadow-xs'
                          : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                      }`}
                    >
                      Mobile Data (MB)
                    </button>
                  </div>
                </div>

                <div className="mt-5">
                  <div className="h-44 flex items-end gap-0.5 sm:gap-1.5">
                    {hourlySeries.map((val, hour) => {
                      const pct = val > 0 ? Math.max(6, Math.round((val / maxHourlyVal) * 100)) : 2;
                      const isHighlighted = hour === activeHourIdx && val > 0;
                      return (
                        <button
                          key={hour}
                          type="button"
                          onMouseEnter={() => setHoveredHour(hour)}
                          onFocus={() => setHoveredHour(hour)}
                          onClick={() => setHoveredHour(hour)}
                          aria-label={`${formatHourLabel(hour)}: ${
                            hourlyMode === 'screen'
                              ? formatDuration(val)
                              : formatDataSize(val)
                          }`}
                          className="flex-1 min-w-0 h-full flex flex-col justify-end group rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          <div
                            style={{ height: `${pct}%` }}
                            className={`w-full rounded-t-sm transition-colors duration-150 ${
                              hourlyMode === 'screen'
                                ? isHighlighted
                                  ? 'bg-[#284B38] dark:bg-[#A8C2AA]'
                                  : 'bg-[#78977B]/55 dark:bg-[#78977B]/45 group-hover:bg-[#284B38]/80 dark:group-hover:bg-[#91AD94]'
                                : isHighlighted
                                ? 'bg-[#7E622B] dark:bg-[#DBC189]'
                                : 'bg-[#B99755]/55 dark:bg-[#B99755]/45 group-hover:bg-[#7E622B]/80 dark:group-hover:bg-[#DBC189]'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                    <span>00:00</span>
                    <span>06:00</span>
                    <span>12:00</span>
                    <span>18:00</span>
                    <span>23:00</span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeSpaceMeta.id === 'apps' && (
            <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] overflow-hidden">
              <div className="p-4 sm:p-6 border-b border-[#DEDCCF] dark:border-[#24352B] space-y-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                      All Phone Applications
                    </h2>
                    <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      Tap any application row to inspect its 24-hour curve and set daily screen-time or cellular data limits.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full md:w-auto">
                    <div className="relative flex-1 sm:w-56">
                      <Search
                        className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search apps or package..."
                        aria-label="Search phone applications"
                        className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-xs sm:text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <SlidersHorizontal
                        className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0"
                        aria-hidden="true"
                      />
                      <select
                        aria-label="Sort applications by"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortKey)}
                        className="flex-1 sm:flex-initial min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                      >
                        <option value="screenMinutes">Sort: Screen Time</option>
                        <option value="mobileData">Sort: Mobile Data</option>
                        <option value="backgroundDataMb">Sort: Background Data</option>
                        <option value="wifiDataMb">Sort: Wi-Fi Traffic</option>
                        <option value="launches">Sort: Launches</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Category Interactive Filter Buttons */}
                <div
                  role="group"
                  aria-label="Filter by app category"
                  className="flex items-center gap-1.5 overflow-x-auto pb-1"
                >
                  {CATEGORIES.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedCategory(cat)}
                        className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                          active
                            ? 'bg-[#284B38] dark:bg-[#78977B] text-[#F6F5EF] dark:text-[#0D1611]'
                            : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Empty State */}
              {filteredApps.length === 0 ? (
                <div className="p-8 sm:p-10 text-center space-y-3">
                  <p className="font-[family-name:var(--font-botanical)] text-base font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    {appUsages.length === 0
                      ? 'No device activity synced for this day yet'
                      : 'No applications match your filter'}
                  </p>
                  <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] max-w-md mx-auto leading-relaxed">
                    {appUsages.length === 0
                      ? 'All app timers and cellular data counters start at 0 until you log an app session or sync your device.'
                      : 'Adjust your search query or log a new app usage session for this 24-hour window.'}
                  </p>
                  <button
                    type="button"
                    onClick={onOpenLogModal}
                    className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Log App Session
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#DEDCCF]/80 dark:divide-[#24352B]">
                  {/* Desktop Column Header */}
                  <div className="hidden lg:grid lg:grid-cols-12 gap-4 px-6 py-3 text-[11px] font-semibold text-[#525F54] dark:text-[#A9B7AA] bg-[#F6F5EF] dark:bg-[#0D1611]">
                    <div className="col-span-4">Application</div>
                    <div className="col-span-2 text-right">Screen Time</div>
                    <div className="col-span-3 text-right">Mobile Data (FG / BG)</div>
                    <div className="col-span-1 text-right">Wi-Fi</div>
                    <div className="col-span-2 text-right">Opens &amp; Caps</div>
                  </div>

                  {filteredApps.map((app) => {
                    const cfg = appConfigMap.get(app.appId);
                    const accent = cfg?.accentColor ?? '#284B38';
                    const totalMobileMb = app.foregroundDataMb + app.backgroundDataMb;
                    const bgPct =
                      totalMobileMb > 0
                        ? Math.round((app.backgroundDataMb / totalMobileMb) * 100)
                        : 0;
                    const timeSharePct =
                      snapshot.totalScreenMinutes > 0
                        ? Math.round((app.screenMinutes / snapshot.totalScreenMinutes) * 100)
                        : 0;
                    const timeLimit = cfg?.dailyTimeLimitMin ?? 0;
                    const dataCap = cfg?.dailyDataCapMb ?? 0;
                    const overTime = timeLimit > 0 && app.screenMinutes > timeLimit;
                    const overData = dataCap > 0 && totalMobileMb > dataCap;
                    const avgSession =
                      app.launches > 0
                        ? Math.round((app.screenMinutes / app.launches) * 10) / 10
                        : 0;

                    return (
                      <button
                        key={app.appId}
                        type="button"
                        onClick={() => setSelectedAppId(app.appId)}
                        className="w-full min-h-[44px] text-left px-4 sm:px-6 py-4 hover:bg-[#F6F5EF] dark:hover:bg-[#1E2C23]/60 transition-colors grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        {/* App Logo & Package Metadata */}
                        <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                          <AppLogo
                            appId={app.appId}
                            name={app.name}
                            packageName={cfg?.packageName}
                            accentColor={accent}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] truncate">
                                {app.name}
                              </span>
                              {(overTime || overData) && (
                                <span className="text-[11px] font-semibold text-[#8F3F3F] dark:text-[#E2A9A9] whitespace-nowrap shrink-0">
                                  · Over Cap
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                              {app.category} · {cfg?.packageName ?? app.appId}
                            </div>
                          </div>
                        </div>

                        {/* Screen Time + Day Share Bar */}
                        <div className="lg:col-span-2 flex lg:block items-center justify-between gap-3 lg:text-right">
                          <span className="lg:hidden text-xs text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                            Screen Time
                          </span>
                          <div className="min-w-0 flex-1 max-w-[10.5rem] lg:max-w-none lg:w-full text-right">
                            <div className="font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              {formatDuration(app.screenMinutes)}
                            </div>
                            <div className="mt-1 h-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
                              <div
                                style={{ width: `${Math.max(4, timeSharePct)}%` }}
                                className={`h-full rounded-full ${
                                  overTime
                                    ? 'bg-[#8F3F3F] dark:bg-[#C97B7B]'
                                    : 'bg-[#284B38] dark:bg-[#78977B]'
                                }`}
                              />
                            </div>
                            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                              {timeSharePct}% of today
                              {timeLimit > 0 ? ` · cap ${formatDuration(timeLimit)}` : ''}
                            </div>
                          </div>
                        </div>

                        {/* Mobile Data + Foreground/Background Split */}
                        <div className="lg:col-span-3 flex lg:block items-center justify-between gap-3 lg:text-right">
                          <span className="lg:hidden text-xs text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                            Mobile Data
                          </span>
                          <div className="min-w-0 flex-1 max-w-[11.5rem] lg:max-w-none lg:w-full text-right">
                            <div className="font-mono tabular-nums text-sm font-semibold text-[#7E622B] dark:text-[#DBC189]">
                              {formatDataSize(totalMobileMb)}
                            </div>
                            <div className="mt-1 h-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden flex justify-end">
                              <div
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.round(
                                      (totalMobileMb /
                                        Math.max(1, snapshot.totalMobileDataMb)) *
                                        100
                                    )
                                  )}%`,
                                }}
                                className={`h-full rounded-full ${
                                  overData
                                    ? 'bg-[#8F3F3F] dark:bg-[#C97B7B]'
                                    : 'bg-[#9A7B3B] dark:bg-[#DBC189]'
                                }`}
                              />
                            </div>
                            <div className="mt-1 text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                              {Math.round(app.foregroundDataMb)} FG ·{' '}
                              <span
                                className={
                                  bgPct >= 40
                                    ? 'text-[#7E622B] dark:text-[#DBC189] font-semibold'
                                    : ''
                                }
                              >
                                {Math.round(app.backgroundDataMb)} BG MB ({bgPct}%)
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Wi-Fi Traffic */}
                        <div className="lg:col-span-1 flex lg:block items-center justify-between gap-3 lg:text-right">
                          <span className="lg:hidden text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            Wi-Fi
                          </span>
                          <div className="font-mono tabular-nums text-sm text-[#343B35] dark:text-[#DDE3DC]">
                            {formatDataSize(app.wifiDataMb)}
                          </div>
                        </div>

                        {/* Launches & Data Cap */}
                        <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-3">
                          <span className="lg:hidden text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            Opens &amp; Cap
                          </span>
                          <div className="flex items-center gap-2.5">
                            <div className="text-right">
                              <div className="font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                                {app.launches} opens
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                                {avgSession > 0 ? `${avgSession}m avg` : '0m avg'}
                                {dataCap > 0 ? ` · cap ${formatDataSize(dataCap)}` : ''}
                              </div>
                            </div>
                            <ChevronRight
                              className="w-4 h-4 text-[#78977B] shrink-0"
                              aria-hidden="true"
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeSpaceMeta.id === 'log' && (
            <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-7 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                    Record Screen Time &amp; Data Usage
                  </h2>
                  <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] max-w-2xl leading-relaxed">
                    Log an individual app session for {formatDateShort(snapshot.dateKey)}, update foreground or background cellular MB, or capture Wi-Fi usage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogModal}
                  className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Open App Session Logger</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#DEDCCF] dark:border-[#24352B]">
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-4">
                  <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Daily Screen Goal
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    {formatDuration(settings.dailyScreenLimitMin)}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-4">
                  <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Daily Cellular Cap
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#7E622B] dark:text-[#DBC189]">
                    {formatDataSize(settings.dailyDataCapMb)}
                  </div>
                </div>
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-4">
                  <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Logged Today
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-base font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                    {appUsages.length} apps · {usageTotals.launches} opens
                  </div>
                </div>
              </div>
            </section>
          )}
        </ToolSpaceShell>
      )}

      {/* Per-App 24-Hour Detail Drawer Modal */}
      {selectedApp && (
        <AppDetailModal
          app={selectedApp}
          config={selectedAppConfig}
          onClose={() => setSelectedAppId(null)}
          onSaveLimits={(timeLimit, dataCap) => {
            onUpdateAppLimits(selectedApp.appId, timeLimit, dataCap);
            setSelectedAppId(null);
          }}
        />
      )}
    </div>
  );
}

function AppDetailModal({
  app,
  config,
  onClose,
  onSaveLimits,
}: {
  app: AppDailyUsage;
  config: TrackedAppConfig | null;
  onClose: () => void;
  onSaveLimits: (timeLimitMin: number, dataCapMb: number) => void;
}) {
  const [timeLimit, setTimeLimit] = useState(
    String(config?.dailyTimeLimitMin ?? 0)
  );
  const [dataCap, setDataCap] = useState(String(config?.dailyDataCapMb ?? 0));

  useEffect(() => {
    setTimeLimit(String(config?.dailyTimeLimitMin ?? 0));
    setDataCap(String(config?.dailyDataCapMb ?? 0));
  }, [app.appId, config?.dailyTimeLimitMin, config?.dailyDataCapMb]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const maxHourMin = Math.max(1, ...app.hourlyMinutes);
  const totalMobile = app.foregroundDataMb + app.backgroundDataMb;
  const bgPct =
    totalMobile > 0 ? Math.round((app.backgroundDataMb / totalMobile) * 100) : 0;
  const wakingPct = Math.min(
    100,
    Math.round((app.screenMinutes / WAKING_DAY_MINUTES) * 100)
  );
  const avgOpenMin =
    app.launches > 0
      ? Math.round((app.screenMinutes / app.launches) * 10) / 10
      : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-detail-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0D1611]/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-6 max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <AppLogo
              appId={app.appId}
              name={app.name}
              packageName={config?.packageName}
              accentColor={config?.accentColor}
              size="lg"
            />
            <div className="min-w-0">
              <h3
                id="app-detail-title"
                className="font-[family-name:var(--font-botanical)] text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] truncate"
              >
                {app.name}
              </h3>
              <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                {app.category} · {config?.packageName ?? app.appId} ·{' '}
                {formatDateShort(app.dateKey)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application details"
            className="min-h-[44px] min-w-[44px] -mr-1.5 -mt-1 rounded-full flex items-center justify-center text-[#525F54] hover:text-[#343B35] dark:text-[#A9B7AA] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-[#DEDCCF] dark:border-[#24352B] py-4">
          <div>
            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              24h Screen Time
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              {formatDuration(app.screenMinutes)}
            </div>
            <div className="text-[11px] font-mono text-[#525F54] dark:text-[#A9B7AA]">
              {wakingPct}% of waking day
            </div>
          </div>
          <div>
            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              Cellular Total
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#7E622B] dark:text-[#DBC189]">
              {formatDataSize(totalMobile)}
            </div>
            <div className="text-[11px] font-mono text-[#525F54] dark:text-[#A9B7AA]">
              {Math.round(app.foregroundDataMb)} FG · {Math.round(app.backgroundDataMb)} BG
            </div>
          </div>
          <div>
            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              Background Share
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#7E622B] dark:text-[#DBC189]">
              {bgPct}%
            </div>
            <div className="text-[11px] font-mono text-[#525F54] dark:text-[#A9B7AA]">
              {formatDataSize(app.backgroundDataMb)} silent
            </div>
          </div>
          <div>
            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              Wi-Fi &amp; Opens
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-[#284B38] dark:text-[#A8C2AA]">
              {formatDataSize(app.wifiDataMb)}
            </div>
            <div className="text-[11px] font-mono text-[#525F54] dark:text-[#A9B7AA]">
              {app.launches} opens · {avgOpenMin}m avg
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-[#343B35] dark:text-[#DDE3DC] mb-3">
            Hourly Activity (00:00 – 23:00)
          </div>
          <div className="h-28 flex items-end gap-0.5 sm:gap-1">
            {app.hourlyMinutes.map((mins, h) => {
              const pct = Math.max(4, Math.round((mins / maxHourMin) * 100));
              return (
                <div
                  key={h}
                  title={`${formatHourLabel(h)}: ${mins}m · ${Math.round(
                    app.hourlyDataMb[h] ?? 0
                  )} MB`}
                  style={{ height: `${pct}%` }}
                  className="flex-1 rounded-t-xs bg-[#284B38]/80 dark:bg-[#78977B]/85"
                />
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
            <span>00:00</span>
            <span>12:00</span>
            <span>23:00</span>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSaveLimits(
              Math.max(0, Number(timeLimit) || 0),
              Math.max(0, Number(dataCap) || 0)
            );
          }}
          className="space-y-4 pt-4 border-t border-[#DEDCCF] dark:border-[#24352B]"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#343B35] dark:text-[#DDE3DC]">
                Daily Time Limit (minutes, 0 = none)
              </span>
              <input
                type="number"
                min={0}
                max={1440}
                value={timeLimit}
                onChange={(e) => setTimeLimit(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#343B35] dark:text-[#DDE3DC]">
                Daily Cellular Cap (MB, 0 = none)
              </span>
              <input
                type="number"
                min={0}
                max={100000}
                value={dataCap}
                onChange={(e) => setDataCap(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Save App Limits
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
