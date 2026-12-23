export type StepSourceKind =
  | 'healthkit'
  | 'health_connect'
  | 'cmpedometer'
  | 'hardware_pedometer'
  | 'adaptive_gait'
  | 'gps_fallback'
  | 'manual'
  | 'none';

export type StepPermissionStatus = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface NativeCandidateReading {
  supported: boolean;
  permissionState: StepPermissionStatus;
  /**
   * True ONLY when the native service explicitly authorized/verified this reading
   * (or returned real samples). Never true for empty/denied HealthKit responses.
   */
  authoritative: boolean;
  steps?: number;
  distanceKm?: number;
  caloriesKcal?: number;
  heartRate?: number | null;
  source?: StepSourceKind;
  sourceLabel?: string;
  message?: string;
}

export interface SelectedNativeReading {
  supported: boolean;
  authoritative: boolean;
  permissionState: StepPermissionStatus;
  source: StepSourceKind;
  sourceLabel: string;
  steps?: number;
  distanceKm?: number;
  caloriesKcal?: number;
  heartRate?: number | null;
  message: string;
}

export interface StepFusionState {
  activeDateKey: string;
  activeNativeSource: StepSourceKind;
  nativeAuthoritative: boolean;
  lastNativeSyncMs: number;
  lastGaitStepMs: number;
}

export interface ReconcileDailyStepsInput {
  currentSteps: number;
  currentHourlySteps: number[];
  currentHour: number;
  state: StepFusionState;
  incoming: {
    dateKey: string;
    source: StepSourceKind;
    /** Exact total for authoritative native sources (can decrease or be 0). */
    steps?: number;
    /** Incremental steps for gait / GPS fallback / manual add. */
    delta?: number;
    authoritative?: boolean;
    nowMs: number;
    /** Optional capture time of an async native reading to reject delayed out-of-order responses. */
    capturedAtMs?: number;
  };
}

export interface ReconcileDailyStepsResult {
  accepted: boolean;
  nextSteps: number;
  delta: number;
  nextHourlySteps: number[];
  nextState: StepFusionState;
  changeKind: 'authoritative' | 'auto_delta' | 'none';
  stepSourceLabel: string;
  reason: string;
}

export interface GpsFixPoint {
  lat: number;
  lon: number;
  timestampMs: number;
  accuracyM: number | null;
  speedMps?: number | null;
}

export interface GpsStepValidationResult {
  validMovement: boolean;
  acceptDistanceKm: number;
  acceptSteps: number;
  derivedSpeedKmh: number | null;
  nextConsecutiveValidFixes: number;
  reason: string;
}

export const MAX_GPS_ACCURACY_M = 25;
export const MIN_GPS_DISPLACEMENT_M = 12;
export const MAX_GPS_DISPLACEMENT_M = 300;
export const GPS_ACCURACY_DISPLACEMENT_FACTOR = 1.25;
export const MIN_GPS_SPEED_KMH = 1.8;
export const MAX_GPS_SPEED_KMH = 18;
export const MIN_GPS_DT_SEC = 2;
export const MAX_GPS_DT_SEC = 120;
export const REQUIRED_CONSECUTIVE_GPS_FIXES = 2;
export const GAIT_SUPPRESS_GPS_WINDOW_MS = 6000;
export const STRIDE_LENGTH_KM = 0.00076;
export const MAX_DAILY_STEPS = 250_000;

export function createInitialStepFusionState(dateKey = ''): StepFusionState {
  return {
    activeDateKey: dateKey,
    activeNativeSource: 'none',
    nativeAuthoritative: false,
    lastNativeSyncMs: 0,
    lastGaitStepMs: 0,
  };
}

export function isNativeStepSource(source: StepSourceKind): boolean {
  return (
    source === 'healthkit' ||
    source === 'health_connect' ||
    source === 'cmpedometer' ||
    source === 'hardware_pedometer'
  );
}

export function getStepSourcePriority(source: StepSourceKind): number {
  switch (source) {
    case 'healthkit':
    case 'health_connect':
      return 100;
    case 'cmpedometer':
    case 'hardware_pedometer':
      return 90;
    case 'manual':
      return 50;
    case 'adaptive_gait':
      return 30;
    case 'gps_fallback':
      return 20;
    default:
      return 0;
  }
}

