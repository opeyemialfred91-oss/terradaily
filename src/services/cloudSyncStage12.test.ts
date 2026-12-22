import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CalorieLog, SleepLog } from '../types/telemetry';
import {
  TERRA_LOCAL_STORAGE_KEY,
  buildNextSyncMetaAfterMerge,
  buildSanitizedCalorieLogData as sanitizeCalorieLog,
  buildSanitizedSleepLogData as sanitizeSleepLog,
  clearLocalTelemetryStorage as clearLocalTelemetryOnSignOut,
  clearPendingStage12Id,
  dedupeCalorieLogs,
  dedupeSleepLogs,
  extractFirestoreTimestampMs,
  fetchPaginatedRecords,
  loadLocalStage12Telemetry,
  mergeCalorieLogsWithCloud,
  mergeSleepLogsWithCloud,
  migrateGuestRecordsToAccount,
  normalizeLocalSyncMetadata,
  readCalorieLogFromDoc,
  readSleepLogFromDoc,
  recordPendingStage12Delete,
  recordPendingStage12Upsert,
  replayPendingStage12SyncWithHandlers as replayPendingStage12Sync,
  saveLocalStage12Telemetry,
  sortCalorieLogsDeterministically,
  sortSleepLogsDeterministically,
  type StorageLike,
} from './stage12SyncCore';

function createMemoryStorage(): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function makeExtendedCalorieLog(overrides: Partial<CalorieLog> = {}): CalorieLog {
  return {
    logId: 'cal_ext_1',
    ownerId: 'userA',
    dateKey: '2026-12-21',
    label: 'Oatmeal with berries',
    entryType: 'intake',
    calories: 380,
    category: 'Breakfast',
    portion: '1 bowl',
    notes: 'Warm oats',
    timeHHMM: '07:45',
    timeSource: 'user_reported',
    nutritionSource: 'label_reported',
    nutritionConfidence: 'high',
    ingredients: ['Rolled oats', 'Blueberries', 'Almond milk'],
    macros: { proteinG: 12.4, carbsG: 58, sugarG: 0 },
    macroSources: { proteinG: 'label_reported', carbsG: 'ai_estimated', sugarG: 'label_reported' },
    foodGroupTags: ['whole grains', 'fruit'],
    ...overrides,
  };
}

function makeSleepLog(overrides: Partial<SleepLog> = {}): SleepLog {
  return {
    sleepId: 'slp_1',
    ownerId: 'userA',
    dateKey: '2026-12-22',
    bedtimeHHMM: '23:30',
    wakeTimeHHMM: '06:45',
    durationMinutes: 392,
    timeInBedMinutes: 435,
    durationSource: 'estimated_from_bed_wake',
    source: 'manual',
    qualityRating: 4,
    notes: 'Steady night',
    ...overrides,
  };
}

test('legacy CalorieLog round-trips through sanitize and read without inventing optional fields or zeros', () => {
  const legacy: CalorieLog = {
    logId: 'cal_legacy_1',
    ownerId: 'userA',
    dateKey: '2026-12-19',
    label: 'Rice and stew',
    entryType: 'intake',
    calories: 590,
    category: 'Dinner',
    portion: '1 plate',
    notes: 'Home meal',
  };

  const payload = sanitizeCalorieLog(legacy, 'userA');
  assert.equal('timeHHMM' in payload, false);
  assert.equal('timeSource' in payload, false);
  assert.equal('macros' in payload, false);
  assert.equal('macroSources' in payload, false);
  assert.equal('ingredients' in payload, false);
  assert.equal('foodGroupTags' in payload, false);
  assert.equal('nutritionSource' in payload, false);
  assert.equal('nutritionConfidence' in payload, false);
  assert.equal('updatedAt' in payload, false);

  const hydrated = readCalorieLogFromDoc(payload, 'userA');
  assert.deepEqual(hydrated, legacy);
});

