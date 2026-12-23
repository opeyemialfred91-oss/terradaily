import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  createInitialStepFusionState,
  reconcileDailySteps,
} from './stepFusion';
import {
  reconcileSnapshotWithCloud,
  recordLocalSnapshotMutation,
  type SnapshotMetaEntry,
} from '../services/stage13SnapshotSyncCore';
import type { DailySnapshot } from '../types/telemetry';

function makeSnapshot(
  dateKey: string,
  totalSteps: number,
  hourlyOverrides?: Record<number, number>,
  extra?: Partial<DailySnapshot>
): DailySnapshot {
  const hourlySteps = new Array<number>(24).fill(0);
  if (hourlyOverrides) {
    for (const [hourStr, val] of Object.entries(hourlyOverrides)) {
      hourlySteps[Number(hourStr)] = val;
    }
  }
  return {
    dateKey,
    ownerId: 'u-1',
    totalSteps,
    distanceKm: Math.round(totalSteps * 0.00076 * 100) / 100,
    activeMinutes: Math.round(totalSteps / 115),
    caloriesKcal: Math.round(totalSteps * 0.042),
    avgHeartRate: 0,
    restingHeartRate: 0,
    totalScreenMinutes: 0,
    totalMobileDataMb: 0,
    totalWifiDataMb: 0,
    hourlySteps,
    hourlyScreenMinutes: new Array<number>(24).fill(0),
    hourlyMobileDataMb: new Array<number>(24).fill(0),
    ...extra,
  };
}

test('Stage 13.3: same-hour offline auto_delta conflict does not double-count', () => {
  const dateKey = '2026-12-23';
  const cloudSnap = makeSnapshot(dateKey, 5000, { 10: 5000 });
  const localSnap = makeSnapshot(dateKey, 4300, { 10: 4300 });
  const localMeta: SnapshotMetaEntry = {
    updatedAtMs: 2_000,
    baseCloudUpdatedAtMs: 1_000,
    baseSteps: 4000,
    pendingDelta: 300,
    pending: true,
    changeKind: 'auto_delta',
  };

  const result = reconcileSnapshotWithCloud({
    dateKey,
    ownerId: 'u-1',
    localSnap,
    cloudSnap,
    localMeta,
    cloudUpdatedAtMs: 3_000,
  });

  assert.equal(result.winner, 'cloud');
  assert.equal(result.resolvedSnap?.totalSteps, 5000);
  assert.equal(result.resolvedSnap?.hourlySteps[10], 5000);
  assert.equal(result.needsUpload, false);
  assert.equal(result.reason, 'conflict_overlap_already_covered_by_cloud');
  assert.equal(result.nextMeta?.pending, false);
});

test('Stage 13.3: partial-overlap offline auto_delta merges only disjoint hours', () => {
  const dateKey = '2026-12-23';
  const cloudSnap = makeSnapshot(dateKey, 6000, { 10: 5000, 11: 1000 });
  const localSnap = makeSnapshot(dateKey, 5700, { 10: 4000, 11: 1200, 14: 500 });
  const localMeta: SnapshotMetaEntry = {
    updatedAtMs: 2_000,
    baseCloudUpdatedAtMs: 1_000,
    baseSteps: 4000,
    pendingDelta: 1700,
    pending: true,
    changeKind: 'auto_delta',
  };

  const result = reconcileSnapshotWithCloud({
    dateKey,
    ownerId: 'u-1',
    localSnap,
    cloudSnap,
    localMeta,
    cloudUpdatedAtMs: 3_000,
  });

  assert.equal(result.winner, 'rebased');
  assert.equal(result.resolvedSnap?.hourlySteps[10], 5000);
  assert.equal(result.resolvedSnap?.hourlySteps[11], 1200);
  assert.equal(result.resolvedSnap?.hourlySteps[14], 500);
  assert.equal(result.resolvedSnap?.totalSteps, 6700);
  assert.equal(result.needsUpload, true);
  assert.equal(result.nextMeta?.pendingDelta, 700);
});

test('Stage 13.3: stale negative or zero auto_delta conflict never subtracts from newer cloud doc', () => {
  const dateKey = '2026-12-23';
  const cloudSnap = makeSnapshot(dateKey, 5200, { 10: 5200 });
  const localSnap = makeSnapshot(dateKey, 4800, { 10: 4800 });

  for (const pendingDelta of [-250, 0]) {
    const res = reconcileSnapshotWithCloud({
      dateKey,
      ownerId: 'u-1',
      localSnap,
      cloudSnap,
      localMeta: {
        updatedAtMs: 2_000,
        baseCloudUpdatedAtMs: 1_000,
        baseSteps: 5050,
        pendingDelta,
        pending: true,
        changeKind: 'auto_delta',
      },
      cloudUpdatedAtMs: 3_000,
    });

    assert.equal(res.winner, 'cloud');
    assert.equal(res.resolvedSnap?.totalSteps, 5200);
    assert.equal(res.needsUpload, false);
    assert.equal(
      res.reason,
      pendingDelta < 0
        ? 'conflict_stale_negative_delta_ignored'
        : 'conflict_zero_delta_accept_cloud'
    );
  }
});