export function formatStepSourceLabel(
  source: StepSourceKind,
  opts?: { isNative?: boolean }
): string {
  switch (source) {
    case 'healthkit':
      return 'Apple HealthKit (Authoritative)';
    case 'health_connect':
      return 'Health Connect (Authoritative)';
    case 'cmpedometer':
      return 'CoreMotion CMPedometer (Authoritative)';
    case 'hardware_pedometer':
      return 'Hardware Step Counter (Authoritative)';
    case 'manual':
      return 'Manual Entry';
    case 'gps_fallback':
      return 'GPS Stride Fallback (Estimated)';
    case 'adaptive_gait':
      return opts?.isNative
        ? 'Adaptive Gait Fallback (Estimated)'
        : 'Adaptive Gait (Estimated · Foreground Only)';
    default:
      return opts?.isNative
        ? 'Waiting for Native Pedometer'
        : 'Adaptive Gait (Estimated · Foreground Only)';
  }
}

function normalizeHourly(raw: number[] | undefined | null): number[] {
  const out = new Array<number>(24).fill(0);
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < 24; i += 1) {
    const val = Number(raw[i] ?? 0);
    out[i] = Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
  }
  return out;
}

/**
 * Adjusts 24 hourly step buckets to stay consistent with an authoritative
 * total (supporting increases, partial decreases, and explicit resets to 0).
 */
export function reconcileHourlyStepsForTotal(
  hourlySteps: number[] | undefined | null,
  nextTotal: number,
  currentHour: number
): number[] {
  const clampedTotal = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(nextTotal)));
  if (clampedTotal === 0) {
    return new Array<number>(24).fill(0);
  }

  const next = normalizeHourly(hourlySteps);
  const safeHour = Math.max(0, Math.min(23, Math.floor(currentHour)));
  const currentSum = next.reduce((acc, v) => acc + v, 0);
  const diff = clampedTotal - currentSum;

  if (diff > 0) {
    next[safeHour] = (next[safeHour] ?? 0) + diff;
    return next;
  }

  if (diff < 0) {
    let toRemove = -diff;
    for (let h = safeHour; h >= 0 && toRemove > 0; h -= 1) {
      const avail = next[h] ?? 0;
      if (avail > 0) {
        const deduct = Math.min(avail, toRemove);
        next[h] = avail - deduct;
        toRemove -= deduct;
      }
    }
    for (let h = 23; h > safeHour && toRemove > 0; h -= 1) {
      const avail = next[h] ?? 0;
      if (avail > 0) {
        const deduct = Math.min(avail, toRemove);
        next[h] = avail - deduct;
        toRemove -= deduct;
      }
    }
  }

  return next;
}

/**
 * Deterministic native source-of-truth selector.
 * Prefers authorized HealthKit/Health Connect when authoritative, otherwise
 * CoreMotion CMPedometer / Hardware Step Counter when permitted.
 * Never uses blind Math.max(hwSteps, storeSteps) and never treats denied or
 * unverified empty HealthKit reads as authoritative zero-step corrections.
 */