test('extended CalorieLog preserves all Stage 12 fields and drops invalid provenance or unpaired time', () => {
  const extended = makeExtendedCalorieLog();
  const payload = sanitizeCalorieLog(extended, 'userA');

  assert.equal(payload.timeHHMM, '07:45');
  assert.equal(payload.timeSource, 'user_reported');
  assert.equal(payload.nutritionSource, 'label_reported');
  assert.equal(payload.nutritionConfidence, 'high');
  assert.deepEqual(payload.ingredients, ['Rolled oats', 'Blueberries', 'Almond milk']);
  assert.deepEqual(payload.macros, { proteinG: 12.4, carbsG: 58, sugarG: 0 });
  assert.equal('fatG' in (payload.macros ?? {}), false);
  assert.deepEqual(payload.macroSources, {
    proteinG: 'label_reported',
    carbsG: 'ai_estimated',
    sugarG: 'label_reported',
  });
  assert.deepEqual(payload.foodGroupTags, ['whole grains', 'fruit']);

  const roundTripped = readCalorieLogFromDoc(payload, 'userA');
  assert.deepEqual(roundTripped, extended);

  // Invalid provenance, unpaired time, and orphaned macroSource must be omitted
  const dirty = {
    ...makeExtendedCalorieLog({ logId: 'cal_dirty' }),
    timeSource: undefined,
    nutritionSource: 'label_verified' as unknown as CalorieLog['nutritionSource'],
    macros: { proteinG: 20, fatG: null as unknown as number },
    macroSources: {
      proteinG: 'label_reported',
      fatG: 'user_entered',
      sodiumMg: 'label_verified' as unknown as CalorieLog['nutritionSource'],
    },
  } as CalorieLog;

  const cleaned = sanitizeCalorieLog(dirty, 'userA');
  assert.equal('timeHHMM' in cleaned, false);
  assert.equal('timeSource' in cleaned, false);
  assert.equal('nutritionSource' in cleaned, false);
  assert.deepEqual(cleaned.macros, { proteinG: 20 });
  assert.deepEqual(cleaned.macroSources, { proteinG: 'label_reported' });
});

test('SleepLog sanitize/read preserves overnight wake-up and nap date semantics and rejects dishonest source pairs', () => {
  const overnight = makeSleepLog({
    sleepId: 'slp_overnight',
    dateKey: '2026-12-22',
    bedtimeHHMM: '23:30',
    wakeTimeHHMM: '06:45',
    timeInBedMinutes: 435,
    durationMinutes: 392,
    isNap: false,
  });
  const nap = makeSleepLog({
    sleepId: 'slp_nap',
    dateKey: '2026-12-21',
    bedtimeHHMM: '13:15',
    wakeTimeHHMM: '14:00',
    timeInBedMinutes: 45,
    durationMinutes: 40,
    isNap: true,
    source: 'healthkit',
    durationSource: 'wearable_measured',
    stages: { lightMin: 30, remMin: 10, awakeMin: 5 },
    awakeningsCount: 1,
  });

  const cleanOvernight = sanitizeSleepLog(overnight, 'userA');
  assert.equal(cleanOvernight.timeInBedMinutes, 435);
  assert.equal('stages' in cleanOvernight, false);
  assert.deepEqual(readSleepLogFromDoc(cleanOvernight), overnight);

  const cleanNap = sanitizeSleepLog(nap, 'userA');
  assert.equal(cleanNap.dateKey, '2026-12-21');
  assert.equal(cleanNap.isNap, true);
  assert.deepEqual(cleanNap.stages, { lightMin: 30, remMin: 10, awakeMin: 5 });
  assert.deepEqual(readSleepLogFromDoc(cleanNap), nap);

  assert.throws(
    () =>
      sanitizeSleepLog(
        makeSleepLog({ source: 'manual', durationSource: 'wearable_measured' }),
        'userA'
      ),
    /not permitted for source/
  );
  assert.throws(
    () => sanitizeSleepLog(makeSleepLog({ dateKey: '2026-02-30' }), 'userA'),
    /dateKey is invalid/
  );
});

