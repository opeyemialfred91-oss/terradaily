import type {
  SleepDurationSource,
  SleepLog,
  SleepSource,
  SleepStages,
} from '../types/telemetry';

export const MINUTES_PER_DAY = 1440;
export const SLEEP_MIN_DURATION_MINUTES = 1;
export const SLEEP_MAX_DURATION_MINUTES = 1440;
export const SLEEP_MIN_QUALITY_RATING = 1;
export const SLEEP_MAX_QUALITY_RATING = 5;
export const SLEEP_MAX_AWAKENINGS_COUNT = 50;
export const SLEEP_MAX_NOTES_LENGTH = 240;
export const SLEEP_MIN_EFFICIENCY_FACTOR = 0.5;
export const SLEEP_MAX_EFFICIENCY_FACTOR = 1.0;

/**
 * Default assumption used strictly for transparent manual bedtime/wake-only
 * estimates when no measured or user-reported sleep duration is provided.
 */
export const DEFAULT_MANUAL_SLEEP_EFFICIENCY_FACTOR = 0.9;

export const VALID_SLEEP_SOURCES: readonly SleepSource[] = [
  'manual',
  'health_connect',
  'healthkit',
  'apple_health_import',
];

export const VALID_SLEEP_DURATION_SOURCES: readonly SleepDurationSource[] = [
  'estimated_from_bed_wake',
  'user_reported',
  'wearable_measured',
  'imported_measured',
];

export const SLEEP_STAGE_KEYS: readonly (keyof SleepStages)[] = [
  'remMin',
  'deepMin',
  'lightMin',
  'awakeMin',
];

const CLOCK_HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;

const ALLOWED_SLEEP_SOURCE_SET = new Set<string>(VALID_SLEEP_SOURCES);
const ALLOWED_DURATION_SOURCE_SET = new Set<string>(VALID_SLEEP_DURATION_SOURCES);
const ALLOWED_STAGE_KEY_SET = new Set<string>(SLEEP_STAGE_KEYS);

