import { useEffect, useMemo, useState } from 'react';
import {
  AlarmClock,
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
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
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
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';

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
  const [affirmationDraft, setAffirmationDraft] = useState(
    settings.dailyAffirmation ?? ''
  );
  const [affirmationSaved, setAffirmationSaved] = useState(false);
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

  // Longest consecutive screen-active hours in the 24h snapshot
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
    if (cityQuery.trim().length < 2) return;
    setSearchingCity(true);
    try {
      const results = await searchWeatherCities(cityQuery);
      setCityResults(results);
    } catch {
      setCityResults([]);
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

  const plannerSpaces: ToolSpaceItem<PlannerToolSpace>[] = useMemo(
    () => [
      {
        id: 'tasks',
        title: 'Tasks & Alarms',
        description:
          'Add what you need to get done today and choose when an alarm should remind you.',
        statText: `${pendingTasks.length} left`,
        artwork: 'tasks',
        tone: 'emerald',
      },
      {
        id: 'goals',
        title: 'Monthly & Yearly Goals',
        description:
          'Set bigger monthly or yearly targets, move your progress bar, or ask Sage when stuck.',
        statText: `${activeGoalsCount} active`,
        artwork: 'goals',
        tone: 'indigo',
      },
      {
        id: 'affirmation',
        title: 'Words of Affirmation',
        description:
          'Write a short note for yourself today and pick where it shows up on your device.',
        statText: settings.dailyAffirmation?.trim() ? 'Set today' : 'Open',
        artwork: 'affirmation',
        tone: 'amber',
      },
      {
        id: 'weather',
        title: 'Weather & City',
        description:
          'Check local rain and UV updates, switch cities, or turn on your GPS forecast.',
        statText: weather ? `${weather.temperatureC}°C` : 'Live GPS',
        artwork: 'weather',
        tone: 'sky',
      },
      {
        id: 'rest',
        title: 'Screen Rest Guard',
        description:
          'Keep an eye on long screen stretches and reset the timer whenever you step away.',
        statText: `${restPct}%`,
        artwork: 'rest',
        tone: restAdvised ? 'rose' : 'emerald',
      },
    ],
    [
      pendingTasks.length,
      activeGoalsCount,
      settings.dailyAffirmation,
      weather,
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
            Plans, Goals &amp; Weather
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {formatDateShort(selectedDate)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {notificationPermission !== 'granted' &&
            notificationPermission !== 'unsupported' && (
              <button
                type="button"
                onClick={onRequestNotificationPermission}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Bell className="w-3.5 h-3.5 text-emerald-500" />
                <span>Enable Browser Notifications</span>
              </button>
            )}
          <button
            type="button"
            onClick={onTestAlarm}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5 text-sky-500" />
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
        <>
          {/* Top Daily Plan Summary */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-[#DFD5BC] dark:border-emerald-800/75 bg-white/90 dark:bg-[#0D1F15]/85 backdrop-blur-md p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span>Today&apos;s Tasks</span>
                <AlarmClock className="w-4 h-4" />
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
                {pendingTasks.length} pending
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {nextPendingTask
                  ? `Next: ${nextPendingTask.title} (${nextPendingTask.timeHHMM})`
                  : dayTasks.length > 0
                  ? `All ${dayTasks.length} tasks finished`
                  : 'No tasks scheduled yet'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DFD5BC] dark:border-emerald-800/75 bg-white/90 dark:bg-[#0D1F15]/85 backdrop-blur-md p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                <span>Long-Term Goals</span>
                <Target className="w-4 h-4" />
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
                {activeGoalsCount} active
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {longTermGoals.length} monthly &amp; yearly saved · {currentWeekKey}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DFD5BC] dark:border-emerald-800/75 bg-white/90 dark:bg-[#0D1F15]/85 backdrop-blur-md p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300">
                <span>Today&apos;s Affirmation</span>
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-50 line-clamp-2 min-h-[2.25rem]">
                {settings.dailyAffirmation?.trim()
                  ? `“${settings.dailyAffirmation.trim()}”`
                  : 'No affirmation written for today'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {settings.affirmationWidgetAllowed ? 'Home widget on' : 'Home widget off'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DFD5BC] dark:border-emerald-800/75 bg-white/90 dark:bg-[#0D1F15]/85 backdrop-blur-md p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
                <span>Weather &amp; Rest</span>
                {weather?.needsUmbrella ? (
                  <Umbrella className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-500" />
                )}
              </div>
              <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
                {weather ? `${weather.temperatureC}°C` : '--°C'}
              </div>
              <p
                className={`text-xs truncate ${
                  restAdvised
                    ? 'text-rose-600 dark:text-rose-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {weather ? `${weather.precipProbabilityPct}% rain · ` : `${profile.weatherCity} · `}
                Screen stretch {restPct}%
              </p>
            </div>
          </section>

          <ToolSpaceLauncherGrid
            heading="Open a Planner Space"
            subheading="Choose any box below to edit tasks, goals, affirmations, city weather, or rest breaks"
            items={plannerSpaces}
            onSelect={openSpace}
          />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={plannerSpaces}
          parentTab="planner"
          backLabel="Back to Plan Summary"
          onBack={() => setActiveSpace(null)}
          onSelectTool={openSpace}
        >
          {activeSpace === 'tasks' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <AlarmClock className="w-4 h-4 text-emerald-500" />
                    <span>Tasks &amp; Alarms</span>
                  </h2>
                </div>
                <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {pendingTasks.length} pending
                </span>
              </div>

              <form onSubmit={handleAdd} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="What do you want to do today?"
                    aria-label="Task description"
                    className="sm:col-span-6 min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <input
                    type="time"
                    required
                    value={timeHHMM}
                    onChange={(e) => setTimeHHMM(e.target.value)}
                    aria-label="Alarm time"
                    className="sm:col-span-3 min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-3 min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Alarm</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <input
                    type="text"
                    maxLength={240}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional note (e.g., bring water bottle or project deck)"
                    aria-label="Optional task notes"
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={alarmEnabled}
                      onChange={(e) => setAlarmEnabled(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Trigger alarm</span>
                  </label>
                </div>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {dayTasks.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No tasks scheduled for {formatDateShort(selectedDate)}. Add your first item and alarm time above.
                  </div>
                ) : (
                  dayTasks.map((task) => (
                    <div
                      key={task.taskId}
                      className="py-3.5 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onToggleTaskComplete(task.taskId)}
                          aria-label={
                            task.completed ? 'Mark task incomplete' : 'Mark task complete'
                          }
                          className="mt-0.5 text-slate-400 hover:text-emerald-500 transition-colors shrink-0"
                        >
                          {task.completed ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-semibold ${
                              task.completed
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                            <span className="font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
                              {task.timeHHMM}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {task.alarmEnabled ? 'Alarm armed' : 'Alarm muted'}
                            </span>
                            {task.notes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{task.notes}</span>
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
                            task.alarmEnabled ? 'Mute alarm' : 'Arm alarm'
                          }
                          className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center border transition-colors ${
                            task.alarmEnabled
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                          }`}
                        >
                          <AlarmClock className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTask(task.taskId)}
                          aria-label={`Delete ${task.title}`}
                          className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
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
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5"
            >
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <Target className="w-4 h-4 text-indigo-500" />
                    <span>Monthly &amp; Yearly Health Goals</span>
                  </h2>
                  <p className="mt-0.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                    {currentWeekKey}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    role="group"
                    aria-label="Filter goals by period"
                    className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs"
                  >
                    {(['all', 'month', 'year'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setGoalFilter(tab)}
                        className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                          goalFilter === tab
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab === 'all' ? 'All' : tab === 'month' ? 'Monthly' : 'Yearly'}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={onTriggerWeeklyGoalReminder}
                    disabled={activeGoalsCount === 0}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 disabled:opacity-50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Bell className="w-3.5 h-3.5" />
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
                    className="sm:col-span-2 min-h-[42px] px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                      className="sm:col-span-3 min-h-[42px] px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                      className="sm:col-span-3 min-h-[42px] px-3 py-2 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  )}

                  <select
                    value={goalCategory}
                    onChange={(e) =>
                      setGoalCategory(e.target.value as LongTermGoalCategory)
                    }
                    aria-label="Goal category"
                    className="sm:col-span-2 min-h-[42px] px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                    className="sm:col-span-5 min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                    className="sm:col-span-5 min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    maxLength={300}
                    value={goalNotes}
                    onChange={(e) => setGoalNotes(e.target.value)}
                    placeholder="Why this matters or obstacles to watch"
                    aria-label="Goal notes"
                    className="sm:col-span-5 min-h-[38px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 min-h-[38px] px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Save Goal</span>
                  </button>
                </div>
              </form>

              {filteredLongTermGoals.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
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
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {goal.periodType === 'year' ? 'Yearly' : 'Monthly'} · {goal.periodKey} · {goal.category}
                            </div>
                            <h3 className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {goal.title}
                            </h3>
                            {goal.targetDescription && (
                              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                                Target: {goal.targetDescription}
                              </p>
                            )}
                            {goal.notes && (
                              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                {goal.notes}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onDeleteLongTermGoal(goal.goalId)}
                            aria-label={`Delete goal ${goal.title}`}
                            className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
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
                                <span className="text-slate-600 dark:text-slate-400">
                                  Progress ·{' '}
                                  <span
                                    className={`font-semibold ${
                                      goal.status === 'completed'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : goal.status === 'struggling'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-indigo-600 dark:text-indigo-400'
                                    }`}
                                  >
                                    {statusLabel}
                                  </span>
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                                  {displayedPct}%
                                </span>
                              </div>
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
                                className="w-full accent-indigo-600 cursor-pointer"
                              />
                            </div>
                          );
                        })()}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                          <div className="flex items-center gap-1.5">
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
                              className="min-h-[32px] px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                            >
                              <option value="on_track">On Track</option>
                              <option value="struggling">Struggling</option>
                              <option value="completed">Completed</option>
                            </select>
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {goal.lastRemindedWeek
                                ? `Reminded ${goal.lastRemindedWeek}`
                                : 'Pending weekly reminder'}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onAskSageAboutGoal(goal)}
                            className="min-h-[32px] px-2.5 py-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <img
                              src={SAGE_PORTRAIT_IMAGE.src}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-full object-cover ring-1 ring-emerald-500/45 shrink-0"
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
              className="rounded-xl border border-emerald-500/30 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                    <span>Words of Affirmation</span>
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onGrantWidgetAccess}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      settings.affirmationWidgetAllowed
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20'
                    }`}
                  >
                    {settings.affirmationWidgetAllowed
                      ? 'Home Widget Allowed ✓'
                      : 'Turn On Home Widget'}
                  </button>
                  <button
                    type="button"
                    onClick={onRequestLockScreenPermission}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      settings.lockScreenAffirmationAllowed &&
                      notificationPermission === 'granted'
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 hover:bg-amber-500/20'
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
                  window.setTimeout(() => setAffirmationSaved(false), 2200);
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
                  className="flex-1 min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  {affirmationSaved ? 'Saved for Today ✓' : 'Update Affirmation'}
                </button>
              </form>
            </section>
          )}

          {activeSpace === 'weather' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    {weather?.needsUmbrella ? (
                      <Umbrella className="w-4 h-4 text-sky-500" />
                    ) : (
                      <Sun className="w-4 h-4 text-amber-500" />
                    )}
                    <span>Weather Forecast &amp; Advice</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {profile.weatherCity} ·{' '}
                    {weather ? `Updated ${weather.fetchedAt}` : 'Live Open-Meteo feed'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onRefreshWeatherAndNotify}
                  disabled={weatherLoading}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`}
                  />
                  <span>Notify</span>
                </button>
              </div>

              {weatherError && (
                <div className="space-y-2">
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-2"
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

              {weather && (
                <div className="space-y-4">
                  <div className="flex items-baseline justify-between gap-4">
                    <div>
                      <div className="font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-slate-50">
                        {weather.temperatureC}°C
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {weather.conditionLabel} · Feels like {weather.apparentTempC}°C
                      </div>
                    </div>
                    <div className="text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 space-y-0.5">
                      <div>Rain chance: {weather.precipProbabilityPct}%</div>
                      <div>Wind: {weather.windSpeedKmh} km/h</div>
                      <div>UV index: {weather.uvIndex}</div>
                    </div>
                  </div>

                  <div
                    className={`p-3.5 rounded-lg border text-xs leading-relaxed ${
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

                  {(weather.needsUmbrella || weather.uvIndex >= 5) && onOpenGearPicks && (
                    <div className="flex items-center justify-between gap-3 pt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="truncate">
                        {weather.needsUmbrella
                          ? 'Partner gear: Storm-guard travel umbrella'
                          : `Partner gear: Polarized UV400 running shades (UV ${weather.uvIndex})`}
                      </span>
                      <button
                        type="button"
                        onClick={onOpenGearPicks}
                        className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        View gear →
                      </button>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleCitySearch} className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={cityQuery}
                      onChange={(e) => setCityQuery(e.target.value)}
                      placeholder="Change city (e.g. Lagos, New York)..."
                      aria-label="Search weather city"
                      className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={searchingCity}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold shrink-0"
                  >
                    {searchingCity ? '...' : 'Find'}
                  </button>
                  <button
                    type="button"
                    onClick={onUseGpsWeather}
                    aria-label="Use current GPS location for weather"
                    className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <MapPin className="w-4 h-4" />
                  </button>
                </div>

                {cityResults.length > 0 && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50 dark:bg-slate-900">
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
                        className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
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
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                    <Coffee className="w-4 h-4 text-amber-500" />
                    <span>12-Hour Screen Rest Guard</span>
                  </h2>
                </div>
                <span
                  className={`text-xs font-semibold ${
                    restAdvised
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {restAdvised ? 'Rest Advised' : 'Nominal'}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    Continuous stretch ({formatDuration(effectiveContinuousMin)} / 12h 0m)
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {restPct}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${restPct}%` }}
                    className={`h-full rounded-full ${
                      restAdvised ? 'bg-rose-500' : 'bg-emerald-500'
                    }`}
                  />
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Today&apos;s longest uninterrupted hourly screen streak: {longestHourlyStreak} hr(s) · Total logged today: {formatDuration(snapshot.totalScreenMinutes)}
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={onResetRestTimer}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  Take Break &amp; Reset
                </button>
                <button
                  type="button"
                  onClick={onSimulateTwelveHourScreen}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  Test 12h+ Rest Alert
                </button>
              </div>
            </section>
          )}
        </ToolSpaceShell>
      )}
    </div>
  );
}
