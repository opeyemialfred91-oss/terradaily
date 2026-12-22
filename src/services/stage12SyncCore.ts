import {
  isValidMealTimeHHMM,
  isValidMealTimeSource,
  isValidNutritionConfidence,
  isValidNutritionSource,
  normalizeFoodGroupTags,
  normalizeIngredients,
  normalizeMacros,
  normalizeMacroSources,
} from '../lib/foodNutritionUtils';
import { formatDateKey } from '../lib/seedData';
import {
  computeElapsedMinutes,
  isSleepSourceCompatibleWithDurationSource,
  isValidClockHHMM,
  isValidDateKey,
  isValidSleepDurationSource,
  isValidSleepSource,
  SLEEP_MAX_AWAKENINGS_COUNT,
  SLEEP_MAX_NOTES_LENGTH,
  SLEEP_MAX_QUALITY_RATING,
  SLEEP_MIN_DURATION_MINUTES,
  SLEEP_MIN_QUALITY_RATING,
  SLEEP_STAGE_KEYS,
  validateSleepLog,
} from '../lib/sleepUtils';
import type {
  CalorieCategory,
  CalorieLog,
  MacroNutrientSources,
  MacroNutrients,
  MealTimeSource,
  NutritionConfidence,
  NutritionSource,
  SleepLog,
  SleepStages,
} from '../types/telemetry';

export const TERRA_LOCAL_STORAGE_KEY = 'terra_daily_state_v3';
export const CALORIE_LOG_PAGE_SIZE = 250;
export const CALORIE_LOG_MAX_PAGES = 8; // Up to 2,000 calorie logs retrieved per sync
export const SLEEP_LOG_PAGE_SIZE = 250;
export const SLEEP_LOG_MAX_PAGES = 4; // Up to 1,000 sleep logs retrieved per sync

const VALID_CALORIE_CATEGORIES: CalorieCategory[] = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
  'Workout',
];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CalorieLogSyncStatus {
  state: 'synced' | 'pending' | 'failed';
  error?: string;
}

export interface SleepLogSyncStatus {
  state: 'synced' | 'pending' | 'failed';
  error?: string;
}

export interface LocalSyncMetadata {
  pendingCalorieLogIds: string[];
  pendingSleepLogIds: string[];
  deletedCalorieLogIds: string[];
  deletedSleepLogIds: string[];
  calorieLogUpdatedAtMs: Record<string, number>;
  sleepLogUpdatedAtMs: Record<string, number>;
}

export interface SanitizedCalorieLogData {
  logId: string;
  ownerId: string;
  dateKey: string;
  label: string;
  entryType: 'intake' | 'burn';
  calories: number;
  category: CalorieCategory;
  portion: string;
  notes: string;
  timeHHMM?: string;
  timeSource?: MealTimeSource;
  nutritionSource?: NutritionSource;
  nutritionConfidence?: NutritionConfidence;
  ingredients?: string[];
  macros?: MacroNutrients;
  macroSources?: MacroNutrientSources;
  foodGroupTags?: string[];
}

export interface SanitizedSleepLogData {
  sleepId: string;
  ownerId: string;
  dateKey: string;
  bedtimeHHMM: string;
  wakeTimeHHMM: string;
  durationMinutes: number;
  timeInBedMinutes: number;
  durationSource: SleepLog['durationSource'];
  stages?: SleepStages;
  qualityRating?: number;
  awakeningsCount?: number;
  isNap?: boolean;
  source: SleepLog['source'];
  notes?: string;
}

function clamp(value: unknown, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

function cleanNonEmpty(
  value: string | undefined | null,
  maxLen: number,
  fallback: string
): string {
  const trimmed = (typeof value === 'string' ? value : '').trim().slice(0, maxLen);
  return trimmed.length > 0 ? trimmed : fallback;
}

function safeDateKeyOrToday(value: string | undefined | null): string {
  const trimmed = (typeof value === 'string' ? value : '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? trimmed
    : formatDateKey(new Date());
}

export function isValidCalorieLogId(id: string | undefined | null): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}

export function isValidSleepLogId(id: string | undefined | null): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
}

function normalizeCalorieCategory(raw: unknown): CalorieCategory {
  if (
    typeof raw === 'string' &&
    VALID_CALORIE_CATEGORIES.includes(raw as CalorieCategory)
  ) {
    return raw as CalorieCategory;
  }
  if (String(raw) === 'Meal') {
    return 'Lunch';
  }
  return 'Snack';
}

function extractCalorieOptionalFields(
  raw: Record<string, unknown>
): Pick<
  CalorieLog,
  | 'timeHHMM'
  | 'timeSource'
  | 'nutritionSource'
  | 'nutritionConfidence'
  | 'ingredients'
  | 'macros'
  | 'macroSources'
  | 'foodGroupTags'
