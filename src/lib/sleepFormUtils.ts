import type {
  SleepDurationSource,
  SleepLog,
  SleepSource,
  SleepStages,
} from '../types/telemetry';
import {
  computeElapsedMinutes,
  estimateSleepDurationFromBedWake,
  isValidClockHHMM,
  isValidDateKey,
  SLEEP_MAX_AWAKENINGS_COUNT,
  SLEEP_MAX_NOTES_LENGTH,
  SLEEP_MAX_QUALITY_RATING,
  SLEEP_MIN_DURATION_MINUTES,
  SLEEP_MIN_QUALITY_RATING,
  validateSleepLog,
} from './sleepUtils';

export type SleepDurationInputMode = 'estimate' | 'manual';

export interface SleepFormDraft {
  dateKey: string;
  bedtimeHHMM: string;
  wakeTimeHHMM: string;
  durationMode: SleepDurationInputMode;
  manualHours: string;
  manualMinutes: string;
  isNap: boolean;
  qualityRating: number | null;
  awakeningsCount: string;
  notes: string;
  source?: SleepSource;
  existingDurationSource?: SleepDurationSource;
  originalDurationMinutes?: number;
  stages?: SleepStages;
}

export function formatSleepMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '—';
  const rounded = Math.round(minutes);
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function getSleepSourceLabel(source: SleepSource): string {
  switch (source) {
    case 'manual':
      return 'Manual';
    case 'health_connect':
      return 'Health Connect';
    case 'healthkit':
      return 'HealthKit';
    case 'apple_health_import':
      return 'Apple Health';
  }
}

export function getSleepDurationSourceLabel(
  durationSource: SleepDurationSource
): string {
  switch (durationSource) {
    case 'estimated_from_bed_wake':
      return 'Estimated from bed/wake';
    case 'user_reported':
      return 'User reported';
    case 'wearable_measured':
      return 'Wearable measured';
    case 'imported_measured':
      return 'Imported measured';
  }
}