test('Stage 13.3: legacy snapshot lacking hourly buckets bounds conflict by max and keeps buckets consistent', () => {
  const dateKey = '2026-12-23';
  const cloudSnap = makeSnapshot(dateKey, 5000, { 10: 5000 });
  const localLegacySnap = makeSnapshot(dateKey, 6000); // all hourly buckets 0
  const res = reconcileSnapshotWithCloud({
    dateKey,
    ownerId: 'u-1',
    localSnap: localLegacySnap,
    cloudSnap,
    localMeta: {
      updatedAtMs: 2_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 4000,
      pendingDelta: 2000,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 3_000,
  });

  assert.equal(res.winner, 'rebased');
  assert.equal(res.resolvedSnap?.totalSteps, 6000);
  const bucketSum = res.resolvedSnap?.hourlySteps.reduce((a, b) => a + b, 0);
  assert.equal(bucketSum, 6000);

  // Also ensure a smaller legacy local snapshot does not overwrite or add to cloud
  const smallerLegacy = makeSnapshot(dateKey, 4500);
  const resSmaller = reconcileSnapshotWithCloud({
    dateKey,
    ownerId: 'u-1',
    localSnap: smallerLegacy,
    cloudSnap,
    localMeta: {
      updatedAtMs: 2_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 4000,
      pendingDelta: 500,
      pending: true,
      changeKind: 'auto_delta',
    },
    cloudUpdatedAtMs: 3_000,
  });

  assert.equal(resSmaller.winner, 'cloud');
  assert.equal(resSmaller.resolvedSnap?.totalSteps, 5000);
  assert.equal(resSmaller.needsUpload, false);
});

test('Stage 13.3: newer authoritative decrease including zero still wins', () => {
  const dateKey = '2026-12-23';
  const cloudSnap = makeSnapshot(dateKey, 3400, { 9: 3400 });
  const localZero = makeSnapshot(dateKey, 0);

  const res = reconcileSnapshotWithCloud({
    dateKey,
    ownerId: 'u-1',
    localSnap: localZero,
    cloudSnap,
    localMeta: {
      updatedAtMs: 5_000,
      baseCloudUpdatedAtMs: 1_000,
      baseSteps: 3400,
      pendingDelta: 0,
      pending: true,
      changeKind: 'authoritative',
    },
    cloudUpdatedAtMs: 3_000,
  });

  assert.equal(res.winner, 'local');
  assert.equal(res.resolvedSnap?.totalSteps, 0);
  assert.equal(res.needsUpload, true);
  assert.equal(res.reason, 'conflict_authoritative_local_newer');
});

test('Stage 13.3: delayed out-of-order native reading is rejected while fresh downward correction including zero is accepted', () => {
  const dateKey = '2026-12-23';
  const hourly = new Array<number>(24).fill(0);
  hourly[9] = 4200;

  const initial = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: new Array<number>(24).fill(0),
    currentHour: 9,
    state: createInitialStepFusionState(dateKey),
    incoming: {
      dateKey,
      source: 'cmpedometer',
      steps: 4200,
      authoritative: true,
      nowMs: 10_000,
      capturedAtMs: 10_000,
    },
  });
  assert.equal(initial.accepted, true);
  assert.equal(initial.nextSteps, 4200);
  assert.equal(initial.nextState.lastNativeSyncMs, 10_000);

  // Delayed reading captured BEFORE 10_000 arrives late
  const delayed = reconcileDailySteps({
    currentSteps: initial.nextSteps,
    currentHourlySteps: initial.nextHourlySteps,
    currentHour: 9,
    state: initial.nextState,
    incoming: {
      dateKey,
      source: 'cmpedometer',
      steps: 3800,
      authoritative: true,
      nowMs: 12_000,
      capturedAtMs: 9_500,
    },
  });
  assert.equal(delayed.accepted, false);
  assert.equal(delayed.nextSteps, 4200);
  assert.equal(delayed.delta, 0);
  assert.equal(delayed.reason, 'stale_delayed_native_reading');

  // Fresh authoritative downward correction (e.g. HealthKit deduplication) is accepted
  const freshDown = reconcileDailySteps({
    currentSteps: delayed.nextSteps,
    currentHourlySteps: delayed.nextHourlySteps,
    currentHour: 9,
    state: delayed.nextState,
    incoming: {
      dateKey,
      source: 'healthkit',
      steps: 3900,
      authoritative: true,
      nowMs: 13_000,
      capturedAtMs: 12_500,
    },
  });
  assert.equal(freshDown.accepted, true);
  assert.equal(freshDown.nextSteps, 3900);
  assert.equal(freshDown.delta, -300);

  // Fresh authoritative zero correction is also accepted
  const freshZero = reconcileDailySteps({
    currentSteps: freshDown.nextSteps,
    currentHourlySteps: freshDown.nextHourlySteps,
    currentHour: 9,
    state: freshDown.nextState,
    incoming: {
      dateKey,
      source: 'healthkit',
      steps: 0,
      authoritative: true,
      nowMs: 14_000,
      capturedAtMs: 13_500,
    },
  });
  assert.equal(freshZero.accepted, true);
  assert.equal(freshZero.nextSteps, 0);
  assert.equal(freshZero.nextHourlySteps.reduce((a, b) => a + b, 0), 0);
});

