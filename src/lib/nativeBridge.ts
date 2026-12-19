import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Motion } from '@capacitor/motion';
import { Health } from '@capgo/capacitor-health';
import { AppCategory } from '../types/telemetry';

const MOTION_PERMISSION_STORAGE_KEY = 'terra_daily_motion_permitted_v1';
let browserMotionGrantedInSession = false;

export function doesBrowserRequireMotionTap(): boolean {
  if (Capacitor.isNativePlatform()) return false;
  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return false;
  const dm = DeviceMotionEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  return typeof dm.requestPermission === 'function';
}

export function isBrowserMotionGrantedInSession(): boolean {
  return browserMotionGrantedInSession;
}

export function markBrowserMotionGrantedInSession(): void {
  browserMotionGrantedInSession = true;
}

export function hasRememberedStepPermission(uid?: string | null): boolean {
  try {
    if (uid && localStorage.getItem(`${MOTION_PERMISSION_STORAGE_KEY}_${uid}`) === '1') {
      return true;
    }
    return localStorage.getItem(MOTION_PERMISSION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setRememberedStepPermission(permitted: boolean, uid?: string | null): void {
  try {
    if (permitted) {
      localStorage.setItem(MOTION_PERMISSION_STORAGE_KEY, '1');
      if (uid) {
        localStorage.setItem(`${MOTION_PERMISSION_STORAGE_KEY}_${uid}`, '1');
      }
    } else {
      localStorage.removeItem(MOTION_PERMISSION_STORAGE_KEY);
      if (uid) {
        localStorage.removeItem(`${MOTION_PERMISSION_STORAGE_KEY}_${uid}`);
      }
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeAppResume(onResume: () => void): () => void {
  let disposed = false;
  const handleVis = () => {
    if (!disposed && document.visibilityState === 'visible') {
      onResume();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVis);
  }

  let capListenerHandles: Array<{ remove: () => Promise<void> }> = [];
  if (Capacitor.isNativePlatform()) {
    void CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!disposed && isActive) {
        onResume();
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        capListenerHandles.push(handle);
      }
    });
    void CapacitorApp.addListener('resume', () => {
      if (!disposed) {
        onResume();
      }
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        capListenerHandles.push(handle);
      }
    });
  }

  return () => {
    disposed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVis);
    }
    for (const h of capListenerHandles) {
      void h.remove();
    }
    capListenerHandles = [];
  };
}

export type PhonePermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface PhonePermissionsReport {
  platform: 'ios' | 'android' | 'web';
  isNative: boolean;
  activityRecognition: PhonePermissionState;
  usageAccess: PhonePermissionState;
  usageAccessSupported: boolean;
  notifications: PhonePermissionState;
  location: PhonePermissionState;
  hardwareStepSensorAvailable: boolean;
}

export interface NativeTrackedAppEntry {
  appId: string;
  packageName: string;
  name: string;
  category: AppCategory;
  screenMinutes: number;
  foregroundDataMb: number;
  backgroundDataMb: number;
  wifiDataMb: number;
  launches: number;
  hourlyMinutes: number[];
  hourlyDataMb: number[];
}

export interface NativeDailyAppDataSyncResult {
  usageAccessGranted: boolean;
  usageAccessSupported: boolean;
  platformNote?: string;
  dateKey?: string;
  totalScreenMinutes: number;
  totalMobileDataMb: number;
  totalWifiDataMb: number;
  hourlyScreenMinutes?: number[];
  hourlyMobileDataMb?: number[];
  apps: NativeTrackedAppEntry[];
}

interface DeviceTelemetryPluginInterface {
  getPermissionStatus(): Promise<{
    platform: 'ios' | 'android';
    activityRecognition: PhonePermissionState;
    usageAccess: PhonePermissionState;
    usageAccessSupported: boolean;
    notifications: PhonePermissionState;
    location: PhonePermissionState;
    hardwareStepSensorAvailable: boolean;
  }>;
  requestActivityPermission(): Promise<{
    granted: boolean;
    status: PhonePermissionState;
    steps?: number;
  }>;
  openUsageAccessSettings(): Promise<{ opened: boolean }>;
  openAppSettings(): Promise<{ opened: boolean }>;
  getDailyStepCounter(): Promise<{
    supported: boolean;
    permissionGranted: boolean;
    steps: number;
    distanceKm?: number;
    source?: string;
  }>;
  getDailyAppAndDataUsage(): Promise<NativeDailyAppDataSyncResult>;
}

const DeviceTelemetry =
  registerPlugin<DeviceTelemetryPluginInterface>('DeviceTelemetry');

