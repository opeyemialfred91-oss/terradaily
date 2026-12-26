import {
  isValidMealClockHHMM,
  isValidMealDayOfWeek,
  isValidMealTimetableId,
  MEAL_TIMETABLE_LIMITS,
  sanitizeMealTimetableFields,
  sortMealTimetableEntries,
} from '../lib/mealTimetable.ts';
import type {
  MealGoalMode,
  MealTimetableEntry,
  MealTimetableSlot,
} from '../types/telemetry.ts';

export const MEAL_TIMETABLE_COLLECTION = 'mealTimetable';
export const MEAL_TIMETABLE_QUERY_LIMIT = MEAL_TIMETABLE_LIMITS.maxEntries;

const VALID_SLOTS = new Set<MealTimetableSlot>([
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
]);
const VALID_GOALS = new Set<MealGoalMode>(['maintain', 'reduce', 'increase']);

export type SanitizedMealTimetableData<TTimestamp = unknown> =
  MealTimetableEntry & {
    updatedAt: TTimestamp;
  };

/**
 * Produces the exact 12-field payload matching `isValidMealTimetableEntry` in `firestore.rules`
 * and `firebase-blueprint.json`. No extra/shadow fields are ever emitted.
 */
export function buildSanitizedMealTimetableData<TTimestamp>(
  entry: MealTimetableEntry,
  uid: string,
  updatedAt: TTimestamp
): SanitizedMealTimetableData<TTimestamp> {
  const clean = sanitizeMealTimetableFields(entry, uid);
  return {
    entryId: clean.entryId,
    ownerId: uid,
    dayOfWeek: clean.dayOfWeek,
    mealSlot: clean.mealSlot,
    timeHHMM: clean.timeHHMM,
    title: clean.title,
    estimatedCalories: clean.estimatedCalories,
    portion: clean.portion,
    notes: clean.notes,
    goalMode: clean.goalMode,
    reminderEnabled: clean.reminderEnabled,
    updatedAt,
  };
}

/**
 * Safely parses a Firestore document into a typed `MealTimetableEntry`.
 * Returns `null` if required identity/shape invariants fail.
 */
export function readMealTimetableFromDoc(
  data: Record<string, unknown> | undefined | null,
  fallbackDocId: string,
  expectedOwnerId: string
): MealTimetableEntry | null {
  if (!data || typeof data !== 'object') return null;
  const entryId =
    typeof data.entryId === 'string' && isValidMealTimetableId(data.entryId)
      ? data.entryId
      : isValidMealTimetableId(fallbackDocId)
      ? fallbackDocId
      : '';
  if (!entryId) return null;

  const ownerId =
    typeof data.ownerId === 'string' ? data.ownerId : '';
  if (!ownerId || ownerId !== expectedOwnerId) return null;

  const dayOfWeek = Number(data.dayOfWeek);
  if (!isValidMealDayOfWeek(dayOfWeek)) return null;

  const rawSlot = typeof data.mealSlot === 'string' ? data.mealSlot : '';
  const mealSlot: MealTimetableSlot = VALID_SLOTS.has(rawSlot as MealTimetableSlot)
    ? (rawSlot as MealTimetableSlot)
    : 'Lunch';

  const rawTime = typeof data.timeHHMM === 'string' ? data.timeHHMM : '';
  if (!isValidMealClockHHMM(rawTime)) return null;

  const title = typeof data.title === 'string' ? data.title.trim() : '';
  if (!title || title.length > MEAL_TIMETABLE_LIMITS.maxTitleLen) return null;

  const rawCalories = Number(data.estimatedCalories);
  const estimatedCalories = Number.isFinite(rawCalories)
    ? Math.max(0, Math.min(MEAL_TIMETABLE_LIMITS.maxCalories, Math.round(rawCalories)))
    : 0;

  const portion =
    typeof data.portion === 'string'
      ? data.portion.trim().slice(0, MEAL_TIMETABLE_LIMITS.maxPortionLen)
      : '';
  const notes =
    typeof data.notes === 'string'
      ? data.notes.trim().slice(0, MEAL_TIMETABLE_LIMITS.maxNotesLen)
      : '';

  const rawGoal = typeof data.goalMode === 'string' ? data.goalMode : '';
  const goalMode: MealGoalMode = VALID_GOALS.has(rawGoal as MealGoalMode)
    ? (rawGoal as MealGoalMode)
    : 'maintain';

  return {
    entryId,
    ownerId,
    dayOfWeek,
    mealSlot,
    timeHHMM: rawTime,
    title,
    estimatedCalories,
    portion,
    notes,
    goalMode,
    reminderEnabled: Boolean(data.reminderEnabled),
  };
}

/**
 * Replaces a full day or week slice in a timetable when applying a Sage plan,
 * returning the entries to write and the stale entryIds to delete from cloud.
 */
export function computeTimetableReplaceDiff(params: {
  existing: MealTimetableEntry[];
  incoming: MealTimetableEntry[];
  scope: 'day' | 'week';
  dayOfWeek?: number;
}): {
  toUpsert: MealTimetableEntry[];
  toDeleteIds: string[];
  nextEntries: MealTimetableEntry[];
} {
  const { existing, incoming, scope, dayOfWeek } = params;
  const scopedIds = new Set(
    existing
      .filter((item) =>
        scope === 'week' ? true : item.dayOfWeek === dayOfWeek
      )
      .map((item) => item.entryId)
  );
  const kept = existing.filter((item) => !scopedIds.has(item.entryId));
  const incomingLimited = incoming.slice(0, MEAL_TIMETABLE_LIMITS.maxEntries);
  const incomingIds = new Set(incomingLimited.map((item) => item.entryId));
  const toDeleteIds = Array.from(scopedIds).filter((id) => !incomingIds.has(id));
  const nextEntries = sortMealTimetableEntries([...kept, ...incomingLimited]).slice(
    0,
    MEAL_TIMETABLE_LIMITS.maxEntries
  );

  return {
    toUpsert: incomingLimited,
    toDeleteIds,
    nextEntries,
  };
}

/**
 * Dependency-injected helper to synchronize a batch replacement (upserts + deletes)
 * cleanly against Firestore or a test fake.
 */
export async function syncMealTimetableChangesWithDeps<TTimestamp>(params: {
  uid: string;
  toUpsert: MealTimetableEntry[];
  toDeleteIds: string[];
  makeServerTimestamp: () => TTimestamp;
  writeEntry: (path: string, payload: SanitizedMealTimetableData<TTimestamp>) => Promise<void>;
  deleteEntry: (path: string) => Promise<void>;
}): Promise<{ writtenCount: number; deletedCount: number }> {
  const { uid, toUpsert, toDeleteIds, makeServerTimestamp, writeEntry, deleteEntry } = params;
  let writtenCount = 0;
  let deletedCount = 0;

  for (const entry of toUpsert.slice(0, MEAL_TIMETABLE_LIMITS.maxEntries)) {
    const clean = buildSanitizedMealTimetableData(entry, uid, makeServerTimestamp());
    await writeEntry(
      `users/${uid}/${MEAL_TIMETABLE_COLLECTION}/${clean.entryId}`,
      clean
    );
    writtenCount += 1;
  }

  for (const entryId of toDeleteIds) {
    if (!isValidMealTimetableId(entryId)) continue;
    await deleteEntry(`users/${uid}/${MEAL_TIMETABLE_COLLECTION}/${entryId}`);
    deletedCount += 1;
  }

  return { writtenCount, deletedCount };
}
