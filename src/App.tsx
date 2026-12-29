import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Home, RefreshCw, X } from 'lucide-react';
import { AppAnalyticsView } from './components/AppAnalyticsView';
import { AppGuideView } from './components/AppGuideView';
import {
  AccountGateScreen,
  AuthModal,
  ProfileDraft,
} from './components/AuthModal';
import { CloudSyncView } from './components/CloudSyncView';
import {
  DailyPlannerView,
  PlannerToolSpace,
} from './components/DailyPlannerView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FriendsView } from './components/FriendsView';
import { FullCalendarModal } from './components/FullCalendarModal';
import {
  HealthCheckupSection,
  HealthSensorsView,
} from './components/HealthSensorsView';
import {
  ALL_TOOL_METADATA,
  HomeHubView,
  QuickWaterResult,
} from './components/HomeHubView';
import { LogUsageModal } from './components/LogUsageModal';
import { NavigationDrawer } from './components/NavigationDrawer';
import { NotificationCenterBanner } from './components/NotificationCenterBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OnboardingFlow } from './components/OnboardingFlow';
import { PermissionsSyncView } from './components/PermissionsSyncView';
import { RopeScrollClimber } from './components/RopeScrollClimber';
import { SettingsView } from './components/SettingsView';
import { SleepDeleteResult } from './components/SleepTrackingCard';
import {
  resolveSceneForTab,
  StoryScene,
  StorytellingBackdrop,
  StorytellingBanner,
} from './components/StorytellingBackdrop';
import { SageLoadingMotion } from './components/SageLoadingMotion';
import { SageSanctuaryView } from './components/SageSanctuaryView';
import { TopNav } from './components/TopNav';
import { WeatherGearView } from './components/WeatherGearView';
import { WeeklyReportView } from './components/WeeklyReportView';
import { MapLoadingSkeleton } from './components/LoadingSkeletons';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';

const WorldMapsView = lazy(() =>
  import('./components/WorldMapsView').then((mod) => ({
    default: mod.WorldMapsView,
  }))
);
import { StepEventMeta, useHealthSensors } from './hooks/useHealthSensors';
import {
  createInitialStepFusionState,
  reconcileDailySteps,
  type StepFusionState,
} from './lib/stepFusion';
import { getWeekSundayDateKey } from './lib/dateCalendar';
import {
  getBrowserNotificationPermission,
  playAdvisoryPing,
  playAlarmChime,
  requestBrowserNotificationPermission,
  sendBrowserNotification,
} from './lib/alarms';
import { AppleHealthImportSummary } from './lib/appleHealthImport';
import {
  auth,
  AuthActionError,
  checkAuthRedirectResult,
  deleteCurrentAuthAccount,
  ensureFreshVerifiedToken,
  reloadCurrentUser,
  resendVerificationEmail,
  setOrUpdateAccountPassword,
  signInWithApple,
  signInWithEmailAccount,
  signInWithGoogle,
  signOutUser,
  signUpWithEmailAccount,
  updateAuthDisplayName,
  updateUserEmailWithVerification,
  userHasPasswordProvider,
  waitForStrictAuthCheck,
} from './lib/firebase';
import {
  computeBmiWhrFluidTargetBand,
  inferFluidCategory,
} from './lib/fluidClassification';
import {
  formatFluidVolumeDisplay,
  getPreferredFluidVolumeUnit,
} from './lib/fluidVolumeUnits';
import { sortCalorieLogsNewestFirst } from './lib/formatters';
import {
  getPalCompanionLine,
  getTimeOfDayGreeting,
  resolveCallName,
} from './lib/greeting';
import {
  cancelNativeTaskAlarm,
  doesBrowserRequireMotionTap,
  fetchNativeDailyAppAndDataUsage,
  getPhonePermissionStatus,
  hasRememberedStepPermission,
  isNativeMobile,
  openPhoneAppSettings,
  openPhoneUsageAccessSettings,
  PhonePermissionsReport,
  requestNativeNotificationPermission,
  requestPhoneMotionPermission,
  scheduleNativeTaskAlarm,
  setRememberedStepPermission,
  subscribeAppResume,
} from './lib/nativeBridge';
import { reportCrashError, trackAnalyticsEvent } from './lib/monitoring';
import {
  buildProactiveRiskNotification,
  computeHealthAdvisorTelemetry,
  filterBannerEligibleRiskFlags,
  pruneExpiredNotifications,
  reconcileProactiveHealthAlerts,
  SAGE_ANNOUNCEMENT_TTL_MS,
} from './lib/healthMetrics';
import {
  buildSageTelemetrySlides,
  SageSlideItem,
} from './lib/sageSlides';
import { TOOL_IMAGES } from './lib/toolImages';
import { validateSleepLog } from './lib/sleepUtils';
import {
  createInitialCalorieLogs,
  createInitialPlannerTasks,
  createInitialWaterLogs,
  DEFAULT_USER_SETTINGS,
  DEFAULT_WELLNESS_PROFILE,
  formatDateKey,
  generateSeedDataset,
  getIsoWeekKey,
  getLast7DateKeys,
  recalculateSnapshotFromApps,
} from './lib/seedData';
import {
  analyzeHealthTelemetry,
  SageChatRequestOptions,
  sendAdvisorChatTurn,
} from './services/advisorService';
import {
  buildNextSyncMetaAfterMerge,
  CalorieLogSyncStatus,
  clearLocalTelemetryOnSignOut,
  clearPendingStage12Id,
  dedupeCalorieLogs,
  dedupeSleepLogs,
  deleteCalorieLogFromCloud,
  deleteLongTermGoalFromCloud,
  deleteMeasurementLogFromCloud,
  deleteMedicalRecordFromCloud,
  deletePlannerTaskFromCloud,
  deleteSleepLogFromCloud,
  deleteMealTimetableEntryFromCloud,
  deleteUserAccountDataFromCloud,
  deleteWaterLogFromCloud,
  fetchSageMessagesFromCloud,
  fetchUserCloudBundle,
  isValidCalorieLogId,
  isValidSleepLogId,
  loadLocalStage12Telemetry,
  LocalSyncMetadata,
  mergeCalorieLogsWithCloud,
  mergeSleepLogsWithCloud,
  migrateGuestRecordsToAccount,
  normalizeLocalSyncMetadata,
  recordPendingStage12Delete,
  recordPendingStage12Upsert,
  replayPendingStage12Sync,
  saveLocalStage12Telemetry,
  SleepLogSyncStatus,
  syncAllToCloud,
  syncCalorieLogToCloud,
  syncDailySnapshotSafely,
  syncDailyUpdateToCloud,
  syncLongTermGoalToCloud,
  syncMealTimetableChangesToCloud,
  syncMealTimetableEntryToCloud,
  syncMeasurementLogToCloud,
  syncMedicalRecordToCloud,
  syncPlannerTaskToCloud,
  syncSageMessageToCloud,
  syncSageReportToCloud,
  syncSleepLogToCloud,
  syncUserSettingsToCloud,
  syncWaterLogToCloud,
  syncWellnessProfileToCloud,
} from './services/cloudSync';
import { computeTimetableReplaceDiff } from './services/mealTimetableSyncCore';
import {
  findDueMealReminders,
  MEAL_DAY_FULL_LABELS,
  removeMealTimetableEntry,
  upsertMealTimetableEntry,
} from './lib/mealTimetable';
import {
  DEFAULT_MEDICAL_RECORD,
  hasMedicalRecordData,
  PRIMARY_MEDICAL_RECORD_ID,
  sanitizeMedicalRecordFields,
} from './lib/medicalRecords';
import type { MealTimetableActionResult } from './components/MealTimetableCard';
import type { MedicalRecordActionResult } from './components/MedicalRecordsCard';
import {
  buildSageReportSnapshotMeta,
  evaluateSageReportFreshness,
  loadSageReportMeta,
  saveSageReportMeta,
} from './lib/sageReportFreshness';
import {
  buildPriorityDateKeys,
  getPendingSnapshotDateKeys,
  loadLocalSnapshotSyncMeta,
  markSnapshotSynced,
  mergeLocalSnapshotsAcrossTabs,
  normalizeSnapshotSyncMeta,
  reconcileAllSnapshotsWithCloud,
  recordLocalSnapshotMutation,
  saveLocalSnapshotSyncMeta,
  shouldAutoWriteSnapshotOnRollover,
  type SnapshotSyncMetaMap,
} from './services/stage13SnapshotSyncCore';
import {
  buildSafeSyncFailureLog,
  classifySyncError,
} from './services/firestoreRetryPolicy';
import { recordSyncDiagnostic } from './services/syncDiagnostics';
import {
  SnapshotSyncScheduler,
  STEP_SYNC_DEBOUNCE_MS,
  STEP_SYNC_MAX_WAIT_MS,
  TRANSIENT_RETRY_BACKOFF_MS,
} from './services/snapshotSyncScheduler';
import {
  ensureMyFriendRegistration,
  syncMySharedMetrics,
} from './services/friendsService';
import {
  calculateWeatherDistanceKm,
  fetchLiveWeatherForecast,
  isPlaceholderWeatherCity,
  isSpecificWeatherCityLabel,
  reverseGeocodeWeatherCity,
} from './services/weatherService';
import {
  AdvisorChatMessage,
  AppCategory,
  AppDailyUsage,
  AppNotificationItem,
  CalorieCategory,
  CalorieLog,
  DailySnapshot,
  FriendSharingPreferences,
  HealthAdvisorAnalysis,
  HealthCheckInFrequency,
  LongTermGoal,
  LongTermGoalCategory,
  MealGoalMode,
  MealTimetableEntry,
  MeasurementLog,
  MedicalRecord,
  NavTab,
  PlannerTask,
  SageProposedAction,
  SavedAccountSummary,
  SavedSageChatSession,
  SavedSageReport,
  SleepLog,
  SyncStatusState,
  TrackedAppConfig,
  UserSettings,
  WaterLog,
  WeatherForecast,
  WellnessProfile,
} from './types/telemetry';

function createEmptyDailySnapshot(
  dateKey: string,
  ownerId = 'local-device'
): DailySnapshot {
  return {
    dateKey,
    ownerId,
    totalSteps: 0,
    distanceKm: 0,
    activeMinutes: 0,
    caloriesKcal: 0,
    avgHeartRate: 0,
    restingHeartRate: 0,
    totalScreenMinutes: 0,
    totalMobileDataMb: 0,
    totalWifiDataMb: 0,
    hourlySteps: new Array<number>(24).fill(0),
    hourlyScreenMinutes: new Array<number>(24).fill(0),
    hourlyMobileDataMb: new Array<number>(24).fill(0),
  };
}

function partitionSageChatSessions(
  messages: AdvisorChatMessage[],
  closedAtMs: number,
  autoCloseMin: number,
  nowMs: number,
  isChatLoading: boolean
): {
  activeMessages: AdvisorChatMessage[];
  savedSessions: SavedSageChatSession[];
} {
  if (!messages || messages.length === 0) {
    return { activeMessages: [], savedSessions: [] };
  }
  const autoCloseMs = Math.max(1, Math.min(60, autoCloseMin)) * 60_000;
  const sorted = [...messages].sort(
    (a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0)
  );

  const buckets: AdvisorChatMessage[][] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const msg = sorted[i];
    const msgMs = msg.createdAtMs ?? 0;
    if (buckets.length === 0) {
      buckets.push([msg]);
      continue;
    }
    const prevBucket = buckets[buckets.length - 1];
    const prevMsg = prevBucket[prevBucket.length - 1];
    const prevMs = prevMsg.createdAtMs ?? 0;
    const crossedArchiveBoundary = prevMs <= closedAtMs && msgMs > closedAtMs;
    const idleGapExpired = msgMs - prevMs >= autoCloseMs;
    const dayChanged =
      Boolean(prevMsg.dateKey) &&
      Boolean(msg.dateKey) &&
      prevMsg.dateKey !== msg.dateKey;

    if (crossedArchiveBoundary || idleGapExpired || dayChanged) {
      buckets.push([msg]);
    } else {
      prevBucket.push(msg);
    }
  }

  const lastBucket = buckets[buckets.length - 1];
  const lastMsg = lastBucket[lastBucket.length - 1];
  const lastMsgMs = lastMsg?.createdAtMs ?? 0;
  const isLatestActive =
    lastMsgMs > closedAtMs &&
    (isChatLoading || nowMs - lastMsgMs < autoCloseMs);

  const activeMessages = isLatestActive ? lastBucket : [];
  const closedBuckets = isLatestActive ? buckets.slice(0, -1) : buckets;

  const savedSessions: SavedSageChatSession[] = closedBuckets
    .filter((b) => b.length > 0)
    .map((bucket, idx) => {
      const first = bucket[0];
      const last = bucket[bucket.length - 1];
      const firstUserMsg = bucket.find((m) => m.role === 'user') ?? first;
      const startedAtMs = first.createdAtMs ?? 0;
      const endedAtMs = last.createdAtMs ?? startedAtMs;
      const dateKey =
        first.dateKey ??
        last.dateKey ??
        (startedAtMs > 0
          ? formatDateKey(new Date(startedAtMs))
          : formatDateKey(new Date()));
      const previewRaw = firstUserMsg.text.replace(/\s+/g, ' ').trim();
      const preview =
        previewRaw.length > 100 ? `${previewRaw.slice(0, 97)}...` : previewRaw;
      return {
        sessionId: `${dateKey}_${startedAtMs || idx}_${first.id}`,
        dateKey,
        startedAtMs,
        endedAtMs,
        startTimeLabel: first.timestamp || 'Earlier',
        endTimeLabel: last.timestamp || first.timestamp || 'Earlier',
        preview: preview || 'Sage conversation',
        messages: bucket,
      };
    })
    .reverse();

  return { activeMessages, savedSessions };
}

const LOCAL_STORAGE_KEY = 'terra_daily_state_v3';
const SAVED_ACCOUNTS_KEY = 'terra_saved_accounts_v1';
const THEME_EXPLICIT_KEY = 'terra_theme_explicit_v1';
const THEME_DEFAULT_MIGRATED_KEY = 'terra_theme_default_light_v1';
const FRESH_START_EPOCH_KEY = 'terra_daily_fresh_start_epoch_v1';

function runFreshStartEpochResetIfNeeded() {
  if (typeof window === 'undefined') return;
  try {
    const marker = localStorage.getItem(FRESH_START_EPOCH_KEY);
    if (marker !== '1' && marker !== 'pending_signout') {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(SAVED_ACCOUNTS_KEY);
      localStorage.removeItem('terra_daily_onboarding_seen_v1');
      localStorage.setItem(FRESH_START_EPOCH_KEY, 'pending_signout');
    }
  } catch {
    // Ignore storage errors
  }
}

interface PersistedLocalState {
  settings: UserSettings;
  trackedApps: TrackedAppConfig[];
  snapshots: Record<string, DailySnapshot>;
  appUsagesByDate: Record<string, AppDailyUsage[]>;
  wellnessProfile: WellnessProfile;
  medicalRecord?: MedicalRecord;
  plannerTasks: PlannerTask[];
  longTermGoals?: LongTermGoal[];
  friendSharing?: FriendSharingPreferences;
  calorieLogs: CalorieLog[];
  waterLogs?: WaterLog[];
  sleepLogs?: SleepLog[];
  stage12SyncMeta?: LocalSyncMetadata;
  snapshotSyncMeta?: SnapshotSyncMetaMap;
  measurementLogs?: MeasurementLog[];
  advisorMessages?: AdvisorChatMessage[];
  sageReports?: SavedSageReport[];
  ropeScrollEnabled?: boolean;
}

const DEFAULT_FRIEND_SHARING: FriendSharingPreferences = {
  shareCalories: false,
  shareSteps: false,
  shareScreenTime: false,
};

function formatFriendlySyncError(
  err: unknown,
  fallback: string,
  options?: { isPaused?: boolean }
): string {
  const isPaused = options?.isPaused === true;
  let friendlyMsg = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(friendlyMsg) as {
      error?: string;
      authInfo?: { emailVerified?: boolean | null };
    };
    if (parsed.authInfo?.emailVerified === false) {
      friendlyMsg =
        'Your account email is not marked as verified yet. Verify your email in Settings to sync with the cloud database.';
    } else if (parsed.error) {
      friendlyMsg = parsed.error;
    }
  } catch {
    // Non-JSON error message, keep as-is
  }
  const lower = friendlyMsg.toLowerCase();
  if (
    lower.includes('unavailable') ||
    lower.includes('client is offline') ||
    lower.includes('could not reach cloud firestore') ||
    lower.includes('failed to get document because')
  ) {
    return isPaused
      ? 'Cloud Firestore is temporarily unreachable from this network. Your changes stay saved on this device. Tap Retry Sync once connected.'
      : 'Cloud Firestore is temporarily unreachable from this network. Your changes stay saved on this device and will sync automatically when connected.';
  }
  if (
    lower.includes('aborted') ||
    lower.includes('deadline-exceeded') ||
    lower.includes('deadline exceeded') ||
    lower.includes('failed-precondition') ||
    lower.includes('resource-exhausted')
  ) {
    return isPaused
      ? 'Cloud sync was interrupted and automatic retries are paused. Your steps stay saved on this device. Tap Retry Sync to try again.'
      : 'Cloud sync was briefly interrupted while updating. Your steps stay saved on this device and will retry automatically.';
  }
  return friendlyMsg;
}

function loadSavedAccounts(): SavedAccountSummary[] {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedAccountSummary[]) : [];
  } catch {
    return [];
  }
}

function persistSavedAccounts(list: SavedAccountSummary[]) {
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function loadInitialState(): PersistedLocalState {
  runFreshStartEpochResetIfNeeded();
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedLocalState>;
      if (
        parsed.settings &&
        Array.isArray(parsed.trackedApps) &&
        parsed.snapshots &&
        parsed.appUsagesByDate &&
        Object.keys(parsed.snapshots).length > 0
      ) {
        const keys = Object.keys(parsed.snapshots).sort();
        const actualTodayKey = formatDateKey(new Date());
        const hydratedSnapshots = { ...parsed.snapshots };
        const hydratedUsages = { ...parsed.appUsagesByDate };
        if (!hydratedSnapshots[actualTodayKey]) {
          hydratedSnapshots[actualTodayKey] = createEmptyDailySnapshot(
            actualTodayKey,
            parsed.settings.uid || 'local-device'
          );
          hydratedUsages[actualTodayKey] = hydratedUsages[actualTodayKey] ?? [];
        }
        const latestKey = hydratedSnapshots[actualTodayKey]
          ? actualTodayKey
          : (keys[keys.length - 1] ?? actualTodayKey);
        let resolvedSettings: UserSettings = {
          ...DEFAULT_USER_SETTINGS,
          ...parsed.settings,
        };
        if (
          typeof window !== 'undefined' &&
          !localStorage.getItem(THEME_DEFAULT_MIGRATED_KEY)
        ) {
          localStorage.setItem(THEME_DEFAULT_MIGRATED_KEY, '1');
          if (!localStorage.getItem(THEME_EXPLICIT_KEY)) {
            resolvedSettings = { ...resolvedSettings, theme: 'light' };
          }
        }
        const loadedStage12 = loadLocalStage12Telemetry(
          localStorage,
          resolvedSettings.uid
        );
        const resolvedCalorieLogs =
          Array.isArray(parsed.calorieLogs) && parsed.calorieLogs.length > 0
            ? loadedStage12.calorieLogs.length > 0
              ? loadedStage12.calorieLogs
              : resolvedSettings.uid === 'local-device'
              ? createInitialCalorieLogs(latestKey)
              : []
            : resolvedSettings.uid === 'local-device'
            ? createInitialCalorieLogs(latestKey)
            : [];
        return {
          settings: resolvedSettings,
          trackedApps: parsed.trackedApps,
          snapshots: hydratedSnapshots,
          appUsagesByDate: hydratedUsages,
          wellnessProfile: parsed.wellnessProfile ?? DEFAULT_WELLNESS_PROFILE,
          medicalRecord: parsed.medicalRecord
            ? sanitizeMedicalRecordFields(
                parsed.medicalRecord,
                resolvedSettings.uid || 'local-device'
              )
            : DEFAULT_MEDICAL_RECORD,
          plannerTasks:
            Array.isArray(parsed.plannerTasks) && parsed.plannerTasks.length > 0
              ? parsed.plannerTasks
              : createInitialPlannerTasks(latestKey),
          longTermGoals: Array.isArray(parsed.longTermGoals)
            ? parsed.longTermGoals
            : [],
          friendSharing: parsed.friendSharing
            ? {
                shareCalories: Boolean(parsed.friendSharing.shareCalories),
                shareSteps: Boolean(parsed.friendSharing.shareSteps),
                shareScreenTime: Boolean(parsed.friendSharing.shareScreenTime),
              }
            : DEFAULT_FRIEND_SHARING,
          calorieLogs: resolvedCalorieLogs,
          waterLogs: Array.isArray(parsed.waterLogs)
            ? parsed.waterLogs
            : createInitialWaterLogs(latestKey),
          sleepLogs: loadedStage12.sleepLogs,
          stage12SyncMeta: loadedStage12.syncMeta,
          snapshotSyncMeta: loadLocalSnapshotSyncMeta(localStorage),
          measurementLogs: Array.isArray(parsed.measurementLogs)
            ? parsed.measurementLogs
            : [],
          advisorMessages: Array.isArray(parsed.advisorMessages)
            ? parsed.advisorMessages
            : [],
          sageReports: Array.isArray(parsed.sageReports)
            ? parsed.sageReports
            : [],
          ropeScrollEnabled:
            typeof parsed.ropeScrollEnabled === 'boolean'
              ? parsed.ropeScrollEnabled
              : false,
        };
      }
    }
  } catch {
    // Fallback cleanly to generated baseline
  }

  const seed = generateSeedDataset('local-device');
  const keys = Object.keys(seed.snapshots).sort();
  const latestKey = keys[keys.length - 1] ?? formatDateKey(new Date());
  return {
    settings: DEFAULT_USER_SETTINGS,
    trackedApps: seed.trackedApps,
    snapshots: seed.snapshots,
    appUsagesByDate: seed.appUsagesByDate,
    wellnessProfile: DEFAULT_WELLNESS_PROFILE,
    medicalRecord: DEFAULT_MEDICAL_RECORD,
    plannerTasks: createInitialPlannerTasks(latestKey),
    longTermGoals: [],
    friendSharing: DEFAULT_FRIEND_SHARING,
    calorieLogs: createInitialCalorieLogs(latestKey),
    waterLogs: createInitialWaterLogs(latestKey),
    sleepLogs: [],
    stage12SyncMeta: normalizeLocalSyncMetadata(null),
    snapshotSyncMeta: {},
    measurementLogs: [],
    advisorMessages: [],
    sageReports: [],
    ropeScrollEnabled: false,
  };
}

