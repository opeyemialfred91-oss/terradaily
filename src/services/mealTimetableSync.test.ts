import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSanitizedMealTimetableData,
  computeTimetableReplaceDiff,
  readMealTimetableFromDoc,
  syncMealTimetableChangesWithDeps,
} from './mealTimetableSyncCore.ts';
import type { MealTimetableEntry } from '../types/telemetry.ts';

function makeEntry(overrides: Partial<MealTimetableEntry> = {}): MealTimetableEntry {
  return {
    entryId: 'mt_1_breakfast_sync1',
    ownerId: 'userA',
    dayOfWeek: 1,
    mealSlot: 'Breakfast',
    timeHHMM: '08:00',
    title: 'Plantain and eggs',
    estimatedCalories: 480,
    portion: '1 plate',
    notes: '',
    goalMode: 'maintain',
    reminderEnabled: true,
    ...overrides,
  };
}

test('buildSanitizedMealTimetableData emits the exact 12-field Firestore schema', () => {
  const payload = buildSanitizedMealTimetableData(
    makeEntry({ ownerId: 'spoofed_other' }),
    'userA',
    'SERVER_TIME'
  );
  assert.deepEqual(Object.keys(payload).sort(), [
    'dayOfWeek',
    'entryId',
    'estimatedCalories',
    'goalMode',
    'mealSlot',
    'notes',
    'ownerId',
    'portion',
    'reminderEnabled',
    'timeHHMM',
    'title',
    'updatedAt',
  ]);
  assert.equal(payload.ownerId, 'userA');
  assert.equal(payload.updatedAt, 'SERVER_TIME');
});

test('readMealTimetableFromDoc rejects foreign owner or corrupted fields', () => {
  const valid = readMealTimetableFromDoc(
    {
      entryId: 'mt_2_lunch_ok',
      ownerId: 'userA',
      dayOfWeek: 2,
      mealSlot: 'Lunch',
      timeHHMM: '13:30',
      title: 'Beans and sweet potato',
      estimatedCalories: 540,
      portion: '1 bowl',
      notes: 'Light oil',
      goalMode: 'maintain',
      reminderEnabled: true,
    },
    'mt_2_lunch_ok',
    'userA'
  );
  assert.ok(valid);
  assert.equal(valid.title, 'Beans and sweet potato');

  // Foreign owner denied
  assert.equal(
    readMealTimetableFromDoc({ ...valid, ownerId: 'userB' }, valid.entryId, 'userA'),
    null
  );
  // Bad clock rejected
  assert.equal(
    readMealTimetableFromDoc({ ...valid, timeHHMM: '26:10' }, valid.entryId, 'userA'),
    null
  );
  // Bad weekday rejected
  assert.equal(
    readMealTimetableFromDoc({ ...valid, dayOfWeek: 8 }, valid.entryId, 'userA'),
    null
  );
});

test('computeTimetableReplaceDiff scopes replacement cleanly for day vs week', () => {
  const monOld = makeEntry({ entryId: 'mt_1_old', dayOfWeek: 1 });
  const tueKeep = makeEntry({ entryId: 'mt_2_keep', dayOfWeek: 2, title: 'Rice and stew' });
  const monNew = makeEntry({ entryId: 'mt_1_new', dayOfWeek: 1, title: 'Oats and fruit' });

  const dayDiff = computeTimetableReplaceDiff({
    existing: [monOld, tueKeep],
    incoming: [monNew],
    scope: 'day',
    dayOfWeek: 1,
  });
  assert.deepEqual(dayDiff.toDeleteIds, ['mt_1_old']);
  assert.deepEqual(dayDiff.toUpsert.map((e) => e.entryId), ['mt_1_new']);
  assert.deepEqual(dayDiff.nextEntries.map((e) => e.entryId), ['mt_1_new', 'mt_2_keep']);

  const weekDiff = computeTimetableReplaceDiff({
    existing: [monOld, tueKeep],
    incoming: [monNew],
    scope: 'week',
  });
  assert.deepEqual(weekDiff.toDeleteIds.sort(), ['mt_1_old', 'mt_2_keep']);
  assert.deepEqual(weekDiff.nextEntries.map((e) => e.entryId), ['mt_1_new']);
});

test('syncMealTimetableChangesWithDeps writes sanitized payloads and deletes stale entries', async () => {
  const written: { path: string; ownerId: string }[] = [];
  const deleted: string[] = [];

  const result = await syncMealTimetableChangesWithDeps({
    uid: 'userA',
    toUpsert: [makeEntry({ entryId: 'mt_1_new', ownerId: 'wrong' })],
    toDeleteIds: ['mt_1_old', 'bad..id'],
    makeServerTimestamp: () => 'TS',
    writeEntry: async (path, payload) => {
      written.push({ path, ownerId: payload.ownerId });
    },
    deleteEntry: async (path) => {
      deleted.push(path);
    },
  });

  assert.deepEqual(result, { writtenCount: 1, deletedCount: 1 });
  assert.deepEqual(written, [
    { path: 'users/userA/mealTimetable/mt_1_new', ownerId: 'userA' },
  ]);
  assert.deepEqual(deleted, ['users/userA/mealTimetable/mt_1_old']);
});
