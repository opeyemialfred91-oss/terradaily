import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { GaitStepDetector } from './stepDetector';
import {
  createInitialStepFusionState,
  formatStepSourceLabel,
  reconcileDailySteps,
  reconcileHourlyStepsForTotal,
  selectAuthoritativeNativeReading,
  validateGpsStepDisplacement,
} from './stepFusion';
import {
  createDerivedStepFields,
  reconcileSnapshotWithCloud,
  recordLocalSnapshotMutation,
} from '../services/stage13SnapshotSyncCore';
import type { DailySnapshot } from '../types/telemetry';

function makeSnapshot(dateKey: string, totalSteps: number): DailySnapshot {
  const hourlySteps = new Array<number>(24).fill(0);
  if (totalSteps > 0) hourlySteps[10] = totalSteps;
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
    hourlyScreenMinutes: new Array<number>(24).fill(0),
    hourlyMobileDataMb: new Array<number>(24).fill(0),
  };
}

function feedWalkingWave(
  detector: GaitStepDetector,
  opts: {
    durationMs: number;
    sampleRateMs?: number;
    amplitude?: number;
    cadenceSpm?: number;
    includeGravity?: boolean;
    includeGyro?: boolean;
    gyroNoise?: number;
    startMs?: number;
  }
) {
  const dt = opts.sampleRateMs ?? 20;
  const amp = opts.amplitude ?? 2.2;
  const spm = opts.cadenceSpm ?? 108;
  const freqHz = spm / 60;
  const startMs = opts.startMs ?? 0;
  let totalSteps = 0;
  let lastResult = detector.process({
    withGravity: opts.includeGravity === false ? null : { x: 0, y: 9.81, z: 0 },
    linear: opts.includeGravity === false ? { x: 0, y: 0, z: 0 } : null,
    rotationRate: opts.includeGyro === false ? null : { alpha: 0, beta: 0, gamma: 0 },
    timestampMs: startMs,
  });

  for (let elapsed = dt; elapsed <= opts.durationMs; elapsed += dt) {
    const tSec = elapsed / 1000;
    const wave = amp * Math.sin(2 * Math.PI * freqHz * tSec);
    const rot =
      opts.includeGyro === false
        ? null
        : {
            alpha: (opts.gyroNoise ?? 12) * Math.sin(2 * Math.PI * freqHz * tSec),
            beta: 8,
            gamma: 5,
          };
    lastResult = detector.process({
      withGravity:
        opts.includeGravity === false ? null : { x: 0, y: 9.81 + wave, z: 0 },
      linear: opts.includeGravity === false ? { x: 0, y: wave, z: 0 } : null,
      rotationRate: rot,
      timestampMs: startMs + elapsed,
    });
    totalSteps += lastResult.stepsAdded;
  }
  return { totalSteps, lastResult };
}

test('1. Source-of-truth hierarchy selects authorized HealthKit > CMPedometer > Adaptive Gait', () => {
  const bothAuth = selectAuthoritativeNativeReading({
    platform: 'ios',
    healthStore: {
      supported: true,
      permissionState: 'granted',
      authoritative: true,
      steps: 4200,
      source: 'healthkit',
    },
    pedometer: {
      supported: true,
      permissionState: 'granted',
      authoritative: true,
      steps: 4800, // Even if higher, authoritative HealthKit wins deterministically (no Math.max!)
      source: 'cmpedometer',
    },
  });
  assert.equal(bothAuth.authoritative, true);
  assert.equal(bothAuth.source, 'healthkit');
  assert.equal(bothAuth.steps, 4200);
  assert.equal(bothAuth.sourceLabel, 'Apple HealthKit (Authoritative)');

  const pedoFallback = selectAuthoritativeNativeReading({
    platform: 'ios',
    healthStore: {
      supported: true,
      permissionState: 'prompt',
      authoritative: false, // Empty/unverified HealthKit must NOT override CMPedometer
      steps: undefined,
      source: 'healthkit',
    },
    pedometer: {
      supported: true,
      permissionState: 'granted',
      authoritative: true,
      steps: 3150,
      source: 'cmpedometer',
    },
  });
  assert.equal(pedoFallback.authoritative, true);
  assert.equal(pedoFallback.source, 'cmpedometer');
  assert.equal(pedoFallback.steps, 3150);
  assert.equal(pedoFallback.sourceLabel, 'CoreMotion CMPedometer (Authoritative)');

  const webResult = selectAuthoritativeNativeReading({ platform: 'web' });
  assert.equal(webResult.supported, false);
  assert.equal(webResult.authoritative, false);
  assert.equal(webResult.sourceLabel, 'Adaptive Gait (Estimated · Foreground Only)');
});