export interface NativePlatformSummary {
  isNative: boolean;
  platform: 'ios' | 'android' | 'web';
  capabilities: {
    id: string;
    label: string;
    framework: string;
    configuredInXcode: boolean;
    activeRuntime: boolean;
  }[];
}

export interface NativeHealthSyncResult {
  supported: boolean;
  steps?: number;
  distanceKm?: number;
  caloriesKcal?: number;
  heartRate?: number | null;
  sourceLabel?: string;
  message: string;
}

export function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  return base ? `${base}${path}` : path;
}

export function isNativeMobile(): boolean {
  return Capacitor.isNativePlatform();
}

export function getNativePlatformSummary(): NativePlatformSummary {
  const platform = Capacitor.getPlatform() as 'ios' | 'android' | 'web';
  const isNative = Capacitor.isNativePlatform();

  return {
    isNative,
    platform,
    capabilities: [
      {
        id: 'healthkit',
        label: 'Apple HealthKit & Health Connect',
        framework: 'HealthKit.framework + Android Health Connect',
        configuredInXcode: true,
        activeRuntime: isNative,
      },
      {
        id: 'hardware_steps',
        label: '24/7 Hardware Pedometer',
        framework: 'CMPedometer (iOS) / Sensor.TYPE_STEP_COUNTER (Android)',
        configuredInXcode: true,
        activeRuntime: isNative,
      },
      {
        id: 'usage_stats',
        label: 'OS Screen Time & Mobile Data',
        framework: 'UsageStatsManager + NetworkStatsManager (Android)',
        configuredInXcode: true,
        activeRuntime: platform === 'android' && isNative,
      },
      {
        id: 'notifications',
        label: 'Native Alarms & Push Notifications',
        framework: 'UNUserNotificationCenter + Android Exact Alarms',
        configuredInXcode: true,
        activeRuntime: isNative,
      },
      {
        id: 'corelocation',
        label: 'GPS Stride & Weather Location',
        framework: 'CoreLocation + Android Fine Location',
        configuredInXcode: true,
        activeRuntime:
          isNative || (typeof navigator !== 'undefined' && 'geolocation' in navigator),
      },
    ],
  };
}

export async function getPhonePermissionStatus(): Promise<PhonePermissionsReport> {
  const platform = Capacitor.getPlatform() as 'ios' | 'android' | 'web';
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await DeviceTelemetry.getPermissionStatus();
      return {
        platform: status.platform ?? (platform === 'ios' ? 'ios' : 'android'),
        isNative: true,
        activityRecognition: status.activityRecognition ?? 'prompt',
        usageAccess: status.usageAccess ?? 'unsupported',
        usageAccessSupported: Boolean(status.usageAccessSupported),
        notifications: status.notifications ?? 'prompt',
        location: status.location ?? 'prompt',
        hardwareStepSensorAvailable: Boolean(status.hardwareStepSensorAvailable),
      };
    } catch {
      return {
        platform,
        isNative: true,
        activityRecognition: 'prompt',
        usageAccess: platform === 'android' ? 'prompt' : 'unsupported',
        usageAccessSupported: platform === 'android',
        notifications: 'prompt',
        location: 'prompt',
        hardwareStepSensorAvailable: true,
      };
    }
  }

  let notif: PhonePermissionState = 'unsupported';
  if (typeof Notification !== 'undefined') {
    notif =
      Notification.permission === 'granted'
        ? 'granted'
        : Notification.permission === 'denied'
        ? 'denied'
        : 'prompt';
  }

  let loc: PhonePermissionState =
    typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'prompt'
      : 'unsupported';
  if (
    typeof navigator !== 'undefined' &&
    'permissions' in navigator &&
    typeof navigator.permissions.query === 'function'
  ) {
    try {
      const q = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      loc =
        q.state === 'granted'
          ? 'granted'
          : q.state === 'denied'
          ? 'denied'
          : 'prompt';
    } catch {
      // Ignore browser permission query failures
    }
  }

  const dmSupported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
  let motionState: PhonePermissionState = dmSupported ? 'prompt' : 'unsupported';
  if (dmSupported) {
    const dm = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof dm.requestPermission !== 'function') {
      motionState = 'granted';
    } else if (browserMotionGrantedInSession) {
      motionState = 'granted';
    }
  }

  return {
    platform: 'web',
    isNative: false,
    activityRecognition: motionState,
    usageAccess: 'unsupported',
    usageAccessSupported: false,
    notifications: notif,
    location: loc,
    hardwareStepSensorAvailable: false,
  };
}

