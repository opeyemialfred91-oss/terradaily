import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { DailySnapshot } from '../types/telemetry';
import { TERRA_LOCAL_STORAGE_KEY, type StorageLike } from './stage12SyncCore';
import {
  buildPriorityDateKeys,
  createDerivedStepFields,
  fetchSnapshotsWithPriority,
  getPendingSnapshotDateKeys,
  isSnapshotEffectivelyZero,
  loadLocalSnapshotSyncMeta,
  markSnapshotSynced,
  mergeLocalSnapshotsAcrossTabs,
  reconcileAllSnapshotsWithCloud,
  reconcileSnapshotWithCloud,
  recordLocalSnapshotMutation,
  saveLocalSnapshotSyncMeta,
  shouldAutoWriteSnapshotOnRollover,
  type SnapshotMetaEntry,
  type SnapshotSyncMetaMap,
} from './stage13SnapshotSyncCore';

function makeSnapshot(
  dateKey: string,
  totalSteps: number,
  overrides: Partial<DailySnapshot> = {}
): DailySnapshot {
  const hourlySteps = new Array<number>(24).fill(0);
  if (totalSteps > 0) hourlySteps[10] = totalSteps;
  const hourlyScreenMinutes = new Array<number>(24).fill(0);
  const hourlyMobileDataMb = new Array<number>(24).fill(0);
  return {
    dateKey,
    ownerId: 'user-1',
    ...createDerivedStepFields(totalSteps),
    avgHeartRate: 0,
    restingHeartRate: 0,
    totalScreenMinutes: 0,
    totalMobileDataMb: 0,
    totalWifiDataMb: 0,
    hourlySteps,
    hourlyScreenMinutes,
    hourlyMobileDataMb,
    ...overrides,
  };
}

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

function formatOffsetDateKey(baseYmd: string, offsetDays: number): string {
  const [y, m, d] = baseYmd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offsetDays, 12, 0, 0);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

test('1. Newer pending local data wins over stale cloud data and queues upload', () => {
  const dk = '2026-12-23';
  const localSnap = makeSnapshot(dk, 6420);
  const cloudSnap = makeSnapshot(dk, 4100);
  const localMeta: SnapshotMetaEntry = {
    updatedAtMs: 2_000_000,
    baseCloudUpdatedAtMs: 1_000_000,
    baseSteps: 4100,
    pendingDelta: 2320,
    pending: true,
    changeKind: 'auto_delta',
  };

  const res = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap,
    cloudSnap,
    localMeta,
    cloudUpdatedAtMs: 1_000_000,
    ownerId: 'user-1',
  });

  assert.equal(res.winner, 'local');
  assert.equal(res.needsUpload, true);
  assert.equal(res.resolvedSnap?.totalSteps, 6420);
  assert.equal(res.nextMeta?.pending, true);
  assert.equal(res.nextMeta?.baseCloudUpdatedAtMs, 1_000_000);
});

test('2. Newer cloud data wins over stale synced local data (including lower cloud total)', () => {
  const dk = '2026-12-23';
  const localSnap = makeSnapshot(dk, 9500);
  const cloudSnap = makeSnapshot(dk, 5200);
  const localMeta: SnapshotMetaEntry = {
    updatedAtMs: 1_000_000,
    baseCloudUpdatedAtMs: 1_000_000,
    baseSteps: 9500,
    pendingDelta: 0,
    pending: false,
    changeKind: 'authoritative',
  };

  const res = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap,
    cloudSnap,
    localMeta,
    cloudUpdatedAtMs: 3_000_000,
    ownerId: 'user-1',
  });

  assert.equal(res.winner, 'cloud');
  assert.equal(res.needsUpload, false);
  assert.equal(res.resolvedSnap?.totalSteps, 5200);
  assert.equal(res.nextMeta?.pending, false);
  assert.equal(res.nextMeta?.baseCloudUpdatedAtMs, 3_000_000);
});