test('repeated synchronization deduplicates CalorieLog and SleepLog deterministically without duplicates', () => {
  const c1 = makeExtendedCalorieLog({ logId: 'cal_b', dateKey: '2026-12-21', timeHHMM: '08:00' });
  const c2 = makeExtendedCalorieLog({
    logId: 'cal_a',
    dateKey: '2026-12-21',
    timeHHMM: '12:30',
    calories: 650,
  });
  const c2Updated = makeExtendedCalorieLog({
    logId: 'cal_a',
    dateKey: '2026-12-21',
    timeHHMM: '12:30',
    calories: 700,
  });

  const dedupedCals = dedupeCalorieLogs([c1, c2, c2Updated]);
  assert.equal(dedupedCals.length, 2);
  assert.deepEqual(
    dedupedCals.map((l) => l.logId),
    ['cal_a', 'cal_b']
  );
  assert.equal(dedupedCals[0].calories, 700);

  const s1 = makeSleepLog({ sleepId: 'slp_night', dateKey: '2026-12-22', bedtimeHHMM: '23:30', isNap: false });
  const s2 = makeSleepLog({
    sleepId: 'slp_nap',
    dateKey: '2026-12-22',
    bedtimeHHMM: '13:30',
    wakeTimeHHMM: '14:15',
    timeInBedMinutes: 45,
    durationMinutes: 40,
    isNap: true,
  });
  const s1Dup = makeSleepLog({
    sleepId: 'slp_night',
    dateKey: '2026-12-22',
    bedtimeHHMM: '23:30',
    isNap: false,
    qualityRating: 5,
  });

  const dedupedSleeps = dedupeSleepLogs([s2, s1, s1Dup]);
  assert.equal(dedupedSleeps.length, 2);
  assert.deepEqual(
    dedupedSleeps.map((s) => s.sleepId),
    ['slp_night', 'slp_nap']
  );
  assert.equal(dedupedSleeps[0].qualityRating, 5);

  const reSorted = sortSleepLogsDeterministically(dedupedSleeps);
  assert.deepEqual(
    reSorted.map((s) => s.sleepId),
    ['slp_night', 'slp_nap']
  );
  assert.deepEqual(
    sortCalorieLogsDeterministically([c1, c2Updated]).map((c) => c.logId),
    ['cal_a', 'cal_b']
  );
});

