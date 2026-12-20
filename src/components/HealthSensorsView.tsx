import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bluetooth,
  Droplets,
  Footprints,
  Heart,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Smartphone,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import { SensorErrorSource } from '../hooks/useHealthSensors';
import { AppleHealthImportSummary, parseAppleHealthExport } from '../lib/appleHealthImport';
import { formatDateShort, formatHourLabel } from '../lib/formatters';
import { isNativeMobile } from '../lib/nativeBridge';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { SageChatRequestOptions } from '../services/advisorService';
import { CalorieLogSyncStatus } from '../services/cloudSync';
import {
  AdvisorChatMessage,
  CalorieLog,
  DailySnapshot,
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
  MeasurementLog,
  PlannerTask,
  SageProposedAction,
  SavedSageChatSession,
  SensorLiveMetrics,
  UserSettings,
  WaterLog,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';
import { BodyMetricsCalculator } from './BodyMetricsCalculator';
import { HealthAdvisorPanel } from './HealthAdvisorPanel';
import { HomeWidgetSection } from './HomeWidgetSection';
import { QuickWaterResult } from './HomeHubView';
import { HydrationTrackerCard } from './HydrationTrackerCard';
import { MeasurementHistoryCard } from './MeasurementHistoryCard';
import {
  ToolSpaceItem,
  ToolSpaceShell,
} from './ToolSpaceGrid';

export type HealthToolSpace =
  | 'calories'
  | 'hydration'
  | 'sage'
  | 'body'
  | 'sensors';

export type HealthCheckupSection = 'all' | 'vitals' | 'body' | 'sensors' | HealthToolSpace;

interface HealthSensorsViewProps {
  snapshot: DailySnapshot;
  yesterdaySnapshot?: DailySnapshot | null;
  settings: UserSettings;
  todayKey: string;
  dailyTasks: PlannerTask[];
  caloriesBurntOnly: number;
  stepsToday: number;
  distanceKmToday: number;
  waterIntakeMl: number;
  weather: WeatherForecast | null;
  continuousScreenMinutes: number;
  notificationPermission: 'default' | 'granted' | 'denied' | 'unsupported';
  onGrantWidgetAccess: () => void;
  onRequestLockScreenPermission: () => void;
  onRevokeWidgetAccess: () => void;
  onOpenGuide?: () => void;
  sensors: SensorLiveMetrics;
  sensorNotice: string | null;
  sensorErrorSource: SensorErrorSource;
  browserNeedsMotionTap?: boolean;
  onEnableAccelerometer?: () => void;
  profile: WellnessProfile;
  calorieLogs: CalorieLog[];
  advisorTelemetry: HealthAdvisorTelemetry;
  advisorAnalysis: HealthAdvisorAnalysis | null;
  advisorAnalyzing: boolean;
  advisorError: string | null;
  advisorMessages: AdvisorChatMessage[];
  savedSageSessions?: SavedSageChatSession[];
  isOnline?: boolean;
  savedChatsRefreshing?: boolean;
  onArchiveSageChat?: () => void;
  onRefreshSavedSageChats?: () => void;
  advisorChatLoading: boolean;
  advisorChatError: string | null;
  onRunAdvisor: () => void;
  onSendAdvisorMessage: (text: string, options?: SageChatRequestOptions) => void;
  onExecuteSageAction?: (action: SageProposedAction) => void;
  onClearChatError?: () => void;
  onToggleAccelerometer: () => void;
  onRetryAccelerometer: () => void;
  onToggleGps: () => void;
  onRetryGps: () => void;
  onConnectBleHr: () => void;
  onAddManualSteps: (steps: number) => void;
  onSyncHealthStore: () => void;
  onRetryFailedSensor: () => void;
  onClearSensorNotice: () => void;
  onImportAppleHealth: (summary: AppleHealthImportSummary) => void;
  onOpenGearPicks?: () => void;
  onSaveProfile: (next: WellnessProfile) => void;
  onAddCalorieLog: (entry: Omit<CalorieLog, 'logId' | 'ownerId'>) => void;
  onUpdateCalorieLog: (entry: CalorieLog) => void;
  onRetryCalorieLogSync: (logId: string) => void;
  calorieSyncStates: Record<string, CalorieLogSyncStatus>;
  onDeleteCalorieLog: (logId: string) => void;
  waterLogs: WaterLog[];
  onAddWaterLog: (
    entry: Omit<WaterLog, 'logId' | 'ownerId'>
  ) => void | Promise<QuickWaterResult>;
  onUpdateWaterLog: (entry: WaterLog) => void;
  onDeleteWaterLog: (logId: string) => void;
  onUpdateWaterGoal: (goalMl: number) => void;
  measurementLogs: MeasurementLog[];
  onAddMeasurementLog: (entry: Omit<MeasurementLog, 'logId' | 'ownerId'>) => void;
  onDeleteMeasurementLog: (logId: string) => void;
  sageAuthState?: 'verified' | 'signin' | 'unverified';
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
  checkupFocusRequest?: {
    section: HealthCheckupSection;
    nonce: number;
    openSavedLogs?: boolean;
    editLogId?: string;
    filter?: 'all' | 'intake' | 'burn';
  } | null;
}

function mapSectionToSpace(section: HealthCheckupSection): HealthToolSpace | null {
  switch (section) {
    case 'calories':
      return 'calories';
    case 'hydration':
      return 'hydration';
    case 'sage':
    case 'vitals':
      return 'sage';
    case 'body':
      return 'body';
    case 'sensors':
      return 'sensors';
    default:
      return null;
  }
}

export function HealthSensorsView({
  snapshot,
  yesterdaySnapshot: _yesterdaySnapshot,
  settings,
  todayKey,
  dailyTasks,
  caloriesBurntOnly,
  stepsToday,
  distanceKmToday,
  waterIntakeMl,
  weather,
  continuousScreenMinutes,
  notificationPermission,
  onGrantWidgetAccess,
  onRequestLockScreenPermission,
  onRevokeWidgetAccess,
  onOpenGuide,
  sensors,
  sensorNotice,
  sensorErrorSource,
  browserNeedsMotionTap = false,
  onEnableAccelerometer,
  profile,
  calorieLogs,
  advisorTelemetry,
  advisorAnalysis,
  advisorAnalyzing,
  advisorError,
  advisorMessages,
  savedSageSessions = [],
  isOnline = true,
  savedChatsRefreshing = false,
  onArchiveSageChat,
  onRefreshSavedSageChats,
  advisorChatLoading,
  advisorChatError,
  onRunAdvisor,
  onSendAdvisorMessage,
  onExecuteSageAction,
  onClearChatError,
  onToggleAccelerometer,
  onRetryAccelerometer,
  onToggleGps,
  onRetryGps,
  onConnectBleHr,
  onAddManualSteps,
  onSyncHealthStore,
  onRetryFailedSensor,
  onClearSensorNotice,
  onImportAppleHealth,
  onOpenGearPicks,
  onSaveProfile,
  onAddCalorieLog,
  onUpdateCalorieLog,
  onRetryCalorieLogSync,
  calorieSyncStates,
  onDeleteCalorieLog,
  waterLogs,
  onAddWaterLog,
  onUpdateWaterLog,
  onDeleteWaterLog,
  onUpdateWaterGoal,
  measurementLogs,
  onAddMeasurementLog,
  onDeleteMeasurementLog,
  sageAuthState = 'verified',
  onRequireSignIn,
  onRequireEmailVerification,
  checkupFocusRequest,
}: HealthSensorsViewProps) {
  const [activeSpace, setActiveSpace] = useState<HealthToolSpace | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [appleImportMsg, setAppleImportMsg] = useState<string | null>(null);
  const [appleImportError, setAppleImportError] = useState(false);
  const [quickWaterBusy, setQuickWaterBusy] = useState(false);
  const [quickWaterNotice, setQuickWaterNotice] = useState<QuickWaterResult | null>(null);
  const quickWaterSeqRef = useRef(0);
  const quickWaterTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (checkupFocusRequest) {
      setActiveSpace(mapSectionToSpace(checkupFocusRequest.section));
    }
  }, [checkupFocusRequest]);

  useEffect(() => {
    return () => {
      if (quickWaterTimerRef.current !== null) {
        window.clearTimeout(quickWaterTimerRef.current);
      }
    };
  }, []);

  const handleQuickAddWater = (amountMl: number) => {
    const now = new Date();
    const timeHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const seq = ++quickWaterSeqRef.current;
    if (quickWaterTimerRef.current !== null) {
      window.clearTimeout(quickWaterTimerRef.current);
      quickWaterTimerRef.current = null;
    }

    const maybeResult = onAddWaterLog({
      dateKey: snapshot.dateKey,
      amountMl,
      drinkLabel: 'Water',
      fluidCategory: 'plain_water',
      timeHHMM,
      notes: '',
    });

    if (
      maybeResult &&
      typeof (maybeResult as Promise<QuickWaterResult>).then === 'function'
    ) {
      setQuickWaterBusy(true);
      setQuickWaterNotice({
        status: 'pending',
        message: `Saving ${amountMl} ml...`,
      });
      void (maybeResult as Promise<QuickWaterResult>).then((result) => {
        if (quickWaterSeqRef.current !== seq) return;
        setQuickWaterBusy(false);
        setQuickWaterNotice(result);
        quickWaterTimerRef.current = window.setTimeout(() => {
          if (quickWaterSeqRef.current === seq) {
            setQuickWaterNotice(null);
          }
        }, 4000);
      });
    } else {
      setQuickWaterNotice({
        status: 'saved_local',
        message: `Added ${amountMl} ml.`,
      });
      quickWaterTimerRef.current = window.setTimeout(() => {
        if (quickWaterSeqRef.current === seq) {
          setQuickWaterNotice(null);
        }
      }, 3000);
    }
  };

  const handleAppleHealthFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const summary = parseAppleHealthExport(file.name, text);
      if (summary.daysMatched === 0 && !summary.latestWeightKg && !summary.latestHeightCm) {
        setAppleImportError(true);
        setAppleImportMsg(
          'No Apple Health step, energy, heart-rate, or body records matched in that file. Export from Apple Health -> Profile -> Export All Health Data (export.xml).'
        );
        return;
      }
      onImportAppleHealth(summary);
      setAppleImportError(false);
      setAppleImportMsg(
        `Imported Apple Health data (${summary.daysMatched} day${
          summary.daysMatched === 1 ? '' : 's'
        }, ${summary.totalStepsImported.toLocaleString()} steps${
          summary.latestWeightKg ? `, ${summary.latestWeightKg} kg` : ''
        }).`
      );
    } catch {
      setAppleImportError(true);
      setAppleImportMsg('Unable to read that file. Please select export.xml or a health CSV file.');
    }
  };

  const rawMaxStepHour = Math.max(0, ...snapshot.hourlySteps);
  const maxStepHour = Math.max(1, rawMaxStepHour);
  const peakStepHourIdx =
    rawMaxStepHour > 0 ? snapshot.hourlySteps.indexOf(rawMaxStepHour) : 0;
  const activeHourIdx = hoveredHour !== null ? hoveredHour : peakStepHourIdx;

  const isHistoricalDate = snapshot.dateKey !== todayKey;
  const displayHr = isHistoricalDate
    ? snapshot.avgHeartRate
    : sensors.liveHeartRate ?? snapshot.avgHeartRate;

  const dayWaterMl = useMemo(
    () =>
      waterLogs
        .filter((w) => w.dateKey === snapshot.dateKey)
        .reduce((sum, w) => sum + w.amountMl, 0),
    [waterLogs, snapshot.dateKey]
  );

  const dayCaloriesTaken = useMemo(
    () =>
      calorieLogs
        .filter((l) => l.dateKey === snapshot.dateKey && l.entryType === 'intake')
        .reduce((sum, l) => sum + l.calories, 0),
    [calorieLogs, snapshot.dateKey]
  );

  const dayExtraWorkoutBurn = useMemo(
    () =>
      calorieLogs
        .filter((l) => l.dateKey === snapshot.dateKey && l.entryType === 'burn')
        .reduce((sum, l) => sum + l.calories, 0),
    [calorieLogs, snapshot.dateKey]
  );

  const dayActiveBurn = snapshot.caloriesKcal + dayExtraWorkoutBurn;
  const waterGoalMl = settings.dailyWaterGoalMl || 2500;

  const toolItems: ToolSpaceItem<HealthToolSpace>[] = useMemo(
    () => [
      {
        id: 'calories',
        title: 'Calories',
        description:
          'Log the meals you ate or any workouts that burned energy today.',
        statText: `${dayCaloriesTaken.toLocaleString()} in · ${dayActiveBurn.toLocaleString()} out`,
        artwork: 'calories',
        tone: 'amber',
      },
      {
        id: 'hydration',
        title: 'Hydration',
        description:
          'Record the litres and types of fluids you drank across each hour of the day.',
        statText: `${(dayWaterMl / 1000).toFixed(2)} / ${(waterGoalMl / 1000).toFixed(2)} L`,
        artwork: 'hydration',
        tone: 'sky',
      },
      {
        id: 'sage',
        title: 'Sage Chat',
        description:
          'Chat with Sage about your day, check symptoms, or look back at saved talks.',
        statText:
          advisorMessages.length > 0
            ? `${advisorMessages.length} msg${advisorMessages.length === 1 ? '' : 's'}`
            : `${savedSageSessions.length} saved`,
        artwork: 'sage',
        tone: 'emerald',
      },
      {
        id: 'body',
        title: 'Body Measurements',
        description:
          'Update your weight, height, waist, and hips, or check your 12-month trend.',
        statText:
          advisorTelemetry.bmi > 0
            ? `BMI ${advisorTelemetry.bmi.toFixed(1)}`
            : 'Add stats',
        artwork: 'body',
        tone: 'indigo',
      },
      {
        id: 'sensors',
        title: 'Steps & Sensors',
        description:
          'Connect phone motion, GPS walks, heart rate straps, or import Apple Health.',
        statText: `${snapshot.totalSteps.toLocaleString()} steps`,
        artwork: 'sensors',
        tone: 'emerald',
      },
    ],
    [
      dayCaloriesTaken,
      dayActiveBurn,
      dayWaterMl,
      waterGoalMl,
      advisorMessages.length,
      savedSageSessions.length,
      advisorTelemetry.bmi,
      snapshot.totalSteps,
    ]
  );

  const activeToolItem = useMemo(
    () => toolItems.find((item) => item.id === activeSpace) ?? null,
    [toolItems, activeSpace]
  );

  const openSpace = (space: HealthToolSpace) => {
    setActiveSpace(space);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6">
      {/* Focused Tool Space View */}
      {activeToolItem ? (
        <ToolSpaceShell
          activeTool={activeToolItem}
          items={toolItems}
          parentTab="health"
          backLabel="Back to Health Summary"
          onBack={() => setActiveSpace(null)}
          onSelectTool={openSpace}
        >
          {activeToolItem.id === 'calories' && (
            <BodyMetricsCalculator
              section="calories"
              profile={profile}
              selectedDate={snapshot.dateKey}
              stepCaloriesBurnt={snapshot.caloriesKcal}
              calorieLogs={calorieLogs}
              onSaveProfile={onSaveProfile}
              onRecordMeasurementHistory={(entry) => onAddMeasurementLog(entry)}
              onAddCalorieLog={onAddCalorieLog}
              onUpdateCalorieLog={onUpdateCalorieLog}
              onRetryCalorieLogSync={onRetryCalorieLogSync}
              calorieSyncStates={calorieSyncStates}
              onDeleteCalorieLog={onDeleteCalorieLog}
              onRequireSignIn={onRequireSignIn}
              onRequireEmailVerification={onRequireEmailVerification}
              openSavedLogsRequest={
                checkupFocusRequest?.openSavedLogs
                  ? {
                      nonce: checkupFocusRequest.nonce,
                      editLogId: checkupFocusRequest.editLogId,
                      filter: checkupFocusRequest.filter,
                    }
                  : null
              }
            />
          )}

          {activeToolItem.id === 'hydration' && (
            <HydrationTrackerCard
              selectedDate={snapshot.dateKey}
              dailyWaterGoalMl={settings.dailyWaterGoalMl}
              profile={profile}
              waterLogs={waterLogs}
              totalSteps={stepsToday}
              workoutCaloriesBurnt={caloriesBurntOnly}
              onAddWaterLog={onAddWaterLog}
              onUpdateWaterLog={onUpdateWaterLog}
              onDeleteWaterLog={onDeleteWaterLog}
              onUpdateWaterGoal={onUpdateWaterGoal}
              onAskSage={() => openSpace('sage')}
            />
          )}

          {activeToolItem.id === 'sage' && (
            <HealthAdvisorPanel
              displayMode="chat"
              telemetry={advisorTelemetry}
              analysis={advisorAnalysis}
              analyzing={advisorAnalyzing}
              analyzeError={advisorError}
              chatMessages={advisorMessages}
              savedSessions={savedSageSessions}
              isOnline={isOnline}
              savedChatsRefreshing={savedChatsRefreshing}
              chatLoading={advisorChatLoading}
              chatError={advisorChatError}
              sageAuthState={sageAuthState}
              onRequireSignIn={onRequireSignIn}
              onRequireEmailVerification={onRequireEmailVerification}
              onRunAnalysis={onRunAdvisor}
              onSendMessage={onSendAdvisorMessage}
              onExecuteSageAction={onExecuteSageAction}
              onClearChatError={onClearChatError}
              onArchiveChat={onArchiveSageChat}
              onRefreshSavedChats={onRefreshSavedSageChats}
            />
          )}

          {activeToolItem.id === 'body' && (
            <div className="space-y-6">
              <BodyMetricsCalculator
                section="bmi"
                profile={profile}
                selectedDate={snapshot.dateKey}
                stepCaloriesBurnt={snapshot.caloriesKcal}
                calorieLogs={calorieLogs}
                onSaveProfile={onSaveProfile}
                onRecordMeasurementHistory={(entry) => onAddMeasurementLog(entry)}
                onAddCalorieLog={onAddCalorieLog}
                onUpdateCalorieLog={onUpdateCalorieLog}
                onRetryCalorieLogSync={onRetryCalorieLogSync}
                calorieSyncStates={calorieSyncStates}
                onDeleteCalorieLog={onDeleteCalorieLog}
                onRequireSignIn={onRequireSignIn}
                onRequireEmailVerification={onRequireEmailVerification}
              />

              <MeasurementHistoryCard
                logs={measurementLogs}
                currentProfile={profile}
                todayKey={snapshot.dateKey}
                onAddLog={onAddMeasurementLog}
                onDeleteLog={onDeleteMeasurementLog}
              />
            </div>
          )}

          {activeToolItem.id === 'sensors' && (() => {
            const safeStepGoal = Math.max(1, settings.dailyStepGoal);
            const stepProgressPct = Math.round((stepsToday / safeStepGoal) * 100);
            const stepBarPct = Math.min(100, Math.max(0, stepProgressPct));
            const stepsRemaining = Math.max(0, settings.dailyStepGoal - stepsToday);
            const handleMotionAction =
              !sensors.accelerometerActive && sensors.permissionState === 'denied'
                ? onRetryAccelerometer
                : !sensors.accelerometerActive &&
                  browserNeedsMotionTap &&
                  onEnableAccelerometer
                ? onEnableAccelerometer
                : onToggleAccelerometer;

            const motionStatusText =
              !sensors.accelerometerSupported && !isNativeMobile()
                ? 'Unsupported'
                : sensors.permissionState === 'denied'
                ? 'Permission denied'
                : sensors.accelerometerActive
                ? sensors.motionSignalLive
                  ? 'Active · Signal live'
                  : 'Active · Listening'
                : 'Paused';

            const motionActionLabel = sensors.accelerometerActive
              ? 'Pause Auto-Counting'
              : sensors.permissionState === 'denied'
              ? 'Retry Motion Access'
              : browserNeedsMotionTap
              ? 'Tap to Enable Motion'
              : 'Resume Live Steps';

            const motionStrideDetail =
              sensors.cadenceSpm > 0
                ? `${sensors.cadenceSpm} spm cadence`
                : sensors.stepLockState === 'confirming'
                ? `Confirming stride (${sensors.pendingCadenceBeats ?? 0})`
                : sensors.stepLockState === 'flip_rejected'
                ? 'Pocket shake filtered'
                : 'Stride detector ready';

            return (
              <div className="space-y-8">
                {/* Daily Steps Hero & Activity Overview */}
                <section
                  aria-label="Daily step progress and activity metrics"
                  className="border-b border-[#DEDCCF] dark:border-[#24352B] pb-7 space-y-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                        <span>
                          {isHistoricalDate
                            ? `Saved Activity · ${formatDateShort(snapshot.dateKey)}`
                            : `Today · ${formatDateShort(snapshot.dateKey)}`}
                        </span>
                        {!isHistoricalDate && sensors.cadenceSpm > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
                              {sensors.cadenceSpm} spm
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <h3 className="font-mono tabular-nums text-4xl sm:text-5xl font-semibold tracking-[-0.03em] text-[#343B35] dark:text-[#F2F0E8] leading-none">
                          {stepsToday.toLocaleString()}
                        </h3>
                        <span className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl text-[#525F54] dark:text-[#A9B7AA]">
                          steps
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                        Goal {settings.dailyStepGoal.toLocaleString()} steps{' '}
                        <span aria-hidden="true">·</span>{' '}
                        {stepsRemaining > 0
                          ? `${stepsRemaining.toLocaleString()} remaining`
                          : 'Daily goal reached'}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1 shrink-0">
                      <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                        Goal Attainment
                      </span>
                      <span className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                        {stepProgressPct}%
                      </span>
                    </div>
                  </div>

                  {/* Restrained Progress Track */}
                  <div
                    role="progressbar"
                    aria-valuenow={stepProgressPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Daily step goal progress"
                    className="h-2.5 w-full rounded-full bg-[#DEDCCF] dark:bg-[#24352B] overflow-hidden"
                  >
                    <div
                      style={{ width: `${stepBarPct}%` }}
                      className="h-full rounded-full bg-[#284B38] dark:bg-[#78977B] transition-all duration-300"
                    />
                  </div>

                  {/* Unboxed 4-Column Activity Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-5 gap-x-6 lg:gap-x-0 lg:divide-x lg:divide-[#DEDCCF]/80 dark:lg:divide-[#24352B] pt-1">
                    <div className="lg:pr-6 space-y-1 min-w-0">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Distance
                      </div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        {distanceKmToday.toFixed(2)} km
                      </div>
                      <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                        {!isHistoricalDate && sensors.gpsActive
                          ? `GPS +${sensors.gpsDistanceKm.toFixed(2)} km`
                          : 'Stride distance'}
                      </div>
                    </div>

                    <div className="lg:px-6 space-y-1 min-w-0">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Active Time
                      </div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        {snapshot.activeMinutes} min
                      </div>
                      <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] font-mono tabular-nums truncate">
                        {!isHistoricalDate && sensors.accelerometerActive
                          ? `${sensors.sessionSteps.toLocaleString()} session steps`
                          : 'Daily active minutes'}
                      </div>
                    </div>

                    <div className="lg:px-6 space-y-1 min-w-0">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Step Energy
                      </div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        {snapshot.caloriesKcal.toLocaleString()} kcal
                      </div>
                      <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                        Walking expenditure
                      </div>
                    </div>

                    <div className="lg:pl-6 space-y-1 min-w-0">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Heart Rate
                      </div>
                      <div className="font-mono tabular-nums text-xl sm:text-2xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        {displayHr > 0 ? `${displayHr} bpm` : '-- bpm'}
                      </div>
                      <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                        {!isHistoricalDate && sensors.bleConnected
                          ? `Live · ${sensors.bleDeviceName ?? 'BLE strap'}`
                          : snapshot.restingHeartRate > 0
                          ? `Resting ${snapshot.restingHeartRate} bpm`
                          : 'No HR reading'}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Movement Actions, Quick Step Logging & Health Import */}
                <section aria-label="Movement controls and data import" className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                        Step Controls &amp; Health Sync
                      </h3>
                      <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] mt-0.5">
                        {sensors.accelerometerActive || isNativeMobile()
                          ? 'Live step counting stays active from onboarding. Add manual walks, sync HealthKit/Health Connect, or import Apple Health.'
                          : 'Start live motion counting, add manual steps, or import Apple Health records.'}
                      </p>
                    </div>
                  </div>

                  {!isHistoricalDate &&
                    browserNeedsMotionTap &&
                    !sensors.accelerometerActive &&
                    sensors.permissionState !== 'denied' && (
                      <div className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 text-xs text-[#7E622B] dark:text-[#DBC189] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                        <span className="leading-relaxed">
                          Your mobile browser requires one direct tap to grant motion sensor access for live step counting.
                        </span>
                        <button
                          type="button"
                          onClick={onEnableAccelerometer ?? onToggleAccelerometer}
                          className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          <Footprints className="w-3.5 h-3.5 shrink-0" />
                          <span>Grant Motion Access</span>
                        </button>
                      </div>
                    )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={handleMotionAction}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        sensors.accelerometerActive
                          ? 'border border-[#78977B] bg-[#ECEAE0] dark:bg-[#1E2C23] text-[#284B38] dark:text-[#F2F0E8] hover:bg-[#DEDCCF]/70 dark:hover:bg-[#24352B]'
                          : sensors.permissionState === 'denied'
                          ? 'bg-[#7E622B] hover:bg-[#6A5223] text-[#F6F5EF]'
                          : 'bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611]'
                      }`}
                    >
                      <Footprints className="w-3.5 h-3.5 shrink-0" />
                      <span>{motionActionLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddManualSteps(50)}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      +50 Steps
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddManualSteps(250)}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      +250 Steps
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddManualSteps(1000)}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] font-mono tabular-nums whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      +1,000 Walk Burst
                    </button>

                    <button
                      type="button"
                      onClick={onSyncHealthStore}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#78977B]/60 bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#284B38] dark:text-[#A8C2AA] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      Sync HealthKit / Health Connect
                    </button>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xml,.csv,text/xml,text/csv"
                      onChange={(e) => {
                        void handleAppleHealthFile(e);
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#78977B] shrink-0" />
                      <span>Import Apple Health (.xml/.csv)</span>
                    </button>
                  </div>

                  {(sensorNotice || appleImportMsg) && (
                    <div className="space-y-2.5">
                      {sensorNotice && (
                        <div className="space-y-1.5">
                          <div
                            role="status"
                            className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 text-xs text-[#7E622B] dark:text-[#DBC189] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                          >
                            <span className="leading-relaxed">{sensorNotice}</span>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {sensorErrorSource && (
                                <button
                                  type="button"
                                  onClick={onRetryFailedSensor}
                                  className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5223] text-[#F6F5EF] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                  <span>Retry</span>
                                </button>
                              )}
                              {sensorErrorSource === 'motion' &&
                                sensors.permissionState === 'denied' && (
                                  <button
                                    type="button"
                                    onClick={() => window.location.reload()}
                                    className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#B6985A]/60 bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                                    <span>Reload to Re-Prompt</span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={onClearSensorNotice}
                                aria-label="Dismiss sensor notice"
                                className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          {(sensorErrorSource === 'gps' ||
                            sensorErrorSource === 'motion' ||
                            sensorErrorSource === 'ble') &&
                            onOpenGuide && (
                              <div className="flex items-center justify-end">
                                <button
                                  type="button"
                                  onClick={onOpenGuide}
                                  className="min-h-[44px] px-2 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-md"
                                >
                                  View sensor setup steps in App Guide →
                                </button>
                              </div>
                            )}
                        </div>
                      )}

                      {appleImportMsg && (
                        <div
                          role="status"
                          className={`rounded-2xl border px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                            appleImportError
                              ? 'border-[#8F3F3F]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#8F3F3F] dark:text-[#E2A9A9]'
                              : 'border-[#78977B]/55 bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#A8C2AA]'
                          }`}
                        >
                          <span className="leading-relaxed">{appleImportMsg}</span>
                          <div className="flex items-center gap-2 shrink-0">
                            {appleImportError && (
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="min-h-[44px] px-3.5 py-2 rounded-full bg-[#8F3F3F] hover:bg-[#7A3535] text-[#F6F5EF] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>Retry Import</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setAppleImportMsg(null);
                                setAppleImportError(false);
                              }}
                              aria-label="Dismiss import message"
                              className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* 24-Hour Walking Intensity */}
                <section
                  aria-label="24-hour walking intensity"
                  className="border-t border-[#DEDCCF] dark:border-[#24352B] pt-7 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
                    <div>
                      <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                        24-Hour Walking Intensity
                      </h3>
                      <p className="mt-1 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                        {formatHourLabel(activeHourIdx)}{' '}
                        <span aria-hidden="true">·</span>{' '}
                        <span className="font-mono font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                          {(snapshot.hourlySteps[activeHourIdx] ?? 0).toLocaleString()} steps
                        </span>{' '}
                        recorded in this hour
                      </p>
                    </div>
                    <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] font-mono tabular-nums">
                      {rawMaxStepHour > 0
                        ? `Peak hour: ${formatHourLabel(peakStepHourIdx)} · ${rawMaxStepHour.toLocaleString()} steps`
                        : 'No hourly step records yet'}
                    </div>
                  </div>

                  {rawMaxStepHour === 0 && (
                    <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      Hourly step distribution appears once movement is tracked, synced, or imported for{' '}
                      {isHistoricalDate ? formatDateShort(snapshot.dateKey) : 'today'}.
                    </p>
                  )}

                  <div>
                    <div className="h-44 flex items-end gap-0.5 sm:gap-1.5">
                      {snapshot.hourlySteps.map((steps, hour) => {
                        const pct =
                          steps > 0 ? Math.max(6, Math.round((steps / maxStepHour) * 100)) : 3;
                        const highlighted = rawMaxStepHour > 0 && hour === activeHourIdx;
                        return (
                          <button
                            key={hour}
                            type="button"
                            onMouseEnter={() => setHoveredHour(hour)}
                            onFocus={() => setHoveredHour(hour)}
                            onClick={() => setHoveredHour(hour)}
                            aria-label={`${formatHourLabel(hour)}: ${steps.toLocaleString()} steps`}
                            className="flex-1 h-full flex flex-col justify-end group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-xs"
                          >
                            <div
                              style={{ height: `${pct}%` }}
                              className={`w-full rounded-t-sm transition-colors duration-150 ${
                                steps === 0
                                  ? 'bg-[#DEDCCF] dark:bg-[#24352B]'
                                  : highlighted
                                  ? 'bg-[#284B38] dark:bg-[#A8C2AA]'
                                  : 'bg-[#78977B]/70 dark:bg-[#78977B]/60 group-hover:bg-[#284B38] dark:group-hover:bg-[#A8C2AA]'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-[#DEDCCF]/70 dark:border-[#24352B] flex items-center justify-between text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                      <span>00:00</span>
                      <span>06:00</span>
                      <span>12:00</span>
                      <span>18:00</span>
                      <span>23:00</span>
                    </div>
                  </div>
                </section>

                {/* Walk & Speed Summary */}
                <section
                  aria-label="Walk and speed summary"
                  className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#ECEAE0]/55 dark:bg-[#132018] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-[family-name:var(--font-botanical)] text-base sm:text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                      Walk &amp; Speed Summary
                    </h3>
                    {sensors.lastWalkSummary && (
                      <span className="text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
                        {sensors.lastWalkSummary.endedAtLabel}
                      </span>
                    )}
                  </div>

                  {sensors.lastWalkSummary ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:gap-0 lg:divide-x lg:divide-[#DEDCCF]/80 dark:lg:divide-[#24352B] pt-1">
                      <div className="lg:pr-5">
                        <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                          Avg Speed
                        </div>
                        <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
                          {sensors.lastWalkSummary.avgSpeedKmh.toFixed(1)} km/h
                        </div>
                      </div>
                      <div className="lg:px-5">
                        <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                          Distance
                        </div>
                        <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.lastWalkSummary.distanceKm.toFixed(2)} km
                        </div>
                      </div>
                      <div className="lg:px-5">
                        <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                          Pace
                        </div>
                        <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.lastWalkSummary.paceMinPerKm
                            ? `${sensors.lastWalkSummary.paceMinPerKm} min/km`
                            : '--'}
                        </div>
                      </div>
                      <div className="lg:pl-5">
                        <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                          Duration / Steps
                        </div>
                        <div className="mt-1 font-mono text-base font-semibold tabular-nums text-[#343B35] dark:text-[#F2F0E8]">
                          {Math.floor(sensors.lastWalkSummary.durationSec / 60)}m{' '}
                          {sensors.lastWalkSummary.durationSec % 60}s ·{' '}
                          {sensors.lastWalkSummary.steps.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
                      {sensors.gpsActive || sensors.accelerometerActive
                        ? `Recording active session (${Math.floor(
                            sensors.currentWalkDurationSec / 60
                          )}m ${sensors.currentWalkDurationSec % 60}s).`
                        : 'No completed walk recorded yet. Enable Motion or GPS tracking before heading out.'}
                    </p>
                  )}
                </section>

                {/* Connected Sensors & Device Monitoring */}
                <section
                  aria-label="Connected sensors and device monitoring"
                  className="border-t border-[#DEDCCF] dark:border-[#24352B] pt-7 space-y-4"
                >
                  <div>
                    <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                      Connected Sensors &amp; Telemetry
                    </h3>
                    <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      Monitor motion permissions, outdoor GPS pace, Bluetooth heart rate straps, and power sync.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Motion & Gait Sensor */}
                    <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between gap-5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5">
                            <Footprints className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0" />
                            <span>Motion &amp; Gait</span>
                          </span>
                          <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            {motionStatusText}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.sessionSteps.toLocaleString()} steps
                        </div>
                        <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] space-y-0.5">
                          <div className="truncate">
                            {sensors.stepSourceLabel ??
                              (isNativeMobile() ? 'Native pedometer' : 'Motion sensor')}
                          </div>
                          <div>
                            {motionStrideDetail}
                            {sensors.wakeLockActive ? ' · Wake lock on' : ''}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleMotionAction}
                        className={`min-h-[44px] w-full px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                          sensors.accelerometerActive
                            ? 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611] dark:hover:bg-[#89A78C]'
                            : sensors.permissionState === 'denied'
                            ? 'bg-[#7E622B] hover:bg-[#6A5223] text-[#F6F5EF]'
                            : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                        }`}
                      >
                        {sensors.permissionState === 'denied' &&
                          !sensors.accelerometerActive && (
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          )}
                        <span>{motionActionLabel}</span>
                      </button>
                    </div>

                    {/* GPS Location & Distance */}
                    <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between gap-5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5">
                            <MapPin className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0" />
                            <span>GPS Stride</span>
                          </span>
                          <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            {!sensors.gpsSupported
                              ? 'Unavailable'
                              : sensors.gpsAcquiring
                              ? 'Locating...'
                              : sensors.gpsActive
                              ? 'Tracking'
                              : 'Idle'}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.gpsSpeedKmh.toFixed(1)} km/h
                        </div>
                        <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] font-mono tabular-nums space-y-0.5">
                          <div>Session +{sensors.gpsDistanceKm.toFixed(2)} km</div>
                          <div className="font-sans">
                            {sensors.gpsAccuracyM !== null &&
                            sensors.gpsAccuracyM !== undefined
                              ? `Accuracy ±${Math.round(sensors.gpsAccuracyM)} m`
                              : sensors.gpsSupported
                              ? 'Outdoor stride & pace'
                              : 'Geolocation unavailable'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={
                          !sensors.gpsActive && sensorErrorSource === 'gps'
                            ? onRetryGps
                            : onToggleGps
                        }
                        className={`min-h-[44px] w-full px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                          sensors.gpsActive
                            ? 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611] dark:hover:bg-[#89A78C]'
                            : sensorErrorSource === 'gps'
                            ? 'bg-[#7E622B] hover:bg-[#6A5223] text-[#F6F5EF]'
                            : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                        }`}
                      >
                        {sensorErrorSource === 'gps' && !sensors.gpsActive && (
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {sensors.gpsActive
                            ? sensors.gpsAcquiring
                              ? 'Acquiring Fix · Stop GPS'
                              : 'Stop GPS'
                            : sensorErrorSource === 'gps'
                            ? 'Retry GPS Tracking'
                            : 'Enable GPS Tracking'}
                        </span>
                      </button>
                    </div>

                    {/* Web Bluetooth Heart Rate & Device Telemetry */}
                    <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 flex flex-col justify-between gap-5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5">
                            <Heart className="w-4 h-4 text-[#78977B] dark:text-[#A8C2AA] shrink-0" />
                            <span>BLE Heart Rate</span>
                          </span>
                          <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                            {!sensors.bleSupported
                              ? 'Unavailable'
                              : sensors.bleConnected
                              ? 'Connected'
                              : 'Unpaired'}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums text-xl font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.liveHeartRate ? `${sensors.liveHeartRate} bpm` : '-- bpm'}
                        </div>
                        <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] space-y-1">
                          <div className="truncate">
                            {sensors.bleDeviceName ?? 'GATT 0x180D strap / watch'}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums truncate">
                            <Smartphone className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {sensors.networkType} ·{' '}
                              {sensors.downlinkMbps !== null
                                ? `${sensors.downlinkMbps} Mbps`
                                : 'Link active'}{' '}
                              ·{' '}
                              {sensors.batteryLevel !== null
                                ? `${sensors.batteryLevel}%${
                                    sensors.batteryCharging ? ' (Charging)' : ''
                                  }`
                                : 'Power nominal'}
                            </span>
                          </div>
                          <div className="text-[11px]">
                            Auto-sync {settings.sensorAutoSync ? 'enabled' : 'manual'}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <button
                          type="button"
                          onClick={onConnectBleHr}
                          className={`min-h-[44px] w-full px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                            sensors.bleConnected
                              ? 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611] dark:hover:bg-[#89A78C]'
                              : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                          }`}
                        >
                          <Bluetooth className="w-3.5 h-3.5 shrink-0" />
                          <span>{sensors.bleConnected ? 'Disconnect BLE' : 'Pair HR Sensor'}</span>
                        </button>
                        {!sensors.bleConnected && onOpenGearPicks && (
                          <button
                            type="button"
                            onClick={onOpenGearPicks}
                            className="min-h-[44px] w-full text-center text-xs font-medium text-[#284B38] dark:text-[#A8C2AA] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-md"
                          >
                            Browse compatible BLE straps →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            );
          })()}
        </ToolSpaceShell>
      ) : (
        <div className="space-y-8">
          {/* Daily Wellness Glance — unboxed hairline vitals strip */}
          <HomeWidgetSection
            settings={settings}
            todayKey={todayKey}
            selectedDate={snapshot.dateKey}
            dailyTasks={isHistoricalDate ? [] : dailyTasks}
            netCalories={advisorTelemetry.netCalories}
            caloriesTaken={advisorTelemetry.caloriesTaken}
            totalCaloriesBurnt={advisorTelemetry.totalCaloriesBurnt}
            netFluidL={
              advisorTelemetry.hydrationBreakdown?.netEffectiveHydrationL ??
              Math.round((waterIntakeMl / 1000) * 100) / 100
            }
            stepsToday={stepsToday}
            distanceKmToday={distanceKmToday}
            waterIntakeMl={waterIntakeMl}
            dailyWaterGoalMl={settings.dailyWaterGoalMl}
            heartRate={displayHr}
            restingHeartRate={snapshot.restingHeartRate}
            bleConnected={!isHistoricalDate && sensors.bleConnected}
            weather={isHistoricalDate ? null : weather}
            continuousScreenMinutes={isHistoricalDate ? 0 : continuousScreenMinutes}
            notificationPermission={notificationPermission}
            stepsLiveActive={
              !isHistoricalDate && (isNativeMobile() || sensors.accelerometerActive)
            }
            cadenceSpm={isHistoricalDate ? 0 : sensors.cadenceSpm}
            browserNeedsMotionTap={!isHistoricalDate && browserNeedsMotionTap}
            onEnableAccelerometer={onEnableAccelerometer ?? onRetryAccelerometer}
            onGrantWidgetAccess={onGrantWidgetAccess}
            onRequestLockScreenPermission={onRequestLockScreenPermission}
            onRevokeWidgetAccess={onRevokeWidgetAccess}
            onOpenGuide={onOpenGuide}
          />

          {/* Instant Quick Log Bar — effortless water & meal logging */}
          <section
            aria-label="Quick health actions"
            className="space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA] mr-1">
                  Quick Log
                </span>
                <button
                  type="button"
                  disabled={quickWaterBusy}
                  onClick={() => handleQuickAddWater(250)}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-60 text-xs font-semibold text-[#284B38] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Droplets className="w-3.5 h-3.5 text-[#78977B] shrink-0" />
                  <span>+250 ml</span>
                </button>
                <button
                  type="button"
                  disabled={quickWaterBusy}
                  onClick={() => handleQuickAddWater(500)}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-60 text-xs font-semibold text-[#284B38] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Droplets className="w-3.5 h-3.5 text-[#78977B] shrink-0" />
                  <span>+500 ml</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openSpace('calories')}
                  className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Log Meal</span>
                </button>
              </div>
            </div>

            {quickWaterNotice && (
              <p
                role="status"
                aria-live="polite"
                className={`text-xs font-medium ${
                  quickWaterNotice.status === 'failed'
                    ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                    : quickWaterNotice.status === 'pending' ||
                      quickWaterNotice.status === 'saved_local'
                    ? 'text-[#7E622B] dark:text-[#DBC189]'
                    : 'text-[#284B38] dark:text-[#A8C2AA]'
                }`}
              >
                {quickWaterNotice.message}
              </p>
            )}
          </section>

          {/* Sage Check-Up Summary (quiet, no duplicated telemetry tiles) */}
          <div className="border-t border-[#DEDCCF] dark:border-[#24352B] pt-6">
            <HealthAdvisorPanel
              displayMode="summary"
              telemetry={advisorTelemetry}
              analysis={advisorAnalysis}
              analyzing={advisorAnalyzing}
              analyzeError={advisorError}
              chatMessages={advisorMessages}
              savedSessions={savedSageSessions}
              isOnline={isOnline}
              savedChatsRefreshing={savedChatsRefreshing}
              chatLoading={advisorChatLoading}
              chatError={advisorChatError}
              sageAuthState={sageAuthState}
              onRequireSignIn={onRequireSignIn}
              onRequireEmailVerification={onRequireEmailVerification}
              onRunAnalysis={onRunAdvisor}
              onSendMessage={onSendAdvisorMessage}
              onExecuteSageAction={onExecuteSageAction}
              onClearChatError={onClearChatError}
              onArchiveChat={onArchiveSageChat}
              onRefreshSavedChats={onRefreshSavedSageChats}
              onOpenChatSpace={() => openSpace('sage')}
            />
          </div>

          {/* 2-Tier Editorial Health Directory */}
          <section
            aria-label="Health & Body spaces"
            className="space-y-8 border-t border-[#DEDCCF] dark:border-[#24352B] pt-6"
          >
            {/* Tier 1: Daily Essentials (Meals & Hydration) */}
            <div className="space-y-3">
              <h2 className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                Daily Logging
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => openSpace('calories')}
                  className="group min-h-[112px] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] dark:hover:border-[#78977B] p-5 text-left flex flex-col justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        <Utensils className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          Meals &amp; Calories
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          Log meals, workouts, or review saved history
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] shrink-0 transition-colors" />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] border-t border-[#DEDCCF]/70 dark:border-[#24352B] pt-3">
                    <span>{dayCaloriesTaken.toLocaleString()} kcal in</span>
                    <span className="text-[#525F54] dark:text-[#A9B7AA]">
                      {dayActiveBurn.toLocaleString()} kcal active out
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => openSpace('hydration')}
                  className="group min-h-[112px] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] dark:hover:border-[#78977B] p-5 text-left flex flex-col justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        <Droplets className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          Hydration
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          Classify drinks, track timing, and adjust your goal
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] shrink-0 transition-colors" />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] border-t border-[#DEDCCF]/70 dark:border-[#24352B] pt-3">
                    <span>
                      {(dayWaterMl / 1000).toFixed(2)} / {(waterGoalMl / 1000).toFixed(2)} L raw
                    </span>
                    <span className="text-[#525F54] dark:text-[#A9B7AA]">
                      {(
                        advisorTelemetry.hydrationBreakdown?.netEffectiveHydrationL ??
                        dayWaterMl / 1000
                      ).toFixed(2)}{' '}
                      L net
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Tier 2: Hairline-divided secondary health tools */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                More Health Tools
              </h3>
              <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
                {(
                  [
                    {
                      id: 'sage' as HealthToolSpace,
                      title: 'Sage Chat',
                      description:
                        'Ask health questions, review symptoms, or revisit saved conversations',
                      stat:
                        advisorMessages.length > 0
                          ? `${advisorMessages.length} msg${advisorMessages.length === 1 ? '' : 's'}`
                          : `${savedSageSessions.length} saved`,
                    },
                    {
                      id: 'body' as HealthToolSpace,
                      title: 'Body Measurements',
                      description:
                        'Weight, height, waist, hips, BMI/WHR, and 12-month history',
                      stat:
                        advisorTelemetry.bmi > 0
                          ? `BMI ${advisorTelemetry.bmi.toFixed(1)}`
                          : 'Add stats',
                    },
                    {
                      id: 'sensors' as HealthToolSpace,
                      title: 'Steps & Sensors',
                      description:
                        'Motion tracking, GPS walks, BLE heart rate, and Apple Health import',
                      stat: `${snapshot.totalSteps.toLocaleString()} steps`,
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openSpace(item.id)}
                    className="group w-full min-h-[68px] py-3.5 px-1 flex items-center justify-between gap-4 text-left hover:bg-[#ECEAE0]/45 dark:hover:bg-[#132018]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      {item.id === 'sage' ? (
                        <img
                          src={SAGE_PORTRAIT_IMAGE.src}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                        />
                      ) : item.id === 'body' ? (
                        <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                          <Scale className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" />
                        </span>
                      ) : (
                        <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                          <Activity className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" />
                        </span>
                      )}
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
                      <span className="hidden sm:inline font-mono text-xs tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                        {item.stat}
                      </span>
                      <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