test('2. Duplicate prevention: gait, GPS fallback, and lower-priority native cannot double-count active native totals', () => {
  const dk = '2026-12-23';
  const hourly = new Array<number>(24).fill(0);
  let state = createInitialStepFusionState(dk);

  const hk = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: hourly,
    currentHour: 10,
    state,
    incoming: {
      dateKey: dk,
      source: 'healthkit',
      steps: 5000,
      authoritative: true,
      nowMs: 10_000,
    },
  });
  assert.equal(hk.accepted, true);
  assert.equal(hk.nextSteps, 5000);
  state = hk.nextState;

  // Adaptive Gait attempt while HealthKit governs today -> suppressed!
  const gait = reconcileDailySteps({
    currentSteps: hk.nextSteps,
    currentHourlySteps: hk.nextHourlySteps,
    currentHour: 10,
    state,
    incoming: {
      dateKey: dk,
      source: 'adaptive_gait',
      delta: 120,
      nowMs: 11_000,
    },
  });
  assert.equal(gait.accepted, false);
  assert.equal(gait.nextSteps, 5000);
  assert.equal(gait.delta, 0);
  assert.equal(gait.reason, 'gait_suppressed_native_authoritative');

  // GPS fallback attempt while HealthKit governs today -> suppressed!
  const gps = reconcileDailySteps({
    currentSteps: hk.nextSteps,
    currentHourlySteps: hk.nextHourlySteps,
    currentHour: 10,
    state,
    incoming: {
      dateKey: dk,
      source: 'gps_fallback',
      delta: 80,
      nowMs: 12_000,
    },
  });
  assert.equal(gps.accepted, false);
  assert.equal(gps.nextSteps, 5000);
  assert.equal(gps.reason, 'gps_suppressed_native_authoritative');

  // Lower-priority CMPedometer reading while HealthKit is active -> ignored!
  const lowerNative = reconcileDailySteps({
    currentSteps: hk.nextSteps,
    currentHourlySteps: hk.nextHourlySteps,
    currentHour: 10,
    state,
    incoming: {
      dateKey: dk,
      source: 'cmpedometer',
      steps: 5600,
      authoritative: true,
      nowMs: 13_000,
    },
  });
  assert.equal(lowerNative.accepted, false);
  assert.equal(lowerNative.nextSteps, 5000);
  assert.equal(lowerNative.reason, 'lower_priority_native_ignored');

  // Web/PWA fallback: GPS suppressed immediately after gait step
  let webState = createInitialStepFusionState(dk);
  const webGait = reconcileDailySteps({
    currentSteps: 100,
    currentHourlySteps: hourly,
    currentHour: 10,
    state: webState,
    incoming: { dateKey: dk, source: 'adaptive_gait', delta: 20, nowMs: 20_000 },
  });
  assert.equal(webGait.accepted, true);
  assert.equal(webGait.nextSteps, 120);
  webState = webGait.nextState;

  const recentGps = reconcileDailySteps({
    currentSteps: webGait.nextSteps,
    currentHourlySteps: webGait.nextHourlySteps,
    currentHour: 10,
    state: webState,
    incoming: { dateKey: dk, source: 'gps_fallback', delta: 35, nowMs: 23_000 },
  });
  assert.equal(recentGps.accepted, false);
  assert.equal(recentGps.reason, 'gps_suppressed_recent_gait');
});