test('3. Missing today document with >60 historical snapshots is retrieved via pagination + direct priority lookup', async () => {
  const todayKey = '2026-12-23';
  const pendingOldKey = '2026-09-01';
  const historical: Array<{ snapshot: DailySnapshot; updatedAtMs: number }> = [];
  for (let i = 1; i <= 75; i += 1) {
    const dk = formatOffsetDateKey(todayKey, -i);
    historical.push({
      snapshot: makeSnapshot(dk, 2000 + i * 10),
      updatedAtMs: 1_000_000 + i,
    });
  }
  const todayDoc = {
    snapshot: makeSnapshot(todayKey, 3456),
    updatedAtMs: 9_999_999,
  };
  const pendingOldDoc = {
    snapshot: makeSnapshot(pendingOldKey, 1234),
    updatedAtMs: 8_888_888,
  };

  // Simulate an unordered paginated scan that omits both todayKey and pendingOldKey
  const directLookups: string[] = [];
  const meta: SnapshotSyncMetaMap = {
    [pendingOldKey]: {
      updatedAtMs: 7_777_777,
      baseCloudUpdatedAtMs: 0,
      baseSteps: 0,
      pendingDelta: 1234,
      pending: true,
      changeKind: 'auto_delta',
    },
  };
  const priorityDateKeys = buildPriorityDateKeys({ todayKey, recentDays: 7, meta });

  const fetched = await fetchSnapshotsWithPriority<number>({
    pageSize: 30,
    maxPages: 4,
    priorityDateKeys,
    fetchPage: async (cursor, pageSize) => {
      const start = cursor ?? 0;
      const slice = historical.slice(start, start + pageSize);
      const nextCursor = start + slice.length < historical.length ? start + slice.length : null;
      return {
        items: slice,
        rawCount: slice.length,
        lastCursor: nextCursor,
      };
    },
    fetchByDateKey: async (dk) => {
      directLookups.push(dk);
      if (dk === todayKey) return todayDoc;
      if (dk === pendingOldKey) return pendingOldDoc;
      return null;
    },
  });

  assert.equal(fetched.truncated, false);
  assert.equal(Object.keys(fetched.snapshots).length, 77);
  assert.equal(fetched.snapshots[todayKey]?.totalSteps, 3456);
  assert.equal(fetched.updatedAtMs[todayKey], 9_999_999);
  assert.equal(fetched.snapshots[pendingOldKey]?.totalSteps, 1234);
  assert.ok(directLookups.includes(todayKey));
  assert.ok(directLookups.includes(pendingOldKey));
});

