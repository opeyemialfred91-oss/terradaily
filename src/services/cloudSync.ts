import {
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  query,
  QueryDocumentSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  ensureFreshVerifiedToken,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { inferFluidCategory } from '../lib/fluidClassification';
import {
  OwnershipMismatchError,
  runWithSingleTokenRefreshRetry,
} from './firestoreRetryPolicy';
import { DEFAULT_USER_SETTINGS, formatDateKey } from '../lib/seedData';
import {
  buildPriorityDateKeys,
  DAILY_SNAPSHOT_MAX_PAGES,
  DAILY_SNAPSHOT_PAGE_SIZE,
  fetchSnapshotsWithPriority,
  isSnapshotEffectivelyZero,
  normalizeSnapshotRecord,
  reconcileSnapshotWithCloud,
  type SnapshotMetaEntry,
  type SnapshotWriteResult,
} from './stage13SnapshotSyncCore';
import {
  buildNextSyncMetaAfterMerge,
  buildSanitizedCalorieLogData,
  buildSanitizedSleepLogData,
  CALORIE_LOG_MAX_PAGES,
  CALORIE_LOG_PAGE_SIZE,
  clearLocalTelemetryStorage,
  clearPendingStage12Id,
  dedupeCalorieLogs,
  dedupeSleepLogs,
  extractFirestoreTimestampMs,
  fetchPaginatedRecords,
  isValidCalorieLogId,
  isValidSleepLogId,
  loadLocalStage12Telemetry,
  mergeCalorieLogsWithCloud,
  mergeSleepLogsWithCloud,
  migrateGuestRecordsToAccount,
  normalizeLocalSyncMetadata,
  readCalorieLogFromDoc,
  readSleepLogFromDoc,
  recordPendingStage12Delete,
  recordPendingStage12Upsert,
  replayPendingStage12SyncWithHandlers,
  saveLocalStage12Telemetry,
  SLEEP_LOG_MAX_PAGES,
  SLEEP_LOG_PAGE_SIZE,
  sortCalorieLogsDeterministically,
  sortSleepLogsDeterministically,
  TERRA_LOCAL_STORAGE_KEY,
  type CalorieLogSyncStatus,
  type LocalSyncMetadata,
  type SanitizedCalorieLogData,
  type SanitizedSleepLogData,
  type SleepLogSyncStatus,
  type StorageLike,
} from './stage12SyncCore';
import {
  buildSanitizedMealTimetableData,
  MEAL_TIMETABLE_COLLECTION,
  MEAL_TIMETABLE_QUERY_LIMIT,
  readMealTimetableFromDoc,
  syncMealTimetableChangesWithDeps,
} from './mealTimetableSyncCore';
import {
  buildSanitizedMedicalRecordData,
  MEDICAL_RECORDS_COLLECTION,
  readMedicalRecordFromDoc,
} from './medicalRecordSyncCore';
import { hasMedicalRecordData, PRIMARY_MEDICAL_RECORD_ID } from '../lib/medicalRecords';
import { sortMealTimetableEntries } from '../lib/mealTimetable';
import {
  AdvisorChatMessage,
  AppCategory,
  AppDailyUsage,
  CalorieLog,
  DailySnapshot,
  HealthAdvisorAnalysis,
  HealthAdvisorFlag,
  LongTermGoal,
  LongTermGoalCategory,
  MealTimetableEntry,
  MeasurementLog,
  MedicalRecord,
  PlannerTask,
  SavedSageReport,
  SleepLog,
  TrackedAppConfig,
  UserSettings,
  WaterLog,
  WellnessProfile,
} from '../types/telemetry';
import { deriveDefaultFriendCode, sha256Hex } from './friendsService';

export {
  buildNextSyncMetaAfterMerge,
  CALORIE_LOG_MAX_PAGES,
  CALORIE_LOG_PAGE_SIZE,
  clearPendingStage12Id,
  dedupeCalorieLogs,
  dedupeSleepLogs,
  extractFirestoreTimestampMs,
  fetchPaginatedRecords,
  isValidCalorieLogId,
  isValidSleepLogId,
  loadLocalStage12Telemetry,
  mergeCalorieLogsWithCloud,
  mergeSleepLogsWithCloud,
  migrateGuestRecordsToAccount,
  normalizeLocalSyncMetadata,
  readCalorieLogFromDoc,
  readSleepLogFromDoc,
  recordPendingStage12Delete,
  recordPendingStage12Upsert,
  saveLocalStage12Telemetry,
  SLEEP_LOG_MAX_PAGES,
  SLEEP_LOG_PAGE_SIZE,
  sortCalorieLogsDeterministically,
  sortSleepLogsDeterministically,
  TERRA_LOCAL_STORAGE_KEY,
  type CalorieLogSyncStatus,
  type LocalSyncMetadata,
  type SanitizedCalorieLogData,
  type SanitizedSleepLogData,
  type SleepLogSyncStatus,
  type StorageLike,
};

const VALID_APP_CATEGORIES: AppCategory[] = [
  'Social',
  'Productivity',
  'Streaming',
  'Messaging',
  'Navigation',
  'Fitness',
  'Gaming',
  'Utilities',
];

const confirmedUserRootUids = new Set<string>();

export function clearConfirmedUserRoots(): void {
  confirmedUserRootUids.clear();
}

function clamp(value: unknown, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function cleanNonEmpty(value: string | undefined | null, maxLen: number, fallback: string): string {
  const trimmed = (typeof value === 'string' ? value : '').trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function safeDateKeyOrToday(value: string | undefined | null): string {
  const trimmed = (typeof value === 'string' ? value : '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? trimmed
    : formatDateKey(new Date());
}

function normalizeHourlyArray(arr: unknown): number[] {
  const result = new Array<number>(24).fill(0);
  if (!Array.isArray(arr)) return result;
  for (let i = 0; i < 24; i += 1) {
    const val = Number(arr[i] ?? 0);
    result[i] =
      Number.isFinite(val) && val >= 0
        ? Math.min(500000, Math.round(val * 10) / 10)
        : 0;
  }
  return result;
}

export function sanitizeUserSettings(
  settings: UserSettings,
  uid: string
): Omit<UserSettings, 'uid'> & { uid: string; updatedAt: ReturnType<typeof serverTimestamp> } {
  const cleanBirthday = (typeof settings.birthday === 'string' ? settings.birthday : '').trim();
  const safeBirthday = /^\d{4}-\d{2}-\d{2}$/.test(cleanBirthday) ? cleanBirthday : '';
  const safeAvatar = (typeof settings.avatarColor === 'string' ? settings.avatarColor : '#10B981')
    .trim()
    .slice(0, 16);
  const rawAffDate = (
    typeof settings.dailyAffirmationDateKey === 'string' ? settings.dailyAffirmationDateKey : ''
  ).trim();
  const safeAffDate = /^\d{4}-\d{2}-\d{2}$/.test(rawAffDate) ? rawAffDate : '';
  return {
    uid,
    dailyStepGoal: Math.round(clamp(settings.dailyStepGoal, 1000, 100000)),
    dailyWaterGoalMl: Math.round(clamp(settings.dailyWaterGoalMl ?? 2500, 500, 10000)),
    dailyScreenLimitMin: Math.round(clamp(settings.dailyScreenLimitMin, 15, 1440)),
    dailyDataCapMb: Math.round(clamp(settings.dailyDataCapMb, 50, 500000)),
    theme: settings.theme === 'dark' ? 'dark' : 'light',
    deviceName: cleanNonEmpty(settings.deviceName, 64, 'Mobile Handset'),
    nickname: (typeof settings.nickname === 'string' ? settings.nickname : '').trim().slice(0, 40),
    phoneNumber: (typeof settings.phoneNumber === 'string' ? settings.phoneNumber : '')
      .trim()
      .slice(0, 32),
    sensorAutoSync: Boolean(settings.sensorAutoSync),
    birthday: safeBirthday,
    bio: (typeof settings.bio === 'string' ? settings.bio : '').trim().slice(0, 200),
    avatarColor: safeAvatar.length >= 4 ? safeAvatar : '#10B981',
    socialInstagram: (
      typeof settings.socialInstagram === 'string' ? settings.socialInstagram : ''
    )
      .trim()
      .slice(0, 80),
    socialX: (typeof settings.socialX === 'string' ? settings.socialX : '').trim().slice(0, 80),
    socialStrava: (typeof settings.socialStrava === 'string' ? settings.socialStrava : '')
      .trim()
      .slice(0, 80),
    socialWebsite: (typeof settings.socialWebsite === 'string' ? settings.socialWebsite : '')
      .trim()
      .slice(0, 120),
    dailyAffirmation: (
      typeof settings.dailyAffirmation === 'string' ? settings.dailyAffirmation : ''
    )
      .trim()
      .slice(0, 240),
    dailyAffirmationDateKey: safeAffDate,
    affirmationWidgetAllowed: Boolean(settings.affirmationWidgetAllowed),
    lockScreenAffirmationAllowed: Boolean(settings.lockScreenAffirmationAllowed),
    sageChatAutoCloseMin: 15,
    sageChatClosedAtMs: Math.max(
      0,
      Math.round(
        typeof settings.sageChatClosedAtMs === 'number' &&
          Number.isFinite(settings.sageChatClosedAtMs)
          ? settings.sageChatClosedAtMs
          : 0
      )
    ),
    avatarPhotoDataUrl: (() => {
      const raw =
        typeof settings.avatarPhotoDataUrl === 'string'
          ? settings.avatarPhotoDataUrl.trim()
          : '';
      return raw.length <= 140000 &&
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)
        ? raw
        : '';
    })(),
    onboardingCompleted: Boolean(settings.onboardingCompleted),
    onboardingGoals: Array.isArray(settings.onboardingGoals)
      ? settings.onboardingGoals
          .filter((g): g is string => typeof g === 'string')
          .map((g) => g.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 8)
      : [],
    calorieGoalMode:
      settings.calorieGoalMode === 'maintain' ||
      settings.calorieGoalMode === 'reduce' ||
      settings.calorieGoalMode === 'increase'
        ? settings.calorieGoalMode
        : '',
    healthCheckInFrequency:
      settings.healthCheckInFrequency === 'hourly' ||
      settings.healthCheckInFrequency === 'daily' ||
      settings.healthCheckInFrequency === 'weekly' ||
      settings.healthCheckInFrequency === 'monthly_yearly'
        ? settings.healthCheckInFrequency
        : '',
    updatedAt: serverTimestamp(),
  };
}

async function ensureUserRootExists(
  uid: string,
  fallbackSettings?: UserSettings
): Promise<void> {
  if (confirmedUserRootUids.has(uid)) return;
  await ensureFreshVerifiedToken().catch(() => false);
  const userRef = doc(db, 'users', uid);
  let lastStage:
    | 'ownership_check'
    | 'ensureUserRootExists:getDoc'
    | 'ensureUserRootExists:setDoc' = 'ownership_check';
  let lastOpType: OperationType = OperationType.GET;

  await runWithSingleTokenRefreshRetry({
    targetUid: uid,
    getCurrentUserUid: () => auth.currentUser?.uid ?? null,
    operation: async () => {
      lastStage = 'ensureUserRootExists:getDoc';
      lastOpType = OperationType.GET;
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        lastStage = 'ensureUserRootExists:setDoc';
        lastOpType = OperationType.WRITE;
        await setDoc(
          userRef,
          sanitizeUserSettings(fallbackSettings ?? { ...DEFAULT_USER_SETTINGS, uid }, uid)
        );
      }
      confirmedUserRootUids.add(uid);
    },
    refreshToken: () => ensureFreshVerifiedToken(auth.currentUser, { forceRefresh: true }),
    onClearRootCache: () => {
      confirmedUserRootUids.delete(uid);
    },
    onFinalError: (error) => {
      if (error instanceof OwnershipMismatchError) {
        handleFirestoreError(error, OperationType.GET, `users/${uid}`, {
          operationStage: 'ownership_check',
        });
      }
      handleFirestoreError(error, lastOpType, `users/${uid}`, {
        operationStage: lastStage,
      });
    },
  });
}

export function sanitizeTrackedApp(app: TrackedAppConfig, uid: string) {
  const safeId =
    String(app.appId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'custom_app';
  const safeColor = (typeof app.accentColor === 'string' ? app.accentColor : '#38BDF8')
    .trim()
    .slice(0, 16);
  return {
    appId: safeId,
    ownerId: uid,
    name: cleanNonEmpty(app.name, 80, 'App'),
    packageName: cleanNonEmpty(app.packageName, 120, 'com.device.app'),
    category: VALID_APP_CATEGORIES.includes(app.category) ? app.category : 'Utilities',
    dailyTimeLimitMin: Math.round(clamp(app.dailyTimeLimitMin, 0, 1440)),
    dailyDataCapMb: Math.round(clamp(app.dailyDataCapMb, 0, 100000)),
    accentColor: safeColor.length >= 4 ? safeColor : '#38BDF8',
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeDailySnapshot(snap: DailySnapshot, uid: string) {
  const rawAvgHr = Number(snap.avgHeartRate);
  const rawRestHr = Number(snap.restingHeartRate);
  return {
    dateKey: safeDateKeyOrToday(snap.dateKey),
    ownerId: uid,
    totalSteps: Math.round(clamp(snap.totalSteps, 0, 250000)),
    distanceKm: Math.round(clamp(snap.distanceKm, 0, 500) * 100) / 100,
    activeMinutes: Math.round(clamp(snap.activeMinutes, 0, 1440)),
    caloriesKcal: Math.round(clamp(snap.caloriesKcal, 0, 25000)),
    avgHeartRate:
      !Number.isFinite(rawAvgHr) || rawAvgHr <= 0
        ? 0
        : Math.round(clamp(rawAvgHr, 30, 240)),
    restingHeartRate:
      !Number.isFinite(rawRestHr) || rawRestHr <= 0
        ? 0
        : Math.round(clamp(rawRestHr, 30, 150)),
    totalScreenMinutes: Math.round(clamp(snap.totalScreenMinutes, 0, 1440)),
    totalMobileDataMb: Math.round(clamp(snap.totalMobileDataMb, 0, 500000) * 10) / 10,
    totalWifiDataMb: Math.round(clamp(snap.totalWifiDataMb, 0, 500000) * 10) / 10,
    hourlySteps: normalizeHourlyArray(snap.hourlySteps),
    hourlyScreenMinutes: normalizeHourlyArray(snap.hourlyScreenMinutes),
    hourlyMobileDataMb: normalizeHourlyArray(snap.hourlyMobileDataMb),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeAppDailyUsage(usage: AppDailyUsage, uid: string) {
  const safeId =
    String(usage.appId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'custom_app';
  return {
    appId: safeId,
    dateKey: safeDateKeyOrToday(usage.dateKey),
    ownerId: uid,
    name: cleanNonEmpty(usage.name, 80, 'App'),
    category: VALID_APP_CATEGORIES.includes(usage.category) ? usage.category : 'Utilities',
    screenMinutes: Math.round(clamp(usage.screenMinutes, 0, 1440)),
    foregroundDataMb: Math.round(clamp(usage.foregroundDataMb, 0, 100000) * 10) / 10,
    backgroundDataMb: Math.round(clamp(usage.backgroundDataMb, 0, 100000) * 10) / 10,
    wifiDataMb: Math.round(clamp(usage.wifiDataMb, 0, 200000) * 10) / 10,
    launches: Math.round(clamp(usage.launches, 0, 2000)),
    hourlyMinutes: normalizeHourlyArray(usage.hourlyMinutes),
    hourlyDataMb: normalizeHourlyArray(usage.hourlyDataMb),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeWellnessProfile(profile: WellnessProfile, uid: string) {
  const safeId =
    String(profile.profileId || 'default')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'default';
  const rawWeight = Number(profile.weightKg);
  const rawHeight = Number(profile.heightCm);
  const rawWaist = Number(profile.waistCm);
  const rawHip = Number(profile.hipCm);
  const rawAge = Number(profile.age);
  return {
    profileId: safeId,
    ownerId: uid,
    weightKg:
      !Number.isFinite(rawWeight) || rawWeight <= 0
        ? 0
        : Math.round(clamp(rawWeight, 20, 400) * 10) / 10,
    heightCm:
      !Number.isFinite(rawHeight) || rawHeight <= 0
        ? 0
        : Math.round(clamp(rawHeight, 80, 260) * 10) / 10,
    waistCm:
      !Number.isFinite(rawWaist) || rawWaist <= 0
        ? 0
        : Math.round(clamp(rawWaist, 30, 250) * 10) / 10,
    hipCm:
      !Number.isFinite(rawHip) || rawHip <= 0
        ? 0
        : Math.round(clamp(rawHip, 40, 250) * 10) / 10,
    age: !Number.isFinite(rawAge) || rawAge <= 0 ? 0 : Math.round(clamp(rawAge, 10, 120)),
    sex:
      profile.sex === 'female'
        ? 'female'
        : profile.sex === 'non-binary'
        ? 'non-binary'
        : 'male',
    weatherCity: cleanNonEmpty(profile.weatherCity, 80, 'London'),
    weatherLat: clamp(profile.weatherLat, -90, 90),
    weatherLon: clamp(profile.weatherLon, -180, 180),
    lockedWeatherCity: cleanNonEmpty(
      profile.lockedWeatherCity || profile.weatherCity,
      80,
      'London'
    ),
    lockedWeatherLat: clamp(
      typeof profile.lockedWeatherLat === 'number'
        ? profile.lockedWeatherLat
        : profile.weatherLat,
      -90,
      90
    ),
    lockedWeatherLon: clamp(
      typeof profile.lockedWeatherLon === 'number'
        ? profile.lockedWeatherLon
        : profile.weatherLon,
      -180,
      180
    ),
    weatherLocationLocked: Boolean(profile.weatherLocationLocked),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizePlannerTask(task: PlannerTask, uid: string) {
  const safeId =
    String(task.taskId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'task';
  return {
    taskId: safeId,
    ownerId: uid,
    dateKey: safeDateKeyOrToday(task.dateKey),
    title: cleanNonEmpty(task.title, 120, 'Task'),
    timeHHMM: /^\d{2}:\d{2}$/.test(String(task.timeHHMM || '')) ? task.timeHHMM : '09:00',
    notes: (typeof task.notes === 'string' ? task.notes : '').trim().slice(0, 240),
    alarmEnabled: Boolean(task.alarmEnabled),
    completed: Boolean(task.completed),
    updatedAt: serverTimestamp(),
  };
}

const VALID_GOAL_CATEGORIES: LongTermGoalCategory[] = [
  'Fitness',
  'Nutrition',
  'Screen Balance',
  'Weight & Body',
  'Habit',
];

export function sanitizeLongTermGoal(goal: LongTermGoal, uid: string) {
  const safeId =
    String(goal.goalId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'goal';
  const periodType = goal.periodType === 'year' ? 'year' : 'month';
  const now = new Date();
  const defaultMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const defaultYearKey = String(now.getFullYear());
  const rawKey = (goal.periodKey || '').trim();
  const periodKey =
    periodType === 'month'
      ? /^\d{4}-\d{2}$/.test(rawKey)
        ? rawKey
        : defaultMonthKey
      : /^\d{4}$/.test(rawKey)
      ? rawKey
      : defaultYearKey;
  const category = VALID_GOAL_CATEGORIES.includes(goal.category)
    ? goal.category
    : 'Habit';
  const status =
    goal.status === 'completed' || goal.status === 'struggling'
      ? goal.status
      : 'on_track';
  const rawWeek = (goal.lastRemindedWeek || '').trim();
  const lastRemindedWeek = /^\d{4}-W\d{2}$/.test(rawWeek) ? rawWeek : '';

  return {
    goalId: safeId,
    ownerId: uid,
    periodType,
    periodKey,
    title: cleanNonEmpty(goal.title, 140, 'Goal'),
    category,
    targetDescription: (goal.targetDescription || '').trim().slice(0, 240),
    progressPct: Math.round(clamp(goal.progressPct, 0, 100)),
    status,
    lastRemindedWeek,
    notes: (goal.notes || '').trim().slice(0, 300),
    updatedAt: serverTimestamp(),
  };
}

export type SanitizedCalorieLogPayload = SanitizedCalorieLogData & {
  updatedAt: ReturnType<typeof serverTimestamp>;
};

export type SanitizedSleepLogPayload = SanitizedSleepLogData & {
  updatedAt: ReturnType<typeof serverTimestamp>;
};

export function sanitizeCalorieLog(
  log: CalorieLog,
  uid: string
): SanitizedCalorieLogPayload {
  return {
    ...buildSanitizedCalorieLogData(log, uid),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeSleepLog(
  log: SleepLog,
  uid: string
): SanitizedSleepLogPayload {
  return {
    ...buildSanitizedSleepLogData(log, uid),
    updatedAt: serverTimestamp(),
  };
}

export function clearLocalTelemetryOnSignOut(storage?: StorageLike | null): void {
  clearConfirmedUserRoots();
  clearLocalTelemetryStorage(storage);
}

export async function replayPendingStage12Sync(params: {
  uid: string;
  localCalorieLogs: CalorieLog[];
  localSleepLogs: SleepLog[];
  meta: LocalSyncMetadata;
  uploadCalorieLog?: (uid: string, log: CalorieLog) => Promise<void>;
  deleteCalorieLog?: (uid: string, logId: string) => Promise<void>;
  uploadSleepLog?: (uid: string, log: SleepLog) => Promise<void>;
  deleteSleepLog?: (uid: string, sleepId: string) => Promise<void>;
}): Promise<{
  calorieStatuses: Record<string, CalorieLogSyncStatus>;
  sleepStatuses: Record<string, SleepLogSyncStatus>;
  nextMeta: LocalSyncMetadata;
}> {
  return replayPendingStage12SyncWithHandlers({
    uid: params.uid,
    localCalorieLogs: params.localCalorieLogs,
    localSleepLogs: params.localSleepLogs,
    meta: params.meta,
    uploadCalorieLog: params.uploadCalorieLog ?? syncCalorieLogToCloud,
    deleteCalorieLog: params.deleteCalorieLog ?? deleteCalorieLogFromCloud,
    uploadSleepLog: params.uploadSleepLog ?? syncSleepLogToCloud,
    deleteSleepLog: params.deleteSleepLog ?? deleteSleepLogFromCloud,
  });
}

export function sanitizeWaterLog(log: WaterLog, uid: string) {
  const safeId =
    String(log.logId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'water_log';
  const dateKey = safeDateKeyOrToday(log.dateKey);
  const rawTime = (typeof log.timeHHMM === 'string' ? log.timeHHMM : '').trim();
  const timeHHMM = /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : '12:00';
  const drinkLabel = cleanNonEmpty(log.drinkLabel, 60, 'Water');
  const alcoholAbvPct =
    typeof log.alcoholAbvPct === 'number' && Number.isFinite(log.alcoholAbvPct)
      ? Math.round(clamp(log.alcoholAbvPct, 0, 95) * 10) / 10
      : 0;
  const caffeineMg =
    typeof log.caffeineMg === 'number' && Number.isFinite(log.caffeineMg)
      ? Math.round(clamp(log.caffeineMg, 0, 1000))
      : 0;
  const basePayload: Record<string, unknown> = {
    logId: safeId,
    ownerId: uid,
    dateKey,
    amountMl: Math.round(clamp(log.amountMl, 10, 5000)),
    drinkLabel,
    fluidCategory: inferFluidCategory(drinkLabel, log.fluidCategory),
    alcoholAbvPct,
    caffeineMg,
    timeHHMM,
    notes: (typeof log.notes === 'string' ? log.notes : '').trim().slice(0, 200),
    updatedAt: serverTimestamp(),
  };
  if (typeof log.sugarGPer100Ml === 'number' && Number.isFinite(log.sugarGPer100Ml)) {
    basePayload.sugarGPer100Ml = Math.round(clamp(log.sugarGPer100Ml, 0, 60) * 10) / 10;
  }
  if (
    typeof log.hydrationFactorOverride === 'number' &&
    Number.isFinite(log.hydrationFactorOverride)
  ) {
    basePayload.hydrationFactorOverride =
      Math.round(clamp(log.hydrationFactorOverride, -3, 1.5) * 100) / 100;
  }
  if (typeof log.intakeDetailsSummary === 'string' && log.intakeDetailsSummary.trim()) {
    basePayload.intakeDetailsSummary = log.intakeDetailsSummary.trim().slice(0, 120);
  }
  return basePayload as {
    logId: string;
    ownerId: string;
    dateKey: string;
    amountMl: number;
    drinkLabel: string;
    fluidCategory: ReturnType<typeof inferFluidCategory>;
    alcoholAbvPct: number;
    caffeineMg: number;
    sugarGPer100Ml?: number;
    hydrationFactorOverride?: number;
    intakeDetailsSummary?: string;
    timeHHMM: string;
    notes: string;
    updatedAt: ReturnType<typeof serverTimestamp>;
  };
}

export function sanitizeMeasurementLog(log: MeasurementLog, uid: string) {
  const safeId =
    String(log.logId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'meas_log';
  const rawWeight = Number(log.weightKg);
  const rawHeight = Number(log.heightCm);
  const rawWaist = Number(log.waistCm);
  const rawHip = Number(log.hipCm);
  return {
    logId: safeId,
    ownerId: uid,
    dateKey: safeDateKeyOrToday(log.dateKey),
    weightKg:
      !Number.isFinite(rawWeight) || rawWeight <= 0
        ? 0
        : Math.round(clamp(rawWeight, 20, 400) * 10) / 10,
    heightCm:
      !Number.isFinite(rawHeight) || rawHeight <= 0
        ? 0
        : Math.round(clamp(rawHeight, 80, 260) * 10) / 10,
    waistCm:
      !Number.isFinite(rawWaist) || rawWaist <= 0
        ? 0
        : Math.round(clamp(rawWaist, 30, 250) * 10) / 10,
    hipCm:
      !Number.isFinite(rawHip) || rawHip <= 0
        ? 0
        : Math.round(clamp(rawHip, 40, 250) * 10) / 10,
    bmi: Math.round(clamp(log.bmi, 0, 100) * 10) / 10,
    whr: Math.round(clamp(log.whr, 0, 5) * 100) / 100,
    notes: (typeof log.notes === 'string' ? log.notes : '').trim().slice(0, 200),
    updatedAt: serverTimestamp(),
  };
}

function encodeFlagEntry(flag: HealthAdvisorFlag): string {
  const sev =
    flag.severity === 'urgent' || flag.severity === 'warning'
      ? flag.severity
      : 'info';
  const metric = (flag.metric || 'Metric').replace(/\|\|/g, ' ').trim().slice(0, 80);
  const obs = (flag.observation || '').replace(/\|\|/g, ' ').trim().slice(0, 280);
  return `${sev}||${metric}||${obs}`.slice(0, 400);
}

function decodeFlagEntry(raw: string): HealthAdvisorFlag {
  const parts = raw.split('||');
  if (parts.length >= 3) {
    const sev = parts[0] === 'urgent' || parts[0] === 'warning' ? parts[0] : 'info';
    return {
      severity: sev,
      metric: parts[1] || 'Health Metric',
      observation: parts.slice(2).join('||'),
    };
  }
  return {
    severity: 'info',
    metric: 'Observation',
    observation: raw,
  };
}

function sanitizeStringArray(arr: unknown, maxLen: number, itemMax = 400): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .slice(0, maxLen)
    .map((v) => v.trim().slice(0, itemMax));
}

export function sanitizeSageChatMessage(
  msg: AdvisorChatMessage,
  uid: string,
  fallbackDateKey: string
) {
  const safeId =
    String(msg.id || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || `msg_${Date.now()}`;
  const dateKey =
    typeof msg.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(msg.dateKey)
      ? msg.dateKey
      : fallbackDateKey;
  return {
    messageId: safeId,
    ownerId: uid,
    dateKey,
    role: msg.role === 'model' ? 'model' : 'user',
    text: cleanNonEmpty(msg.text, 2500, 'Note'),
    timestampLabel: cleanNonEmpty(msg.timestamp, 32, 'Just now'),
    createdAtMs:
      typeof msg.createdAtMs === 'number' && Number.isFinite(msg.createdAtMs)
        ? Math.max(0, Math.round(msg.createdAtMs))
        : Date.now(),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeSageAnalysisReport(
  reportId: string,
  dateKey: string,
  analysis: HealthAdvisorAnalysis,
  uid: string
) {
  const safeId =
    String(reportId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || `rep_${dateKey}`;
  const overallStatus =
    analysis.overallStatus === 'flagged' || analysis.overallStatus === 'attention'
      ? analysis.overallStatus
      : 'optimal';
  return {
    reportId: safeId,
    ownerId: uid,
    dateKey: safeDateKeyOrToday(dateKey),
    overallStatus,
    headline: cleanNonEmpty(analysis.headline, 200, 'Sage Health Check'),
    summary: cleanNonEmpty(analysis.summary, 1500, 'Telemetry reviewed by Sage.'),
    flagEntries: Array.isArray(analysis.detectedFlags)
      ? analysis.detectedFlags.slice(0, 12).map(encodeFlagEntry)
      : [],
    doMore: sanitizeStringArray(analysis.doMore, 8, 400),
    doLess: sanitizeStringArray(analysis.doLess, 8, 400),
    symptomFollowUpQuestions: sanitizeStringArray(
      analysis.symptomFollowUpQuestions,
      8,
      400
    ),
    professionalReminder: cleanNonEmpty(
      analysis.professionalReminder,
      600,
      'Consult a qualified healthcare professional if anything feels unusual or persists.'
    ),
    updatedAt: serverTimestamp(),
  };
}

export async function fetchCalorieLogsFromCloud(
  uid: string
): Promise<{
  logs: CalorieLog[];
  truncated: boolean;
  updatedAtMs: Record<string, number>;
}> {
  await ensureFreshVerifiedToken().catch(() => false);
  const logsPath = `users/${uid}/calorieLogs`;
  const updatedAtMs: Record<string, number> = {};
  try {
    const { items, truncated } = await fetchPaginatedRecords<
      CalorieLog,
      QueryDocumentSnapshot<DocumentData>
    >({
      pageSize: CALORIE_LOG_PAGE_SIZE,
      maxPages: CALORIE_LOG_MAX_PAGES,
      fetchPage: async (cursor, pageSize) => {
        const q = cursor
          ? query(
              collection(db, logsPath),
              where('ownerId', '==', uid),
              startAfter(cursor),
              limit(pageSize)
            )
          : query(
              collection(db, logsPath),
              where('ownerId', '==', uid),
              limit(pageSize)
            );
        const snap = await getDocs(q);
        const pageLogs: CalorieLog[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const parsed = readCalorieLogFromDoc(data, uid);
          if (parsed && parsed.ownerId === uid) {
            pageLogs.push(parsed);
            const ms = extractFirestoreTimestampMs(data.updatedAt);
            if (ms !== null) {
              updatedAtMs[parsed.logId] = ms;
            }
          }
        });
        const lastCursor =
          snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        return {
          items: pageLogs,
          lastCursor,
          rawCount: snap.docs.length,
        };
      },
    });
    return {
      logs: dedupeCalorieLogs(items),
      truncated,
      updatedAtMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, logsPath);
  }
}

export async function fetchSleepLogsFromCloud(
  uid: string
): Promise<{
  logs: SleepLog[];
  truncated: boolean;
  updatedAtMs: Record<string, number>;
}> {
  await ensureFreshVerifiedToken().catch(() => false);
  const sleepPath = `users/${uid}/sleepLogs`;
  const updatedAtMs: Record<string, number> = {};
  try {
    const { items, truncated } = await fetchPaginatedRecords<
      SleepLog,
      QueryDocumentSnapshot<DocumentData>
    >({
      pageSize: SLEEP_LOG_PAGE_SIZE,
      maxPages: SLEEP_LOG_MAX_PAGES,
      fetchPage: async (cursor, pageSize) => {
        const q = cursor
          ? query(
              collection(db, sleepPath),
              where('ownerId', '==', uid),
              startAfter(cursor),
              limit(pageSize)
            )
          : query(
              collection(db, sleepPath),
              where('ownerId', '==', uid),
              limit(pageSize)
            );
        const snap = await getDocs(q);
        const pageLogs: SleepLog[] = [];
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const parsed = readSleepLogFromDoc(data, uid);
          if (parsed && parsed.ownerId === uid) {
            pageLogs.push(parsed);
            const ms = extractFirestoreTimestampMs(data.updatedAt);
            if (ms !== null) {
              updatedAtMs[parsed.sleepId] = ms;
            }
          }
        });
        const lastCursor =
          snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        return {
          items: pageLogs,
          lastCursor,
          rawCount: snap.docs.length,
        };
      },
    });
    return {
      logs: dedupeSleepLogs(items),
      truncated,
      updatedAtMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, sleepPath);
  }
}

export async function fetchUserCloudBundle(
  uid: string,
  options?: { priorityDateKeys?: string[]; todayKey?: string }
): Promise<{
  settings: UserSettings | null;
  trackedApps: TrackedAppConfig[];
  snapshots: Record<string, DailySnapshot>;
  appUsagesByDate: Record<string, AppDailyUsage[]>;
  wellnessProfile: WellnessProfile | null;
  medicalRecord: MedicalRecord | null;
  plannerTasks: PlannerTask[];
  mealTimetable: MealTimetableEntry[];
  longTermGoals: LongTermGoal[];
  calorieLogs: CalorieLog[];
  waterLogs: WaterLog[];
  sleepLogs: SleepLog[];
  measurementLogs: MeasurementLog[];
  sageMessages: AdvisorChatMessage[];
  sageReports: SavedSageReport[];
  calorieLogUpdatedAtMs: Record<string, number>;
  sleepLogUpdatedAtMs: Record<string, number>;
  snapshotUpdatedAtMs: Record<string, number>;
  syncPagination: {
    calorieLogsTruncated: boolean;
    sleepLogsTruncated: boolean;
    snapshotsTruncated: boolean;
  };
}> {
  await ensureFreshVerifiedToken().catch(() => false);
  const userPath = `users/${uid}`;
  let settings: UserSettings | null = null;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (userSnap.exists()) {
      confirmedUserRootUids.add(uid);
      const data = userSnap.data();
      settings = {
        uid: data.uid,
        dailyStepGoal: data.dailyStepGoal,
        dailyWaterGoalMl:
          typeof data.dailyWaterGoalMl === 'number' ? data.dailyWaterGoalMl : 2500,
        dailyScreenLimitMin: data.dailyScreenLimitMin,
        dailyDataCapMb: data.dailyDataCapMb,
        theme: data.theme === 'dark' ? 'dark' : 'light',
        deviceName: data.deviceName,
        nickname: typeof data.nickname === 'string' ? data.nickname : '',
        phoneNumber: typeof data.phoneNumber === 'string' ? data.phoneNumber : '',
        sensorAutoSync: Boolean(data.sensorAutoSync),
        birthday: typeof data.birthday === 'string' ? data.birthday : '',
        bio: typeof data.bio === 'string' ? data.bio : '',
        avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : '#10B981',
        socialInstagram: typeof data.socialInstagram === 'string' ? data.socialInstagram : '',
        socialX: typeof data.socialX === 'string' ? data.socialX : '',
        socialStrava: typeof data.socialStrava === 'string' ? data.socialStrava : '',
        socialWebsite: typeof data.socialWebsite === 'string' ? data.socialWebsite : '',
        dailyAffirmation:
          typeof data.dailyAffirmation === 'string' ? data.dailyAffirmation : '',
        dailyAffirmationDateKey:
          typeof data.dailyAffirmationDateKey === 'string'
            ? data.dailyAffirmationDateKey
            : '',
        affirmationWidgetAllowed: Boolean(data.affirmationWidgetAllowed),
        lockScreenAffirmationAllowed: Boolean(data.lockScreenAffirmationAllowed),
        sageChatAutoCloseMin: 15,
        sageChatClosedAtMs:
          typeof data.sageChatClosedAtMs === 'number' &&
          Number.isFinite(data.sageChatClosedAtMs)
            ? Math.max(0, Math.round(data.sageChatClosedAtMs))
            : 0,
        avatarPhotoDataUrl:
          typeof data.avatarPhotoDataUrl === 'string' ? data.avatarPhotoDataUrl : '',
        onboardingCompleted:
          typeof data.onboardingCompleted === 'boolean'
            ? data.onboardingCompleted
            : Boolean(
                (typeof data.nickname === 'string' && data.nickname.trim()) ||
                  (typeof data.birthday === 'string' && data.birthday.trim())
              ),
        onboardingGoals: Array.isArray(data.onboardingGoals)
          ? data.onboardingGoals
              .filter((g): g is string => typeof g === 'string')
              .slice(0, 8)
          : [],
        calorieGoalMode:
          data.calorieGoalMode === 'maintain' ||
          data.calorieGoalMode === 'reduce' ||
          data.calorieGoalMode === 'increase'
            ? data.calorieGoalMode
            : '',
        healthCheckInFrequency:
          data.healthCheckInFrequency === 'hourly' ||
          data.healthCheckInFrequency === 'daily' ||
          data.healthCheckInFrequency === 'weekly' ||
          data.healthCheckInFrequency === 'monthly_yearly'
            ? data.healthCheckInFrequency
            : '',
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const trackedApps: TrackedAppConfig[] = [];
  const appsPath = `users/${uid}/trackedApps`;
  try {
    const appsQ = query(
      collection(db, appsPath),
      where('ownerId', '==', uid),
      limit(100)
    );
    const appsSnap = await getDocs(appsQ);
    appsSnap.forEach((docSnap) => {
      const d = docSnap.data();
      trackedApps.push({
        appId: d.appId,
        ownerId: d.ownerId,
        name: d.name,
        packageName: d.packageName,
        category: d.category,
        dailyTimeLimitMin: d.dailyTimeLimitMin,
        dailyDataCapMb: d.dailyDataCapMb,
        accentColor: d.accentColor,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, appsPath);
  }

  let snapshots: Record<string, DailySnapshot> = {};
  let snapshotUpdatedAtMs: Record<string, number> = {};
  let snapshotsTruncated = false;
  const appUsagesByDate: Record<string, AppDailyUsage[]> = {};
  const snapsPath = `users/${uid}/dailySnapshots`;
  const priorityDateKeys = buildPriorityDateKeys({
    todayKey: options?.todayKey ?? formatDateKey(new Date()),
    extraKeys: options?.priorityDateKeys,
  });

  try {
    const fetched = await fetchSnapshotsWithPriority<QueryDocumentSnapshot<DocumentData>>({
      pageSize: DAILY_SNAPSHOT_PAGE_SIZE,
      maxPages: DAILY_SNAPSHOT_MAX_PAGES,
      priorityDateKeys,
      fetchPage: async (cursor, pageSize) => {
        const q = cursor
          ? query(
              collection(db, snapsPath),
              where('ownerId', '==', uid),
              startAfter(cursor),
              limit(pageSize)
            )
          : query(
              collection(db, snapsPath),
              where('ownerId', '==', uid),
              limit(pageSize)
            );
        const snapsRes = await getDocs(q);
        const items: Array<{ snapshot: DailySnapshot; updatedAtMs: number }> = [];
        for (const docSnap of snapsRes.docs) {
          const d = docSnap.data();
          const parsed = normalizeSnapshotRecord(
            { ...d, dateKey: d.dateKey ?? docSnap.id, ownerId: d.ownerId ?? uid },
            uid
          );
          if (!parsed || parsed.ownerId !== uid) continue;
          const ms = extractFirestoreTimestampMs(d.updatedAt) ?? 0;
          items.push({ snapshot: parsed, updatedAtMs: ms });
        }
        const lastCursor =
          snapsRes.docs.length > 0 ? snapsRes.docs[snapsRes.docs.length - 1] : null;
        return { items, rawCount: snapsRes.docs.length, lastCursor };
      },
      fetchByDateKey: async (dateKey) => {
        const directSnap = await getDoc(doc(db, 'users', uid, 'dailySnapshots', dateKey));
        if (!directSnap.exists()) return null;
        const d = directSnap.data();
        const parsed = normalizeSnapshotRecord(
          { ...d, dateKey: d.dateKey ?? dateKey, ownerId: d.ownerId ?? uid },
          uid
        );
        if (!parsed || parsed.ownerId !== uid) return null;
        return {
          snapshot: parsed,
          updatedAtMs: extractFirestoreTimestampMs(d.updatedAt) ?? 0,
        };
      },
    });

    snapshots = fetched.snapshots;
    snapshotUpdatedAtMs = fetched.updatedAtMs;
    snapshotsTruncated = fetched.truncated;

    for (const dateKey of Object.keys(snapshots)) {
      const usagesPath = `users/${uid}/dailySnapshots/${dateKey}/appUsages`;
      try {
        const usagesQ = query(
          collection(db, usagesPath),
          where('ownerId', '==', uid),
          limit(100)
        );
        const usagesRes = await getDocs(usagesQ);
        appUsagesByDate[dateKey] = usagesRes.docs.map((uDoc) => {
          const u = uDoc.data();
          return {
            appId: u.appId,
            dateKey: u.dateKey,
            ownerId: u.ownerId,
            name: u.name,
            category: u.category,
            screenMinutes: u.screenMinutes,
            foregroundDataMb: u.foregroundDataMb,
            backgroundDataMb: u.backgroundDataMb,
            wifiDataMb: u.wifiDataMb,
            launches: u.launches,
            hourlyMinutes: u.hourlyMinutes,
            hourlyDataMb: u.hourlyDataMb,
          };
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, usagesPath);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, snapsPath);
  }

  let wellnessProfile: WellnessProfile | null = null;
  const profilePath = `users/${uid}/wellnessProfile`;
  try {
    const profQ = query(
      collection(db, profilePath),
      where('ownerId', '==', uid),
      limit(10)
    );
    const profSnap = await getDocs(profQ);
    if (!profSnap.empty) {
      const p = profSnap.docs[0].data();
      wellnessProfile = {
        profileId: p.profileId,
        ownerId: p.ownerId,
        weightKg: p.weightKg,
        heightCm: p.heightCm,
        waistCm: p.waistCm,
        hipCm: p.hipCm,
        age: p.age,
        sex:
          p.sex === 'female'
            ? 'female'
            : p.sex === 'non-binary'
            ? 'non-binary'
            : 'male',
        weatherCity: p.weatherCity,
        weatherLat: p.weatherLat,
        weatherLon: p.weatherLon,
        lockedWeatherCity:
          typeof p.lockedWeatherCity === 'string' && p.lockedWeatherCity.trim()
            ? p.lockedWeatherCity
            : p.weatherCity,
        lockedWeatherLat:
          typeof p.lockedWeatherLat === 'number'
            ? p.lockedWeatherLat
            : p.weatherLat,
        lockedWeatherLon:
          typeof p.lockedWeatherLon === 'number'
            ? p.lockedWeatherLon
            : p.weatherLon,
        weatherLocationLocked: Boolean(p.weatherLocationLocked),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, profilePath);
  }

  const plannerTasks: PlannerTask[] = [];
  const tasksPath = `users/${uid}/plannerTasks`;
  try {
    const tasksQ = query(
      collection(db, tasksPath),
      where('ownerId', '==', uid),
      limit(150)
    );
    const tasksSnap = await getDocs(tasksQ);
    tasksSnap.forEach((docSnap) => {
      const t = docSnap.data();
      plannerTasks.push({
        taskId: t.taskId,
        ownerId: t.ownerId,
        dateKey: t.dateKey,
        title: t.title,
        timeHHMM: t.timeHHMM,
        notes: t.notes,
        alarmEnabled: Boolean(t.alarmEnabled),
        completed: Boolean(t.completed),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, tasksPath);
  }

  let mealTimetable: MealTimetableEntry[] = [];
  const mealTimetablePath = `users/${uid}/${MEAL_TIMETABLE_COLLECTION}`;
  try {
    const mtQ = query(
      collection(db, mealTimetablePath),
      where('ownerId', '==', uid),
      limit(MEAL_TIMETABLE_QUERY_LIMIT)
    );
    const mtSnap = await getDocs(mtQ);
    const parsedEntries: MealTimetableEntry[] = [];
    mtSnap.forEach((docSnap) => {
      const parsed = readMealTimetableFromDoc(
        docSnap.data() as Record<string, unknown>,
        docSnap.id,
        uid
      );
      if (parsed) parsedEntries.push(parsed);
    });
    mealTimetable = sortMealTimetableEntries(parsedEntries);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, mealTimetablePath);
  }

  let medicalRecord: MedicalRecord | null = null;
  const medicalPath = `users/${uid}/${MEDICAL_RECORDS_COLLECTION}`;
  try {
    const mrQ = query(
      collection(db, medicalPath),
      where('ownerId', '==', uid),
      limit(5)
    );
    const mrSnap = await getDocs(mrQ);
    if (!mrSnap.empty) {
      const primaryDoc =
        mrSnap.docs.find((d) => d.id === PRIMARY_MEDICAL_RECORD_ID) ?? mrSnap.docs[0];
      const parsed = readMedicalRecordFromDoc(
        primaryDoc.data() as Record<string, unknown>,
        primaryDoc.id,
        uid
      );
      if (parsed) {
        medicalRecord = parsed;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, medicalPath);
  }

  const longTermGoals: LongTermGoal[] = [];
  const goalsPath = `users/${uid}/longTermGoals`;
  try {
    const goalsQ = query(
      collection(db, goalsPath),
      where('ownerId', '==', uid),
      limit(60)
    );
    const goalsSnap = await getDocs(goalsQ);
    goalsSnap.forEach((docSnap) => {
      const g = docSnap.data();
      longTermGoals.push({
        goalId: g.goalId,
        ownerId: g.ownerId,
        periodType: g.periodType === 'year' ? 'year' : 'month',
        periodKey: typeof g.periodKey === 'string' ? g.periodKey : '',
        title: typeof g.title === 'string' ? g.title : 'Goal',
        category: VALID_GOAL_CATEGORIES.includes(g.category) ? g.category : 'Habit',
        targetDescription: typeof g.targetDescription === 'string' ? g.targetDescription : '',
        progressPct: typeof g.progressPct === 'number' ? g.progressPct : 0,
        status:
          g.status === 'completed' || g.status === 'struggling'
            ? g.status
            : 'on_track',
        lastRemindedWeek: typeof g.lastRemindedWeek === 'string' ? g.lastRemindedWeek : '',
        notes: typeof g.notes === 'string' ? g.notes : '',
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, goalsPath);
  }

  const {
    logs: calorieLogs,
    truncated: calorieLogsTruncated,
    updatedAtMs: calorieLogUpdatedAtMs,
  } = await fetchCalorieLogsFromCloud(uid);
  const {
    logs: sleepLogs,
    truncated: sleepLogsTruncated,
    updatedAtMs: sleepLogUpdatedAtMs,
  } = await fetchSleepLogsFromCloud(uid);

  const waterLogs: WaterLog[] = [];
  const waterPath = `users/${uid}/waterLogs`;
  try {
    const waterQ = query(
      collection(db, waterPath),
      where('ownerId', '==', uid),
      limit(250)
    );
    const waterSnap = await getDocs(waterQ);
    waterSnap.forEach((docSnap) => {
      const w = docSnap.data();
      const cleanDrink = typeof w.drinkLabel === 'string' ? w.drinkLabel : 'Water';
      waterLogs.push({
        logId: w.logId,
        ownerId: w.ownerId,
        dateKey: w.dateKey,
        amountMl: typeof w.amountMl === 'number' ? w.amountMl : 250,
        drinkLabel: cleanDrink,
        fluidCategory: inferFluidCategory(cleanDrink, w.fluidCategory),
        alcoholAbvPct: typeof w.alcoholAbvPct === 'number' ? w.alcoholAbvPct : undefined,
        caffeineMg: typeof w.caffeineMg === 'number' ? w.caffeineMg : undefined,
        sugarGPer100Ml: typeof w.sugarGPer100Ml === 'number' ? w.sugarGPer100Ml : undefined,
        hydrationFactorOverride:
          typeof w.hydrationFactorOverride === 'number' ? w.hydrationFactorOverride : undefined,
        intakeDetailsSummary:
          typeof w.intakeDetailsSummary === 'string' ? w.intakeDetailsSummary : undefined,
        timeHHMM: typeof w.timeHHMM === 'string' ? w.timeHHMM : '12:00',
        notes: typeof w.notes === 'string' ? w.notes : '',
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, waterPath);
  }

  const sageMessages: AdvisorChatMessage[] = [];
  const sageMsgPath = `users/${uid}/sageMessages`;
  try {
    const msgQ = query(
      collection(db, sageMsgPath),
      where('ownerId', '==', uid),
      limit(200)
    );
    const msgSnap = await getDocs(msgQ);
    msgSnap.forEach((docSnap) => {
      const m = docSnap.data();
      sageMessages.push({
        id: m.messageId,
        role: m.role === 'model' ? 'model' : 'user',
        text: m.text,
        timestamp: typeof m.timestampLabel === 'string' ? m.timestampLabel : '',
        dateKey: typeof m.dateKey === 'string' ? m.dateKey : undefined,
        createdAtMs: typeof m.createdAtMs === 'number' ? m.createdAtMs : 0,
      });
    });
    sageMessages.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, sageMsgPath);
  }

  const sageReports: SavedSageReport[] = [];
  const sageRepPath = `users/${uid}/sageReports`;
  try {
    const repQ = query(
      collection(db, sageRepPath),
      where('ownerId', '==', uid),
      limit(30)
    );
    const repSnap = await getDocs(repQ);
    repSnap.forEach((docSnap) => {
      const r = docSnap.data();
      const rawFlags = Array.isArray(r.flagEntries) ? r.flagEntries : [];
      sageReports.push({
        reportId: r.reportId,
        dateKey: r.dateKey,
        analysis: {
          overallStatus:
            r.overallStatus === 'flagged' || r.overallStatus === 'attention'
              ? r.overallStatus
              : 'optimal',
          headline: r.headline,
          summary: r.summary,
          detectedFlags: rawFlags
            .filter((x): x is string => typeof x === 'string')
            .map(decodeFlagEntry),
          doMore: Array.isArray(r.doMore)
            ? r.doMore.filter((x): x is string => typeof x === 'string')
            : [],
          doLess: Array.isArray(r.doLess)
            ? r.doLess.filter((x): x is string => typeof x === 'string')
            : [],
          symptomFollowUpQuestions: Array.isArray(r.symptomFollowUpQuestions)
            ? r.symptomFollowUpQuestions.filter(
                (x): x is string => typeof x === 'string'
              )
            : [],
          professionalReminder:
            typeof r.professionalReminder === 'string'
              ? r.professionalReminder
              : '',
        },
      });
    });
    sageReports.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, sageRepPath);
  }

  const measurementLogs: MeasurementLog[] = [];
  const measurementPath = `users/${uid}/measurementLogs`;
  try {
    const mQ = query(
      collection(db, measurementPath),
      where('ownerId', '==', uid),
      limit(120)
    );
    const mSnap = await getDocs(mQ);
    mSnap.forEach((docSnap) => {
      const m = docSnap.data();
      measurementLogs.push({
        logId: m.logId,
        ownerId: m.ownerId,
        dateKey: m.dateKey,
        weightKg: Number(m.weightKg || 0),
        heightCm: Number(m.heightCm || 0),
        waistCm: Number(m.waistCm || 0),
        hipCm: Number(m.hipCm || 0),
        bmi: Number(m.bmi || 0),
        whr: Number(m.whr || 0),
        notes: typeof m.notes === 'string' ? m.notes : '',
      });
    });
    measurementLogs.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, measurementPath);
  }

  return {
    settings,
    trackedApps,
    snapshots,
    appUsagesByDate,
    wellnessProfile,
    medicalRecord,
    plannerTasks,
    mealTimetable,
    longTermGoals,
    calorieLogs,
    waterLogs,
    sleepLogs,
    measurementLogs,
    sageMessages,
    sageReports,
    calorieLogUpdatedAtMs,
    sleepLogUpdatedAtMs,
    snapshotUpdatedAtMs,
    syncPagination: {
      calorieLogsTruncated,
      sleepLogsTruncated,
      snapshotsTruncated,
    },
  };
}

export async function syncAllToCloud(
  uid: string,
  settings: UserSettings,
  trackedApps: TrackedAppConfig[],
  snapshots: Record<string, DailySnapshot>,
  appUsagesByDate: Record<string, AppDailyUsage[]>,
  wellnessProfile?: WellnessProfile,
  plannerTasks?: PlannerTask[],
  calorieLogs?: CalorieLog[],
  sageMessages?: AdvisorChatMessage[],
  sageReports?: SavedSageReport[],
  fallbackDateKey?: string,
  longTermGoals?: LongTermGoal[],
  waterLogs?: WaterLog[],
  measurementLogs?: MeasurementLog[],
  sleepLogs?: SleepLog[],
  options?: { skipSnapshotOverwrite?: boolean; medicalRecord?: MedicalRecord | null }
): Promise<void> {
  // 1. Always write the root user settings document first cleanly (no merge) so
  // legacy fields are stripped and exists(/users/{uid}) is guaranteed for all subcollections.
  await ensureFreshVerifiedToken().catch(() => false);
  const userPath = `users/${uid}`;
  try {
    await setDoc(doc(db, 'users', uid), sanitizeUserSettings(settings, uid));
    confirmedUserRootUids.add(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  interface QueuedWrite {
    path: string;
    ref: ReturnType<typeof doc>;
    data: Record<string, unknown>;
  }

  const MAX_BATCH_WRITES = 12;
  let currentBatch = writeBatch(db);
  let opCount = 0;
  let currentItems: QueuedWrite[] = [];
  const batches: { batch: ReturnType<typeof writeBatch>; items: QueuedWrite[] }[] = [
    { batch: currentBatch, items: currentItems },
  ];

  const queueSet = (
    path: string,
    ref: ReturnType<typeof doc>,
    data: Record<string, unknown>
  ) => {
    if (opCount >= MAX_BATCH_WRITES) {
      currentBatch = writeBatch(db);
      currentItems = [];
      batches.push({ batch: currentBatch, items: currentItems });
      opCount = 0;
    }
    currentBatch.set(ref, data);
    currentItems.push({ path, ref, data });
    opCount += 1;
  };

  for (const app of trackedApps) {
    const cleanApp = sanitizeTrackedApp(app, uid);
    const p = `users/${uid}/trackedApps/${cleanApp.appId}`;
    queueSet(p, doc(db, p), cleanApp);
  }

  const queuedAppUsages: { path: string; data: Record<string, unknown> }[] = [];
  for (const dateKey of Object.keys(snapshots)) {
    const snap = snapshots[dateKey];
    if (!snap) continue;
    const cleanSnap = sanitizeDailySnapshot(snap, uid);
    const snapPath = `users/${uid}/dailySnapshots/${cleanSnap.dateKey}`;
    if (!options?.skipSnapshotOverwrite) {
      queueSet(snapPath, doc(db, snapPath), cleanSnap);
    }
    const usages = appUsagesByDate[dateKey] ?? [];
    for (const usage of usages) {
      const cleanUsage = sanitizeAppDailyUsage(
        { ...usage, dateKey: cleanSnap.dateKey },
        uid
      );
      const usagePath = `${snapPath}/appUsages/${cleanUsage.appId}`;
      queuedAppUsages.push({ path: usagePath, data: cleanUsage });
    }
  }

  for (const item of queuedAppUsages) {
    queueSet(item.path, doc(db, item.path), item.data);
  }

  if (wellnessProfile) {
    const cleanProf = sanitizeWellnessProfile(wellnessProfile, uid);
    const p = `users/${uid}/wellnessProfile/${cleanProf.profileId}`;
    queueSet(p, doc(db, p), cleanProf);
  }

  if (options?.medicalRecord && hasMedicalRecordData(options.medicalRecord)) {
    const cleanMed = buildSanitizedMedicalRecordData(
      options.medicalRecord,
      uid,
      serverTimestamp()
    );
    const p = `users/${uid}/${MEDICAL_RECORDS_COLLECTION}/${cleanMed.recordId}`;
    queueSet(p, doc(db, p), cleanMed as unknown as Record<string, unknown>);
  }

  if (plannerTasks) {
    for (const task of plannerTasks) {
      const cleanTask = sanitizePlannerTask(task, uid);
      const p = `users/${uid}/plannerTasks/${cleanTask.taskId}`;
      queueSet(p, doc(db, p), cleanTask);
    }
  }

  if (longTermGoals) {
    for (const goal of longTermGoals.slice(0, 60)) {
      const cleanGoal = sanitizeLongTermGoal(goal, uid);
      const p = `users/${uid}/longTermGoals/${cleanGoal.goalId}`;
      queueSet(p, doc(db, p), cleanGoal);
    }
  }

  if (calorieLogs) {
    for (const log of dedupeCalorieLogs(calorieLogs)) {
      const cleanLog = sanitizeCalorieLog(log, uid);
      const p = `users/${uid}/calorieLogs/${cleanLog.logId}`;
      queueSet(p, doc(db, p), cleanLog as unknown as Record<string, unknown>);
    }
  }

  if (sleepLogs) {
    for (const sLog of dedupeSleepLogs(sleepLogs)) {
      const cleanSleep = sanitizeSleepLog(sLog, uid);
      const p = `users/${uid}/sleepLogs/${cleanSleep.sleepId}`;
      queueSet(p, doc(db, p), cleanSleep as unknown as Record<string, unknown>);
    }
  }

  if (waterLogs) {
    for (const wLog of waterLogs.slice(0, 250)) {
      const cleanWater = sanitizeWaterLog(wLog, uid);
      const p = `users/${uid}/waterLogs/${cleanWater.logId}`;
      queueSet(p, doc(db, p), cleanWater);
    }
  }

  if (measurementLogs) {
    for (const mLog of measurementLogs.slice(0, 120)) {
      const cleanMeasurement = sanitizeMeasurementLog(mLog, uid);
      const p = `users/${uid}/measurementLogs/${cleanMeasurement.logId}`;
      queueSet(p, doc(db, p), cleanMeasurement);
    }
  }

  if (sageMessages && sageMessages.length > 0) {
    const defaultDate = fallbackDateKey || formatDateKey(new Date());
    for (const msg of sageMessages.slice(-60)) {
      const cleanMsg = sanitizeSageChatMessage(msg, uid, defaultDate);
      const p = `users/${uid}/sageMessages/${cleanMsg.messageId}`;
      queueSet(p, doc(db, p), cleanMsg);
    }
  }

  if (sageReports && sageReports.length > 0) {
    for (const rep of sageReports.slice(-15)) {
      const cleanRep = sanitizeSageAnalysisReport(
        rep.reportId,
        rep.dateKey,
        rep.analysis,
        uid
      );
      const p = `users/${uid}/sageReports/${cleanRep.reportId}`;
      queueSet(p, doc(db, p), cleanRep);
    }
  }

  for (const entry of batches) {
    if (entry.items.length === 0) continue;
    try {
      await entry.batch.commit();
    } catch {
      // Fall back to individual writes so each subcollection doc is attempted cleanly
      // and any real rule failure pinpoints the exact document path.
      for (const item of entry.items) {
        try {
          await setDoc(item.ref, item.data);
        } catch (itemErr) {
          handleFirestoreError(itemErr, OperationType.WRITE, item.path);
        }
      }
    }
  }
}

export async function syncUserSettingsToCloud(
  uid: string,
  settings: UserSettings
): Promise<void> {
  await ensureFreshVerifiedToken().catch(() => false);
  const path = `users/${uid}`;
  await runWithSingleTokenRefreshRetry({
    targetUid: uid,
    getCurrentUserUid: () => auth.currentUser?.uid ?? null,
    operation: async () => {
      const clean = sanitizeUserSettings(settings, uid);
      await setDoc(doc(db, 'users', uid), clean);
      confirmedUserRootUids.add(uid);
    },
    refreshToken: () => ensureFreshVerifiedToken(auth.currentUser, { forceRefresh: true }),
    onClearRootCache: () => {
      confirmedUserRootUids.delete(uid);
    },
    onFinalError: (error) => {
      handleFirestoreError(error, OperationType.WRITE, path);
    },
  });
}

export async function syncWellnessProfileToCloud(
  uid: string,
  profile: WellnessProfile,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeWellnessProfile(profile, uid);
  const path = `users/${uid}/wellnessProfile/${clean.profileId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncMedicalRecordToCloud(
  uid: string,
  record: MedicalRecord,
  fallbackSettings?: UserSettings
): Promise<MedicalRecord> {
  await ensureFreshVerifiedToken().catch(() => false);
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = buildSanitizedMedicalRecordData(record, uid, serverTimestamp());
  const path = `users/${uid}/${MEDICAL_RECORDS_COLLECTION}/${clean.recordId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  const { updatedAt: _serverTs, ...saved } = clean;
  return saved;
}

export async function deleteMedicalRecordFromCloud(
  uid: string,
  recordId: string = PRIMARY_MEDICAL_RECORD_ID
): Promise<void> {
  await ensureFreshVerifiedToken().catch(() => false);
  const path = `users/${uid}/${MEDICAL_RECORDS_COLLECTION}/${recordId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncPlannerTaskToCloud(
  uid: string,
  task: PlannerTask,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizePlannerTask(task, uid);
  const path = `users/${uid}/plannerTasks/${clean.taskId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePlannerTaskFromCloud(
  uid: string,
  taskId: string
): Promise<void> {
  const path = `users/${uid}/plannerTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncMealTimetableEntryToCloud(
  uid: string,
  entry: MealTimetableEntry,
  fallbackSettings?: UserSettings
): Promise<MealTimetableEntry> {
  await ensureFreshVerifiedToken().catch(() => false);
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = buildSanitizedMealTimetableData(entry, uid, serverTimestamp());
  const path = `users/${uid}/${MEAL_TIMETABLE_COLLECTION}/${clean.entryId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  const { updatedAt: _serverTs, ...saved } = clean;
  return saved;
}

export async function deleteMealTimetableEntryFromCloud(
  uid: string,
  entryId: string
): Promise<void> {
  await ensureFreshVerifiedToken().catch(() => false);
  const path = `users/${uid}/${MEAL_TIMETABLE_COLLECTION}/${entryId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncMealTimetableChangesToCloud(
  uid: string,
  toUpsert: MealTimetableEntry[],
  toDeleteIds: string[],
  fallbackSettings?: UserSettings
): Promise<{ writtenCount: number; deletedCount: number }> {
  await ensureFreshVerifiedToken().catch(() => false);
  await ensureUserRootExists(uid, fallbackSettings);
  return syncMealTimetableChangesWithDeps({
    uid,
    toUpsert,
    toDeleteIds,
    makeServerTimestamp: () => serverTimestamp(),
    writeEntry: async (path, payload) => {
      try {
        await setDoc(doc(db, path), payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    deleteEntry: async (path) => {
      try {
        await deleteDoc(doc(db, path));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
  });
}

export async function syncLongTermGoalToCloud(
  uid: string,
  goal: LongTermGoal,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeLongTermGoal(goal, uid);
  const path = `users/${uid}/longTermGoals/${clean.goalId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteLongTermGoalFromCloud(
  uid: string,
  goalId: string
): Promise<void> {
  const path = `users/${uid}/longTermGoals/${goalId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCalorieLogToCloud(
  uid: string,
  log: CalorieLog,
  fallbackSettings?: UserSettings
): Promise<void> {
  if (!isValidCalorieLogId(log.logId)) {
    throw new Error(
      'Cannot sync this record because its ID format is invalid. Delete and re-log it to sync safely.'
    );
  }
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeCalorieLog(log, uid);
  if (clean.logId !== log.logId) {
    throw new Error(
      'Cannot sync this record because its ID would change during sanitization. Delete and re-log it to sync safely.'
    );
  }
  const path = `users/${uid}/calorieLogs/${clean.logId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCalorieLogFromCloud(
  uid: string,
  logId: string
): Promise<void> {
  if (!isValidCalorieLogId(logId)) {
    throw new Error('Cannot delete calorie record because its ID format is invalid.');
  }
  const path = `users/${uid}/calorieLogs/${logId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncSleepLogToCloud(
  uid: string,
  log: SleepLog,
  fallbackSettings?: UserSettings
): Promise<void> {
  if (!isValidSleepLogId(log.sleepId)) {
    throw new Error(
      'Cannot sync this sleep record because its ID format is invalid. Delete and re-log it to sync safely.'
    );
  }
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeSleepLog(log, uid);
  if (clean.sleepId !== log.sleepId) {
    throw new Error(
      'Cannot sync this sleep record because its ID would change during sanitization.'
    );
  }
  const path = `users/${uid}/sleepLogs/${clean.sleepId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSleepLogFromCloud(
  uid: string,
  sleepId: string
): Promise<void> {
  if (!isValidSleepLogId(sleepId)) {
    throw new Error('Cannot delete sleep record because its ID format is invalid.');
  }
  const path = `users/${uid}/sleepLogs/${sleepId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncWaterLogToCloud(
  uid: string,
  log: WaterLog,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeWaterLog(log, uid);
  const path = `users/${uid}/waterLogs/${clean.logId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteWaterLogFromCloud(
  uid: string,
  logId: string
): Promise<void> {
  const path = `users/${uid}/waterLogs/${logId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncMeasurementLogToCloud(
  uid: string,
  log: MeasurementLog,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeMeasurementLog(log, uid);
  const path = `users/${uid}/measurementLogs/${clean.logId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMeasurementLogFromCloud(
  uid: string,
  logId: string
): Promise<void> {
  const path = `users/${uid}/measurementLogs/${logId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncSageMessageToCloud(
  uid: string,
  msg: AdvisorChatMessage,
  fallbackDateKey: string,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeSageChatMessage(msg, uid, fallbackDateKey);
  const path = `users/${uid}/sageMessages/${clean.messageId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSageMessagesFromCloud(
  uid: string
): Promise<AdvisorChatMessage[]> {
  await ensureFreshVerifiedToken().catch(() => false);
  const sageMsgPath = `users/${uid}/sageMessages`;
  const list: AdvisorChatMessage[] = [];
  try {
    const msgQ = query(
      collection(db, sageMsgPath),
      where('ownerId', '==', uid),
      limit(200)
    );
    const msgSnap = await getDocs(msgQ);
    msgSnap.forEach((docSnap) => {
      const m = docSnap.data();
      list.push({
        id: m.messageId,
        role: m.role === 'model' ? 'model' : 'user',
        text: m.text,
        timestamp: typeof m.timestampLabel === 'string' ? m.timestampLabel : '',
        dateKey: typeof m.dateKey === 'string' ? m.dateKey : undefined,
        createdAtMs: typeof m.createdAtMs === 'number' ? m.createdAtMs : 0,
      });
    });
    list.sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, sageMsgPath);
  }
}

export async function syncSageReportToCloud(
  uid: string,
  report: SavedSageReport,
  fallbackSettings?: UserSettings
): Promise<void> {
  await ensureUserRootExists(uid, fallbackSettings);
  const clean = sanitizeSageAnalysisReport(
    report.reportId,
    report.dateKey,
    report.analysis,
    uid
  );
  const path = `users/${uid}/sageReports/${clean.reportId}`;
  try {
    await setDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncDailySnapshotSafely(
  uid: string,
  snapshot: DailySnapshot,
  options?: {
    localMeta?: SnapshotMetaEntry;
    fallbackSettings?: UserSettings;
    allowZeroOverwrite?: boolean;
  }
): Promise<SnapshotWriteResult> {
  await ensureFreshVerifiedToken().catch(() => false);
  await ensureUserRootExists(uid, options?.fallbackSettings);
  const cleanSnap = sanitizeDailySnapshot(snapshot, uid);
  const snapRef = doc(db, 'users', uid, 'dailySnapshots', cleanSnap.dateKey);
  const snapPath = `users/${uid}/dailySnapshots/${cleanSnap.dateKey}`;

  type TxOutcome = {
    status: SnapshotWriteResult['status'];
    resolvedSnap: DailySnapshot;
    wrote: boolean;
    cloudUpdatedAtMs: number | null;
  };

  let lastStage:
    | 'ownership_check'
    | 'dailySnapshots:tx.get'
    | 'dailySnapshots:tx.set:create'
    | 'dailySnapshots:tx.set:update_rebased'
    | 'dailySnapshots:tx.set:update' = 'ownership_check';
  let lastOpType: OperationType = OperationType.GET;
  let lastTxDetails: string | undefined;

  const buildTxDetails = (
    payload: ReturnType<typeof sanitizeDailySnapshot>,
    existingDocExists: boolean,
    existingMissingOwnerOrDate?: boolean
  ): string => {
    const hourlyLengths = [
      Array.isArray(payload.hourlySteps) ? payload.hourlySteps.length : -1,
      Array.isArray(payload.hourlyScreenMinutes) ? payload.hourlyScreenMinutes.length : -1,
      Array.isArray(payload.hourlyMobileDataMb) ? payload.hourlyMobileDataMb.length : -1,
    ].join(',');
    const parts = [
      `exists=${existingDocExists}`,
      ...(existingMissingOwnerOrDate !== undefined
        ? [`missingId=${existingMissingOwnerOrDate}`]
        : []),
      `keys=${Object.keys(payload).length}`,
      `hourly=${hourlyLengths}`,
      `ownerOk=${payload.ownerId === uid}`,
      `dateOk=${payload.dateKey === cleanSnap.dateKey}`,
    ];
    return parts.join(' ');
  };

  const executeTx = async (): Promise<TxOutcome> =>
    runTransaction(db, async (tx) => {
      lastStage = 'dailySnapshots:tx.get';
      lastOpType = OperationType.GET;
      lastTxDetails = undefined;
      const existingDoc = await tx.get(snapRef);
      if (!existingDoc.exists()) {
        const localIsZeroScaffold =
          options?.localMeta?.changeKind === 'initial_zero' ||
          (!options?.allowZeroOverwrite &&
            isSnapshotEffectivelyZero(cleanSnap) &&
            !options?.localMeta?.pending);
        if (localIsZeroScaffold) {
          return {
            status: 'skipped_zero' as const,
            resolvedSnap: { ...cleanSnap } as DailySnapshot,
            wrote: false,
            cloudUpdatedAtMs: null,
          };
        }
        lastStage = 'dailySnapshots:tx.set:create';
        lastOpType = OperationType.WRITE;
        lastTxDetails = buildTxDetails(cleanSnap, false);
        tx.set(snapRef, cleanSnap);
        return {
          status: 'written' as const,
          resolvedSnap: normalizeSnapshotRecord(cleanSnap, uid) ?? ({ ...cleanSnap } as DailySnapshot),
          wrote: true,
          cloudUpdatedAtMs: null,
        };
      }

      const existingData = existingDoc.data();
      const existingMissingOwnerOrDate =
        !('ownerId' in existingData) || !('dateKey' in existingData);
      const cloudSnap = normalizeSnapshotRecord(
        { ...existingData, dateKey: cleanSnap.dateKey, ownerId: uid },
        uid
      );
      const cloudMs = extractFirestoreTimestampMs(existingData.updatedAt) ?? 0;

      // Guard against accidental destructive zero overwrites unless explicitly authoritative
      if (
        cloudSnap &&
        !isSnapshotEffectivelyZero(cloudSnap) &&
        isSnapshotEffectivelyZero(cleanSnap) &&
        !options?.allowZeroOverwrite &&
        options?.localMeta?.changeKind !== 'authoritative'
      ) {
        return {
          status: 'conflict_cloud_kept' as const,
          resolvedSnap: cloudSnap,
          wrote: false,
          cloudUpdatedAtMs: cloudMs,
        };
      }

      const effectiveMeta: SnapshotMetaEntry | undefined = options?.localMeta;
      if (cloudSnap && effectiveMeta) {
        const reconciled = reconcileSnapshotWithCloud({
          dateKey: cleanSnap.dateKey,
          localSnap: normalizeSnapshotRecord(cleanSnap, uid),
          cloudSnap,
          localMeta: effectiveMeta,
          cloudUpdatedAtMs: cloudMs,
          ownerId: uid,
        });
        if (!reconciled.needsUpload || reconciled.winner === 'cloud') {
          return {
            status: 'conflict_cloud_kept' as const,
            resolvedSnap: reconciled.resolvedSnap ?? cloudSnap,
            wrote: false,
            cloudUpdatedAtMs: cloudMs,
          };
        }
        const toWrite = sanitizeDailySnapshot(reconciled.resolvedSnap ?? cleanSnap, uid);
        lastStage = 'dailySnapshots:tx.set:update_rebased';
        lastOpType = OperationType.WRITE;
        lastTxDetails = buildTxDetails(toWrite, true, existingMissingOwnerOrDate);
        tx.set(snapRef, toWrite);
        return {
          status:
            reconciled.winner === 'rebased' || reconciled.winner === 'merged'
              ? ('rebased_written' as const)
              : ('written' as const),
          resolvedSnap: normalizeSnapshotRecord(toWrite, uid) ?? cloudSnap,
          wrote: true,
          cloudUpdatedAtMs: cloudMs,
        };
      }

      lastStage = 'dailySnapshots:tx.set:update';
      lastOpType = OperationType.WRITE;
      lastTxDetails = buildTxDetails(cleanSnap, true, existingMissingOwnerOrDate);
      tx.set(snapRef, cleanSnap);
      return {
        status: 'written' as const,
        resolvedSnap: normalizeSnapshotRecord(cleanSnap, uid) ?? ({ ...cleanSnap } as DailySnapshot),
        wrote: true,
        cloudUpdatedAtMs: cloudMs,
      };
    });

  const { value: txResult } = await runWithSingleTokenRefreshRetry<TxOutcome>({
    targetUid: uid,
    getCurrentUserUid: () => auth.currentUser?.uid ?? null,
    operation: executeTx,
    refreshToken: () => ensureFreshVerifiedToken(auth.currentUser, { forceRefresh: true }),
    onClearRootCache: () => {
      confirmedUserRootUids.delete(uid);
    },
    onBeforeRetry: async () => {
      await ensureUserRootExists(uid, options?.fallbackSettings);
    },
    onFinalError: (error) => {
      if (error instanceof OwnershipMismatchError) {
        handleFirestoreError(error, OperationType.GET, snapPath, {
          operationStage: 'ownership_check',
        });
      }
      handleFirestoreError(error, lastOpType, snapPath, {
        operationStage: lastStage,
        ...(lastTxDetails ? { details: lastTxDetails } : {}),
      });
    },
  });

  let confirmedUpdatedAtMs = txResult.cloudUpdatedAtMs;
  if (txResult.wrote) {
    try {
      const readBack = await getDoc(snapRef);
      if (readBack.exists()) {
        const ms = extractFirestoreTimestampMs(readBack.data().updatedAt);
        if (ms !== null) {
          confirmedUpdatedAtMs = ms;
        }
      }
    } catch {
      // Non-fatal: caller retains local updatedAtMs fallback
    }
  }

  return {
    dateKey: cleanSnap.dateKey,
    status: txResult.status,
    resolvedSnap: txResult.resolvedSnap,
    cloudUpdatedAtMs: confirmedUpdatedAtMs,
  };
}

export async function syncDailyUpdateToCloud(
  uid: string,
  snapshot: DailySnapshot,
  appUsages?: AppDailyUsage[],
  updatedAppConfig?: TrackedAppConfig,
  fallbackSettings?: UserSettings,
  options?: {
    localMeta?: SnapshotMetaEntry;
    allowZeroOverwrite?: boolean;
  }
): Promise<SnapshotWriteResult> {
  const result = await syncDailySnapshotSafely(uid, snapshot, {
    localMeta: options?.localMeta,
    fallbackSettings,
    allowZeroOverwrite: options?.allowZeroOverwrite,
  });
  const snapPath = `users/${uid}/dailySnapshots/${result.dateKey}`;
  const writes: { path: string; ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [];

  if (updatedAppConfig) {
    const cleanApp = sanitizeTrackedApp(updatedAppConfig, uid);
    writes.push({
      path: `users/${uid}/trackedApps/${cleanApp.appId}`,
      ref: doc(db, 'users', uid, 'trackedApps', cleanApp.appId),
      data: cleanApp,
    });
  }

  if (appUsages && result.status !== 'skipped_zero') {
    for (const usage of appUsages) {
      const cleanUsage = sanitizeAppDailyUsage(
        { ...usage, dateKey: result.dateKey },
        uid
      );
      writes.push({
        path: `${snapPath}/appUsages/${cleanUsage.appId}`,
        ref: doc(
          db,
          'users',
          uid,
          'dailySnapshots',
          result.dateKey,
          'appUsages',
          cleanUsage.appId
        ),
        data: cleanUsage,
      });
    }
  }

  const MAX_BATCH_WRITES = 12;
  for (let i = 0; i < writes.length; i += MAX_BATCH_WRITES) {
    const chunk = writes.slice(i, i + MAX_BATCH_WRITES);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.set(item.ref, item.data);
    }
    try {
      await batch.commit();
    } catch {
      for (const item of chunk) {
        try {
          await setDoc(item.ref, item.data);
        } catch (itemErr) {
          handleFirestoreError(itemErr, OperationType.WRITE, item.path);
        }
      }
    }
  }
  return result;
}

export async function deleteUserAccountDataFromCloud(
  uid: string,
  email?: string | null
): Promise<void> {
  const subcollections = [
    'trackedApps',
    'wellnessProfile',
    'plannerTasks',
    MEAL_TIMETABLE_COLLECTION,
    'longTermGoals',
    'waterLogs',
    'measurementLogs',
    'sageMessages',
    'sageReports',
  ];

  const docRefsToDelete: ReturnType<typeof doc>[] = [];

  for (const sub of subcollections) {
    try {
      const snap = await getDocs(
        query(collection(db, `users/${uid}/${sub}`), where('ownerId', '==', uid), limit(300))
      );
      snap.forEach((d) => docRefsToDelete.push(d.ref));
    } catch {
      // Ignore empty/inaccessible subcollection during cleanup
    }
  }

  for (const paginatedSub of ['calorieLogs', 'sleepLogs'] as const) {
    try {
      const maxPages =
        paginatedSub === 'calorieLogs' ? CALORIE_LOG_MAX_PAGES : SLEEP_LOG_MAX_PAGES;
      const pageSize =
        paginatedSub === 'calorieLogs' ? CALORIE_LOG_PAGE_SIZE : SLEEP_LOG_PAGE_SIZE;
      const { items } = await fetchPaginatedRecords<
        ReturnType<typeof doc>,
        QueryDocumentSnapshot<DocumentData>
      >({
        pageSize,
        maxPages,
        fetchPage: async (cursor, size) => {
          const q = cursor
            ? query(
                collection(db, `users/${uid}/${paginatedSub}`),
                where('ownerId', '==', uid),
                startAfter(cursor),
                limit(size)
              )
            : query(
                collection(db, `users/${uid}/${paginatedSub}`),
                where('ownerId', '==', uid),
                limit(size)
              );
          const snap = await getDocs(q);
          const refs: ReturnType<typeof doc>[] = [];
          snap.forEach((d) => refs.push(d.ref));
          return {
            items: refs,
            lastCursor: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
            rawCount: snap.docs.length,
          };
        },
      });
      docRefsToDelete.push(...items);
    } catch {
      // Ignore empty/inaccessible subcollection during cleanup
    }
  }

  try {
    const snapsSnap = await getDocs(
      query(collection(db, `users/${uid}/dailySnapshots`), where('ownerId', '==', uid), limit(100))
    );
    for (const d of snapsSnap.docs) {
      try {
        const usagesSnap = await getDocs(
          query(
            collection(db, `users/${uid}/dailySnapshots/${d.id}/appUsages`),
            where('ownerId', '==', uid),
            limit(100)
          )
        );
        usagesSnap.forEach((u) => docRefsToDelete.push(u.ref));
      } catch {
        // Ignore
      }
      docRefsToDelete.push(d.ref);
    }
  } catch {
    // Ignore
  }

  // Delete chunks of subcollection documents
  for (let i = 0; i < docRefsToDelete.length; i += 350) {
    const chunk = docRefsToDelete.slice(i, i + 350);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }

  // Optional friend indexes/profiles cleanup
  try {
    const sharedMetricsSnap = await getDocs(
      query(
        collection(db, `friendProfiles/${uid}/sharedMetrics`),
        where('ownerId', '==', uid),
        limit(20)
      )
    );
    for (const m of sharedMetricsSnap.docs) {
      await deleteDoc(m.ref);
    }
    await deleteDoc(doc(db, 'friendProfiles', uid)).catch(() => {});
    await deleteDoc(doc(db, 'friendCodes', deriveDefaultFriendCode(uid))).catch(() => {});
    if (email && email.includes('@')) {
      const emailHash = await sha256Hex(email);
      await deleteDoc(doc(db, 'friendEmailIndex', emailHash)).catch(() => {});
    }
  } catch {
    // Social cleanup is optional
  }

  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch {
    // User root may not exist yet
  }
  clearConfirmedUserRoots();
}