export function selectAuthoritativeNativeReading(params: {
  platform: 'ios' | 'android' | 'web';
  pedometer?: NativeCandidateReading | null;
  healthStore?: NativeCandidateReading | null;
}): SelectedNativeReading {
  const { platform, pedometer, healthStore } = params;
  if (platform === 'web') {
    return {
      supported: false,
      authoritative: false,
      permissionState: 'unsupported',
      source: 'none',
      sourceLabel: formatStepSourceLabel('adaptive_gait', { isNative: false }),
      message:
        'Web/PWA browsers cannot run a native background pedometer. Foreground Adaptive Gait estimation only.',
    };
  }

  const defaultStoreSource: StepSourceKind =
    platform === 'ios' ? 'healthkit' : 'health_connect';
  const defaultPedoSource: StepSourceKind =
    platform === 'ios' ? 'cmpedometer' : 'hardware_pedometer';

  const healthValid =
    Boolean(healthStore?.supported) &&
    Boolean(healthStore?.authoritative) &&
    healthStore?.permissionState === 'granted' &&
    typeof healthStore.steps === 'number' &&
    Number.isFinite(healthStore.steps) &&
    healthStore.steps >= 0;

  if (healthValid && healthStore) {
    const src = healthStore.source ?? defaultStoreSource;
    const steps = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(healthStore.steps!)));
    return {
      supported: true,
      authoritative: true,
      permissionState: 'granted',
      source: src,
      sourceLabel: formatStepSourceLabel(src, { isNative: true }),
      steps,
      distanceKm:
        typeof healthStore.distanceKm === 'number' &&
        Number.isFinite(healthStore.distanceKm) &&
        healthStore.distanceKm >= 0
          ? Math.round(healthStore.distanceKm * 100) / 100
          : Math.round(steps * STRIDE_LENGTH_KM * 100) / 100,
      caloriesKcal:
        typeof healthStore.caloriesKcal === 'number' &&
        Number.isFinite(healthStore.caloriesKcal) &&
        healthStore.caloriesKcal >= 0
          ? Math.round(healthStore.caloriesKcal)
          : Math.round(steps * 0.042),
      heartRate: healthStore.heartRate ?? null,
      message:
        healthStore.message ||
        `Synced ${steps.toLocaleString()} authoritative steps from ${formatStepSourceLabel(src, { isNative: true })}.`,
    };
  }

  const pedoValid =
    Boolean(pedometer?.supported) &&
    Boolean(pedometer?.authoritative) &&
    pedometer?.permissionState === 'granted' &&
    typeof pedometer.steps === 'number' &&
    Number.isFinite(pedometer.steps) &&
    pedometer.steps >= 0;

  if (pedoValid && pedometer) {
    const src = pedometer.source ?? defaultPedoSource;
    const steps = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(pedometer.steps!)));
    return {
      supported: true,
      authoritative: true,
      permissionState: 'granted',
      source: src,
      sourceLabel: formatStepSourceLabel(src, { isNative: true }),
      steps,
      distanceKm:
        typeof pedometer.distanceKm === 'number' &&
        Number.isFinite(pedometer.distanceKm) &&
        pedometer.distanceKm >= 0
          ? Math.round(pedometer.distanceKm * 100) / 100
          : Math.round(steps * STRIDE_LENGTH_KM * 100) / 100,
      caloriesKcal:
        typeof healthStore?.caloriesKcal === 'number' &&
        Number.isFinite(healthStore.caloriesKcal) &&
        healthStore.caloriesKcal > 0
          ? Math.round(healthStore.caloriesKcal)
          : Math.round(steps * 0.042),
      heartRate: healthStore?.heartRate ?? pedometer.heartRate ?? null,
      message:
        pedometer.message ||
        `Synced ${steps.toLocaleString()} authoritative steps from ${formatStepSourceLabel(src, { isNative: true })}.`,
    };
  }

  // Neither native source produced an authoritative reading — report honestly without emitting a fake 0
  const anySupported = Boolean(pedometer?.supported || healthStore?.supported);
  const denied =
    pedometer?.permissionState === 'denied' ||
    healthStore?.permissionState === 'denied';
  const permissionState: StepPermissionStatus = !anySupported
    ? 'unsupported'
    : denied
    ? 'denied'
    : 'prompt';

  return {
    supported: anySupported,
    authoritative: false,
    permissionState,
    source: 'none',
    sourceLabel: formatStepSourceLabel('adaptive_gait', { isNative: true }),
    heartRate: healthStore?.heartRate ?? pedometer?.heartRate ?? null,
    message:
      healthStore?.message ||
      pedometer?.message ||
      (denied
        ? 'Motion & Fitness or Health permission is denied. Enable it in Settings for authoritative background step counting.'
        : anySupported
        ? 'Grant Motion & Fitness or Health permission to pull authoritative system steps.'
        : 'Native step counter service is unavailable on this device.'),
  };
}

/**
 * Reconciles incoming step readings under the Stage 13.2 source-of-truth hierarchy:
 * 1. Authorized HealthKit / Health Connect (authoritative replacement, allows decreases & 0)
 * 2. CoreMotion CMPedometer / Hardware Step Counter (authoritative replacement, allows decreases & 0)
 * 3. Adaptive Gait (controlled fallback only when no authoritative native source governs the day)
 * 4. GPS Stride Fallback (controlled fallback only when native & recent gait are inactive)
 */