test('Stage 13.3: clock-offset nowMs keeps local mutations monotonically aligned with server time', () => {
  const dateKey = '2026-12-23';
  const prev = makeSnapshot(dateKey, 100, { 8: 100 });
  const next = makeSnapshot(dateKey, 250, { 8: 250 });
  const meta = recordLocalSnapshotMutation({
    prevMeta: {},
    dateKey,
    prevSnap: prev,
    nextSnap: next,
    changeKind: 'auto_delta',
    stepDelta: 150,
    nowMs: 500_000,
  });

  assert.equal(meta[dateKey]?.updatedAtMs, 500_000);
  assert.equal(meta[dateKey]?.pending, true);
  assert.equal(meta[dateKey]?.pendingDelta, 150);
});

test('Stage 13.3: midnight rollover resets native source authority in stepFusion', () => {
  const day1 = '2026-12-22';
  const day2 = '2026-12-23';

  const day1Auth = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: new Array<number>(24).fill(0),
    currentHour: 22,
    state: createInitialStepFusionState(day1),
    incoming: {
      dateKey: day1,
      source: 'healthkit',
      steps: 8500,
      authoritative: true,
      nowMs: 100_000,
      capturedAtMs: 100_000,
    },
  });
  assert.equal(day1Auth.nextState.nativeAuthoritative, true);
  assert.equal(day1Auth.nextState.activeNativeSource, 'healthkit');

  // At midnight, a fresh day2 gait fallback sample is NOT blocked by day1 native authority
  const day2Gait = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: new Array<number>(24).fill(0),
    currentHour: 0,
    state: day1Auth.nextState,
    incoming: {
      dateKey: day2,
      source: 'adaptive_gait',
      delta: 12,
      authoritative: false,
      nowMs: 200_000,
    },
  });
  assert.equal(day2Gait.accepted, true);
  assert.equal(day2Gait.nextSteps, 12);
  assert.equal(day2Gait.nextState.activeDateKey, day2);
  assert.equal(day2Gait.nextState.nativeAuthoritative, false);
  assert.equal(day2Gait.nextState.activeNativeSource, 'none');
});

test('Stage 13.3: static wiring invariants in useHealthSensors.ts and App.tsx and protected files intact', () => {
  const root = process.cwd();
  const hookSrc = fs.readFileSync(
    path.join(root, 'src/hooks/useHealthSensors.ts'),
    'utf8'
  );
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const cloudSrc = fs.readFileSync(
    path.join(root, 'src/services/cloudSync.ts'),
    'utf8'
  );

  // useHealthSensors lifecycle guards
  assert.match(hookSrc, /capturedAtMs\?:\s*number/);
  assert.match(hookSrc, /const nativePullSeqRef = useRef<number>\(0\)/);
  assert.match(hookSrc, /let disposed = false;/);
  assert.match(hookSrc, /if \(disposed \|\| seq !== nativePullSeqRef\.current\) return;/);
  assert.match(hookSrc, /const resolvedDayKey = formatDateKey\(new Date\(\)\);/);
  assert.match(hookSrc, /!res\.supported \|\| res\.permissionState === 'denied'/);
  assert.match(
    hookSrc,
    /!effective\.supported \|\| effective\.permissionState === 'denied'/
  );
  assert.match(hookSrc, /nativePullSeqRef\.current \+= 1;/);

  // App.tsx clock offset, capturedAtMs forwarding, HR-only non_step_update, midnight fusion reset
  assert.match(appSrc, /const serverClockOffsetRef = useRef<number>\(0\);/);
  assert.match(appSrc, /const getSyncedNowMs = useCallback/);
  assert.match(appSrc, /capturedAtMs:\s*meta\?\.capturedAtMs/);
  assert.match(appSrc, /changeKind:\s*'non_step_update'/);
  assert.match(
    appSrc,
    /else if \(stepFusionStateRef\.current\.activeDateKey !== targetTodayKey\)/
  );

  // Protected Stage 13.1 cloudSync invariant
  assert.doesNotMatch(cloudSrc, /\borderBy\(/);
});