> {
  const out: Pick<
    CalorieLog,
    | 'timeHHMM'
    | 'timeSource'
    | 'nutritionSource'
    | 'nutritionConfidence'
    | 'ingredients'
    | 'macros'
    | 'macroSources'
    | 'foodGroupTags'
  > = {};

  // Only preserve timeHHMM when paired with an explicit valid timeSource.
  // Never fabricate logging time or consumption time.
  if (isValidMealTimeHHMM(raw.timeHHMM) && isValidMealTimeSource(raw.timeSource)) {
    out.timeHHMM = raw.timeHHMM;
    out.timeSource = raw.timeSource;
  }

  if (isValidNutritionSource(raw.nutritionSource)) {
    out.nutritionSource = raw.nutritionSource;
  }

  if (isValidNutritionConfidence(raw.nutritionConfidence)) {
    out.nutritionConfidence = raw.nutritionConfidence;
  }

  const ingredients = normalizeIngredients(raw.ingredients);
  if (ingredients) {
    out.ingredients = ingredients;
  }

  const { macros } = normalizeMacros(raw.macros);
  if (macros) {
    out.macros = macros;
    const { macroSources } = normalizeMacroSources(raw.macroSources, macros);
    if (macroSources) {
      out.macroSources = macroSources;
    }
  }

  const foodGroupTags = normalizeFoodGroupTags(raw.foodGroupTags);
  if (foodGroupTags) {
    out.foodGroupTags = foodGroupTags;
  }

  return out;
}

export function buildSanitizedCalorieLogData(
  log: CalorieLog,
  uid: string
): SanitizedCalorieLogData {
  const safeId =
    String(log.logId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || 'log';
  const optional = extractCalorieOptionalFields(
    log as unknown as Record<string, unknown>
  );
  return {
    logId: safeId,
    ownerId: uid,
    dateKey: safeDateKeyOrToday(log.dateKey),
    label: cleanNonEmpty(log.label, 80, 'Entry'),
    entryType: log.entryType === 'burn' ? 'burn' : 'intake',
    calories: Math.round(clamp(log.calories, 0, 15000)),
    category: normalizeCalorieCategory(log.category),
    portion: (typeof log.portion === 'string' ? log.portion : '')
      .trim()
      .slice(0, 100),
    notes: (typeof log.notes === 'string' ? log.notes : '').trim().slice(0, 240),
    ...optional,
  };
}

export function readCalorieLogFromDoc(
  raw: unknown,
  fallbackOwnerId?: string
): CalorieLog | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const c = raw as Record<string, unknown>;
  if (!isValidCalorieLogId(c.logId as string | undefined)) {
    return null;
  }
  const ownerId =
    typeof c.ownerId === 'string' && c.ownerId.trim().length > 0
      ? c.ownerId.trim()
      : fallbackOwnerId ?? '';
  if (!ownerId || !isValidDateKey(c.dateKey)) {
    return null;
  }
  if (typeof c.label !== 'string' || c.label.trim().length === 0) {
    return null;
  }
  const rawCalories = Number(c.calories);
  if (!Number.isFinite(rawCalories) || rawCalories < 0 || rawCalories > 15000) {
    return null;
  }
  const optional = extractCalorieOptionalFields(c);
  return {
    logId: c.logId as string,
    ownerId,
    dateKey: c.dateKey,
    label: c.label.trim().slice(0, 80),
    entryType: c.entryType === 'burn' ? 'burn' : 'intake',
    calories: Math.round(rawCalories),
    category: normalizeCalorieCategory(c.category),
    portion: typeof c.portion === 'string' ? c.portion.trim().slice(0, 100) : '',
    notes: typeof c.notes === 'string' ? c.notes.trim().slice(0, 240) : '',
    ...optional,
  };
}

function extractValidSleepStages(
  rawStages: unknown,
  durationMinutes: number,
  timeInBedMinutes: number
): SleepStages | undefined {
  if (!rawStages || typeof rawStages !== 'object' || Array.isArray(rawStages)) {
    return undefined;
  }
  const src = rawStages as Record<string, unknown>;
  const stages: SleepStages = {};
  let asleepSum = 0;
  let awakeSum = 0;
  let hasAny = false;

  for (const key of SLEEP_STAGE_KEYS) {
    const val = src[key];
    if (val === undefined) continue;
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > 1440) {
      return undefined;
    }
    const rounded = Math.round(val);
    stages[key] = rounded;
    hasAny = true;
    if (key === 'awakeMin') {
      awakeSum += rounded;
    } else {
      asleepSum += rounded;
    }
  }

  if (!hasAny) return undefined;
  if (asleepSum > durationMinutes || asleepSum + awakeSum > timeInBedMinutes) {
    return undefined;
  }
  return stages;
}