test('4. Offline changes persist through refresh in terra_daily_state_v3 and preserve concurrent in-flight edits on reconnect', () => {
  const dk = '2026-12-23';
  const storage = createMemoryStorage({
    [TERRA_LOCAL_STORAGE_KEY]: JSON.stringify({
      settings: { uid: 'user-1' },
      stage12SyncMeta: { pendingCalorieLogIds: ['cal_1'] },
      unrelatedFlag: true,
    }),
  });

  const baseSnap = makeSnapshot(dk, 1000);
  const afterOfflineWalk = makeSnapshot(dk, 1600);
  let meta: SnapshotSyncMetaMap = {
    [dk]: {
      updatedAtMs: 1_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 1000,
      pendingDelta: 0,
      pending: false,
      changeKind: 'authoritative',
    },
  };

  meta = recordLocalSnapshotMutation({
    prevMeta: meta,
    dateKey: dk,
    prevSnap: baseSnap,
    nextSnap: afterOfflineWalk,
    changeKind: 'auto_delta',
    stepDelta: 600,
    nowMs: 2_000,
  });

  assert.equal(saveLocalSnapshotSyncMeta(meta, storage), true);
  // Zero new localStorage keys introduced
  assert.deepEqual(Object.keys(storage.dump()), [TERRA_LOCAL_STORAGE_KEY]);
  const rawAfter = JSON.parse(storage.getItem(TERRA_LOCAL_STORAGE_KEY) || '{}');
  assert.equal(rawAfter.unrelatedFlag, true);
  assert.deepEqual(rawAfter.stage12SyncMeta, { pendingCalorieLogIds: ['cal_1'] });

  // Simulated browser refresh
  const reloadedMeta = loadLocalSnapshotSyncMeta(storage);
  assert.deepEqual(getPendingSnapshotDateKeys(reloadedMeta), [dk]);
  assert.equal(reloadedMeta[dk]?.pendingDelta, 600);

  // Reconnect reconciliation keeps local offline edit queued for upload
  const reconciled = reconcileAllSnapshotsWithCloud({
    localSnapshots: { [dk]: afterOfflineWalk },
    cloudSnapshots: { [dk]: baseSnap },
    localMeta: reloadedMeta,
    cloudUpdatedAtMs: { [dk]: 1_000 },
    ownerId: 'user-1',
  });
  assert.deepEqual(reconciled.pendingUploadDateKeys, [dk]);
  assert.equal(reconciled.mergedSnapshots[dk]?.totalSteps, 1600);

  // While upload of 1600 (t=2000) is in flight, user walks 250 more steps (t=2500)
  const preWriteLocalMs = reconciled.nextMeta[dk].updatedAtMs;
  const metaDuringWrite = recordLocalSnapshotMutation({
    prevMeta: reconciled.nextMeta,
    dateKey: dk,
    prevSnap: afterOfflineWalk,
    nextSnap: makeSnapshot(dk, 1850),
    changeKind: 'auto_delta',
    stepDelta: 250,
    nowMs: 2_500,
  });

  // Upload of 1600 completes: must keep pending: true because newer edit arrived, while advancing baseCloudUpdatedAtMs
  const afterInFlightAck = markSnapshotSynced({
    prevMeta: metaDuringWrite,
    dateKey: dk,
    syncedSnap: afterOfflineWalk,
    syncedLocalUpdatedAtMs: preWriteLocalMs,
    cloudUpdatedAtMs: 2_200,
  });
  assert.equal(afterInFlightAck[dk].pending, true);
  assert.equal(afterInFlightAck[dk].baseCloudUpdatedAtMs, 2_200);
  assert.equal(afterInFlightAck[dk].updatedAtMs, 2_500);

  // Subsequent upload of 1850 completes with no newer edits: clears pending
  const finalMeta = markSnapshotSynced({
    prevMeta: afterInFlightAck,
    dateKey: dk,
    syncedSnap: makeSnapshot(dk, 1850),
    syncedLocalUpdatedAtMs: 2_500,
    cloudUpdatedAtMs: 2_600,
  });
  assert.equal(finalMeta[dk].pending, false);
  assert.equal(finalMeta[dk].pendingDelta, 0);
  assert.equal(finalMeta[dk].baseCloudUpdatedAtMs, 2_600);
});

test('5. Midnight rollover and initial_zero never overwrite valid cloud or local data', () => {
  const dk = '2026-12-23';
  const zeroToday = makeSnapshot(dk, 0);
  const realCloudToday = makeSnapshot(dk, 4800);
  const initialMeta = recordLocalSnapshotMutation({
    prevMeta: {},
    dateKey: dk,
    prevSnap: null,
    nextSnap: zeroToday,
    changeKind: 'initial_zero',
  });

  assert.equal(isSnapshotEffectivelyZero(zeroToday), true);
  assert.equal(initialMeta[dk].pending, false);
  assert.equal(shouldAutoWriteSnapshotOnRollover(zeroToday, initialMeta[dk]), false);
  assert.equal(
    shouldAutoWriteSnapshotOnRollover(
      makeSnapshot('2026-12-22', 7200),
      undefined
    ),
    true
  );

  // Empty local fresh-day scaffold must NEVER overwrite valid cloud data
  const cloudProtected = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: zeroToday,
    cloudSnap: realCloudToday,
    localMeta: initialMeta[dk],
    cloudUpdatedAtMs: 5_000,
    ownerId: 'user-1',
  });
  assert.equal(cloudProtected.winner, 'cloud');
  assert.equal(cloudProtected.resolvedSnap?.totalSteps, 4800);
  assert.equal(cloudProtected.needsUpload, false);

  // Empty local scaffold with no cloud doc must NOT queue an empty 0-write
  const localOnlyScaffold = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: zeroToday,
    cloudSnap: null,
    localMeta: initialMeta[dk],
    cloudUpdatedAtMs: 0,
    ownerId: 'user-1',
  });
  assert.equal(localOnlyScaffold.needsUpload, false);

  // Legacy non-zero local activity with missing metadata is protected from an empty zero cloud doc
  const legacyProtected = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 3100),
    cloudSnap: zeroToday,
    localMeta: undefined,
    cloudUpdatedAtMs: 4_000,
    ownerId: 'user-1',
  });
  assert.equal(legacyProtected.winner, 'local');
  assert.equal(legacyProtected.resolvedSnap?.totalSteps, 3100);
  assert.equal(legacyProtected.needsUpload, true);
});