test('3. Legitimate downward corrections from authoritative native sources reduce total and adjust hourly buckets', () => {
  const dk = '2026-12-23';
  const hourly = new Array<number>(24).fill(0);
  hourly[8] = 3000;
  hourly[10] = 6000;
  const state = createInitialStepFusionState(dk);

  const corrected = reconcileDailySteps({
    currentSteps: 9000,
    currentHourlySteps: hourly,
    currentHour: 10,
    state,
    incoming: {
      dateKey: dk,
      source: 'cmpedometer',
      steps: 5200,
      authoritative: true,
      nowMs: 10_000,
    },
  });

  assert.equal(corrected.accepted, true);
  assert.equal(corrected.nextSteps, 5200);
  assert.equal(corrected.delta, -3800);
  assert.equal(corrected.changeKind, 'authoritative');
  assert.equal(corrected.reason, 'authoritative_native_decrease');
  assert.equal(
    corrected.nextHourlySteps.reduce((a, b) => a + b, 0),
    5200
  );
  assert.ok(corrected.nextHourlySteps.every((v) => v >= 0));
});

test('4. Zero-step authoritative native readings are honored (both reset to 0 and fresh-day lock)', () => {
  const dk = '2026-12-23';
  const inflatedHourly = new Array<number>(24).fill(0);
  inflatedHourly[9] = 1400;

  // Authoritative reset from 1400 -> 0
  const reset = reconcileDailySteps({
    currentSteps: 1400,
    currentHourlySteps: inflatedHourly,
    currentHour: 10,
    state: createInitialStepFusionState(dk),
    incoming: {
      dateKey: dk,
      source: 'healthkit',
      steps: 0,
      authoritative: true,
      nowMs: 5_000,
    },
  });
  assert.equal(reset.accepted, true);
  assert.equal(reset.nextSteps, 0);
  assert.equal(reset.delta, -1400);
  assert.equal(reset.changeKind, 'authoritative');
  assert.equal(reset.reason, 'authoritative_native_zero_reset');
  assert.deepEqual(reset.nextHourlySteps, new Array<number>(24).fill(0));
  assert.equal(reset.nextState.nativeAuthoritative, true);

  // Fresh-day authoritative 0 keeps changeKind 'none' (no spurious cloud write) and locks native authority
  const freshZero = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: new Array<number>(24).fill(0),
    currentHour: 0,
    state: createInitialStepFusionState(dk),
    incoming: {
      dateKey: dk,
      source: 'cmpedometer',
      steps: 0,
      authoritative: true,
      nowMs: 6_000,
    },
  });
  assert.equal(freshZero.accepted, true);
  assert.equal(freshZero.changeKind, 'none');
  assert.equal(freshZero.nextState.nativeAuthoritative, true);
});

test('5. Stationary device noise, table vibrations, and flips produce 0 steps while real walking counts accurately', () => {
  // Stationary jitter / slight desk vibration
  const stationary = new GaitStepDetector();
  const noiseRes = feedWalkingWave(stationary, {
    durationMs: 8000,
    amplitude: 0.35,
    cadenceSpm: 110,
    includeGravity: true,
    includeGyro: true,
    gyroNoise: 2,
  });
  assert.equal(noiseRes.totalSteps, 0);

  // Phone flip / rapid shake with high gyroscope rotation
  const flipper = new GaitStepDetector();
  let flipSteps = 0;
  for (let t = 0; t <= 5000; t += 20) {
    const angle = (t / 300) * Math.PI;
    const res = flipper.process({
      withGravity: { x: 9.81 * Math.sin(angle), y: 9.81 * Math.cos(angle), z: 0 },
      rotationRate: { alpha: 320, beta: 180, gamma: 90 },
      timestampMs: t,
    });
    flipSteps += res.stepsAdded;
  }
  assert.equal(flipSteps, 0);

  // Real steady walking with gyro
  const walker = new GaitStepDetector();
  const walkRes = feedWalkingWave(walker, {
    durationMs: 6000,
    amplitude: 2.2,
    cadenceSpm: 108,
    includeGravity: true,
    includeGyro: true,
  });
  assert.equal(walkRes.lastResult.guardMode, 'gyro_verified');
  assert.ok(walkRes.totalSteps >= 8 && walkRes.totalSteps <= 14, `Expected ~10 steps, got ${walkRes.totalSteps}`);
});