export function buildSanitizedSleepLogData(
  log: SleepLog,
  uid: string
): SanitizedSleepLogData {
  const safeId =
    String(log.sleepId || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 64) || '';
  if (!isValidSleepLogId(safeId)) {
    throw new Error('Cannot sanitize sleep record because its ID format is invalid.');
  }
  if (!isValidDateKey(log.dateKey)) {
    throw new Error('Cannot sanitize sleep record because its dateKey is invalid.');
  }
  if (!isValidClockHHMM(log.bedtimeHHMM) || !isValidClockHHMM(log.wakeTimeHHMM)) {
    throw new Error(
      'Cannot sanitize sleep record because bedtimeHHMM or wakeTimeHHMM is invalid.'
    );
  }
  const elapsed = computeElapsedMinutes(log.bedtimeHHMM, log.wakeTimeHHMM);
  if (elapsed === null || elapsed < SLEEP_MIN_DURATION_MINUTES || elapsed > 1440) {
    throw new Error('Cannot sanitize sleep record because the sleep interval is invalid.');
  }
  if (!isValidSleepSource(log.source) || !isValidSleepDurationSource(log.durationSource)) {
    throw new Error(
      'Cannot sanitize sleep record because source or durationSource is invalid.'
    );
  }
  if (!isSleepSourceCompatibleWithDurationSource(log.source, log.durationSource)) {
    throw new Error(
      `Sleep durationSource "${log.durationSource}" is not permitted for source "${log.source}".`
    );
  }
  const rawDuration = Number(log.durationMinutes);
  if (!Number.isFinite(rawDuration) || rawDuration < SLEEP_MIN_DURATION_MINUTES) {
    throw new Error('Cannot sanitize sleep record because durationMinutes is invalid.');
  }
  const timeInBedMinutes = Math.round(elapsed);
  const durationMinutes = Math.min(timeInBedMinutes, Math.round(rawDuration));

  const payload: SanitizedSleepLogData = {
    sleepId: safeId,
    ownerId: uid,
    dateKey: log.dateKey,
    bedtimeHHMM: log.bedtimeHHMM,
    wakeTimeHHMM: log.wakeTimeHHMM,
    durationMinutes,
    timeInBedMinutes,
    durationSource: log.durationSource,
    source: log.source,
  };

  const stages = extractValidSleepStages(log.stages, durationMinutes, timeInBedMinutes);
  if (stages) {
    payload.stages = stages;
  }

  if (
    typeof log.qualityRating === 'number' &&
    Number.isInteger(log.qualityRating) &&
    log.qualityRating >= SLEEP_MIN_QUALITY_RATING &&
    log.qualityRating <= SLEEP_MAX_QUALITY_RATING
  ) {
    payload.qualityRating = log.qualityRating;
  }

  if (
    typeof log.awakeningsCount === 'number' &&
    Number.isInteger(log.awakeningsCount) &&
    log.awakeningsCount >= 0 &&
    log.awakeningsCount <= SLEEP_MAX_AWAKENINGS_COUNT
  ) {
    payload.awakeningsCount = log.awakeningsCount;
  }

  if (typeof log.isNap === 'boolean') {
    payload.isNap = log.isNap;
  }

  if (typeof log.notes === 'string') {
    const trimmedNotes = log.notes.trim().slice(0, SLEEP_MAX_NOTES_LENGTH);
    if (trimmedNotes.length > 0) {
      payload.notes = trimmedNotes;
    }
  }

  return payload;
}

export function readSleepLogFromDoc(
  raw: unknown,
  fallbackOwnerId?: string
): SleepLog | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const s = raw as Record<string, unknown>;
  const ownerId =
    typeof s.ownerId === 'string' && s.ownerId.trim().length > 0
      ? s.ownerId.trim()
      : fallbackOwnerId ?? '';

  const candidate: Record<string, unknown> = {
    sleepId: s.sleepId,
    ownerId,
    dateKey: s.dateKey,
    bedtimeHHMM: s.bedtimeHHMM,
    wakeTimeHHMM: s.wakeTimeHHMM,
    durationMinutes: s.durationMinutes,
    timeInBedMinutes: s.timeInBedMinutes,
    durationSource: s.durationSource,
    source: s.source,
  };
  if (s.stages !== undefined) candidate.stages = s.stages;
  if (s.qualityRating !== undefined) candidate.qualityRating = s.qualityRating;
  if (s.awakeningsCount !== undefined) candidate.awakeningsCount = s.awakeningsCount;
  if (s.isNap !== undefined) candidate.isNap = s.isNap;
  if (s.notes !== undefined) candidate.notes = s.notes;

  const check = validateSleepLog(candidate);
  if (!check.valid) {
    return null;
  }
  return candidate as unknown as SleepLog;
}

export function sortCalorieLogsDeterministically(logs: CalorieLog[]): CalorieLog[] {
  return [...logs].sort((a, b) => {
    const dateCmp = b.dateKey.localeCompare(a.dateKey);
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (b.timeHHMM ?? '').localeCompare(a.timeHHMM ?? '');
    if (timeCmp !== 0) return timeCmp;
    return a.logId.localeCompare(b.logId);
  });
}

export function sortSleepLogsDeterministically(logs: SleepLog[]): SleepLog[] {
  return [...logs].sort((a, b) => {
    const dateCmp = b.dateKey.localeCompare(a.dateKey);
    if (dateCmp !== 0) return dateCmp;
    const bedCmp = b.bedtimeHHMM.localeCompare(a.bedtimeHHMM);
    if (bedCmp !== 0) return bedCmp;
    const napCmp = (a.isNap ? 1 : 0) - (b.isNap ? 1 : 0);
    if (napCmp !== 0) return napCmp;
    return a.sleepId.localeCompare(b.sleepId);
  });
}