export function reconcileDailySteps(
  input: ReconcileDailyStepsInput
): ReconcileDailyStepsResult {
  const { currentHour, incoming } = input;
  const currentSteps = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(input.currentSteps)));
  const currentHourly = normalizeHourly(input.currentHourlySteps);

  // Midnight rollover: clear prior day's native lock so yesterday never leaks into today
  const baseState: StepFusionState =
    input.state.activeDateKey !== incoming.dateKey
      ? createInitialStepFusionState(incoming.dateKey)
      : { ...input.state };

  const source = incoming.source;
  const nativeIncoming = isNativeStepSource(source);

  if (nativeIncoming) {
    if (!incoming.authoritative) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel(
          baseState.nativeAuthoritative ? baseState.activeNativeSource : 'adaptive_gait',
          { isNative: true }
        ),
        reason: 'non_authoritative_native_ignored',
      };
    }

    if (
      typeof incoming.steps !== 'number' ||
      !Number.isFinite(incoming.steps) ||
      incoming.steps < 0
    ) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel(
          baseState.nativeAuthoritative ? baseState.activeNativeSource : source,
          { isNative: true }
        ),
        reason: 'invalid_native_step_value',
      };
    }

    // Do not let a lower-priority native fallback overwrite a higher-priority active native source
    if (
      baseState.nativeAuthoritative &&
      baseState.activeNativeSource !== source &&
      getStepSourcePriority(source) < getStepSourcePriority(baseState.activeNativeSource)
    ) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel(baseState.activeNativeSource, {
          isNative: true,
        }),
        reason: 'lower_priority_native_ignored',
      };
    }

    // Reject delayed/out-of-order async native readings captured strictly earlier
    // than the currently accepted authoritative reading for today.
    const readingTimeMs =
      typeof incoming.capturedAtMs === 'number' &&
      Number.isFinite(incoming.capturedAtMs) &&
      incoming.capturedAtMs > 0
        ? incoming.capturedAtMs
        : incoming.nowMs;

    if (
      baseState.nativeAuthoritative &&
      baseState.lastNativeSyncMs > 0 &&
      typeof incoming.capturedAtMs === 'number' &&
      Number.isFinite(incoming.capturedAtMs) &&
      incoming.capturedAtMs > 0 &&
      incoming.capturedAtMs < baseState.lastNativeSyncMs
    ) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel(baseState.activeNativeSource, {
          isNative: true,
        }),
        reason: 'stale_delayed_native_reading',
      };
    }

    const nextSteps = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(incoming.steps)));
    const delta = nextSteps - currentSteps;
    const nextHourlySteps = reconcileHourlyStepsForTotal(
      currentHourly,
      nextSteps,
      currentHour
    );
    const nextState: StepFusionState = {
      activeDateKey: incoming.dateKey,
      activeNativeSource: source,
      nativeAuthoritative: true,
      lastNativeSyncMs: Math.max(baseState.lastNativeSyncMs, readingTimeMs),
      lastGaitStepMs: baseState.lastGaitStepMs,
    };

    return {
      accepted: true,
      nextSteps,
      delta,
      nextHourlySteps,
      nextState,
      changeKind: delta !== 0 ? 'authoritative' : 'none',
      stepSourceLabel: formatStepSourceLabel(source, { isNative: true }),
      reason:
        delta < 0
          ? nextSteps === 0
            ? 'authoritative_native_zero_reset'
            : 'authoritative_native_decrease'
          : delta > 0
          ? 'authoritative_native_increase'
          : 'authoritative_native_unchanged',
    };
  }

  // Adaptive Gait: strictly suppressed when an authoritative native source governs today
  if (source === 'adaptive_gait') {
    if (baseState.nativeAuthoritative) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel(baseState.activeNativeSource, {
          isNative: true,
        }),
        reason: 'gait_suppressed_native_authoritative',
      };
    }
    const rawDelta = Math.round(incoming.delta ?? 0);
    if (!Number.isFinite(rawDelta) || rawDelta <= 0) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel('adaptive_gait', { isNative: false }),
        reason: 'empty_gait_delta',
      };
    }
    const safeDelta = Math.min(2000, rawDelta);
    const nextSteps = Math.min(MAX_DAILY_STEPS, currentSteps + safeDelta);
    const nextHourlySteps = [...currentHourly];
    const safeHour = Math.max(0, Math.min(23, Math.floor(currentHour)));
    nextHourlySteps[safeHour] = (nextHourlySteps[safeHour] ?? 0) + safeDelta;

    return {
      accepted: true,
      nextSteps,
      delta: nextSteps - currentSteps,
      nextHourlySteps,
      nextState: {
        ...baseState,
        lastGaitStepMs: incoming.nowMs,
      },
      changeKind: 'auto_delta',
      stepSourceLabel: formatStepSourceLabel('adaptive_gait', { isNative: false }),
      reason: 'gait_fallback_accepted',
    };
  }

  // GPS Stride Fallback: strictly suppressed when native source OR recent gait is active
  if (source === 'gps_fallback') {
    if (baseState.nativeAuthoritative) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel(baseState.activeNativeSource, {
          isNative: true,
        }),
        reason: 'gps_suppressed_native_authoritative',
      };
    }
    if (
      baseState.lastGaitStepMs > 0 &&
      incoming.nowMs - baseState.lastGaitStepMs <= GAIT_SUPPRESS_GPS_WINDOW_MS
    ) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel('adaptive_gait', { isNative: false }),
        reason: 'gps_suppressed_recent_gait',
      };
    }
    const rawDelta = Math.round(incoming.delta ?? 0);
    if (!Number.isFinite(rawDelta) || rawDelta <= 0) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel('gps_fallback'),
        reason: 'empty_gps_delta',
      };
    }
    const safeDelta = Math.min(400, rawDelta);
    const nextSteps = Math.min(MAX_DAILY_STEPS, currentSteps + safeDelta);
    const nextHourlySteps = [...currentHourly];
    const safeHour = Math.max(0, Math.min(23, Math.floor(currentHour)));
    nextHourlySteps[safeHour] = (nextHourlySteps[safeHour] ?? 0) + safeDelta;

    return {
      accepted: true,
      nextSteps,
      delta: nextSteps - currentSteps,
      nextHourlySteps,
      nextState: baseState,
      changeKind: 'auto_delta',
      stepSourceLabel: formatStepSourceLabel('gps_fallback'),
      reason: 'gps_fallback_accepted',
    };
  }

  // Manual user adjustments always apply explicitly
  if (source === 'manual') {
    if (incoming.authoritative && typeof incoming.steps === 'number' && Number.isFinite(incoming.steps)) {
      const nextSteps = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(incoming.steps)));
      return {
        accepted: true,
        nextSteps,
        delta: nextSteps - currentSteps,
        nextHourlySteps: reconcileHourlyStepsForTotal(currentHourly, nextSteps, currentHour),
        nextState: baseState,
        changeKind: nextSteps !== currentSteps ? 'authoritative' : 'none',
        stepSourceLabel: formatStepSourceLabel('manual'),
        reason: 'manual_authoritative_override',
      };
    }
    const rawDelta = Math.round(incoming.delta ?? 0);
    if (!Number.isFinite(rawDelta) || rawDelta === 0) {
      return {
        accepted: false,
        nextSteps: currentSteps,
        delta: 0,
        nextHourlySteps: currentHourly,
        nextState: baseState,
        changeKind: 'none',
        stepSourceLabel: formatStepSourceLabel('manual'),
        reason: 'empty_manual_delta',
      };
    }
    const nextSteps = Math.max(0, Math.min(MAX_DAILY_STEPS, currentSteps + rawDelta));
    const nextHourlySteps = reconcileHourlyStepsForTotal(
      currentHourly,
      nextSteps,
      currentHour
    );
    return {
      accepted: true,
      nextSteps,
      delta: nextSteps - currentSteps,
      nextHourlySteps,
      nextState: baseState,
      changeKind: rawDelta < 0 ? 'authoritative' : 'auto_delta',
      stepSourceLabel: formatStepSourceLabel('manual'),
      reason: rawDelta < 0 ? 'manual_decrease' : 'manual_addition',
    };
  }

  return {
    accepted: false,
    nextSteps: currentSteps,
    delta: 0,
    nextHourlySteps: currentHourly,
    nextState: baseState,
    changeKind: 'none',
    stepSourceLabel: formatStepSourceLabel('none'),
    reason: 'unknown_source',
  };
}