test('6. Conflicting writes across multiple tabs and devices reconcile safely', () => {
  const dk = '2026-12-23';

  // 6a. Multi-tab: stale tab initial_zero cannot clobber active tab; newer tab wins
  const activeSnap = makeSnapshot(dk, 3000);
  const zeroSnap = makeSnapshot(dk, 0);
  const staleTabIgnored = mergeLocalSnapshotsAcrossTabs({
    currentSnapshots: { [dk]: activeSnap },
    currentMeta: {
      [dk]: {
        updatedAtMs: 2_000,
        baseCloudUpdatedAtMs: 1_000,
        baseSteps: 2000,
        pendingDelta: 1000,
        pending: true,
        changeKind: 'auto_delta',
      },
    },
    incomingSnapshots: { [dk]: zeroSnap },
    incomingMeta: {
      [dk]: {
        updatedAtMs: 9_999,
        baseCloudUpdatedAtMs: 0,
        baseSteps: 0,
        pendingDelta: 0,
        pending: false,
        changeKind: 'initial_zero',
      },
    },
    ownerId: 'user-1',
  });
  assert.equal(staleTabIgnored.changed, false);
  assert.equal(staleTabIgnored.mergedSnapshots[dk]?.totalSteps, 3000);

  const newerTabAccepted = mergeLocalSnapshotsAcrossTabs({
    currentSnapshots: { [dk]: activeSnap },
    currentMeta: {
      [dk]: {
        updatedAtMs: 2_000,
        baseCloudUpdatedAtMs: 1_000,
        baseSteps: 2000,
        pendingDelta: 1000,
        pending: true,
        changeKind: 'auto_delta',
      },
    },
    incomingSnapshots: { [dk]: makeSnapshot(dk, 3450) },
    incomingMeta: {
      [dk]: {
        updatedAtMs: 2_500,
        baseCloudUpdatedAtMs: 2_500,
        baseSteps: 3450,
        pendingDelta: 0,
        pending: false,
        changeKind: 'authoritative',
      },
    },
    ownerId: 'user-1',
  });
  assert.equal(newerTabAccepted.changed, true);
  assert.equal(newerTabAccepted.mergedSnapshots[dk]?.totalSteps, 3450);

  // 6b. Multi-device concurrent auto_delta: rebases pending delta onto newer cloud snapshot
  const deviceACloud = makeSnapshot(dk, 5000); // advanced from 4000 (+1000 on Device A)
  const deviceBLocal = makeSnapshot(dk, 4300); // advanced from 4000 (+300 on Device B)
  deviceBLocal.hourlySteps[14] = 300;
  deviceBLocal.hourlySteps[10] = 4000;
  const rebased = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: deviceBLocal,
    cloudSnap: deviceACloud,
    localMeta: {
      updatedAtMs: 3_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 4000,
      pendingDelta: 300,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 2_500,
    ownerId: 'user-1',
  });
  assert.equal(rebased.winner, 'rebased');
  assert.equal(rebased.needsUpload, true);
  assert.equal(rebased.resolvedSnap?.totalSteps, 5300);
  assert.equal(rebased.resolvedSnap?.hourlySteps[14], 300);
  assert.equal(rebased.resolvedSnap?.hourlySteps[10], 5000);

  // 6c. Multi-device concurrent non_step_update: merges local screen/data fields onto cloud's newer steps
  const screenHourly = new Array<number>(24).fill(0);
  screenHourly[12] = 45;
  const mobileHourly = new Array<number>(24).fill(0);
  mobileHourly[12] = 120;
  const merged = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 4000, {
      totalScreenMinutes: 45,
      totalMobileDataMb: 120,
      totalWifiDataMb: 500,
      hourlyScreenMinutes: screenHourly,
      hourlyMobileDataMb: mobileHourly,
    }),
    cloudSnap: makeSnapshot(dk, 6200),
    localMeta: {
      updatedAtMs: 3_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 4000,
      pendingDelta: 0,
      pending: true,
      changeKind: 'non_step_update',
    },
    cloudUpdatedAtMs: 2_500,
    ownerId: 'user-1',
  });
  assert.equal(merged.winner, 'merged');
  assert.equal(merged.needsUpload, true);
  assert.equal(merged.resolvedSnap?.totalSteps, 6200);
  assert.equal(merged.resolvedSnap?.totalScreenMinutes, 45);
  assert.equal(merged.resolvedSnap?.totalMobileDataMb, 120);
  assert.equal(merged.resolvedSnap?.totalWifiDataMb, 500);
});