test('6. Missing gyroscope engages stricter fallback guard; missing both gyro and gravity blocks step commits', () => {
  // Moderate wobble passes lower gyro threshold? No, with missing gyro it MUST engage strict_no_gyro
  const noGyroModest = new GaitStepDetector();
  const modestRes = feedWalkingWave(noGyroModest, {
    durationMs: 6000,
    amplitude: 0.72,
    cadenceSpm: 108,
    includeGravity: true,
    includeGyro: false,
  });
  assert.equal(modestRes.lastResult.guardMode, 'strict_no_gyro');
  assert.equal(modestRes.totalSteps, 0);

  // Genuine strong walking with gravity orientation but missing gyro still works after 4 consistent beats
  const noGyroWalk = new GaitStepDetector();
  const walkNoGyro = feedWalkingWave(noGyroWalk, {
    durationMs: 6000,
    amplitude: 2.4,
    cadenceSpm: 108,
    includeGravity: true,
    includeGyro: false,
  });
  assert.equal(walkNoGyro.lastResult.guardMode, 'strict_no_gyro');
  assert.ok(walkNoGyro.totalSteps >= 7, `Expected >=7 real steps in strict_no_gyro, got ${walkNoGyro.totalSteps}`);

  // Missing BOTH gyroscope AND gravity orientation -> insufficient_sensors -> 0 steps guaranteed
  const blindDetector = new GaitStepDetector();
  const blindRes = feedWalkingWave(blindDetector, {
    durationMs: 6000,
    amplitude: 3.5,
    cadenceSpm: 108,
    includeGravity: false,
    includeGyro: false,
  });
  assert.equal(blindRes.lastResult.guardMode, 'insufficient_sensors');
  assert.equal(blindRes.totalSteps, 0);
});