test('offline edits, deletions, and reconnection merge safely and replay sync statuses', async () => {
  const localEdit = makeExtendedCalorieLog({ logId: 'cal_1', calories: 420 });
  const cloudOlder = makeExtendedCalorieLog({ logId: 'cal_1', calories: 380 });
  const cloudDeleted = makeExtendedCalorieLog({ logId: 'cal_del' });
  const localOnly = makeExtendedCalorieLog({ logId: 'cal_new', dateKey: '2026-12-22' });
  const cloudOnly = makeExtendedCalorieLog({ logId: 'cal_cloud_only', dateKey: '2026-12-20' });

  const calMerge = mergeCalorieLogsWithCloud({
    localLogs: [localEdit, localOnly],
    cloudLogs: [cloudOlder, cloudDeleted, cloudOnly],
    ownerId: 'userA',
    meta: {
      pendingCalorieLogIds: ['cal_1', 'cal_new'],
      deletedCalorieLogIds: ['cal_del'],
      calorieLogUpdatedAtMs: { cal_1: 2000 },
    },
    cloudUpdatedAtMs: { cal_1: 1000 },
  });

  assert.deepEqual(
    calMerge.merged.map((c) => c.logId),
    ['cal_new', 'cal_1', 'cal_cloud_only']
  );
  assert.equal(calMerge.merged.find((c) => c.logId === 'cal_1')?.calories, 420);
  assert.deepEqual(
    calMerge.toUpload.map((c) => c.logId),
    ['cal_new', 'cal_1']
  );
  assert.deepEqual(calMerge.toDeleteRemote, ['cal_del']);

  // Ensure newer cloud value is NOT overwritten by stale local record
  const staleCheck = mergeCalorieLogsWithCloud({
    localLogs: [makeExtendedCalorieLog({ logId: 'cal_1', calories: 350 })],
    cloudLogs: [makeExtendedCalorieLog({ logId: 'cal_1', calories: 500 })],
    ownerId: 'userA',
    meta: {
      pendingCalorieLogIds: ['cal_1'],
      calorieLogUpdatedAtMs: { cal_1: 1000 },
    },
    cloudUpdatedAtMs: { cal_1: 5000 },
  });
  assert.equal(staleCheck.merged[0].calories, 500);
  assert.equal(staleCheck.toUpload.length, 0);

  const sleepMerge = mergeSleepLogsWithCloud({
    localLogs: [makeSleepLog({ sleepId: 'slp_local', notes: 'Updated offline' })],
    cloudLogs: [
      makeSleepLog({ sleepId: 'slp_local', notes: 'Old cloud' }),
      makeSleepLog({ sleepId: 'slp_del' }),
    ],
    ownerId: 'userA',
    meta: {
      pendingSleepLogIds: ['slp_local'],
      deletedSleepLogIds: ['slp_del'],
      sleepLogUpdatedAtMs: { slp_local: 2500 },
    },
    cloudUpdatedAtMs: { slp_local: 1500 },
  });
  assert.equal(sleepMerge.merged.length, 1);
  assert.equal(sleepMerge.merged[0].notes, 'Updated offline');
  assert.deepEqual(sleepMerge.toDeleteRemote, ['slp_del']);

  const uploadedCals: string[] = [];
  const deletedCals: string[] = [];
  const uploadedSleeps: string[] = [];
  const deletedSleeps: string[] = [];

  const replay = await replayPendingStage12Sync({
    uid: 'userA',
    localCalorieLogs: [localEdit, localOnly],
    localSleepLogs: [makeSleepLog({ sleepId: 'slp_local' })],
    meta: {
      pendingCalorieLogIds: ['cal_1', 'cal_new'],
      pendingSleepLogIds: ['slp_local'],
      deletedCalorieLogIds: ['cal_del'],
      deletedSleepLogIds: ['slp_del'],
      calorieLogUpdatedAtMs: { cal_1: 2000 },
      sleepLogUpdatedAtMs: { slp_local: 2500 },
    },
    uploadCalorieLog: async (_uid, log) => {
      if (log.logId === 'cal_new') throw new Error('network timeout');
      uploadedCals.push(log.logId);
    },
    deleteCalorieLog: async (_uid, id) => {
      deletedCals.push(id);
    },
    uploadSleepLog: async (_uid, log) => {
      uploadedSleeps.push(log.sleepId);
    },
    deleteSleepLog: async (_uid, id) => {
      deletedSleeps.push(id);
    },
  });

  assert.deepEqual(uploadedCals, ['cal_1']);
  assert.deepEqual(deletedCals, ['cal_del']);
  assert.deepEqual(uploadedSleeps, ['slp_local']);
  assert.deepEqual(deletedSleeps, ['slp_del']);
  assert.deepEqual(replay.calorieStatuses.cal_1, { state: 'synced' });
  assert.equal(replay.calorieStatuses.cal_new.state, 'failed');
  assert.deepEqual(replay.sleepStatuses.slp_local, { state: 'synced' });
  assert.deepEqual(replay.nextMeta.pendingCalorieLogIds, ['cal_new']);
  assert.deepEqual(replay.nextMeta.pendingSleepLogIds, []);
  assert.deepEqual(replay.nextMeta.deletedCalorieLogIds, []);
  assert.deepEqual(replay.nextMeta.deletedSleepLogIds, []);
});