export function dedupeCalorieLogs(logs: CalorieLog[]): CalorieLog[] {
  const byId = new Map<string, CalorieLog>();
  for (const log of logs) {
    if (!isValidCalorieLogId(log?.logId)) continue;
    byId.set(log.logId, log);
  }
  return sortCalorieLogsDeterministically(Array.from(byId.values()));
}

export function dedupeSleepLogs(logs: SleepLog[]): SleepLog[] {
  const byId = new Map<string, SleepLog>();
  for (const log of logs) {
    const valid = readSleepLogFromDoc(log);
    if (!valid) continue;
    byId.set(valid.sleepId, valid);
  }
  return sortSleepLogsDeterministically(Array.from(byId.values()));
}

function emptySyncMetadata(): LocalSyncMetadata {
  return {
    pendingCalorieLogIds: [],
    pendingSleepLogIds: [],
    deletedCalorieLogIds: [],
    deletedSleepLogIds: [],
    calorieLogUpdatedAtMs: {},
    sleepLogUpdatedAtMs: {},
  };
}

function sanitizeStringIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(item)) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function sanitizeTimestampMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = Math.round(v);
    }
  }
  return out;
}

export function normalizeLocalSyncMetadata(raw: unknown): LocalSyncMetadata {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptySyncMetadata();
  }
  const m = raw as Record<string, unknown>;
  return {
    pendingCalorieLogIds: sanitizeStringIdList(m.pendingCalorieLogIds),
    pendingSleepLogIds: sanitizeStringIdList(m.pendingSleepLogIds),
    deletedCalorieLogIds: sanitizeStringIdList(m.deletedCalorieLogIds),
    deletedSleepLogIds: sanitizeStringIdList(m.deletedSleepLogIds),
    calorieLogUpdatedAtMs: sanitizeTimestampMap(m.calorieLogUpdatedAtMs),
    sleepLogUpdatedAtMs: sanitizeTimestampMap(m.sleepLogUpdatedAtMs),
  };
}

export function extractFirestoreTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as {
      toMillis?: () => number;
      seconds?: number;
      nanoseconds?: number;
    };
    if (typeof obj.toMillis === 'function') {
      const ms = obj.toMillis();
      if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
        return Math.round(ms);
      }
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds > 0) {
      const nanos =
        typeof obj.nanoseconds === 'number' && Number.isFinite(obj.nanoseconds)
          ? obj.nanoseconds
          : 0;
      return Math.round(obj.seconds * 1000 + nanos / 1_000_000);
    }
  }
  return null;
}

export function recordPendingStage12Upsert(
  meta: LocalSyncMetadata,
  kind: 'calorie' | 'sleep',
  id: string,
  timestampMs: number
): LocalSyncMetadata {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return meta;
  const safeTs = Number.isFinite(timestampMs) && timestampMs > 0 ? Math.round(timestampMs) : Date.now();
  if (kind === 'calorie') {
    const pending = new Set(meta.pendingCalorieLogIds);
    pending.add(id);
    const deleted = new Set(meta.deletedCalorieLogIds);
    deleted.delete(id);
    return {
      ...meta,
      pendingCalorieLogIds: Array.from(pending).sort(),
      deletedCalorieLogIds: Array.from(deleted).sort(),
      calorieLogUpdatedAtMs: {
        ...meta.calorieLogUpdatedAtMs,
        [id]: safeTs,
      },
    };
  }
  const pending = new Set(meta.pendingSleepLogIds);
  pending.add(id);
  const deleted = new Set(meta.deletedSleepLogIds);
  deleted.delete(id);
  return {
    ...meta,
    pendingSleepLogIds: Array.from(pending).sort(),
    deletedSleepLogIds: Array.from(deleted).sort(),
    sleepLogUpdatedAtMs: {
      ...meta.sleepLogUpdatedAtMs,
      [id]: safeTs,
    },
  };
}

export function recordPendingStage12Delete(
  meta: LocalSyncMetadata,
  kind: 'calorie' | 'sleep',
  id: string,
  trackRemoteDelete: boolean
): LocalSyncMetadata {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return meta;
  if (kind === 'calorie') {
    const pending = new Set(meta.pendingCalorieLogIds);
    pending.delete(id);
    const deleted = new Set(meta.deletedCalorieLogIds);
    if (trackRemoteDelete) deleted.add(id);
    else deleted.delete(id);
    const nextTs = { ...meta.calorieLogUpdatedAtMs };
    delete nextTs[id];
    return {
      ...meta,
      pendingCalorieLogIds: Array.from(pending).sort(),
      deletedCalorieLogIds: Array.from(deleted).sort(),
      calorieLogUpdatedAtMs: nextTs,
    };
  }
  const pending = new Set(meta.pendingSleepLogIds);
  pending.delete(id);
  const deleted = new Set(meta.deletedSleepLogIds);
  if (trackRemoteDelete) deleted.add(id);
  else deleted.delete(id);
  const nextTs = { ...meta.sleepLogUpdatedAtMs };
  delete nextTs[id];
  return {
    ...meta,
    pendingSleepLogIds: Array.from(pending).sort(),
    deletedSleepLogIds: Array.from(deleted).sort(),
    sleepLogUpdatedAtMs: nextTs,
  };
}