const ALLOWED_SLEEP_LOG_KEYS = new Set<string>([
  'sleepId',
  'ownerId',
  'dateKey',
  'bedtimeHHMM',
  'wakeTimeHHMM',
  'durationMinutes',
  'timeInBedMinutes',
  'durationSource',
  'stages',
  'qualityRating',
  'awakeningsCount',
  'isNap',
  'source',
  'notes',
]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidClockHHMM(value: unknown): value is string {
  return typeof value === 'string' && CLOCK_HHMM_RE.test(value);
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE_KEY_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function isValidSleepSource(value: unknown): value is SleepSource {
  return typeof value === 'string' && ALLOWED_SLEEP_SOURCE_SET.has(value);
}

export function isValidSleepDurationSource(
  value: unknown
): value is SleepDurationSource {
  return typeof value === 'string' && ALLOWED_DURATION_SOURCE_SET.has(value);
}

/**
 * Ensures manual records never claim wearable-measured or imported-measured
 * sleep duration.
 */
export function isSleepSourceCompatibleWithDurationSource(
  source: SleepSource,
  durationSource: SleepDurationSource
): boolean {
  if (source === 'manual') {
    return (
      durationSource === 'estimated_from_bed_wake' ||
      durationSource === 'user_reported'
    );
  }
  if (source === 'health_connect' || source === 'healthkit') {
    return (
      durationSource === 'wearable_measured' ||
      durationSource === 'estimated_from_bed_wake'
    );
  }
  return (
    durationSource === 'imported_measured' ||
    durationSource === 'estimated_from_bed_wake'
  );
}

/**
 * Converts a valid 24-hour HH:MM string to minutes since midnight [0, 1439].
 * Returns null for invalid input.
 */
export function parseHHMMToMinutes(value: string): number | null {
  if (!isValidClockHHMM(value)) return null;
  const [hoursStr, minutesStr] = value.split(':');
  return Number(hoursStr) * 60 + Number(minutesStr);
}

/**
 * Formats minutes since midnight into a zero-padded 24-hour HH:MM string,
 * wrapping cleanly modulo 1440.
 */
export function formatMinutesToHHMM(minutes: number): string {
  const rounded = Math.round(minutes);
  const wrapped = ((rounded % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(wrapped / 60);
  const mins = wrapped % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

/**
 * Computes elapsed minutes from bedtimeHHMM to wakeTimeHHMM, handling midnight
 * crossings accurately (for example 23:30 to 06:45 = 435 minutes).
 * Returns 0 when bedtimeHHMM equals wakeTimeHHMM and null for invalid times.
 */
export function computeElapsedMinutes(
  bedtimeHHMM: string,
  wakeTimeHHMM: string
): number | null {
  const bedMin = parseHHMMToMinutes(bedtimeHHMM);
  const wakeMin = parseHHMMToMinutes(wakeTimeHHMM);
  if (bedMin === null || wakeMin === null) return null;
  if (bedMin === wakeMin) return 0;
  return (wakeMin - bedMin + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

/**
 * Transparently estimates actual sleep duration from a bedtime-to-wake interval
 * without claiming wearable measurement. Always tags durationSource as
 * "estimated_from_bed_wake".
 */
export function estimateSleepDurationFromBedWake(
  timeInBedMinutes: number,
  efficiencyFactor: number = DEFAULT_MANUAL_SLEEP_EFFICIENCY_FACTOR
): {
  durationMinutes: number;
  timeInBedMinutes: number;
  durationSource: 'estimated_from_bed_wake';
  efficiencyFactor: number;
} | null {
  if (
    !Number.isFinite(timeInBedMinutes) ||
    timeInBedMinutes < SLEEP_MIN_DURATION_MINUTES ||
    timeInBedMinutes > SLEEP_MAX_DURATION_MINUTES
  ) {
    return null;
  }
  if (
    !Number.isFinite(efficiencyFactor) ||
    efficiencyFactor < SLEEP_MIN_EFFICIENCY_FACTOR ||
    efficiencyFactor > SLEEP_MAX_EFFICIENCY_FACTOR
  ) {
    return null;
  }
  const roundedBed = Math.round(timeInBedMinutes);
  const estimated = Math.round(roundedBed * efficiencyFactor);
  const durationMinutes = Math.min(
    roundedBed,
    Math.max(SLEEP_MIN_DURATION_MINUTES, estimated)
  );
  return {
    durationMinutes,
    timeInBedMinutes: roundedBed,
    durationSource: 'estimated_from_bed_wake',
    efficiencyFactor,
  };
}

/**
 * Resolves SleepLog.dateKey semantics:
 * - Overnight sleep: local wake-up date.
 * - Nap: local date on which the nap occurred.
 */
export function resolveSleepDateKey(params: {
  wakeDateKey: string;
  napDateKey?: string;
  isNap?: boolean;
}): string | null {
  const candidate = params.isNap
    ? params.napDateKey ?? params.wakeDateKey
    : params.wakeDateKey;
  return isValidDateKey(candidate) ? candidate : null;
}

export function computeSleepEfficiencyPct(
  durationMinutes: number,
  timeInBedMinutes: number
): number | null {
  if (
    !Number.isFinite(durationMinutes) ||
    !Number.isFinite(timeInBedMinutes) ||
    durationMinutes < 0 ||
    timeInBedMinutes < SLEEP_MIN_DURATION_MINUTES ||
    durationMinutes > timeInBedMinutes
  ) {
    return null;
  }
  return Math.round((durationMinutes / timeInBedMinutes) * 1000) / 10;
}

/**
 * Computes totals for optional sleep stages without fabricating missing stages.
 */
export function computeSleepStageTotals(stages: SleepStages | undefined): {
  asleepStageMin: number;
  awakeStageMin: number;
  totalStageMin: number;
  hasStages: boolean;
} {
  if (!stages) {
    return {
      asleepStageMin: 0,
      awakeStageMin: 0,
      totalStageMin: 0,
      hasStages: false,
    };
  }
  const remMin = typeof stages.remMin === 'number' && Number.isFinite(stages.remMin) ? stages.remMin : 0;
  const deepMin = typeof stages.deepMin === 'number' && Number.isFinite(stages.deepMin) ? stages.deepMin : 0;
  const lightMin = typeof stages.lightMin === 'number' && Number.isFinite(stages.lightMin) ? stages.lightMin : 0;
  const awakeMin = typeof stages.awakeMin === 'number' && Number.isFinite(stages.awakeMin) ? stages.awakeMin : 0;
  const hasStages = SLEEP_STAGE_KEYS.some(
    (key) => typeof stages[key] === 'number' && Number.isFinite(stages[key])
  );
  const asleepStageMin = remMin + deepMin + lightMin;
  return {
    asleepStageMin,
    awakeStageMin: awakeMin,
    totalStageMin: asleepStageMin + awakeMin,
    hasStages,
  };
}

/**
 * Validates a SleepLog record strictly against Stage 12 invariants, including
 * midnight-crossing elapsed-time consistency, source/durationSource honesty,
 * sleep-stage bounds/totals, and unexpected-field rejection.
 */
export function validateSleepLog(
  input: Partial<SleepLog> | Record<string, unknown>
): { valid: boolean; errors: string[] } {
  if (!isPlainObject(input)) {
    return { valid: false, errors: ['sleep log must be an object'] };
  }
  const log: Record<string, unknown> = input;
  const errors: string[] = [];

  for (const key of Object.keys(log)) {
    if (!ALLOWED_SLEEP_LOG_KEYS.has(key)) {
      errors.push(`unexpected field: ${key}`);
    }
  }

  if (
    typeof log.sleepId !== 'string' ||
    log.sleepId.length < 1 ||
    log.sleepId.length > 64 ||
    !SAFE_ID_RE.test(log.sleepId)
  ) {
    errors.push('sleepId must match ^[a-zA-Z0-9_-]+$ and be 1..64 characters');
  }

  if (
    typeof log.ownerId !== 'string' ||
    log.ownerId.length < 1 ||
    log.ownerId.length > 128 ||
    !SAFE_ID_RE.test(log.ownerId)
  ) {
    errors.push('ownerId must match ^[a-zA-Z0-9_-]+$ and be 1..128 characters');
  }

  if (!isValidDateKey(log.dateKey)) {
    errors.push('dateKey must be a valid YYYY-MM-DD calendar date');
  }

  const bedValid = isValidClockHHMM(log.bedtimeHHMM);
  const wakeValid = isValidClockHHMM(log.wakeTimeHHMM);
  if (!bedValid) {
    errors.push('bedtimeHHMM must be a valid 24-hour HH:MM string');
  }
  if (!wakeValid) {
    errors.push('wakeTimeHHMM must be a valid 24-hour HH:MM string');
  }

  const timeInBedValid =
    typeof log.timeInBedMinutes === 'number' &&
    Number.isFinite(log.timeInBedMinutes) &&
    log.timeInBedMinutes >= SLEEP_MIN_DURATION_MINUTES &&
    log.timeInBedMinutes <= SLEEP_MAX_DURATION_MINUTES;
  if (!timeInBedValid) {
    errors.push(
      `timeInBedMinutes must be a finite number between ${SLEEP_MIN_DURATION_MINUTES} and ${SLEEP_MAX_DURATION_MINUTES}`
    );
  }

  if (bedValid && wakeValid && timeInBedValid) {
    const elapsed = computeElapsedMinutes(
      log.bedtimeHHMM as string,
      log.wakeTimeHHMM as string
    );
    if (elapsed === null || elapsed === 0) {
      errors.push('bedtimeHHMM and wakeTimeHHMM must define a non-zero sleep interval');
    } else if (Math.abs(elapsed - (log.timeInBedMinutes as number)) > 0.001) {
      errors.push(
        `timeInBedMinutes (${log.timeInBedMinutes}) does not match elapsed interval (${elapsed})`
      );
    }
  }

  const durationValid =
    typeof log.durationMinutes === 'number' &&
    Number.isFinite(log.durationMinutes) &&
    log.durationMinutes >= SLEEP_MIN_DURATION_MINUTES &&
    log.durationMinutes <= SLEEP_MAX_DURATION_MINUTES;
  if (!durationValid) {
    errors.push(
      `durationMinutes must be a finite number between ${SLEEP_MIN_DURATION_MINUTES} and ${SLEEP_MAX_DURATION_MINUTES}`
    );
  } else if (timeInBedValid && (log.durationMinutes as number) > (log.timeInBedMinutes as number)) {
    errors.push('durationMinutes cannot exceed timeInBedMinutes');
  }

  const sourceValid = isValidSleepSource(log.source);
  const durationSourceValid = isValidSleepDurationSource(log.durationSource);
  if (!sourceValid) {
    errors.push(
      'source must be manual, health_connect, healthkit, or apple_health_import'
    );
  }
  if (!durationSourceValid) {
    errors.push(
      'durationSource must be estimated_from_bed_wake, user_reported, wearable_measured, or imported_measured'
    );
  }
  if (
    sourceValid &&
    durationSourceValid &&
    !isSleepSourceCompatibleWithDurationSource(
      log.source as SleepSource,
      log.durationSource as SleepDurationSource
    )
  ) {
    errors.push(
      `durationSource "${log.durationSource}" is not allowed for source "${log.source}"`
    );
  }

  if (log.stages !== undefined) {
    if (!isPlainObject(log.stages)) {
      errors.push('stages must be an object');
    } else {
      const stageKeys = Object.keys(log.stages);
      if (stageKeys.length === 0) {
        errors.push('stages must include at least one stage duration when present');
      }
      let asleepSum = 0;
      let awakeSum = 0;
      let stagesAllValid = true;
      for (const [key, value] of Object.entries(log.stages)) {
        if (!ALLOWED_STAGE_KEY_SET.has(key)) {
          errors.push(`unexpected sleep stage field: ${key}`);
          stagesAllValid = false;
          continue;
        }
        if (
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value < 0 ||
          value > SLEEP_MAX_DURATION_MINUTES
        ) {
          errors.push(
            `stages.${key} must be a finite number between 0 and ${SLEEP_MAX_DURATION_MINUTES}`
          );
          stagesAllValid = false;
          continue;
        }
        if (key === 'awakeMin') {
          awakeSum += value;
        } else {
          asleepSum += value;
        }
      }
      if (stagesAllValid) {
        if (durationValid && asleepSum > (log.durationMinutes as number)) {
          errors.push('sum of asleep stages (remMin + deepMin + lightMin) cannot exceed durationMinutes');
        }
        if (timeInBedValid && asleepSum + awakeSum > (log.timeInBedMinutes as number)) {
          errors.push('sum of all sleep stages cannot exceed timeInBedMinutes');
        }
      }
    }
  }

  if (log.qualityRating !== undefined) {
    if (
      typeof log.qualityRating !== 'number' ||
      !Number.isInteger(log.qualityRating) ||
      log.qualityRating < SLEEP_MIN_QUALITY_RATING ||
      log.qualityRating > SLEEP_MAX_QUALITY_RATING
    ) {
      errors.push(
        `qualityRating must be an integer between ${SLEEP_MIN_QUALITY_RATING} and ${SLEEP_MAX_QUALITY_RATING}`
      );
    }
  }

  if (log.awakeningsCount !== undefined) {
    if (
      typeof log.awakeningsCount !== 'number' ||
      !Number.isInteger(log.awakeningsCount) ||
      log.awakeningsCount < 0 ||
      log.awakeningsCount > SLEEP_MAX_AWAKENINGS_COUNT
    ) {
      errors.push(
        `awakeningsCount must be an integer between 0 and ${SLEEP_MAX_AWAKENINGS_COUNT}`
      );
    }
  }

  if (log.isNap !== undefined && typeof log.isNap !== 'boolean') {
    errors.push('isNap must be a boolean');
  }

  if (log.notes !== undefined) {
    if (typeof log.notes !== 'string' || log.notes.length > SLEEP_MAX_NOTES_LENGTH) {
      errors.push(`notes must be a string up to ${SLEEP_MAX_NOTES_LENGTH} characters`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export interface CircularBedtimeStats {
  meanHHMM: string;
  circularStdMin: number;
  resultantLength: number;
  count: number;
}

/**
 * Computes circular directional statistics for clock times around a 24-hour
 * circle so times spanning midnight (for example 23:30 and 00:30) average to
 * 00:00 instead of 12:00. Returns null when no valid times are provided or
 * when the distribution cancels symmetrically (resultant length ~ 0).
 */
export function computeCircularBedtimeStats(
  timesHHMM: ReadonlyArray<string>
): CircularBedtimeStats | null {
  let sumSin = 0;
  let sumCos = 0;
  let count = 0;

  for (const time of timesHHMM) {
    const minutes = parseHHMMToMinutes(time);
    if (minutes === null) continue;
    const angle = (minutes / MINUTES_PER_DAY) * 2 * Math.PI;
    sumSin += Math.sin(angle);
    sumCos += Math.cos(angle);
    count += 1;
  }

  if (count === 0) return null;

  const meanSin = sumSin / count;
  const meanCos = sumCos / count;
  const resultantLength = Math.hypot(meanSin, meanCos);

  if (resultantLength < 1e-9) {
    return null;
  }

  let meanAngle = Math.atan2(meanSin, meanCos);
  if (meanAngle < 0) {
    meanAngle += 2 * Math.PI;
  }
  const meanMinutes = (meanAngle / (2 * Math.PI)) * MINUTES_PER_DAY;
  const meanHHMM = formatMinutesToHHMM(meanMinutes);

  const clampedR = Math.min(1, Math.max(1e-9, resultantLength));
  const circularStdRad = Math.sqrt(Math.max(0, -2 * Math.log(clampedR)));
  const circularStdMin =
    Math.round(((circularStdRad / (2 * Math.PI)) * MINUTES_PER_DAY) * 10) / 10;

  return {
    meanHHMM,
    circularStdMin,
    resultantLength: Math.round(resultantLength * 10000) / 10000,
    count,
  };
}

/**
 * Convenience wrapper returning the circular mean HH:MM string for clock times
 * around midnight.
 */
export function computeCircularClockMean(
  timesHHMM: ReadonlyArray<string>
): string | null {
  return computeCircularBedtimeStats(timesHHMM)?.meanHHMM ?? null;
}