test('local persistence reuses terra_daily_state_v3, preserves unrelated keys, isolates accounts, and drops malformed entries', () => {
  const storage = createMemoryStorage();
  storage.setItem(
    TERRA_LOCAL_STORAGE_KEY,
    JSON.stringify({
      settings: { uid: 'userA', dailyStepGoal: 9000 },
      waterLogs: [{ logId: 'w1', amountMl: 300 }],
      calorieLogs: [
        makeExtendedCalorieLog({ logId: 'cal_ok', ownerId: 'userA' }),
        { logId: 'bad id!', ownerId: 'userA' },
      ],
      sleepLogs: [
        makeSleepLog({ sleepId: 'slp_ok', ownerId: 'userA' }),
        { sleepId: 'slp_bad', ownerId: 'userA', bedtimeHHMM: '99:99' },
      ],
    })
  );

  // Account A sees only valid records
  const loadedA = loadLocalStage12Telemetry(storage, 'userA');
  assert.equal(loadedA.calorieLogs.length, 1);
  assert.equal(loadedA.sleepLogs.length, 1);
  assert.equal(loadedA.droppedCalorieCount, 1);
  assert.equal(loadedA.droppedSleepCount, 1);

  // Account B MUST NOT see Account A's local records
  const loadedB = loadLocalStage12Telemetry(storage, 'userB');
  assert.equal(loadedB.calorieLogs.length, 0);
  assert.equal(loadedB.sleepLogs.length, 0);

  // Updating Stage 12 telemetry preserves existing waterLogs & settings
  const saved = saveLocalStage12Telemetry({
    sleepLogs: [makeSleepLog({ sleepId: 'slp_ok', ownerId: 'userA', qualityRating: 5 })],
    syncMeta: { pendingSleepLogIds: ['slp_ok'] },
    storage,
  });
  assert.equal(saved, true);
  const rawAfter = JSON.parse(storage.getItem(TERRA_LOCAL_STORAGE_KEY) || '{}') as Record<string, unknown>;
  assert.ok(Array.isArray(rawAfter.waterLogs));
  assert.equal((rawAfter.settings as { dailyStepGoal: number }).dailyStepGoal, 9000);

  // Sign-out cleanup clears terra_daily_state_v3
  clearLocalTelemetryOnSignOut(storage);
  assert.equal(storage.getItem(TERRA_LOCAL_STORAGE_KEY), null);

  // Corrupted JSON degrades cleanly without throwing
  storage.setItem(TERRA_LOCAL_STORAGE_KEY, '{not valid json');
  const corrupted = loadLocalStage12Telemetry(storage, 'userA');
  assert.deepEqual(corrupted.calorieLogs, []);
  assert.deepEqual(corrupted.sleepLogs, []);
});

test('guest-to-account migration re-stamps ownerId and blocks foreign-account records', () => {
  const migrated = migrateGuestRecordsToAccount({
    sourceOwnerId: 'local-device',
    targetUid: 'userNew',
    guestCalorieLogs: [
      makeExtendedCalorieLog({ logId: 'cal_guest', ownerId: 'local-device' }),
      makeExtendedCalorieLog({ logId: 'cal_foreign', ownerId: 'userOther' }),
    ],
    guestSleepLogs: [
      makeSleepLog({ sleepId: 'slp_guest', ownerId: 'local-device' }),
    ],
  });

  assert.equal(migrated.migratedCalorieLogs.length, 1);
  assert.equal(migrated.migratedCalorieLogs[0].ownerId, 'userNew');
  assert.equal(migrated.migratedCalorieLogs[0].nutritionSource, 'label_reported');
  assert.equal(migrated.migratedSleepLogs.length, 1);
  assert.equal(migrated.migratedSleepLogs[0].ownerId, 'userNew');
  assert.equal(migrated.rejectedForeignCount, 1);

  const blocked = migrateGuestRecordsToAccount({
    sourceOwnerId: 'userA',
    targetUid: 'userB',
    guestCalorieLogs: [makeExtendedCalorieLog({ ownerId: 'userA' })],
    guestSleepLogs: [makeSleepLog({ ownerId: 'userA' })],
  });
  assert.equal(blocked.migratedCalorieLogs.length, 0);
  assert.equal(blocked.migratedSleepLogs.length, 0);
  assert.equal(blocked.rejectedForeignCount, 2);
});

test('deterministic pagination retrieves records across multiple pages and reports truncation explicitly', async () => {
  const dataset = Array.from({ length: 5 }, (_, i) => `doc_${i + 1}`);
  const full = await fetchPaginatedRecords<string, number>({
    pageSize: 2,
    maxPages: 4,
    fetchPage: async (cursor, pageSize) => {
      const start = cursor === null ? 0 : cursor;
      const slice = dataset.slice(start, start + pageSize);
      return {
        items: slice,
        rawCount: slice.length,
        lastCursor: slice.length > 0 ? start + slice.length : null,
      };
    },
  });
  assert.deepEqual(full.items, dataset);
  assert.equal(full.truncated, false);

  const capped = await fetchPaginatedRecords<string, number>({
    pageSize: 2,
    maxPages: 2,
    fetchPage: async (cursor, pageSize) => {
      const start = cursor === null ? 0 : cursor;
      const slice = dataset.slice(start, start + pageSize);
      return {
        items: slice,
        rawCount: slice.length,
        lastCursor: slice.length > 0 ? start + slice.length : null,
      };
    },
  });
  assert.deepEqual(capped.items, ['doc_1', 'doc_2', 'doc_3', 'doc_4']);
  assert.equal(capped.truncated, true);
});