export async function requestPhoneMotionPermission(): Promise<{
  granted: boolean;
  status: PhonePermissionState;
  message: string;
}> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await DeviceTelemetry.requestActivityPermission();
      if (res.granted) {
        setRememberedStepPermission(true);
        // Seed hardware step baseline immediately so Android/iOS starts recording steps 24/7 right from onboarding
        void DeviceTelemetry.getDailyStepCounter().catch(() => null);
        // Request HealthKit / Health Connect authorization silently alongside hardware permission
        void Health.isAvailable()
          .then((avail) => {
            if (avail.available) {
              return Health.requestAuthorization({
                read: ['steps', 'distance', 'calories', 'heartRate'],
                write: [],
              });
            }
            return null;
          })
          .catch(() => null);
      }
      return {
        granted: res.granted,
        status: res.status,
        message: res.granted
          ? 'Background hardware step tracking permitted. Steps count 24/7 even when the app is closed.'
          : 'Physical Activity permission was declined. You can enable it anytime in your phone Settings.',
      };
    } catch (err) {
      return {
        granted: false,
        status: 'denied',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to request background activity permission.',
      };
    }
  }

  if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
    return {
      granted: false,
      status: 'unsupported',
      message: 'Motion sensors are unavailable in this browser.',
    };
  }

  const dm = DeviceMotionEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof dm.requestPermission === 'function') {
    try {
      const res = await dm.requestPermission();
      if (res === 'granted') {
        browserMotionGrantedInSession = true;
        setRememberedStepPermission(true);
      }
      return {
        granted: res === 'granted',
        status: res,
        message:
          res === 'granted'
            ? 'Motion sensor permitted for live browser step counting.'
            : 'Motion access was declined in Safari.',
      };
    } catch {
      return {
        granted: false,
        status: 'denied',
        message: 'Motion permission prompt was blocked or cancelled.',
      };
    }
  }

  setRememberedStepPermission(true);
  return {
    granted: true,
    status: 'granted',
    message: 'Browser motion sensor is permanently active while Terra Daily is open.',
  };
}

export async function openPhoneUsageAccessSettings(): Promise<{
  opened: boolean;
  message: string;
}> {
  if (!Capacitor.isNativePlatform()) {
    return {
      opened: false,
      message:
        'Browsers cannot read other apps or SIM mobile data directly. Install the Android app (Usage Access) to capture all apps 24/7 automatically, or import a Screen Time / Digital Wellbeing CSV/JSON export.',
    };
  }
  if (Capacitor.getPlatform() === 'ios') {
    await DeviceTelemetry.openAppSettings().catch(() => ({ opened: false }));
    return {
      opened: true,
      message:
        'iOS restricts third-party apps from reading other apps’ Screen Time & cellular data. Use HealthKit / CoreMotion for 24/7 background steps, and Log or Import Screen Time when needed.',
    };
  }
  try {
    await DeviceTelemetry.openUsageAccessSettings();
    return {
      opened: true,
      message:
        'Android Usage Access opened. Find Terra Daily in the list and toggle "Permit usage access" ON, then return here to sync Screen Time & Mobile Data automatically.',
    };
  } catch (err) {
    return {
      opened: false,
      message:
        err instanceof Error ? err.message : 'Unable to open Usage Access settings.',
    };
  }
}

export async function openPhoneAppSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await DeviceTelemetry.openAppSettings();
    return Boolean(res.opened);
  } catch {
    return false;
  }
}

export async function fetchNativeDailyAppAndDataUsage(): Promise<NativeDailyAppDataSyncResult> {
  if (!Capacitor.isNativePlatform()) {
    return {
      usageAccessGranted: false,
      usageAccessSupported: false,
      platformNote:
        'Web browsers isolate each website and cannot inspect other phone apps’ Screen Time or SIM data. Use the Android build with Usage Access permitted or Log/Import usage.',
      totalScreenMinutes: 0,
      totalMobileDataMb: 0,
      totalWifiDataMb: 0,
      apps: [],
    };
  }
  try {
    return await DeviceTelemetry.getDailyAppAndDataUsage();
  } catch (err) {
    return {
      usageAccessGranted: false,
      usageAccessSupported: Capacitor.getPlatform() === 'android',
      platformNote:
        err instanceof Error ? err.message : 'Unable to query native device usage stats.',
      totalScreenMinutes: 0,
      totalMobileDataMb: 0,
      totalWifiDataMb: 0,
      apps: [],
    };
  }
}

export async function triggerNativeHaptic(
  kind: 'light' | 'success' | 'warning' = 'light'
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (kind === 'success') {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (kind === 'warning') {
      await Haptics.notification({ type: NotificationType.Warning });
    } else {
      await Haptics.impact({ style: ImpactStyle.Light });
    }
  } catch {
    // Ignore when haptics are unavailable
  }
}