export function clearPendingStage12Id(
  meta: LocalSyncMetadata,
  kind: 'calorie' | 'sleep',
  id: string
): LocalSyncMetadata {
  if (kind === 'calorie') {
    return {
      ...meta,
      pendingCalorieLogIds: meta.pendingCalorieLogIds.filter((item) => item !== id),
      deletedCalorieLogIds: meta.deletedCalorieLogIds.filter((item) => item !== id),
    };
  }
  return {
    ...meta,
    pendingSleepLogIds: meta.pendingSleepLogIds.filter((item) => item !== id),
    deletedSleepLogIds: meta.deletedSleepLogIds.filter((item) => item !== id),
  };
}

export function buildNextSyncMetaAfterMerge(params: {
  prevMeta: LocalSyncMetadata;
  calorieToUpload: CalorieLog[];
  calorieToDeleteRemote: string[];
  sleepToUpload: SleepLog[];
  sleepToDeleteRemote: string[];
  cloudCalorieUpdatedAtMs?: Record<string, number>;
  cloudSleepUpdatedAtMs?: Record<string, number>;
}): LocalSyncMetadata {
  const pendingCal = new Set(params.calorieToUpload.map((l) => l.logId));
  const deletedCal = new Set(params.calorieToDeleteRemote);
  const pendingSleep = new Set(params.sleepToUpload.map((l) => l.sleepId));
  const deletedSleep = new Set(params.sleepToDeleteRemote);

  const calTs: Record<string, number> = {
    ...(params.cloudCalorieUpdatedAtMs ?? {}),
  };
  for (const [id, ts] of Object.entries(params.prevMeta.calorieLogUpdatedAtMs)) {
    if (pendingCal.has(id) || !(id in calTs)) {
      calTs[id] = ts;
    }
  }
  for (const id of deletedCal) {
    delete calTs[id];
  }

  const sleepTs: Record<string, number> = {
    ...(params.cloudSleepUpdatedAtMs ?? {}),
  };
  for (const [id, ts] of Object.entries(params.prevMeta.sleepLogUpdatedAtMs)) {
    if (pendingSleep.has(id) || !(id in sleepTs)) {
      sleepTs[id] = ts;
    }
  }
  for (const id of deletedSleep) {
    delete sleepTs[id];
  }

  return normalizeLocalSyncMetadata({
    pendingCalorieLogIds: Array.from(pendingCal).sort(),
    pendingSleepLogIds: Array.from(pendingSleep).sort(),
    deletedCalorieLogIds: Array.from(deletedCal).sort(),
    deletedSleepLogIds: Array.from(deletedSleep).sort(),
    calorieLogUpdatedAtMs: calTs,
    sleepLogUpdatedAtMs: sleepTs,
  });
}

export function resolveDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage ?? null;
    }
  } catch {
    // Storage unavailable (e.g. private browsing restrictions or SSR)
  }
  return null;
}

/**
 * Safely reads CalorieLog, SleepLog, and Stage 12 offline sync metadata from
 * the existing `terra_daily_state_v3` localStorage payload.
 * Isolates records by ownerId so one account's local logs are never exposed to another.
 */