function DashboardShell() {
  const initial = useMemo(() => loadInitialState(), []);
  const [settings, setSettings] = useState<UserSettings>(initial.settings);
  const [ropeScrollEnabled, setRopeScrollEnabled] = useState<boolean>(
    Boolean(initial.ropeScrollEnabled)
  );
  const [trackedApps, setTrackedApps] = useState<TrackedAppConfig[]>(
    initial.trackedApps
  );
  const [snapshots, setSnapshots] = useState<Record<string, DailySnapshot>>(
    initial.snapshots
  );
  const [appUsagesByDate, setAppUsagesByDate] = useState<
    Record<string, AppDailyUsage[]>
  >(initial.appUsagesByDate);
  const [wellnessProfile, setWellnessProfile] = useState<WellnessProfile>(
    initial.wellnessProfile
  );
  const [medicalRecord, setMedicalRecord] = useState<MedicalRecord>(
    () => initial.medicalRecord ?? DEFAULT_MEDICAL_RECORD
  );
  const [plannerTasks, setPlannerTasks] = useState<PlannerTask[]>(
    initial.plannerTasks
  );
  const [longTermGoals, setLongTermGoals] = useState<LongTermGoal[]>(
    () => initial.longTermGoals ?? []
  );
  const [mealTimetable, setMealTimetable] = useState<MealTimetableEntry[]>([]);
  const [friendSharing, setFriendSharing] = useState<FriendSharingPreferences>(
    () => initial.friendSharing ?? DEFAULT_FRIEND_SHARING
  );
  const [calorieLogs, setCalorieLogs] = useState<CalorieLog[]>(
    initial.calorieLogs
  );
  const [waterLogs, setWaterLogs] = useState<WaterLog[]>(
    () => initial.waterLogs ?? []
  );
  const [sleepLogs, setSleepLogs] = useState<SleepLog[]>(
    () => initial.sleepLogs ?? []
  );
  const [stage12SyncMeta, setStage12SyncMeta] = useState<LocalSyncMetadata>(() =>
    normalizeLocalSyncMetadata(initial.stage12SyncMeta)
  );
  const [snapshotSyncMeta, setSnapshotSyncMeta] = useState<SnapshotSyncMetaMap>(() =>
    normalizeSnapshotSyncMeta(initial.snapshotSyncMeta)
  );
  const [measurementLogs, setMeasurementLogs] = useState<MeasurementLog[]>(
    () => initial.measurementLogs ?? []
  );

  const dateKeys = useMemo(() => {
    const keys = Object.keys(snapshots).sort();
    return keys.length > 0 ? keys : getLast7DateKeys(new Date());
  }, [snapshots]);

  const [selectedDate, setSelectedDate] = useState<string>(
    () => formatDateKey(new Date())
  );
  const [visibleWeekSunday, setVisibleWeekSunday] = useState<string>(() =>
    getWeekSundayDateKey(formatDateKey(new Date()))
  );
  const [isFullCalendarOpen, setIsFullCalendarOpen] = useState(false);
  const validNavTabs: NavTab[] = useMemo(
    () => [
      'home',
      'sage',
      'health',
      'maps',
      'apps',
      'planner',
      'weather',
      'friends',
      'weekly',
      'permissions',
      'sync',
      'settings',
      'guide',
    ],
    []
  );
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof window === 'undefined') return 'home';
    const raw = window.location.hash.replace(/^#\/?/, '').trim() as NavTab;
    return (
      [
        'home',
        'sage',
        'health',
        'maps',
        'apps',
        'planner',
        'weather',
        'friends',
        'weekly',
        'permissions',
        'sync',
        'settings',
        'guide',
      ] as NavTab[]
    ).includes(raw)
      ? raw
      : 'home';
  });
  const [healthFocusRequest, setHealthFocusRequest] = useState<{
    section: HealthCheckupSection;
    nonce: number;
    openSavedLogs?: boolean;
    editLogId?: string;
    filter?: 'all' | 'intake' | 'burn';
  } | null>(null);
  const [plannerFocusRequest, setPlannerFocusRequest] = useState<{
    space: PlannerToolSpace | null;
    nonce: number;
  } | null>(null);

  const prevTabRef = useRef<NavTab>(activeTab);
  useEffect(() => {
    trackAnalyticsEvent('tab_view', { tab: activeTab });
    if (typeof window !== 'undefined') {
      const targetHash = `#${activeTab}`;
      if (window.location.hash !== targetHash) {
        if (!window.location.hash && activeTab === 'home') {
          window.history.replaceState(null, '', targetHash);
        } else {
          window.location.hash = targetHash;
        }
      }
    }
    if (prevTabRef.current !== activeTab) {
      prevTabRef.current = activeTab;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTab]);

  useEffect(() => {
    const onHashChange = () => {
      const raw = window.location.hash.replace(/^#\/?/, '').trim() as NavTab;
      const next = validNavTabs.includes(raw) ? raw : 'home';
      setActiveTab((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [validNavTabs]);

  const [syncSection, setSyncSection] = useState<'cloud' | 'partners'>('cloud');
  const [manualScene, setManualScene] = useState<StoryScene['id'] | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup'>('signup');
  const [authPrefillEmail, setAuthPrefillEmail] = useState('');
  const [authGuidanceNotice, setAuthGuidanceNotice] = useState<string | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountSummary[]>(() =>
    loadSavedAccounts()
  );

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authInitTimedOut, setAuthInitTimedOut] = useState(false);
  const [cloudHydratedUid, setCloudHydratedUid] = useState<string | null>(null);
  const [hydrationWaitExpired, setHydrationWaitExpired] = useState(false);
  const [authRefreshTick, setAuthRefreshTick] = useState(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatusState>({
    syncing: false,
    lastSyncedAt: null,
    error: null,
    errorKind: null,
  });

  // Prevent infinite loading screen if Firebase Auth or initial cloud sync stalls
  useEffect(() => {
    if (authReady) {
      setAuthInitTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setAuthInitTimedOut(true);
    }, 12_000);
    return () => window.clearTimeout(timer);
  }, [authReady]);

  useEffect(() => {
    const isInitialCloudHydrating =
      authReady &&
      user !== null &&
      user.emailVerified &&
      cloudHydratedUid !== user.uid &&
      syncStatus.syncing;

    if (!isInitialCloudHydrating) {
      if (cloudHydratedUid !== null || !user) {
        setHydrationWaitExpired(false);
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setHydrationWaitExpired(true);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [authReady, user, cloudHydratedUid, syncStatus.syncing]);

  // Weather, 12-hour rest guard, and active notification banners
  const [weather, setWeather] = useState<WeatherForecast | null>(null);
  const [previewWeatherLocation, setPreviewWeatherLocation] = useState<{
    city: string;
    lat: number;
    lon: number;
  } | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const activeWeatherLocation = useMemo(() => {
    if (previewWeatherLocation) {
      return previewWeatherLocation;
    }
    if (
      wellnessProfile.weatherLocationLocked &&
      typeof wellnessProfile.lockedWeatherLat === 'number' &&
      typeof wellnessProfile.lockedWeatherLon === 'number'
    ) {
      const resolvedCity = isSpecificWeatherCityLabel(wellnessProfile.lockedWeatherCity)
        ? (wellnessProfile.lockedWeatherCity as string)
        : isSpecificWeatherCityLabel(wellnessProfile.weatherCity)
        ? wellnessProfile.weatherCity
        : '';
      return {
        city: resolvedCity,
        lat: wellnessProfile.lockedWeatherLat,
        lon: wellnessProfile.lockedWeatherLon,
      };
    }
    return {
      city: isSpecificWeatherCityLabel(wellnessProfile.weatherCity)
        ? wellnessProfile.weatherCity
        : '',
      lat: wellnessProfile.weatherLat,
      lon: wellnessProfile.weatherLon,
    };
  }, [
    previewWeatherLocation,
    wellnessProfile.weatherLocationLocked,
    wellnessProfile.lockedWeatherCity,
    wellnessProfile.lockedWeatherLat,
    wellnessProfile.lockedWeatherLon,
    wellnessProfile.weatherCity,
    wellnessProfile.weatherLat,
    wellnessProfile.weatherLon,
  ]);
  const [continuousScreenMinutes, setContinuousScreenMinutes] = useState(0);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>([]);
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => getBrowserNotificationPermission());

  // AI Health & Activity Advisor state (persisted locally & per-user in Firestore)
  const [sageReports, setSageReports] = useState<SavedSageReport[]>(
    () => initial.sageReports ?? []
  );
  const [advisorAnalysis, setAdvisorAnalysis] =
    useState<HealthAdvisorAnalysis | null>(
      () => initial.sageReports?.[initial.sageReports.length - 1]?.analysis ?? null
    );
  const [sageReportMetaVersion, setSageReportMetaVersion] = useState(0);
  const [advisorAnalyzing, setAdvisorAnalyzing] = useState(false);
  const [advisorError, setAdvisorError] = useState<string | null>(null);
  const [advisorMessages, setAdvisorMessages] = useState<AdvisorChatMessage[]>(
    () => initial.advisorMessages ?? []
  );
  const [advisorChatLoading, setAdvisorChatLoading] = useState(false);
  const [advisorChatError, setAdvisorChatError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [savedChatsRefreshing, setSavedChatsRefreshing] = useState(false);
  const [clockTick, setClockTick] = useState(() => new Date());
  const [phonePermissions, setPhonePermissions] =
    useState<PhonePermissionsReport | null>(null);
  const [phonePermMessage, setPhonePermMessage] = useState<string | null>(null);
  const [phoneSyncBusy, setPhoneSyncBusy] = useState(false);

  const sageAuthState: 'verified' | 'signin' | 'unverified' = useMemo(() => {
    void authRefreshTick;
    if (!user) return 'signin';
    return user.emailVerified ? 'verified' : 'unverified';
  }, [user, authRefreshTick]);

  useEffect(() => {
    if (sageAuthState === 'verified') {
      setAdvisorError(null);
      setAdvisorChatError(null);
    }
  }, [sageAuthState]);

  const firedAlarmsRef = useRef<Set<string>>(new Set());
  const preAlarmNotifiedRef = useRef<Set<string>>(new Set());
  const restNotifiedRef = useRef(false);
  const weatherNotifiedRef = useRef<string | null>(null);
  const healthFlagNotifiedRef = useRef<string>('');
  const suppressCalorieDeleteNotifUntilRef = useRef<number>(0);
  const friendSyncTimeoutRef = useRef<number | null>(null);
  const lastVerificationPollRef = useRef(0);
  const calorieEditSeqRef = useRef<Map<string, number>>(new Map());
  const sleepEditSeqRef = useRef<Map<string, number>>(new Map());
  const stage12ReplayInFlightRef = useRef(false);
  const snapshotReplayInFlightRef = useRef(false);
  const snapshotFailedKeysRef = useRef<Set<string>>(new Set());
  const snapshotPausedKeysRef = useRef<Set<string>>(new Set());
  const stage12HasFailureRef = useRef(false);
  const flushSnapshotToCloudRef = useRef<
    | ((
        uid: string,
        dateKey: string,
        snapOverride?: DailySnapshot,
        options?: { allowPaused?: boolean }
      ) => Promise<boolean>)
    | null
  >(null);
  const wasOnlineRef = useRef<boolean>(isOnline);
  const stepSyncSchedulerRef = useRef<SnapshotSyncScheduler | null>(null);
  if (!stepSyncSchedulerRef.current) {
    stepSyncSchedulerRef.current = new SnapshotSyncScheduler({
      debounceMs: STEP_SYNC_DEBOUNCE_MS,
      maxWaitMs: STEP_SYNC_MAX_WAIT_MS,
      backoffMs: TRANSIENT_RETRY_BACKOFF_MS,
      onFlush: (uid, dateKey) => {
        void flushSnapshotToCloudRef.current?.(uid, dateKey);
      },
    });
  }
  useEffect(() => {
    return () => {
      stepSyncSchedulerRef.current?.cancelAll();
    };
  }, []);
  const manualSyncInFlightRef = useRef(false);
  const lastAuthUidRef = useRef<string | null>(null);
  const syncMetaRef = useRef<LocalSyncMetadata>(stage12SyncMeta);
  const snapshotMetaRef = useRef<SnapshotSyncMetaMap>(snapshotSyncMeta);
  const serverClockOffsetRef = useRef<number>(0);
  const getSyncedNowMs = useCallback(() => Date.now() + serverClockOffsetRef.current, []);
  const [calorieSyncStates, setCalorieSyncStates] = useState<
    Record<string, CalorieLogSyncStatus>
  >({});
  const [sleepSyncStates, setSleepSyncStates] = useState<
    Record<string, SleepLogSyncStatus>
  >(() => {
    const initialStates: Record<string, SleepLogSyncStatus> = {};
    for (const id of stage12SyncMeta.pendingSleepLogIds) {
      initialStates[id] = {
        state: 'pending',
        error:
          typeof navigator !== 'undefined' && !navigator.onLine
            ? 'Offline — saved locally until connection returns.'
            : undefined,
      };
    }
    return initialStates;
  });

  const applyStage12SyncMeta = useCallback(
    (
      updater:
        | LocalSyncMetadata
        | ((prev: LocalSyncMetadata) => LocalSyncMetadata),
      persistOpts?: {
        calorieLogs?: CalorieLog[];
        sleepLogs?: SleepLog[];
      }
    ): LocalSyncMetadata => {
      const next =
        typeof updater === 'function' ? updater(syncMetaRef.current) : updater;
      const normalized = normalizeLocalSyncMetadata(next);
      syncMetaRef.current = normalized;
      setStage12SyncMeta(normalized);
      saveLocalStage12Telemetry({
        calorieLogs: persistOpts?.calorieLogs,
        sleepLogs: persistOpts?.sleepLogs,
        syncMeta: normalized,
      });
      return normalized;
    },
    []
  );

  const applySnapshotSyncMeta = useCallback(
    (
      updater:
        | SnapshotSyncMetaMap
        | ((prev: SnapshotSyncMetaMap) => SnapshotSyncMetaMap)
    ): SnapshotSyncMetaMap => {
      const next =
        typeof updater === 'function' ? updater(snapshotMetaRef.current) : updater;
      const normalized = normalizeSnapshotSyncMeta(next);
      snapshotMetaRef.current = normalized;
      setSnapshotSyncMeta(normalized);
      saveLocalSnapshotSyncMeta(normalized);
      return normalized;
    },
    []
  );

  const latestStateRef = useRef({
    settings,
    trackedApps,
    snapshots,
    appUsagesByDate,
    wellnessProfile,
    medicalRecord,
    plannerTasks,
    longTermGoals,
    friendSharing,
    calorieLogs,
    waterLogs,
    sleepLogs,
    stage12SyncMeta,
    snapshotSyncMeta,
    measurementLogs,
    advisorMessages,
    sageReports,
  });

  useEffect(() => {
    syncMetaRef.current = stage12SyncMeta;
    snapshotMetaRef.current = snapshotSyncMeta;
    latestStateRef.current = {
      settings,
      trackedApps,
      snapshots,
      appUsagesByDate,
      wellnessProfile,
      medicalRecord,
      plannerTasks,
      longTermGoals,
      friendSharing,
      calorieLogs,
      waterLogs,
      sleepLogs,
      stage12SyncMeta,
      snapshotSyncMeta,
      measurementLogs,
      advisorMessages,
      sageReports,
    };
  }, [
    settings,
    trackedApps,
    snapshots,
    appUsagesByDate,
    wellnessProfile,
    plannerTasks,
    longTermGoals,
    friendSharing,
    calorieLogs,
    waterLogs,
    sleepLogs,
    stage12SyncMeta,
    snapshotSyncMeta,
    measurementLogs,
    advisorMessages,
    sageReports,
  ]);

  // Apply Dark/Light theme class to <html> and sync PWA status bar theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'dark' ? '#07120C' : '#284B38'
      );
    }
  }, [settings.theme]);

  // Track network connectivity for online-only Saved Sage Chats history
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Keep time-of-day greeting fresh if the tab stays open across morning/afternoon/evening
  useEffect(() => {
    const timer = window.setInterval(() => setClockTick(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Persist base state locally while preserving Stage 12 keys inside terra_daily_state_v3
  useEffect(() => {
    try {
      let existingBase: Record<string, unknown> = {};
      const existingRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          existingBase = parsed as Record<string, unknown>;
        }
      }
      const payload: Record<string, unknown> = {
        ...existingBase,
        settings,
        trackedApps,
        snapshots,
        appUsagesByDate,
        wellnessProfile,
        medicalRecord,
        plannerTasks,
        longTermGoals: longTermGoals.slice(0, 60),
        friendSharing,
        waterLogs: waterLogs.slice(0, 250),
        measurementLogs: measurementLogs.slice(0, 120),
        advisorMessages: advisorMessages.slice(-200),
        sageReports: sageReports.slice(-15),
        ropeScrollEnabled,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors on private browsing
    }
  }, [
    settings,
    trackedApps,
    snapshots,
    appUsagesByDate,
    wellnessProfile,
    medicalRecord,
    plannerTasks,
    longTermGoals,
    friendSharing,
    waterLogs,
    measurementLogs,
    advisorMessages,
    sageReports,
    ropeScrollEnabled,
  ]);

  // Persist Stage 12 records & sync metadata through saveLocalStage12Telemetry (same terra_daily_state_v3 key)
  useEffect(() => {
    saveLocalStage12Telemetry({
      calorieLogs,
      sleepLogs,
      syncMeta: stage12SyncMeta,
    });
  }, [calorieLogs, sleepLogs, stage12SyncMeta]);

  // Persist Stage 13.1 daily snapshot sync metadata inside terra_daily_state_v3 (no new localStorage key)
  useEffect(() => {
    saveLocalSnapshotSyncMeta(snapshotSyncMeta);
  }, [snapshotSyncMeta]);

  // Reconcile daily snapshots across open browser tabs via storage events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageSync = (event: StorageEvent) => {
      if (event.key !== LOCAL_STORAGE_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as Partial<PersistedLocalState>;
        if (!parsed || typeof parsed !== 'object' || !parsed.snapshots) return;
        const incomingMeta = normalizeSnapshotSyncMeta(parsed.snapshotSyncMeta);
        const cur = latestStateRef.current;
        const ownerId = cur.settings.uid || 'local-device';
        const merged = mergeLocalSnapshotsAcrossTabs({
          currentSnapshots: cur.snapshots,
          currentMeta: snapshotMetaRef.current,
          incomingSnapshots: parsed.snapshots,
          incomingMeta,
          ownerId,
        });
        if (merged.changed) {
          snapshotMetaRef.current = merged.mergedMeta;
          setSnapshotSyncMeta(merged.mergedMeta);
          setSnapshots(merged.mergedSnapshots);
        }
      } catch {
        // Ignore malformed cross-tab payloads
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  const todayKey = useMemo(() => formatDateKey(clockTick), [clockTick]);

  const activeDates = useMemo(() => {
    const set = new Set<string>();
    for (const [dk, snap] of Object.entries(snapshots)) {
      if (
        snap &&
        (snap.totalSteps > 0 ||
          snap.totalScreenMinutes > 0 ||
          snap.totalMobileDataMb > 0 ||
          snap.totalWifiDataMb > 0)
      ) {
        set.add(dk);
      }
    }
    for (const t of plannerTasks) {
      if (t.dateKey) set.add(t.dateKey);
    }
    for (const c of calorieLogs) {
      if (c.dateKey) set.add(c.dateKey);
    }
    for (const w of waterLogs) {
      if (w.dateKey) set.add(w.dateKey);
    }
    return set;
  }, [snapshots, plannerTasks, calorieLogs, waterLogs]);

  const stampSyncTime = () =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const pushNotification = useCallback(
    (item: Omit<AppNotificationItem, 'id' | 'timestamp'>, alsoBrowser = true) => {
      const id = `${item.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const defaultAutoDismissMs =
        item.kind === 'health' || item.kind === 'goal'
          ? Date.now() + SAGE_ANNOUNCEMENT_TTL_MS
          : undefined;
      const next: AppNotificationItem = {
        ...item,
        id,
        timestamp: stampSyncTime(),
        autoDismissAtMs: item.autoDismissAtMs ?? defaultAutoDismissMs,
      };
      setNotifications((prev) =>
        item.kind === 'weather'
          ? [next, ...prev.filter((n) => n.kind !== 'weather')].slice(0, 5)
          : item.isProactiveHealthAlert
          ? [next, ...prev.filter((n) => !n.isProactiveHealthAlert)].slice(0, 5)
          : [next, ...prev.slice(0, 4)]
      );
      if (alsoBrowser) {
        sendBrowserNotification(item.title, item.message);
      }
    },
    []
  );

  // Automatically dismiss Sage announcements after 5 minutes (and prune expired ones on tab resume).
  useEffect(() => {
    const expiries = notifications
      .map((n) => n.autoDismissAtMs)
      .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
    if (expiries.length === 0) return;

    const pruneNow = () => {
      const now = Date.now();
      setNotifications((prev) => {
        const next = pruneExpiredNotifications(prev, now);
        return next.length === prev.length ? prev : next;
      });
    };

    const earliest = Math.min(...expiries);
    const delayMs = Math.max(0, earliest - Date.now());
    const timer = window.setTimeout(pruneNow, delayMs);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        pruneNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [notifications]);

  const runCloudSync = useCallback(
    async (task: (uid: string) => Promise<void>): Promise<boolean> => {
      if (!user || !user.emailVerified) return false;
      try {
        // Ensure Firestore receives a fresh, unexpired JWT with email_verified claim
        await ensureFreshVerifiedToken(user).catch(() => false);
        await task(user.uid);
        setSyncStatus((s) => ({
          ...s,
          lastSyncedAt: stampSyncTime(),
          ...(snapshotFailedKeysRef.current.size === 0 && !stage12HasFailureRef.current
            ? { error: null, errorKind: null }
            : {}),
        }));
        return true;
      } catch (err) {
        const isOnlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
        const classified = classifySyncError(err, { isOnline: isOnlineNow });
        setSyncStatus((s) => ({
          ...s,
          error: formatFriendlySyncError(err, 'Unable to save update to cloud database.'),
          errorKind: classified.category === 'transient' ? 'retrying' : 'paused',
        }));
        return false;
      }
    },
    [user]
  );

  const runStage12Replay = useCallback(
    async (
      uid: string,
      forceOnline = false
    ): Promise<{
      ok: boolean;
      failedCalorieIds: string[];
      failedSleepIds: string[];
      skipped?: boolean;
    }> => {
      if (stage12ReplayInFlightRef.current) {
        return {
          ok: false,
          failedCalorieIds: [],
          failedSleepIds: [],
          skipped: true,
        };
      }
      if (!forceOnline && typeof navigator !== 'undefined' && !navigator.onLine) {
        return {
          ok: false,
          failedCalorieIds: [],
          failedSleepIds: [],
          skipped: true,
        };
      }
      const metaSnapshot = syncMetaRef.current;
      const hasPendingWork =
        metaSnapshot.pendingCalorieLogIds.length > 0 ||
        metaSnapshot.pendingSleepLogIds.length > 0 ||
        metaSnapshot.deletedCalorieLogIds.length > 0 ||
        metaSnapshot.deletedSleepLogIds.length > 0;
      if (!hasPendingWork) {
        return { ok: true, failedCalorieIds: [], failedSleepIds: [] };
      }

      stage12ReplayInFlightRef.current = true;
      try {
        const currentLogs = latestStateRef.current;
        const scopedCals = currentLogs.calorieLogs.filter(
          (l) => l.ownerId === uid || l.ownerId === 'local-device'
        );
        const scopedSleeps = currentLogs.sleepLogs.filter(
          (s) => s.ownerId === uid || s.ownerId === 'local-device'
        );
        const replay = await replayPendingStage12Sync({
          uid,
          localCalorieLogs: scopedCals,
          localSleepLogs: scopedSleeps,
          meta: metaSnapshot,
        });

        setCalorieSyncStates((prev) => ({
          ...prev,
          ...replay.calorieStatuses,
        }));
        setSleepSyncStates((prev) => ({
          ...prev,
          ...replay.sleepStatuses,
        }));

        // Preserve any newer offline edits/deletes made while the replay was in flight.
        applyStage12SyncMeta((current) => {
          const nextPendingCal = new Set(current.pendingCalorieLogIds);
          for (const id of metaSnapshot.pendingCalorieLogIds) {
            if (
              !replay.nextMeta.pendingCalorieLogIds.includes(id) &&
              current.calorieLogUpdatedAtMs[id] ===
                metaSnapshot.calorieLogUpdatedAtMs[id]
            ) {
              nextPendingCal.delete(id);
            }
          }
          const nextDeletedCal = new Set(current.deletedCalorieLogIds);
          for (const id of metaSnapshot.deletedCalorieLogIds) {
            if (!replay.nextMeta.deletedCalorieLogIds.includes(id)) {
              nextDeletedCal.delete(id);
            }
          }
          const nextPendingSleep = new Set(current.pendingSleepLogIds);
          for (const id of metaSnapshot.pendingSleepLogIds) {
            if (
              !replay.nextMeta.pendingSleepLogIds.includes(id) &&
              current.sleepLogUpdatedAtMs[id] ===
                metaSnapshot.sleepLogUpdatedAtMs[id]
            ) {
              nextPendingSleep.delete(id);
            }
          }
          const nextDeletedSleep = new Set(current.deletedSleepLogIds);
          for (const id of metaSnapshot.deletedSleepLogIds) {
            if (!replay.nextMeta.deletedSleepLogIds.includes(id)) {
              nextDeletedSleep.delete(id);
            }
          }
          return {
            ...current,
            pendingCalorieLogIds: Array.from(nextPendingCal).sort(),
            pendingSleepLogIds: Array.from(nextPendingSleep).sort(),
            deletedCalorieLogIds: Array.from(nextDeletedCal).sort(),
            deletedSleepLogIds: Array.from(nextDeletedSleep).sort(),
          };
        });

        const failedCalorieIds = Object.entries(replay.calorieStatuses)
          .filter(([, s]) => s.state === 'failed')
          .map(([id]) => id);
        const failedSleepIds = Object.entries(replay.sleepStatuses)
          .filter(([, s]) => s.state === 'failed')
          .map(([id]) => id);
        const hasFailure =
          failedCalorieIds.length > 0 || failedSleepIds.length > 0;
        stage12HasFailureRef.current = hasFailure;
        if (!hasFailure) {
          const canClearError =
            snapshotFailedKeysRef.current.size === 0 &&
            !(stepSyncSchedulerRef.current?.hasPendingRetry() ?? false);
          setSyncStatus((s) => ({
            ...s,
            lastSyncedAt: stampSyncTime(),
            ...(canClearError ? { error: null, errorKind: null } : {}),
          }));
        }
        return {
          ok: !hasFailure,
          failedCalorieIds,
          failedSleepIds,
        };
      } finally {
        stage12ReplayInFlightRef.current = false;
      }
    },
    [applyStage12SyncMeta]
  );

  const flushSnapshotToCloud = useCallback(
    async (
      uid: string,
      dateKey: string,
      snapOverride?: DailySnapshot,
      options?: { allowPaused?: boolean }
    ): Promise<boolean> => {
      const scheduler = stepSyncSchedulerRef.current;
      const allowPaused = options?.allowPaused === true;
      if (
        !allowPaused &&
        (snapshotPausedKeysRef.current.has(dateKey) || scheduler?.isPaused(dateKey))
      ) {
        return false;
      }
      const isOnlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!isOnlineNow) {
        return false;
      }
      if (scheduler && !scheduler.beginFlush(dateKey)) {
        // Schedule a debounced follow-up rather than launching an overlapping transaction
        scheduler.schedule(uid, dateKey);
        return true;
      }

      let ok = true;
      let targetSnap: DailySnapshot | undefined;
      try {
        targetSnap = snapOverride ?? latestStateRef.current.snapshots[dateKey];
        if (!targetSnap) return true;
        const metaEntry = snapshotMetaRef.current[dateKey];
        const preWriteLocalMs = metaEntry?.updatedAtMs ?? 0;

        // Authoritative ID token refresh lives inside cloudSync.ts (syncDailySnapshotSafely).
        const result = await syncDailySnapshotSafely(uid, targetSnap, {
          localMeta: metaEntry,
          fallbackSettings: latestStateRef.current.settings,
          allowZeroOverwrite:
            metaEntry?.changeKind === 'authoritative' && targetSnap.totalSteps === 0,
        });

        if (result.status === 'conflict_cloud_kept') {
          // Only apply cloud winner if no even-newer local edit arrived while in flight
          if ((snapshotMetaRef.current[dateKey]?.updatedAtMs ?? 0) <= preWriteLocalMs) {
            setSnapshots((prev) => ({ ...prev, [dateKey]: result.resolvedSnap }));
            applySnapshotSyncMeta((prev) =>
              markSnapshotSynced({
                prevMeta: prev,
                dateKey,
                syncedSnap: result.resolvedSnap,
                syncedLocalUpdatedAtMs: preWriteLocalMs,
                cloudUpdatedAtMs: result.cloudUpdatedAtMs,
              })
            );
          }
          snapshotFailedKeysRef.current.delete(dateKey);
          snapshotPausedKeysRef.current.delete(dateKey);
          scheduler?.markSuccess(dateKey);
          const canClearError =
            snapshotFailedKeysRef.current.size === 0 &&
            !stage12HasFailureRef.current &&
            !(scheduler?.hasPendingRetry() ?? false);
          setSyncStatus((s) => ({
            ...s,
            lastSyncedAt: stampSyncTime(),
            ...(canClearError ? { error: null, errorKind: null } : {}),
          }));
        } else if (result.status !== 'skipped_zero') {
          if (result.status === 'rebased_written') {
            if ((snapshotMetaRef.current[dateKey]?.updatedAtMs ?? 0) <= preWriteLocalMs) {
              setSnapshots((prev) => ({ ...prev, [dateKey]: result.resolvedSnap }));
            }
          }

          if (result.cloudUpdatedAtMs && result.cloudUpdatedAtMs > 0) {
            const offset = result.cloudUpdatedAtMs - Date.now();
            if (Number.isFinite(offset) && Math.abs(offset) <= 24 * 60 * 60 * 1000) {
              serverClockOffsetRef.current = offset;
            }
          }

          applySnapshotSyncMeta((prev) =>
            markSnapshotSynced({
              prevMeta: prev,
              dateKey,
              syncedSnap: result.resolvedSnap,
              syncedLocalUpdatedAtMs: preWriteLocalMs,
              cloudUpdatedAtMs: result.cloudUpdatedAtMs,
            })
          );
          snapshotFailedKeysRef.current.delete(dateKey);
          snapshotPausedKeysRef.current.delete(dateKey);
          scheduler?.markSuccess(dateKey);
          const canClearError =
            snapshotFailedKeysRef.current.size === 0 &&
            !stage12HasFailureRef.current &&
            !(scheduler?.hasPendingRetry() ?? false);
          setSyncStatus((s) => ({
            ...s,
            lastSyncedAt: stampSyncTime(),
            ...(canClearError ? { error: null, errorKind: null } : {}),
          }));
        }
      } catch (err) {
        ok = false;
        const onlineAtError = typeof navigator === 'undefined' ? true : navigator.onLine;
        const classified = classifySyncError(err, { isOnline: onlineAtError });
        snapshotFailedKeysRef.current.add(dateKey);

        const retryResult = scheduler
          ? scheduler.scheduleRetry(uid, dateKey, classified.category)
          : { scheduled: false, attempt: 0, delayMs: null, exhausted: false };

        const pendingStepCount =
          latestStateRef.current.snapshots[dateKey]?.totalSteps ??
          targetSnap?.totalSteps ??
          0;
        // Privacy-safe diagnostic log: strictly excludes tokens, email, UID, and PII.
        const safeFailureLog = buildSafeSyncFailureLog({
          error: err,
          retryAttempt: retryResult.attempt,
          pendingStepCount,
          isOnline: onlineAtError,
          dateKey,
        });
        console.warn('[TerraDailySync]', safeFailureLog);
        try {
          recordSyncDiagnostic({
            source: 'TerraDailySync',
            errorCode: safeFailureLog.errorCode,
            errorCategory: safeFailureLog.errorCategory,
            errorMessage: safeFailureLog.errorMessage,
            operationType: safeFailureLog.operationType,
            operationStage: safeFailureLog.operationStage,
            path: 'users/<uid>/dailySnapshots/' + safeFailureLog.dateKey,
            retryAttempt: safeFailureLog.retryAttempt,
            pendingStepCount: safeFailureLog.pendingStepCount,
            isOnline: safeFailureLog.isOnline,
            dateKey: safeFailureLog.dateKey,
          });
        } catch {
          // Never let diagnostics interfere with sync handling
        }

        if (retryResult.scheduled) {
          const keepPausedForOtherError = snapshotPausedKeysRef.current.size > 0;
          setSyncStatus((s) => ({
            ...s,
            error: keepPausedForOtherError
              ? s.error
              : formatFriendlySyncError(
                  err,
                  'Cloud sync was briefly interrupted while updating. Your steps stay saved on this device and will retry automatically.',
                  { isPaused: false }
                ),
            errorKind: keepPausedForOtherError ? 'paused' : 'retrying',
          }));
        } else {
          if (classified.category !== 'offline') {
            snapshotPausedKeysRef.current.add(dateKey);
          }
          setSyncStatus((s) => ({
            ...s,
            error: formatFriendlySyncError(
              err,
              'Daily steps saved on this device. Tap Retry Sync to try again.',
              { isPaused: true }
            ),
            errorKind: 'paused',
          }));
        }
      } finally {
        scheduler?.endFlush(dateKey, ok);
      }
      return ok;
    },
    [applySnapshotSyncMeta]
  );

  flushSnapshotToCloudRef.current = flushSnapshotToCloud;

  const runSnapshotReplay = useCallback(
    async (
      uid: string,
      forceOnline = false,
      options?: { resumePaused?: boolean }
    ): Promise<string[]> => {
      if (snapshotReplayInFlightRef.current) return [];
      if (!forceOnline && typeof navigator !== 'undefined' && !navigator.onLine) {
        return getPendingSnapshotDateKeys(snapshotMetaRef.current);
      }
      const resumePaused = options?.resumePaused === true;
      const pendingKeys = getPendingSnapshotDateKeys(snapshotMetaRef.current);
      if (pendingKeys.length === 0) {
        if (
          snapshotFailedKeysRef.current.size === 0 &&
          snapshotPausedKeysRef.current.size === 0 &&
          !stage12HasFailureRef.current &&
          !(stepSyncSchedulerRef.current?.hasPendingRetry() ?? false)
        ) {
          setSyncStatus((s) =>
            s.errorKind === 'retrying'
              ? { ...s, error: null, errorKind: null }
              : s
          );
        }
        return [];
      }

      snapshotReplayInFlightRef.current = true;
      const failedKeys: string[] = [];
      try {
        for (const dk of pendingKeys) {
          if (resumePaused) {
            snapshotPausedKeysRef.current.delete(dk);
            stepSyncSchedulerRef.current?.resume(dk);
          }
          const ok = await flushSnapshotToCloud(
            uid,
            dk,
            undefined,
            resumePaused ? { allowPaused: true } : undefined
          );
          if (!ok) {
            failedKeys.push(dk);
          }
        }
        if (failedKeys.length === 0) {
          const canClearError =
            snapshotFailedKeysRef.current.size === 0 &&
            snapshotPausedKeysRef.current.size === 0 &&
            !stage12HasFailureRef.current;
          setSyncStatus((s) => ({
            ...s,
            lastSyncedAt: stampSyncTime(),
            ...(canClearError ? { error: null, errorKind: null } : {}),
          }));
        }
        return failedKeys;
      } finally {
        snapshotReplayInFlightRef.current = false;
      }
    },
    [flushSnapshotToCloud]
  );

  // Replay pending offline Stage 12 mutations & Stage 13.1 daily snapshots when connectivity returns
  useEffect(() => {
    const reconnected = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;
    if (!isOnline || !user || !user.emailVerified || cloudHydratedUid !== user.uid) {
      return;
    }
    void runStage12Replay(user.uid, true);
    void runSnapshotReplay(user.uid, true, { resumePaused: reconnected });
  }, [isOnline, user, cloudHydratedUid, runStage12Replay, runSnapshotReplay]);

  // Firebase Auth & initial Cloud Sync (with one-time fresh-start reset epoch)
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      await auth.authStateReady().catch(() => {});
      if (!active) return;

      try {
        if (localStorage.getItem(FRESH_START_EPOCH_KEY) === 'pending_signout') {
          if (auth.currentUser) {
            await signOutUser().catch(() => {});
          }
          localStorage.removeItem(LOCAL_STORAGE_KEY);
          localStorage.removeItem(SAVED_ACCOUNTS_KEY);
          localStorage.removeItem('terra_daily_onboarding_seen_v1');
          localStorage.setItem(FRESH_START_EPOCH_KEY, '1');
        }
      } catch {
        // Ignore storage errors
      }
      if (!active) return;

      void checkAuthRedirectResult()
        .then((res) => {
          if (res?.user) {
            setIsAuthModalOpen(false);
          }
        })
        .catch((err) => {
          setSyncStatus((prev) => ({
            ...prev,
            error:
              err instanceof Error
                ? err.message
                : 'Redirect sign-in could not be completed.',
          }));
          setIsAuthModalOpen(true);
        });

      unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
        if (!active) return;
        await waitForStrictAuthCheck();
        if (!active) return;
        if (nextUser && auth.currentUser?.uid !== nextUser.uid) {
          return;
        }

        setUser(nextUser);
        setAuthReady(true);

        if (!nextUser) {
          const persistedUid = latestStateRef.current.settings.uid;
          const hadAuthenticatedOwner =
            lastAuthUidRef.current !== null ||
            Boolean(persistedUid && persistedUid !== 'local-device');
          lastAuthUidRef.current = null;
          if (hadAuthenticatedOwner) {
            clearLocalTelemetryOnSignOut();
            calorieEditSeqRef.current.clear();
            sleepEditSeqRef.current.clear();
            const fresh = generateSeedDataset('local-device');
            const freshKeys = Object.keys(fresh.snapshots).sort();
            const freshLatest =
              freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());
            setSettings(DEFAULT_USER_SETTINGS);
            setTrackedApps(fresh.trackedApps);
            setSnapshots(fresh.snapshots);
            setAppUsagesByDate(fresh.appUsagesByDate);
            setWellnessProfile(DEFAULT_WELLNESS_PROFILE);
            setMedicalRecord(DEFAULT_MEDICAL_RECORD);
            setPlannerTasks(createInitialPlannerTasks(freshLatest, 'local-device'));
            setLongTermGoals([]);
            setMealTimetable([]);
            setFriendSharing(DEFAULT_FRIEND_SHARING);
            setCalorieLogs(createInitialCalorieLogs(freshLatest, 'local-device'));
            setSleepLogs([]);
            setWaterLogs(createInitialWaterLogs(freshLatest, 'local-device'));
            setMeasurementLogs([]);
            setCalorieSyncStates({});
            setSleepSyncStates({});
            const clearedMeta = normalizeLocalSyncMetadata(null);
            syncMetaRef.current = clearedMeta;
            setStage12SyncMeta(clearedMeta);
            snapshotMetaRef.current = {};
            setSnapshotSyncMeta({});
            setAdvisorMessages([]);
            setSageReports([]);
            setAdvisorAnalysis(null);
            setSelectedDate(freshLatest);
          }
          setCloudHydratedUid(null);
          setIsOnboardingOpen(false);
          setActiveTab('home');
          setManualScene(null);
          setSyncStatus((prev) => ({ ...prev, syncing: false }));
          return;
        }

        lastAuthUidRef.current = nextUser.uid;

        const nextAccountEntry: SavedAccountSummary = {
          uid: nextUser.uid,
          email: nextUser.email ?? '',
          displayName: nextUser.displayName ?? '',
          nickname: latestStateRef.current.settings.nickname || '',
          providerId: nextUser.providerData[0]?.providerId ?? 'password',
          avatarColor: latestStateRef.current.settings.avatarColor || '#10B981',
          lastUsedAt: new Date().toISOString(),
        };
        setSavedAccounts((prev) => {
          const filtered = prev.filter((a) => a.uid !== nextUser.uid);
          const updated = [nextAccountEntry, ...filtered].slice(0, 6);
          persistSavedAccounts(updated);
          return updated;
        });

        if (!nextUser.emailVerified) {
          const cur = latestStateRef.current;
          const isForeignLocalOwner =
            Boolean(cur.settings.uid) &&
            cur.settings.uid !== 'local-device' &&
            cur.settings.uid !== nextUser.uid;

          if (isForeignLocalOwner) {
            const fresh = generateSeedDataset(nextUser.uid);
            const freshKeys = Object.keys(fresh.snapshots).sort();
            const freshLatest =
              freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());
            setSettings({
              ...DEFAULT_USER_SETTINGS,
              uid: nextUser.uid,
              onboardingCompleted: false,
            });
            setTrackedApps(fresh.trackedApps);
            setSnapshots(fresh.snapshots);
            setAppUsagesByDate(fresh.appUsagesByDate);
            setWellnessProfile({
              ...DEFAULT_WELLNESS_PROFILE,
              ownerId: nextUser.uid,
            });
            setMedicalRecord({
              ...DEFAULT_MEDICAL_RECORD,
              ownerId: nextUser.uid,
            });
            setPlannerTasks([]);
            setLongTermGoals([]);
            setMealTimetable([]);
            setFriendSharing(DEFAULT_FRIEND_SHARING);
            setCalorieLogs([]);
            setSleepLogs([]);
            setWaterLogs([]);
            setMeasurementLogs([]);
            setAdvisorMessages([]);
            setSageReports([]);
            setAdvisorAnalysis(null);
            setCalorieSyncStates({});
            setSleepSyncStates({});
            const clearedMeta = normalizeLocalSyncMetadata(null);
            syncMetaRef.current = clearedMeta;
            setStage12SyncMeta(clearedMeta);
            snapshotMetaRef.current = {};
            setSnapshotSyncMeta({});
            saveLocalStage12Telemetry({
              calorieLogs: [],
              sleepLogs: [],
              syncMeta: clearedMeta,
            });
            saveLocalSnapshotSyncMeta({});
            setSelectedDate(freshLatest);
          } else if (cur.settings.uid === 'local-device') {
            setSettings((prev) => ({ ...prev, uid: nextUser.uid }));
          }

          setCloudHydratedUid(nextUser.uid);
          setSyncStatus({
            syncing: false,
            lastSyncedAt: null,
            error: null,
          });
          return;
        }

      setSyncStatus((prev) => ({ ...prev, syncing: true, error: null }));
      try {
        // Force fresh Firebase Auth ID token so email_verified claim is active in Firestore Rules
        await nextUser.getIdToken(true).catch(() => {});

        const actualTodayKey = formatDateKey(new Date());
        const localSnapMeta = loadLocalSnapshotSyncMeta();
        const curBeforeCloud = latestStateRef.current;
        const canReconcileLocalSnaps =
          !curBeforeCloud.settings.uid ||
          curBeforeCloud.settings.uid === 'local-device' ||
          curBeforeCloud.settings.uid === nextUser.uid;
        const cloud = await fetchUserCloudBundle(nextUser.uid, {
          todayKey: actualTodayKey,
          priorityDateKeys: buildPriorityDateKeys({
            todayKey: actualTodayKey,
            meta: canReconcileLocalSnaps ? localSnapMeta : undefined,
          }),
        });
        if (cloud.settings) {
          setSettings(cloud.settings);
          const fresh =
            cloud.trackedApps.length === 0 || Object.keys(cloud.snapshots).length === 0
              ? generateSeedDataset(nextUser.uid)
              : null;
          setTrackedApps(
            cloud.trackedApps.length > 0
              ? cloud.trackedApps
              : (fresh?.trackedApps ?? [])
          );
          if (Object.keys(cloud.snapshots).length > 0 || (canReconcileLocalSnaps && Object.keys(curBeforeCloud.snapshots).length > 0)) {
            const reconciledSnaps = reconcileAllSnapshotsWithCloud({
              localSnapshots: canReconcileLocalSnaps ? curBeforeCloud.snapshots : {},
              cloudSnapshots: cloud.snapshots,
              localMeta: canReconcileLocalSnaps ? localSnapMeta : {},
              cloudUpdatedAtMs: cloud.snapshotUpdatedAtMs,
              ownerId: nextUser.uid,
            });
            const mergedCloudSnapshots = { ...reconciledSnaps.mergedSnapshots };
            const mergedCloudUsages = { ...cloud.appUsagesByDate };
            let nextSnapMeta = reconciledSnaps.nextMeta;
            if (!mergedCloudSnapshots[actualTodayKey]) {
              // Keep an empty local scaffold for today without writing 0 over cloud
              mergedCloudSnapshots[actualTodayKey] = createEmptyDailySnapshot(
                actualTodayKey,
                nextUser.uid
              );
              mergedCloudUsages[actualTodayKey] =
                mergedCloudUsages[actualTodayKey] ?? [];
              nextSnapMeta = recordLocalSnapshotMutation({
                prevMeta: nextSnapMeta,
                dateKey: actualTodayKey,
                prevSnap: null,
                nextSnap: mergedCloudSnapshots[actualTodayKey],
                changeKind: 'initial_zero',
              });
            }
            snapshotMetaRef.current = nextSnapMeta;
            setSnapshotSyncMeta(nextSnapMeta);
            saveLocalSnapshotSyncMeta(nextSnapMeta);
            setSnapshots(mergedCloudSnapshots);
            setAppUsagesByDate(mergedCloudUsages);
            setSelectedDate(actualTodayKey);
            if (
              reconciledSnaps.pendingUploadDateKeys.length > 0 &&
              (typeof navigator === 'undefined' || navigator.onLine)
            ) {
              void runSnapshotReplay(nextUser.uid);
            }
          } else if (fresh) {
            setSnapshots(fresh.snapshots);
            setAppUsagesByDate(fresh.appUsagesByDate);
          }
          setWellnessProfile(
            cloud.wellnessProfile ?? {
              ...DEFAULT_WELLNESS_PROFILE,
              ownerId: nextUser.uid,
            }
          );
          setMedicalRecord(
            cloud.medicalRecord ?? {
              ...DEFAULT_MEDICAL_RECORD,
              ownerId: nextUser.uid,
            }
          );
          const localStage12 = loadLocalStage12Telemetry(
            localStorage,
            nextUser.uid
          );
          const calMerge = mergeCalorieLogsWithCloud({
            localLogs: localStage12.calorieLogs,
            cloudLogs: cloud.calorieLogs,
            ownerId: nextUser.uid,
            meta: localStage12.syncMeta,
            cloudUpdatedAtMs: cloud.calorieLogUpdatedAtMs,
          });
          const sleepMerge = mergeSleepLogsWithCloud({
            localLogs: localStage12.sleepLogs,
            cloudLogs: cloud.sleepLogs,
            ownerId: nextUser.uid,
            meta: localStage12.syncMeta,
            cloudUpdatedAtMs: cloud.sleepLogUpdatedAtMs,
          });
          const mergedMeta = buildNextSyncMetaAfterMerge({
            prevMeta: localStage12.syncMeta,
            calorieToUpload: calMerge.toUpload,
            calorieToDeleteRemote: calMerge.toDeleteRemote,
            sleepToUpload: sleepMerge.toUpload,
            sleepToDeleteRemote: sleepMerge.toDeleteRemote,
            cloudCalorieUpdatedAtMs: cloud.calorieLogUpdatedAtMs,
            cloudSleepUpdatedAtMs: cloud.sleepLogUpdatedAtMs,
          });

          setPlannerTasks(cloud.plannerTasks);
          setLongTermGoals(cloud.longTermGoals);
          setMealTimetable(cloud.mealTimetable);
          setCalorieLogs(calMerge.merged);
          setSleepLogs(sleepMerge.merged);
          setWaterLogs(cloud.waterLogs);
          setMeasurementLogs(cloud.measurementLogs);
          setAdvisorMessages(cloud.sageMessages);
          setSageReports(cloud.sageReports);
          setAdvisorAnalysis(
            cloud.sageReports.length > 0
              ? cloud.sageReports[cloud.sageReports.length - 1].analysis
              : null
          );
          syncMetaRef.current = mergedMeta;
          setStage12SyncMeta(mergedMeta);
          if (mergedMeta.pendingSleepLogIds.length > 0) {
            setSleepSyncStates((prev) => {
              const next = { ...prev };
              for (const id of mergedMeta.pendingSleepLogIds) {
                if (!next[id] || next[id].state !== 'failed') {
                  next[id] = {
                    state: 'pending',
                    error:
                      typeof navigator !== 'undefined' && !navigator.onLine
                        ? 'Offline — saved locally until connection returns.'
                        : undefined,
                  };
                }
              }
              return next;
            });
          }
          saveLocalStage12Telemetry({
            calorieLogs: calMerge.merged,
            sleepLogs: sleepMerge.merged,
            syncMeta: mergedMeta,
          });
          const hasReplayWork =
            mergedMeta.pendingCalorieLogIds.length > 0 ||
            mergedMeta.pendingSleepLogIds.length > 0 ||
            mergedMeta.deletedCalorieLogIds.length > 0 ||
            mergedMeta.deletedSleepLogIds.length > 0;
          if (hasReplayWork && (typeof navigator === 'undefined' || navigator.onLine)) {
            void runStage12Replay(nextUser.uid);
          }
        } else {
          const cur = latestStateRef.current;
          const isForeignLocalOwner =
            Boolean(cur.settings.uid) &&
            cur.settings.uid !== 'local-device' &&
            cur.settings.uid !== nextUser.uid;

          const fresh = generateSeedDataset(nextUser.uid);
          const freshKeys = Object.keys(fresh.snapshots).sort();
          const freshLatest =
            freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());

          const migrated = migrateGuestRecordsToAccount({
            guestCalorieLogs: cur.calorieLogs,
            guestSleepLogs: cur.sleepLogs,
            sourceOwnerId: cur.settings.uid,
            targetUid: nextUser.uid,
          });

          const seedSettings = isForeignLocalOwner
            ? { ...DEFAULT_USER_SETTINGS, uid: nextUser.uid }
            : { ...cur.settings, uid: nextUser.uid };
          const seedTracked = isForeignLocalOwner
            ? fresh.trackedApps
            : cur.trackedApps;
          const seedSnapshots = isForeignLocalOwner
            ? fresh.snapshots
            : cur.snapshots;
          const seedAppUsages = isForeignLocalOwner
            ? fresh.appUsagesByDate
            : cur.appUsagesByDate;
          const seedProfile = isForeignLocalOwner
            ? { ...DEFAULT_WELLNESS_PROFILE, ownerId: nextUser.uid }
            : { ...cur.wellnessProfile, ownerId: nextUser.uid };
          const seedMedical = isForeignLocalOwner
            ? { ...DEFAULT_MEDICAL_RECORD, ownerId: nextUser.uid }
            : { ...cur.medicalRecord, ownerId: nextUser.uid };
          const seedTasks = isForeignLocalOwner
            ? []
            : cur.plannerTasks.map((t) => ({ ...t, ownerId: nextUser.uid }));
          const seedGoals = isForeignLocalOwner
            ? []
            : cur.longTermGoals.map((g) => ({ ...g, ownerId: nextUser.uid }));
          const seedLogs = isForeignLocalOwner
            ? []
            : migrated.migratedCalorieLogs;
          const seedSleepLogs = isForeignLocalOwner
            ? []
            : migrated.migratedSleepLogs;
          const seedWaterLogs = isForeignLocalOwner
            ? []
            : cur.waterLogs.map((w) => ({ ...w, ownerId: nextUser.uid }));
          const seedMeasurements = isForeignLocalOwner
            ? []
            : cur.measurementLogs.map((m) => ({ ...m, ownerId: nextUser.uid }));
          const seedMsgs = isForeignLocalOwner ? [] : cur.advisorMessages;
          const seedReps = isForeignLocalOwner ? [] : cur.sageReports;

          if (isForeignLocalOwner) {
            setSettings(seedSettings);
            setTrackedApps(seedTracked);
            setSnapshots(seedSnapshots);
            setAppUsagesByDate(seedAppUsages);
            setWellnessProfile(seedProfile);
            setMedicalRecord(seedMedical);
            setPlannerTasks([]);
            setLongTermGoals([]);
            setMealTimetable([]);
            setCalorieLogs([]);
            setSleepLogs([]);
            setWaterLogs([]);
            setMeasurementLogs([]);
            setAdvisorMessages([]);
            setSageReports([]);
            setAdvisorAnalysis(null);
            setCalorieSyncStates({});
            setSleepSyncStates({});
            setSelectedDate(freshLatest);
          } else {
            setCalorieLogs(seedLogs);
            setSleepLogs(seedSleepLogs);
          }

          await syncAllToCloud(
            nextUser.uid,
            seedSettings,
            seedTracked,
            seedSnapshots,
            seedAppUsages,
            seedProfile,
            seedTasks,
            seedLogs,
            seedMsgs,
            seedReps,
            freshLatest,
            seedGoals,
            seedWaterLogs,
            seedMeasurements,
            seedSleepLogs,
            { medicalRecord: seedMedical }
          );
          const clearedMeta = normalizeLocalSyncMetadata(null);
          syncMetaRef.current = clearedMeta;
          setStage12SyncMeta(clearedMeta);
          saveLocalStage12Telemetry({
            calorieLogs: seedLogs,
            sleepLogs: seedSleepLogs,
            syncMeta: clearedMeta,
          });
          if (!isForeignLocalOwner) {
            setSettings((prev) => ({ ...prev, uid: nextUser.uid }));
          }
        }
        setSyncStatus({
          syncing: false,
          lastSyncedAt: stampSyncTime(),
          error: null,
        });

        // Automatically ensure this verified user is searchable by Friend Code or email
        // even before they open the Friends tab or turn on sharing (metrics stay private).
        const regSettings = latestStateRef.current.settings;
        void ensureMyFriendRegistration({
          uid: nextUser.uid,
          email: nextUser.email,
          displayName: nextUser.displayName,
          nickname: regSettings.nickname,
          avatarColor: regSettings.avatarColor,
          bio: regSettings.bio,
          sharing: latestStateRef.current.friendSharing,
        }).catch(() => {});
        setCloudHydratedUid(nextUser.uid);
      } catch (err) {
        setCloudHydratedUid(nextUser.uid);
        setSyncStatus({
          syncing: false,
          lastSyncedAt: null,
          error: formatFriendlySyncError(
            err,
            'Unable to synchronize with cloud database.'
          ),
        });
      }
    });
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const weatherLoadSeqRef = useRef(0);

  // Weather Forecast Fetcher + Weather Notification Advisor
  const loadWeather = useCallback(
    async (
      lat: number,
      lon: number,
      cityName: string,
      forceNotify = false
    ) => {
      const seq = ++weatherLoadSeqRef.current;
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        let effectiveCity = cityName;
        if (!isSpecificWeatherCityLabel(effectiveCity)) {
          const resolvedCity = await reverseGeocodeWeatherCity(lat, lon);
          if (seq !== weatherLoadSeqRef.current) return;
          effectiveCity = resolvedCity || (isPlaceholderWeatherCity(cityName) ? '' : cityName);
        }

        const forecast = await fetchLiveWeatherForecast(lat, lon, effectiveCity);
        if (seq !== weatherLoadSeqRef.current) return;
        setWeather(forecast);

        // Only alert once the city resolves to a specific "City, Country" label
        if (isSpecificWeatherCityLabel(forecast.city)) {
          const signature = `${forecast.city}:${forecast.conditionLabel}:${forecast.needsUmbrella}`;
          if (forceNotify || weatherNotifiedRef.current !== signature) {
            weatherNotifiedRef.current = signature;
            if (forceNotify || forecast.needsUmbrella) {
              playAdvisoryPing();
              pushNotification({
                kind: 'weather',
                title: forecast.adviceTitle,
                message: forecast.adviceMessage,
              });
            }
          }
        }
      } catch (err) {
        if (seq !== weatherLoadSeqRef.current) return;
        setWeatherError(
          err instanceof Error ? err.message : 'Unable to load weather forecast.'
        );
      } finally {
        if (seq === weatherLoadSeqRef.current) {
          setWeatherLoading(false);
        }
      }
    },
    [pushNotification]
  );

  useEffect(() => {
    void loadWeather(
      activeWeatherLocation.lat,
      activeWeatherLocation.lon,
      activeWeatherLocation.city,
      false
    );
  }, [
    activeWeatherLocation.lat,
    activeWeatherLocation.lon,
    activeWeatherLocation.city,
    loadWeather,
  ]);

  const gpsWeatherResolveSeqRef = useRef(0);
  const lastAutoGpsWeatherSyncRef = useRef<{
    lat: number;
    lon: number;
    atMs: number;
  } | null>(null);
  const upgradedPlaceholderCoordsRef = useRef<string | null>(null);
  const bootLocationCheckedForKeyRef = useRef<string | null>(null);

  // Continuous Screen-Time Counter + 12-Hour Straight Rest Advisor
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setContinuousScreenMinutes((m) => m + 1);
      }
    }, 60000);
    return () => window.clearInterval(interval);
  }, []);

  const latestDayKey = snapshots[todayKey]
    ? todayKey
    : dateKeys.filter((k) => k <= todayKey).pop() ?? todayKey;
  const latestDaySnapshot = snapshots[latestDayKey];

  useEffect(() => {
    const snapScreenMin = latestDaySnapshot?.totalScreenMinutes ?? 0;
    let consecutiveHours = 0;
    let bestHours = 0;
    for (const mins of latestDaySnapshot?.hourlyScreenMinutes ?? []) {
      if (mins > 0) {
        consecutiveHours += 1;
        if (consecutiveHours > bestHours) bestHours = consecutiveHours;
      } else {
        consecutiveHours = 0;
      }
    }

    const hit12Hours =
      continuousScreenMinutes >= 720 ||
      snapScreenMin >= 720 ||
      bestHours >= 12;

    if (hit12Hours && !restNotifiedRef.current) {
      restNotifiedRef.current = true;
      const { callName: friendName } = resolveCallName(
        latestStateRef.current.settings.nickname,
        user?.displayName
      );
      playAdvisoryPing();
      pushNotification({
        kind: 'rest',
        title: `Hey ${friendName}, time for a screen break (12h+)`,
        message:
          'You have gone 12 hours straight with screen time. Step away from your device, hydrate, rest your eyes, and take a 15-minute walk.',
      });
    }
  }, [continuousScreenMinutes, latestDaySnapshot, pushNotification, user?.displayName]);

  // Real-Time Daily Task Alarm Engine + 5-Min Pre-Alarm Countdown Lock-Screen Reminder
  useEffect(() => {
    const checkAlarms = () => {
      const now = new Date();
      const todayKey = formatDateKey(now);
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const { callName: friendName } = resolveCallName(
        latestStateRef.current.settings.nickname,
        user?.displayName
      );
      const curSettings = latestStateRef.current.settings;
      const canLockScreen =
        curSettings.lockScreenAffirmationAllowed && notifPermission === 'granted';
      const todayAff =
        curSettings.dailyAffirmation &&
        (!curSettings.dailyAffirmationDateKey ||
          curSettings.dailyAffirmationDateKey === todayKey)
          ? curSettings.dailyAffirmation
          : '';

      for (const task of plannerTasks) {
        if (
          !task.alarmEnabled ||
          task.completed ||
          (task.dateKey !== todayKey && task.dateKey !== latestDayKey)
        ) {
          continue;
        }

        // Exact alarm trigger
        if (task.timeHHMM === hhmm) {
          const fireKey = `${task.taskId}:${todayKey}:${hhmm}`;
          if (!firedAlarmsRef.current.has(fireKey)) {
            firedAlarmsRef.current.add(fireKey);
            playAlarmChime();
            pushNotification({
              kind: 'alarm',
              title: `Hey ${friendName} · Task Alarm (${task.timeHHMM})`,
              message: task.notes ? `${task.title} — ${task.notes}` : task.title,
              taskId: task.taskId,
            });
          }
          continue;
        }

        // 5-minute countdown lock-screen alert when permission is granted
        if (canLockScreen && /^\d{2}:\d{2}$/.test(task.timeHHMM)) {
          const [th, tm] = task.timeHHMM.split(':').map(Number);
          const target = new Date(now);
          target.setHours(th, tm, 0, 0);
          const diffMs = target.getTime() - now.getTime();
          if (diffMs > 0 && diffMs <= 5 * 60000) {
            const preKey = `${task.taskId}:${todayKey}:${task.timeHHMM}`;
            if (!preAlarmNotifiedRef.current.has(preKey)) {
              preAlarmNotifiedRef.current.add(preKey);
              const minsLeft = Math.max(1, Math.ceil(diffMs / 60000));
              sendBrowserNotification(
                `Goal in ${minsLeft} min · ${task.title}`,
                todayAff
                  ? `Starts at ${task.timeHHMM} · "${todayAff}"`
                  : `Scheduled for ${task.timeHHMM}${task.notes ? ` — ${task.notes}` : ''}`
              );
            }
          }
        }
      }

      // Recurring weekly meal timetable reminders reusing the exact same alarm infrastructure
      const dueMeals = findDueMealReminders({
        entries: mealTimetable,
        now,
        todayKey,
        firedKeys: firedAlarmsRef.current,
        preAlarmKeys: preAlarmNotifiedRef.current,
        allowPreAlarm: canLockScreen,
      });
      for (const match of dueMeals) {
        if (match.kind === 'exact') {
          firedAlarmsRef.current.add(match.dedupeKey);
          playAlarmChime();
          const detailParts = [
            match.entry.portion,
            match.entry.estimatedCalories > 0
              ? `${match.entry.estimatedCalories} kcal`
              : '',
            match.entry.notes,
          ].filter(Boolean);
          pushNotification({
            kind: 'alarm',
            title: `Hey ${friendName} · ${match.entry.mealSlot} (${match.entry.timeHHMM})`,
            message:
              detailParts.length > 0
                ? `${match.entry.title} — ${detailParts.join(' · ')}`
                : match.entry.title,
          });
        } else {
          preAlarmNotifiedRef.current.add(match.dedupeKey);
          sendBrowserNotification(
            `${match.entry.mealSlot} in ${match.minsLeft} min · ${match.entry.title}`,
            match.entry.portion
              ? `Planned for ${match.entry.timeHHMM} · ${match.entry.portion}`
              : `Scheduled for ${match.entry.timeHHMM}`
          );
        }
      }
    };

    checkAlarms();
    const timer = window.setInterval(checkAlarms, 5000);
    return () => window.clearInterval(timer);
  }, [plannerTasks, mealTimetable, latestDayKey, notifPermission, pushNotification, user?.displayName]);

  const handleManualSync = useCallback(async () => {
    if (!user || manualSyncInFlightRef.current) return;
    manualSyncInFlightRef.current = true;
    try {
      let verified = Boolean(user.emailVerified);
      if (!verified) {
        verified = await reloadCurrentUser().catch(() => false);
        if (verified) {
          setAuthRefreshTick((n) => n + 1);
        }
      }
      if (!verified) {
        setSyncStatus({
          syncing: false,
          lastSyncedAt: null,
          error:
            'Verify your email address before syncing to the cloud database. Check Inbox or Spam for your link, then tap "I Verified · Sync Now".',
        });
        return;
      }
      setSyncStatus((prev) => ({ ...prev, syncing: true, error: null }));
      await user.getIdToken(true).catch(() => {});
      const replayResult = await runStage12Replay(user.uid, true);

      // Always read the latest state after async token/replay operations.
      const latest = latestStateRef.current;
      const metaNow = syncMetaRef.current;
      const deletedCalIds = new Set(metaNow.deletedCalorieLogIds);
      const deletedSleepIds = new Set(metaNow.deletedSleepLogIds);
      const failedCalIds = new Set(replayResult.failedCalorieIds);
      const failedSleepIds = new Set(replayResult.failedSleepIds);
      const skippedPendingCalIds = new Set(
        replayResult.skipped ? metaNow.pendingCalorieLogIds : []
      );
      const skippedPendingSleepIds = new Set(
        replayResult.skipped ? metaNow.pendingSleepLogIds : []
      );

      const syncableCalories = dedupeCalorieLogs(
        latest.calorieLogs
          .filter(
            (l) =>
              !deletedCalIds.has(l.logId) &&
              !failedCalIds.has(l.logId) &&
              !skippedPendingCalIds.has(l.logId)
          )
          .map((l) => ({ ...l, ownerId: user.uid }))
      );
      const syncableSleeps = dedupeSleepLogs(
        latest.sleepLogs
          .filter(
            (s) =>
              !deletedSleepIds.has(s.sleepId) &&
              !failedSleepIds.has(s.sleepId) &&
              !skippedPendingSleepIds.has(s.sleepId)
          )
          .map((s) => ({ ...s, ownerId: user.uid }))
      );
      const preUploadSleepUpdatedAt: Record<string, number> = {
        ...metaNow.sleepLogUpdatedAtMs,
      };
      const preUploadCalUpdatedAt: Record<string, number> = {
        ...metaNow.calorieLogUpdatedAtMs,
      };

      const failedSnapshotKeys = await runSnapshotReplay(user.uid, true, {
        resumePaused: true,
      });

      await syncAllToCloud(
        user.uid,
        { ...latest.settings, uid: user.uid },
        latest.trackedApps,
        latestStateRef.current.snapshots,
        latest.appUsagesByDate,
        { ...latest.wellnessProfile, ownerId: user.uid },
        latest.plannerTasks.map((t) => ({ ...t, ownerId: user.uid })),
        syncableCalories,
        latest.advisorMessages,
        latest.sageReports,
        selectedDate,
        latest.longTermGoals.map((g) => ({ ...g, ownerId: user.uid })),
        latest.waterLogs.map((w) => ({ ...w, ownerId: user.uid })),
        latest.measurementLogs.map((m) => ({ ...m, ownerId: user.uid })),
        syncableSleeps,
        { skipSnapshotOverwrite: true, medicalRecord: latest.medicalRecord }
      );

      const confirmedSleepIds = syncableSleeps
        .map((s) => s.sleepId)
        .filter(
          (id) =>
            !syncMetaRef.current.deletedSleepLogIds.includes(id) &&
            !failedSleepIds.has(id) &&
            syncMetaRef.current.sleepLogUpdatedAtMs[id] ===
              preUploadSleepUpdatedAt[id]
        );
      const confirmedCalIds = syncableCalories
        .map((l) => l.logId)
        .filter(
          (id) =>
            !syncMetaRef.current.deletedCalorieLogIds.includes(id) &&
            !failedCalIds.has(id) &&
            syncMetaRef.current.calorieLogUpdatedAtMs[id] ===
              preUploadCalUpdatedAt[id]
        );

      if (confirmedSleepIds.length > 0 || confirmedCalIds.length > 0) {
        applyStage12SyncMeta((prev) => {
          let next = prev;
          for (const id of confirmedSleepIds) {
            if (
              prev.pendingSleepLogIds.includes(id) &&
              prev.sleepLogUpdatedAtMs[id] === preUploadSleepUpdatedAt[id]
            ) {
              next = clearPendingStage12Id(next, 'sleep', id);
            }
          }
          for (const id of confirmedCalIds) {
            if (
              prev.pendingCalorieLogIds.includes(id) &&
              prev.calorieLogUpdatedAtMs[id] === preUploadCalUpdatedAt[id]
            ) {
              next = clearPendingStage12Id(next, 'calorie', id);
            }
          }
          return next;
        });
      }

      if (confirmedSleepIds.length > 0) {
        setSleepSyncStates((prev) => {
          const next = { ...prev };
          for (const id of confirmedSleepIds) {
            next[id] = { state: 'synced' };
          }
          return next;
        });
      }

      const hasReplayFailures =
        failedCalIds.size > 0 || failedSleepIds.size > 0;
      stage12HasFailureRef.current = hasReplayFailures;
      const hasSnapshotFailures =
        failedSnapshotKeys.length > 0 ||
        snapshotFailedKeysRef.current.size > 0 ||
        snapshotPausedKeysRef.current.size > 0;
      if (!hasReplayFailures && !hasSnapshotFailures) {
        snapshotFailedKeysRef.current.clear();
        snapshotPausedKeysRef.current.clear();
      }
      setSyncStatus((prev) => ({
        syncing: false,
        lastSyncedAt: stampSyncTime(),
        error: hasReplayFailures
          ? 'Some records could not be synced. Use Retry on flagged items.'
          : hasSnapshotFailures
            ? prev.error ?? 'Some daily step snapshots could not be synced yet.'
            : null,
        errorKind: hasReplayFailures || hasSnapshotFailures
          ? snapshotPausedKeysRef.current.size > 0 || hasReplayFailures
            ? 'paused'
            : 'retrying'
          : null,
      }));
      void ensureMyFriendRegistration({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        nickname: latest.settings.nickname,
        avatarColor: latest.settings.avatarColor,
        bio: latest.settings.bio,
        sharing: latest.friendSharing,
      }).catch(() => {});
      trackAnalyticsEvent('cloud_sync_success', { mode: 'manual' });
    } catch (err) {
      reportCrashError(err, 'handled_api');
      trackAnalyticsEvent('cloud_sync_error', { mode: 'manual' });
      setSyncStatus((prev) => ({
        ...prev,
        syncing: false,
        error: formatFriendlySyncError(err, 'Cloud sync failed.', { isPaused: true }),
      }));
    } finally {
      manualSyncInFlightRef.current = false;
    }
  }, [user, selectedDate, runStage12Replay, runSnapshotReplay, applyStage12SyncMeta]);

  const handleSignInWithGoogle = useCallback(
    async (_draft?: ProfileDraft, _existingOnly = true) => {
      setSyncStatus((prev) => ({ ...prev, error: null }));
      setAuthGuidanceNotice(null);
      try {
        const result = await signInWithGoogle({ existingOnly: true });
        if (result?.credential.user) {
          trackAnalyticsEvent('auth_login', { provider: 'google' });
          setAuthPrefillEmail('');
          setAuthGuidanceNotice(null);
          setIsAuthModalOpen(false);
        }
      } catch (err) {
        if (err instanceof AuthActionError && err.code === 'auth/account-not-found') {
          setSyncStatus((prev) => ({ ...prev, error: null }));
          if (err.email) {
            setAuthPrefillEmail(err.email);
          }
          setAuthGuidanceNotice(err.message);
          setAuthModalMode('signup');
          setIsAuthModalOpen(true);
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Google sign-in cancelled or blocked.';
        setSyncStatus((prev) => ({
          ...prev,
          error: message,
        }));
      }
    },
    []
  );

  const handleSignInWithApple = useCallback(
    async (_draft?: ProfileDraft, _existingOnly = true) => {
      setSyncStatus((prev) => ({ ...prev, error: null }));
      setAuthGuidanceNotice(null);
      try {
        const result = await signInWithApple({ existingOnly: true });
        if (result?.credential.user) {
          trackAnalyticsEvent('auth_login', { provider: 'apple' });
          setAuthPrefillEmail('');
          setAuthGuidanceNotice(null);
          setIsAuthModalOpen(false);
        }
      } catch (err) {
        if (err instanceof AuthActionError && err.code === 'auth/account-not-found') {
          setSyncStatus((prev) => ({ ...prev, error: null }));
          if (err.email) {
            setAuthPrefillEmail(err.email);
          }
          setAuthGuidanceNotice(err.message);
          setAuthModalMode('signup');
          setIsAuthModalOpen(true);
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'Apple sign-in cancelled or blocked.';
        setSyncStatus((prev) => ({
          ...prev,
          error: message,
        }));
      }
    },
    []
  );

  const handleSaveLocalProfile = useCallback(
    (payload: { fullName: string; nickname: string; deviceName: string }) => {
      const cleanNick =
        payload.nickname.trim() || payload.fullName.trim().split(/\s+/)[0] || '';
      setSettings((prev) => ({
        ...prev,
        nickname: cleanNick.slice(0, 40),
        deviceName: payload.deviceName.trim().slice(0, 64) || prev.deviceName,
      }));
      setSyncStatus((prev) => ({ ...prev, error: null }));
    },
    []
  );

  const handleSignInWithEmail = useCallback(
    async (payload: { email: string; password: string }) => {
      setSyncStatus((prev) => ({ ...prev, error: null }));
      const cred = await signInWithEmailAccount(payload);
      if (cred.user) {
        trackAnalyticsEvent('auth_login', { provider: 'email' });
        setIsAuthModalOpen(false);
      }
    },
    []
  );

  const handleSignUpWithEmail = useCallback(
    async (payload: {
      email: string;
      password: string;
    }): Promise<{ fallbackSavedLocally?: boolean }> => {
      setSyncStatus((prev) => ({ ...prev, error: null }));
      try {
        const { credential } = await signUpWithEmailAccount({
          email: payload.email,
          password: payload.password,
          skipVerificationEmail: true,
        });
        trackAnalyticsEvent('auth_signup', { provider: 'email' });
        const curUid = latestStateRef.current.settings.uid;
        const shouldResetForeign =
          Boolean(curUid) &&
          curUid !== 'local-device' &&
          curUid !== credential.user.uid;
        if (shouldResetForeign) {
          const fresh = generateSeedDataset(credential.user.uid);
          const freshKeys = Object.keys(fresh.snapshots).sort();
          const freshLatest =
            freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());
          setSettings({
            ...DEFAULT_USER_SETTINGS,
            uid: credential.user.uid,
            onboardingCompleted: false,
          });
          setTrackedApps(fresh.trackedApps);
          setSnapshots(fresh.snapshots);
          setAppUsagesByDate(fresh.appUsagesByDate);
          setWellnessProfile({
            ...DEFAULT_WELLNESS_PROFILE,
            ownerId: credential.user.uid,
          });
          setMedicalRecord({
            ...DEFAULT_MEDICAL_RECORD,
            ownerId: credential.user.uid,
          });
          setPlannerTasks([]);
          setLongTermGoals([]);
          setMealTimetable([]);
          setFriendSharing(DEFAULT_FRIEND_SHARING);
          setCalorieLogs([]);
          setWaterLogs([]);
          setMeasurementLogs([]);
          setAdvisorMessages([]);
          setSageReports([]);
          setAdvisorAnalysis(null);
          setSelectedDate(freshLatest);
        } else {
          setSettings((prev) => ({
            ...prev,
            uid: credential.user.uid,
            onboardingCompleted: false,
          }));
        }
        setIsAuthModalOpen(false);
        setActiveTab('home');
        setManualScene(null);
        setIsOnboardingOpen(true);
        return {};
      } catch (err) {
        if (
          err instanceof AuthActionError &&
          err.code === 'auth/operation-not-allowed'
        ) {
          throw new AuthActionError(
            'Email/Password sign-up is disabled on this project. Enable Email/Password in Firebase Console -> Authentication -> Sign-in method.',
            'auth/operation-not-allowed'
          );
        }
        throw err;
      }
    },
    []
  );

  const handleCheckVerificationAndSync = useCallback(async () => {
    const verified = await reloadCurrentUser().catch(() => false);
    if (verified && auth.currentUser) {
      setAuthRefreshTick((n) => n + 1);
      setUser(auth.currentUser);
      await handleManualSync();
    } else {
      setSyncStatus((prev) => ({
        ...prev,
        error:
          'Email is not verified yet. Check Inbox, Spam & Promotions for the link from firebaseapp.com, click it, then tap "I Verified · Sync Now".',
      }));
    }
  }, [handleManualSync]);

  const handleResendVerification = useCallback(async () => {
    return await resendVerificationEmail();
  }, []);

  useEffect(() => {
    if (!user || user.emailVerified) return;
    const pollOnReturn = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVerificationPollRef.current < 4000) return;
      lastVerificationPollRef.current = now;
      void reloadCurrentUser()
        .then((verified) => {
          if (verified && auth.currentUser) {
            setAuthRefreshTick((n) => n + 1);
            setUser(auth.currentUser);
            void handleManualSync();
          }
        })
        .catch(() => {});
    };
    window.addEventListener('focus', pollOnReturn);
    document.addEventListener('visibilitychange', pollOnReturn);
    return () => {
      window.removeEventListener('focus', pollOnReturn);
      document.removeEventListener('visibilitychange', pollOnReturn);
    };
  }, [user, authRefreshTick, handleManualSync]);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    trackAnalyticsEvent('auth_logout');
    lastAuthUidRef.current = null;
    clearLocalTelemetryOnSignOut();
    calorieEditSeqRef.current.clear();
    sleepEditSeqRef.current.clear();
    const fresh = generateSeedDataset('local-device');
    const freshKeys = Object.keys(fresh.snapshots).sort();
    const freshLatest = freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());
    setSettings(DEFAULT_USER_SETTINGS);
    setTrackedApps(fresh.trackedApps);
    setSnapshots(fresh.snapshots);
    setAppUsagesByDate(fresh.appUsagesByDate);
    setWellnessProfile(DEFAULT_WELLNESS_PROFILE);
    setMedicalRecord(DEFAULT_MEDICAL_RECORD);
    setPreviewWeatherLocation(null);
    setPlannerTasks(createInitialPlannerTasks(freshLatest, 'local-device'));
    setLongTermGoals([]);
    setMealTimetable([]);
    setFriendSharing(DEFAULT_FRIEND_SHARING);
    setCalorieLogs(createInitialCalorieLogs(freshLatest, 'local-device'));
    setSleepLogs([]);
    setWaterLogs(createInitialWaterLogs(freshLatest, 'local-device'));
    setMeasurementLogs([]);
    setCalorieSyncStates({});
    setSleepSyncStates({});
    const clearedMeta = normalizeLocalSyncMetadata(null);
    syncMetaRef.current = clearedMeta;
    setStage12SyncMeta(clearedMeta);
    setAdvisorMessages([]);
    setSageReports([]);
    setAdvisorAnalysis(null);
    setAdvisorError(null);
    setAdvisorChatError(null);
    setContinuousScreenMinutes(0);
    restNotifiedRef.current = false;
    healthFlagNotifiedRef.current = '';
    setNotifications([]);
    setSelectedDate(freshLatest);
    stepSyncSchedulerRef.current?.cancelAll();
    snapshotFailedKeysRef.current.clear();
    snapshotPausedKeysRef.current.clear();
    stage12HasFailureRef.current = false;
    setSyncStatus({ syncing: false, lastSyncedAt: null, error: null, errorKind: null });
  }, []);

  const stepFusionStateRef = useRef<StepFusionState>(
    createInitialStepFusionState(formatDateKey(new Date()))
  );

  const handleStepsRecorded = useCallback(
    (stepsDelta: number, liveHeartRate?: number | null, meta?: StepEventMeta) => {
      if (stepsDelta === 0) return;
      const now = new Date();
      const targetDateKey = meta?.dateKey ?? formatDateKey(now);
      const currentHour = now.getHours();

      const prevSnapForMeta = latestStateRef.current.snapshots[targetDateKey];
      const existing =
        prevSnapForMeta ??
        createEmptyDailySnapshot(
          targetDateKey,
          user?.uid ?? latestStateRef.current.settings.uid ?? 'local-device'
        );

      const reconciled = reconcileDailySteps({
        currentSteps: existing.totalSteps,
        currentHourlySteps: existing.hourlySteps,
        currentHour,
        state: stepFusionStateRef.current,
        incoming: {
          dateKey: targetDateKey,
          source: meta?.source ?? 'manual',
          delta: stepsDelta,
          authoritative: meta?.authoritative ?? false,
          nowMs: now.getTime(),
        },
      });
      stepFusionStateRef.current = reconciled.nextState;
      if (!reconciled.accepted || reconciled.delta === 0) return;

      const nextSteps = reconciled.nextSteps;
      const updated: DailySnapshot = {
        ...existing,
        totalSteps: nextSteps,
        distanceKm: Math.round(nextSteps * 0.00076 * 100) / 100,
        activeMinutes: Math.round(nextSteps / 115),
        caloriesKcal: Math.round(nextSteps * 0.042),
        avgHeartRate: liveHeartRate ?? existing.avgHeartRate,
        hourlySteps: reconciled.nextHourlySteps,
      };

      latestStateRef.current = {
        ...latestStateRef.current,
        snapshots: {
          ...latestStateRef.current.snapshots,
          [targetDateKey]: updated,
        },
      };
      setSnapshots((prev) => ({ ...prev, [targetDateKey]: updated }));
      applySnapshotSyncMeta((prev) =>
        recordLocalSnapshotMutation({
          prevMeta: prev,
          dateKey: targetDateKey,
          prevSnap: prevSnapForMeta,
          nextSnap: updated,
          changeKind:
            reconciled.changeKind === 'authoritative' ? 'authoritative' : 'auto_delta',
          stepDelta: reconciled.delta,
          nowMs: getSyncedNowMs(),
        })
      );

      if (
        user &&
        user.emailVerified &&
        latestStateRef.current.settings.sensorAutoSync &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        !snapshotPausedKeysRef.current.has(targetDateKey) &&
        !(stepSyncSchedulerRef.current?.isPaused(targetDateKey) ?? false)
      ) {
        stepSyncSchedulerRef.current?.schedule(user.uid, targetDateKey);
      }
    },
    [user, applySnapshotSyncMeta, getSyncedNowMs]
  );

  const handleNativeDailyStepsSynced = useCallback(
    (
      nativeDailySteps: number,
      liveHeartRate?: number | null,
      meta?: StepEventMeta
    ) => {
      if (!Number.isFinite(nativeDailySteps) || nativeDailySteps < 0) return;
      const now = new Date();
      const targetDateKey = meta?.dateKey ?? formatDateKey(now);
      const currentHour = now.getHours();

      const prevSnapForMeta = latestStateRef.current.snapshots[targetDateKey];
      const existing =
        prevSnapForMeta ??
        createEmptyDailySnapshot(
          targetDateKey,
          user?.uid ?? latestStateRef.current.settings.uid ?? 'local-device'
        );

      const reconciled = reconcileDailySteps({
        currentSteps: existing.totalSteps,
        currentHourlySteps: existing.hourlySteps,
        currentHour,
        state: stepFusionStateRef.current,
        incoming: {
          dateKey: targetDateKey,
          source: meta?.source ?? 'cmpedometer',
          steps: nativeDailySteps,
          authoritative: meta?.authoritative ?? true,
          nowMs: now.getTime(),
          capturedAtMs: meta?.capturedAtMs,
        },
      });
      stepFusionStateRef.current = reconciled.nextState;
      if (!reconciled.accepted) return;

      const nextSteps = reconciled.nextSteps;
      const updated: DailySnapshot = {
        ...existing,
        totalSteps: nextSteps,
        distanceKm: Math.round(nextSteps * 0.00076 * 100) / 100,
        activeMinutes: Math.round(nextSteps / 115),
        caloriesKcal: Math.round(nextSteps * 0.042),
        avgHeartRate: liveHeartRate ?? existing.avgHeartRate,
        hourlySteps: reconciled.nextHourlySteps,
      };

      const hrChanged =
        liveHeartRate !== null &&
        liveHeartRate !== undefined &&
        liveHeartRate !== existing.avgHeartRate;
      const hasChanged = reconciled.delta !== 0 || hrChanged;
      if (!hasChanged) return;

      latestStateRef.current = {
        ...latestStateRef.current,
        snapshots: {
          ...latestStateRef.current.snapshots,
          [targetDateKey]: updated,
        },
      };
      setSnapshots((prev) => ({ ...prev, [targetDateKey]: updated }));

      if (reconciled.changeKind === 'authoritative') {
        applySnapshotSyncMeta((prev) =>
          recordLocalSnapshotMutation({
            prevMeta: prev,
            dateKey: targetDateKey,
            prevSnap: prevSnapForMeta,
            nextSnap: updated,
            changeKind: 'authoritative',
            nowMs: getSyncedNowMs(),
          })
        );
      } else if (hrChanged) {
        applySnapshotSyncMeta((prev) =>
          recordLocalSnapshotMutation({
            prevMeta: prev,
            dateKey: targetDateKey,
            prevSnap: prevSnapForMeta,
            nextSnap: updated,
            changeKind: 'non_step_update',
            nowMs: getSyncedNowMs(),
          })
        );
      }

      if (
        reconciled.delta !== 0 &&
        user &&
        user.emailVerified &&
        latestStateRef.current.settings.sensorAutoSync &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        !snapshotPausedKeysRef.current.has(targetDateKey) &&
        !(stepSyncSchedulerRef.current?.isPaused(targetDateKey) ?? false)
      ) {
        stepSyncSchedulerRef.current?.schedule(user.uid, targetDateKey);
      }
    },
    [user, applySnapshotSyncMeta, getSyncedNowMs]
  );

  const {
    metrics: sensorMetrics,
    sensorNotice,
    sensorErrorSource,
    browserNeedsMotionTap,
    enableAccelerometer,
    toggleAccelerometer,
    retryAccelerometer,
    toggleGps,
    retryGps,
    connectHeartRateSensor,
    recordManualSteps,
    syncHealthStore,
    retryFailedSensor,
    clearSensorNotice,
    resetSessionSteps,
  } = useHealthSensors({
    onStepsRecorded: handleStepsRecorded,
    onNativeDailyStepsSynced: handleNativeDailyStepsSynced,
    autoStartMotion: settings.sensorAutoSync,
    stepsPermittedInOnboarding:
      Boolean(settings.onboardingCompleted && settings.sensorAutoSync) ||
      hasRememberedStepPermission(user?.uid),
  });

  const refreshPhoneIntegrationAndSync = useCallback(
    async (manualTrigger = false) => {
      if (manualTrigger) {
        setPhoneSyncBusy(true);
        setPhonePermMessage(null);
      }
      try {
        const permReport = await getPhonePermissionStatus(user?.uid);
        setPhonePermissions(permReport);
        if (permReport.activityRecognition === 'granted') {
          setRememberedStepPermission(true, user?.uid);
        }

        if (isNativeMobile()) {
          await syncHealthStore();
          const usage = await fetchNativeDailyAppAndDataUsage();
          if (usage.usageAccessGranted && usage.apps.length > 0) {
            const targetKey = usage.dateKey ?? formatDateKey(new Date());
            const ownerId =
              user?.uid ?? latestStateRef.current.settings.uid ?? 'local-device';

            const existingCfgMap = new Map(
              latestStateRef.current.trackedApps.map((c) => [c.appId, c])
            );
            const mergedTracked = [...latestStateRef.current.trackedApps];
            for (const item of usage.apps) {
              if (!existingCfgMap.has(item.appId)) {
                const cfg: TrackedAppConfig = {
                  appId: item.appId,
                  ownerId,
                  name: item.name,
                  packageName: item.packageName,
                  category: item.category,
                  dailyTimeLimitMin: 0,
                  dailyDataCapMb: 0,
                  accentColor: '#38BDF8',
                };
                existingCfgMap.set(item.appId, cfg);
                mergedTracked.push(cfg);
              }
            }

            const mappedUsages: AppDailyUsage[] = usage.apps.map((item) => ({
              appId: item.appId,
              dateKey: targetKey,
              ownerId,
              name: item.name,
              category: item.category,
              screenMinutes: item.screenMinutes,
              foregroundDataMb: item.foregroundDataMb,
              backgroundDataMb: item.backgroundDataMb,
              wifiDataMb: item.wifiDataMb,
              launches: item.launches,
              hourlyMinutes: item.hourlyMinutes,
              hourlyDataMb: item.hourlyDataMb,
            }));

            setTrackedApps(mergedTracked);
            setAppUsagesByDate((prev) => ({
              ...prev,
              [targetKey]: mappedUsages,
            }));

            const baseSnap =
              latestStateRef.current.snapshots[targetKey] ??
              createEmptyDailySnapshot(targetKey, ownerId);
            const updatedSnap: DailySnapshot = {
              ...baseSnap,
              totalScreenMinutes: usage.totalScreenMinutes,
              totalMobileDataMb: usage.totalMobileDataMb,
              totalWifiDataMb: usage.totalWifiDataMb,
              hourlyScreenMinutes:
                usage.hourlyScreenMinutes ?? baseSnap.hourlyScreenMinutes,
              hourlyMobileDataMb:
                usage.hourlyMobileDataMb ?? baseSnap.hourlyMobileDataMb,
            };
            setSnapshots((prev) => ({ ...prev, [targetKey]: updatedSnap }));
            applySnapshotSyncMeta((prev) =>
              recordLocalSnapshotMutation({
                prevMeta: prev,
                dateKey: targetKey,
                prevSnap: baseSnap,
                nextSnap: updatedSnap,
                changeKind: 'non_step_update',
              })
            );

            if (user && user.emailVerified && latestStateRef.current.settings.sensorAutoSync) {
              const metaBeforeWrite = snapshotMetaRef.current[targetKey];
              const preWriteLocalMs = metaBeforeWrite?.updatedAtMs ?? 0;
              void runCloudSync(async (uid) => {
                const res = await syncDailyUpdateToCloud(
                  uid,
                  updatedSnap,
                  mappedUsages,
                  undefined,
                  latestStateRef.current.settings,
                  { localMeta: metaBeforeWrite }
                );
                if (res.status === 'skipped_zero') return;
                if (
                  (res.status === 'conflict_cloud_kept' || res.status === 'rebased_written') &&
                  (snapshotMetaRef.current[targetKey]?.updatedAtMs ?? 0) <= preWriteLocalMs
                ) {
                  setSnapshots((prev) => ({ ...prev, [targetKey]: res.resolvedSnap }));
                }
                applySnapshotSyncMeta((prev) =>
                  markSnapshotSynced({
                    prevMeta: prev,
                    dateKey: targetKey,
                    syncedSnap: res.resolvedSnap,
                    syncedLocalUpdatedAtMs: preWriteLocalMs,
                    cloudUpdatedAtMs: res.cloudUpdatedAtMs,
                  })
                );
              });
            }

            if (manualTrigger) {
              setPhonePermMessage(
                `Synced ${usage.apps.length} phone apps (${usage.totalScreenMinutes} min screen time, ${usage.totalMobileDataMb.toFixed(1)} MB mobile data) directly from Android OS.`
              );
            }
          } else if (manualTrigger && usage.platformNote) {
            setPhonePermMessage(usage.platformNote);
          } else if (manualTrigger && !usage.usageAccessGranted) {
            setPhonePermMessage(
              'Usage Access is not permitted yet. Tap "Permit Usage Access" to let Terra Daily read Screen Time and Mobile Data 24/7.'
            );
          }
        } else if (manualTrigger) {
          setPhonePermMessage(
            'Checked browser sensors. Note: web browsers block background pedometers and other apps’ Screen Time / SIM data; install the Android or iOS build to unlock full 24/7 OS sync.'
          );
        }
      } finally {
        if (manualTrigger) {
          setPhoneSyncBusy(false);
        }
      }
    },
    [syncHealthStore, user, runCloudSync, applySnapshotSyncMeta]
  );

  useEffect(() => {
    void refreshPhoneIntegrationAndSync(false);
    return subscribeAppResume(() => {
      void refreshPhoneIntegrationAndSync(false);
    });
  }, [refreshPhoneIntegrationAndSync]);

  const handlePermitBackgroundSteps = useCallback(async () => {
    const res = await requestPhoneMotionPermission(user?.uid);
    setPhonePermMessage(res.message);
    if (res.granted) {
      setRememberedStepPermission(true, user?.uid);
      // Activate accelerometer immediately and force a clean listener re-attach
      // before any network write so sensor tracking starts right away independently of Firebase.
      try {
        await enableAccelerometer(false, { forceReactivate: true });
      } catch {
        // Ignore accelerometer init errors
      }
      if (!latestStateRef.current.settings.sensorAutoSync) {
        const nextSettings: UserSettings = {
          ...latestStateRef.current.settings,
          sensorAutoSync: true,
        };
        setSettings(nextSettings);
        if (
          user &&
          user.emailVerified &&
          (typeof navigator === 'undefined' || navigator.onLine)
        ) {
          void runCloudSync((uid) => syncUserSettingsToCloud(uid, nextSettings)).catch(() => {
            // Never let a cloud sync error interrupt local motion tracking
          });
        }
      }
      if (isNativeMobile()) {
        try {
          await syncHealthStore();
        } catch {
          // Ignore health store errors
        }
      }
    }
    setPhonePermissions(await getPhonePermissionStatus(user?.uid));
  }, [enableAccelerometer, syncHealthStore, user, runCloudSync]);

  const handlePermitUsageAccess = useCallback(async () => {
    const res = await openPhoneUsageAccessSettings();
    setPhonePermMessage(res.message);
    setPhonePermissions(await getPhonePermissionStatus(user?.uid));
  }, [user?.uid]);

  const handleOpenSystemAppSettings = useCallback(async () => {
    const opened = await openPhoneAppSettings();
    if (!opened) {
      setPhonePermMessage('Open your device Settings -> Apps -> Terra Daily to adjust permissions.');
    }
  }, []);

  // Exact 12:00 AM Midnight Rollover: preserve yesterday's final steps/stats and reset today's counter to 0
  const lastCalendarDayRef = useRef<string>(formatDateKey(new Date()));
  const performMidnightRollover = useCallback(
    (targetTodayKey: string) => {
      const curSnaps = latestStateRef.current.snapshots;
      const sortedPrevKeys = Object.keys(curSnaps).sort();
      const prevLatestKey = sortedPrevKeys[sortedPrevKeys.length - 1];
      const prevSnap = prevLatestKey ? curSnaps[prevLatestKey] : undefined;

      if (!curSnaps[targetTodayKey]) {
        const ownerId =
          user?.uid ?? latestStateRef.current.settings.uid ?? 'local-device';
        const freshToday = createEmptyDailySnapshot(targetTodayKey, ownerId);

        setSnapshots((prev) => {
          if (prev[targetTodayKey]) return prev;
          return { ...prev, [targetTodayKey]: freshToday };
        });
        applySnapshotSyncMeta((prev) =>
          recordLocalSnapshotMutation({
            prevMeta: prev,
            dateKey: targetTodayKey,
            prevSnap: null,
            nextSnap: freshToday,
            changeKind: 'initial_zero',
          })
        );
        setAppUsagesByDate((prev) =>
          prev[targetTodayKey] ? prev : { ...prev, [targetTodayKey]: [] }
        );
        stepFusionStateRef.current = createInitialStepFusionState(targetTodayKey);
        resetSessionSteps();
        setContinuousScreenMinutes(0);
        restNotifiedRef.current = false;

        if (!prevLatestKey || selectedDate === prevLatestKey) {
          setSelectedDate(targetTodayKey);
          setVisibleWeekSunday(getWeekSundayDateKey(targetTodayKey));
        }

        if (user && user.emailVerified) {
          // Only push yesterday if it actually has non-zero activity or pending edits;
          // never auto-write an empty zero-valued freshToday snapshot that could clobber another device.
          if (
            prevSnap &&
            prevLatestKey &&
            prevLatestKey !== targetTodayKey &&
            shouldAutoWriteSnapshotOnRollover(prevSnap, snapshotMetaRef.current[prevLatestKey])
          ) {
            void flushSnapshotToCloud(user.uid, prevLatestKey, prevSnap);
          }
        }

        if (
          prevSnap &&
          prevLatestKey &&
          prevLatestKey !== targetTodayKey &&
          lastCalendarDayRef.current !== targetTodayKey
        ) {
          pushNotification(
            {
              kind: 'health',
              title: 'New Day Started (12:00 AM)',
              message: `Yesterday's ${prevSnap.totalSteps.toLocaleString()} steps were saved to history. Today's walking counter reset to 0 and is counting fresh.`,
            },
            false
          );
        }
      } else if (stepFusionStateRef.current.activeDateKey !== targetTodayKey) {
        stepFusionStateRef.current = createInitialStepFusionState(targetTodayKey);
        resetSessionSteps();
      }
      lastCalendarDayRef.current = targetTodayKey;
    },
    [
      user,
      selectedDate,
      resetSessionSteps,
      pushNotification,
      applySnapshotSyncMeta,
      flushSnapshotToCloud,
    ]
  );

  useEffect(() => {
    let timerId: number | null = null;
    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 200);
      const delayMs = Math.max(500, nextMidnight.getTime() - now.getTime());
      timerId = window.setTimeout(() => {
        const todayKey = formatDateKey(new Date());
        performMidnightRollover(todayKey);
        setClockTick(new Date());
        scheduleNextMidnight();
      }, delayMs);
    };

    performMidnightRollover(formatDateKey(new Date()));
    scheduleNextMidnight();

    const handleResumeCheck = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') {
        return;
      }
      const todayKey = formatDateKey(new Date());
      if (todayKey !== lastCalendarDayRef.current || !latestStateRef.current.snapshots[todayKey]) {
        performMidnightRollover(todayKey);
        setClockTick(new Date());
      }
    };

    window.addEventListener('focus', handleResumeCheck);
    document.addEventListener('visibilitychange', handleResumeCheck);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener('focus', handleResumeCheck);
      document.removeEventListener('visibilitychange', handleResumeCheck);
    };
  }, [performMidnightRollover]);

  useEffect(() => {
    const todayKey = formatDateKey(clockTick);
    if (todayKey !== lastCalendarDayRef.current || !latestStateRef.current.snapshots[todayKey]) {
      performMidnightRollover(todayKey);
    }
  }, [clockTick, performMidnightRollover]);

  const handleToggleTheme = useCallback(() => {
    const cur = latestStateRef.current.settings;
    const nextTheme = cur.theme === 'dark' ? 'light' : 'dark';
    const nextSettings: UserSettings = { ...cur, theme: nextTheme };
    try {
      localStorage.setItem(THEME_EXPLICIT_KEY, '1');
      localStorage.setItem(THEME_DEFAULT_MIGRATED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setSettings(nextSettings);
    if (user && user.emailVerified && cur.sensorAutoSync) {
      void runCloudSync((uid) => syncUserSettingsToCloud(uid, nextSettings));
    }
  }, [user, runCloudSync]);

  const handleSaveSettings = useCallback(
    (next: UserSettings) => {
      if (next.theme !== latestStateRef.current.settings.theme) {
        try {
          localStorage.setItem(THEME_EXPLICIT_KEY, '1');
          localStorage.setItem(THEME_DEFAULT_MIGRATED_KEY, '1');
        } catch {
          // Ignore storage errors
        }
      }
      setSettings(next);
      void runCloudSync((uid) => syncUserSettingsToCloud(uid, next));
    },
    [runCloudSync]
  );

  const handleSaveProfile = useCallback(
    (next: WellnessProfile) => {
      const updated = { ...next, ownerId: user?.uid ?? 'local-device' };
      setWellnessProfile(updated);
      void runCloudSync((uid) =>
        syncWellnessProfileToCloud(uid, updated, latestStateRef.current.settings)
      );
    },
    [user?.uid, runCloudSync]
  );

  const handleImportAppleHealth = useCallback(
    (summary: AppleHealthImportSummary) => {
      const ownerId = user?.uid ?? 'local-device';
      const nextSnapshots: Record<string, DailySnapshot> = { ...snapshots };

      for (const [dateKey, day] of Object.entries(summary.dailyMetricsByDate)) {
        const existing = nextSnapshots[dateKey];
        if (!existing) continue;
        const avgHr =
          day.heartRates.length > 0
            ? Math.round(
                day.heartRates.reduce((acc, v) => acc + v, 0) / day.heartRates.length
              )
            : existing.avgHeartRate;
        const steps = day.steps > 0 ? day.steps : existing.totalSteps;
        const distanceKm =
          day.distanceKm > 0
            ? day.distanceKm
            : Math.round(steps * 0.00076 * 100) / 100;
        const caloriesKcal =
          day.caloriesKcal > 0
            ? day.caloriesKcal
            : Math.round(steps * 0.042);
        nextSnapshots[dateKey] = {
          ...existing,
          totalSteps: steps,
          distanceKm,
          activeMinutes: Math.max(existing.activeMinutes, Math.round(steps / 115)),
          caloriesKcal,
          avgHeartRate: avgHr,
          restingHeartRate: summary.restingHeartRate ?? existing.restingHeartRate,
        };
      }

      // If exported dates fall outside our 7-day window, apply the most recent exported day to selectedDate
      const matchedExisting = Object.keys(summary.dailyMetricsByDate).some((k) =>
        Boolean(snapshots[k])
      );
      if (!matchedExisting && nextSnapshots[selectedDate]) {
        const importedDates = Object.keys(summary.dailyMetricsByDate).sort();
        const latestKey = importedDates[importedDates.length - 1];
        const day = latestKey ? summary.dailyMetricsByDate[latestKey] : undefined;
        if (day) {
          const cur = nextSnapshots[selectedDate];
          const steps = day.steps > 0 ? day.steps : cur.totalSteps;
          const avgHr =
            day.heartRates.length > 0
              ? Math.round(
                  day.heartRates.reduce((acc, v) => acc + v, 0) / day.heartRates.length
                )
              : cur.avgHeartRate;
          nextSnapshots[selectedDate] = {
            ...cur,
            totalSteps: steps,
            distanceKm:
              day.distanceKm > 0
                ? day.distanceKm
                : Math.round(steps * 0.00076 * 100) / 100,
            activeMinutes: Math.round(steps / 115),
            caloriesKcal:
              day.caloriesKcal > 0
                ? day.caloriesKcal
                : Math.round(steps * 0.042),
            avgHeartRate: avgHr,
            restingHeartRate:
              summary.restingHeartRate ?? cur.restingHeartRate,
          };
        }
      }

      setSnapshots(nextSnapshots);
      const changedDateKeys = Object.keys(nextSnapshots).filter((dk) => {
        const prev = snapshots[dk];
        const next = nextSnapshots[dk];
        return next && (!prev || prev.totalSteps !== next.totalSteps);
      });
      if (changedDateKeys.length > 0) {
        applySnapshotSyncMeta((prev) => {
          let updated = prev;
          for (const dk of changedDateKeys) {
            updated = recordLocalSnapshotMutation({
              prevMeta: updated,
              dateKey: dk,
              prevSnap: snapshots[dk],
              nextSnap: nextSnapshots[dk],
              changeKind: 'authoritative',
            });
          }
          return updated;
        });
      }

      let nextProfileToSync = wellnessProfile;
      if (summary.latestWeightKg || summary.latestHeightCm) {
        nextProfileToSync = {
          ...wellnessProfile,
          ownerId,
          weightKg: summary.latestWeightKg ?? wellnessProfile.weightKg,
          heightCm: summary.latestHeightCm ?? wellnessProfile.heightCm,
        };
        setWellnessProfile(nextProfileToSync);
      }

      if (user && user.emailVerified) {
        for (const dk of changedDateKeys) {
          void flushSnapshotToCloud(user.uid, dk, nextSnapshots[dk]);
        }
        void runCloudSync((uid) =>
          syncAllToCloud(
            uid,
            { ...settings, uid },
            trackedApps,
            nextSnapshots,
            appUsagesByDate,
            { ...nextProfileToSync, ownerId: uid },
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            { skipSnapshotOverwrite: true }
          )
        );
      }
    },
    [
      appUsagesByDate,
      selectedDate,
      settings,
      snapshots,
      trackedApps,
      user,
      wellnessProfile,
      runCloudSync,
      applySnapshotSyncMeta,
      flushSnapshotToCloud,
    ]
  );

  const handleAddCalorieLog = useCallback(
    (entry: Omit<CalorieLog, 'logId' | 'ownerId'>) => {
      const nowMs = Date.now();
      const newLog: CalorieLog = {
        ...entry,
        logId: `cal_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local-device',
      };
      const nextLogs = dedupeCalorieLogs([newLog, ...latestStateRef.current.calorieLogs]);
      setCalorieLogs(nextLogs);
      applyStage12SyncMeta(
        (prev) => recordPendingStage12Upsert(prev, 'calorie', newLog.logId, nowMs),
        { calorieLogs: nextLogs }
      );
      setCalorieSyncStates((prev) => ({
        ...prev,
        [newLog.logId]: {
          state: 'pending',
          error: !user
            ? 'Sign in to sync across devices.'
            : !user.emailVerified
            ? 'Verify your email to sync updates to the cloud.'
            : !isOnline
            ? 'Offline — saved locally until connection returns.'
            : undefined,
        },
      }));
      if (!isOnline) return;
      void runCloudSync((uid) =>
        syncCalorieLogToCloud(uid, newLog, latestStateRef.current.settings)
      ).then((ok) => {
        if (ok) {
          applyStage12SyncMeta((prev) =>
            prev.calorieLogUpdatedAtMs[newLog.logId] === nowMs
              ? clearPendingStage12Id(prev, 'calorie', newLog.logId)
              : prev
          );
          setCalorieSyncStates((prev) => ({
            ...prev,
            [newLog.logId]: { state: 'synced' },
          }));
        }
      });
    },
    [user, isOnline, runCloudSync, applyStage12SyncMeta]
  );

  const syncCalorieEditWithHonestStatus = useCallback(
    (normalized: CalorieLog) => {
      const logId = normalized.logId;
      const nowMs = Date.now();
      const seq = (calorieEditSeqRef.current.get(logId) ?? 0) + 1;
      calorieEditSeqRef.current.set(logId, seq);

      if (!isValidCalorieLogId(logId)) {
        setCalorieSyncStates((prev) => ({
          ...prev,
          [logId]: {
            state: 'failed',
            error:
              'Cannot sync this record because its ID format is invalid. Delete and re-log it to sync safely.',
          },
        }));
        return;
      }

      const updatedLogs = dedupeCalorieLogs(
        latestStateRef.current.calorieLogs.map((l) =>
          l.logId === logId ? normalized : l
        )
      );
      applyStage12SyncMeta(
        (prev) => recordPendingStage12Upsert(prev, 'calorie', logId, nowMs),
        { calorieLogs: updatedLogs }
      );

      if (!user || !user.emailVerified || !isOnline) {
        setCalorieSyncStates((prev) => ({
          ...prev,
          [logId]: {
            state: 'pending',
            error: !user
              ? 'Sign in to sync across devices.'
              : !user.emailVerified
              ? 'Verify your email to sync updates to the cloud.'
              : 'Offline — saved locally until connection returns.',
          },
        }));
        return;
      }

      setCalorieSyncStates((prev) => ({
        ...prev,
        [logId]: { state: 'pending' },
      }));

      void (async () => {
        try {
          const tokenRes = await user.getIdTokenResult().catch(() => null);
          if (!tokenRes || tokenRes.claims.email_verified !== true) {
            await user.getIdToken(true).catch(() => {});
          }
          if (calorieEditSeqRef.current.get(logId) !== seq) return;
          await syncCalorieLogToCloud(
            user.uid,
            { ...normalized, ownerId: user.uid },
            latestStateRef.current.settings
          );
          if (calorieEditSeqRef.current.get(logId) !== seq) return;
          applyStage12SyncMeta((prev) =>
            prev.calorieLogUpdatedAtMs[logId] === nowMs
              ? clearPendingStage12Id(prev, 'calorie', logId)
              : prev
          );
          setSyncStatus((s) => ({
            ...s,
            lastSyncedAt: stampSyncTime(),
            error: null,
          }));
          setCalorieSyncStates((prev) => ({
            ...prev,
            [logId]: { state: 'synced' },
          }));
        } catch (err) {
          if (calorieEditSeqRef.current.get(logId) !== seq) return;
          const message = formatFriendlySyncError(
            err,
            'Unable to save update to cloud database.'
          );
          setSyncStatus((s) => ({ ...s, error: message }));
          setCalorieSyncStates((prev) => ({
            ...prev,
            [logId]: { state: 'failed', error: message },
          }));
        }
      })();
    },
    [user, isOnline, applyStage12SyncMeta]
  );

  const handleUpdateCalorieLog = useCallback(
    (updated: CalorieLog) => {
      const normalized: CalorieLog = {
        ...updated,
        ownerId: user?.uid ?? updated.ownerId ?? 'local-device',
      };
      setCalorieLogs((prev) =>
        dedupeCalorieLogs(
          prev.map((l) => (l.logId === normalized.logId ? normalized : l))
        )
      );
      syncCalorieEditWithHonestStatus(normalized);
    },
    [user?.uid, syncCalorieEditWithHonestStatus]
  );

  const handleRetryCalorieLogSync = useCallback(
    (logId: string) => {
      const latest = latestStateRef.current.calorieLogs.find(
        (l) => l.logId === logId
      );
      if (!latest) return;
      const normalized: CalorieLog = {
        ...latest,
        ownerId: user?.uid ?? latest.ownerId ?? 'local-device',
      };
      syncCalorieEditWithHonestStatus(normalized);
    },
    [user?.uid, syncCalorieEditWithHonestStatus]
  );

  const handleDeleteCalorieLog = useCallback(
    (logId: string) => {
      suppressCalorieDeleteNotifUntilRef.current = Date.now() + 2500;
      calorieEditSeqRef.current.delete(logId);
      setCalorieSyncStates((prev) => {
        if (!(logId in prev)) return prev;
        const next = { ...prev };
        delete next[logId];
        return next;
      });
      const remaining = latestStateRef.current.calorieLogs.filter(
        (l) => l.logId !== logId
      );
      setCalorieLogs(remaining);
      applyStage12SyncMeta(
        (prev) => recordPendingStage12Delete(prev, 'calorie', logId, Boolean(user)),
        { calorieLogs: remaining }
      );
      if (!isOnline) return;
      void runCloudSync((uid) => deleteCalorieLogFromCloud(uid, logId)).then(
        (ok) => {
          if (ok) {
            applyStage12SyncMeta((prev) =>
              clearPendingStage12Id(prev, 'calorie', logId)
            );
          }
        }
      );
    },
    [user, isOnline, runCloudSync, applyStage12SyncMeta]
  );

  const syncSleepEditWithHonestStatus = useCallback(
    (
      normalized: SleepLog,
      opts?: { nowMs?: number; updatedLogs?: SleepLog[] }
    ) => {
      const sleepId = normalized.sleepId;
      const nowMs = opts?.nowMs ?? Date.now();
      const seq = (sleepEditSeqRef.current.get(sleepId) ?? 0) + 1;
      sleepEditSeqRef.current.set(sleepId, seq);

      if (!isValidSleepLogId(sleepId)) {
        setSleepSyncStates((prev) => ({
          ...prev,
          [sleepId]: {
            state: 'failed',
            error:
              'Cannot sync this sleep record because its ID format is invalid. Delete and re-log it to sync safely.',
          },
        }));
        return;
      }

      const updatedLogs =
        opts?.updatedLogs ??
        dedupeSleepLogs(
          latestStateRef.current.sleepLogs.map((l) =>
            l.sleepId === sleepId ? normalized : l
          )
        );
      applyStage12SyncMeta(
        (prev) => recordPendingStage12Upsert(prev, 'sleep', sleepId, nowMs),
        { sleepLogs: updatedLogs }
      );

      if (!user || !user.emailVerified || !isOnline) {
        setSleepSyncStates((prev) => ({
          ...prev,
          [sleepId]: {
            state: 'pending',
            error: !user
              ? 'Sign in to sync across devices.'
              : !user.emailVerified
              ? 'Verify your email to sync updates to the cloud.'
              : 'Offline — saved locally until connection returns.',
          },
        }));
        return;
      }

      setSleepSyncStates((prev) => ({
        ...prev,
        [sleepId]: { state: 'pending' },
      }));

      void (async () => {
        try {
          const tokenRes = await user.getIdTokenResult().catch(() => null);
          if (!tokenRes || tokenRes.claims.email_verified !== true) {
            await user.getIdToken(true).catch(() => {});
          }
          if (sleepEditSeqRef.current.get(sleepId) !== seq) return;
          await syncSleepLogToCloud(
            user.uid,
            { ...normalized, ownerId: user.uid },
            latestStateRef.current.settings
          );
          if (sleepEditSeqRef.current.get(sleepId) !== seq) return;
          applyStage12SyncMeta((prev) =>
            prev.sleepLogUpdatedAtMs[sleepId] === nowMs
              ? clearPendingStage12Id(prev, 'sleep', sleepId)
              : prev
          );
          setSyncStatus((s) => ({
            ...s,
            lastSyncedAt: stampSyncTime(),
            error: null,
          }));
          setSleepSyncStates((prev) => ({
            ...prev,
            [sleepId]: { state: 'synced' },
          }));
        } catch (err) {
          if (sleepEditSeqRef.current.get(sleepId) !== seq) return;
          const message = formatFriendlySyncError(
            err,
            'Unable to save sleep update to cloud database.'
          );
          setSyncStatus((s) => ({ ...s, error: message }));
          setSleepSyncStates((prev) => ({
            ...prev,
            [sleepId]: { state: 'failed', error: message },
          }));
        }
      })();
    },
    [user, isOnline, applyStage12SyncMeta]
  );

  const handleAddSleepLog = useCallback(
    (
      entry: Omit<SleepLog, 'sleepId' | 'ownerId'>
    ): { ok: true } | { ok: false; error: string } => {
      const nowMs = Date.now();
      const newLog: SleepLog = {
        ...entry,
        sleepId: `slp_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local-device',
      };
      const check = validateSleepLog(newLog);
      if (!check.valid) {
        return {
          ok: false,
          error: check.errors[0] ?? 'Please check the sleep details and try again.',
        };
      }
      const nextLogs = dedupeSleepLogs([newLog, ...latestStateRef.current.sleepLogs]);
      setSleepLogs(nextLogs);
      syncSleepEditWithHonestStatus(newLog, { nowMs, updatedLogs: nextLogs });
      return { ok: true };
    },
    [user?.uid, syncSleepEditWithHonestStatus]
  );

  const handleUpdateSleepLog = useCallback(
    (updated: SleepLog): { ok: true } | { ok: false; error: string } => {
      const normalized: SleepLog = {
        ...updated,
        ownerId: user?.uid ?? updated.ownerId ?? 'local-device',
      };
      const check = validateSleepLog(normalized);
      if (!check.valid) {
        return {
          ok: false,
          error: check.errors[0] ?? 'Please check the sleep details and try again.',
        };
      }
      const nextLogs = dedupeSleepLogs(
        latestStateRef.current.sleepLogs.map((l) =>
          l.sleepId === normalized.sleepId ? normalized : l
        )
      );
      setSleepLogs(nextLogs);
      syncSleepEditWithHonestStatus(normalized, { updatedLogs: nextLogs });
      return { ok: true };
    },
    [user?.uid, syncSleepEditWithHonestStatus]
  );

  const handleRetrySleepLogSync = useCallback(
    (sleepId: string) => {
      const latest = latestStateRef.current.sleepLogs.find(
        (l) => l.sleepId === sleepId
      );
      if (!latest) return;
      const normalized: SleepLog = {
        ...latest,
        ownerId: user?.uid ?? latest.ownerId ?? 'local-device',
      };
      syncSleepEditWithHonestStatus(normalized);
    },
    [user?.uid, syncSleepEditWithHonestStatus]
  );

  const handleDeleteSleepLog = useCallback(
    async (sleepId: string): Promise<SleepDeleteResult> => {
      sleepEditSeqRef.current.delete(sleepId);
      setSleepSyncStates((prev) => {
        if (!(sleepId in prev)) return prev;
        const next = { ...prev };
        delete next[sleepId];
        return next;
      });
      const remaining = latestStateRef.current.sleepLogs.filter(
        (l) => l.sleepId !== sleepId
      );
      setSleepLogs(remaining);
      applyStage12SyncMeta(
        (prev) => recordPendingStage12Delete(prev, 'sleep', sleepId, Boolean(user)),
        { sleepLogs: remaining }
      );
      if (!user) {
        return {
          status: 'pending',
          message:
            'Sleep record deleted on this device. Sign in to sync across devices.',
        };
      }
      if (!user.emailVerified) {
        return {
          status: 'pending',
          message:
            'Sleep record deleted on this device. Verify your email to sync this deletion.',
        };
      }
      if (!isOnline) {
        return {
          status: 'pending',
          message:
            'Deleted on this device while offline. Cloud deletion is pending reconnection.',
        };
      }
      try {
        const tokenRes = await user.getIdTokenResult().catch(() => null);
        if (!tokenRes || tokenRes.claims.email_verified !== true) {
          await user.getIdToken(true).catch(() => {});
        }
        await deleteSleepLogFromCloud(user.uid, sleepId);
        applyStage12SyncMeta((prev) =>
          clearPendingStage12Id(prev, 'sleep', sleepId)
        );
        setSyncStatus((s) => ({
          ...s,
          lastSyncedAt: stampSyncTime(),
          error: null,
        }));
        return {
          status: 'deleted_cloud',
          message: 'Sleep record deleted from this device and the cloud.',
        };
      } catch (err) {
        const message = formatFriendlySyncError(
          err,
          'Deleted locally, but cloud deletion failed. It will retry when you reconnect or sync.'
        );
        setSyncStatus((s) => ({ ...s, error: message }));
        return {
          status: 'failed',
          message,
        };
      }
    },
    [user, isOnline, applyStage12SyncMeta]
  );

  const handleAddWaterLog = useCallback(
    async (entry: Omit<WaterLog, 'logId' | 'ownerId'>): Promise<QuickWaterResult> => {
      const newLog: WaterLog = {
        ...entry,
        logId: `wat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local-device',
      };
      setWaterLogs((prev) => [newLog, ...prev]);

      const category = entry.fluidCategory ?? inferFluidCategory(entry.drinkLabel);
      const volumeLabel = formatFluidVolumeDisplay(
        entry.amountMl,
        getPreferredFluidVolumeUnit({
          category,
          drinkLabel: entry.drinkLabel,
          alcoholAbvPct: entry.alcoholAbvPct,
        })
      );

      if (!user) {
        return {
          status: 'saved_local',
          message: `Saved ${volumeLabel} locally — sign in to sync across devices.`,
        };
      }
      if (!user.emailVerified) {
        return {
          status: 'pending',
          message: `Saved ${volumeLabel} locally — verify your email to sync.`,
        };
      }
      if (!isOnline) {
        return {
          status: 'pending',
          message: `Saved ${volumeLabel} locally — offline, sync pending.`,
        };
      }

      const synced = await runCloudSync((uid) =>
        syncWaterLogToCloud(uid, newLog, latestStateRef.current.settings)
      );
      return synced
        ? {
            status: 'synced',
            message: `Added ${volumeLabel} — saved and synced.`,
          }
        : {
            status: 'failed',
            message: `Saved ${volumeLabel} locally — sync failed. Check Cloud & Plus.`,
          };
    },
    [user, isOnline, runCloudSync]
  );

  const handleUpdateWaterLog = useCallback(
    (updated: WaterLog) => {
      const normalized: WaterLog = {
        ...updated,
        ownerId: user?.uid ?? updated.ownerId ?? 'local-device',
        fluidCategory: inferFluidCategory(updated.drinkLabel, updated.fluidCategory),
      };
      setWaterLogs((prev) =>
        prev.map((w) => (w.logId === normalized.logId ? normalized : w))
      );
      void runCloudSync((uid) =>
        syncWaterLogToCloud(uid, { ...normalized, ownerId: uid }, latestStateRef.current.settings)
      );
    },
    [user?.uid, runCloudSync]
  );

  const handleDeleteWaterLog = useCallback(
    (logId: string) => {
      setWaterLogs((prev) => prev.filter((w) => w.logId !== logId));
      void runCloudSync((uid) => deleteWaterLogFromCloud(uid, logId));
    },
    [runCloudSync]
  );

  const handleSaveMealTimetableEntry = useCallback(
    async (entry: MealTimetableEntry): Promise<MealTimetableActionResult> => {
      if (!user) {
        setMealTimetable((prev) =>
          upsertMealTimetableEntry(prev, { ...entry, ownerId: 'local-device' })
        );
        return {
          ok: true,
          message: 'Added for this session — sign in to save and sync your meal timetable.',
        };
      }
      if (!user.emailVerified) {
        setMealTimetable((prev) =>
          upsertMealTimetableEntry(prev, { ...entry, ownerId: user.uid })
        );
        return {
          ok: true,
          message: 'Added for this session — verify your email to sync across devices.',
        };
      }
      if (!isOnline) {
        return {
          ok: false,
          message: 'You appear to be offline. Reconnect to save your meal timetable to the cloud.',
        };
      }

      const previous = mealTimetable;
      const optimistic: MealTimetableEntry = { ...entry, ownerId: user.uid };
      setMealTimetable((prev) => upsertMealTimetableEntry(prev, optimistic));
      const synced = await runCloudSync(async (uid) => {
        await syncMealTimetableEntryToCloud(uid, optimistic, latestStateRef.current.settings);
      });
      if (!synced) {
        setMealTimetable(previous);
        return {
          ok: false,
          message:
            'Could not save to cloud yet. Check your connection or deploy the updated Firestore rules.',
        };
      }
      return {
        ok: true,
        message: optimistic.reminderEnabled
          ? `Saved · reminder on for ${MEAL_DAY_FULL_LABELS[optimistic.dayOfWeek]} at ${optimistic.timeHHMM}.`
          : 'Saved to your cloud meal timetable.',
      };
    },
    [user, isOnline, mealTimetable, runCloudSync]
  );

  const handleDeleteMealTimetableEntry = useCallback(
    async (entryId: string): Promise<MealTimetableActionResult> => {
      if (!user || !user.emailVerified) {
        setMealTimetable((prev) => removeMealTimetableEntry(prev, entryId));
        return { ok: true, message: 'Removed from session timetable.' };
      }
      if (!isOnline) {
        return {
          ok: false,
          message: 'You appear to be offline. Reconnect to delete this meal from the cloud.',
        };
      }

      const previous = mealTimetable;
      setMealTimetable((prev) => removeMealTimetableEntry(prev, entryId));
      const synced = await runCloudSync((uid) =>
        deleteMealTimetableEntryFromCloud(uid, entryId)
      );
      if (!synced) {
        setMealTimetable(previous);
        return {
          ok: false,
          message: 'Could not delete from cloud. Please try again.',
        };
      }
      return { ok: true, message: 'Meal removed from your timetable.' };
    },
    [user, isOnline, mealTimetable, runCloudSync]
  );

  const handleApplyMealTimetablePlan = useCallback(
    async (params: {
      scope: 'day' | 'week';
      dayOfWeek: number;
      entries: MealTimetableEntry[];
    }): Promise<MealTimetableActionResult> => {
      if (!user || !user.emailVerified) {
        return {
          ok: false,
          message: 'Sign in and verify your email to save your Sage timetable to the cloud.',
        };
      }
      if (!isOnline) {
        return {
          ok: false,
          message: 'You appear to be offline. Reconnect to save this timetable to the cloud.',
        };
      }

      const normalizedIncoming = params.entries.map((entry) => ({
        ...entry,
        ownerId: user.uid,
      }));
      const diff = computeTimetableReplaceDiff({
        existing: mealTimetable,
        incoming: normalizedIncoming,
        scope: params.scope,
        dayOfWeek: params.dayOfWeek,
      });

      const previous = mealTimetable;
      setMealTimetable(diff.nextEntries);
      const synced = await runCloudSync(async (uid) => {
        await syncMealTimetableChangesToCloud(
          uid,
          diff.toUpsert,
          diff.toDeleteIds,
          latestStateRef.current.settings
        );
      });
      if (!synced) {
        setMealTimetable(previous);
        return {
          ok: false,
          message:
            'Could not save the plan to cloud yet. Please retry once your connection or rules are ready.',
        };
      }

      return {
        ok: true,
        message:
          params.scope === 'week'
            ? `Saved ${diff.toUpsert.length} weekly meals with reminders to your account.`
            : `Saved ${MEAL_DAY_FULL_LABELS[params.dayOfWeek]} meal plan with reminders.`,
      };
    },
    [user, isOnline, mealTimetable, runCloudSync]
  );

  const handleUpdateWaterGoal = useCallback(
    (goalMl: number) => {
      const clampedGoal = Math.min(10000, Math.max(500, Math.round(goalMl)));
      const nextSettings: UserSettings = {
        ...latestStateRef.current.settings,
        dailyWaterGoalMl: clampedGoal,
      };
      setSettings(nextSettings);
      void runCloudSync((uid) => syncUserSettingsToCloud(uid, nextSettings));
    },
    [runCloudSync]
  );

  const handleUpdateCalorieGoalMode = useCallback(
    (nextGoal: MealGoalMode) => {
      if (latestStateRef.current.settings.calorieGoalMode === nextGoal) return;
      const nextSettings: UserSettings = {
        ...latestStateRef.current.settings,
        calorieGoalMode: nextGoal,
      };
      setSettings(nextSettings);
      void runCloudSync((uid) => syncUserSettingsToCloud(uid, nextSettings));
    },
    [runCloudSync]
  );

  const handleAddMeasurementLog = useCallback(
    (entry: Omit<MeasurementLog, 'logId' | 'ownerId'>) => {
      const created: MeasurementLog = {
        ...entry,
        logId: `meas_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local-device',
      };
      setMeasurementLogs((prev) => [created, ...prev].slice(0, 120));
      void runCloudSync((uid) =>
        syncMeasurementLogToCloud(uid, created, latestStateRef.current.settings)
      );
    },
    [user?.uid, runCloudSync]
  );

  const handleDeleteMeasurementLog = useCallback(
    (logId: string) => {
      setMeasurementLogs((prev) => prev.filter((m) => m.logId !== logId));
      void runCloudSync((uid) => deleteMeasurementLogFromCloud(uid, logId));
    },
    [runCloudSync]
  );

  const handleAddPlannerTask = useCallback(
    (task: Omit<PlannerTask, 'taskId' | 'ownerId'>) => {
      const created: PlannerTask = {
        ...task,
        taskId: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local-device',
      };
      setPlannerTasks((prev) => [...prev, created]);
      if (created.alarmEnabled) {
        void scheduleNativeTaskAlarm(
          created.taskId,
          created.title,
          created.timeHHMM,
          created.notes
        );
      }
      void runCloudSync((uid) =>
        syncPlannerTaskToCloud(uid, created, latestStateRef.current.settings)
      );
    },
    [user?.uid, runCloudSync]
  );

  const handleToggleTaskComplete = useCallback(
    (taskId: string) => {
      const target = latestStateRef.current.plannerTasks.find(
        (t) => t.taskId === taskId
      );
      setPlannerTasks((prev) =>
        prev.map((t) =>
          t.taskId === taskId ? { ...t, completed: !t.completed } : t
        )
      );
      if (target) {
        const taskToSync: PlannerTask = { ...target, completed: !target.completed };
        void runCloudSync((uid) =>
          syncPlannerTaskToCloud(uid, taskToSync, latestStateRef.current.settings)
        );
      }
    },
    [runCloudSync]
  );

  const handleToggleTaskAlarm = useCallback(
    (taskId: string) => {
      const target = latestStateRef.current.plannerTasks.find(
        (t) => t.taskId === taskId
      );
      setPlannerTasks((prev) =>
        prev.map((t) =>
          t.taskId === taskId ? { ...t, alarmEnabled: !t.alarmEnabled } : t
        )
      );
      if (target) {
        const taskToSync: PlannerTask = {
          ...target,
          alarmEnabled: !target.alarmEnabled,
        };
        if (taskToSync.alarmEnabled) {
          void scheduleNativeTaskAlarm(
            taskToSync.taskId,
            taskToSync.title,
            taskToSync.timeHHMM,
            taskToSync.notes
          );
        } else {
          void cancelNativeTaskAlarm(taskToSync.taskId);
        }
        void runCloudSync((uid) =>
          syncPlannerTaskToCloud(uid, taskToSync, latestStateRef.current.settings)
        );
      }
    },
    [runCloudSync]
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      setPlannerTasks((prev) => prev.filter((t) => t.taskId !== taskId));
      void cancelNativeTaskAlarm(taskId);
      void runCloudSync((uid) => deletePlannerTaskFromCloud(uid, taskId));
    },
    [runCloudSync]
  );

  const handleAddLongTermGoal = useCallback(
    (goal: Omit<LongTermGoal, 'goalId' | 'ownerId' | 'lastRemindedWeek'>) => {
      const created: LongTermGoal = {
        ...goal,
        goalId: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local-device',
        lastRemindedWeek: '',
      };
      setLongTermGoals((prev) => [created, ...prev]);
      void runCloudSync((uid) =>
        syncLongTermGoalToCloud(uid, created, latestStateRef.current.settings)
      );
    },
    [user?.uid, runCloudSync]
  );

  const handleUpdateLongTermGoal = useCallback(
    (goalId: string, patch: Partial<LongTermGoal>) => {
      const target = latestStateRef.current.longTermGoals.find(
        (g) => g.goalId === goalId
      );
      setLongTermGoals((prev) =>
        prev.map((g) => (g.goalId === goalId ? { ...g, ...patch } : g))
      );
      if (target) {
        const goalToSync: LongTermGoal = { ...target, ...patch };
        void runCloudSync((uid) =>
          syncLongTermGoalToCloud(uid, goalToSync, latestStateRef.current.settings)
        );
      }
    },
    [runCloudSync]
  );

  const handleDeleteLongTermGoal = useCallback(
    (goalId: string) => {
      setLongTermGoals((prev) => prev.filter((g) => g.goalId !== goalId));
      void runCloudSync((uid) => deleteLongTermGoalFromCloud(uid, goalId));
    },
    [runCloudSync]
  );

  const handleSnoozeAlarm = useCallback(
    (notifId: string, taskId?: string) => {
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      if (!taskId) return;
      const snoozeTime = new Date(Date.now() + 5 * 60000);
      const nextHHMM = `${String(snoozeTime.getHours()).padStart(2, '0')}:${String(
        snoozeTime.getMinutes()
      ).padStart(2, '0')}`;
      const target = latestStateRef.current.plannerTasks.find(
        (t) => t.taskId === taskId
      );
      setPlannerTasks((prev) =>
        prev.map((t) =>
          t.taskId === taskId ? { ...t, timeHHMM: nextHHMM, alarmEnabled: true } : t
        )
      );
      if (target) {
        const taskToSync: PlannerTask = {
          ...target,
          timeHHMM: nextHHMM,
          alarmEnabled: true,
        };
        void scheduleNativeTaskAlarm(
          taskToSync.taskId,
          taskToSync.title,
          taskToSync.timeHHMM,
          taskToSync.notes
        );
        void runCloudSync((uid) =>
          syncPlannerTaskToCloud(uid, taskToSync, latestStateRef.current.settings)
        );
      }
    },
    [runCloudSync]
  );

  const handleResetRestTimer = useCallback((notifId?: string) => {
    setContinuousScreenMinutes(0);
    restNotifiedRef.current = false;
    if (notifId) {
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    } else {
      setNotifications((prev) => prev.filter((n) => n.kind !== 'rest'));
    }
  }, []);

  const handleSimulateTwelveHourScreen = useCallback(() => {
    restNotifiedRef.current = false;
    setContinuousScreenMinutes(725);
  }, []);

  const handleRequestNotifications = useCallback(async () => {
    if (isNativeMobile()) {
      const granted = await requestNativeNotificationPermission();
      setNotifPermission(granted ? 'granted' : 'denied');
      setPhonePermissions(await getPhonePermissionStatus(user?.uid));
      return;
    }
    const result = await requestBrowserNotificationPermission();
    setNotifPermission(result);
    setPhonePermissions(await getPhonePermissionStatus(user?.uid));
  }, [user?.uid]);

  const applyGpsWeatherCoordinates = useCallback(
    async (
      latitude: number,
      longitude: number,
      options: { clearPreview?: boolean; refreshSameLocation?: boolean } = {}
    ) => {
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        if (options.refreshSameLocation) setWeatherLoading(false);
        return;
      }
      const seq = ++gpsWeatherResolveSeqRef.current;
      const roundedLat = Math.round(latitude * 1000) / 1000;
      const roundedLon = Math.round(longitude * 1000) / 1000;
      const resolvedCity = await reverseGeocodeWeatherCity(roundedLat, roundedLon);
      if (seq !== gpsWeatherResolveSeqRef.current) return;

      const currentProfile = latestStateRef.current.wellnessProfile;
      let fallbackCity = '';
      if (
        isSpecificWeatherCityLabel(currentProfile.lockedWeatherCity) &&
        typeof currentProfile.lockedWeatherLat === 'number' &&
        typeof currentProfile.lockedWeatherLon === 'number' &&
        calculateWeatherDistanceKm(
          roundedLat,
          roundedLon,
          currentProfile.lockedWeatherLat,
          currentProfile.lockedWeatherLon
        ) < 25
      ) {
        fallbackCity = currentProfile.lockedWeatherCity as string;
      } else if (
        isSpecificWeatherCityLabel(currentProfile.weatherCity) &&
        calculateWeatherDistanceKm(
          roundedLat,
          roundedLon,
          currentProfile.weatherLat,
          currentProfile.weatherLon
        ) < 25
      ) {
        fallbackCity = currentProfile.weatherCity;
      }
      const resolvedOrNearbyCity = resolvedCity || fallbackCity;

      if (!resolvedOrNearbyCity) {
        if (options.refreshSameLocation) {
          void loadWeather(roundedLat, roundedLon, '', false);
        }
        return;
      }
      const cityLabel = resolvedOrNearbyCity;

      const prevEffectiveLat =
        currentProfile.weatherLocationLocked &&
        typeof currentProfile.lockedWeatherLat === 'number'
          ? currentProfile.lockedWeatherLat
          : currentProfile.weatherLat;
      const prevEffectiveLon =
        currentProfile.weatherLocationLocked &&
        typeof currentProfile.lockedWeatherLon === 'number'
          ? currentProfile.lockedWeatherLon
          : currentProfile.weatherLon;
      const prevEffectiveCity = currentProfile.weatherLocationLocked
        ? currentProfile.lockedWeatherCity
        : currentProfile.weatherCity;
      const sameLocationAsActive =
        prevEffectiveLat === roundedLat &&
        prevEffectiveLon === roundedLon &&
        prevEffectiveCity === cityLabel;

      const nextProfile: WellnessProfile = {
        ...currentProfile,
        weatherCity: cityLabel,
        weatherLat: roundedLat,
        weatherLon: roundedLon,
        lockedWeatherCity: cityLabel,
        lockedWeatherLat: roundedLat,
        lockedWeatherLon: roundedLon,
        weatherLocationLocked: true,
      };
      latestStateRef.current = {
        ...latestStateRef.current,
        wellnessProfile: nextProfile,
      };
      if (options.clearPreview) {
        setPreviewWeatherLocation(null);
      }
      handleSaveProfile(nextProfile);
      lastAutoGpsWeatherSyncRef.current = {
        lat: roundedLat,
        lon: roundedLon,
        atMs: Date.now(),
      };
      if (options.refreshSameLocation && sameLocationAsActive) {
        void loadWeather(roundedLat, roundedLon, cityLabel, false);
      }
    },
    [handleSaveProfile, loadWeather]
  );

  const handleUseGpsWeather = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setWeatherError('Geolocation is not supported in this browser.');
      return;
    }
    setWeatherError(null);
    setWeatherLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void applyGpsWeatherCoordinates(
          pos.coords.latitude,
          pos.coords.longitude,
          { clearPreview: true, refreshSameLocation: true }
        );
        void getPhonePermissionStatus(user?.uid).then(setPhonePermissions);
      },
      (err) => {
        setWeatherLoading(false);
        setWeatherError(
          err.code === err.PERMISSION_DENIED
            ? 'GPS permission denied for weather. Enable Location in browser settings, then tap Retry GPS Location.'
            : `Location unavailable (${err.message}). Tap Retry GPS Location or search your city below.`
        );
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 }
    );
  }, [applyGpsWeatherCoordinates]);

  // Keep exact city & weather synced while GPS tracking is active
  useEffect(() => {
    if (
      !sensorMetrics.gpsActive ||
      typeof sensorMetrics.gpsLat !== 'number' ||
      typeof sensorMetrics.gpsLon !== 'number'
    ) {
      return;
    }
    const gpsLat = sensorMetrics.gpsLat;
    const gpsLon = sensorMetrics.gpsLon;
    const curProfile = latestStateRef.current.wellnessProfile;
    const refLat =
      curProfile.weatherLocationLocked &&
      typeof curProfile.lockedWeatherLat === 'number'
        ? curProfile.lockedWeatherLat
        : curProfile.weatherLat;
    const refLon =
      curProfile.weatherLocationLocked &&
      typeof curProfile.lockedWeatherLon === 'number'
        ? curProfile.lockedWeatherLon
        : curProfile.weatherLon;
    const refCity = curProfile.weatherLocationLocked
      ? curProfile.lockedWeatherCity
      : curProfile.weatherCity;

    const movedFromProfileKm = calculateWeatherDistanceKm(
      gpsLat,
      gpsLon,
      refLat,
      refLon
    );
    const needsFirstLockOrCity =
      !curProfile.weatherLocationLocked || !isSpecificWeatherCityLabel(refCity);
    if (!needsFirstLockOrCity && movedFromProfileKm < 1.5) {
      return;
    }

    const lastSync = lastAutoGpsWeatherSyncRef.current;
    if (lastSync && !needsFirstLockOrCity) {
      const elapsedMs = Date.now() - lastSync.atMs;
      const movedSinceSyncKm = calculateWeatherDistanceKm(
        gpsLat,
        gpsLon,
        lastSync.lat,
        lastSync.lon
      );
      if (elapsedMs < 5 * 60 * 1000 && movedSinceSyncKm < 1.5) {
        return;
      }
    }

    lastAutoGpsWeatherSyncRef.current = {
      lat: gpsLat,
      lon: gpsLon,
      atMs: Date.now(),
    };
    void applyGpsWeatherCoordinates(gpsLat, gpsLon, { clearPreview: false });
  }, [
    sensorMetrics.gpsActive,
    sensorMetrics.gpsLat,
    sensorMetrics.gpsLon,
    applyGpsWeatherCoordinates,
  ]);

  // Upgrade legacy placeholders or country-only saved labels into exact "City, Country" labels automatically
  useEffect(() => {
    const needsSpecificCity =
      !isSpecificWeatherCityLabel(wellnessProfile.lockedWeatherCity) ||
      !isSpecificWeatherCityLabel(wellnessProfile.weatherCity);
    if (!needsSpecificCity) return;

    const targetLat =
      wellnessProfile.weatherLocationLocked &&
      typeof wellnessProfile.lockedWeatherLat === 'number'
        ? wellnessProfile.lockedWeatherLat
        : wellnessProfile.weatherLat;
    const targetLon =
      wellnessProfile.weatherLocationLocked &&
      typeof wellnessProfile.lockedWeatherLon === 'number'
        ? wellnessProfile.lockedWeatherLon
        : wellnessProfile.weatherLon;
    if (!Number.isFinite(targetLat) || !Number.isFinite(targetLon)) return;

    const upgradeKey = `${targetLat.toFixed(3)},${targetLon.toFixed(3)}`;
    if (upgradedPlaceholderCoordsRef.current === upgradeKey) return;
    upgradedPlaceholderCoordsRef.current = upgradeKey;

    let cancelled = false;
    void reverseGeocodeWeatherCity(targetLat, targetLon).then((resolvedCity) => {
      if (cancelled || !resolvedCity || !isSpecificWeatherCityLabel(resolvedCity)) return;
      const cur = latestStateRef.current.wellnessProfile;
      const nextProfile: WellnessProfile = {
        ...cur,
        weatherCity: !isSpecificWeatherCityLabel(cur.weatherCity)
          ? resolvedCity
          : cur.weatherCity,
        lockedWeatherCity: !isSpecificWeatherCityLabel(cur.lockedWeatherCity)
          ? resolvedCity
          : cur.lockedWeatherCity,
      };
      latestStateRef.current = {
        ...latestStateRef.current,
        wellnessProfile: nextProfile,
      };
      handleSaveProfile(nextProfile);
    });
    return () => {
      cancelled = true;
    };
  }, [
    wellnessProfile.weatherCity,
    wellnessProfile.lockedWeatherCity,
    wellnessProfile.weatherLat,
    wellnessProfile.weatherLon,
    wellnessProfile.lockedWeatherLat,
    wellnessProfile.lockedWeatherLon,
    wellnessProfile.weatherLocationLocked,
    handleSaveProfile,
  ]);

  // When location permission is already granted on startup, detect the current city & weather automatically
  useEffect(() => {
    if (!authReady) return;
    if (user && cloudHydratedUid !== user.uid) return;
    const sessionKey = `${user?.uid ?? 'local'}`;
    if (bootLocationCheckedForKeyRef.current === sessionKey) return;
    bootLocationCheckedForKeyRef.current = sessionKey;

    if (!('geolocation' in navigator)) return;
    let cancelled = false;

    const refreshCurrentCityIfGranted = async () => {
      let granted = phonePermissions?.location === 'granted';
      if (!granted && navigator.permissions?.query) {
        try {
          const perm = await navigator.permissions.query({ name: 'geolocation' });
          granted = perm.state === 'granted';
        } catch {
          granted = false;
        }
      }
      if (!granted || cancelled) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          void applyGpsWeatherCoordinates(
            pos.coords.latitude,
            pos.coords.longitude,
            { clearPreview: false }
          );
        },
        () => {
          // Silent fallback if browser cannot immediately acquire GPS on boot
        },
        { enableHighAccuracy: false, maximumAge: 120000, timeout: 8000 }
      );
    };

    void refreshCurrentCityIfGranted();
    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    user,
    cloudHydratedUid,
    phonePermissions?.location,
    applyGpsWeatherCoordinates,
  ]);

  const handleUpdateAppLimits = useCallback(
    (appId: string, dailyTimeLimitMin: number, dailyDataCapMb: number) => {
      const target = latestStateRef.current.trackedApps.find(
        (app) => app.appId === appId
      );
      setTrackedApps((prev) =>
        prev.map((app) =>
          app.appId === appId
            ? { ...app, dailyTimeLimitMin, dailyDataCapMb }
            : app
        )
      );

      const curSnap = snapshots[selectedDate];
      if (target && curSnap) {
        const cfgToSync: TrackedAppConfig = {
          ...target,
          dailyTimeLimitMin,
          dailyDataCapMb,
        };
        void runCloudSync(async (uid) => {
          await syncDailyUpdateToCloud(
            uid,
            curSnap,
            undefined,
            cfgToSync,
            latestStateRef.current.settings,
            { localMeta: snapshotMetaRef.current[selectedDate] }
          );
        });
      }
    },
    [snapshots, selectedDate, runCloudSync]
  );

  const handleLogAppSession = useCallback(
    (payload: {
      appId: string;
      name: string;
      packageName: string;
      category: AppCategory;
      minutes: number;
      foregroundMb: number;
      backgroundMb: number;
      wifiMb: number;
      hour: number;
    }) => {
      const ownerId = user?.uid ?? 'local-device';
      const existingTracked = latestStateRef.current.trackedApps.find(
        (a) => a.appId === payload.appId
      );
      const createdCfg: TrackedAppConfig | undefined = existingTracked
        ? undefined
        : {
            appId: payload.appId,
            ownerId,
            name: payload.name,
            packageName: payload.packageName,
            category: payload.category,
            dailyTimeLimitMin: 0,
            dailyDataCapMb: 0,
            accentColor: '#38BDF8',
          };

      if (createdCfg) {
        setTrackedApps((prev) =>
          prev.some((a) => a.appId === payload.appId) ? prev : [...prev, createdCfg]
        );
      }

      const currentApps = appUsagesByDate[selectedDate] ?? [];
      const existingApp = currentApps.find((a) => a.appId === payload.appId);

      let nextApps: AppDailyUsage[];
      if (existingApp) {
        nextApps = currentApps.map((a) => {
          if (a.appId !== payload.appId) return a;
          const nextHourlyMin = [...a.hourlyMinutes];
          const nextHourlyMb = [...a.hourlyDataMb];
          nextHourlyMin[payload.hour] =
            (nextHourlyMin[payload.hour] ?? 0) + payload.minutes;
          nextHourlyMb[payload.hour] =
            (nextHourlyMb[payload.hour] ?? 0) +
            payload.foregroundMb +
            payload.backgroundMb;
          return {
            ...a,
            screenMinutes: Math.min(1440, a.screenMinutes + payload.minutes),
            foregroundDataMb: a.foregroundDataMb + payload.foregroundMb,
            backgroundDataMb: a.backgroundDataMb + payload.backgroundMb,
            wifiDataMb: a.wifiDataMb + payload.wifiMb,
            launches: a.launches + 1,
            hourlyMinutes: nextHourlyMin,
            hourlyDataMb: nextHourlyMb,
          };
        });
      } else {
        const hourlyMinutes = new Array<number>(24).fill(0);
        const hourlyDataMb = new Array<number>(24).fill(0);
        hourlyMinutes[payload.hour] = payload.minutes;
        hourlyDataMb[payload.hour] = payload.foregroundMb + payload.backgroundMb;
        nextApps = [
          ...currentApps,
          {
            appId: payload.appId,
            dateKey: selectedDate,
            ownerId,
            name: payload.name,
            category: payload.category,
            screenMinutes: payload.minutes,
            foregroundDataMb: payload.foregroundMb,
            backgroundDataMb: payload.backgroundMb,
            wifiDataMb: payload.wifiMb,
            launches: 1,
            hourlyMinutes,
            hourlyDataMb,
          },
        ];
      }

      const curSnap =
        snapshots[selectedDate] ?? createEmptyDailySnapshot(selectedDate, ownerId);
      const nextSnap = recalculateSnapshotFromApps(curSnap, nextApps);

      setAppUsagesByDate((prev) => ({ ...prev, [selectedDate]: nextApps }));
      setSnapshots((prev) => ({ ...prev, [selectedDate]: nextSnap }));
      applySnapshotSyncMeta((prev) =>
        recordLocalSnapshotMutation({
          prevMeta: prev,
          dateKey: selectedDate,
          prevSnap: curSnap,
          nextSnap,
          changeKind: 'non_step_update',
        })
      );

      const changedApp = nextApps.filter((a) => a.appId === payload.appId);
      const targetDateKey = selectedDate;
      const metaBeforeWrite = snapshotMetaRef.current[targetDateKey];
      const preWriteLocalMs = metaBeforeWrite?.updatedAtMs ?? 0;
      void runCloudSync(async (uid) => {
        const res = await syncDailyUpdateToCloud(
          uid,
          nextSnap,
          changedApp,
          createdCfg,
          latestStateRef.current.settings,
          { localMeta: metaBeforeWrite }
        );
        if (res.status === 'skipped_zero') return;
        if (
          (res.status === 'conflict_cloud_kept' || res.status === 'rebased_written') &&
          (snapshotMetaRef.current[targetDateKey]?.updatedAtMs ?? 0) <= preWriteLocalMs
        ) {
          setSnapshots((prev) => ({ ...prev, [targetDateKey]: res.resolvedSnap }));
        }
        applySnapshotSyncMeta((prev) =>
          markSnapshotSynced({
            prevMeta: prev,
            dateKey: targetDateKey,
            syncedSnap: res.resolvedSnap,
            syncedLocalUpdatedAtMs: preWriteLocalMs,
            cloudUpdatedAtMs: res.cloudUpdatedAtMs,
          })
        );
      });
    },
    [appUsagesByDate, selectedDate, snapshots, user?.uid, runCloudSync, applySnapshotSyncMeta]
  );

  const handleImportEntries = useCallback(
    (
      entries: {
        name: string;
        category?: AppCategory;
        minutes: number;
        mobileMb: number;
        wifiMb?: number;
      }[]
    ) => {
      const ownerId = user?.uid ?? 'local-device';
      const hour = new Date().getHours();
      const curSnap =
        snapshots[selectedDate] ?? createEmptyDailySnapshot(selectedDate, ownerId);

      const nextTracked = [...trackedApps];
      const nextApps = [...(appUsagesByDate[selectedDate] ?? [])];

      for (const entry of entries) {
        const appId =
          entry.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '') || `imported_${Date.now()}`;
        const fgMb = Math.round(entry.mobileMb * 0.85);
        const bgMb = Math.round(entry.mobileMb * 0.15);
        const wifiMb = entry.wifiMb ?? 0;

        if (!nextTracked.some((a) => a.appId === appId)) {
          nextTracked.push({
            appId,
            ownerId,
            name: entry.name,
            packageName: `com.imported.${appId}`,
            category: entry.category ?? 'Utilities',
            dailyTimeLimitMin: 0,
            dailyDataCapMb: 0,
            accentColor: '#38BDF8',
          });
        }

        const existingIdx = nextApps.findIndex((a) => a.appId === appId);
        if (existingIdx >= 0) {
          const existing = nextApps[existingIdx];
          const nextHourlyMin = [...existing.hourlyMinutes];
          const nextHourlyMb = [...existing.hourlyDataMb];
          nextHourlyMin[hour] = (nextHourlyMin[hour] ?? 0) + entry.minutes;
          nextHourlyMb[hour] = (nextHourlyMb[hour] ?? 0) + fgMb + bgMb;
          nextApps[existingIdx] = {
            ...existing,
            screenMinutes: Math.min(1440, existing.screenMinutes + entry.minutes),
            foregroundDataMb: existing.foregroundDataMb + fgMb,
            backgroundDataMb: existing.backgroundDataMb + bgMb,
            wifiDataMb: existing.wifiDataMb + wifiMb,
            launches: existing.launches + 1,
            hourlyMinutes: nextHourlyMin,
            hourlyDataMb: nextHourlyMb,
          };
        } else {
          const hourlyMinutes = new Array<number>(24).fill(0);
          const hourlyDataMb = new Array<number>(24).fill(0);
          hourlyMinutes[hour] = entry.minutes;
          hourlyDataMb[hour] = fgMb + bgMb;
          nextApps.push({
            appId,
            dateKey: selectedDate,
            ownerId,
            name: entry.name,
            category: entry.category ?? 'Utilities',
            screenMinutes: entry.minutes,
            foregroundDataMb: fgMb,
            backgroundDataMb: bgMb,
            wifiDataMb: wifiMb,
            launches: 1,
            hourlyMinutes,
            hourlyDataMb,
          });
        }
      }

      const nextSnap = recalculateSnapshotFromApps(curSnap, nextApps);
      setTrackedApps(nextTracked);
      setAppUsagesByDate((prev) => ({ ...prev, [selectedDate]: nextApps }));
      setSnapshots((prev) => ({ ...prev, [selectedDate]: nextSnap }));
      applySnapshotSyncMeta((prev) =>
        recordLocalSnapshotMutation({
          prevMeta: prev,
          dateKey: selectedDate,
          prevSnap: curSnap,
          nextSnap,
          changeKind: 'non_step_update',
        })
      );

      void runCloudSync((uid) =>
        syncAllToCloud(
          uid,
          { ...settings, uid },
          nextTracked,
          { ...snapshots, [selectedDate]: nextSnap },
          { ...appUsagesByDate, [selectedDate]: nextApps },
          { ...wellnessProfile, ownerId: uid },
          plannerTasks.map((t) => ({ ...t, ownerId: uid })),
          calorieLogs.map((l) => ({ ...l, ownerId: uid })),
          advisorMessages,
          sageReports,
          selectedDate,
          longTermGoals.map((g) => ({ ...g, ownerId: uid })),
          waterLogs.map((w) => ({ ...w, ownerId: uid })),
          measurementLogs.map((m) => ({ ...m, ownerId: uid })),
          sleepLogs.map((s) => ({ ...s, ownerId: uid })),
          { skipSnapshotOverwrite: true, medicalRecord }
        )
      );
      if (user && user.emailVerified) {
        void flushSnapshotToCloud(user.uid, selectedDate, nextSnap);
      }
    },
    [
      appUsagesByDate,
      calorieLogs,
      sleepLogs,
      waterLogs,
      measurementLogs,
      plannerTasks,
      longTermGoals,
      advisorMessages,
      sageReports,
      selectedDate,
      settings,
      snapshots,
      trackedApps,
      user,
      wellnessProfile,
      medicalRecord,
      runCloudSync,
      applySnapshotSyncMeta,
      flushSnapshotToCloud,
    ]
  );

  const handleResetDataset = useCallback(() => {
    const ownerId = user?.uid ?? 'local-device';
    const fresh = generateSeedDataset(ownerId);
    const freshKeys = Object.keys(fresh.snapshots).sort();
    const freshLatest = freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());
    const freshTasks = createInitialPlannerTasks(freshLatest, ownerId);
    const freshCalories = createInitialCalorieLogs(freshLatest, ownerId);
    const freshWater = createInitialWaterLogs(freshLatest, ownerId);
    const zeroProfile: WellnessProfile = {
      ...wellnessProfile,
      ownerId,
      weightKg: 0,
      heightCm: 0,
      waistCm: 0,
      hipCm: 0,
    };

    setTrackedApps(fresh.trackedApps);
    setSnapshots(fresh.snapshots);
    setAppUsagesByDate(fresh.appUsagesByDate);
    setWellnessProfile(zeroProfile);
    setPlannerTasks(freshTasks);
    setCalorieLogs(freshCalories);
    setWaterLogs(freshWater);
    setContinuousScreenMinutes(0);
    restNotifiedRef.current = false;
    setNotifications((prev) => prev.filter((n) => n.kind !== 'rest'));
    setSelectedDate(freshLatest);

    void runCloudSync((uid) =>
      syncAllToCloud(
        uid,
        { ...settings, uid },
        fresh.trackedApps,
        fresh.snapshots,
        fresh.appUsagesByDate,
        zeroProfile,
        freshTasks,
        freshCalories,
        advisorMessages,
        sageReports,
        freshLatest,
        longTermGoals.map((g) => ({ ...g, ownerId: uid })),
        freshWater,
        measurementLogs.map((m) => ({ ...m, ownerId: uid })),
        sleepLogs.map((s) => ({ ...s, ownerId: uid }))
      )
    );
  }, [
    user?.uid,
    settings,
    wellnessProfile,
    advisorMessages,
    sageReports,
    longTermGoals,
    measurementLogs,
    sleepLogs,
    runCloudSync,
  ]);

  const activeSnapshot = useMemo(
    () =>
      snapshots[selectedDate] ??
      createEmptyDailySnapshot(
        selectedDate,
        user?.uid ?? settings.uid ?? 'local-device'
      ),
    [snapshots, selectedDate, user?.uid, settings.uid]
  );
  const activeApps = appUsagesByDate[selectedDate] ?? [];
  const activeSceneId = manualScene ?? resolveSceneForTab(activeTab);

  const { callName, hasCustomName } = useMemo(
    () => resolveCallName(settings.nickname, user?.displayName),
    [settings.nickname, user?.displayName]
  );

  const greeting = useMemo(
    () => getTimeOfDayGreeting(callName, clockTick),
    [callName, clockTick]
  );

  const palMessage = useMemo(
    () =>
      getPalCompanionLine({
        callName,
        hasCustomName,
        period: greeting.period,
        steps: activeSnapshot?.totalSteps ?? 0,
        stepGoal: settings.dailyStepGoal,
        screenMinutes: activeSnapshot?.totalScreenMinutes ?? 0,
        weatherNeedsUmbrella: weather?.needsUmbrella,
        weatherCondition: weather?.conditionLabel,
      }),
    [
      callName,
      hasCustomName,
      greeting.period,
      activeSnapshot?.totalSteps,
      activeSnapshot?.totalScreenMinutes,
      settings.dailyStepGoal,
      weather?.needsUmbrella,
      weather?.conditionLabel,
    ]
  );

  const handleSaveProfileAndSettings = useCallback(
    async (
      next: UserSettings,
      displayName?: string,
      birthdayAge?: number,
      profileSex?: 'male' | 'female' | 'non-binary',
      gpsCoords?: { lat: number; lon: number },
      bodyMetrics?: {
        weightKg?: number;
        heightCm?: number;
        waistCm?: number;
        hipCm?: number;
      }
    ) => {
      if (user && typeof displayName === 'string') {
        await updateAuthDisplayName(displayName).catch(() => {});
      }
      setSettings(next);

      if (user) {
        setSavedAccounts((prev) => {
          const entry: SavedAccountSummary = {
            uid: user.uid,
            email: user.email ?? '',
            displayName:
              typeof displayName === 'string' && displayName.trim()
                ? displayName.trim()
                : user.displayName ?? '',
            nickname: next.nickname || '',
            providerId: user.providerData[0]?.providerId ?? 'password',
            avatarColor: next.avatarColor || '#10B981',
            lastUsedAt: new Date().toISOString(),
          };
          const updated = [entry, ...prev.filter((a) => a.uid !== user.uid)].slice(
            0,
            6
          );
          persistSavedAccounts(updated);
          return updated;
        });
      }

      const hasAgeUpdate = typeof birthdayAge === 'number' && birthdayAge >= 10;
      const hasSexUpdate =
        profileSex === 'male' ||
        profileSex === 'female' ||
        profileSex === 'non-binary';
      const hasGpsUpdate =
        gpsCoords &&
        Number.isFinite(gpsCoords.lat) &&
        Number.isFinite(gpsCoords.lon);
      const hasBodyMetricsUpdate =
        bodyMetrics !== undefined &&
        ((typeof bodyMetrics.weightKg === 'number' && bodyMetrics.weightKg > 0) ||
          (typeof bodyMetrics.heightCm === 'number' && bodyMetrics.heightCm > 0) ||
          (typeof bodyMetrics.waistCm === 'number' && bodyMetrics.waistCm > 0) ||
          (typeof bodyMetrics.hipCm === 'number' && bodyMetrics.hipCm > 0));

      if (hasAgeUpdate || hasSexUpdate || hasGpsUpdate || hasBodyMetricsUpdate) {
        const roundedGpsLat = hasGpsUpdate
          ? Math.round(gpsCoords.lat * 1000) / 1000
          : undefined;
        const roundedGpsLon = hasGpsUpdate
          ? Math.round(gpsCoords.lon * 1000) / 1000
          : undefined;
        const resolvedGpsCity =
          roundedGpsLat !== undefined && roundedGpsLon !== undefined
            ? await reverseGeocodeWeatherCity(roundedGpsLat, roundedGpsLon)
            : null;
        const currentProfile = latestStateRef.current.wellnessProfile;
        const fallbackGpsCity =
          isSpecificWeatherCityLabel(currentProfile.lockedWeatherCity) &&
          roundedGpsLat !== undefined &&
          roundedGpsLon !== undefined &&
          typeof currentProfile.lockedWeatherLat === 'number' &&
          typeof currentProfile.lockedWeatherLon === 'number' &&
          calculateWeatherDistanceKm(
            roundedGpsLat,
            roundedGpsLon,
            currentProfile.lockedWeatherLat,
            currentProfile.lockedWeatherLon
          ) < 25
            ? (currentProfile.lockedWeatherCity as string)
            : isSpecificWeatherCityLabel(currentProfile.weatherCity) &&
              roundedGpsLat !== undefined &&
              roundedGpsLon !== undefined &&
              calculateWeatherDistanceKm(
                roundedGpsLat,
                roundedGpsLon,
                currentProfile.weatherLat,
                currentProfile.weatherLon
              ) < 25
            ? currentProfile.weatherCity
            : '';
        const gpsCityLabel = resolvedGpsCity || fallbackGpsCity;

        const nextProfile: WellnessProfile = {
          ...currentProfile,
          ownerId: user?.uid ?? currentProfile.ownerId,
          age: hasAgeUpdate ? birthdayAge : currentProfile.age,
          sex: hasSexUpdate ? profileSex : currentProfile.sex,
          weightKg:
            bodyMetrics && typeof bodyMetrics.weightKg === 'number' && bodyMetrics.weightKg > 0
              ? bodyMetrics.weightKg
              : currentProfile.weightKg,
          heightCm:
            bodyMetrics && typeof bodyMetrics.heightCm === 'number' && bodyMetrics.heightCm > 0
              ? bodyMetrics.heightCm
              : currentProfile.heightCm,
          waistCm:
            bodyMetrics && typeof bodyMetrics.waistCm === 'number' && bodyMetrics.waistCm > 0
              ? bodyMetrics.waistCm
              : currentProfile.waistCm,
          hipCm:
            bodyMetrics && typeof bodyMetrics.hipCm === 'number' && bodyMetrics.hipCm > 0
              ? bodyMetrics.hipCm
              : currentProfile.hipCm,
          weatherCity:
            hasGpsUpdate && gpsCityLabel
              ? gpsCityLabel
              : currentProfile.weatherCity,
          weatherLat:
            hasGpsUpdate && gpsCityLabel && roundedGpsLat !== undefined
              ? roundedGpsLat
              : currentProfile.weatherLat,
          weatherLon:
            hasGpsUpdate && gpsCityLabel && roundedGpsLon !== undefined
              ? roundedGpsLon
              : currentProfile.weatherLon,
          lockedWeatherCity:
            hasGpsUpdate && gpsCityLabel
              ? gpsCityLabel
              : currentProfile.lockedWeatherCity,
          lockedWeatherLat:
            hasGpsUpdate && gpsCityLabel && roundedGpsLat !== undefined
              ? roundedGpsLat
              : currentProfile.lockedWeatherLat,
          lockedWeatherLon:
            hasGpsUpdate && gpsCityLabel && roundedGpsLon !== undefined
              ? roundedGpsLon
              : currentProfile.lockedWeatherLon,
          weatherLocationLocked:
            hasGpsUpdate && gpsCityLabel
              ? true
              : currentProfile.weatherLocationLocked,
        };
        latestStateRef.current = {
          ...latestStateRef.current,
          wellnessProfile: nextProfile,
        };
        setWellnessProfile(nextProfile);
        await runCloudSync((uid) =>
          syncWellnessProfileToCloud(
            uid,
            { ...nextProfile, ownerId: uid },
            { ...next, uid }
          )
        );
      }

      await runCloudSync((uid) =>
        syncUserSettingsToCloud(uid, { ...next, uid })
      );
    },
    [user, runCloudSync]
  );

  // Automatically launch 4-page onboarding for every account until completed
  useEffect(() => {
    if (!authReady || !user) return;
    if (cloudHydratedUid !== user.uid) return;
    if (!settings.onboardingCompleted) {
      setIsOnboardingOpen(true);
    }
  }, [authReady, user, cloudHydratedUid, settings.onboardingCompleted]);

  const handleCompleteOnboarding = useCallback(
    async (payload: {
      onboardingGoals: string[];
      calorieGoalMode?: UserSettings['calorieGoalMode'];
      birthday: string;
      sex: 'male' | 'female' | 'non-binary';
      nickname: string;
      avatarPhotoDataUrl: string;
      weightKg?: number;
      heightCm?: number;
      waistCm?: number;
      hipCm?: number;
    }) => {
      try {
        localStorage.setItem('terra_daily_onboarding_seen_v1', '1');
      } catch {
        // Ignore storage errors
      }
      let computedAge: number | undefined;
      if (/^\d{4}-\d{2}-\d{2}$/.test(payload.birthday)) {
        const [y, m, d] = payload.birthday.split('-').map(Number);
        const now = new Date();
        let age = now.getFullYear() - y;
        const mDiff = now.getMonth() + 1 - m;
        if (mDiff < 0 || (mDiff === 0 && now.getDate() < d)) age -= 1;
        if (age >= 10 && age <= 120) computedAge = age;
      }
      const nextSettings: UserSettings = {
        ...latestStateRef.current.settings,
        onboardingCompleted: true,
        sensorAutoSync: true,
        onboardingGoals: payload.onboardingGoals,
        calorieGoalMode:
          payload.calorieGoalMode ??
          latestStateRef.current.settings.calorieGoalMode ??
          '',
        birthday: payload.birthday,
        nickname: payload.nickname || latestStateRef.current.settings.nickname,
        avatarPhotoDataUrl: payload.avatarPhotoDataUrl,
      };
      if (
        phonePermissions?.activityRecognition === 'granted' ||
        sensorMetrics.accelerometerActive ||
        !doesBrowserRequireMotionTap()
      ) {
        setRememberedStepPermission(true, user?.uid);
        void enableAccelerometer(true);
        if (isNativeMobile()) {
          void syncHealthStore();
        }
      }
      const liveGps =
        sensorMetrics.gpsActive &&
        typeof sensorMetrics.gpsLat === 'number' &&
        typeof sensorMetrics.gpsLon === 'number'
          ? { lat: sensorMetrics.gpsLat, lon: sensorMetrics.gpsLon }
          : undefined;
      setIsOnboardingOpen(false);
      setActiveTab('home');
      setManualScene(null);
      const bodyMetricsPayload =
        payload.weightKg || payload.heightCm || payload.waistCm || payload.hipCm
          ? {
              weightKg: payload.weightKg,
              heightCm: payload.heightCm,
              waistCm: payload.waistCm,
              hipCm: payload.hipCm,
            }
          : undefined;
      await handleSaveProfileAndSettings(
        nextSettings,
        undefined,
        computedAge,
        payload.sex,
        liveGps,
        bodyMetricsPayload
      );

      if (
        payload.weightKg &&
        payload.weightKg > 0 &&
        payload.heightCm &&
        payload.heightCm > 0
      ) {
        const wKg = payload.weightKg;
        const hCm = payload.heightCm;
        const wstCm =
          payload.waistCm && payload.waistCm > 0
            ? payload.waistCm
            : latestStateRef.current.wellnessProfile.waistCm;
        const hpCm =
          payload.hipCm && payload.hipCm > 0
            ? payload.hipCm
            : latestStateRef.current.wellnessProfile.hipCm;
        const bmi = Math.round((wKg / Math.pow(hCm / 100, 2)) * 10) / 10;
        const whr =
          wstCm > 0 && hpCm > 0 ? Math.round((wstCm / hpCm) * 100) / 100 : 0;
        const alreadyLogged = measurementLogs.some(
          (m) =>
            m.dateKey === latestDayKey &&
            Math.abs(m.weightKg - wKg) < 0.05 &&
            Math.abs(m.heightCm - hCm) < 0.1
        );
        if (!alreadyLogged) {
          handleAddMeasurementLog({
            dateKey: latestDayKey,
            weightKg: wKg,
            heightCm: hCm,
            waistCm: wstCm,
            hipCm: hpCm,
            bmi,
            whr,
            notes: 'Added during onboarding',
          });
        }
      }

      if (auth.currentUser && payload.nickname.trim()) {
        await updateAuthDisplayName(payload.nickname.trim()).catch(() => {});
      }

      if (auth.currentUser && !auth.currentUser.emailVerified) {
        try {
          const res = await resendVerificationEmail();
          if (!res.alreadyVerified) {
            pushNotification(
              {
                kind: 'health',
                title: 'Verify your email to sync your account',
                message: `Verification link sent to ${res.sentTo ?? auth.currentUser.email ?? 'your email'}. Check Inbox or Spam so Google & Apple ID stay synced next time.`,
              },
              false
            );
          }
        } catch (verifyErr) {
          const msg =
            verifyErr instanceof Error
              ? verifyErr.message
              : 'Could not send verification email yet.';
          setSyncStatus((prev) => ({
            ...prev,
            error: msg,
          }));
        }
      }
    },
    [
      handleSaveProfileAndSettings,
      pushNotification,
      phonePermissions?.activityRecognition,
      sensorMetrics.accelerometerActive,
      sensorMetrics.gpsActive,
      sensorMetrics.gpsLat,
      sensorMetrics.gpsLon,
      user?.uid,
      enableAccelerometer,
      syncHealthStore,
    ]
  );

  const handleSkipOnboarding = useCallback(() => {
    try {
      localStorage.setItem('terra_daily_onboarding_seen_v1', '1');
    } catch {
      // Ignore storage errors
    }
    const nextSettings: UserSettings = {
      ...latestStateRef.current.settings,
      onboardingCompleted: true,
    };
    setIsOnboardingOpen(false);
    void handleSaveProfileAndSettings(nextSettings);
  }, [handleSaveProfileAndSettings]);

  const handleOpenSettingsAuthModal = useCallback(
    async (mode: 'signin' | 'signup', prefillEmail?: string) => {
      if (user) {
        await handleSignOut();
      }
      setSyncStatus((prev) => ({ ...prev, error: null }));
      setAuthGuidanceNotice(null);
      setAuthModalMode(mode);
      setAuthPrefillEmail(prefillEmail ?? '');
      setIsAuthModalOpen(true);
    },
    [user, handleSignOut]
  );

  const handleAddGoogleAccount = useCallback(async () => {
    // Do NOT await signOut() before signInWithPopup: Safari revokes the user gesture
    // across await boundaries and blocks the OAuth popup. Firebase replaces the active
    // user directly upon popup completion and onAuthStateChanged isolates state cleanly.
    await handleSignInWithGoogle(undefined, true);
  }, [handleSignInWithGoogle]);

  const handleAddAppleAccount = useCallback(async () => {
    await handleSignInWithApple(undefined, true);
  }, [handleSignInWithApple]);

  const handleSwitchSavedAccount = useCallback(
    async (account: SavedAccountSummary) => {
      if (user?.uid === account.uid) return;
      if (account.providerId === 'google.com') {
        await handleSignInWithGoogle(undefined, true);
      } else if (account.providerId === 'apple.com') {
        await handleSignInWithApple(undefined, true);
      } else {
        if (user) {
          await handleSignOut();
        }
        setSyncStatus((prev) => ({ ...prev, error: null }));
        setAuthModalMode('signin');
        setAuthPrefillEmail(account.email ?? '');
        setIsAuthModalOpen(true);
      }
    },
    [user, handleSignOut, handleSignInWithGoogle, handleSignInWithApple]
  );

  const handleRemoveSavedAccount = useCallback((uid: string) => {
    setSavedAccounts((prev) => {
      const updated = prev.filter((a) => a.uid !== uid);
      persistSavedAccounts(updated);
      return updated;
    });
  }, []);

  const handleSaveAffirmation = useCallback(
    (text: string) => {
      const todayKey = formatDateKey(new Date());
      const nextSettings: UserSettings = {
        ...latestStateRef.current.settings,
        dailyAffirmation: text.trim().slice(0, 240),
        dailyAffirmationDateKey: todayKey,
      };
      setSettings(nextSettings);
      void runCloudSync((uid) => syncUserSettingsToCloud(uid, { ...nextSettings, uid }));
    },
    [runCloudSync]
  );

  const handleGrantWidgetAccess = useCallback(() => {
    const nextSettings: UserSettings = {
      ...latestStateRef.current.settings,
      affirmationWidgetAllowed: true,
    };
    setSettings(nextSettings);
    void runCloudSync((uid) => syncUserSettingsToCloud(uid, { ...nextSettings, uid }));
  }, [runCloudSync]);

  const handleRevokeWidgetAccess = useCallback(() => {
    const nextSettings: UserSettings = {
      ...latestStateRef.current.settings,
      affirmationWidgetAllowed: false,
    };
    setSettings(nextSettings);
    void runCloudSync((uid) => syncUserSettingsToCloud(uid, { ...nextSettings, uid }));
  }, [runCloudSync]);

  const handleRequestLockScreenPermission = useCallback(async () => {
    const result = await requestBrowserNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      const nextSettings: UserSettings = {
        ...latestStateRef.current.settings,
        lockScreenAffirmationAllowed: true,
      };
      setSettings(nextSettings);
      void runCloudSync((uid) => syncUserSettingsToCloud(uid, { ...nextSettings, uid }));
    }
  }, [runCloudSync]);

  const handleUpdateAccountEmail = useCallback(async (newEmail: string) => {
    await updateUserEmailWithVerification(newEmail);
  }, []);

  const handleSetOrUpdatePassword = useCallback(async (newPassword: string) => {
    const outcome = await setOrUpdateAccountPassword(newPassword);
    if (auth.currentUser) {
      setAuthRefreshTick((n) => n + 1);
      setUser(auth.currentUser);
    }
    return outcome;
  }, []);

  const handleDeleteAccount = useCallback(async () => {
    if (user) {
      const targetUid = user.uid;
      if (user.emailVerified) {
        await deleteUserAccountDataFromCloud(targetUid, user.email).catch(() => {});
      }
      await deleteCurrentAuthAccount();
      clearLocalTelemetryOnSignOut();
      trackAnalyticsEvent('account_deleted');
      setSavedAccounts((prev) => {
        const updated = prev.filter((a) => a.uid !== targetUid);
        persistSavedAccounts(updated);
        return updated;
      });
    } else {
      clearLocalTelemetryOnSignOut();
    }
    lastAuthUidRef.current = null;
    calorieEditSeqRef.current.clear();
    sleepEditSeqRef.current.clear();
    const fresh = generateSeedDataset('local-device');
    const freshKeys = Object.keys(fresh.snapshots).sort();
    const freshLatest = freshKeys[freshKeys.length - 1] ?? formatDateKey(new Date());
    setSettings(DEFAULT_USER_SETTINGS);
    setTrackedApps(fresh.trackedApps);
    setSnapshots(fresh.snapshots);
    setAppUsagesByDate(fresh.appUsagesByDate);
    setWellnessProfile(DEFAULT_WELLNESS_PROFILE);
    setMedicalRecord(DEFAULT_MEDICAL_RECORD);
    setPreviewWeatherLocation(null);
    setPlannerTasks([]);
    setLongTermGoals([]);
    setMealTimetable([]);
    setFriendSharing(DEFAULT_FRIEND_SHARING);
    setCalorieLogs([]);
    setSleepLogs([]);
    setWaterLogs([]);
    setMeasurementLogs([]);
    setCalorieSyncStates({});
    setSleepSyncStates({});
    const clearedMeta = normalizeLocalSyncMetadata(null);
    syncMetaRef.current = clearedMeta;
    setStage12SyncMeta(clearedMeta);
    setAdvisorMessages([]);
    setSageReports([]);
    setAdvisorAnalysis(null);
    setContinuousScreenMinutes(0);
    setNotifications([]);
    setSelectedDate(freshLatest);
    stepSyncSchedulerRef.current?.cancelAll();
    snapshotFailedKeysRef.current.clear();
    snapshotPausedKeysRef.current.clear();
    stage12HasFailureRef.current = false;
    setSyncStatus({ syncing: false, lastSyncedAt: null, error: null, errorKind: null });
    setActiveTab('health');
  }, [user]);

  const handleSaveMedicalRecord = useCallback(
    async (nextRecord: MedicalRecord): Promise<MedicalRecordActionResult> => {
      const ownerId = user?.uid ?? latestStateRef.current.settings.uid ?? 'local-device';
      const clean = sanitizeMedicalRecordFields(nextRecord, ownerId);
      setMedicalRecord(clean);
      latestStateRef.current = {
        ...latestStateRef.current,
        medicalRecord: clean,
      };
      if (!user) {
        return {
          ok: true,
          message: 'Saved on this device. Sign in and verify your email for cloud sync.',
        };
      }
      if (!user.emailVerified) {
        return {
          ok: true,
          message: 'Saved on this device. Verify your email in Settings to sync to the cloud.',
        };
      }
      if (!hasMedicalRecordData(clean)) {
        try {
          await deleteMedicalRecordFromCloud(user.uid, clean.recordId || PRIMARY_MEDICAL_RECORD_ID);
          return {
            ok: true,
            message: 'Empty medical record cleared cleanly.',
          };
        } catch (err) {
          return {
            ok: false,
            message: formatFriendlySyncError(err, 'Could not update cloud medical record right now.'),
          };
        }
      }
      try {
        const saved = await syncMedicalRecordToCloud(
          user.uid,
          clean,
          latestStateRef.current.settings
        );
        setMedicalRecord(saved);
        return {
          ok: true,
          message: 'Medical record saved and integrated into your fluid predictions.',
        };
      } catch (err) {
        return {
          ok: false,
          message: formatFriendlySyncError(
            err,
            'Saved locally on this device, but cloud sync could not complete right now.'
          ),
        };
      }
    },
    [user]
  );

  const handleClearMedicalRecord = useCallback(async (): Promise<MedicalRecordActionResult> => {
    const ownerId = user?.uid ?? latestStateRef.current.settings.uid ?? 'local-device';
    const cleared = { ...DEFAULT_MEDICAL_RECORD, ownerId };
    setMedicalRecord(cleared);
    latestStateRef.current = {
      ...latestStateRef.current,
      medicalRecord: cleared,
    };
    if (user && user.emailVerified) {
      try {
        await deleteMedicalRecordFromCloud(user.uid, PRIMARY_MEDICAL_RECORD_ID);
      } catch (err) {
        return {
          ok: false,
          message: formatFriendlySyncError(
            err,
            'Cleared locally, but could not remove cloud medical record right now.'
          ),
        };
      }
    }
    return {
      ok: true,
      message: 'Medical record cleared — fluid targets returned to standard defaults.',
    };
  }, [user]);

  const advisorTelemetry = useMemo(() => {
    const snap = activeSnapshot ?? {
      dateKey: selectedDate,
      ownerId: user?.uid ?? 'local-device',
      totalSteps: 0,
      distanceKm: 0,
      activeMinutes: 0,
      caloriesKcal: 0,
      avgHeartRate: 0,
      restingHeartRate: 0,
      totalScreenMinutes: 0,
      totalMobileDataMb: 0,
      totalWifiDataMb: 0,
      hourlySteps: new Array<number>(24).fill(0),
      hourlyScreenMinutes: new Array<number>(24).fill(0),
      hourlyMobileDataMb: new Array<number>(24).fill(0),
    };

    return computeHealthAdvisorTelemetry({
      preferredName: callName,
      profile: wellnessProfile,
      snapshot: snap,
      allSnapshots: snapshots,
      appUsages: activeApps,
      calorieLogs,
      waterLogs,
      sleepLogs,
      measurementLogs,
      plannerTasks,
      longTermGoals,
      weather,
      previousReport: sageReports[sageReports.length - 1] ?? null,
      settings,
      liveHeartRate: sensorMetrics.liveHeartRate,
      continuousScreenMinutes,
      sensors: sensorMetrics,
      sensorNotice,
      syncStatus,
      isSignedIn: Boolean(user),
      isEmailVerified: Boolean(user?.emailVerified),
      medicalRecord,
    });
  }, [
    callName,
    activeSnapshot,
    selectedDate,
    user,
    wellnessProfile,
    medicalRecord,
    snapshots,
    activeApps,
    calorieLogs,
    waterLogs,
    sleepLogs,
    measurementLogs,
    plannerTasks,
    longTermGoals,
    weather,
    sageReports,
    settings,
    sensorMetrics,
    sensorNotice,
    syncStatus,
    continuousScreenMinutes,
  ]);

  const handleRunAdvisor = useCallback(async () => {
    setAdvisorAnalyzing(true);
    setAdvisorError(null);
    try {
      const analysis = await analyzeHealthTelemetry(advisorTelemetry);
      setAdvisorAnalysis(analysis);
      trackAnalyticsEvent('sage_analysis', { status: analysis.overallStatus });
      const reportId = `rep_${selectedDate.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      const savedReport: SavedSageReport = {
        reportId,
        dateKey: selectedDate,
        analysis,
      };
      setSageReports((prev) => {
        const filtered = prev.filter((r) => r.reportId !== reportId);
        return [...filtered, savedReport].slice(-15);
      });
      saveSageReportMeta(
        user?.uid,
        buildSageReportSnapshotMeta(reportId, advisorTelemetry, Date.now())
      );
      setSageReportMetaVersion((v) => v + 1);
      void runCloudSync((uid) =>
        syncSageReportToCloud(uid, savedReport, latestStateRef.current.settings)
      );
    } catch (err) {
      reportCrashError(err, 'handled_api');
      setAdvisorError(
        err instanceof Error
          ? err.message
          : 'Unable to run AI health analysis right now.'
      );
    } finally {
      setAdvisorAnalyzing(false);
    }
  }, [advisorTelemetry, selectedDate, runCloudSync, user?.uid]);

  const { activeAdvisorAnalysis, advisorReportFreshness } = useMemo(() => {
    void sageReportMetaVersion;
    const matchedReport =
      sageReports.find((r) => r.dateKey === selectedDate) ?? null;
    const fallbackReport =
      !matchedReport && sageReports.length > 0
        ? sageReports[sageReports.length - 1]
        : null;
    const candidateReport = matchedReport ?? fallbackReport;
    const candidateAnalysis = matchedReport
      ? matchedReport.analysis
      : fallbackReport
      ? fallbackReport.analysis
      : advisorAnalysis;
    const savedMeta = loadSageReportMeta(user?.uid, candidateReport?.reportId);
    const freshness = evaluateSageReportFreshness({
      reportDateKey: candidateReport?.dateKey ?? null,
      selectedDate,
      analysis: candidateAnalysis,
      savedMeta,
      liveTelemetry: advisorTelemetry,
    });
    return {
      activeAdvisorAnalysis: freshness.shouldHideReport ? null : candidateAnalysis,
      advisorReportFreshness: freshness,
    };
  }, [
    sageReports,
    selectedDate,
    advisorAnalysis,
    advisorTelemetry,
    user?.uid,
    sageReportMetaVersion,
  ]);

  const { activeMessages: activeAdvisorMessages, savedSessions: savedSageSessions } =
    useMemo(
      () =>
        partitionSageChatSessions(
          advisorMessages,
          settings.sageChatClosedAtMs ?? 0,
          15,
          clockTick.getTime(),
          advisorChatLoading
        ),
      [
        advisorMessages,
        settings.sageChatClosedAtMs,
        clockTick,
        advisorChatLoading,
      ]
    );

  const handleArchiveSageChat = useCallback(() => {
    const cur = latestStateRef.current.settings;
    const closedAtMs = Date.now();
    const nextSettings: UserSettings = {
      ...cur,
      sageChatClosedAtMs: closedAtMs,
    };
    setSettings(nextSettings);
    setClockTick(new Date());
    if (user && user.emailVerified) {
      void runCloudSync((uid) =>
        syncUserSettingsToCloud(uid, { ...nextSettings, uid })
      );
    }
  }, [user, runCloudSync]);

  const handleRefreshSavedSageChats = useCallback(async () => {
    if (!isOnline || !user || !user.emailVerified) return;
    setSavedChatsRefreshing(true);
    try {
      const cloudMsgs = await fetchSageMessagesFromCloud(user.uid);
      setAdvisorMessages((prev) => {
        const map = new Map<string, AdvisorChatMessage>();
        for (const m of prev) map.set(m.id, m);
        for (const m of cloudMsgs) map.set(m.id, m);
        return Array.from(map.values()).sort(
          (a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0)
        );
      });
    } catch {
      // Non-fatal: keep currently loaded messages
    } finally {
      setSavedChatsRefreshing(false);
    }
  }, [isOnline, user]);

  const handleSendAdvisorMessage = useCallback(
    async (text: string, options?: SageChatRequestOptions) => {
      const trimmed = text.trim();
      if (!trimmed && !options?.attachment) return;
      const effectivePrompt =
        trimmed || 'Please take a look at this photo and help me with it.';
      const activeUser = user ?? auth.currentUser;
      if (!activeUser) {
        setAdvisorChatError('Please sign in to your Terra Daily account to chat with Sage.');
        return;
      }
      if (!activeUser.emailVerified) {
        const verifiedAfterReload = await reloadCurrentUser().catch(() => false);
        if (!verifiedAfterReload) {
          setAdvisorChatError(
            'Please verify your email address in Cloud Sync / Settings before chatting with Sage.'
          );
          return;
        }
      }
      const lastExisting = activeAdvisorMessages[activeAdvisorMessages.length - 1];
      const isRetryingSameLastTurn =
        Boolean(lastExisting) &&
        lastExisting.role === 'user' &&
        lastExisting.text.trim() === effectivePrompt;

      let nextHistory = activeAdvisorMessages;
      if (!isRetryingSameLastTurn) {
        const nowMs = Math.max(
          Date.now(),
          (latestStateRef.current.settings.sageChatClosedAtMs ?? 0) + 1
        );
        const userMsg: AdvisorChatMessage = {
          id: `usr_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'user',
          text: effectivePrompt,
          timestamp: stampSyncTime(),
          dateKey: selectedDate,
          createdAtMs: nowMs,
          ...(options?.attachment
            ? { attachmentLabel: options.attachment.name || 'Attached photo' }
            : {}),
        };
        nextHistory = [...activeAdvisorMessages, userMsg];
        setAdvisorMessages((prev) => [...prev, userMsg]);
        setClockTick(new Date());
        void runCloudSync((uid) =>
          syncSageMessageToCloud(
            uid,
            userMsg,
            selectedDate,
            latestStateRef.current.settings
          )
        );
      }

      setAdvisorChatLoading(true);
      setAdvisorChatError(null);

      try {
        const response = await sendAdvisorChatTurn(
          advisorTelemetry,
          nextHistory.map((m) => ({ role: m.role, text: m.text })),
          options
        );
        const replyMs = Math.max(
          Date.now(),
          (latestStateRef.current.settings.sageChatClosedAtMs ?? 0) + 2
        );
        const aiMsg: AdvisorChatMessage = {
          id: `ai_${replyMs}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'model',
          text: response.reply,
          timestamp: stampSyncTime(),
          dateKey: selectedDate,
          createdAtMs: replyMs,
          ...(response.agentLabel ? { agentLabel: response.agentLabel } : {}),
          ...(response.sources && response.sources.length > 0
            ? { sources: response.sources }
            : {}),
          ...(response.proposedActions && response.proposedActions.length > 0
            ? { proposedActions: response.proposedActions }
            : {}),
        };
        setAdvisorMessages((prev) => [...prev, aiMsg]);
        setClockTick(new Date());
        trackAnalyticsEvent('sage_chat', {
          agent: response.agentLabel || 'default',
        });
        void runCloudSync((uid) =>
          syncSageMessageToCloud(
            uid,
            aiMsg,
            selectedDate,
            latestStateRef.current.settings
          )
        );
      } catch (err) {
        reportCrashError(err, 'handled_api');
        setAdvisorChatError(
          err instanceof Error
            ? err.message
            : 'Unable to reach Sage right now.'
        );
      } finally {
        setAdvisorChatLoading(false);
      }
    },
    [activeAdvisorMessages, advisorTelemetry, selectedDate, user, runCloudSync]
  );

  const handleOpenSageCenter = useCallback(() => {
    setActiveTab('health');
    setHealthFocusRequest({ section: 'vitals', nonce: Date.now() });
    setManualScene(null);
    window.setTimeout(() => {
      document
        .getElementById('ai-health-advisor')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }, []);

  const handleExecuteSageAction = useCallback(
    (action: SageProposedAction) => {
      trackAnalyticsEvent('sage_action_executed', { kind: action.kind });
      const scrollToFocus = (focusId?: string) => {
        if (!focusId) return;
        window.setTimeout(() => {
          document
            .getElementById(focusId)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 140);
      };

      switch (action.kind) {
        case 'navigate_tab': {
          const targetTab = action.tab ?? 'health';
          setActiveTab(targetTab);
          setManualScene(null);
          if (targetTab === 'health') {
            const isBodyFocus =
              action.focusId === 'daily-hydration-tracker' ||
              action.focusId === 'body-metrics-calculator' ||
              action.focusId === 'measurement-history';
            setHealthFocusRequest({
              section: isBodyFocus ? 'body' : 'all',
              nonce: Date.now(),
            });
          } else if (targetTab === 'planner') {
            const targetSpace: PlannerToolSpace | null =
              action.focusId === 'long-term-goals'
                ? 'goals'
                : action.focusId === 'daily-affirmation'
                ? 'affirmation'
                : null;
            setPlannerFocusRequest({
              space: targetSpace,
              nonce: Date.now(),
            });
          }
          scrollToFocus(action.focusId);
          return;
        }
        case 'run_health_checkup': {
          handleOpenSageCenter();
          if (!advisorAnalyzing) {
            void handleRunAdvisor();
          }
          return;
        }
        case 'log_water': {
          const now = new Date();
          const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
            now.getMinutes()
          ).padStart(2, '0')}`;
          const amountMl = Math.min(2000, Math.max(50, Math.round(action.amountMl ?? 250)));
          const drinkLabel = action.drinkLabel || 'Water';
          handleAddWaterLog({
            dateKey: selectedDate,
            amountMl,
            drinkLabel,
            fluidCategory: inferFluidCategory(drinkLabel),
            timeHHMM: hhmm,
            notes: 'Confirmed via Sage',
          });
          pushNotification({
            kind: 'health',
            title: 'Hydration Logged with Sage',
            message: `Added ${(amountMl / 1000).toFixed(2)} L (${drinkLabel}) for ${selectedDate}.`,
          });
          return;
        }
        case 'log_meal_or_workout': {
          const entryType = action.entryType === 'burn' ? 'burn' : 'intake';
          const validCats: CalorieCategory[] = [
            'Breakfast',
            'Lunch',
            'Dinner',
            'Snack',
            'Workout',
          ];
          const category: CalorieCategory = validCats.includes(
            action.category as CalorieCategory
          )
            ? (action.category as CalorieCategory)
            : entryType === 'burn'
            ? 'Workout'
            : 'Snack';
          const calories = Math.min(5000, Math.max(10, Math.round(action.calories ?? 250)));
          const label = action.label || (entryType === 'burn' ? 'Workout' : 'Meal');
          handleAddCalorieLog({
            dateKey: selectedDate,
            label,
            entryType,
            calories,
            category,
            portion:
              entryType === 'intake'
                ? action.portion?.trim() || '1 standard portion (logged via Sage)'
                : action.portion || undefined,
            notes: 'Confirmed via Sage',
          });
          pushNotification({
            kind: 'health',
            title:
              entryType === 'burn'
                ? 'Workout Burn Logged with Sage'
                : 'Meal Logged with Sage',
            message: `${label} (${calories} kcal) saved to ${selectedDate}.`,
          });
          return;
        }
        case 'add_planner_task': {
          const title = (action.title || '').trim();
          if (!title) return;
          const timeHHMM =
            action.timeHHMM && /^\d{2}:\d{2}$/.test(action.timeHHMM)
              ? action.timeHHMM
              : '09:00';
          handleAddPlannerTask({
            dateKey: selectedDate,
            title,
            timeHHMM,
            notes: action.notes || 'Added with Sage',
            alarmEnabled: action.alarmEnabled !== false,
            completed: false,
          });
          pushNotification({
            kind: 'goal',
            title: 'Task Added to Daily Planner',
            message: `Scheduled "${title}" at ${timeHHMM} for ${selectedDate}.`,
          });
          return;
        }
        case 'add_long_term_goal': {
          const title = (action.title || '').trim();
          if (!title) return;
          const periodType = action.periodType === 'year' ? 'year' : 'month';
          const periodKey =
            periodType === 'year'
              ? selectedDate.slice(0, 4)
              : selectedDate.slice(0, 7);
          const validGoalCats: LongTermGoalCategory[] = [
            'Fitness',
            'Nutrition',
            'Screen Balance',
            'Weight & Body',
            'Habit',
          ];
          const category: LongTermGoalCategory = validGoalCats.includes(
            action.category as LongTermGoalCategory
          )
            ? (action.category as LongTermGoalCategory)
            : 'Habit';
          handleAddLongTermGoal({
            periodType,
            periodKey,
            title,
            category,
            targetDescription: action.targetDescription || 'Stay consistent every week',
            progressPct: 0,
            status: 'on_track',
            notes: 'Created with Sage',
          });
          pushNotification({
            kind: 'goal',
            title: 'Long-Term Goal Added',
            message: `Added "${title}" (${periodType === 'year' ? periodKey : periodKey}) to your goals.`,
          });
          return;
        }
        case 'open_permission_or_sensor': {
          switch (action.sensorTarget) {
            case 'step_counter':
              setActiveTab('health');
              setHealthFocusRequest({ section: 'sensors', nonce: Date.now() });
              if (!sensorMetrics.accelerometerActive) {
                toggleAccelerometer();
              }
              return;
            case 'gps_walk':
              setActiveTab('health');
              setHealthFocusRequest({ section: 'sensors', nonce: Date.now() });
              if (!sensorMetrics.gpsActive) {
                toggleGps();
              }
              return;
            case 'ble_heart_rate':
              setActiveTab('health');
              setHealthFocusRequest({ section: 'sensors', nonce: Date.now() });
              void connectHeartRateSensor();
              return;
            case 'usage_access':
              setActiveTab('permissions');
              setManualScene(null);
              if (isNativeMobile()) {
                void handlePermitUsageAccess();
              }
              scrollToFocus('phone-permissions-card');
              return;
            case 'notifications':
              void handleRequestNotifications();
              return;
            case 'location_weather':
              setActiveTab('weather');
              setManualScene(null);
              handleUseGpsWeather();
              return;
            default:
              return;
          }
        }
      }
    },
    [
      advisorAnalyzing,
      connectHeartRateSensor,
      handleAddCalorieLog,
      handleAddLongTermGoal,
      handleAddPlannerTask,
      handleAddWaterLog,
      handleOpenSageCenter,
      handlePermitUsageAccess,
      handleRequestNotifications,
      handleRunAdvisor,
      handleUseGpsWeather,
      pushNotification,
      selectedDate,
      sensorMetrics.accelerometerActive,
      sensorMetrics.gpsActive,
      toggleAccelerometer,
      toggleGps,
    ]
  );

  // Alert user proactively whenever health data becomes suspicious of a risk and let Sage advise.
  // Meal, calorie, and hydration tips rotate quietly in the Home header weather line instead of
  // crowding the large notification banner; stale banners still auto-dismiss as soon as data improves.
  useEffect(() => {
    const flags = filterBannerEligibleRiskFlags(advisorTelemetry.flaggedMetrics);
    const dateKey = advisorTelemetry.dateKey;
    const prevSignature = healthFlagNotifiedRef.current;

    const preview = reconcileProactiveHealthAlerts({
      prevSignature,
      currentFlags: flags,
      currentDateKey: dateKey,
      existingAlerts: [],
    });

    if (flags.length === 0) {
      healthFlagNotifiedRef.current = '';
      setNotifications((prev) => {
        if (!prev.some((n) => n.isProactiveHealthAlert)) return prev;
        return prev.filter((n) => !n.isProactiveHealthAlert);
      });
      return;
    }

    const canAnnounceNew = Date.now() >= suppressCalorieDeleteNotifUntilRef.current;
    const filteredTelemetry = { ...advisorTelemetry, flaggedMetrics: flags };

    if (preview.action === 'notify' && canAnnounceNew) {
      healthFlagNotifiedRef.current = preview.nextSignature;
      const alert = buildProactiveRiskNotification(filteredTelemetry, callName);
      playAdvisoryPing();
      pushNotification(
        {
          kind: 'health',
          title: alert.title,
          message: alert.message,
          isProactiveHealthAlert: true,
          sourceFlags: [...flags],
          sourceDateKey: dateKey,
        },
        true
      );
      return;
    }

    if (preview.nextSignature !== prevSignature && canAnnounceNew) {
      healthFlagNotifiedRef.current = preview.nextSignature;
    }

    const refreshedAlert = buildProactiveRiskNotification(filteredTelemetry, callName);
    setNotifications((prev) => {
      const recon = reconcileProactiveHealthAlerts({
        prevSignature,
        currentFlags: flags,
        currentDateKey: dateKey,
        existingAlerts: prev,
      });
      if (recon.removeIds.length === 0) return prev;
      const removeSet = new Set(recon.removeIds);
      const remaining = prev.filter((n) => !removeSet.has(n.id));
      if (recon.action === 'silent_refresh_if_visible') {
        const replacement: AppNotificationItem = {
          id: `health_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          kind: 'health',
          title: refreshedAlert.title,
          message: refreshedAlert.message,
          timestamp: stampSyncTime(),
          isProactiveHealthAlert: true,
          sourceFlags: [...flags],
          sourceDateKey: dateKey,
          autoDismissAtMs: Date.now() + SAGE_ANNOUNCEMENT_TTL_MS,
        };
        return [replacement, ...remaining.filter((n) => !n.isProactiveHealthAlert)].slice(0, 5);
      }
      return remaining;
    });
  }, [advisorTelemetry, callName, pushNotification]);

  const fireWeeklyGoalReminder = useCallback(
    (forceShow: boolean) => {
      const currentWeek = getIsoWeekKey(clockTick);
      const activeGoals = longTermGoals.filter((g) => g.status !== 'completed');
      if (activeGoals.length === 0) return;

      const dueGoals = forceShow
        ? activeGoals
        : activeGoals.filter((g) => g.lastRemindedWeek !== currentWeek);
      if (dueGoals.length === 0) return;

      const titlesPreview = dueGoals
        .slice(0, 3)
        .map(
          (g) =>
            `${g.title} (${g.periodType === 'year' ? g.periodKey : g.periodKey}, ${g.progressPct}%)`
        )
        .join(' · ');

      playAdvisoryPing();
      pushNotification({
        kind: 'goal',
        title: `Hey ${callName}, weekly goal check-in (${currentWeek})`,
        message: `${titlesPreview}${
          dueGoals.length > 3 ? ` + ${dueGoals.length - 3} more` : ''
        }. Keep going or ask Sage if anything feels stuck.`,
      });

      const dueIds = new Set(dueGoals.map((g) => g.goalId));
      const updatedGoals = longTermGoals.map((g) =>
        dueIds.has(g.goalId) ? { ...g, lastRemindedWeek: currentWeek } : g
      );
      setLongTermGoals(updatedGoals);

      if (user && user.emailVerified) {
        for (const g of updatedGoals) {
          if (dueIds.has(g.goalId)) {
            void runCloudSync((uid) =>
              syncLongTermGoalToCloud(uid, g, latestStateRef.current.settings)
            );
          }
        }
      }
    },
    [clockTick, longTermGoals, callName, pushNotification, user, runCloudSync]
  );

  // Automatic Once-Every-Week Goal Reminder Engine
  useEffect(() => {
    fireWeeklyGoalReminder(false);
  }, [fireWeeklyGoalReminder]);

  const handleOpenGoalsFromBanner = useCallback((notifId?: string) => {
    if (notifId) {
      setNotifications((prev) => prev.filter((n) => n.id !== notifId));
    }
    setActiveTab('planner');
    setPlannerFocusRequest({ space: 'goals', nonce: Date.now() });
    setManualScene(null);
    window.setTimeout(() => {
      document
        .getElementById('long-term-goals')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }, []);

  const handleAskSageAboutGoal = useCallback(
    (goal?: LongTermGoal) => {
      setActiveTab('health');
      setHealthFocusRequest({ section: 'vitals', nonce: Date.now() });
      setManualScene(null);
      window.setTimeout(() => {
        document
          .getElementById('ai-health-advisor')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);

      if (!user) {
        setAuthModalMode('signin');
        setIsAuthModalOpen(true);
        return;
      }

      if (user.emailVerified && !advisorChatLoading) {
        const targetGoal =
          goal ??
          longTermGoals.find((g) => g.status === 'struggling') ??
          longTermGoals.find((g) => g.status !== 'completed');

        const prompt = targetGoal
          ? `I'm working on my ${
              targetGoal.periodType === 'year' ? 'yearly' : 'monthly'
            } goal (${targetGoal.periodKey}): "${targetGoal.title}"${
              targetGoal.targetDescription
                ? ` (target: ${targetGoal.targetDescription})`
                : ''
            }, currently at ${targetGoal.progressPct}% (${targetGoal.status.replace(
              '_',
              ' '
            )}). Based on my meals, calories eaten/burnt, steps, BMI/WHR, screen time, and tasks in Terra Daily, what should I adjust to hit this goal?`
          : 'Based on my stored Terra Daily metrics and monthly/yearly goals, how can I stay consistent and overcome obstacles?';

        void handleSendAdvisorMessage(prompt);
      }
    },
    [user, advisorChatLoading, longTermGoals, handleSendAdvisorMessage]
  );

  // Sync friend shared metrics automatically when sharing toggles are enabled
  const widgetTodayCaloriesBurnt = useMemo(
    () =>
      (latestDaySnapshot?.caloriesKcal ?? 0) +
      calorieLogs
        .filter((l) => l.dateKey === latestDayKey && l.entryType === 'burn')
        .reduce((sum, l) => sum + l.calories, 0),
    [latestDaySnapshot?.caloriesKcal, calorieLogs, latestDayKey]
  );
  const widgetTodaySteps = latestDaySnapshot?.totalSteps ?? 0;
  const widgetTodayDistanceKm =
    Math.round(((latestDaySnapshot?.distanceKm ?? 0) + sensorMetrics.gpsDistanceKm) * 100) /
    100;

  const myTodayCaloriesTaken = useMemo(
    () =>
      calorieLogs
        .filter((l) => l.dateKey === selectedDate && l.entryType === 'intake')
        .reduce((sum, l) => sum + l.calories, 0),
    [calorieLogs, selectedDate]
  );
  const myTodayCaloriesBurnt = useMemo(
    () =>
      (activeSnapshot?.caloriesKcal ?? 0) +
      calorieLogs
        .filter((l) => l.dateKey === selectedDate && l.entryType === 'burn')
        .reduce((sum, l) => sum + l.calories, 0),
    [activeSnapshot?.caloriesKcal, calorieLogs, selectedDate]
  );
  const myLatestMealHighlight = useMemo(() => {
    const latestMeal = calorieLogs.find(
      (l) => l.dateKey === selectedDate && l.entryType === 'intake'
    );
    return latestMeal ? `${latestMeal.label} (${latestMeal.calories} kcal)` : '';
  }, [calorieLogs, selectedDate]);

  const todayWaterIntakeMl = useMemo(
    () =>
      waterLogs
        .filter((w) => w.dateKey === latestDayKey)
        .reduce((sum, w) => sum + w.amountMl, 0),
    [waterLogs, latestDayKey]
  );

  const selectedDayWaterSummary = useMemo(() => {
    let totalMl = 0;
    let count = 0;
    for (const w of waterLogs) {
      if (w.dateKey === selectedDate) {
        totalMl += w.amountMl;
        count += 1;
      }
    }
    return { totalMl, count };
  }, [waterLogs, selectedDate]);

  const homeTotalRawL =
    advisorTelemetry.hydrationBreakdown?.totalRawL ??
    Math.round((selectedDayWaterSummary.totalMl / 1000) * 100) / 100;
  const homeEffectiveHydrationL =
    advisorTelemetry.hydrationBreakdown?.netEffectiveHydrationL ?? homeTotalRawL;
  const homeHydrationBand = useMemo(
    () =>
      computeBmiWhrFluidTargetBand({
        totalRawL: homeTotalRawL,
        netEffectiveHydrationL: homeEffectiveHydrationL,
        weightKg: wellnessProfile.weightKg,
        heightCm: wellnessProfile.heightCm,
        waistCm: wellnessProfile.waistCm,
        hipCm: wellnessProfile.hipCm,
        sex: wellnessProfile.sex,
        medicalRecord,
      }),
    [
      homeTotalRawL,
      homeEffectiveHydrationL,
      wellnessProfile.weightKg,
      wellnessProfile.heightCm,
      wellnessProfile.waistCm,
      wellnessProfile.hipCm,
      wellnessProfile.sex,
      medicalRecord,
    ]
  );

  const homeBmrKcal = useMemo(() => {
    const { weightKg, heightCm, age, sex } = wellnessProfile;
    if (!(weightKg > 0 && heightCm > 0 && age > 0)) return 0;
    const bmrSexConstant = sex === 'male' ? 5 : sex === 'non-binary' ? -78 : -161;
    return Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + bmrSexConstant);
  }, [wellnessProfile]);

  const selectedDayMealCount = useMemo(
    () =>
      calorieLogs.filter(
        (l) => l.dateKey === selectedDate && l.entryType === 'intake'
      ).length,
    [calorieLogs, selectedDate]
  );

  const yesterdayStepsForBanner =
    dateKeys.length >= 2
      ? snapshots[dateKeys[dateKeys.length - 2]]?.totalSteps ?? null
      : null;

  const isHistoricalHomeDate = selectedDate !== latestDayKey;
  const sageTelemetrySlides = useMemo(
    () =>
      buildSageTelemetrySlides({
        callName,
        age: wellnessProfile.age,
        period: greeting.period,
        todayKey: selectedDate,
        isHistoricalDate: isHistoricalHomeDate,
        steps: activeSnapshot?.totalSteps ?? 0,
        stepGoal: settings.dailyStepGoal,
        distanceKm: isHistoricalHomeDate
          ? activeSnapshot?.distanceKm ?? 0
          : widgetTodayDistanceKm,
        yesterdaySteps: yesterdayStepsForBanner,
        caloriesTaken: myTodayCaloriesTaken,
        caloriesBurnt: myTodayCaloriesBurnt,
        waterIntakeMl: selectedDayWaterSummary.totalMl,
        waterGoalMl: settings.dailyWaterGoalMl,
        screenMinutes: activeSnapshot?.totalScreenMinutes ?? 0,
        dailyScreenLimitMin: settings.dailyScreenLimitMin,
        mobileDataMb: activeSnapshot?.totalMobileDataMb ?? 0,
        dailyDataCapMb: settings.dailyDataCapMb,
        wifiDataMb: activeSnapshot?.totalWifiDataMb ?? 0,
        affirmation: settings.dailyAffirmation,
        affirmationDateKey: settings.dailyAffirmationDateKey,
        tasks: plannerTasks,
        weather,
        friendSharing,
        onboardingGoals: settings.onboardingGoals,
        healthCheckInFrequency: settings.healthCheckInFrequency,
        hasBodyMeasurements:
          wellnessProfile.weightKg > 0 && wellnessProfile.heightCm > 0,
      }),
    [
      callName,
      wellnessProfile.age,
      wellnessProfile.weightKg,
      wellnessProfile.heightCm,
      greeting.period,
      selectedDate,
      isHistoricalHomeDate,
      activeSnapshot?.totalSteps,
      activeSnapshot?.distanceKm,
      settings.dailyStepGoal,
      widgetTodayDistanceKm,
      yesterdayStepsForBanner,
      myTodayCaloriesTaken,
      myTodayCaloriesBurnt,
      selectedDayWaterSummary.totalMl,
      settings.dailyWaterGoalMl,
      activeSnapshot?.totalScreenMinutes,
      settings.dailyScreenLimitMin,
      activeSnapshot?.totalMobileDataMb,
      settings.dailyDataCapMb,
      activeSnapshot?.totalWifiDataMb,
      settings.dailyAffirmation,
      settings.dailyAffirmationDateKey,
      plannerTasks,
      weather,
      friendSharing,
      settings.onboardingGoals,
      settings.healthCheckInFrequency,
    ]
  );

  const handleBannerSlideAction = useCallback((slide: SageSlideItem) => {
    setActiveTab(slide.targetTab);
    setManualScene(null);
    if (slide.targetTab === 'planner') {
      const targetSpace: PlannerToolSpace | null =
        slide.focusId === 'daily-affirmation'
          ? 'affirmation'
          : slide.focusId === 'long-term-goals'
          ? 'goals'
          : null;
      setPlannerFocusRequest({ space: targetSpace, nonce: Date.now() });
    } else if (slide.targetTab === 'health' && slide.focusId) {
      const isBodyFocus =
        slide.focusId === 'daily-hydration-tracker' ||
        slide.focusId === 'body-metrics-calculator' ||
        slide.focusId === 'measurement-history';
      setHealthFocusRequest({
        section: isBodyFocus ? 'body' : 'all',
        nonce: Date.now(),
      });
    }
    if (slide.focusId) {
      window.setTimeout(() => {
        document
          .getElementById(slide.focusId!)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 140);
    }
  }, []);

  // Keep every verified user registered in the Friends directory (even if offline later
  // or before opening Friends) while keeping all shared metrics private unless opted in.
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const timer = window.setTimeout(() => {
      void ensureMyFriendRegistration({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        nickname: settings.nickname,
        avatarColor: settings.avatarColor,
        bio: settings.bio,
        sharing: friendSharing,
      }).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    user,
    authRefreshTick,
    settings.nickname,
    settings.avatarColor,
    settings.bio,
    friendSharing,
  ]);

  useEffect(() => {
    if (!user || !user.emailVerified) return;
    if (
      !friendSharing.shareCalories &&
      !friendSharing.shareSteps &&
      !friendSharing.shareScreenTime
    ) {
      return;
    }

    if (friendSyncTimeoutRef.current) {
      window.clearTimeout(friendSyncTimeoutRef.current);
    }
    friendSyncTimeoutRef.current = window.setTimeout(() => {
      void syncMySharedMetrics({
        uid: user.uid,
        dateKey: selectedDate,
        sharing: friendSharing,
        caloriesTaken: myTodayCaloriesTaken,
        caloriesBurnt: myTodayCaloriesBurnt,
        steps: activeSnapshot?.totalSteps ?? 0,
        stepGoal: settings.dailyStepGoal,
        screenMinutes: activeSnapshot?.totalScreenMinutes ?? 0,
        mealHighlight: myLatestMealHighlight,
      }).catch(() => {
        // Non-fatal background sync
      });
    }, 2500);

    return () => {
      if (friendSyncTimeoutRef.current) {
        window.clearTimeout(friendSyncTimeoutRef.current);
      }
    };
  }, [
    user,
    authRefreshTick,
    friendSharing,
    settings.dailyStepGoal,
    selectedDate,
    myTodayCaloriesTaken,
    myTodayCaloriesBurnt,
    myLatestMealHighlight,
    activeSnapshot?.totalSteps,
    activeSnapshot?.totalScreenMinutes,
  ]);

  const handleUpdateFriendSharing = useCallback(
    (next: FriendSharingPreferences) => {
      setFriendSharing(next);
      if (user && user.emailVerified) {
        void ensureMyFriendRegistration({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          nickname: settings.nickname,
          avatarColor: settings.avatarColor,
          bio: settings.bio,
          sharing: next,
        })
          .then(() =>
            syncMySharedMetrics({
              uid: user.uid,
              dateKey: selectedDate,
              sharing: next,
              caloriesTaken: myTodayCaloriesTaken,
              caloriesBurnt: myTodayCaloriesBurnt,
              steps: activeSnapshot?.totalSteps ?? 0,
              stepGoal: settings.dailyStepGoal,
              screenMinutes: activeSnapshot?.totalScreenMinutes ?? 0,
              mealHighlight: myLatestMealHighlight,
            })
          )
          .catch(() => {});
      }
    },
    [
      user,
      settings.nickname,
      settings.avatarColor,
      settings.bio,
      settings.dailyStepGoal,
      selectedDate,
      myTodayCaloriesTaken,
      myTodayCaloriesBurnt,
      myLatestMealHighlight,
      activeSnapshot?.totalSteps,
      activeSnapshot?.totalScreenMinutes,
    ]
  );

  const handleOpenHealthAdvisor = useCallback(
    (notifId?: string) => {
      if (notifId) {
        setNotifications((prev) => prev.filter((n) => n.id !== notifId));
      }
      setActiveTab('health');
      setHealthFocusRequest({ section: 'vitals', nonce: Date.now() });
      setManualScene(null);
      if (user?.emailVerified && !advisorAnalyzing) {
        void handleRunAdvisor();
      }
      window.setTimeout(() => {
        const el = document.getElementById('ai-health-advisor');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    },
    [advisorAnalyzing, handleRunAdvisor, user?.emailVerified]
  );

  const handleOpenPartnersHub = useCallback((sectionId?: string) => {
    setActiveTab('sync');
    setSyncSection('partners');
    setManualScene(null);
    window.setTimeout(() => {
      if (sectionId) {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 100);
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-[#F6F5EF] text-[#343B35] dark:bg-[#0D1611] dark:text-[#F2F0E8] transition-colors duration-150">
        <SageLoadingMotion
          variant="splash"
          title="Terra Daily"
          message="Preparing your Terra Daily experience..."
          submessage="Checking your account session"
          error={
            authInitTimedOut
              ? 'Checking your account session is taking longer than expected. Please check your internet connection and try again.'
              : null
          }
          onRetry={() => window.location.reload()}
          retryLabel="Retry"
          secondaryAction={{
            label: 'Continue to Sign In',
            onClick: () => {
              setAuthInitTimedOut(false);
              setAuthReady(true);
            },
          }}
        />
      </div>
    );
  }

  if (
    user !== null &&
    user.emailVerified &&
    cloudHydratedUid !== user.uid &&
    syncStatus.syncing &&
    !hydrationWaitExpired
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 bg-[#F6F5EF] text-[#343B35] dark:bg-[#0D1611] dark:text-[#F2F0E8] transition-colors duration-150">
        <SageLoadingMotion
          variant="splash"
          title="Terra Daily"
          message="Preparing your Terra Daily experience..."
          submessage="Syncing your latest wellness data"
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="animate-terra-fade-in">
        <AccountGateScreen
          initialMode={authModalMode}
          prefillEmail={authPrefillEmail}
          guidanceNotice={authGuidanceNotice}
          syncing={syncStatus.syncing}
          error={syncStatus.error}
          defaultDeviceName={settings.deviceName}
          defaultNickname={settings.nickname}
          onClearError={() => {
            setSyncStatus((prev) => ({ ...prev, error: null }));
            setAuthGuidanceNotice(null);
          }}
          onSignInWithApple={(draft, existingOnly) => {
            void handleSignInWithApple(draft, existingOnly);
          }}
          onSignInWithGoogle={(draft, existingOnly) => {
            void handleSignInWithGoogle(draft, existingOnly);
          }}
          onSignInWithEmail={handleSignInWithEmail}
          onSignUpWithEmail={handleSignUpWithEmail}
        />
        <RopeScrollClimber
          enabled={ropeScrollEnabled}
          isMapTab={false}
          forceEnabled
        />
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div
      className={`relative min-h-screen flex flex-col bg-[#F6F5EF] text-[#343B35] dark:bg-[#0D1611] dark:text-[#F2F0E8] transition-colors duration-150 animate-terra-fade-in ${
        activeTab === 'home' ? 'overscroll-x-none' : ''
      }`}
    >
      <StorytellingBackdrop activeTab={activeTab} sceneId={activeSceneId} />

      <div className="relative z-10 min-h-screen flex flex-col">
        <TopNav
          activeTab={activeTab}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            setManualScene(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenDrawer={() => setIsDrawerOpen(true)}
          user={user}
          syncing={syncStatus.syncing}
          lastSyncedAt={syncStatus.lastSyncedAt}
          syncError={syncStatus.error}
          onPrimaryAuthAction={() => {
            if (user) {
              if (!user.emailVerified) {
                setActiveTab('sync');
                setSyncSection('cloud');
                setManualScene(null);
              }
              void handleManualSync();
            } else {
              setSyncStatus((prev) => ({ ...prev, error: null }));
              setAuthGuidanceNotice(null);
              setAuthModalMode('signin');
              setIsAuthModalOpen(true);
            }
          }}
        />

        <WorkspaceToolbar
          selectedDate={selectedDate}
          todayKey={todayKey}
          visibleWeekSunday={visibleWeekSunday}
          activeDates={activeDates}
          onSelectDate={(dk) => {
            setSelectedDate(dk);
          }}
          onChangeWeekSunday={setVisibleWeekSunday}
          onOpenFullCalendar={() => setIsFullCalendarOpen(true)}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          onOpenSage={handleOpenSageCenter}
          lastSyncedAt={syncStatus.lastSyncedAt}
          isSignedIn={Boolean(user)}
        />

        <NotificationCenterBanner
          notifications={notifications}
          onDismiss={(id) =>
            setNotifications((prev) => prev.filter((n) => n.id !== id))
          }
          onSnoozeAlarm={handleSnoozeAlarm}
          onResetRestBreak={(id) => handleResetRestTimer(id)}
          onOpenHealthAdvisor={handleOpenHealthAdvisor}
          onOpenGoals={handleOpenGoalsFromBanner}
          onAskSageAboutGoals={(id) => {
            setNotifications((prev) => prev.filter((n) => n.id !== id));
            handleAskSageAboutGoal();
          }}
        />

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-12 space-y-6">
          {user &&
            user.emailVerified &&
            cloudHydratedUid !== user.uid &&
            syncStatus.syncing &&
            hydrationWaitExpired && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/90 dark:bg-[#132018]/90 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3 text-xs animate-terra-fade-in"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <SageLoadingMotion variant="compact" />
                  <span className="font-medium text-[#284B38] dark:text-[#F2F0E8] truncate">
                    Still syncing your cloud data in the background...
                  </span>
                </div>
                <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                  You can keep exploring
                </span>
              </div>
            )}

          {user && user.emailVerified && syncStatus.error && activeTab === 'home' && (
            <div
              role="alert"
              className="rounded-2xl border border-[#B6985A]/50 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs animate-terra-fade-in"
            >
              <div className="min-w-0 flex-1">
                <span className="font-semibold text-[#7E622B] dark:text-[#DBC189]">
                  {syncStatus.errorKind === 'retrying'
                    ? 'Cloud sync retrying: '
                    : 'Cloud sync paused: '}
                </span>
                <span className="text-[#343B35] dark:text-[#DDE3DC]">
                  {syncStatus.error}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleManualSync()}
                  disabled={syncStatus.syncing}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus.syncing ? 'animate-spin' : ''}`} />
                  <span>{syncStatus.syncing ? 'Retrying...' : 'Retry Sync'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSyncStatus((prev) => ({ ...prev, error: null, errorKind: null }))}
                  aria-label="Dismiss sync notice"
                  className="min-h-[44px] min-w-[44px] rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {user && !user.emailVerified && !isOnboardingOpen && activeTab === 'home' && (
            <div className="rounded-2xl border border-[#B6985A]/45 bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                  Verify {user.email ?? 'your email'}
                </span>{' '}
                <span className="text-[#525F54] dark:text-[#A9B7AA]">
                  to finish cloud sync and keep Google / Apple ID sign-in synced next time.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void handleResendVerification()
                      .then((res) => {
                        pushNotification(
                          {
                            kind: 'health',
                            title: res.alreadyVerified
                              ? 'Email already verified'
                              : 'Verification email sent',
                            message: res.alreadyVerified
                              ? 'Your account email is verified — syncing now.'
                              : `Check Inbox or Spam for ${res.sentTo ?? user.email ?? 'your email'}.`,
                          },
                          false
                        );
                        if (res.alreadyVerified) {
                          void handleCheckVerificationAndSync();
                        }
                      })
                      .catch((err) => {
                        setSyncStatus((prev) => ({
                          ...prev,
                          error:
                            err instanceof Error
                              ? err.message
                              : 'Could not resend verification email.',
                        }));
                      });
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={() => void handleCheckVerificationAndSync()}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  I Verified · Sync
                </button>
              </div>
            </div>
          )}

          {activeTab === 'home' && (
            <HomeHubView
              greetingHeadline={greeting.headline}
              callName={callName}
              selectedDate={selectedDate}
              todayKey={todayKey}
              waterIntakeMl={Math.round(homeTotalRawL * 1000)}
              waterGoalMl={Math.round(Math.max(0.5, homeHydrationBand.maxL) * 1000)}
              waterLogCount={selectedDayWaterSummary.count}
              hydrationStatusLabel={homeHydrationBand.statusLabel}
              hydrationStatus={homeHydrationBand.status}
              hydrationRangeMinL={homeHydrationBand.minL}
              hydrationRangeMaxL={homeHydrationBand.maxL}
              effectiveHydrationL={homeEffectiveHydrationL}
              fluidComposition={{
                totalFluidMl: Math.round(homeTotalRawL * 1000),
                alcoholGrams:
                  advisorTelemetry.hydrationBreakdown?.totalAlcoholGrams ?? 0,
                sugarGrams:
                  advisorTelemetry.hydrationBreakdown?.estimatedFluidSugarG ?? 0,
                caffeineMg:
                  advisorTelemetry.hydrationBreakdown?.totalCaffeineMg ?? 0,
                medicalRecord,
              }}
              profileGender={wellnessProfile.sex}
              hasBodyMeasurements={
                wellnessProfile.weightKg > 0 && wellnessProfile.heightCm > 0
              }
              caloriesLoggedKcal={myTodayCaloriesTaken}
              caloriesBurntKcal={myTodayCaloriesBurnt}
              bmrKcal={homeBmrKcal}
              calorieGoalMode={settings.calorieGoalMode}
              mealLogCount={selectedDayMealCount}
              recentMeals={sortCalorieLogsNewestFirst(
                calorieLogs.filter(
                  (l) => l.dateKey === selectedDate && l.entryType === 'intake'
                )
              ).slice(0, 4)}
              steps={activeSnapshot?.totalSteps ?? 0}
              stepGoal={settings.dailyStepGoal}
              distanceKm={
                isHistoricalHomeDate
                  ? activeSnapshot?.distanceKm ?? 0
                  : widgetTodayDistanceKm
              }
              weather={weather}
              bannerSlot={
                <StorytellingBanner
                  activeTab={activeTab}
                  sceneId={activeSceneId}
                  onSelectScene={(id) => setManualScene(id)}
                  greetingHeadline={greeting.headline}
                  palMessage={palMessage}
                  affirmationText={
                    settings.dailyAffirmation.trim().length > 0 &&
                    (!settings.dailyAffirmationDateKey ||
                      settings.dailyAffirmationDateKey === selectedDate)
                      ? settings.dailyAffirmation
                      : ''
                  }
                  slides={sageTelemetrySlides}
                  onSlideAction={handleBannerSlideAction}
                  showBodyMeasurementPrompt={
                    !(wellnessProfile.weightKg > 0 && wellnessProfile.heightCm > 0)
                  }
                  onOpenBodyMeasurement={() => {
                    setActiveTab('health');
                    setManualScene(null);
                    setHealthFocusRequest({ section: 'body', nonce: Date.now() });
                    window.setTimeout(() => {
                      document
                        .getElementById('body-metrics-calculator')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 140);
                  }}
                />
              }
              onLogWater={() => {
                setActiveTab('health');
                setManualScene(null);
                setHealthFocusRequest({ section: 'hydration', nonce: Date.now() });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onQuickAddWater={(amountMl) => {
                const now = new Date();
                const timeHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
                  now.getMinutes()
                ).padStart(2, '0')}`;
                return handleAddWaterLog({
                  dateKey: selectedDate,
                  amountMl,
                  drinkLabel: 'Water',
                  fluidCategory: 'plain_water',
                  timeHHMM,
                  notes: '',
                });
              }}
              onLogMeal={() => {
                setActiveTab('health');
                setManualScene(null);
                setHealthFocusRequest({ section: 'calories', nonce: Date.now() });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenMealHistory={(editLogId) => {
                setActiveTab('health');
                setManualScene(null);
                setHealthFocusRequest({
                  section: 'calories',
                  openSavedLogs: true,
                  editLogId,
                  filter: 'all',
                  nonce: Date.now(),
                });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenBodyMeasurement={() => {
                setActiveTab('health');
                setManualScene(null);
                setHealthFocusRequest({ section: 'body', nonce: Date.now() });
                window.setTimeout(() => {
                  document
                    .getElementById('body-metrics-calculator')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 140);
              }}
              onOpenTool={(tab) => {
                setActiveTab(tab);
                setManualScene(null);
                if (tab === 'health') {
                  setHealthFocusRequest(null);
                }
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {activeTab !== 'home' && (() => {
            const currentToolMeta = ALL_TOOL_METADATA.find((t) => t.id === activeTab);
            if (!currentToolMeta) return null;
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B]">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('home');
                      setManualScene(null);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    aria-label="Back to Home"
                    title="Back to Home"
                    className="min-h-[44px] min-w-[44px] rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Home className="w-4 h-4 shrink-0" />
                  </button>

                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={TOOL_IMAGES[activeTab].src}
                      alt={TOOL_IMAGES[activeTab].alt}
                      referrerPolicy="no-referrer"
                      className={`w-10 h-10 object-cover shrink-0 ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] ${
                        activeTab === 'sage' ? 'rounded-full' : 'rounded-xl'
                      }`}
                    />
                    <div className="min-w-0">
                      <h1 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] truncate">
                        {currentToolMeta.title}
                      </h1>
                      <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                        {currentToolMeta.subtitle}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {activeTab === 'sage' && (
            <SageSanctuaryView
              telemetry={advisorTelemetry}
              chatMessages={activeAdvisorMessages}
              savedSessions={savedSageSessions}
              isOnline={isOnline}
              savedChatsRefreshing={savedChatsRefreshing}
              chatLoading={advisorChatLoading}
              chatError={advisorChatError}
              sageAuthState={sageAuthState}
              onRequireSignIn={() => {
                setSyncStatus((prev) => ({ ...prev, error: null }));
                setAuthGuidanceNotice(null);
                setAuthModalMode('signin');
                setIsAuthModalOpen(true);
              }}
              onRequireEmailVerification={() => {
                setActiveTab('sync');
                setSyncSection('cloud');
                setManualScene(null);
              }}
              onSendMessage={(msg, opts) => {
                void handleSendAdvisorMessage(msg, {
                  ...opts,
                  chatScope: 'sanctuary',
                });
              }}
              onExecuteSageAction={handleExecuteSageAction}
              onClearChatError={() => setAdvisorChatError(null)}
              onArchiveChat={handleArchiveSageChat}
              onRefreshSavedChats={() => {
                void handleRefreshSavedSageChats();
              }}
              onNavigateTab={(tab) => {
                setActiveTab(tab);
                setManualScene(null);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          )}

          {activeTab === 'health' && activeSnapshot && (
          <HealthSensorsView
            snapshot={activeSnapshot}
            yesterdaySnapshot={
              dateKeys.length >= 2
                ? snapshots[dateKeys[dateKeys.length - 2]] ?? null
                : null
            }
            settings={settings}
            todayKey={latestDayKey}
            dailyTasks={plannerTasks}
            caloriesBurntOnly={myTodayCaloriesBurnt}
            stepsToday={activeSnapshot.totalSteps}
            distanceKmToday={
              isHistoricalHomeDate
                ? activeSnapshot.distanceKm
                : widgetTodayDistanceKm
            }
            waterIntakeMl={selectedDayWaterSummary.totalMl}
            weather={weather}
            continuousScreenMinutes={continuousScreenMinutes}
            notificationPermission={notifPermission}
            onGrantWidgetAccess={handleGrantWidgetAccess}
            onRequestLockScreenPermission={() => {
              void handleRequestLockScreenPermission();
            }}
            onRevokeWidgetAccess={handleRevokeWidgetAccess}
            onOpenGuide={() => {
              setActiveTab('guide');
              setManualScene(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            sensors={sensorMetrics}
            sensorNotice={sensorNotice}
            sensorErrorSource={sensorErrorSource}
            browserNeedsMotionTap={browserNeedsMotionTap}
            onEnableAccelerometer={() => {
              void enableAccelerometer(false);
            }}
            profile={wellnessProfile}
            calorieLogs={calorieLogs}
            advisorTelemetry={advisorTelemetry}
            advisorAnalysis={activeAdvisorAnalysis}
            advisorReportFreshness={advisorReportFreshness}
            advisorAnalyzing={advisorAnalyzing}
            advisorError={advisorError}
            advisorMessages={activeAdvisorMessages}
            savedSageSessions={savedSageSessions}
            isOnline={isOnline}
            savedChatsRefreshing={savedChatsRefreshing}
            onArchiveSageChat={handleArchiveSageChat}
            onRefreshSavedSageChats={() => {
              void handleRefreshSavedSageChats();
            }}
            advisorChatLoading={advisorChatLoading}
            advisorChatError={advisorChatError}
            onRunAdvisor={() => {
              void handleRunAdvisor();
            }}
            onSendAdvisorMessage={(msg, opts) => {
              void handleSendAdvisorMessage(msg, opts);
            }}
            onExecuteSageAction={handleExecuteSageAction}
            onClearChatError={() => setAdvisorChatError(null)}
            onToggleAccelerometer={toggleAccelerometer}
            onRetryAccelerometer={() => {
              void retryAccelerometer();
            }}
            onToggleGps={toggleGps}
            onRetryGps={retryGps}
            onConnectBleHr={connectHeartRateSensor}
            onAddManualSteps={recordManualSteps}
            onSyncHealthStore={() => {
              void syncHealthStore();
            }}
            onRetryFailedSensor={retryFailedSensor}
            onClearSensorNotice={clearSensorNotice}
            onImportAppleHealth={handleImportAppleHealth}
            onOpenGearPicks={() => handleOpenPartnersHub('gear-picks')}
            onSaveProfile={handleSaveProfile}
            onAddCalorieLog={handleAddCalorieLog}
            onUpdateCalorieLog={handleUpdateCalorieLog}
            onRetryCalorieLogSync={handleRetryCalorieLogSync}
            calorieSyncStates={calorieSyncStates}
            onDeleteCalorieLog={handleDeleteCalorieLog}
            sleepLogs={sleepLogs}
            sleepSyncStates={sleepSyncStates}
            onAddSleepLog={handleAddSleepLog}
            onUpdateSleepLog={handleUpdateSleepLog}
            onDeleteSleepLog={handleDeleteSleepLog}
            onRetrySleepLogSync={handleRetrySleepLogSync}
            waterLogs={waterLogs}
            onAddWaterLog={handleAddWaterLog}
            onUpdateWaterLog={handleUpdateWaterLog}
            onDeleteWaterLog={handleDeleteWaterLog}
            mealTimetable={mealTimetable}
            onSaveMealTimetableEntry={handleSaveMealTimetableEntry}
            onDeleteMealTimetableEntry={handleDeleteMealTimetableEntry}
            onApplyMealTimetablePlan={handleApplyMealTimetablePlan}
            onUpdateCalorieGoalMode={handleUpdateCalorieGoalMode}
            onUpdateWaterGoal={handleUpdateWaterGoal}
            measurementLogs={measurementLogs}
            onAddMeasurementLog={handleAddMeasurementLog}
            onDeleteMeasurementLog={handleDeleteMeasurementLog}
            medicalRecord={medicalRecord}
            onSaveMedicalRecord={handleSaveMedicalRecord}
            onClearMedicalRecord={handleClearMedicalRecord}
            sageAuthState={sageAuthState}
            onRequireSignIn={() => {
              setSyncStatus((prev) => ({ ...prev, error: null }));
              setAuthGuidanceNotice(null);
              setAuthModalMode('signin');
              setIsAuthModalOpen(true);
            }}
            onRequireEmailVerification={() => {
              setActiveTab('sync');
              setSyncSection('cloud');
              setManualScene(null);
            }}
            checkupFocusRequest={healthFocusRequest}
          />
        )}

          {activeTab === 'maps' && (
            <Suspense fallback={<MapLoadingSkeleton />}>
              <WorldMapsView
                profile={wellnessProfile}
                sensors={sensorMetrics}
                weather={weather}
                preferredName={callName}
                theme={settings.theme}
                sageAuthState={sageAuthState}
                onRequireSignIn={() => {
                  setSyncStatus((prev) => ({ ...prev, error: null }));
                  setAuthGuidanceNotice(null);
                  setAuthModalMode('signin');
                  setIsAuthModalOpen(true);
                }}
                onRequireEmailVerification={() => {
                  setActiveTab('sync');
                  setSyncSection('cloud');
                  setManualScene(null);
                }}
                onBackToSage={() => {
                  handleOpenSageCenter();
                }}
              />
            </Suspense>
          )}

          {activeTab === 'apps' && activeSnapshot && (
          <AppAnalyticsView
            snapshot={activeSnapshot}
            appUsages={activeApps}
            trackedApps={trackedApps}
            settings={settings}
            onUpdateAppLimits={handleUpdateAppLimits}
            onOpenLogModal={() => setIsLogModalOpen(true)}
          />
        )}

        {activeTab === 'weather' && (
          <WeatherGearView
            profile={wellnessProfile}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            sensors={sensorMetrics}
            telemetry={advisorTelemetry}
            viewingCity={previewWeatherLocation?.city ?? null}
            onResetToLockedLocation={() => setPreviewWeatherLocation(null)}
            onSelectWeatherCity={(city, lat, lon) => {
              if (wellnessProfile.weatherLocationLocked) {
                setPreviewWeatherLocation({ city, lat, lon });
                return;
              }
              handleSaveProfile({
                ...wellnessProfile,
                weatherCity: city,
                weatherLat: lat,
                weatherLon: lon,
              });
            }}
            onUseGpsWeather={handleUseGpsWeather}
            onRefreshWeatherAndNotify={() => {
              void loadWeather(
                activeWeatherLocation.lat,
                activeWeatherLocation.lon,
                activeWeatherLocation.city,
                true
              );
            }}
            onOpenMaps={() => {
              setActiveTab('maps');
              setManualScene(null);
            }}
          />
        )}

        {activeTab === 'permissions' && (
          <PermissionsSyncView
            permissions={phonePermissions}
            statusMessage={phonePermMessage}
            syncBusy={phoneSyncBusy}
            onPermitBackgroundSteps={() => {
              void handlePermitBackgroundSteps();
            }}
            onPermitUsageAccess={() => {
              void handlePermitUsageAccess();
            }}
            onSyncPhoneUsage={() => {
              void refreshPhoneIntegrationAndSync(true);
            }}
            onPermitNotifications={() => {
              void handleRequestNotifications();
            }}
            onPermitLocation={() => {
              if (!sensorMetrics.gpsActive) {
                toggleGps();
              }
              handleUseGpsWeather();
              void getPhonePermissionStatus(user?.uid).then(setPhonePermissions);
            }}
            onOpenSystemAppSettings={() => {
              void handleOpenSystemAppSettings();
            }}
            onOpenImportUsage={() => setIsLogModalOpen(true)}
          />
        )}

        {activeTab === 'planner' && activeSnapshot && (
          <DailyPlannerView
            selectedDate={selectedDate}
            snapshot={activeSnapshot}
            tasks={plannerTasks}
            longTermGoals={longTermGoals}
            focusRequest={plannerFocusRequest}
            profile={wellnessProfile}
            settings={settings}
            weather={weather}
            weatherLoading={weatherLoading}
            weatherError={weatherError}
            continuousScreenMinutes={continuousScreenMinutes}
            notificationPermission={notifPermission}
            onRequestNotificationPermission={() => {
              void handleRequestNotifications();
            }}
            onSaveAffirmation={handleSaveAffirmation}
            onGrantWidgetAccess={handleGrantWidgetAccess}
            onRequestLockScreenPermission={() => {
              void handleRequestLockScreenPermission();
            }}
            onAddTask={handleAddPlannerTask}
            onToggleTaskComplete={handleToggleTaskComplete}
            onToggleTaskAlarm={handleToggleTaskAlarm}
            onDeleteTask={handleDeleteTask}
            onAddLongTermGoal={handleAddLongTermGoal}
            onUpdateLongTermGoal={handleUpdateLongTermGoal}
            onDeleteLongTermGoal={handleDeleteLongTermGoal}
            onTriggerWeeklyGoalReminder={() => fireWeeklyGoalReminder(true)}
            onAskSageAboutGoal={(goal) => handleAskSageAboutGoal(goal)}
            onTestAlarm={() => {
              playAlarmChime();
              pushNotification({
                kind: 'alarm',
                title: 'Terra Daily Alarm Test',
                message: 'Task alarms and notification chimes are active on this device.',
              });
            }}
            onResetRestTimer={() => handleResetRestTimer()}
            onSimulateTwelveHourScreen={handleSimulateTwelveHourScreen}
            onSelectWeatherCity={(city, lat, lon) => {
              if (wellnessProfile.weatherLocationLocked) {
                setPreviewWeatherLocation({ city, lat, lon });
                return;
              }
              handleSaveProfile({
                ...wellnessProfile,
                weatherCity: city,
                weatherLat: lat,
                weatherLon: lon,
              });
            }}
            onUseGpsWeather={handleUseGpsWeather}
            onRefreshWeatherAndNotify={() => {
              void loadWeather(
                activeWeatherLocation.lat,
                activeWeatherLocation.lon,
                activeWeatherLocation.city,
                true
              );
            }}
            onOpenGearPicks={() => handleOpenPartnersHub('gear-picks')}
          />
        )}

        {activeTab === 'friends' && (
          <FriendsView
            user={user}
            settings={settings}
            dateKey={selectedDate}
            sharing={friendSharing}
            myCaloriesTaken={myTodayCaloriesTaken}
            myCaloriesBurnt={myTodayCaloriesBurnt}
            myMealHighlight={myLatestMealHighlight}
            mySteps={activeSnapshot?.totalSteps ?? 0}
            myScreenMinutes={activeSnapshot?.totalScreenMinutes ?? 0}
            onUpdateSharing={handleUpdateFriendSharing}
            onRequireSignIn={() => {
              setSyncStatus((prev) => ({ ...prev, error: null }));
              setAuthModalMode('signin');
              setIsAuthModalOpen(true);
            }}
            onRequireEmailVerification={() => {
              setActiveTab('sync');
              setSyncSection('cloud');
              setManualScene(null);
            }}
          />
        )}

        {activeTab === 'weekly' && (
          <WeeklyReportView
            dateKeys={dateKeys}
            snapshots={snapshots}
            appUsagesByDate={appUsagesByDate}
            settings={settings}
            calorieLogs={calorieLogs}
            waterLogs={waterLogs}
            sleepLogs={sleepLogs}
            longitudinalSummary={advisorTelemetry.longitudinalSummary}
          />
        )}

        {activeTab === 'sync' && (
          <CloudSyncView
            user={user}
            authReady={authReady}
            settings={settings}
            syncStatus={syncStatus}
            activeSection={syncSection}
            onSelectSection={setSyncSection}
            callName={callName}
            weather={weather}
            sensors={sensorMetrics}
            telemetry={advisorTelemetry}
            onSyncNativeHealth={() => {
              void syncHealthStore();
            }}
            onOpenAuthModal={(mode) => {
              setSyncStatus((prev) => ({ ...prev, error: null }));
              setAuthGuidanceNotice(null);
              setAuthPrefillEmail('');
              setAuthModalMode(mode);
              setIsAuthModalOpen(true);
            }}
            onSignInWithApple={() => {
              void handleSignInWithApple(undefined, true);
            }}
            onSignInWithGoogle={() => {
              void handleSignInWithGoogle(undefined, true);
            }}
            onSwitchToGoogle={() => {
              void handleAddGoogleAccount();
            }}
            onResendVerification={handleResendVerification}
            onCheckVerificationAndSync={handleCheckVerificationAndSync}
            onSignOut={handleSignOut}
            onManualSync={handleManualSync}
            onSaveProfileAndSettings={handleSaveProfileAndSettings}
            onResetLocalDataset={handleResetDataset}
            onOpenSettings={() => {
              setActiveTab('settings');
              setManualScene(null);
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={user}
            authReady={authReady}
            settings={settings}
            wellnessProfile={wellnessProfile}
            syncStatus={syncStatus}
            savedAccounts={savedAccounts}
            notificationPermission={notifPermission}
            onSaveProfileAndSettings={handleSaveProfileAndSettings}
            onUpdateAccountEmail={handleUpdateAccountEmail}
            hasPasswordProvider={userHasPasswordProvider(user)}
            onSetOrUpdatePassword={handleSetOrUpdatePassword}
            onDeleteAccount={handleDeleteAccount}
            onOpenMeasurementHistory={() => {
              setActiveTab('health');
              setHealthFocusRequest({ section: 'sensors', nonce: Date.now() });
              setManualScene(null);
              window.setTimeout(() => {
                document
                  .getElementById('measurement-history')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }, 120);
            }}
            onRequestLockScreenPermission={() => {
              void handleRequestLockScreenPermission();
            }}
            onOpenAuthModal={(mode, prefillEmail) => {
              void handleOpenSettingsAuthModal(mode, prefillEmail);
            }}
            onAddGoogleAccount={() => {
              void handleAddGoogleAccount();
            }}
            onAddAppleAccount={() => {
              void handleAddAppleAccount();
            }}
            onSwitchSavedAccount={(account) => {
              void handleSwitchSavedAccount(account);
            }}
            onRemoveSavedAccount={handleRemoveSavedAccount}
            onSignOut={handleSignOut}
            onManualSync={handleManualSync}
            onResendVerification={handleResendVerification}
            onCheckVerificationAndSync={handleCheckVerificationAndSync}
            onRequestNotifications={() => {
              void handleRequestNotifications();
            }}
            onResetAllTelemetryToZero={handleResetDataset}
            phonePermissions={phonePermissions}
            phonePermMessage={phonePermMessage}
            phoneSyncBusy={phoneSyncBusy}
            onPermitBackgroundSteps={() => {
              void handlePermitBackgroundSteps();
            }}
            onPermitUsageAccess={() => {
              void handlePermitUsageAccess();
            }}
            onSyncPhoneUsage={() => {
              void refreshPhoneIntegrationAndSync(true);
            }}
            onPermitLocation={() => {
              if (!sensorMetrics.gpsActive) {
                toggleGps();
              }
              handleUseGpsWeather();
              void getPhonePermissionStatus(user?.uid).then(setPhonePermissions);
            }}
            onOpenSystemAppSettings={() => {
              void handleOpenSystemAppSettings();
            }}
            ropeScrollEnabled={ropeScrollEnabled}
            onToggleRopeScroll={setRopeScrollEnabled}
            onReopenOnboarding={() => setIsOnboardingOpen(true)}
          />
        )}

        {activeTab === 'guide' && (
          <AppGuideView
            onNavigateTab={(tab) => {
              setActiveTab(tab);
              setManualScene(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAskSageTopic={(prompt) => {
              setActiveTab('sage');
              setManualScene(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
              if (!user) {
                setSyncStatus((prev) => ({ ...prev, error: null }));
                setAuthGuidanceNotice(null);
                setAuthModalMode('signin');
                setIsAuthModalOpen(true);
              } else if (user.emailVerified && !advisorChatLoading) {
                void handleSendAdvisorMessage(prompt, { chatScope: 'sanctuary' });
              }
            }}
          />
        )}
        </main>

        <footer className="border-t border-amber-700/15 dark:border-emerald-900/70 bg-[#FAF8F3]/85 dark:bg-[#07120C]/85 backdrop-blur-md pb-6">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div>
              Terra Daily · 100% Free Core Forever · Zero Health Data Sold
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => handleOpenPartnersHub('gear-picks')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                Gear Picks
              </button>
              <button
                type="button"
                onClick={() => handleOpenPartnersHub('terra-plus')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                Terra Plus Add-Ons
              </button>
              <button
                type="button"
                onClick={() => handleOpenPartnersHub('team-licensing')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                Gyms &amp; Teams
              </button>
              <button
                type="button"
                onClick={() => handleOpenPartnersHub('supporter-jar')}
                className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline"
              >
                Support Terra Daily
              </button>
              <button
                type="button"
                onClick={() => handleOpenPartnersHub('native-capabilities')}
                className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
              >
                iOS &amp; Android Bridge
              </button>
            </div>
          </div>
        </footer>
      </div>

      {isLogModalOpen && (
        <LogUsageModal
          trackedApps={trackedApps}
          selectedDate={selectedDate}
          onClose={() => setIsLogModalOpen(false)}
          onLogAppSession={handleLogAppSession}
          onImportEntries={handleImportEntries}
        />
      )}

      <FullCalendarModal
        isOpen={isFullCalendarOpen}
        selectedDate={selectedDate}
        todayKey={todayKey}
        initialFocusDate={visibleWeekSunday}
        activeDates={activeDates}
        onSelectDate={(dk) => {
          setSelectedDate(dk);
          setVisibleWeekSunday(getWeekSundayDateKey(dk));
        }}
        onClose={() => setIsFullCalendarOpen(false)}
      />

      <AuthModal
        isOpen={isAuthModalOpen && !user}
        initialMode={authModalMode}
        prefillEmail={authPrefillEmail}
        guidanceNotice={authGuidanceNotice}
        syncing={syncStatus.syncing}
        error={syncStatus.error}
        defaultDeviceName={settings.deviceName}
        defaultNickname={settings.nickname}
        onClose={() => {
          setIsAuthModalOpen(false);
          setAuthPrefillEmail('');
          setAuthGuidanceNotice(null);
        }}
        onClearError={() => {
          setSyncStatus((prev) => ({ ...prev, error: null }));
          setAuthGuidanceNotice(null);
        }}
        onSignInWithApple={(draft, existingOnly) => {
          void handleSignInWithApple(draft, existingOnly);
        }}
        onSignInWithGoogle={(draft, existingOnly) => {
          void handleSignInWithGoogle(draft, existingOnly);
        }}
        onSaveLocalProfile={handleSaveLocalProfile}
        onSignInWithEmail={handleSignInWithEmail}
        onSignUpWithEmail={handleSignUpWithEmail}
        onOpenCloudTab={() => {
          setActiveTab('settings');
          setManualScene(null);
        }}
      />

      <NavigationDrawer
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          setManualScene(null);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        user={user}
        settings={settings}
        syncStatus={syncStatus}
        stepsToday={widgetTodaySteps}
        caloriesBurnt={widgetTodayCaloriesBurnt}
        screenMinutes={activeSnapshot?.totalScreenMinutes ?? 0}
        waterIntakeMl={todayWaterIntakeMl}
        pendingTasksCount={
          plannerTasks.filter((t) => t.dateKey === latestDayKey && !t.completed).length
        }
        onOpenAuth={() => {
          if (user && !user.emailVerified) {
            setActiveTab('sync');
            setSyncSection('cloud');
            setManualScene(null);
          } else {
            setSyncStatus((prev) => ({ ...prev, error: null }));
            setAuthGuidanceNotice(null);
            setAuthModalMode('signin');
            setIsAuthModalOpen(true);
          }
        }}
        onEditOnboarding={() => setIsOnboardingOpen(true)}
        onSignOut={() => {
          void handleSignOut();
        }}
      />

      <RopeScrollClimber
        enabled={ropeScrollEnabled}
        isMapTab={activeTab === 'maps'}
        forceEnabled={isOnboardingOpen}
      />

      <OnboardingFlow
        open={isOnboardingOpen}
        settings={settings}
        wellnessProfile={wellnessProfile}
        phonePermissions={phonePermissions}
        gpsActive={sensorMetrics.gpsActive}
        notificationPermission={notifPermission}
        requireCompletion={!settings.onboardingCompleted}
        needsEmailVerification={Boolean(user && !user.emailVerified)}
        onPermitBackgroundSteps={() => {
          void handlePermitBackgroundSteps();
        }}
        onPermitLocation={() => {
          if (!sensorMetrics.gpsActive) {
            toggleGps();
          }
          handleUseGpsWeather();
          void getPhonePermissionStatus(user?.uid).then(setPhonePermissions);
        }}
        onPermitNotifications={() => {
          void handleRequestNotifications();
        }}
        onPermitUsageAccess={() => {
          void handlePermitUsageAccess();
        }}
        onToggleWidgetAffirmation={(allowed) => {
          setSettings((prev) => ({ ...prev, affirmationWidgetAllowed: allowed }));
        }}
        onToggleLockScreenAffirmation={(allowed) => {
          setSettings((prev) => ({ ...prev, lockScreenAffirmationAllowed: allowed }));
        }}
        onCompleteOnboarding={(payload) => {
          void handleCompleteOnboarding(payload);
        }}
        onSkipOnboarding={handleSkipOnboarding}
      />

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardShell />
    </ErrorBoundary>
  );
}
