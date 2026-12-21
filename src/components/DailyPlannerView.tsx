import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Circle,
  CloudRain,
  Coffee,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Umbrella,
  Volume2,
} from 'lucide-react';
import { formatDateShort, formatDuration } from '../lib/formatters';
import { getIsoWeekKey } from '../lib/seedData';
import { SAGE_PORTRAIT_IMAGE, TOOL_IMAGES } from '../lib/toolImages';
import { GeoCityResult, searchWeatherCities } from '../services/weatherService';
import {
  DailySnapshot,
  LongTermGoal,
  LongTermGoalCategory,
  LongTermGoalPeriod,
  LongTermGoalStatus,
  PlannerTask,
  UserSettings,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';
import { GuidedSettingsHelp, inferHelpTopicFromMessage } from './GuidedSettingsHelp';
import { SageLoadingMotion } from './SageLoadingMotion';

export type PlannerToolSpace = 'tasks' | 'goals' | 'affirmation' | 'weather' | 'rest';

interface DailyPlannerViewProps {
  selectedDate: string;
  snapshot: DailySnapshot;
  tasks: PlannerTask[];
  longTermGoals: LongTermGoal[];
  profile: WellnessProfile;
  settings: UserSettings;
  weather: WeatherForecast | null;
  weatherLoading: boolean;
  weatherError: string | null;
  continuousScreenMinutes: number;
  notificationPermission: NotificationPermission | 'unsupported';
  onRequestNotificationPermission: () => void;
  onSaveAffirmation: (text: string) => void;
  onGrantWidgetAccess: () => void;
  onRequestLockScreenPermission: () => void;
  onAddTask: (task: Omit<PlannerTask, 'taskId' | 'ownerId'>) => void;
  onToggleTaskComplete: (taskId: string) => void;
  onToggleTaskAlarm: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onAddLongTermGoal: (
    goal: Omit<LongTermGoal, 'goalId' | 'ownerId' | 'lastRemindedWeek'>
  ) => void;
  onUpdateLongTermGoal: (goalId: string, patch: Partial<LongTermGoal>) => void;
  onDeleteLongTermGoal: (goalId: string) => void;
  onTriggerWeeklyGoalReminder: () => void;
  onAskSageAboutGoal: (goal: LongTermGoal) => void;
  onTestAlarm: () => void;
  onResetRestTimer: () => void;
  onSimulateTwelveHourScreen: () => void;
  onSelectWeatherCity: (city: string, lat: number, lon: number) => void;
  onUseGpsWeather: () => void;
  onRefreshWeatherAndNotify: () => void;
  onOpenGearPicks?: () => void;
  focusRequest?: { space: PlannerToolSpace | null; nonce: number } | null;
}

interface PlannerSpaceMeta {
  id: PlannerToolSpace;
  title: string;
  description: string;
  statText: string;
}

export function DailyPlannerView({
  selectedDate,
  snapshot,
  tasks,
  longTermGoals,
  profile,
  settings,
  weather,
  weatherLoading,
  weatherError,
  continuousScreenMinutes,
  notificationPermission,
  onRequestNotificationPermission,
  onSaveAffirmation,
  onGrantWidgetAccess,
  onRequestLockScreenPermission,
  onAddTask,
  onToggleTaskComplete,
  onToggleTaskAlarm,
  onDeleteTask,
  onAddLongTermGoal,
  onUpdateLongTermGoal,
  onDeleteLongTermGoal,
  onTriggerWeeklyGoalReminder,
  onAskSageAboutGoal,
  onTestAlarm,
  onResetRestTimer,
  onSimulateTwelveHourScreen,
  onSelectWeatherCity,
  onUseGpsWeather,
  onRefreshWeatherAndNotify,
  onOpenGearPicks,
  focusRequest,
}: DailyPlannerViewProps) {
  const [activeSpace, setActiveSpace] = useState<PlannerToolSpace | null>(null);
  const [title, setTitle] = useState('');
  const [timeHHMM, setTimeHHMM] = useState(() => {
    const d = new Date(Date.now() + 5 * 60000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(
      d.getMinutes()
    ).padStart(2, '0')}`;
  });
  const [notes, setNotes] = useState('');
  const [alarmEnabled, setAlarmEnabled] = useState(true);

  const currentMonthKey = useMemo(() => selectedDate.slice(0, 7), [selectedDate]);
  const currentYearKey = useMemo(() => selectedDate.slice(0, 4), [selectedDate]);
  const currentWeekKey = useMemo(() => getIsoWeekKey(new Date()), []);

  const [goalPeriodType, setGoalPeriodType] = useState<LongTermGoalPeriod>('month');
  const [goalMonthKey, setGoalMonthKey] = useState(currentMonthKey);
  const [goalYearKey, setGoalYearKey] = useState(currentYearKey);
  const [goalCategory, setGoalCategory] = useState<LongTermGoalCategory>('Fitness');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalNotes, setGoalNotes] = useState('');
  const [goalFilter, setGoalFilter] = useState<'all' | 'month' | 'year'>('all');

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeoCityResult[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);
  const [citySearchNotice, setCitySearchNotice] = useState<string | null>(null);
  const [affirmationDraft, setAffirmationDraft] = useState(
    settings.dailyAffirmation ?? ''
  );
  const [affirmationSaved, setAffirmationSaved] = useState(false);
  const affirmationTimerRef = useRef<number | null>(null);
  const [goalProgressDrafts, setGoalProgressDrafts] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    setAffirmationDraft(settings.dailyAffirmation ?? '');
  }, [settings.dailyAffirmation]);

  useEffect(() => {
    if (focusRequest) {
      setActiveSpace(focusRequest.space);
    }
  }, [focusRequest]);

  useEffect(() => {
    return () => {
      if (affirmationTimerRef.current !== null) {
        window.clearTimeout(affirmationTimerRef.current);
      }
    };
  }, []);

  const dayTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.dateKey === selectedDate)
        .sort((a, b) => a.timeHHMM.localeCompare(b.timeHHMM)),
    [tasks, selectedDate]
  );

  const pendingTasks = useMemo(
    () => dayTasks.filter((t) => !t.completed),
    [dayTasks]
  );
  const nextPendingTask = pendingTasks[0] ?? null;

  const longestHourlyStreak = useMemo(() => {
    let best = 0;
    let cur = 0;
    for (const m of snapshot.hourlyScreenMinutes) {
      if (m > 0) {
        cur += 1;
        if (cur > best) best = cur;
      } else {
        cur = 0;
      }
    }
    return best;
  }, [snapshot.hourlyScreenMinutes]);

  const effectiveContinuousMin = Math.max(
    continuousScreenMinutes,
    snapshot.totalScreenMinutes >= 720 ? snapshot.totalScreenMinutes : 0
  );
  const restAdvised = effectiveContinuousMin >= 720 || longestHourlyStreak >= 12;
  const restPct = Math.min(100, Math.round((effectiveContinuousMin / 720) * 100));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTask({
      dateKey: selectedDate,
      title: title.trim().slice(0, 120),
      timeHHMM,
      notes: notes.trim().slice(0, 240),
      alarmEnabled,
      completed: false,
    });
    setTitle('');
    setNotes('');
  };

  const handleCitySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cityQuery.trim();
    if (trimmed.length < 2) {
      setCityResults([]);
      setCitySearchNotice('Enter at least 2 characters to search for a city.');
      return;
    }
    setCitySearchNotice(null);
    setSearchingCity(true);
    try {
      const results = await searchWeatherCities(trimmed);
      setCityResults(results);
      if (results.length === 0) {
        setCitySearchNotice(`No cities found matching "${trimmed}". Try a nearby town or city.`);
      }
    } catch {
      setCityResults([]);
      setCitySearchNotice('Could not look up cities right now. Check your connection and try again.');
    } finally {
      setSearchingCity(false);
    }
  };

  const filteredLongTermGoals = useMemo(() => {
    const list =
      goalFilter === 'all'
        ? longTermGoals
        : longTermGoals.filter((g) => g.periodType === goalFilter);
    return [...list].sort((a, b) => {
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      return b.periodKey.localeCompare(a.periodKey);
    });
  }, [longTermGoals, goalFilter]);

  const activeGoalsCount = useMemo(
    () => longTermGoals.filter((g) => g.status !== 'completed').length,
    [longTermGoals]
  );

  const handleAddGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) return;
    const periodKey =
      goalPeriodType === 'month'
        ? /^\d{4}-\d{2}$/.test(goalMonthKey)
          ? goalMonthKey
          : currentMonthKey
        : /^\d{4}$/.test(goalYearKey)
        ? goalYearKey
        : currentYearKey;

    onAddLongTermGoal({
      periodType: goalPeriodType,
      periodKey,
      title: goalTitle.trim().slice(0, 140),
      category: goalCategory,
      targetDescription: goalTarget.trim().slice(0, 240),
      progressPct: 0,
      status: 'on_track',
      notes: goalNotes.trim().slice(0, 300),
    });
    setGoalTitle('');
    setGoalTarget('');
    setGoalNotes('');
  };

  const plannerSpaces: PlannerSpaceMeta[] = useMemo(
    () => [
      {
        id: 'tasks',
        title: 'Tasks & Alarms',
        description:
          'Schedule what matters today and arm chime alerts at exact times.',
        statText: `${pendingTasks.length} left`,
      },
      {
        id: 'goals',
        title: 'Monthly & Yearly Goals',
        description:
          'Track multi-week targets, adjust progress, or ask Sage when blocked.',
        statText: `${activeGoalsCount} active`,
      },
      {
        id: 'affirmation',
        title: 'Words of Affirmation',
        description:
          'Write a calm daily note and choose Home widget or lock-screen visibility.',
        statText: settings.dailyAffirmation?.trim() ? 'Set today' : 'Write note',
      },
      {
        id: 'weather',
        title: 'Weather & City',
        description:
          'Check rain and UV advisories, switch cities, or refresh GPS weather.',
        statText: weather ? `${weather.temperatureC}°C` : profile.weatherCity,
      },
      {
        id: 'rest',
        title: 'Screen Rest Guard',
        description:
          'Watch continuous screen stretches and reset whenever you take a break.',
        statText: restAdvised ? `${restPct}% · Rest Advised` : `${restPct}%`,
      },
    ],
    [
      pendingTasks.length,
      activeGoalsCount,
      settings.dailyAffirmation,
      weather,
      profile.weatherCity,
      restPct,
      restAdvised,
    ]
  );

  const activeSpaceMeta = useMemo(
    () => plannerSpaces.find((item) => item.id === activeSpace) ?? null,
    [plannerSpaces, activeSpace]
  );

  const openSpace = (space: PlannerToolSpace) => {
    setActiveSpace(space);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSpaceIcon = (id: PlannerToolSpace) => {
    switch (id) {
      case 'tasks':
        return <AlarmClock className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />;
      case 'goals':
        return <Target className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />;
      case 'affirmation':
        return <Sparkles className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />;
      case 'weather':
        return weather?.needsUmbrella ? (
          <Umbrella className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
        ) : (
          <Sun className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
        );
      case 'rest':
        return (
          <Coffee
            className={`w-4 h-4 ${
              restAdvised
                ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                : 'text-[#284B38] dark:text-[#A8C2AA]'
            }`}
            aria-hidden="true"
          />
        );
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-terra-fade-in">
      {/* Date & Alert Controls Row (Page H1 is provided by App.tsx) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#525F54] dark:text-[#A9B7AA]">
          <span className="font-medium text-[#343B35] dark:text-[#F2F0E8]">
            {formatDateShort(selectedDate)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{currentWeekKey}</span>
          <span aria-hidden="true">·</span>
          <span>
            {notificationPermission === 'granted'
              ? 'Alerts active'
              : notificationPermission === 'denied'
              ? 'Alerts blocked'
              : 'Alerts muted'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {notificationPermission !== 'granted' &&
            notificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onRequestNotificationPermission}
                className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <Bell className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                <span>Enable Browser Notifications</span>
              </button>
            )}
          <button
            type="button"
            onClick={onTestAlarm}
            className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
            <span>Test Alarm Chime</span>
          </button>
        </div>
      </div>

      {notificationPermission === 'denied' && (
        <GuidedSettingsHelp
          topic="notifications"
          onActionClick={onRequestNotificationPermission}
          actionLabel="Retry Alerts"
        />
      )}

      {!activeSpaceMeta ? (
        <div className="space-y-8">
          {/* Editorial 4-Column Overview Strip */}
          <section
            aria-label="Daily planning overview"
            className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-0 border-y border-[#DEDCCF] dark:border-[#24352B] py-4 lg:divide-x lg:divide-[#DEDCCF] dark:lg:divide-[#24352B]"
          >
            <div className="lg:pr-5 min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Today&apos;s Tasks
              </div>
              <div className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                {pendingTasks.length} pending
              </div>
              <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                {nextPendingTask
                  ? `Next: ${nextPendingTask.title} (${nextPendingTask.timeHHMM})`
                  : dayTasks.length > 0
                  ? `All ${dayTasks.length} tasks finished`
                  : 'No tasks scheduled yet'}
              </p>
            </div>

            <div className="lg:px-5 min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Long-Term Goals
              </div>
              <div className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                {activeGoalsCount} active
              </div>
              <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                {longTermGoals.length} monthly &amp; yearly saved
              </p>
            </div>

            <div className="lg:px-5 min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Affirmation
              </div>
              <div className="mt-1 text-xs sm:text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] line-clamp-2 min-h-[2.25rem]">
                {settings.dailyAffirmation?.trim()
                  ? `“${settings.dailyAffirmation.trim()}”`
                  : 'No affirmation written yet'}
              </div>
              <p className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                {settings.affirmationWidgetAllowed ? 'Home widget on' : 'Home widget off'}
              </p>
            </div>

            <div className="lg:pl-5 min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Weather &amp; Rest
              </div>
              <div className="mt-1 font-mono tabular-nums text-xl sm:text-2xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                {weather ? `${weather.temperatureC}°C` : '--°C'}
              </div>
              <p
                className={`mt-0.5 text-xs truncate ${
                  restAdvised
                    ? 'text-[#8F3F3F] dark:text-[#E2A9A9] font-semibold'
                    : 'text-[#525F54] dark:text-[#A9B7AA]'
                }`}
              >
                {weather
                  ? `${weather.precipProbabilityPct}% rain · `
                  : `${profile.weatherCity} · `}
                Screen stretch {restPct}%
              </p>
            </div>
          </section>

          {/* 2-Tier Native POI Directory */}
          <section aria-label="Planner spaces" className="space-y-8">
            {/* Tier 1: Primary Planning (Tasks & Goals) */}
            <div className="space-y-3">
              <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                Schedule &amp; Goals
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => openSpace('tasks')}
                  className="group min-h-[120px] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] dark:hover:border-[#78977B] p-5 text-left flex flex-col justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        <AlarmClock className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          Tasks &amp; Alarms
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          Add items for today and set exact alarm times
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] shrink-0 transition-colors" aria-hidden="true" />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] border-t border-[#DEDCCF]/70 dark:border-[#24352B] pt-3">
                    <span>{pendingTasks.length} left today</span>
                    <span className="text-[#525F54] dark:text-[#A9B7AA] truncate">
                      {nextPendingTask ? `Next ${nextPendingTask.timeHHMM}` : `${dayTasks.length} logged`}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openSpace('goals')}
                  className="group min-h-[120px] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] dark:hover:border-[#78977B] p-5 text-left flex flex-col justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        <Target className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          Monthly &amp; Yearly Goals
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          Set longer milestones, adjust progress, or ask Sage
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] shrink-0 transition-colors" aria-hidden="true" />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] border-t border-[#DEDCCF]/70 dark:border-[#24352B] pt-3">
                    <span>{activeGoalsCount} active</span>
                    <span className="text-[#525F54] dark:text-[#A9B7AA]">
                      {longTermGoals.length} saved
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Tier 2: Hairline Secondary Spaces (Affirmation, Weather, Rest Guard) */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                Mindset, Weather &amp; Screen Rest
              </h3>
              <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
                {plannerSpaces.slice(2).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSpace(item.id)}
                    className="group w-full min-h-[68px] py-3.5 px-1 flex items-center justify-between gap-4 text-left hover:bg-[#ECEAE0]/45 dark:hover:bg-[#132018]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        {renderSpaceIcon(item.id)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          {item.title}
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate sm:whitespace-normal">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`hidden sm:inline font-mono text-xs tabular-nums ${
                          item.id === 'rest' && restAdvised
                            ? 'text-[#8F3F3F] dark:text-[#E2A9A9] font-semibold'
                            : 'text-[#525F54] dark:text-[#A9B7AA]'
                        }`}
                      >
                        {item.statText}
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] transition-colors" aria-hidden="true" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-5 animate-terra-fade-in">
          {/* Native POI Sub-Space Header & Tab Strip */}
          <div className="border-b border-[#DEDCCF] dark:border-[#24352B] pb-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveSpace(null)}
                  aria-label="Back to Plan Summary"
                  title="Back to Plan Summary"
                  className="min-h-[44px] px-3 py-1.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <ArrowLeft className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
                  <img
                    src={TOOL_IMAGES.planner.src}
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
              {plannerSpaces.map((item) => {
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

          {activeSpace === 'tasks' && (
            <section
              aria-label="Tasks and alarms"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div>
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    Tasks &amp; Alarms
                  </h3>
                  <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Ordered chronologically for {formatDateShort(selectedDate)}
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-[#525F54] dark:text-[#A9B7AA] whitespace-nowrap">
                  {pendingTasks.length} pending
                </span>
              </div>

              <form onSubmit={handleAdd} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="What do you want to do today?"
                    aria-label="Task description"
                    className="sm:col-span-6 min-h-[44px] px-4 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                  <input
                    type="time"
                    required
                    value={timeHHMM}
                    onChange={(e) => setTimeHHMM(e.target.value)}
                    aria-label="Alarm time"
                    className="sm:col-span-3 min-h-[44px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-3 min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Add Alarm</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <input
                    type="text"
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional note (e.g., bring water bottle or project deck)"
                    aria-label="Optional task notes"
                    className="flex-1 min-w-0 min-h-[44px] px-4 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                  <label className="min-h-[44px] px-2 flex items-center gap-2.5 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] cursor-pointer shrink-0 select-none">
                    <input
                      type="checkbox"
                      checked={alarmEnabled}
                      onChange={(e) => setAlarmEnabled(e.target.checked)}
                      className="w-4 h-4 rounded border-[#DEDCCF] dark:border-[#2A3F32] accent-[#284B38] dark:accent-[#78977B]"
                    />
                    <span>Trigger alarm</span>
                  </label>
                </div>
              </form>

              <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B]">
                {dayTasks.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    No tasks scheduled for {formatDateShort(selectedDate)}. Add your first item and alarm time above.
                  </div>
                ) : (
                  dayTasks.map((task) => (
                    <div
                      key={task.taskId}
                      className="py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => onToggleTaskComplete(task.taskId)}
                          aria-label={
                            task.completed
                              ? `Mark ${task.title} incomplete`
                              : `Mark ${task.title} complete`
                          }
                          className="min-h-[44px] min-w-[44px] -ml-2 -mt-1.5 rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#284B38] dark:hover:text-[#A8C2AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                          ) : (
                            <Circle className="w-5 h-5" aria-hidden="true" />
                          )}
                        </button>
                        <div className="min-w-0 pt-1">
                          <div
                            className={`text-sm font-semibold break-words ${
                              task.completed
                                ? 'line-through text-[#525F54]/70 dark:text-[#A9B7AA]/60'
                                : 'text-[#343B35] dark:text-[#F2F0E8]'
                            }`}
                          >
                            {task.title}
                          </div>
                          <div className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-mono tabular-nums font-medium text-[#284B38] dark:text-[#A8C2AA]">
                              {task.timeHHMM}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {task.alarmEnabled ? 'Alarm armed' : 'Alarm muted'}
                            </span>
                            {task.notes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="break-words">{task.notes}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleTaskAlarm(task.taskId)}
                          aria-label={
                            task.alarmEnabled
                              ? `Mute alarm for ${task.title}`
                              : `Arm alarm for ${task.title}`
                          }
                          className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                            task.alarmEnabled
                              ? 'border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                              : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                          }`}
                        >
                          <AlarmClock className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.taskId)}
                          aria-label={`Delete ${task.title}`}
                          className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] hover:bg-[#F4E8E8] dark:hover:bg-[#2D1F1F] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {activeSpace === 'goals' && (
            <section
              id="long-term-goals"
              aria-label="Monthly and yearly health goals"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div>
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    Monthly &amp; Yearly Health Goals
                  </h3>
                  <p className="mt-0.5 text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                    Active week {currentWeekKey}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label="Filter goals by period"
                    className="inline-flex items-center rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-1 text-xs"
                  >
                    {(['all', 'month', 'year'] as const).map((tab) => {
                      const active = goalFilter === tab;
                      return (
                        <button
                          key={tab}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setGoalFilter(tab)}
                          className={`min-h-[44px] px-3.5 py-2 rounded-full font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                            active
                              ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                              : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                          }`}
                        >
                          {tab === 'all' ? 'All' : tab === 'month' ? 'Monthly' : 'Yearly'}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={onTriggerWeeklyGoalReminder}
                    disabled={activeGoalsCount === 0}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-50 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remind Me Now</span>
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddGoalSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <select
                    value={goalPeriodType}
                    onChange={(e) =>
                      setGoalPeriodType(e.target.value === 'year' ? 'year' : 'month')
                    }
                    aria-label="Goal timeframe"
                    className="sm:col-span-2 min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  >
                    <option value="month">Monthly</option>
                    <option value="year">Yearly</option>
                  </select>

                  {goalPeriodType === 'month' ? (
                    <input
                      type="month"
                      required
                      value={goalMonthKey}
                      onChange={(e) => setGoalMonthKey(e.target.value)}
                      aria-label="Target month"
                      className="sm:col-span-3 min-h-[44px] px-3 py-2 text-xs font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  ) : (
                    <input
                      type="number"
                      min={2024}
                      max={2099}
                      required
                      value={goalYearKey}
                      onChange={(e) => setGoalYearKey(e.target.value.slice(0, 4))}
                      aria-label="Target year"
                      className="sm:col-span-3 min-h-[44px] px-3 py-2 text-xs font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  )}

                  <select
                    value={goalCategory}
                    onChange={(e) =>
                      setGoalCategory(e.target.value as LongTermGoalCategory)
                    }
                    aria-label="Goal category"
                    className="sm:col-span-2 min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  >
                    <option value="Fitness">Fitness</option>
                    <option value="Nutrition">Nutrition</option>
                    <option value="Screen Balance">Screen Balance</option>
                    <option value="Weight & Body">Weight &amp; Body</option>
                    <option value="Habit">Habit</option>
                  </select>

                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={goalTitle}
                    onChange={(e) => setGoalTitle(e.target.value)}
                    placeholder="Write your monthly or yearly goal (e.g., Run 80 km this month)"
                    aria-label="Goal title"
                    className="sm:col-span-5 min-h-[44px] px-4 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    maxLength={240}
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    placeholder="Measurable target (e.g., 2,100 kcal/day & 9,000 steps)"
                    aria-label="Measurable target"
                    className="sm:col-span-5 min-h-[44px] px-4 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    value={goalNotes}
                    onChange={(e) => setGoalNotes(e.target.value)}
                    placeholder="Why this matters or obstacles to watch"
                    aria-label="Goal notes"
                    className="sm:col-span-5 min-h-[44px] px-4 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>Save Goal</span>
                  </button>
                </div>
              </form>

              {filteredLongTermGoals.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#525F54] dark:text-[#A9B7AA] border-t border-[#DEDCCF] dark:border-[#24352B]">
                  No {goalFilter === 'all' ? 'monthly or yearly' : goalFilter === 'month' ? 'monthly' : 'yearly'} goals set yet. Add one above to get weekly check-in reminders and tailored guidance from Sage.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  {filteredLongTermGoals.map((goal) => {
                    const statusLabel =
                      goal.status === 'completed'
                        ? 'Completed'
                        : goal.status === 'struggling'
                        ? 'Struggling'
                        : 'On Track';
                    return (
                      <article
                        key={goal.goalId}
                        className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] p-4 sm:p-5 space-y-3.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                              {goal.periodType === 'year' ? 'Yearly' : 'Monthly'} · {goal.periodKey} · {goal.category}
                            </div>
                            <h4 className="mt-1 font-[family-name:var(--font-botanical)] text-base font-medium text-[#343B35] dark:text-[#F2F0E8] break-words">
                              {goal.title}
                            </h4>
                            {goal.targetDescription && (
                              <p className="mt-1 text-xs text-[#343B35] dark:text-[#DDE3DC] leading-relaxed">
                                Target: {goal.targetDescription}
                              </p>
                            )}
                            {goal.notes && (
                              <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                                {goal.notes}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onDeleteLongTermGoal(goal.goalId)}
                            aria-label={`Delete goal ${goal.title}`}
                            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] hover:bg-[#F4E8E8] dark:hover:bg-[#2D1F1F] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>

                        {(() => {
                          const displayedPct =
                            goalProgressDrafts[goal.goalId] ?? goal.progressPct;
                          const commitProgressDraft = () => {
                            const draftPct = goalProgressDrafts[goal.goalId];
                            if (draftPct === undefined) return;
                            setGoalProgressDrafts((prev) => {
                              const next = { ...prev };
                              delete next[goal.goalId];
                              return next;
                            });
                            if (draftPct === goal.progressPct) return;
                            onUpdateLongTermGoal(goal.goalId, {
                              progressPct: draftPct,
                              status:
                                draftPct >= 100
                                  ? 'completed'
                                  : goal.status === 'completed'
                                  ? 'on_track'
                                  : goal.status,
                            });
                          };

                          return (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[#525F54] dark:text-[#A9B7AA]">
                                  Progress ·{' '}
                                  <span
                                    className={`font-semibold ${
                                      goal.status === 'completed'
                                        ? 'text-[#284B38] dark:text-[#A8C2AA]'
                                        : goal.status === 'struggling'
                                        ? 'text-[#7E622B] dark:text-[#DBC189]'
                                        : 'text-[#343B35] dark:text-[#F2F0E8]'
                                    }`}
                                  >
                                    {statusLabel}
                                  </span>
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                                  {displayedPct}%
                                </span>
                              </div>
                              <div className="min-h-[44px] flex items-center">
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={5}
                                  value={displayedPct}
                                  onChange={(e) => {
                                    const pct = Number(e.target.value);
                                    setGoalProgressDrafts((prev) => ({
                                      ...prev,
                                      [goal.goalId]: pct,
                                    }));
                                  }}
                                  onPointerUp={commitProgressDraft}
                                  onTouchEnd={commitProgressDraft}
                                  onKeyUp={commitProgressDraft}
                                  onBlur={commitProgressDraft}
                                  aria-label={`Update progress for ${goal.title}`}
                                  className="w-full accent-[#284B38] dark:accent-[#78977B] cursor-pointer"
                                />
                              </div>
                            </div>
                          );
                        })()}

                        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#DEDCCF] dark:border-[#24352B]">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={goal.status}
                              onChange={(e) => {
                                const nextStatus = e.target.value as LongTermGoalStatus;
                                setGoalProgressDrafts((prev) => {
                                  if (!(goal.goalId in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[goal.goalId];
                                  return next;
                                });
                                onUpdateLongTermGoal(goal.goalId, {
                                  status: nextStatus,
                                  progressPct:
                                    nextStatus === 'completed' ? 100 : goal.progressPct,
                                });
                              }}
                              aria-label={`Status for ${goal.title}`}
                              className="min-h-[44px] px-3 py-1.5 text-xs font-medium rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                            >
                              <option value="on_track">On Track</option>
                              <option value="struggling">Struggling</option>
                              <option value="completed">Completed</option>
                            </select>
                            <span className="text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                              {goal.lastRemindedWeek
                                ? `Reminded ${goal.lastRemindedWeek}`
                                : 'Weekly reminder ready'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onAskSageAboutGoal(goal)}
                            className="min-h-[44px] px-4 py-2 rounded-full border border-[#78977B]/55 bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            <img
                              src={SAGE_PORTRAIT_IMAGE.src}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                            />
                            <span>Having difficulty? Ask Sage</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {activeSpace === 'affirmation' && (
            <section
              id="daily-affirmation"
              aria-label="Daily words of affirmation"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div>
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    Words of Affirmation
                  </h3>
                  <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Shown calmly on your Home view when enabled below.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onGrantWidgetAccess}
                    className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                      settings.affirmationWidgetAllowed
                        ? 'border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                        : 'border-[#B6985A]/55 bg-[#F9F6EE] dark:bg-[#231D12] text-[#7E622B] dark:text-[#DBC189] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                    }`}
                  >
                    {settings.affirmationWidgetAllowed
                      ? 'Home Widget Allowed ✓'
                      : 'Turn On Home Widget'}
                  </button>
                  <button
                    type="button"
                    onClick={onRequestLockScreenPermission}
                    className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                      settings.lockScreenAffirmationAllowed &&
                      notificationPermission === 'granted'
                        ? 'border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                        : 'border-[#B6985A]/55 bg-[#F9F6EE] dark:bg-[#231D12] text-[#7E622B] dark:text-[#DBC189] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                    }`}
                  >
                    {settings.lockScreenAffirmationAllowed &&
                    notificationPermission === 'granted'
                      ? 'Lock-Screen Allowed ✓'
                      : 'Allow Lock-Screen Display'}
                  </button>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSaveAffirmation(affirmationDraft.trim().slice(0, 200));
                  setAffirmationSaved(true);
                  if (affirmationTimerRef.current !== null) {
                    window.clearTimeout(affirmationTimerRef.current);
                  }
                  affirmationTimerRef.current = window.setTimeout(
                    () => setAffirmationSaved(false),
                    2200
                  );
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  maxLength={200}
                  value={affirmationDraft}
                  onChange={(e) => setAffirmationDraft(e.target.value)}
                  placeholder="Write today's affirmation (e.g. I honor my body with steady movement and calm focus today.)"
                  aria-label="Daily words of affirmation"
                  className="flex-1 min-w-0 min-h-[44px] px-4 py-2 text-sm rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  {affirmationSaved ? 'Saved for Today ✓' : 'Update Affirmation'}
                </button>
              </form>
            </section>
          )}

          {activeSpace === 'weather' && (
            <section
              aria-label="Weather forecast and city lookup"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div>
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2">
                    {weather?.needsUmbrella ? (
                      <Umbrella className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                    ) : (
                      <Sun className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189]" aria-hidden="true" />
                    )}
                    <span>Weather Forecast &amp; Advice</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    {profile.weatherCity} ·{' '}
                    {weather ? `Updated ${weather.fetchedAt}` : 'Live Open-Meteo feed'}
                  </p>
                </div>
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
                  <span>Notify</span>
                </button>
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
                        <span>Retry GPS Location</span>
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
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] px-4 py-4">
                  <SageLoadingMotion
                    variant="inline"
                    message="Loading your local weather forecast..."
                  />
                </div>
              )}

              {weather && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-4">
                    <div>
                      <div className="font-mono tabular-nums text-3xl sm:text-4xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                        {weather.temperatureC}°C
                      </div>
                      <div className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                        {weather.conditionLabel} · Feels like {weather.apparentTempC}°C
                      </div>
                    </div>
                    <div className="text-left sm:text-right text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] space-y-0.5">
                      <div>Rain chance: {weather.precipProbabilityPct}%</div>
                      <div>Wind: {weather.windSpeedKmh} km/h</div>
                      <div>UV index: {weather.uvIndex}</div>
                    </div>
                  </div>

                  <div
                    className={`p-4 rounded-2xl border text-xs leading-relaxed ${
                      weather.needsUmbrella
                        ? 'border-[#B6985A]/55 bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]'
                        : 'border-[#78977B]/55 bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]'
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

                  {(weather.needsUmbrella || weather.uvIndex >= 5) && onOpenGearPicks && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      <span className="min-w-0 truncate">
                        {weather.needsUmbrella
                          ? 'Partner gear: Storm-guard travel umbrella'
                          : `Partner gear: Polarized UV400 running shades (UV ${weather.uvIndex})`}
                      </span>
                      <button
                        type="button"
                        onClick={onOpenGearPicks}
                        className="min-h-[44px] px-3 rounded-full font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        View gear →
                      </button>
                    </div>
                  )}
                </div>
              )}

              <form
                onSubmit={(e) => void handleCitySearch(e)}
                className="space-y-2.5 pt-4 border-t border-[#DEDCCF] dark:border-[#24352B]"
              >
                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-[#525F54] dark:text-[#A9B7AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      type="text"
                      value={cityQuery}
                      onChange={(e) => {
                        setCityQuery(e.target.value);
                        if (citySearchNotice) setCitySearchNotice(null);
                      }}
                      placeholder="Change city (e.g. Lagos, New York)..."
                      aria-label="Search weather city"
                      className="w-full min-h-[44px] pl-9 pr-4 py-2 text-xs rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/65 dark:placeholder:text-[#A9B7AA]/65 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={searchingCity}
                      className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-50 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      {searchingCity ? 'Searching...' : 'Find'}
                    </button>
                    <button
                      type="button"
                      onClick={onUseGpsWeather}
                      aria-label="Use current GPS location for weather"
                      title="Use GPS location"
                      className="min-h-[44px] min-w-[44px] rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] flex items-center justify-center text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <MapPin className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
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
            </section>
          )}

          {activeSpace === 'rest' && (
            <section
              aria-label="12-hour screen rest guard"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div>
                  <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    12-Hour Screen Rest Guard
                  </h3>
                  <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Monitors long uninterrupted screen stretches so you can step away and reset.
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    restAdvised
                      ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                      : 'text-[#284B38] dark:text-[#A8C2AA]'
                  }`}
                >
                  {restAdvised ? 'Rest Advised' : 'Nominal'}
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-[#525F54] dark:text-[#A9B7AA]">
                    Continuous stretch ({formatDuration(effectiveContinuousMin)} / 12h 0m)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    {restPct}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
                  <div
                    style={{ width: `${restPct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      restAdvised
                        ? 'bg-[#8F3F3F] dark:bg-[#E2A9A9]'
                        : 'bg-[#284B38] dark:bg-[#78977B]'
                    }`}
                  />
                </div>
                <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] font-mono tabular-nums">
                  Longest uninterrupted hourly streak: {longestHourlyStreak} hr(s) · Total logged today: {formatDuration(snapshot.totalScreenMinutes)}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onResetRestTimer}
                  className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Take Break &amp; Reset
                </button>
                <button
                  type="button"
                  onClick={onSimulateTwelveHourScreen}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Test 12h+ Rest Alert
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