export function loadLocalStage12Telemetry(
  storage: StorageLike | null = resolveDefaultStorage(),
  expectedOwnerId?: string
): {
  ownerId: string | null;
  calorieLogs: CalorieLog[];
  sleepLogs: SleepLog[];
  syncMeta: LocalSyncMetadata;
  droppedCalorieCount: number;
  droppedSleepCount: number;
} {
  if (!storage) {
    return {
      ownerId: null,
      calorieLogs: [],
      sleepLogs: [],
      syncMeta: emptySyncMetadata(),
      droppedCalorieCount: 0,
      droppedSleepCount: 0,
    };
  }
  try {
    const raw = storage.getItem(TERRA_LOCAL_STORAGE_KEY);
    if (!raw) {
      return {
        ownerId: null,
        calorieLogs: [],
        sleepLogs: [],
        syncMeta: emptySyncMetadata(),
        droppedCalorieCount: 0,
        droppedSleepCount: 0,
      };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ownerId: null,
        calorieLogs: [],
        sleepLogs: [],
        syncMeta: emptySyncMetadata(),
        droppedCalorieCount: 0,
        droppedSleepCount: 0,
      };
    }
    const obj = parsed as Record<string, unknown>;
    const settingsObj =
      obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
        ? (obj.settings as Record<string, unknown>)
        : null;
    const storedOwnerId =
      settingsObj && typeof settingsObj.uid === 'string' && settingsObj.uid.trim()
        ? settingsObj.uid.trim()
        : null;

    if (
      expectedOwnerId &&
      storedOwnerId &&
      storedOwnerId !== 'local-device' &&
      storedOwnerId !== expectedOwnerId
    ) {
      return {
        ownerId: storedOwnerId,
        calorieLogs: [],
        sleepLogs: [],
        syncMeta: emptySyncMetadata(),
        droppedCalorieCount: 0,
        droppedSleepCount: 0,
      };
    }

    const calorieLogs: CalorieLog[] = [];
    let droppedCalorieCount = 0;
    if (Array.isArray(obj.calorieLogs)) {
      for (const entry of obj.calorieLogs) {
        const clean = readCalorieLogFromDoc(entry, storedOwnerId ?? expectedOwnerId);
        if (!clean) {
          droppedCalorieCount += 1;
          continue;
        }
        if (
          expectedOwnerId &&
          clean.ownerId !== 'local-device' &&
          clean.ownerId !== expectedOwnerId
        ) {
          continue;
        }
        calorieLogs.push(clean);
      }
    }

    const sleepLogs: SleepLog[] = [];
    let droppedSleepCount = 0;
    if (Array.isArray(obj.sleepLogs)) {
      for (const entry of obj.sleepLogs) {
        const clean = readSleepLogFromDoc(entry, storedOwnerId ?? expectedOwnerId);
        if (!clean) {
          droppedSleepCount += 1;
          continue;
        }
        if (
          expectedOwnerId &&
          clean.ownerId !== 'local-device' &&
          clean.ownerId !== expectedOwnerId
        ) {
          continue;
        }
        sleepLogs.push(clean);
      }
    }

    return {
      ownerId: storedOwnerId,
      calorieLogs: dedupeCalorieLogs(calorieLogs),
      sleepLogs: dedupeSleepLogs(sleepLogs),
      syncMeta: normalizeLocalSyncMetadata(obj.stage12SyncMeta),
      droppedCalorieCount,
      droppedSleepCount,
    };
  } catch {
    return {
      ownerId: null,
      calorieLogs: [],
      sleepLogs: [],
      syncMeta: emptySyncMetadata(),
      droppedCalorieCount: 0,
      droppedSleepCount: 0,
    };
  }
}

/**
 * Updates Stage 12 fields inside the existing `terra_daily_state_v3` JSON blob
 * without overwriting unrelated keys (settings, snapshots, waterLogs, etc.).
 */