function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Validates consecutive GPS fixes to prevent stationary drift or single-fix
 * teleports from producing fake distance or synthetic fallback steps.
 */
export function validateGpsStepDisplacement(params: {
  prev: GpsFixPoint | null;
  next: GpsFixPoint;
  nativeAuthoritative: boolean;
  lastGaitStepMs: number;
  consecutiveValidFixes: number;
}): GpsStepValidationResult {
  const { prev, next, nativeAuthoritative, lastGaitStepMs, consecutiveValidFixes } =
    params;

  const accuracy =
    typeof next.accuracyM === 'number' && Number.isFinite(next.accuracyM) && next.accuracyM > 0
      ? next.accuracyM
      : null;

  if (accuracy === null) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: null,
      nextConsecutiveValidFixes: 0,
      reason: 'missing_gps_accuracy',
    };
  }

  if (accuracy > MAX_GPS_ACCURACY_M) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: null,
      nextConsecutiveValidFixes: 0,
      reason: 'poor_gps_accuracy',
    };
  }

  if (!prev) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh:
        typeof next.speedMps === 'number' && Number.isFinite(next.speedMps) && next.speedMps >= 0
          ? Math.round(next.speedMps * 3.6 * 10) / 10
          : null,
      nextConsecutiveValidFixes: 0,
      reason: 'initial_fix',
    };
  }

  const dtSec = (next.timestampMs - prev.timestampMs) / 1000;
  if (!Number.isFinite(dtSec) || dtSec < MIN_GPS_DT_SEC || dtSec > MAX_GPS_DT_SEC) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: null,
      nextConsecutiveValidFixes: 0,
      reason: 'invalid_time_delta',
    };
  }

  const prevAcc =
    typeof prev.accuracyM === 'number' && Number.isFinite(prev.accuracyM) && prev.accuracyM > 0
      ? prev.accuracyM
      : accuracy;
  const effectiveAccM = Math.max(accuracy, prevAcc);
  const minDisplacementM = Math.max(
    MIN_GPS_DISPLACEMENT_M,
    effectiveAccM * GPS_ACCURACY_DISPLACEMENT_FACTOR
  );

  const distKm = haversineDistanceKm(prev.lat, prev.lon, next.lat, next.lon);
  const distM = distKm * 1000;
  if (distM < minDisplacementM) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: 0,
      nextConsecutiveValidFixes: 0,
      reason: 'within_drift_radius',
    };
  }

  if (distM > MAX_GPS_DISPLACEMENT_M) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: null,
      nextConsecutiveValidFixes: 0,
      reason: 'unrealistic_jump',
    };
  }

  const estSpeedKmh = distKm / (dtSec / 3600);
  const reportedSpeedKmh =
    typeof next.speedMps === 'number' && Number.isFinite(next.speedMps) && next.speedMps >= 0
      ? Math.round(next.speedMps * 3.6 * 10) / 10
      : null;
  if (estSpeedKmh < MIN_GPS_SPEED_KMH || estSpeedKmh > MAX_GPS_SPEED_KMH) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: reportedSpeedKmh ?? Math.round(estSpeedKmh * 10) / 10,
      nextConsecutiveValidFixes: 0,
      reason: 'speed_out_of_walking_range',
    };
  }

  const nextStreak = consecutiveValidFixes + 1;
  const speedOut = reportedSpeedKmh ?? Math.round(estSpeedKmh * 10) / 10;

  if (nextStreak < REQUIRED_CONSECUTIVE_GPS_FIXES) {
    return {
      validMovement: false,
      acceptDistanceKm: 0,
      acceptSteps: 0,
      derivedSpeedKmh: speedOut,
      nextConsecutiveValidFixes: nextStreak,
      reason: 'awaiting_consecutive_fix',
    };
  }

  if (nativeAuthoritative) {
    return {
      validMovement: true,
      acceptDistanceKm: distKm,
      acceptSteps: 0,
      derivedSpeedKmh: speedOut,
      nextConsecutiveValidFixes: nextStreak,
      reason: 'steps_suppressed_native_authoritative',
    };
  }

  if (lastGaitStepMs > 0 && next.timestampMs - lastGaitStepMs <= GAIT_SUPPRESS_GPS_WINDOW_MS) {
    return {
      validMovement: true,
      acceptDistanceKm: distKm,
      acceptSteps: 0,
      derivedSpeedKmh: speedOut,
      nextConsecutiveValidFixes: nextStreak,
      reason: 'steps_suppressed_recent_gait',
    };
  }

  const syntheticSteps = Math.min(350, Math.max(1, Math.round(distKm / STRIDE_LENGTH_KM)));
  return {
    validMovement: true,
    acceptDistanceKm: distKm,
    acceptSteps: syntheticSteps,
    derivedSpeedKmh: speedOut,
    nextConsecutiveValidFixes: nextStreak,
    reason: 'verified_gps_walking_fallback',
  };
}