test('cloudSync.ts attaches serverTimestamp, deletes sleepLogs, and paginates calorieLogs/sleepLogs without composite orderBy queries', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync.ts'),
    'utf8'
  );
  assert.match(
    source,
    /export function sanitizeCalorieLog[\s\S]*?buildSanitizedCalorieLogData\(log, uid\)[\s\S]*?updatedAt: serverTimestamp\(\)/
  );
  assert.match(
    source,
    /export function sanitizeSleepLog[\s\S]*?buildSanitizedSleepLogData\(log, uid\)[\s\S]*?updatedAt: serverTimestamp\(\)/
  );
  assert.ok(source.includes('sleepLogs?: SleepLog[]'));
  assert.ok(source.includes("users/${uid}/sleepLogs"));
  assert.ok(source.includes("for (const paginatedSub of ['calorieLogs', 'sleepLogs'] as const)"));
  assert.ok(source.includes('startAfter(cursor)'));
  assert.equal(source.includes('orderBy('), false);
});

test('Checkpoint 3 timestamp extraction, offline queue reload, stale-overwrite guard, and cloudSync timestamp exposure', () => {
  assert.equal(extractFirestoreTimestampMs({ toMillis: () => 1700000000123.6 }), 1700000000124);
  assert.equal(extractFirestoreTimestampMs({ seconds: 1700000000, nanoseconds: 500_000_000 }), 1700000000500);
  assert.equal(extractFirestoreTimestampMs(1700000000000), 1700000000000);
  assert.equal(extractFirestoreTimestampMs(null), null);

  const storage = createMemoryStorage();
  storage.setItem(
    TERRA_LOCAL_STORAGE_KEY,
    JSON.stringify({
      settings: { uid: 'userA', dailyStepGoal: 8500 },
      waterLogs: [{ logId: 'w_keep', amountMl: 500 }],
      measurementLogs: [{ logId: 'm_keep', weightKg: 70 }],
    })
  );

  // Offline upsert + offline delete persisted under terra_daily_state_v3
  let meta = normalizeLocalSyncMetadata(null);
  meta = recordPendingStage12Upsert(meta, 'calorie', 'cal_stale', 2000);
  meta = recordPendingStage12Upsert(meta, 'sleep', 'slp_offline', 3000);
  meta = recordPendingStage12Delete(meta, 'calorie', 'cal_deleted', true);

  const saved = saveLocalStage12Telemetry({
    calorieLogs: [makeExtendedCalorieLog({ logId: 'cal_stale', ownerId: 'userA', calories: 300 })],
    sleepLogs: [makeSleepLog({ sleepId: 'slp_offline', ownerId: 'userA', notes: 'Offline nap' })],
    syncMeta: meta,
    storage,
  });
  assert.equal(saved, true);

  // Simulate reload
  const reloaded = loadLocalStage12Telemetry(storage, 'userA');
  assert.equal(reloaded.calorieLogs.length, 1);
  assert.equal(reloaded.sleepLogs.length, 1);
  assert.deepEqual(reloaded.syncMeta.pendingCalorieLogIds, ['cal_stale']);
  assert.deepEqual(reloaded.syncMeta.pendingSleepLogIds, ['slp_offline']);
  assert.deepEqual(reloaded.syncMeta.deletedCalorieLogIds, ['cal_deleted']);

  // Merge with newer cloud cal_stale (5000 > 2000) and existing cloud cal_deleted
  const calMerge = mergeCalorieLogsWithCloud({
    localLogs: reloaded.calorieLogs,
    cloudLogs: [
      makeExtendedCalorieLog({ logId: 'cal_stale', ownerId: 'userA', calories: 640 }),
      makeExtendedCalorieLog({ logId: 'cal_deleted', ownerId: 'userA', calories: 250 }),
    ],
    ownerId: 'userA',
    meta: reloaded.syncMeta,
    cloudUpdatedAtMs: { cal_stale: 5000, cal_deleted: 4000 },
  });
  const sleepMerge = mergeSleepLogsWithCloud({
    localLogs: reloaded.sleepLogs,
    cloudLogs: [],
    ownerId: 'userA',
    meta: reloaded.syncMeta,
    cloudUpdatedAtMs: {},
  });

  // Stale offline edit does NOT overwrite newer cloud record
  assert.equal(calMerge.merged.length, 1);
  assert.equal(calMerge.merged[0].calories, 640);
  assert.equal(calMerge.toUpload.length, 0);
  assert.deepEqual(calMerge.toDeleteRemote, ['cal_deleted']);
  assert.deepEqual(
    sleepMerge.toUpload.map((s) => s.sleepId),
    ['slp_offline']
  );

  const nextMeta = buildNextSyncMetaAfterMerge({
    prevMeta: reloaded.syncMeta,
    calorieToUpload: calMerge.toUpload,
    calorieToDeleteRemote: calMerge.toDeleteRemote,
    sleepToUpload: sleepMerge.toUpload,
    sleepToDeleteRemote: sleepMerge.toDeleteRemote,
    cloudCalorieUpdatedAtMs: { cal_stale: 5000, cal_deleted: 4000 },
    cloudSleepUpdatedAtMs: {},
  });
  assert.deepEqual(nextMeta.pendingCalorieLogIds, []);
  assert.equal(nextMeta.calorieLogUpdatedAtMs.cal_stale, 5000);
  assert.deepEqual(nextMeta.deletedCalorieLogIds, ['cal_deleted']);
  assert.deepEqual(nextMeta.pendingSleepLogIds, ['slp_offline']);

  const cleared = clearPendingStage12Id(nextMeta, 'sleep', 'slp_offline');
  assert.deepEqual(cleared.pendingSleepLogIds, []);

  // Unrelated state keys in terra_daily_state_v3 remain untouched
  const rawAfter = JSON.parse(storage.getItem(TERRA_LOCAL_STORAGE_KEY) || '{}') as Record<string, unknown>;
  assert.equal((rawAfter.settings as { dailyStepGoal: number }).dailyStepGoal, 8500);
  assert.equal((rawAfter.waterLogs as unknown[]).length, 1);
  assert.equal((rawAfter.measurementLogs as unknown[]).length, 1);

  const cloudSyncSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync.ts'),
    'utf8'
  );
  assert.ok(cloudSyncSrc.includes('calorieLogUpdatedAtMs'));
  assert.ok(cloudSyncSrc.includes('sleepLogUpdatedAtMs'));
  assert.ok(cloudSyncSrc.includes('extractFirestoreTimestampMs(data.updatedAt)'));
});

