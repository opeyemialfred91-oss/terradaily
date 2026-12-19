import { useMemo, useState } from 'react';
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
    <div className="space-y-6">
      {!activeSpaceMeta ? (
        <>
          {/* Page Intro */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            24h Screen Time &amp; Mobile Data Usage
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Exact time spent per app, foreground vs. background cellular consumption, and Wi-Fi offload for{' '}
            {formatDateShort(snapshot.dateKey)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 font-semibold">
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
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log App Session</span>
          </button>
        </div>
      </div>

      {/* 4-column Screen Time & Mobile Data Accuracy Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-white/90 to-white/90 dark:from-emerald-500/12 dark:via-[#0D1F15]/90 dark:to-[#0D1F15]/90 backdrop-blur-md p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span>Screen Time (24h)</span>
              <Clock className="w-4 h-4" />
            </div>
            <div className="mt-2 font-display tabular-nums text-3xl font-extrabold text-slate-900 dark:text-slate-50">
              {formatDuration(snapshot.totalScreenMinutes)}
            </div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${Math.min(100, screenBudgetPct)}%` }}
                className={`h-full rounded-full ${
                  screenBudgetPct > 100
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                }`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>{wakingDayPct}% of 16h day</span>
              <span
                className={
                  screenBudgetPct > 100
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                }
              >
                {screenBudgetPct}% of {formatDuration(settings.dailyScreenLimitMin)} limit
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-500/25 bg-gradient-to-br from-sky-500/10 via-white/90 to-white/90 dark:from-sky-500/12 dark:via-[#0D1F15]/90 dark:to-[#0D1F15]/90 backdrop-blur-md p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
              <span>Mobile Data (Cellular)</span>
              <Signal className="w-4 h-4" />
            </div>
            <div className="mt-2 font-display tabular-nums text-3xl font-extrabold text-slate-900 dark:text-slate-50">
              {formatDataSize(snapshot.totalMobileDataMb)}
            </div>
          </div>
          <div className="mt-3 space-y-2">
            <div className="h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                style={{ width: `${Math.min(100, dataBudgetPct)}%` }}
                className={`h-full rounded-full ${
                  dataBudgetPct > 100
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-sky-500 to-indigo-400'
                }`}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>{Math.round(usageTotals.foregroundMb)} MB active</span>
              <span
                className={
                  dataBudgetPct > 100
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : 'text-sky-600 dark:text-sky-400 font-semibold'
                }
              >
                {dataBudgetPct}% of {formatDataSize(settings.dailyDataCapMb)} cap
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-amber-500/10 via-white/90 to-white/90 dark:from-amber-500/12 dark:via-[#0D1F15]/90 dark:to-[#0D1F15]/90 backdrop-blur-md p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300">
              <span>Background Data Drain</span>
              <Activity className="w-4 h-4" />
            </div>
            <div className="mt-2 font-display tabular-nums text-3xl font-extrabold text-slate-900 dark:text-slate-50">
              {formatDataSize(usageTotals.backgroundMb)}
            </div>
          </div>
          <div className="mt-3 space-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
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

        <div className="rounded-2xl border border-indigo-500/25 bg-gradient-to-br from-indigo-500/10 via-white/90 to-white/90 dark:from-indigo-500/12 dark:via-[#0D1F15]/90 dark:to-[#0D1F15]/90 backdrop-blur-md p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-indigo-700 dark:text-indigo-300">
              <span>Wi-Fi Offload &amp; Opens</span>
              <Wifi className="w-4 h-4" />
            </div>
            <div className="mt-2 font-display tabular-nums text-3xl font-extrabold text-slate-900 dark:text-slate-50">
              {formatDataSize(snapshot.totalWifiDataMb)}
            </div>
          </div>
          <div className="mt-3 space-y-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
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
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                        Where Your Screen Time &amp; Mobile Data Went
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Tap any category to open it inside Installed Apps.
                      </p>
                    </div>
            {selectedCategory !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline self-start sm:self-auto"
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
                  onClick={() => {
                    setSelectedCategory(isSelected ? 'All' : item.category);
                    if (!isSelected) {
                      setActiveSpace('apps');
                    }
                  }}
                  className={`text-left rounded-xl border p-3.5 transition-all ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {item.category}
                    </span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      {timeSharePct}% time
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.max(8, timeSharePct)}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-sky-500"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    <span>{formatDuration(item.minutes)}</span>
                    <span className="text-sky-600 dark:text-sky-400">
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
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
              24-Hour Hourly Distribution
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {formatHourLabel(activeHourIdx)} —{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                {formatDuration(snapshot.hourlyScreenMinutes[activeHourIdx] ?? 0)}
              </span>{' '}
              screen time ·{' '}
              <span className="font-mono font-semibold text-sky-600 dark:text-sky-400">
                {formatDataSize(snapshot.hourlyMobileDataMb[activeHourIdx] ?? 0)}
              </span>{' '}
              mobile data
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setHourlyMode('screen')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                hourlyMode === 'screen'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Screen Time (min)
            </button>
            <button
              type="button"
              onClick={() => setHourlyMode('data')}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                hourlyMode === 'data'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Mobile Data (MB)
            </button>
          </div>
        </div>

        <div className="mt-5">
          <div className="h-44 flex items-end gap-1 sm:gap-1.5">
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
                  className="flex-1 h-full flex flex-col justify-end group focus:outline-none"
                >
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t-md transition-colors duration-150 ${
                      hourlyMode === 'screen'
                        ? isHighlighted
                          ? 'bg-gradient-to-t from-emerald-600 to-teal-400'
                          : 'bg-emerald-500/45 group-hover:bg-emerald-500/80'
                        : isHighlighted
                        ? 'bg-gradient-to-t from-sky-600 to-indigo-400'
                        : 'bg-sky-500/45 group-hover:bg-sky-500/80'
                    }`}
                  />
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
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
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                All Phone Applications
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Click any application row to inspect its 24-hour curve and set daily screen-time or cellular data limits.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search apps or package..."
                  aria-label="Search phone applications"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                <select
                  aria-label="Sort applications by"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="min-h-[42px] px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {appUsages.length === 0
                ? 'No device activity synced for this day yet'
                : 'No applications match your filter'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {appUsages.length === 0
                ? 'All app timers and cellular data counters start at 0 until you log an app session or sync your device.'
                : 'Adjust your search query or log a new app usage session for this 24-hour window.'}
            </p>
            <button
              type="button"
              onClick={onOpenLogModal}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 transition-colors"
            >
              Log App Session
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {/* Desktop Column Header */}
            <div className="hidden lg:grid lg:grid-cols-12 gap-4 px-6 py-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
              <div className="col-span-4">Application</div>
              <div className="col-span-2 text-right">Screen Time</div>
              <div className="col-span-3 text-right">Mobile Data (FG / BG)</div>
              <div className="col-span-1 text-right">Wi-Fi</div>
              <div className="col-span-2 text-right">Opens &amp; Caps</div>
            </div>

            {filteredApps.map((app) => {
              const cfg = appConfigMap.get(app.appId);
              const accent = cfg?.accentColor ?? '#38BDF8';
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
                  className="w-full text-left px-4 sm:px-6 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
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
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {app.name}
                        </span>
                        {(overTime || overData) && (
                          <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                            · Over Cap
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {app.category} · {cfg?.packageName ?? app.appId}
                      </div>
                    </div>
                  </div>

                  {/* Screen Time + Day Share Bar */}
                  <div className="lg:col-span-2 flex lg:block items-center justify-between lg:text-right">
                    <span className="lg:hidden text-xs text-slate-500 dark:text-slate-400">
                      Screen Time
                    </span>
                    <div className="w-36 lg:w-full">
                      <div className="font-mono tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatDuration(app.screenMinutes)}
                      </div>
                      <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${Math.max(4, timeSharePct)}%` }}
                          className={`h-full rounded-full ${
                            overTime ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                      <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {timeSharePct}% of today
                        {timeLimit > 0 ? ` · cap ${formatDuration(timeLimit)}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* Mobile Data + Foreground/Background Split */}
                  <div className="lg:col-span-3 flex lg:block items-center justify-between lg:text-right">
                    <span className="lg:hidden text-xs text-slate-500 dark:text-slate-400">
                      Mobile Data
                    </span>
                    <div className="w-44 lg:w-full">
                      <div className="font-mono tabular-nums text-sm font-bold text-sky-600 dark:text-sky-400">
                        {formatDataSize(totalMobileMb)}
                      </div>
                      <div className="mt-1 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex justify-end">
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
                            overData ? 'bg-rose-500' : 'bg-sky-500'
                          }`}
                        />
                      </div>
                      <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {Math.round(app.foregroundDataMb)} FG ·{' '}
                        <span
                          className={
                            bgPct >= 40
                              ? 'text-amber-600 dark:text-amber-400 font-semibold'
                              : ''
                          }
                        >
                          {Math.round(app.backgroundDataMb)} BG MB ({bgPct}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Wi-Fi Traffic */}
                  <div className="lg:col-span-1 flex lg:block items-center justify-between lg:text-right">
                    <span className="lg:hidden text-xs text-slate-500 dark:text-slate-400">
                      Wi-Fi
                    </span>
                    <div className="font-mono tabular-nums text-sm text-slate-700 dark:text-slate-300">
                      {formatDataSize(app.wifiDataMb)}
                    </div>
                  </div>

                  {/* Launches & Data Cap */}
                  <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-3">
                    <span className="lg:hidden text-xs text-slate-500 dark:text-slate-400">
                      Opens &amp; Cap
                    </span>
                    <div className="text-right">
                      <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {app.launches} opens
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {avgSession > 0 ? `${avgSession}m avg` : '0m avg'}
                        {dataCap > 0 ? ` · cap ${formatDataSize(dataCap)}` : ''}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
          )}

          {activeSpaceMeta.id === 'log' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 sm:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    Record Screen Time &amp; Data Usage
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
                    Log an individual app session for {formatDateShort(snapshot.dateKey)}, update foreground or background cellular MB, or capture Wi-Fi usage.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenLogModal}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors shrink-0 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Open App Session Logger</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Daily Screen Goal
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
                    {formatDuration(settings.dailyScreenLimitMin)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Daily Cellular Cap
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-base font-bold text-sky-600 dark:text-sky-400">
                    {formatDataSize(settings.dailyDataCapMb)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 p-4">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Logged Today
                  </div>
                  <div className="mt-1 font-mono tabular-nums text-base font-bold text-emerald-600 dark:text-emerald-400">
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1F15] p-6 space-y-6 max-h-[90vh] overflow-y-auto">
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
                className="font-display text-xl font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                {app.name}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                {app.category} · {config?.packageName ?? app.appId} ·{' '}
                {formatDateShort(app.dateKey)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close application details"
            className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-slate-100 dark:border-slate-800 py-4">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              24h Screen Time
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatDuration(app.screenMinutes)}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {wakingPct}% of waking day
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Cellular Total
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-sky-600 dark:text-sky-400">
              {formatDataSize(totalMobile)}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {Math.round(app.foregroundDataMb)} FG · {Math.round(app.backgroundDataMb)} BG
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Background Share
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-amber-600 dark:text-amber-400">
              {bgPct}%
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {formatDataSize(app.backgroundDataMb)} silent
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Wi-Fi &amp; Opens
            </div>
            <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
              {formatDataSize(app.wifiDataMb)}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {app.launches} opens · {avgOpenMin}m avg
            </div>
          </div>
        </div>

        <div>
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
            Hourly Activity (00:00 – 23:00)
          </div>
          <div className="h-28 flex items-end gap-1">
            {app.hourlyMinutes.map((mins, h) => {
              const pct = Math.max(4, Math.round((mins / maxHourMin) * 100));
              return (
                <div
                  key={h}
                  title={`${formatHourLabel(h)}: ${mins}m · ${Math.round(
                    app.hourlyDataMb[h] ?? 0
                  )} MB`}
                  style={{ height: `${pct}%` }}
                  className="flex-1 rounded-t-xs bg-emerald-500/75"
                />
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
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
          className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Daily Time Limit (minutes, 0 = none)
              </span>
              <input
                type="number"
                min={0}
                max={1440}
                value={timeLimit}
                onChange={(e) => setTimeLimit(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Daily Cellular Cap (MB, 0 = none)
              </span>
              <input
                type="number"
                min={0}
                max={100000}
                value={dataCap}
                onChange={(e) => setDataCap(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Save App Limits
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