export async function requestNativeNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await LocalNotifications.requestPermissions();
    return res.display === 'granted';
  } catch {
    return false;
  }
}

export async function sendNativeNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== 'granted') return false;
    }
    const id = Math.floor(Date.now() % 2_000_000_000);
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title,
          body,
          schedule: { at: new Date(Date.now() + 250) },
          sound: 'default',
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

function stableTaskNotifId(taskId: string): number {
  let hash = 0;
  for (let i = 0; i < taskId.length; i += 1) {
    hash = (hash * 31 + taskId.charCodeAt(i)) & 0x7fffffff;
  }
  return Math.max(1000, hash);
}

export async function scheduleNativeTaskAlarm(
  taskId: string,
  title: string,
  timeHHMM: string,
  notes: string
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const [hh, mm] = timeHHMM.split(':').map((v) => Number(v));
    if (Number.isNaN(hh) || Number.isNaN(mm)) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    if (target.getTime() <= Date.now()) {
      return;
    }

    const id = stableTaskNotifId(taskId);
    await LocalNotifications.cancel({ notifications: [{ id }] }).catch(() => {});
    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title: `Terra Daily Alarm · ${timeHHMM}`,
          body: notes ? `${title} — ${notes}` : title,
          schedule: { at: target, allowWhileIdle: true },
          sound: 'default',
        },
      ],
    });
  } catch {
    // Fallback to in-app foreground chime
  }
}

export async function cancelNativeTaskAlarm(taskId: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: stableTaskNotifId(taskId) }],
    });
  } catch {
    // Ignore
  }
}

export async function fetchNativeBackgroundSteps(): Promise<NativeHealthSyncResult> {
  if (!Capacitor.isNativePlatform()) {
    return {
      supported: false,
      message: 'Web browser mode — hardware background pedometer requires the installed mobile app.',
    };
  }

  let hwSteps = 0;
  let hwDistKm = 0;
  let hwSource = '';

  try {
    const pedo = await DeviceTelemetry.getDailyStepCounter();
    if (pedo.supported && pedo.permissionGranted && pedo.steps > 0) {
      hwSteps = Math.round(pedo.steps);
      hwDistKm = pedo.distanceKm ?? Math.round(hwSteps * 0.00076 * 100) / 100;
      hwSource =
        Capacitor.getPlatform() === 'ios'
          ? 'CoreMotion CMPedometer'
          : 'Hardware Step Counter';
    }
  } catch {
    // Fallback to HealthKit / Health Connect below
  }

  const healthRes = await syncNativeHealthData(false);
  const storeSteps = healthRes.supported ? (healthRes.steps ?? 0) : 0;
  const bestSteps = Math.max(hwSteps, storeSteps);
  const bestDist = Math.max(hwDistKm, healthRes.distanceKm ?? 0);
  const sourceLabel =
    storeSteps >= hwSteps && storeSteps > 0
      ? healthRes.sourceLabel ??
        (Capacitor.getPlatform() === 'ios' ? 'Apple HealthKit' : 'Health Connect')
      : hwSource ||
        (Capacitor.getPlatform() === 'ios' ? 'CoreMotion CMPedometer' : 'Hardware Step Counter');

  if (bestSteps > 0 || healthRes.heartRate) {
    return {
      supported: true,
      steps: bestSteps,
      distanceKm: bestDist > 0 ? bestDist : Math.round(bestSteps * 0.00076 * 100) / 100,
      caloriesKcal:
        healthRes.caloriesKcal && healthRes.caloriesKcal > 0
          ? healthRes.caloriesKcal
          : Math.round(bestSteps * 0.042),
      heartRate: healthRes.heartRate ?? null,
      sourceLabel,
      message: `Synced ${bestSteps.toLocaleString()} background steps via ${sourceLabel}.`,
    };
  }

  return {
    supported: true,
    steps: 0,
    sourceLabel,
    message:
      healthRes.message ||
      'Background step sensor is ready. Grant Physical Activity / Health access to pull 24/7 steps.',
  };
}