test('Checkpoint 3 App.tsx integrates Stage 12 sync without adding new localStorage keys', () => {
  const appSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  assert.ok(appSrc.includes('loadLocalStage12Telemetry('));
  assert.ok(appSrc.includes('saveLocalStage12Telemetry('));
  assert.ok(appSrc.includes('replayPendingStage12Sync('));
  assert.ok(appSrc.includes('mergeCalorieLogsWithCloud('));
  assert.ok(appSrc.includes('mergeSleepLogsWithCloud('));
  assert.ok(appSrc.includes('migrateGuestRecordsToAccount('));
  assert.ok(appSrc.includes('clearLocalTelemetryOnSignOut()'));
  assert.ok(appSrc.includes('cloud.calorieLogUpdatedAtMs'));
  assert.ok(appSrc.includes('cloud.sleepLogUpdatedAtMs'));
  assert.ok(appSrc.includes("const LOCAL_STORAGE_KEY = 'terra_daily_state_v3';"));
  // Confirm no new localStorage keys were introduced beyond the 6 pre-existing keys
  const allowedKeys = new Set([
    'LOCAL_STORAGE_KEY',
    'SAVED_ACCOUNTS_KEY',
    'THEME_EXPLICIT_KEY',
    'THEME_DEFAULT_MIGRATED_KEY',
    'FRESH_START_EPOCH_KEY',
    "'terra_daily_onboarding_seen_v1'",
  ]);
  const keyMatches = Array.from(
    appSrc.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(([^,)\s]+)/g)
  ).map((m) => m[1]);
  assert.ok(keyMatches.length > 0);
  for (const keyExpr of keyMatches) {
    assert.ok(allowedKeys.has(keyExpr), `Unexpected localStorage key: ${keyExpr}`);
  }
});
