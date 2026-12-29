import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bluetooth,
  Check,
  Droplets,
  FileText,
  Footprints,
  Heart,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Smartphone,
  Stethoscope,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import { SensorErrorSource } from '../hooks/useHealthSensors';
import { AppleHealthImportSummary, parseAppleHealthExport } from '../lib/appleHealthImport';
import { formatFluidVolumeDisplay } from '../lib/fluidVolumeUnits';
import { formatDateShort, formatHourLabel } from '../lib/formatters';
import { isNativeMobile } from '../lib/nativeBridge';
import { formatSleepMinutes } from '../lib/sleepFormUtils';
import { SageChatRequestOptions } from '../services/advisorService';
import { CalorieLogSyncStatus, SleepLogSyncStatus } from '../services/cloudSync';
import {
  AdvisorChatMessage,
  CalorieLog,
  DailySnapshot,
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
  MealGoalMode,
  MealTimetableEntry,
  MeasurementLog,
  MedicalRecord,
  PlannerTask,
  SageProposedAction,
  SavedSageChatSession,
  SensorLiveMetrics,
  SleepLog,
  UserSettings,
  WaterLog,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';
import { DEFAULT_MEDICAL_RECORD, deriveEffectiveEgfr, hasMedicalRecordData } from '../lib/medicalRecords';
import type { SageReportFreshness } from '../lib/sageReportFreshness';
import { MealTimetableActionResult } from './MealTimetableCard';
import { BodyMetricsCalculator } from './BodyMetricsCalculator';
import { HealthAdvisorPanel } from './HealthAdvisorPanel';
import { HomeWidgetSection } from './HomeWidgetSection';
import { QuickWaterResult } from './HomeHubView';
import { HydrationTrackerCard } from './HydrationTrackerCard';
import { MeasurementHistoryCard } from './MeasurementHistoryCard';
import { MedicalRecordActionResult, MedicalRecordsCard } from './MedicalRecordsCard';
import { SleepDeleteResult, SleepTrackingCard } from './SleepTrackingCard';
import {
  ToolSpaceItem,
  ToolSpaceShell,
} from './ToolSpaceGrid';

export type HealthToolSpace =
  | 'calories'
  | 'hydration'
  | 'sleep'
  | 'sage'
  | 'body'
  | 'medical'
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
  advisorReportFreshness?: SageReportFreshness;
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
  sleepLogs: SleepLog[];
  sleepSyncStates: Record<string, SleepLogSyncStatus>;
  onAddSleepLog: (
    entry: Omit<SleepLog, 'sleepId' | 'ownerId'>
  ) => { ok: true } | { ok: false; error: string };
  onUpdateSleepLog: (
    entry: SleepLog
  ) => { ok: true } | { ok: false; error: string };
  onDeleteSleepLog: (sleepId: string) => void | Promise<SleepDeleteResult>;
  onRetrySleepLogSync?: (sleepId: string) => void;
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
  medicalRecord?: MedicalRecord;
  onSaveMedicalRecord?: (
    next: MedicalRecord
  ) => Promise<MedicalRecordActionResult> | MedicalRecordActionResult;
  onClearMedicalRecord?: () =>
    | Promise<MedicalRecordActionResult>
    | MedicalRecordActionResult;
  sageAuthState?: 'verified' | 'signin' | 'unverified';
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
  mealTimetable?: MealTimetableEntry[];
  onSaveMealTimetableEntry?: (
    entry: MealTimetableEntry
  ) => Promise<MealTimetableActionResult>;
  onDeleteMealTimetableEntry?: (
    entryId: string
  ) => Promise<MealTimetableActionResult>;
  onApplyMealTimetablePlan?: (params: {
    scope: 'day' | 'week';
    dayOfWeek: number;
    entries: MealTimetableEntry[];
  }) => Promise<MealTimetableActionResult>;
  onUpdateCalorieGoalMode?: (goalMode: MealGoalMode) => void;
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
    case 'sleep':
      return 'sleep';
    case 'sage':
    case 'vitals':
      return 'sage';
    case 'body':
      return 'body';
    case 'medical':
      return 'medical';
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
  advisorReportFreshness,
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
  sleepLogs,
  sleepSyncStates,
  onAddSleepLog,
  onUpdateSleepLog,
  onDeleteSleepLog,
  onRetrySleepLogSync,
  waterLogs,
  onAddWaterLog,
  onUpdateWaterLog,
  onDeleteWaterLog,
  onUpdateWaterGoal,
  measurementLogs,
  onAddMeasurementLog,
  onDeleteMeasurementLog,
  medicalRecord = DEFAULT_MEDICAL_RECORD,
  onSaveMedicalRecord,
  onClearMedicalRecord,
  sageAuthState = 'verified',
  onRequireSignIn,
  onRequireEmailVerification,
  mealTimetable = [],
  onSaveMealTimetableEntry,
  onDeleteMealTimetableEntry,
  onApplyMealTimetablePlan,
  onUpdateCalorieGoalMode,
  checkupFocusRequest,
}: HealthSensorsViewProps) {
  const [activeSpace, setActiveSpace] = useState<HealthToolSpace | null>(null);
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [appleImportMsg, setAppleImportMsg] = useState<string | null>(null);
  const [appleImportError, setAppleImportError] = useState(false);
  const [appleImporting, setAppleImporting] = useState(false);
  const [quickWaterBusy, setQuickWaterBusy] = useState(false);
  const [quickWaterAdded, setQuickWaterAdded] = useState(false);
  const [quickWaterNotice, setQuickWaterNotice] = useState<QuickWaterResult | null>(null);
  const quickWaterSeqRef = useRef(0);
  const quickWaterTimerRef = useRef<number | null>(null);
  const quickWaterAddedTimerRef = useRef<number | null>(null);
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
      if (quickWaterAddedTimerRef.current !== null) {
        window.clearTimeout(quickWaterAddedTimerRef.current);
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

    if (quickWaterAddedTimerRef.current !== null) {
      window.clearTimeout(quickWaterAddedTimerRef.current);
    }
    setQuickWaterAdded(true);
    quickWaterAddedTimerRef.current = window.setTimeout(() => {
      quickWaterAddedTimerRef.current = null;
      setQuickWaterAdded(false);
    }, 2200);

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
        message: `Added ${formatFluidVolumeDisplay(amountMl, 'cl')} — saving...`,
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
        message: `Added ${formatFluidVolumeDisplay(amountMl, 'cl')}.`,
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
    setAppleImporting(true);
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
    } finally {
      setAppleImporting(false);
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

  const daySleepLogs = useMemo(
    () => sleepLogs.filter((l) => l.dateKey === snapshot.dateKey),
    [sleepLogs, snapshot.dateKey]
  );

  const dayOvernightMin = useMemo(
    () =>
      daySleepLogs
        .filter((l) => !l.isNap)
        .reduce((sum, l) => sum + l.durationMinutes, 0),
    [daySleepLogs]
  );

  const dayNapMin = useMemo(
    () =>
      daySleepLogs
        .filter((l) => l.isNap)
        .reduce((sum, l) => sum + l.durationMinutes, 0),
    [daySleepLogs]
  );

  const daySleepMin = dayOvernightMin + dayNapMin;

  const daySleepBedMin = useMemo(
    () => daySleepLogs.reduce((sum, l) => sum + l.timeInBedMinutes, 0),
    [daySleepLogs]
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
        id: 'sleep',
        title: 'Sleep',
        description:
          'Log overnight sleep or naps, review efficiency, and track bedtime consistency. Naps count in daily total, excluded from overnight averages.',
        statText:
          daySleepMin > 0
            ? `${formatSleepMinutes(daySleepMin)} total · Night ${
                dayOvernightMin > 0 ? formatSleepMinutes(dayOvernightMin) : '—'
              } · Nap ${dayNapMin > 0 ? formatSleepMinutes(dayNapMin) : '—'}`
            : 'Log sleep',
        artwork: 'sleep',
        tone: 'indigo',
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
        id: 'medical',
        title: 'Medical Records',
        description:
          'Optional kidney filtration (eGFR), glycemic, liver & doctor fluid limits for smarter fluid balance.',
        statText: hasMedicalRecordData(medicalRecord)
          ? medicalRecord.fluidRestrictionMl > 0
            ? `Cap ${(medicalRecord.fluidRestrictionMl / 1000).toFixed(1)} L`
            : deriveEffectiveEgfr(medicalRecord) > 0
            ? `eGFR ${deriveEffectiveEgfr(medicalRecord)}`
            : 'Saved'
          : 'Optional',
        artwork: 'medical',
        tone: 'emerald',
      },
      {
        id: 'sensors',
        title: 'Steps & Sensors',
        description:
          'Connect phone motion, GPS walks, heart rate straps, or import Apple Health.',
        statText: `${snapshot.totalSteps.toLocaleString()} steps`,
        artwork: 'sensors',
        tone: 'rose',
      },
    ],
    [
      dayCaloriesTaken,
      dayActiveBurn,
      dayWaterMl,
      waterGoalMl,
      daySleepMin,
      advisorMessages.length,
      savedSageSessions.length,
      advisorTelemetry.bmi,
      medicalRecord,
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
              mealTimetable={mealTimetable}
              preferredName={advisorTelemetry.preferredName}
              mealTimetableAuthState={sageAuthState}
              onSaveMealTimetableEntry={onSaveMealTimetableEntry}
              onDeleteMealTimetableEntry={onDeleteMealTimetableEntry}
              onApplyMealTimetablePlan={onApplyMealTimetablePlan}
              defaultGoalMode={settings.calorieGoalMode}
              onboardingGoals={settings.onboardingGoals}
              dailyStepGoal={settings.dailyStepGoal}
              recentCaloriesBurnt={advisorTelemetry.totalCaloriesBurnt}
              onGoalModeChange={onUpdateCalorieGoalMode}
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
              medicalRecord={medicalRecord}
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

          {activeToolItem.id === 'sleep' && (
            <SleepTrackingCard
              selectedDate={snapshot.dateKey}
              sleepLogs={sleepLogs}
              sleepSyncStates={sleepSyncStates}
              isOnline={isOnline}
              sageAuthState={sageAuthState}
              onAddSleepLog={onAddSleepLog}
              onUpdateSleepLog={onUpdateSleepLog}
              onDeleteSleepLog={onDeleteSleepLog}
              onRetrySleepLogSync={onRetrySleepLogSync}
            />
          )}

          {activeToolItem.id === 'sage' && (
            <HealthAdvisorPanel
              displayMode="chat"
              telemetry={advisorTelemetry}
              analysis={advisorAnalysis}
              reportFreshness={advisorReportFreshness}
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

          {activeToolItem.id === 'medical' && (
            <MedicalRecordsCard
              record={medicalRecord}
              sageAuthState={sageAuthState}
              onSaveMedicalRecord={
                onSaveMedicalRecord ??
                (() => ({
                  ok: true,
                  message: 'Medical record saved locally.',
                }))
              }
              onClearMedicalRecord={
                onClearMedicalRecord ??
                (() => ({
                  ok: true,
                  message: 'Medical record cleared.',
                }))
              }
              onRequireSignIn={onRequireSignIn}
              onRequireEmailVerification={onRequireEmailVerification}
            />
          )}

          {activeToolItem.id === 'sensors' && (() => {
            const safeStepGoal = Math.max(1, settings.dailyStepGoal || 10000);
            const stepGoalPct = Math.min(
              100,
              Math.max(0, Math.round((stepsToday / safeStepGoal) * 100))
            );
            const motionDenied =
              !sensors.accelerometerActive && sensors.permissionState === 'denied';
            const motionStatusText = sensors.accelerometerActive
              ? sensors.cadenceSpm > 0
                ? `Auto-counting on · ${sensors.cadenceSpm} spm`
                : 'Auto-counting on'
              : motionDenied
              ? 'Motion access denied'
              : !isNativeMobile() && browserNeedsMotionTap
              ? 'Safari tap needed to resume live steps'
              : 'Live motion paused';

            return (
              <div className="space-y-8">
                {/* 1. Editorial Steps Hero */}
                <section aria-label="Daily steps overview" className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                        {isHistoricalDate
                          ? `Saved snapshot · ${formatDateShort(snapshot.dateKey)}`
                          : `Today · ${formatDateShort(snapshot.dateKey)}`}
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <h2 className="font-mono tabular-nums text-4xl sm:text-5xl font-medium tracking-[-0.03em] text-[#343B35] dark:text-[#F2F0E8]">
                          {stepsToday.toLocaleString()}
                        </h2>
                        <span className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium text-[#525F54] dark:text-[#A9B7AA]">
                          steps
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
                        <span className="font-mono tabular-nums font-medium text-[#284B38] dark:text-[#A8C2AA]">
                          {stepGoalPct}%
                        </span>{' '}
                        of {safeStepGoal.toLocaleString()} daily goal
                        <span aria-hidden="true"> · </span>
                        <span>
                          {isHistoricalDate
                            ? `Historical log (${motionStatusText.toLowerCase()} for today)`
                            : motionStatusText}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={
                        motionDenied
                          ? onRetryAccelerometer
                          : onToggleAccelerometer
                      }
                      className={`min-h-[48px] px-5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        sensors.accelerometerActive
                          ? 'border border-[#284B38]/40 dark:border-[#78977B]/50 bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#A8C2AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                          : motionDenied
                          ? 'bg-[#7E622B] hover:bg-[#6A5224] text-[#F6F5EF]'
                          : 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF]'
                      }`}
                    >
                      <Footprints className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {sensors.accelerometerActive
                          ? 'Auto-Counting On (Pause)'
                          : motionDenied
                          ? 'Retry Motion Access'
                          : 'Resume Live Steps'}
                      </span>
                    </button>
                  </div>

                  {/* Restrained Goal Progress Track */}
                  <div
                    role="progressbar"
                    aria-label="Daily step goal progress"
                    aria-valuenow={stepGoalPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-1.5 w-full rounded-full bg-[#DEDCCF]/85 dark:bg-[#24352B] overflow-hidden"
                  >
                    <div
                      style={{ width: `${stepsToday > 0 ? stepGoalPct : 0}%` }}
                      className="h-full rounded-full bg-[#284B38] dark:bg-[#78977B] transition-all duration-300"
                    />
                  </div>

                  {/* Hairline-Divided Daily Activity Strip */}
                  <div className="grid grid-cols-3 divide-x divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B] py-3.5">
                    <div className="pr-3 sm:pr-5">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Distance
                      </div>
                      <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                        {distanceKmToday.toFixed(2)}{' '}
                        <span className="text-xs font-sans font-normal text-[#525F54] dark:text-[#A9B7AA]">
                          km
                        </span>
                      </div>
                    </div>
                    <div className="px-3 sm:px-5">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Active Time
                      </div>
                      <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                        {snapshot.activeMinutes.toLocaleString()}{' '}
                        <span className="text-xs font-sans font-normal text-[#525F54] dark:text-[#A9B7AA]">
                          min
                        </span>
                      </div>
                    </div>
                    <div className="pl-3 sm:pl-5">
                      <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                        Active Burn
                      </div>
                      <div className="mt-1 font-mono tabular-nums text-lg sm:text-xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                        {snapshot.caloriesKcal.toLocaleString()}{' '}
                        <span className="text-xs font-sans font-normal text-[#525F54] dark:text-[#A9B7AA]">
                          kcal
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Honest Sensor & Import Notices */}
                {(sensorNotice || appleImportMsg) && (
                  <div className="space-y-3" aria-live="polite">
                    {sensorNotice && (
                      <div className="space-y-2">
                        <div
                          role={sensorErrorSource ? 'alert' : 'status'}
                          className={`rounded-2xl border px-4 py-3.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                            sensorErrorSource
                              ? 'border-[#B6985A]/55 bg-[#FAF9F5] dark:bg-[#132018] text-[#7E622B] dark:text-[#DBC189]'
                              : 'border-[#78977B]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#A8C2AA]'
                          }`}
                        >
                          <div className="space-y-0.5 leading-relaxed">
                            <span className="font-semibold mr-1.5">
                              {sensorErrorSource ? 'Sensor status:' : 'Health sync:'}
                            </span>
                            <span className="text-[#343B35] dark:text-[#F2F0E8]">
                              {sensorNotice}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {sensorErrorSource && (
                              <button
                                type="button"
                                onClick={onRetryFailedSensor}
                                className="min-h-[44px] px-4 rounded-full bg-[#7E622B] hover:bg-[#6A5224] text-[#F6F5EF] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                              >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Retry</span>
                              </button>
                            )}
                            {sensorErrorSource === 'motion' &&
                              sensors.permissionState === 'denied' && (
                                <button
                                  type="button"
                                  onClick={() => window.location.reload()}
                                  className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>Reload to Re-Prompt</span>
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={onClearSensorNotice}
                              aria-label="Dismiss sensor notice"
                              className="min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                            >
                              <X className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        {(sensorErrorSource === 'gps' ||
                          sensorErrorSource === 'motion' ||
                          sensorErrorSource === 'ble') &&
                          onOpenGuide && (
                            <div className="flex justify-end">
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
                        role={appleImportError ? 'alert' : 'status'}
                        className={`rounded-2xl border px-4 py-3.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                          appleImportError
                            ? 'border-[#B87B7B]/60 bg-[#FAF9F5] dark:bg-[#132018] text-[#8F3F3F] dark:text-[#E2A9A9]'
                            : 'border-[#78977B]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#A8C2AA]'
                        }`}
                      >
                        <div className="space-y-0.5 leading-relaxed">
                          <span className="font-semibold mr-1.5">
                            {appleImportError ? 'Import issue:' : 'Import complete:'}
                          </span>
                          <span className="text-[#343B35] dark:text-[#F2F0E8]">
                            {appleImportMsg}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {appleImportError && (
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="min-h-[44px] px-4 rounded-full bg-[#8F3F3F] hover:bg-[#763232] text-[#F6F5EF] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                            >
                              <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
                            className="min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. 24-Hour Walking Intensity (Selected Date) */}
                <section
                  aria-label="24-hour walking intensity"
                  className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-6 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
                    <div>
                      <h3 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                        24-Hour Walking Intensity
                      </h3>
                      <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                        {formatDateShort(snapshot.dateKey)}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono">{formatHourLabel(activeHourIdx)}</span>
                        <span aria-hidden="true"> — </span>
                        <span className="font-mono font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                          {(snapshot.hourlySteps[activeHourIdx] ?? 0).toLocaleString()} steps
                        </span>
                      </p>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                      {rawMaxStepHour > 0
                        ? `Peak hour: ${formatHourLabel(peakStepHourIdx)} (${rawMaxStepHour.toLocaleString()})`
                        : 'No hourly steps recorded yet'}
                    </div>
                  </div>

                  <div>
                    <div className="h-40 sm:h-44 flex items-end gap-0.5 sm:gap-1.5 border-b border-[#DEDCCF] dark:border-[#24352B] pb-1">
                      {snapshot.hourlySteps.map((steps, hour) => {
                        const pct =
                          steps > 0 ? Math.max(6, Math.round((steps / maxStepHour) * 100)) : 0;
                        const highlighted = rawMaxStepHour > 0 && hour === activeHourIdx;
                        return (
                          <button
                            key={hour}
                            type="button"
                            onMouseEnter={() => setHoveredHour(hour)}
                            onFocus={() => setHoveredHour(hour)}
                            onClick={() => setHoveredHour(hour)}
                            aria-label={`${formatHourLabel(hour)}: ${steps.toLocaleString()} steps`}
                            aria-pressed={highlighted}
                            className="flex-1 h-full min-h-[44px] flex flex-col justify-end items-center group rounded-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            {steps === 0 ? (
                              <div className="w-full h-[2px] rounded-full bg-[#DEDCCF] dark:bg-[#24352B] group-hover:bg-[#78977B]/60 transition-colors" />
                            ) : (
                              <div
                                style={{ height: `${pct}%` }}
                                className={`w-full rounded-t-sm transition-colors duration-150 ${
                                  highlighted
                                    ? 'bg-[#284B38] dark:bg-[#91AD94]'
                                    : 'bg-[#78977B]/45 group-hover:bg-[#78977B]/85'
                                }`}
                              />
                            )}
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

                  <p className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                    Tap or hover any hour to inspect activity. Multi-day step trends appear in Weekly Report.
                  </p>
                </section>

                {/* 3. Connected Device Sensors (Today Live Telemetry) */}
                <section aria-label="Connected device sensors" className="space-y-4">
                  <div className="space-y-1">
                    <h3 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                      {isHistoricalDate
                        ? 'Live Device Sensors (Today)'
                        : 'Connected Sensors & Devices'}
                    </h3>
                    <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      {isHistoricalDate
                        ? `You are browsing ${formatDateShort(snapshot.dateKey)}. Hardware sensors below always track Today (${formatDateShort(todayKey)}).`
                        : sensors.accelerometerActive || isNativeMobile()
                        ? 'Motion tracking runs on-device. Pair GPS stride, a heart rate strap, or inspect device telemetry below.'
                        : 'Enable motion tracking, start a GPS walk, or pair a Bluetooth heart rate strap.'}
                    </p>
                  </div>

                  <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
                    {/* GPS Stride */}
                    <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                          <MapPin
                            className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              GPS Stride
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                sensors.gpsActive
                                  ? 'text-[#284B38] dark:text-[#A8C2AA]'
                                  : sensorErrorSource === 'gps'
                                  ? 'text-[#7E622B] dark:text-[#DBC189]'
                                  : 'text-[#525F54] dark:text-[#A9B7AA]'
                              }`}
                            >
                              {sensors.gpsAcquiring
                                ? 'Locating…'
                                : sensors.gpsActive
                                ? 'Tracking'
                                : sensorErrorSource === 'gps'
                                ? 'Attention needed'
                                : 'Idle'}
                            </span>
                          </div>
                          <div className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                            <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              {sensors.gpsSpeedKmh.toFixed(1)} km/h
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>Session +{sensors.gpsDistanceKm.toFixed(2)} km</span>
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
                        className={`min-h-[44px] px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                          sensors.gpsActive
                            ? 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF]'
                            : !sensors.gpsActive && sensorErrorSource === 'gps'
                            ? 'bg-[#7E622B] hover:bg-[#6A5224] text-[#F6F5EF]'
                            : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8]'
                        }`}
                      >
                        {sensorErrorSource === 'gps' && !sensors.gpsActive && (
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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

                    {/* Web Bluetooth Heart Rate */}
                    <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                          <Heart
                            className="w-4 h-4 text-[#8F3F3F] dark:text-[#E2A9A9]"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              BLE Heart Rate
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                sensors.bleConnected
                                  ? 'text-[#284B38] dark:text-[#A8C2AA]'
                                  : 'text-[#525F54] dark:text-[#A9B7AA]'
                              }`}
                            >
                              {sensors.bleConnected ? 'Connected' : 'Unpaired'}
                            </span>
                          </div>
                          <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                            <span className="font-mono tabular-nums font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              {sensors.liveHeartRate ? `${sensors.liveHeartRate} BPM` : '-- BPM'}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{sensors.bleDeviceName ?? 'GATT 0x180D strap / watch'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!sensors.bleConnected && onOpenGearPicks && (
                          <button
                            type="button"
                            onClick={onOpenGearPicks}
                            className="min-h-[44px] px-3 text-xs font-medium text-[#284B38] dark:text-[#A8C2AA] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded-md"
                          >
                            Compatible straps →
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onConnectBleHr}
                          className={`min-h-[44px] px-4 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                            sensors.bleConnected
                              ? 'bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF]'
                              : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8]'
                          }`}
                        >
                          <Bluetooth className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{sensors.bleConnected ? 'Disconnect BLE' : 'Pair HR Sensor'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Device Telemetry */}
                    <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="flex items-start gap-3.5 min-w-0">
                        <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                          <Smartphone
                            className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA]"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              Device Telemetry
                            </span>
                            <span className="text-[11px] font-medium text-[#284B38] dark:text-[#A8C2AA]">
                              Live
                            </span>
                          </div>
                          <div className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                            <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                              {sensors.networkType}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {sensors.downlinkMbps !== null
                                ? `${sensors.downlinkMbps} Mbps`
                                : 'Link active'}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>
                              {sensors.batteryLevel !== null
                                ? `${sensors.batteryLevel}%${
                                    sensors.batteryCharging ? ' (Charging)' : ''
                                  }`
                                : 'Power nominal'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="inline-flex items-center gap-1.5 text-xs text-[#525F54] dark:text-[#A9B7AA] shrink-0 pl-[54px] sm:pl-0">
                        <Activity
                          className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Auto-sync {settings.sensorAutoSync ? 'enabled' : 'manual'}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* 4. Walk & Speed Summary (Current / Last Session) */}
                <section aria-label="Walk and speed summary" className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                      {isHistoricalDate
                        ? 'Walk & Speed Summary (Today’s Live Session)'
                        : 'Walk & Speed Summary'}
                    </h3>
                    {sensors.lastWalkSummary && (
                      <span className="text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
                        Ended {sensors.lastWalkSummary.endedAtLabel}
                      </span>
                    )}
                  </div>

                  {sensors.lastWalkSummary ? (
                    <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-0 sm:divide-x sm:divide-[#DEDCCF] dark:sm:divide-[#24352B]">
                      <div className="sm:pr-5">
                        <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                          Avg Speed
                        </div>
                        <div className="mt-1 font-mono tabular-nums text-lg font-medium text-[#284B38] dark:text-[#A8C2AA]">
                          {sensors.lastWalkSummary.avgSpeedKmh.toFixed(1)} km/h
                        </div>
                      </div>
                      <div className="sm:px-5">
                        <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                          Distance
                        </div>
                        <div className="mt-1 font-mono tabular-nums text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.lastWalkSummary.distanceKm.toFixed(2)} km
                        </div>
                      </div>
                      <div className="sm:px-5">
                        <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                          Pace
                        </div>
                        <div className="mt-1 font-mono tabular-nums text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          {sensors.lastWalkSummary.paceMinPerKm
                            ? `${sensors.lastWalkSummary.paceMinPerKm} min/km`
                            : '--'}
                        </div>
                      </div>
                      <div className="sm:pl-5">
                        <div className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                          Duration / Steps
                        </div>
                        <div className="mt-1 font-mono tabular-nums text-base font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          {Math.floor(sensors.lastWalkSummary.durationSec / 60)}m{' '}
                          {sensors.lastWalkSummary.durationSec % 60}s ·{' '}
                          {sensors.lastWalkSummary.steps.toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] py-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
                      {sensors.gpsActive || sensors.accelerometerActive
                        ? `Recording active session (${Math.floor(
                            sensors.currentWalkDurationSec / 60
                          )}m ${sensors.currentWalkDurationSec % 60}s). Summary updates once you pause or rest.`
                        : 'No completed walk recorded in this session yet.'}
                    </p>
                  )}
                </section>

                {/* 5. Quick Steps & Health Store Sync / Import */}
                <section
                  aria-label="Manual step check-in and health export import"
                  className="pt-4 border-t border-[#DEDCCF] dark:border-[#24352B] grid grid-cols-1 lg:grid-cols-2 gap-6"
                >
                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        Quick Step Check-In
                      </h3>
                      <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                        {isHistoricalDate
                          ? `Manual additions always record to Today (${formatDateShort(todayKey)}), not ${formatDateShort(snapshot.dateKey)}.`
                          : 'Add missed indoor or treadmill steps directly to today’s total.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onAddManualSteps(50)}
                        className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        +50 Steps
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddManualSteps(250)}
                        className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        +250 Steps
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddManualSteps(1000)}
                        className="min-h-[44px] px-4 rounded-full border border-[#284B38]/35 dark:border-[#78977B]/45 bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        +1,000 Walk Burst
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                        Apple Health &amp; OS Sync
                      </h3>
                      <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                        Sync native HealthKit / Health Connect or import an Apple Health XML/CSV export.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onSyncHealthStore}
                        className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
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
                        disabled={appleImporting}
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-60 text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] whitespace-nowrap inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        <Upload
                          className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {appleImporting
                            ? 'Reading export…'
                            : 'Import Apple Health (.xml/.csv)'}
                        </span>
                      </button>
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
                  <span>+25 cl</span>
                </button>
                <button
                  type="button"
                  disabled={quickWaterBusy}
                  onClick={() => handleQuickAddWater(500)}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-60 text-xs font-semibold text-[#284B38] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Droplets className="w-3.5 h-3.5 text-[#78977B] shrink-0" />
                  <span>+50 cl</span>
                </button>
                {quickWaterAdded && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] animate-terra-fade-in"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Added</span>
                  </span>
                )}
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
              reportFreshness={advisorReportFreshness}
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
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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

                <button
                  type="button"
                  onClick={() => openSpace('sleep')}
                  className="group min-h-[112px] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] dark:hover:border-[#78977B] p-5 text-left flex flex-col justify-between gap-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                        <Moon className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          Sleep
                        </div>
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          Log overnight sleep or naps and review efficiency
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#F2F0E8] shrink-0 transition-colors" />
                  </div>
                  <div className="space-y-1.5 border-t border-[#DEDCCF]/70 dark:border-[#24352B] pt-3">
                    <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
                      <span>
                        {daySleepMin > 0
                          ? `Total ${formatSleepMinutes(daySleepMin)}`
                          : 'No sleep logged'}
                      </span>
                      <span className="text-[#525F54] dark:text-[#A9B7AA]">
                        {daySleepBedMin > 0
                          ? `${formatSleepMinutes(daySleepBedMin)} in bed`
                          : `${sleepLogs.length} saved`}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                      <span className="font-mono tabular-nums">
                        Night {dayOvernightMin > 0 ? formatSleepMinutes(dayOvernightMin) : '—'} · Nap{' '}
                        {dayNapMin > 0 ? formatSleepMinutes(dayNapMin) : '—'}
                      </span>
                      <span>Naps excluded from overnight avg</span>
                    </div>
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
                      id: 'medical' as HealthToolSpace,
                      title: 'Medical Records',
                      description:
                        'Optional kidney filtration (eGFR), glycemic, liver & doctor fluid limits for smarter fluid balance.',
                      stat: hasMedicalRecordData(medicalRecord)
                        ? medicalRecord.fluidRestrictionMl > 0
                          ? `Cap ${(medicalRecord.fluidRestrictionMl / 1000).toFixed(1)} L`
                          : deriveEffectiveEgfr(medicalRecord) > 0
                          ? `eGFR ${deriveEffectiveEgfr(medicalRecord)}`
                          : 'Saved'
                        : 'Optional',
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
                      {item.id === 'medical' ? (
                        <span className="relative w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" />
                          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#F5F3EC] dark:bg-[#0E1812] ring-1 ring-[#ECEAE0] dark:ring-[#1E2C23] flex items-center justify-center">
                            <Stethoscope className="w-2.5 h-2.5 text-[#284B38] dark:text-[#A8C2AA]" />
                          </span>
                        </span>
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
