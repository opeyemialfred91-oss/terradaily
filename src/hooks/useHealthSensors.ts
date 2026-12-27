import { useCallback, useEffect, useRef, useState } from 'react';
import {
  doesBrowserRequireMotionTap,
  fetchNativeBackgroundSteps,
  isBrowserMotionGrantedInSession,
  isNativeMobile,
  markBrowserMotionGrantedInSession,
  NativeAccelSample,
  startNativeAccelWatcher,
  startNativeGpsWatcher,
  subscribeAppResume,
  syncNativeHealthData,
  triggerNativeHaptic,
} from '../lib/nativeBridge';
import {
  attachSingleDeviceMotionListener,
  shouldAutoStartWebMotion,
  shouldPromptBrowserMotionTap,
  shouldReactivateWebMotionOnResume,
} from '../lib/motionActivation';
import { formatDateKey } from '../lib/seedData';
import { GaitStepDetector } from '../lib/stepDetector';
import {
  formatStepSourceLabel,
  isNativeStepSource,
  type StepSourceKind,
  validateGpsStepDisplacement,
} from '../lib/stepFusion';
import { SensorLiveMetrics } from '../types/telemetry';

export interface StepEventMeta {
  source?: StepSourceKind;
  sourceLabel?: string;
  authoritative?: boolean;
  dateKey?: string;
  capturedAtMs?: number;
}

interface UseHealthSensorsOptions {
  onStepsRecorded: (
    stepsDelta: number,
    liveHeartRate?: number | null,
    meta?: StepEventMeta
  ) => void;
  onNativeDailyStepsSynced?: (
    nativeDailySteps: number,
    liveHeartRate?: number | null,
    meta?: StepEventMeta
  ) => void;
  autoStartMotion?: boolean;
  stepsPermittedInOnboarding?: boolean;
}

export type SensorErrorSource = 'motion' | 'gps' | 'ble' | 'healthkit' | null;

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface BluetoothRemoteGATTCharacteristicLike {
  startNotifications: () => Promise<void>;
  addEventListener: (
    type: string,
    listener: (event: Event) => void
  ) => void;
  value?: DataView;
}

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connect: () => Promise<{
      getPrimaryService: (service: string) => Promise<{
        getCharacteristic: (char: string) => Promise<BluetoothRemoteGATTCharacteristicLike>;
      }>;
    }>;
    disconnect: () => void;
    connected: boolean;
  };
}