export async function syncNativeHealthData(
  promptAuthorization = true
): Promise<NativeHealthSyncResult> {
  if (!Capacitor.isNativePlatform()) {
    return {
      supported: false,
      message:
        'Running in web mode. Inside the Capacitor iOS (Xcode) or Android build, this syncs 24/7 background steps, distance, calories, and heart rate directly from Apple HealthKit, CoreMotion CMPedometer, Android Health Connect, or Hardware Step Counter.',
    };
  }

  try {
    const avail = await Health.isAvailable();
    if (!avail.available) {
      // Fallback to direct hardware pedometer if Health Connect isn't installed on Android
      const pedo = await DeviceTelemetry.getDailyStepCounter().catch(() => null);
      if (pedo?.supported && pedo.permissionGranted) {
        return {
          supported: true,
          steps: Math.round(pedo.steps),
          distanceKm:
            pedo.distanceKm ?? Math.round(pedo.steps * 0.00076 * 100) / 100,
          caloriesKcal: Math.round(pedo.steps * 0.042),
          sourceLabel:
            Capacitor.getPlatform() === 'ios'
              ? 'CoreMotion CMPedometer'
              : 'Hardware Step Counter',
          message: `Synced ${Math.round(
            pedo.steps
          ).toLocaleString()} steps from device hardware pedometer.`,
        };
      }
      return {
        supported: false,
        message: avail.reason || 'Native health store is unavailable on this device.',
      };
    }

    if (promptAuthorization) {
      await Health.requestAuthorization({
        read: ['steps', 'distance', 'calories', 'heartRate'],
        write: [],
      });
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const startDate = startOfDay.toISOString();
    const endDate = new Date().toISOString();

    const [stepsAgg, distAgg, calAgg, hrSamples] = await Promise.all([
      Health.queryAggregated({
        dataType: 'steps',
        startDate,
        endDate,
        bucket: 'day',
        aggregation: 'sum',
      }).catch(() => ({ samples: [] })),
      Health.queryAggregated({
        dataType: 'distance',
        startDate,
        endDate,
        bucket: 'day',
        aggregation: 'sum',
      }).catch(() => ({ samples: [] })),
      Health.queryAggregated({
        dataType: 'calories',
        startDate,
        endDate,
        bucket: 'day',
        aggregation: 'sum',
      }).catch(() => ({ samples: [] })),
      Health.readSamples({
        dataType: 'heartRate',
        startDate,
        endDate,
        limit: 1,
        ascending: false,
      }).catch(() => ({ samples: [] })),
    ]);

    const steps = Math.round(stepsAgg.samples[0]?.value ?? 0);
    const distanceMeters = distAgg.samples[0]?.value ?? 0;
    const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;
    const caloriesKcal = Math.round(calAgg.samples[0]?.value ?? 0);
    const heartRate = hrSamples.samples[0]?.value
      ? Math.round(hrSamples.samples[0].value)
      : null;

    const label =
      Capacitor.getPlatform() === 'ios' ? 'Apple HealthKit' : 'Health Connect';

    return {
      supported: true,
      steps,
      distanceKm,
      caloriesKcal,
      heartRate,
      sourceLabel: label,
      message: `Synced from ${label}: ${steps.toLocaleString()} steps today.`,
    };
  } catch (err) {
    return {
      supported: true,
      message:
        err instanceof Error
          ? err.message
          : 'Unable to complete native health sync.',
    };
  }
}

export interface NativeAccelSample {
  withGravity?: { x: number; y: number; z: number } | null;
  linear?: { x: number; y: number; z: number } | null;
  rotationRate?: { alpha: number; beta: number; gamma: number } | null;
}

export async function startNativeAccelWatcher(
  onSample: (sample: NativeAccelSample) => void
): Promise<(() => void) | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const handle = await Motion.addListener('accel', (event) => {
      const wg = event.accelerationIncludingGravity;
      const lin = event.acceleration;
      const rot = event.rotationRate;
      if (wg || lin) {
        onSample({
          withGravity: wg
            ? { x: wg.x ?? 0, y: wg.y ?? 0, z: wg.z ?? 0 }
            : null,
          linear: lin
            ? { x: lin.x ?? 0, y: lin.y ?? 0, z: lin.z ?? 0 }
            : null,
          rotationRate: rot
            ? {
                alpha: rot.alpha ?? 0,
                beta: rot.beta ?? 0,
                gamma: rot.gamma ?? 0,
              }
            : null,
        });
      }
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return null;
  }
}

export async function startNativeGpsWatcher(
  onPosition: (lat: number, lon: number, speedMps: number | null) => void,
  onError: (msg: string) => void
): Promise<(() => void) | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    await Geolocation.requestPermissions();
    const watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 },
      (pos, err) => {
        if (err) {
          onError(err.message);
          return;
        }
        if (pos) {
          onPosition(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.speed
          );
        }
      }
    );
    return () => {
      void Geolocation.clearWatch({ id: watchId });
    };
  } catch (err) {
    onError(err instanceof Error ? err.message : 'Native GPS unavailable.');
    return null;
  }
}