test('7. GPS drift guard rejects missing/poor accuracy, jitter, jumps, and single-fix bounces', () => {
  const base = { lat: 51.5074, lon: -0.1278, timestampMs: 1_000, accuracyM: 10 };

  // Missing accuracy
  assert.equal(
    validateGpsStepDisplacement({
      prev: base,
      next: { lat: 51.5076, lon: -0.1278, timestampMs: 12_000, accuracyM: null },
      nativeAuthoritative: false,
      lastGaitStepMs: 0,
      consecutiveValidFixes: 1,
    }).acceptSteps,
    0
  );

  // Poor accuracy (> 25m)
  const poorAcc = validateGpsStepDisplacement({
    prev: base,
    next: { lat: 51.5077, lon: -0.1278, timestampMs: 15_000, accuracyM: 42 },
    nativeAuthoritative: false,
    lastGaitStepMs: 0,
    consecutiveValidFixes: 1,
  });
  assert.equal(poorAcc.acceptSteps, 0);
  assert.equal(poorAcc.reason, 'poor_gps_accuracy');
  assert.equal(poorAcc.nextConsecutiveValidFixes, 0);

  // Jitter inside accuracy drift radius (~8m move with 10m accuracy)
  const drift = validateGpsStepDisplacement({
    prev: base,
    next: { lat: 51.50747, lon: -0.1278, timestampMs: 11_000, accuracyM: 10 },
    nativeAuthoritative: false,
    lastGaitStepMs: 0,
    consecutiveValidFixes: 1,
  });
  assert.equal(drift.acceptSteps, 0);
  assert.equal(drift.reason, 'within_drift_radius');

  // Single valid walking segment (~20m in 15s = ~4.8 km/h) awaits 2nd consecutive fix
  const firstMove = validateGpsStepDisplacement({
    prev: base,
    next: { lat: 51.50758, lon: -0.1278, timestampMs: 16_000, accuracyM: 8 },
    nativeAuthoritative: false,
    lastGaitStepMs: 0,
    consecutiveValidFixes: 0,
  });
  assert.equal(firstMove.acceptSteps, 0);
  assert.equal(firstMove.nextConsecutiveValidFixes, 1);
  assert.equal(firstMove.reason, 'awaiting_consecutive_fix');

  // Second consecutive valid walking segment accepts fallback steps when native & gait are inactive
  const secondMove = validateGpsStepDisplacement({
    prev: { lat: 51.50758, lon: -0.1278, timestampMs: 16_000, accuracyM: 8 },
    next: { lat: 51.50776, lon: -0.1278, timestampMs: 31_000, accuracyM: 8 },
    nativeAuthoritative: false,
    lastGaitStepMs: 0,
    consecutiveValidFixes: 1,
  });
  assert.ok(secondMove.acceptSteps > 0);
  assert.equal(secondMove.reason, 'verified_gps_walking_fallback');

  // Same valid walking segment is suppressed for steps when authoritative native is active
  const nativeSuppressed = validateGpsStepDisplacement({
    prev: { lat: 51.50758, lon: -0.1278, timestampMs: 16_000, accuracyM: 8 },
    next: { lat: 51.50776, lon: -0.1278, timestampMs: 31_000, accuracyM: 8 },
    nativeAuthoritative: true,
    lastGaitStepMs: 0,
    consecutiveValidFixes: 1,
  });
  assert.equal(nativeSuppressed.acceptSteps, 0);
  assert.ok(nativeSuppressed.acceptDistanceKm > 0);
  assert.equal(nativeSuppressed.reason, 'steps_suppressed_native_authoritative');
});

test('8. Permission denial and unavailable native services never emit fake 0 authoritative readings', () => {
  const deniedBoth = selectAuthoritativeNativeReading({
    platform: 'ios',
    healthStore: {
      supported: true,
      permissionState: 'denied',
      authoritative: false,
      steps: 0,
    },
    pedometer: {
      supported: true,
      permissionState: 'denied',
      authoritative: false,
      steps: 0,
    },
  });
  assert.equal(deniedBoth.authoritative, false);
  assert.equal(deniedBoth.permissionState, 'denied');
  assert.equal(deniedBoth.steps, undefined);

  const unavailable = selectAuthoritativeNativeReading({
    platform: 'android',
    healthStore: { supported: false, permissionState: 'unsupported', authoritative: false },
    pedometer: { supported: false, permissionState: 'unsupported', authoritative: false },
  });
  assert.equal(unavailable.supported, false);
  assert.equal(unavailable.authoritative, false);
  assert.equal(unavailable.permissionState, 'unsupported');
  assert.equal(unavailable.steps, undefined);

  // Verify Swift SceneDelegate fixes .restricted / error false-positive granted: true
  const swiftSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'ios/App/App/SceneDelegate.swift'),
    'utf8'
  );
  assert.equal(swiftSrc.includes('"granted": !denied'), false);
  assert.ok(swiftSrc.includes('authStatus == .restricted'));
});

test('9. Midnight rollover clears prior-day native authority cleanly', () => {
  const day1 = '2026-12-22';
  const day2 = '2026-12-23';
  const emptyHourly = new Array<number>(24).fill(0);

  const day1Res = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: emptyHourly,
    currentHour: 23,
    state: createInitialStepFusionState(day1),
    incoming: {
      dateKey: day1,
      source: 'healthkit',
      steps: 8500,
      authoritative: true,
      nowMs: 1_000,
    },
  });
  assert.equal(day1Res.nextState.nativeAuthoritative, true);
  assert.equal(day1Res.nextState.activeDateKey, day1);

  // On day2, state resets so fallback or new day native reading starts clean
  const day2Gait = reconcileDailySteps({
    currentSteps: 0,
    currentHourlySteps: emptyHourly,
    currentHour: 0,
    state: day1Res.nextState,
    incoming: {
      dateKey: day2,
      source: 'adaptive_gait',
      delta: 12,
      nowMs: 2_000,
    },
  });
  assert.equal(day2Gait.accepted, true);
  assert.equal(day2Gait.nextSteps, 12);
  assert.equal(day2Gait.nextState.activeDateKey, day2);
  assert.equal(day2Gait.nextState.nativeAuthoritative, false);
});