export function useHealthSensors({
  onStepsRecorded,
  onNativeDailyStepsSynced,
  autoStartMotion = true,
  stepsPermittedInOnboarding = false,
}: UseHealthSensorsOptions) {
  const [metrics, setMetrics] = useState<SensorLiveMetrics>(() => {
    const nav = (typeof navigator !== 'undefined' ? navigator : undefined) as
      | (Navigator & {
          connection?: NetworkInfoLike;
          bluetooth?: unknown;
        })
      | undefined;
    return {
      accelerometerSupported: typeof window !== 'undefined' && 'DeviceMotionEvent' in window,
      accelerometerActive: false,
      permissionState: 'idle',
      accelMagnitude: 0,
      sessionSteps: 0,
      cadenceSpm: 0,
      stepLockState: 'idle',
      pendingCadenceBeats: 0,
      motionSignalLive: false,
      wakeLockActive: false,
      stepSourceLabel: isNativeMobile()
        ? formatStepSourceLabel('none', { isNative: true })
        : formatStepSourceLabel('adaptive_gait', { isNative: false }),
      gpsActive: false,
      gpsAcquiring: false,
      gpsSupported: Boolean(nav && 'geolocation' in nav),
      gpsDistanceKm: 0,
      gpsSpeedKmh: 0,
      gpsLat: null,
      gpsLon: null,
      gpsHeadingDeg: null,
      gpsAccuracyM: null,
      gpsUpdatedAtMs: null,
      currentWalkDurationSec: 0,
      lastWalkSummary: null,
      bleSupported: Boolean(nav && 'bluetooth' in nav),
      bleConnected: false,
      bleDeviceName: null,
      liveHeartRate: null,
      networkType: nav?.connection?.effectiveType?.toUpperCase() ?? '4G / WIFI',
      downlinkMbps: nav?.connection?.downlink ?? null,
      batteryLevel: null,
      batteryCharging: null,
    };
  });

  const [sensorNotice, setSensorNotice] = useState<string | null>(null);
  const [sensorErrorSource, setSensorErrorSource] = useState<SensorErrorSource>(null);
  const stepDetectorRef = useRef<GaitStepDetector>(new GaitStepDetector());
  const lastStepWallTimeRef = useRef<number>(0);
  const autoStartedMotionRef = useRef(false);
  const userPausedMotionRef = useRef(false);
  const manualMotionTriggerRef = useRef(false);
  const gpsWatchIdRef = useRef<number | null>(null);
  const gpsFallbackUsedRef = useRef(false);
  const nativeGpsStopRef = useRef<(() => void) | null>(null);
  const nativeAccelStopRef = useRef<(() => void) | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const lastCoordRef = useRef<{
    lat: number;
    lon: number;
    timestampMs: number;
    accuracyM: number | null;
  } | null>(null);
  const gpsConsecutiveValidRef = useRef<number>(0);
  const nativeAuthDateKeyRef = useRef<string>('');
  const nativeAuthSourceRef = useRef<StepSourceKind>('none');
  const nativePullSeqRef = useRef<number>(0);
  const lastMovementMsRef = useRef<number>(0);
  const walkStartMsRef = useRef<number | null>(null);
  const walkStartStepsRef = useRef<number>(0);
  const walkStartDistKmRef = useRef<number>(0);
  const walkSummaryFinalizedForMoveRef = useRef<boolean>(true);
  const metricsRef = useRef<SensorLiveMetrics>(metrics);
  const bleDeviceRef = useRef<BluetoothDeviceLike | null>(null);
  const onStepsRef = useRef(onStepsRecorded);
  const onNativeSyncRef = useRef(onNativeDailyStepsSynced);
  const lastUiSyncMsRef = useRef<number>(0);
  const lastReportedLockStateRef = useRef<string>('idle');
  const lastReportedPendingRef = useRef<number>(0);
  const validMotionSampleCountRef = useRef<number>(0);
  const lastValidSampleWallMsRef = useRef<number>(0);
  const wasHiddenRef = useRef<boolean>(false);
  const motionWatchdogRef = useRef<number | null>(null);
  const [motionActivationNonce, setMotionActivationNonce] = useState(0);

  useEffect(() => {
    metricsRef.current = metrics;
  }, [metrics]);

  useEffect(() => {
    onStepsRef.current = onStepsRecorded;
  }, [onStepsRecorded]);

  useEffect(() => {
    onNativeSyncRef.current = onNativeDailyStepsSynced;
  }, [onNativeDailyStepsSynced]);

  const buildWalkSummary = useCallback((snapshotMetrics: SensorLiveMetrics): SensorLiveMetrics['lastWalkSummary'] => {
    const startMs = walkStartMsRef.current;
    const rawDurationSec = startMs ? Math.max(1, Math.round((Date.now() - startMs) / 1000)) : snapshotMetrics.currentWalkDurationSec;
    const walkSteps = Math.max(0, snapshotMetrics.sessionSteps - walkStartStepsRef.current);
    const gpsDistDelta = Math.max(0, snapshotMetrics.gpsDistanceKm - walkStartDistKmRef.current);
    // Estimate distance from cadence/steps (~0.75m per step) when indoors / accelerometer-only
    const stepEstimatedKm = Math.round(walkSteps * 0.00075 * 100) / 100;
    const effectiveDistanceKm = Math.round((gpsDistDelta > 0.005 ? gpsDistDelta : stepEstimatedKm) * 100) / 100;

    if (effectiveDistanceKm < 0.005 && walkSteps < 4) {
      return null;
    }

    const durationHours = rawDurationSec / 3600;
    const avgSpeedKmh = durationHours > 0
      ? Math.round(Math.min(28, effectiveDistanceKm / durationHours) * 10) / 10
      : 0;
    const paceMinPerKm =
      avgSpeedKmh > 0.4 ? Math.round((60 / avgSpeedKmh) * 10) / 10 : null;
    const nowLabel = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      distanceKm: effectiveDistanceKm,
      avgSpeedKmh,
      paceMinPerKm,
      durationSec: rawDurationSec,
      steps: walkSteps,
      endedAtLabel: nowLabel,
    };
  }, []);

  const ensureWalkStarted = useCallback((curMetrics: SensorLiveMetrics) => {
    if (walkStartMsRef.current === null) {
      walkStartMsRef.current = Date.now();
      walkStartStepsRef.current = curMetrics.sessionSteps;
      walkStartDistKmRef.current = curMetrics.gpsDistanceKm;
      lastMovementMsRef.current = Date.now();
      walkSummaryFinalizedForMoveRef.current = false;
    }
  }, []);

  // Network & Battery ambient phone telemetry
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      connection?: NetworkInfoLike & {
        addEventListener?: (t: string, cb: () => void) => void;
        removeEventListener?: (t: string, cb: () => void) => void;
      };
      getBattery?: () => Promise<BatteryManagerLike>;
    };

    const updateNetwork = () => {
      if (nav.connection) {
        setMetrics((prev) => ({
          ...prev,
          networkType: nav.connection?.effectiveType?.toUpperCase() ?? prev.networkType,
          downlinkMbps: nav.connection?.downlink ?? prev.downlinkMbps,
        }));
      }
    };

    nav.connection?.addEventListener?.('change', updateNetwork);

    let batteryRef: BatteryManagerLike | null = null;
    const updateBattery = () => {
      if (!batteryRef) return;
      setMetrics((prev) => ({
        ...prev,
        batteryLevel: Math.round(batteryRef!.level * 100),
        batteryCharging: batteryRef!.charging,
      }));
    };

    if (typeof nav.getBattery === 'function') {
      nav
        .getBattery()
        .then((bat) => {
          batteryRef = bat;
          updateBattery();
          bat.addEventListener('levelchange', updateBattery);
          bat.addEventListener('chargingchange', updateBattery);
        })
        .catch(() => {
          // Battery API unavailable in this browser context
        });
    }

    return () => {
      nav.connection?.removeEventListener?.('change', updateNetwork);
      if (batteryRef) {
        batteryRef.removeEventListener('levelchange', updateBattery);
        batteryRef.removeEventListener('chargingchange', updateBattery);
      }
    };
  }, []);

  // Keep screen awake during active web pedometer walks so mobile browsers don't suspend motion events
  useEffect(() => {
    if (typeof navigator === 'undefined' || isNativeMobile()) return;
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: 'screen') => Promise<WakeLockSentinelLike>;
      };
    };

    if (!metrics.accelerometerActive) {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      setMetrics((prev) =>
        prev.wakeLockActive ? { ...prev, wakeLockActive: false } : prev
      );
      return;
    }

    let cancelled = false;
    const acquireWakeLock = async () => {
      if (!nav.wakeLock || document.visibilityState !== 'visible') return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
        setMetrics((prev) => ({ ...prev, wakeLockActive: true }));
      } catch {
        // WakeLock optional / unsupported
      }
    };

    void acquireWakeLock();
    const handleVis = () => {
      if (document.visibilityState === 'visible' && metricsRef.current.accelerometerActive) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVis);
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [metrics.accelerometerActive]);

  // Track active walk timer and detect when user stops moving for >= 12s while sensors remain on
  useEffect(() => {
    if (!metrics.gpsActive && !metrics.accelerometerActive) return;

    const timer = window.setInterval(() => {
      const startMs = walkStartMsRef.current;
      if (!startMs) return;
      const now = Date.now();
      const elapsedSec = Math.max(0, Math.round((now - startMs) / 1000));
      const idleMs = lastMovementMsRef.current ? now - lastMovementMsRef.current : 0;

      if (idleMs >= 12000 && !walkSummaryFinalizedForMoveRef.current) {
        const summary = buildWalkSummary(metricsRef.current);
        walkSummaryFinalizedForMoveRef.current = true;
        setMetrics((prev) => ({
          ...prev,
          currentWalkDurationSec: elapsedSec,
          gpsSpeedKmh: 0,
          cadenceSpm: 0,
          lastWalkSummary: summary ?? prev.lastWalkSummary,
        }));
        return;
      }

      setMetrics((prev) => ({
        ...prev,
        currentWalkDurationSec: elapsedSec,
      }));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [metrics.gpsActive, metrics.accelerometerActive, buildWalkSummary]);

  const applyDetectorSample = useCallback((sample: {
    withGravity?: { x: number; y: number; z: number } | null;
    linear?: { x: number; y: number; z: number } | null;
    rotationRate?: { alpha: number; beta: number; gamma: number } | null;
  }) => {
    const perfNow = performance.now();
    lastValidSampleWallMsRef.current = Date.now();
    const isFirstValidSample = validMotionSampleCountRef.current === 0;
    validMotionSampleCountRef.current += 1;

    if (isFirstValidSample) {
      if (motionWatchdogRef.current !== null) {
        window.clearTimeout(motionWatchdogRef.current);
        motionWatchdogRef.current = null;
      }
      setSensorErrorSource((prev) => (prev === 'motion' ? null : prev));
      setSensorNotice((prev) =>
        prev && prev.toLowerCase().includes('motion') ? null : prev
      );
    }

    const result = stepDetectorRef.current.process({
      ...sample,
      timestampMs: perfNow,
    });

    const todayKey = formatDateKey(new Date());
    if (nativeAuthDateKeyRef.current && nativeAuthDateKeyRef.current !== todayKey) {
      nativeAuthDateKeyRef.current = '';
      nativeAuthSourceRef.current = 'none';
    }
    const nativeAuthoritativeToday =
      nativeAuthDateKeyRef.current === todayKey &&
      isNativeStepSource(nativeAuthSourceRef.current);

    let acceptedGaitSteps = 0;
    if (result.stepsAdded > 0) {
      lastMovementMsRef.current = Date.now();
      walkSummaryFinalizedForMoveRef.current = false;
      // Suppress Adaptive Gait step increments whenever an authoritative native
      // pedometer/HealthKit count governs today so walking is never double-counted.
      if (!nativeAuthoritativeToday) {
        acceptedGaitSteps = result.stepsAdded;
        lastStepWallTimeRef.current = Date.now();
        onStepsRef.current(result.stepsAdded, metricsRef.current.liveHeartRate, {
          source: 'adaptive_gait',
          sourceLabel: formatStepSourceLabel('adaptive_gait', {
            isNative: isNativeMobile(),
          }),
          authoritative: false,
          dateKey: todayKey,
        });
      }
    }

    const lockChanged = result.lockState !== lastReportedLockStateRef.current;
    const pendingChanged = result.pendingBeats !== lastReportedPendingRef.current;
    const dueForThrottle = perfNow - lastUiSyncMsRef.current >= 180;

    if (
      isFirstValidSample ||
      acceptedGaitSteps > 0 ||
      result.stepsAdded > 0 ||
      lockChanged ||
      pendingChanged ||
      dueForThrottle
    ) {
      lastUiSyncMsRef.current = perfNow;
      lastReportedLockStateRef.current = result.lockState;
      lastReportedPendingRef.current = result.pendingBeats;
      setMetrics((prev) => ({
        ...prev,
        motionSignalLive: true,
        accelMagnitude: result.accelMagnitude,
        sessionSteps: prev.sessionSteps + acceptedGaitSteps,
        cadenceSpm: result.cadenceSpm,
        stepLockState: result.lockState,
        pendingCadenceBeats: result.pendingBeats,
      }));
    }
  }, []);

  // Native Motion watcher when running inside Capacitor iOS/Android
  useEffect(() => {
    if (!metrics.accelerometerActive || !isNativeMobile()) return;
    let active = true;
    stepDetectorRef.current.reset();
    validMotionSampleCountRef.current = 0;
    lastUiSyncMsRef.current = 0;

    const processSample = (sample: NativeAccelSample) => {
      if (!active) return;
      applyDetectorSample(sample);
    };

    void startNativeAccelWatcher(processSample).then((stop) => {
      if (!active && stop) {
        stop();
      } else {
        nativeAccelStopRef.current = stop;
      }
    });

    return () => {
      active = false;
      if (nativeAccelStopRef.current) {
        nativeAccelStopRef.current();
        nativeAccelStopRef.current = null;
      }
    };
  }, [metrics.accelerometerActive, motionActivationNonce, applyDetectorSample]);

  // Accelerometer + Gyroscope step detector (DeviceMotionEvent for web/PWA)
  useEffect(() => {
    if (!metrics.accelerometerActive || isNativeMobile()) return;
    stepDetectorRef.current.reset();
    validMotionSampleCountRef.current = 0;
    lastUiSyncMsRef.current = 0;

    const toFiniteVec3 = (
      v: { x: number | null; y: number | null; z: number | null } | null | undefined
    ) =>
      v &&
      typeof v.x === 'number' &&
      Number.isFinite(v.x) &&
      typeof v.y === 'number' &&
      Number.isFinite(v.y) &&
      typeof v.z === 'number' &&
      Number.isFinite(v.z)
        ? { x: v.x, y: v.y, z: v.z }
        : null;

    const toFiniteRot3 = (
      r: { alpha: number | null; beta: number | null; gamma: number | null } | null | undefined
    ) =>
      r &&
      typeof r.alpha === 'number' &&
      Number.isFinite(r.alpha) &&
      typeof r.beta === 'number' &&
      Number.isFinite(r.beta) &&
      typeof r.gamma === 'number' &&
      Number.isFinite(r.gamma)
        ? { alpha: r.alpha, beta: r.beta, gamma: r.gamma }
        : null;

    const handleMotion = (event: DeviceMotionEvent) => {
      const wg = toFiniteVec3(event.accelerationIncludingGravity);
      const lin = toFiniteVec3(event.acceleration);
      if (!wg && !lin) return;

      applyDetectorSample({
        withGravity: wg,
        linear: lin,
        rotationRate: toFiniteRot3(event.rotationRate),
      });
    };

    const detachMotionListener = attachSingleDeviceMotionListener<DeviceMotionEvent>(
      window,
      handleMotion
    );

    motionWatchdogRef.current = window.setTimeout(() => {
      if (
        manualMotionTriggerRef.current &&
        !userPausedMotionRef.current &&
        validMotionSampleCountRef.current === 0 &&
        metricsRef.current.accelerometerActive
      ) {
        setMetrics((prev) => ({ ...prev, motionSignalLive: false }));
        setSensorErrorSource('motion');
        setSensorNotice(
          'No live motion samples received yet. On mobile Chrome, allow Motion sensors in Site Settings (HTTPS); on iPhone/iPad Safari, tap Allow Motion Sensors again if prompted.'
        );
      }
    }, 3800);

    return () => {
      detachMotionListener();
      if (motionWatchdogRef.current !== null) {
        window.clearTimeout(motionWatchdogRef.current);
        motionWatchdogRef.current = null;
      }
    };
  }, [metrics.accelerometerActive, motionActivationNonce, applyDetectorSample]);

  // Recover web/PWA motion listener cleanly after backgrounding, locking, or stalled delivery
  useEffect(() => {
    if (isNativeMobile()) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        wasHiddenRef.current = true;
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const unsubscribeResume = subscribeAppResume(() => {
      if (userPausedMotionRef.current) return;
      if (!metricsRef.current.accelerometerActive) return;

      // On iOS Safari/PWA, if the JS session no longer holds a live OS grant,
      // step back honestly so the user sees the tap-to-resume prompt.
      if (doesBrowserRequireMotionTap() && !isBrowserMotionGrantedInSession()) {
        wasHiddenRef.current = false;
        setMetrics((prev) => ({
          ...prev,
          accelerometerActive: false,
          motionSignalLive: false,
          permissionState: 'idle',
        }));
        return;
      }

      const needsReactivation = shouldReactivateWebMotionOnResume({
        accelerometerActive: metricsRef.current.accelerometerActive,
        isNative: false,
        userPaused: userPausedMotionRef.current,
        wasHidden: wasHiddenRef.current,
        lastValidSampleMs: lastValidSampleWallMsRef.current,
        nowMs: Date.now(),
      });
      wasHiddenRef.current = false;
      if (needsReactivation) {
        setMotionActivationNonce((n) => n + 1);
      }
    });

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      unsubscribeResume();
    };
  }, []);

  const effectiveAutoStart = autoStartMotion || stepsPermittedInOnboarding;

  // Auto-sync 24/7 background steps (HealthKit / Health Connect or CoreMotion CMPedometer / Hardware Step Counter)
  // on startup, native app resume & active polling. Never blends blindly with Adaptive Gait.
  useEffect(() => {
    if (!effectiveAutoStart || !isNativeMobile()) return;
    let disposed = false;
    let lastCheckedDay = formatDateKey(new Date());

    const pullNativeDailyTotal = async () => {
      const todayKey = formatDateKey(new Date());
      if (todayKey !== lastCheckedDay) {
        lastCheckedDay = todayKey;
        nativeAuthDateKeyRef.current = '';
        nativeAuthSourceRef.current = 'none';
      }
      const seq = ++nativePullSeqRef.current;
      const capturedAtMs = Date.now();
      const res = await fetchNativeBackgroundSteps();
      if (disposed || seq !== nativePullSeqRef.current) return;
      const resolvedDayKey = formatDateKey(new Date());
      if (resolvedDayKey !== todayKey) {
        lastCheckedDay = resolvedDayKey;
        nativeAuthDateKeyRef.current = '';
        nativeAuthSourceRef.current = 'none';
        return;
      }
      if (
        res.supported &&
        res.authoritative &&
        typeof res.steps === 'number' &&
        Number.isFinite(res.steps) &&
        res.steps >= 0
      ) {
        const src: StepSourceKind = res.source ?? 'cmpedometer';
        nativeAuthDateKeyRef.current = todayKey;
        nativeAuthSourceRef.current = src;
        if (onNativeSyncRef.current) {
          onNativeSyncRef.current(
            res.steps,
            res.heartRate ?? metricsRef.current.liveHeartRate,
            {
              source: src,
              sourceLabel: res.sourceLabel ?? formatStepSourceLabel(src, { isNative: true }),
              authoritative: true,
              dateKey: todayKey,
              capturedAtMs,
            }
          );
        }
        setMetrics((prev) => ({
          ...prev,
          stepSourceLabel:
            res.sourceLabel ?? formatStepSourceLabel(src, { isNative: true }),
          liveHeartRate: res.heartRate ?? prev.liveHeartRate,
        }));
      } else {
        const explicitLossOfAuthority =
          !res.supported || res.permissionState === 'denied';
        if (explicitLossOfAuthority && nativeAuthDateKeyRef.current === todayKey) {
          nativeAuthDateKeyRef.current = '';
          nativeAuthSourceRef.current = 'none';
        }
        setMetrics((prev) => ({
          ...prev,
          stepSourceLabel:
            explicitLossOfAuthority || nativeAuthDateKeyRef.current !== todayKey
              ? formatStepSourceLabel('adaptive_gait', { isNative: true })
              : prev.stepSourceLabel,
          liveHeartRate: res.heartRate ?? prev.liveHeartRate,
        }));
      }
    };

    void pullNativeDailyTotal();
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullNativeDailyTotal();
      }
    }, 6000);

    const unsubscribeResume = subscribeAppResume(() => {
      void pullNativeDailyTotal();
    });

    return () => {
      disposed = true;
      unsubscribeResume();
      window.clearInterval(pollTimer);
    };
  }, [effectiveAutoStart]);

  // Auto-start live step sensor permanently whenever onboarding granted permission or browser does not block auto-start
  useEffect(() => {
    if (!effectiveAutoStart || userPausedMotionRef.current) return;
    if (metrics.accelerometerActive || metrics.permissionState === 'denied') return;

    if (isNativeMobile()) {
      autoStartedMotionRef.current = true;
      manualMotionTriggerRef.current = false;
      ensureWalkStarted(metricsRef.current);
      setMetrics((prev) => ({
        ...prev,
        accelerometerSupported: true,
        accelerometerActive: true,
        permissionState: 'granted',
      }));
      return;
    }

    const dmSupported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
    if (
      shouldAutoStartWebMotion({
        effectiveAutoStart,
        userPaused: userPausedMotionRef.current,
        accelerometerActive: metrics.accelerometerActive,
        permissionState: metrics.permissionState,
        dmSupported,
        requiresPermissionCall: doesBrowserRequireMotionTap(),
        grantedInSession: isBrowserMotionGrantedInSession(),
      })
    ) {
      autoStartedMotionRef.current = true;
      manualMotionTriggerRef.current = false;
      ensureWalkStarted(metricsRef.current);
      setMetrics((prev) => ({
        ...prev,
        accelerometerSupported: true,
        accelerometerActive: true,
        permissionState: 'granted',
      }));
      setMotionActivationNonce((n) => n + 1);
    }
  }, [
    effectiveAutoStart,
    metrics.accelerometerActive,
    metrics.permissionState,
    ensureWalkStarted,
  ]);

  const startAccelerometer = useCallback(async () => {
    userPausedMotionRef.current = false;
    manualMotionTriggerRef.current = true;
    setSensorNotice(null);
    setSensorErrorSource(null);
    stepDetectorRef.current.reset();

    if (isNativeMobile()) {
      void triggerNativeHaptic('light');
      ensureWalkStarted(metricsRef.current);
      setMetrics((prev) => ({
        ...prev,
        accelerometerSupported: true,
        accelerometerActive: true,
        permissionState: 'granted',
      }));
      return;
    }

    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMetrics((prev) => ({
        ...prev,
        accelerometerSupported: false,
        permissionState: 'unsupported',
      }));
      setSensorErrorSource('motion');
      setSensorNotice('Motion sensors are unavailable on this browser.');
      return;
    }

    setMetrics((prev) => ({ ...prev, permissionState: 'idle' }));

    const dm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };

    if (typeof dm.requestPermission === 'function' && !isBrowserMotionGrantedInSession()) {
      try {
        const res = await dm.requestPermission();
        if (res !== 'granted') {
          setMetrics((prev) => ({
            ...prev,
            accelerometerActive: false,
            permissionState: 'denied',
          }));
          setSensorErrorSource('motion');
          setSensorNotice(
            'Motion sensor access was cancelled or denied. Tap Retry below or use the step-by-step guide to allow Motion & Orientation access.'
          );
          return;
        }
        markBrowserMotionGrantedInSession();
      } catch {
        setMetrics((prev) => ({
          ...prev,
          accelerometerActive: false,
          permissionState: 'denied',
        }));
        setSensorErrorSource('motion');
        setSensorNotice(
          'Unable to request motion sensor permission. Tap Retry to try again or reload the page.'
        );
        return;
      }
    }

    ensureWalkStarted(metricsRef.current);
    setMetrics((prev) => ({
      ...prev,
      accelerometerSupported: true,
      accelerometerActive: true,
      permissionState: 'granted',
    }));
    // Force a clean re-attach of the single devicemotion listener even when active was already true
    setMotionActivationNonce((n) => n + 1);
  }, [ensureWalkStarted]);

  const enableAccelerometer = useCallback(
    async (silent = false, options?: { forceReactivate?: boolean }) => {
      userPausedMotionRef.current = false;
      if (metricsRef.current.accelerometerActive) {
        if (silent) return;
        if (!options?.forceReactivate && metricsRef.current.motionSignalLive) {
          return;
        }
      }
      if (silent && doesBrowserRequireMotionTap() && !isBrowserMotionGrantedInSession()) {
        return;
      }
      await startAccelerometer();
      if (silent) {
        manualMotionTriggerRef.current = false;
      }
    },
    [startAccelerometer]
  );

  const toggleAccelerometer = useCallback(async () => {
    if (metrics.accelerometerActive) {
      userPausedMotionRef.current = true;
      setSensorNotice(null);
      setSensorErrorSource(null);
      stepDetectorRef.current.reset();
      validMotionSampleCountRef.current = 0;
      lastReportedLockStateRef.current = 'idle';
      lastReportedPendingRef.current = 0;
      const summary = !metrics.gpsActive ? buildWalkSummary(metricsRef.current) : null;
      if (!metrics.gpsActive) {
        walkStartMsRef.current = null;
        walkSummaryFinalizedForMoveRef.current = true;
      }
      setMetrics((prev) => ({
        ...prev,
        accelerometerActive: false,
        motionSignalLive: false,
        cadenceSpm: 0,
        stepLockState: 'idle',
        pendingCadenceBeats: 0,
        lastWalkSummary: summary ?? prev.lastWalkSummary,
      }));
      return;
    }
    await startAccelerometer();
  }, [metrics.accelerometerActive, metrics.gpsActive, startAccelerometer, buildWalkSummary]);

  const stopGpsWatchers = useCallback(() => {
    if (nativeGpsStopRef.current) {
      nativeGpsStopRef.current();
      nativeGpsStopRef.current = null;
    }
    if (
      gpsWatchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      gpsWatchIdRef.current = null;
    }
    gpsFallbackUsedRef.current = false;
    lastCoordRef.current = null;
    gpsConsecutiveValidRef.current = 0;
  }, []);

  const startGps = useCallback(() => {
    setSensorNotice(null);
    setSensorErrorSource(null);
    stopGpsWatchers();
    ensureWalkStarted(metricsRef.current);

    const handleCoords = (
      latitude: number,
      longitude: number,
      speed: number | null,
      heading: number | null = null,
      accuracy: number | null = null
    ) => {
      const nowMs = Date.now();
      const todayKey = formatDateKey(new Date(nowMs));
      if (nativeAuthDateKeyRef.current && nativeAuthDateKeyRef.current !== todayKey) {
        nativeAuthDateKeyRef.current = '';
        nativeAuthSourceRef.current = 'none';
        gpsConsecutiveValidRef.current = 0;
      }
      const nativeAuthoritativeToday =
        nativeAuthDateKeyRef.current === todayKey &&
        isNativeStepSource(nativeAuthSourceRef.current);

      const validation = validateGpsStepDisplacement({
        prev: lastCoordRef.current,
        next: {
          lat: latitude,
          lon: longitude,
          timestampMs: nowMs,
          accuracyM:
            typeof accuracy === 'number' && Number.isFinite(accuracy)
              ? accuracy
              : null,
          speedMps:
            typeof speed === 'number' && Number.isFinite(speed) ? speed : null,
        },
        nativeAuthoritative: nativeAuthoritativeToday,
        lastGaitStepMs: lastStepWallTimeRef.current,
        consecutiveValidFixes: gpsConsecutiveValidRef.current,
      });

      gpsConsecutiveValidRef.current = validation.nextConsecutiveValidFixes;
      const addedKm = validation.acceptDistanceKm;
      const gpsStepDelta = validation.acceptSteps;

      if (validation.validMovement) {
        lastMovementMsRef.current = nowMs;
        walkSummaryFinalizedForMoveRef.current = false;
      }

      if (gpsStepDelta > 0) {
        lastStepWallTimeRef.current = nowMs;
        onStepsRef.current(gpsStepDelta, metricsRef.current.liveHeartRate, {
          source: 'gps_fallback',
          sourceLabel: formatStepSourceLabel('gps_fallback'),
          authoritative: false,
          dateKey: todayKey,
        });
      }

      // Only advance anchor coordinate when accuracy is acceptable so noisy indoor fixes don't drift anchor
      const usableAccuracy =
        typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 25;
      if (usableAccuracy || !lastCoordRef.current) {
        lastCoordRef.current = {
          lat: latitude,
          lon: longitude,
          timestampMs: nowMs,
          accuracyM:
            typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy > 0
              ? accuracy
              : null,
        };
      }

      setSensorNotice(null);
      setSensorErrorSource(null);
      setMetrics((prev) => ({
        ...prev,
        gpsActive: true,
        gpsAcquiring: false,
        gpsLat: latitude,
        gpsLon: longitude,
        gpsHeadingDeg:
          typeof heading === 'number' && Number.isFinite(heading)
            ? Math.round(heading)
            : prev.gpsHeadingDeg,
        gpsAccuracyM:
          typeof accuracy === 'number' && Number.isFinite(accuracy)
            ? Math.round(accuracy)
            : prev.gpsAccuracyM,
        gpsUpdatedAtMs: nowMs,
        sessionSteps: prev.sessionSteps + gpsStepDelta,
        cadenceSpm:
          gpsStepDelta > 0 && prev.cadenceSpm === 0 ? 104 : prev.cadenceSpm,
        gpsDistanceKm: Math.round((prev.gpsDistanceKm + addedKm) * 100) / 100,
        gpsSpeedKmh:
          validation.derivedSpeedKmh !== null
            ? validation.derivedSpeedKmh
            : prev.gpsSpeedKmh,
      }));
    };

    if (isNativeMobile()) {
      setMetrics((prev) => ({ ...prev, gpsActive: true, gpsAcquiring: true }));
      void startNativeGpsWatcher(handleCoords, (msg) => {
        stopGpsWatchers();
        setSensorErrorSource('gps');
        setSensorNotice(`CoreLocation GPS unavailable: ${msg}`);
        setMetrics((prev) => ({ ...prev, gpsActive: false, gpsAcquiring: false }));
      }).then((stop) => {
        nativeGpsStopRef.current = stop;
      });
      return;
    }

    if (!('geolocation' in navigator)) {
      setSensorErrorSource('gps');
      setSensorNotice('Geolocation is not supported in this browser.');
      return;
    }

    setMetrics((prev) => ({ ...prev, gpsActive: true, gpsAcquiring: true }));

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.speed,
          pos.coords.heading,
          pos.coords.accuracy
        );
      },
      () => {
        // Watch handler below handles fallback or error
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 }
    );

    const attachWatch = (highAccuracy: boolean) => {
      if (gpsWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
      gpsWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          handleCoords(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.speed,
            pos.coords.heading,
            pos.coords.accuracy
          );
        },
        (err) => {
          if (highAccuracy && !gpsFallbackUsedRef.current && err.code !== 1) {
            gpsFallbackUsedRef.current = true;
            attachWatch(false);
            return;
          }

          stopGpsWatchers();
          setSensorErrorSource('gps');
          if (err.code === 1) {
            setSensorNotice(
              'Location permission is disabled or blocked in your browser. Open the step-by-step guide below to turn Location ON, then tap Retry.'
            );
          } else if (err.code === 3) {
            setSensorNotice(
              'GPS signal timed out before locking. Move near a window or outdoors and tap Retry.'
            );
          } else {
            setSensorNotice(`Location sensor unavailable: ${err.message || 'Signal unavailable'}`);
          }
          setMetrics((prev) => ({ ...prev, gpsActive: false, gpsAcquiring: false }));
        },
        highAccuracy
          ? { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
          : { enableHighAccuracy: false, maximumAge: 30000, timeout: 25000 }
      );
    };

    attachWatch(true);
  }, [stopGpsWatchers, ensureWalkStarted]);

  const toggleGps = useCallback(() => {
    if (metrics.gpsActive) {
      setSensorNotice(null);
      setSensorErrorSource(null);
      stopGpsWatchers();
      const summary = buildWalkSummary(metricsRef.current);
      if (!metrics.accelerometerActive) {
        walkStartMsRef.current = null;
        walkSummaryFinalizedForMoveRef.current = true;
      }
      setMetrics((prev) => ({
        ...prev,
        gpsActive: false,
        gpsAcquiring: false,
        gpsSpeedKmh: 0,
        lastWalkSummary: summary ?? prev.lastWalkSummary,
      }));
      return;
    }
    startGps();
  }, [metrics.gpsActive, metrics.accelerometerActive, startGps, stopGpsWatchers, buildWalkSummary]);

  const connectHeartRateSensor = useCallback(async () => {
    setSensorNotice(null);
    setSensorErrorSource(null);
    const nav = navigator as Navigator & {
      bluetooth?: {
        requestDevice: (opts: {
          filters: { services: string[] }[];
        }) => Promise<BluetoothDeviceLike>;
      };
    };

    if (!nav.bluetooth) {
      setSensorErrorSource('ble');
      setSensorNotice('Web Bluetooth is not supported on this browser or desktop host.');
      return;
    }

    if (metrics.bleConnected && bleDeviceRef.current?.gatt?.connected) {
      bleDeviceRef.current.gatt.disconnect();
      setMetrics((prev) => ({
        ...prev,
        bleConnected: false,
        bleDeviceName: null,
        liveHeartRate: null,
      }));
      return;
    }

    try {
      const device = await nav.bluetooth.requestDevice({
        filters: [{ services: ['heart_rate'] }],
      });
      bleDeviceRef.current = device;
      const server = await device.gatt?.connect();
      if (!server) return;
      const service = await server.getPrimaryService('heart_rate');
      const char = await service.getCharacteristic('heart_rate_measurement');
      await char.startNotifications();
      char.addEventListener('characteristicvaluechanged', (ev: Event) => {
        const target = ev.target as unknown as BluetoothRemoteGATTCharacteristicLike;
        const val = target?.value;
        if (!val) return;
        const flags = val.getUint8(0);
        const rate16Bits = (flags & 0x1) !== 0;
        const hr = rate16Bits ? val.getUint16(1, true) : val.getUint8(1);
        setMetrics((prev) => ({ ...prev, liveHeartRate: hr }));
      });
      setMetrics((prev) => ({
        ...prev,
        bleConnected: true,
        bleDeviceName: device.name ?? 'Heart Rate Strap',
      }));
    } catch (error) {
      if (error instanceof Error && error.name !== 'NotFoundError') {
        setSensorErrorSource('ble');
        setSensorNotice(`Bluetooth sensor error: ${error.message}`);
      }
    }
  }, [metrics.bleConnected]);

  const recordManualSteps = useCallback((steps: number) => {
    setMetrics((prev) => ({
      ...prev,
      sessionSteps: Math.max(0, prev.sessionSteps + steps),
      cadenceSpm:
        steps > 0 ? Math.min(185, Math.max(95, Math.round(steps * 1.1))) : prev.cadenceSpm,
    }));
    onStepsRef.current(steps, metricsRef.current.liveHeartRate, {
      source: 'manual',
      sourceLabel: formatStepSourceLabel('manual'),
      authoritative: false,
      dateKey: formatDateKey(new Date()),
    });
  }, []);

  const syncHealthStore = useCallback(async () => {
    setSensorNotice(null);
    setSensorErrorSource(null);
    const todayKey = formatDateKey(new Date());
    const seq = ++nativePullSeqRef.current;
    const startedAtMs = Date.now();
    const promptedRes = await syncNativeHealthData(true);
    if (seq !== nativePullSeqRef.current) return;
    const bgCapturedAtMs = Date.now();
    const bgRes = await fetchNativeBackgroundSteps();
    if (seq !== nativePullSeqRef.current) return;
    const resolvedDayKey = formatDateKey(new Date());
    if (resolvedDayKey !== todayKey) {
      nativeAuthDateKeyRef.current = '';
      nativeAuthSourceRef.current = 'none';
      return;
    }
    // Deterministic authoritative selection: prefer whichever source is actually authoritative
    // (fetchNativeBackgroundSteps already prioritizes authorized HealthKit/Health Connect over CMPedometer).
    const effective = bgRes.authoritative ? bgRes : promptedRes;
    const capturedAtMs = bgRes.authoritative ? bgCapturedAtMs : startedAtMs;

    setSensorNotice(effective.message);
    if (!effective.supported || effective.permissionState === 'denied') {
      setSensorErrorSource('healthkit');
    }
    if (
      effective.supported &&
      effective.authoritative &&
      typeof effective.steps === 'number' &&
      Number.isFinite(effective.steps) &&
      effective.steps >= 0
    ) {
      const src: StepSourceKind = effective.source ?? 'healthkit';
      nativeAuthDateKeyRef.current = todayKey;
      nativeAuthSourceRef.current = src;
      void triggerNativeHaptic('success');
      if (onNativeSyncRef.current) {
        onNativeSyncRef.current(
          effective.steps,
          effective.heartRate ?? metricsRef.current.liveHeartRate,
          {
            source: src,
            sourceLabel:
              effective.sourceLabel ?? formatStepSourceLabel(src, { isNative: true }),
            authoritative: true,
            dateKey: todayKey,
            capturedAtMs,
          }
        );
      }
      setMetrics((prev) => ({
        ...prev,
        stepSourceLabel:
          effective.sourceLabel ?? formatStepSourceLabel(src, { isNative: true }),
        liveHeartRate: effective.heartRate ?? prev.liveHeartRate,
      }));
    } else if (isNativeMobile()) {
      const explicitLossOfAuthority =
        !effective.supported || effective.permissionState === 'denied';
      if (explicitLossOfAuthority) {
        nativeAuthDateKeyRef.current = '';
        nativeAuthSourceRef.current = 'none';
      }
      setMetrics((prev) => ({
        ...prev,
        stepSourceLabel:
          explicitLossOfAuthority || nativeAuthDateKeyRef.current !== todayKey
            ? formatStepSourceLabel('adaptive_gait', { isNative: true })
            : prev.stepSourceLabel,
        liveHeartRate: effective.heartRate ?? prev.liveHeartRate,
      }));
    }
  }, []);

  const retryFailedSensor = useCallback(() => {
    if (sensorErrorSource === 'motion') {
      void startAccelerometer();
    } else if (sensorErrorSource === 'gps') {
      startGps();
    } else if (sensorErrorSource === 'ble') {
      void connectHeartRateSensor();
    } else if (sensorErrorSource === 'healthkit') {
      void syncHealthStore();
    }
  }, [
    sensorErrorSource,
    startAccelerometer,
    startGps,
    connectHeartRateSensor,
    syncHealthStore,
  ]);

  const clearSensorNotice = useCallback(() => {
    setSensorNotice(null);
    setSensorErrorSource(null);
  }, []);

  const resetSessionSteps = useCallback(() => {
    stepDetectorRef.current.reset();
    lastReportedLockStateRef.current = 'idle';
    lastReportedPendingRef.current = 0;
    walkStartStepsRef.current = 0;
    walkStartDistKmRef.current = 0;
    lastStepWallTimeRef.current = 0;
    gpsConsecutiveValidRef.current = 0;
    nativePullSeqRef.current += 1;
    nativeAuthDateKeyRef.current = '';
    nativeAuthSourceRef.current = 'none';
    setMetrics((prev) => ({
      ...prev,
      sessionSteps: 0,
      cadenceSpm: 0,
      stepLockState: 'idle',
      pendingCadenceBeats: 0,
      gpsDistanceKm: 0,
      currentWalkDurationSec: 0,
    }));
  }, []);

  useEffect(() => {
    return () => {
      if (nativeGpsStopRef.current) nativeGpsStopRef.current();
      if (nativeAccelStopRef.current) nativeAccelStopRef.current();
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        void wakeLockRef.current.release().catch(() => {});
      }
      if (
        gpsWatchIdRef.current !== null &&
        typeof navigator !== 'undefined' &&
        'geolocation' in navigator
      ) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, []);

  return {
    metrics,
    sensorNotice,
    sensorErrorSource,
    browserNeedsMotionTap: shouldPromptBrowserMotionTap({
      isNative: isNativeMobile(),
      requiresPermissionCall: doesBrowserRequireMotionTap(),
      accelerometerActive: metrics.accelerometerActive,
      grantedInSession: isBrowserMotionGrantedInSession(),
    }),
    enableAccelerometer,
    toggleAccelerometer,
    retryAccelerometer: startAccelerometer,
    toggleGps,
    retryGps: startGps,
    connectHeartRateSensor,
    recordManualSteps,
    syncHealthStore,
    retryFailedSensor,
    clearSensorNotice,
    resetSessionSteps,
  };
}