test('7. Legitimate authoritative step-total corrections and decreases (including 0) are preserved', () => {
  const dk = '2026-12-23';
  const inflatedCloud = makeSnapshot(dk, 14500);
  const correctedLocal = makeSnapshot(dk, 7800);

  // Concurrent conflict: newer authoritative correction wins despite being LOWER than cloud
  const resLower = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: correctedLocal,
    cloudSnap: inflatedCloud,
    localMeta: {
      updatedAtMs: 6_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 14500,
      pendingDelta: 0,
      pending: true,
      changeKind: 'authoritative',
    },
    cloudUpdatedAtMs: 4_000,
    ownerId: 'user-1',
  });
  assert.equal(resLower.winner, 'local');
  assert.equal(resLower.needsUpload, true);
  assert.equal(resLower.resolvedSnap?.totalSteps, 7800);

  // Older authoritative local edit loses to newer authoritative cloud correction
  const resCloudNewer = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 12000),
    cloudSnap: makeSnapshot(dk, 6500),
    localMeta: {
      updatedAtMs: 3_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 12000,
      pendingDelta: 0,
      pending: true,
      changeKind: 'authoritative',
    },
    cloudUpdatedAtMs: 5_000,
    ownerId: 'user-1',
  });
  assert.equal(resCloudNewer.winner, 'cloud');
  assert.equal(resCloudNewer.needsUpload, false);
  assert.equal(resCloudNewer.resolvedSnap?.totalSteps, 6500);

  // Explicit authoritative reset to 0 is allowed (not blocked as accidental initial_zero)
  const resZeroReset = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 0),
    cloudSnap: makeSnapshot(dk, 5000),
    localMeta: {
      updatedAtMs: 7_000,
      baseCloudUpdatedAtMs: 4_000,
      baseSteps: 5000,
      pendingDelta: 0,
      pending: true,
      changeKind: 'authoritative',
    },
    cloudUpdatedAtMs: 4_000,
    ownerId: 'user-1',
  });
  assert.equal(resZeroReset.winner, 'local');
  assert.equal(resZeroReset.needsUpload, true);
  assert.equal(resZeroReset.resolvedSnap?.totalSteps, 0);
});