export function buildSleepLogDraft(params: {
  draft: SleepFormDraft;
  sleepId: string;
  ownerId: string;
}):
  | { ok: true; record: SleepLog }
  | { ok: false; error: string } {
  const { draft, sleepId, ownerId } = params;

  if (!isValidDateKey(draft.dateKey)) {
    return { ok: false, error: 'Enter a valid date (YYYY-MM-DD).' };
  }
  if (!isValidClockHHMM(draft.bedtimeHHMM)) {
    return { ok: false, error: 'Enter a valid bedtime (HH:MM).' };
  }
  if (!isValidClockHHMM(draft.wakeTimeHHMM)) {
    return { ok: false, error: 'Enter a valid wake-up time (HH:MM).' };
  }

  const timeInBedMinutes = computeElapsedMinutes(
    draft.bedtimeHHMM,
    draft.wakeTimeHHMM
  );
  if (
    timeInBedMinutes === null ||
    timeInBedMinutes < SLEEP_MIN_DURATION_MINUTES ||
    timeInBedMinutes > 1440
  ) {
    return {
      ok: false,
      error: 'Bedtime and wake-up time must span at least 1 minute.',
    };
  }

  const source: SleepSource = draft.source ?? 'manual';
  let durationMinutes: number;
  let durationSource: SleepDurationSource;

  if (draft.durationMode === 'estimate') {
    const estimated = estimateSleepDurationFromBedWake(timeInBedMinutes);
    if (!estimated) {
      return { ok: false, error: 'Could not estimate sleep duration from these times.' };
    }
    durationMinutes = estimated.durationMinutes;
    durationSource = estimated.durationSource;
  } else {
    const hrsRaw = draft.manualHours.trim();
    const minsRaw = draft.manualMinutes.trim();
    const hrs = hrsRaw === '' ? 0 : Number(hrsRaw);
    const mins = minsRaw === '' ? 0 : Number(minsRaw);
    if (
      !Number.isFinite(hrs) ||
      !Number.isFinite(mins) ||
      !Number.isInteger(hrs) ||
      !Number.isInteger(mins) ||
      hrs < 0 ||
      mins < 0 ||
      mins > 59
    ) {
      return {
        ok: false,
        error: 'Enter whole hours (0+) and minutes (0–59) for sleep duration.',
      };
    }
    const total = hrs * 60 + mins;
    if (total < SLEEP_MIN_DURATION_MINUTES) {
      return {
        ok: false,
        error: 'Sleep duration must be at least 1 minute.',
      };
    }
    if (total > timeInBedMinutes) {
      return {
        ok: false,
        error: `Sleep duration (${formatSleepMinutes(total)}) cannot exceed time in bed (${formatSleepMinutes(timeInBedMinutes)}).`,
      };
    }
    durationMinutes = total;
    const durationUnchanged =
      draft.originalDurationMinutes !== undefined &&
      total === draft.originalDurationMinutes;
    if (
      source === 'manual' ||
      draft.existingDurationSource === undefined ||
      draft.existingDurationSource === 'estimated_from_bed_wake'
    ) {
      durationSource = 'user_reported';
    } else if (durationUnchanged) {
      durationSource = draft.existingDurationSource;
    } else {
      return {
        ok: false,
        error:
          'This record keeps its measured duration while its source is non-manual. To record a different duration as user-reported, log a manual sleep entry.',
      };
    }
  }

  const candidate: SleepLog = {
    sleepId,
    ownerId,
    dateKey: draft.dateKey,
    bedtimeHHMM: draft.bedtimeHHMM,
    wakeTimeHHMM: draft.wakeTimeHHMM,
    durationMinutes,
    timeInBedMinutes,
    durationSource,
    source,
    isNap: draft.isNap,
  };

  if (draft.stages && Object.keys(draft.stages).length > 0) {
    candidate.stages = draft.stages;
  }

  if (draft.qualityRating !== null) {
    if (
      !Number.isInteger(draft.qualityRating) ||
      draft.qualityRating < SLEEP_MIN_QUALITY_RATING ||
      draft.qualityRating > SLEEP_MAX_QUALITY_RATING
    ) {
      return {
        ok: false,
        error: `Quality rating must be between ${SLEEP_MIN_QUALITY_RATING} and ${SLEEP_MAX_QUALITY_RATING}.`,
      };
    }
    candidate.qualityRating = draft.qualityRating;
  }

  const awakeningsTrim = draft.awakeningsCount.trim();
  if (awakeningsTrim !== '') {
    const parsedAwake = Number(awakeningsTrim);
    if (
      !Number.isFinite(parsedAwake) ||
      !Number.isInteger(parsedAwake) ||
      parsedAwake < 0 ||
      parsedAwake > SLEEP_MAX_AWAKENINGS_COUNT
    ) {
      return {
        ok: false,
        error: `Awakenings must be a whole number between 0 and ${SLEEP_MAX_AWAKENINGS_COUNT}.`,
      };
    }
    candidate.awakeningsCount = parsedAwake;
  }

  const trimmedNotes = draft.notes.trim();
  if (trimmedNotes.length > SLEEP_MAX_NOTES_LENGTH) {
    return {
      ok: false,
      error: `Notes must be ${SLEEP_MAX_NOTES_LENGTH} characters or fewer.`,
    };
  }
  if (trimmedNotes.length > 0) {
    candidate.notes = trimmedNotes;
  }

  const check = validateSleepLog(candidate);
  if (!check.valid) {
    return {
      ok: false,
      error: check.errors[0] ?? 'Please review the sleep record fields.',
    };
  }

  return { ok: true, record: candidate };
}

export function createDraftFromSleepLog(log: SleepLog): SleepFormDraft {
  const hrs = Math.floor(log.durationMinutes / 60);
  const mins = log.durationMinutes % 60;
  return {
    dateKey: log.dateKey,
    bedtimeHHMM: log.bedtimeHHMM,
    wakeTimeHHMM: log.wakeTimeHHMM,
    durationMode:
      log.durationSource === 'estimated_from_bed_wake' ? 'estimate' : 'manual',
    manualHours: String(hrs),
    manualMinutes: String(mins),
    isNap: Boolean(log.isNap),
    qualityRating:
      typeof log.qualityRating === 'number' ? log.qualityRating : null,
    awakeningsCount:
      typeof log.awakeningsCount === 'number' ? String(log.awakeningsCount) : '',
    notes: log.notes ?? '',
    source: log.source,
    existingDurationSource: log.durationSource,
    originalDurationMinutes: log.durationMinutes,
    stages: log.stages,
  };
}