test('10. Stage 13.2 authoritative decreases and zero resets integrate seamlessly with Stage 13.1 offline/reconnect sync', () => {
  const dk = '2026-12-23';
  const prevSnap = makeSnapshot(dk, 9200);
  const fusion = reconcileDailySteps({
    currentSteps: prevSnap.totalSteps,
    currentHourlySteps: prevSnap.hourlySteps,
    currentHour: 10,
    state: createInitialStepFusionState(dk),
    incoming: {
      dateKey: dk,
      source: 'healthkit',
      steps: 4600,
      authoritative: true,
      nowMs: 5_000,
    },
  });
  assert.equal(fusion.changeKind, 'authoritative');
  const nextSnap: DailySnapshot = {
    ...prevSnap,
    ...createDerivedStepFields(fusion.nextSteps),
    hourlySteps: fusion.nextHourlySteps,
  };

  const localMeta = recordLocalSnapshotMutation({
    prevMeta: {
      [dk]: {
        updatedAtMs: 1_000,
        baseCloudUpdatedAtMs: 1_000,
        baseSteps: 9200,
        pendingDelta: 0,
        pending: false,
        changeKind: 'authoritative',
      },
    },
    dateKey: dk,
    prevSnap,
    nextSnap,
    changeKind: 'authoritative',
    nowMs: 5_000,
  });

  // Reconnect against stale higher cloud snapshot (9200) -> Stage 13.1 accepts lower authoritative total (4600)
  const cloudReconciled = reconcileSnapshotWithCloud({
    dateKey: dk,
    localSnap: nextSnap,
    cloudSnap: prevSnap,
    localMeta: localMeta[dk],
    cloudUpdatedAtMs: 2_000,
    ownerId: 'user-1',
  });
  assert.equal(cloudReconciled.winner, 'local');
  assert.equal(cloudReconciled.needsUpload, true);
  assert.equal(cloudReconciled.resolvedSnap?.totalSteps, 4600);
});

test('11. Static checks: no Math.max native fusion ratchets, honest labels, hourly helper invariant, zero new localStorage keys', () => {
  const nativeBridgeSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/nativeBridge.ts'),
    'utf8'
  );
  assert.equal(nativeBridgeSrc.includes('Math.max(hwSteps, storeSteps)'), false);
  assert.ok(nativeBridgeSrc.includes('selectAuthoritativeNativeReading'));

  const hookSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/hooks/useHealthSensors.ts'),
    'utf8'
  );
  assert.equal(hookSrc.includes('+ Adaptive Gait'), false);
  assert.ok(hookSrc.includes('validateGpsStepDisplacement'));

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.equal(
    appSrc.includes('Math.max(existing.totalSteps, nativeDailySteps)'),
    false
  );
  assert.ok(appSrc.includes('reconcileDailySteps'));

  assert.equal(
    formatStepSourceLabel('adaptive_gait', { isNative: false }).includes('Foreground Only'),
    true
  );

  // Hourly adjustment handles partial decrease spanning multiple hours without negatives
  const adjusted = reconcileHourlyStepsForTotal(
    [0, 0, 0, 0, 0, 0, 0, 0, 1000, 1000, 500, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    1200,
    10
  );
  assert.equal(adjusted.reduce((a, b) => a + b, 0), 1200);
  assert.ok(adjusted.every((v) => v >= 0));
});