test('8. Static wiring invariants for Stage 13.1 (no orderBy, no new localStorage keys, safe rollover & hydration)', () => {
  const cloudSyncSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync.ts'),
    'utf8'
  );
  assert.equal(
    cloudSyncSource.includes('orderBy('),
    false,
    'cloudSync.ts must not introduce orderBy('
  );
  assert.ok(cloudSyncSource.includes('fetchSnapshotsWithPriority'));
  assert.ok(cloudSyncSource.includes('syncDailySnapshotSafely'));
  assert.ok(cloudSyncSource.includes('runTransaction'));

  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  assert.ok(appSource.includes('reconcileAllSnapshotsWithCloud'));
  assert.ok(appSource.includes('mergeLocalSnapshotsAcrossTabs'));
  assert.ok(appSource.includes('shouldAutoWriteSnapshotOnRollover'));
  assert.ok(appSource.includes("changeKind: 'initial_zero'"));
  // Confirm handleStepsRecorded no longer mutates a closure variable inside setSnapshots updater
  assert.equal(
    appSource.includes('let nextUpdatedSnap: DailySnapshot | null = null;'),
    false,
    'App.tsx must compute snapshot updates synchronously before setSnapshots'
  );

  // Confirm no new localStorage key literals exist in App.tsx beyond the pre-existing baseline
  const keyMatches = new Set(
    Array.from(appSource.matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*['"]([^'"]+)['"]/g)).map(
      (m) => m[1]
    )
  );
  for (const literal of keyMatches) {
    assert.ok(
      [
        'terra_daily_state_v3',
        'terra_theme_explicit',
        'terra_theme_default_light_v1',
        'terra_daily_onboarding_seen_v1',
      ].includes(literal),
      `Unexpected localStorage key literal: ${literal}`
    );
  }
});