export function saveLocalStage12Telemetry(params: {
  calorieLogs?: CalorieLog[];
  sleepLogs?: SleepLog[];
  syncMeta?: Partial<LocalSyncMetadata>;
  storage?: StorageLike | null;
}): boolean {
  const storage =
    params.storage === undefined ? resolveDefaultStorage() : params.storage;
  if (!storage) return false;
  try {
    let base: Record<string, unknown> = {};
    const existingRaw = storage.getItem(TERRA_LOCAL_STORAGE_KEY);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = { ...(parsed as Record<string, unknown>) };
      }
    }
    if (params.calorieLogs !== undefined) {
      base.calorieLogs = dedupeCalorieLogs(params.calorieLogs);
    }
    if (params.sleepLogs !== undefined) {
      base.sleepLogs = dedupeSleepLogs(params.sleepLogs);
    }
    if (params.syncMeta !== undefined) {
      const currentMeta = normalizeLocalSyncMetadata(base.stage12SyncMeta);
      base.stage12SyncMeta = normalizeLocalSyncMetadata({
        ...currentMeta,
        ...params.syncMeta,
      });
    }
    storage.setItem(TERRA_LOCAL_STORAGE_KEY, JSON.stringify(base));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalTelemetryStorage(
  storage: StorageLike | null = resolveDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(TERRA_LOCAL_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function migrateGuestRecordsToAccount(params: {
  guestCalorieLogs: CalorieLog[];
  guestSleepLogs: SleepLog[];
  sourceOwnerId: string | null | undefined;
  targetUid: string;
}): {
  migratedCalorieLogs: CalorieLog[];
  migratedSleepLogs: SleepLog[];
  rejectedForeignCount: number;
} {
  const sourceOwner = (params.sourceOwnerId ?? '').trim();
  const isForeignSource =
    sourceOwner.length > 0 &&
    sourceOwner !== 'local-device' &&
    sourceOwner !== params.targetUid;
  if (isForeignSource) {
    return {
      migratedCalorieLogs: [],
      migratedSleepLogs: [],
      rejectedForeignCount:
        params.guestCalorieLogs.length + params.guestSleepLogs.length,
    };
  }

  let rejectedForeignCount = 0;
  const migratedCalories: CalorieLog[] = [];
  for (const raw of params.guestCalorieLogs) {
    const clean = readCalorieLogFromDoc(raw, params.targetUid);
    if (!clean) continue;
    if (clean.ownerId !== 'local-device' && clean.ownerId !== params.targetUid) {
      rejectedForeignCount += 1;
      continue;
    }
    migratedCalories.push({ ...clean, ownerId: params.targetUid });
  }

  const migratedSleeps: SleepLog[] = [];
  for (const raw of params.guestSleepLogs) {
    const clean = readSleepLogFromDoc(raw, params.targetUid);
    if (!clean) continue;
    if (clean.ownerId !== 'local-device' && clean.ownerId !== params.targetUid) {
      rejectedForeignCount += 1;
      continue;
    }
    migratedSleeps.push({ ...clean, ownerId: params.targetUid });
  }

  return {
    migratedCalorieLogs: dedupeCalorieLogs(migratedCalories),
    migratedSleepLogs: dedupeSleepLogs(migratedSleeps),
    rejectedForeignCount,
  };
}

export function mergeCalorieLogsWithCloud(params: {
  localLogs: CalorieLog[];
  cloudLogs: CalorieLog[];
  ownerId: string;
  meta?: Partial<LocalSyncMetadata>;
  cloudUpdatedAtMs?: Record<string, number>;
}): {
  merged: CalorieLog[];
  toUpload: CalorieLog[];
  toDeleteRemote: string[];
} {
  const pendingSet = new Set(params.meta?.pendingCalorieLogIds ?? []);
  const deletedSet = new Set(params.meta?.deletedCalorieLogIds ?? []);
  const localTs = params.meta?.calorieLogUpdatedAtMs ?? {};
  const cloudTs = params.cloudUpdatedAtMs ?? {};

  const localMap = new Map<string, CalorieLog>();
  for (const raw of params.localLogs) {
    const clean = readCalorieLogFromDoc(raw, params.ownerId);
    if (!clean) continue;
    if (clean.ownerId !== params.ownerId && clean.ownerId !== 'local-device') continue;
    localMap.set(clean.logId, { ...clean, ownerId: params.ownerId });
  }

  const cloudMap = new Map<string, CalorieLog>();
  for (const raw of params.cloudLogs) {
    const clean = readCalorieLogFromDoc(raw, params.ownerId);
    if (!clean || clean.ownerId !== params.ownerId) continue;
    cloudMap.set(clean.logId, clean);
  }

  const mergedMap = new Map<string, CalorieLog>();
  const toUpload: CalorieLog[] = [];
  const toDeleteRemote: string[] = [];

  for (const [id, cloudRec] of cloudMap.entries()) {
    if (deletedSet.has(id)) {
      toDeleteRemote.push(id);
      continue;
    }
    const localRec = localMap.get(id);
    if (!localRec) {
      mergedMap.set(id, cloudRec);
      continue;
    }
    const lTime = localTs[id] ?? 0;
    const cTime = cloudTs[id] ?? 0;
    const localWins =
      (pendingSet.has(id) && lTime >= cTime) || (lTime > cTime && lTime > 0);
    if (localWins) {
      mergedMap.set(id, localRec);
      toUpload.push(localRec);
    } else {
      mergedMap.set(id, cloudRec);
    }
  }

  for (const [id, localRec] of localMap.entries()) {
    if (cloudMap.has(id) || deletedSet.has(id)) continue;
    mergedMap.set(id, localRec);
    toUpload.push(localRec);
  }

  return {
    merged: sortCalorieLogsDeterministically(Array.from(mergedMap.values())),
    toUpload: sortCalorieLogsDeterministically(toUpload),
    toDeleteRemote: Array.from(new Set(toDeleteRemote)).sort(),
  };
}

export function mergeSleepLogsWithCloud(params: {
  localLogs: SleepLog[];
  cloudLogs: SleepLog[];
  ownerId: string;
  meta?: Partial<LocalSyncMetadata>;
  cloudUpdatedAtMs?: Record<string, number>;
}): {
  merged: SleepLog[];
  toUpload: SleepLog[];
  toDeleteRemote: string[];
} {
  const pendingSet = new Set(params.meta?.pendingSleepLogIds ?? []);
  const deletedSet = new Set(params.meta?.deletedSleepLogIds ?? []);
  const localTs = params.meta?.sleepLogUpdatedAtMs ?? {};
  const cloudTs = params.cloudUpdatedAtMs ?? {};

  const localMap = new Map<string, SleepLog>();
  for (const raw of params.localLogs) {
    const clean = readSleepLogFromDoc(raw, params.ownerId);
    if (!clean) continue;
    if (clean.ownerId !== params.ownerId && clean.ownerId !== 'local-device') continue;
    localMap.set(clean.sleepId, { ...clean, ownerId: params.ownerId });
  }

  const cloudMap = new Map<string, SleepLog>();
  for (const raw of params.cloudLogs) {
    const clean = readSleepLogFromDoc(raw, params.ownerId);
    if (!clean || clean.ownerId !== params.ownerId) continue;
    cloudMap.set(clean.sleepId, clean);
  }

  const mergedMap = new Map<string, SleepLog>();
  const toUpload: SleepLog[] = [];
  const toDeleteRemote: string[] = [];

  for (const [id, cloudRec] of cloudMap.entries()) {
    if (deletedSet.has(id)) {
      toDeleteRemote.push(id);
      continue;
    }
    const localRec = localMap.get(id);
    if (!localRec) {
      mergedMap.set(id, cloudRec);
      continue;
    }
    const lTime = localTs[id] ?? 0;
    const cTime = cloudTs[id] ?? 0;
    const localWins =
      (pendingSet.has(id) && lTime >= cTime) || (lTime > cTime && lTime > 0);
    if (localWins) {
      mergedMap.set(id, localRec);
      toUpload.push(localRec);
    } else {
      mergedMap.set(id, cloudRec);
    }
  }

  for (const [id, localRec] of localMap.entries()) {
    if (cloudMap.has(id) || deletedSet.has(id)) continue;
    mergedMap.set(id, localRec);
    toUpload.push(localRec);
  }

  return {
    merged: sortSleepLogsDeterministically(Array.from(mergedMap.values())),
    toUpload: sortSleepLogsDeterministically(toUpload),
    toDeleteRemote: Array.from(new Set(toDeleteRemote)).sort(),
  };
}

export async function fetchPaginatedRecords<TItem, TCursor>(params: {
  pageSize: number;
  maxPages: number;
  fetchPage: (cursor: TCursor | null, pageSize: number) => Promise<{
    items: TItem[];
    lastCursor: TCursor | null;
    rawCount: number;
  }>;
}): Promise<{ items: TItem[]; truncated: boolean }> {
  const items: TItem[] = [];
  let cursor: TCursor | null = null;
  let truncated = false;

  for (let page = 0; page < params.maxPages; page += 1) {
    const res = await params.fetchPage(cursor, params.pageSize);
    items.push(...res.items);
    if (res.rawCount < params.pageSize || res.lastCursor === null) {
      truncated = false;
      break;
    }
    cursor = res.lastCursor;
    if (page === params.maxPages - 1) {
      truncated = true;
    }
  }

  return { items, truncated };
}

export async function replayPendingStage12SyncWithHandlers(params: {
  uid: string;
  localCalorieLogs: CalorieLog[];
  localSleepLogs: SleepLog[];
  meta: LocalSyncMetadata;
  uploadCalorieLog: (uid: string, log: CalorieLog) => Promise<void>;
  deleteCalorieLog: (uid: string, logId: string) => Promise<void>;
  uploadSleepLog: (uid: string, log: SleepLog) => Promise<void>;
  deleteSleepLog: (uid: string, sleepId: string) => Promise<void>;
}): Promise<{
  calorieStatuses: Record<string, CalorieLogSyncStatus>;
  sleepStatuses: Record<string, SleepLogSyncStatus>;
  nextMeta: LocalSyncMetadata;
}> {
  const calorieStatuses: Record<string, CalorieLogSyncStatus> = {};
  const sleepStatuses: Record<string, SleepLogSyncStatus> = {};
  const nextPendingCal = new Set(params.meta.pendingCalorieLogIds);
  const nextDeletedCal = new Set(params.meta.deletedCalorieLogIds);
  const nextPendingSleep = new Set(params.meta.pendingSleepLogIds);
  const nextDeletedSleep = new Set(params.meta.deletedSleepLogIds);

  const calById = new Map(params.localCalorieLogs.map((l) => [l.logId, l]));
  for (const logId of params.meta.pendingCalorieLogIds) {
    if (nextDeletedCal.has(logId)) {
      nextPendingCal.delete(logId);
      continue;
    }
    const log = calById.get(logId);
    if (!log) {
      nextPendingCal.delete(logId);
      continue;
    }
    try {
      await params.uploadCalorieLog(params.uid, { ...log, ownerId: params.uid });
      nextPendingCal.delete(logId);
      calorieStatuses[logId] = { state: 'synced' };
    } catch (err) {
      calorieStatuses[logId] = {
        state: 'failed',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  for (const logId of params.meta.deletedCalorieLogIds) {
    try {
      await params.deleteCalorieLog(params.uid, logId);
      nextDeletedCal.delete(logId);
    } catch (err) {
      calorieStatuses[logId] = {
        state: 'failed',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  const sleepById = new Map(params.localSleepLogs.map((l) => [l.sleepId, l]));
  for (const sleepId of params.meta.pendingSleepLogIds) {
    if (nextDeletedSleep.has(sleepId)) {
      nextPendingSleep.delete(sleepId);
      continue;
    }
    const log = sleepById.get(sleepId);
    if (!log) {
      nextPendingSleep.delete(sleepId);
      continue;
    }
    try {
      await params.uploadSleepLog(params.uid, { ...log, ownerId: params.uid });
      nextPendingSleep.delete(sleepId);
      sleepStatuses[sleepId] = { state: 'synced' };
    } catch (err) {
      sleepStatuses[sleepId] = {
        state: 'failed',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  for (const sleepId of params.meta.deletedSleepLogIds) {
    try {
      await params.deleteSleepLog(params.uid, sleepId);
      nextDeletedSleep.delete(sleepId);
    } catch (err) {
      sleepStatuses[sleepId] = {
        state: 'failed',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  return {
    calorieStatuses,
    sleepStatuses,
    nextMeta: {
      pendingCalorieLogIds: Array.from(nextPendingCal).sort(),
      pendingSleepLogIds: Array.from(nextPendingSleep).sort(),
      deletedCalorieLogIds: Array.from(nextDeletedCal).sort(),
      deletedSleepLogIds: Array.from(nextDeletedSleep).sort(),
      calorieLogUpdatedAtMs: { ...params.meta.calorieLogUpdatedAtMs },
      sleepLogUpdatedAtMs: { ...params.meta.sleepLogUpdatedAtMs },
    },
  };
}