test('9. Unbased clock-skew reconciliation protects newer local steps, merges disjoint hours, and enforces per-user ownership', () => {
  const dk = '2026-12-27';

  // 9a. Local device clock trails cloud timestamp (baseCloudMs === 0), but local has MORE steps in the same hour
  const cloudOlderTotal = makeSnapshot(dk, 4000);
  const localNewerTotal = makeSnapshot(dk, 4450);
  const skewSameHour = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: localNewerTotal,
    cloudSnap: cloudOlderTotal,
    localMeta: {
      updatedAtMs: 1_500_000, // local clock behind cloud
      baseCloudUpdatedAtMs: 0,
      baseSteps: 4000,
      pendingDelta: 450,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 1_560_000, // cloud timestamp ahead by 60s
    ownerId: 'user-1',
  });
  assert.equal(skewSameHour.winner, 'rebased');
  assert.equal(skewSameHour.needsUpload, true);
  assert.equal(skewSameHour.resolvedSnap?.totalSteps, 4450);
  assert.equal(skewSameHour.reason, 'unbased_clock_skew_reconciled');

  // 9b. Concurrent devices with baseCloudMs === 0 across disjoint hours merge without double counting
  const deviceACloud = makeSnapshot(dk, 3200);
  const deviceBHourly = new Array<number>(24).fill(0);
  deviceBHourly[15] = 600;
  const deviceBLocal = makeSnapshot(dk, 600, { hourlySteps: deviceBHourly });
  const skewDisjoint = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: deviceBLocal,
    cloudSnap: deviceACloud,
    localMeta: {
      updatedAtMs: 1_400_000,
      baseCloudUpdatedAtMs: 0,
      baseSteps: 0,
      pendingDelta: 600,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 1_500_000,
    ownerId: 'user-1',
  });
  assert.equal(skewDisjoint.winner, 'rebased');
  assert.equal(skewDisjoint.resolvedSnap?.totalSteps, 3800);
  assert.equal(skewDisjoint.resolvedSnap?.hourlySteps[10], 3200);
  assert.equal(skewDisjoint.resolvedSnap?.hourlySteps[15], 600);

  // 9c. Stale smaller local auto_delta already covered by cloud keeps cloud without double counting
  const covered = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 3000),
    cloudSnap: makeSnapshot(dk, 4000),
    localMeta: {
      updatedAtMs: 1_400_000,
      baseCloudUpdatedAtMs: 0,
      baseSteps: 2900,
      pendingDelta: 100,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 1_500_000,
    ownerId: 'user-1',
  });
  assert.equal(covered.winner, 'cloud');
  assert.equal(covered.needsUpload, false);
  assert.equal(covered.resolvedSnap?.totalSteps, 4000);

  // 9d. Zero pendingDelta under clock skew never overwrites cloud
  const zeroDelta = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 5000),
    cloudSnap: makeSnapshot(dk, 4000),
    localMeta: {
      updatedAtMs: 1_400_000,
      baseCloudUpdatedAtMs: 0,
      baseSteps: 5000,
      pendingDelta: 0,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 1_500_000,
    ownerId: 'user-1',
  });
  assert.equal(zeroDelta.winner, 'cloud');
  assert.equal(zeroDelta.needsUpload, false);

  // 9e. non_step_update under clock skew preserves cloud steps and merges screen/data fields
  const mergedNonStep = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 1000, { totalScreenMinutes: 75 }),
    cloudSnap: makeSnapshot(dk, 6000, { totalScreenMinutes: 20 }),
    localMeta: {
      updatedAtMs: 1_400_000,
      baseCloudUpdatedAtMs: 0,
      baseSteps: 1000,
      pendingDelta: 0,
      pending: true,
      changeKind: 'non_step_update',
    },
    cloudUpdatedAtMs: 1_500_000,
    ownerId: 'user-1',
  });
  assert.equal(mergedNonStep.winner, 'merged');
  assert.equal(mergedNonStep.resolvedSnap?.totalSteps, 6000);
  assert.equal(mergedNonStep.resolvedSnap?.totalScreenMinutes, 75);

  // 9f. Different account's local snapshot never merges into active user's cloud record
  const wrongOwner = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: makeSnapshot(dk, 9999, { ownerId: 'other-user' }),
    cloudSnap: makeSnapshot(dk, 4000, { ownerId: 'user-1' }),
    localMeta: {
      updatedAtMs: 2_000_000,
      baseCloudUpdatedAtMs: 0,
      baseSteps: 0,
      pendingDelta: 9999,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 1_500_000,
    ownerId: 'user-1',
  });
  assert.equal(wrongOwner.winner, 'cloud');
  assert.equal(wrongOwner.needsUpload, false);
  assert.equal(wrongOwner.resolvedSnap?.totalSteps, 4000);
  assert.equal(wrongOwner.reason, 'owner_mismatch_cloud_kept');

  // 9g. Offline pending snapshot stays queued across repeated local mutations until markSnapshotSynced
  let meta: SnapshotSyncMetaMap = {};
  meta = recordLocalSnapshotMutation({
    prevMeta: meta,
    dateKey: dk,
    prevSnap: makeSnapshot(dk, 1000),
    nextSnap: makeSnapshot(dk, 1150),
    changeKind: 'auto_delta',
    stepDelta: 150,
    nowMs: 2_000_000,
  });
  meta = recordLocalSnapshotMutation({
    prevMeta: meta,
    dateKey: dk,
    prevSnap: makeSnapshot(dk, 1150),
    nextSnap: makeSnapshot(dk, 1300),
    changeKind: 'auto_delta',
    stepDelta: 150,
    nowMs: 2_005_000,
  });
  assert.deepEqual(getPendingSnapshotDateKeys(meta), [dk]);
  assert.equal(meta[dk]?.pendingDelta, 300);

  // Sync completion only clears pending if no newer offline mutation arrived
  const stillPending = markSnapshotSynced({
    prevMeta: meta,
    dateKey: dk,
    syncedSnap: makeSnapshot(dk, 1150),
    syncedLocalUpdatedAtMs: 2_000_000,
    cloudUpdatedAtMs: 2_002_000,
  });
  assert.deepEqual(getPendingSnapshotDateKeys(stillPending), [dk]);

  const fullyCleared = markSnapshotSynced({
    prevMeta: stillPending,
    dateKey: dk,
    syncedSnap: makeSnapshot(dk, 1300),
    syncedLocalUpdatedAtMs: 2_005_000,
    cloudUpdatedAtMs: 2_006_000,
  });
  assert.deepEqual(getPendingSnapshotDateKeys(fullyCleared), []);
});

