import {
  AppCategory,
  AppDailyUsage,
  CalorieLog,
  DailySnapshot,
  PlannerTask,
  TrackedAppConfig,
  UserSettings,
  WaterLog,
  WellnessProfile,
} from '../types/telemetry';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  uid: 'local-device',
  dailyStepGoal: 10000,
  dailyWaterGoalMl: 2500,
  dailyScreenLimitMin: 270, // 4h 30m
  dailyDataCapMb: 2048, // 2 GB
  theme: 'light',
  deviceName: 'My Phone',
  nickname: '',
  phoneNumber: '',
  sensorAutoSync: true,
  birthday: '',
  bio: '',
  avatarColor: '#10B981',
  socialInstagram: '',
  socialX: '',
  socialStrava: '',
  socialWebsite: '',
  dailyAffirmation: '',
  dailyAffirmationDateKey: '',
  affirmationWidgetAllowed: false,
  lockScreenAffirmationAllowed: false,
  sageChatAutoCloseMin: 15,
  sageChatClosedAtMs: 0,
  avatarPhotoDataUrl: '',
  onboardingCompleted: false,
  onboardingGoals: [],
  calorieGoalMode: '',
  healthCheckInFrequency: '',
};

export const DEFAULT_WELLNESS_PROFILE: WellnessProfile = {
  profileId: 'default',
  ownerId: 'local-device',
  weightKg: 0,
  heightCm: 0,
  waistCm: 0,
  hipCm: 0,
  age: 0,
  sex: 'male',
  weatherCity: 'London, United Kingdom',
  weatherLat: 51.5072,
  weatherLon: -0.1276,
};

export function createInitialPlannerTasks(
  _dateKey: string,
  _ownerId = 'local-device'
): PlannerTask[] {
  return [];
}

export function createInitialCalorieLogs(
  _dateKey: string,
  _ownerId = 'local-device'
): CalorieLog[] {
  return [];
}

export function createInitialWaterLogs(
  _dateKey: string,
  _ownerId = 'local-device'
): WaterLog[] {
  return [];
}

export interface SeedAppTemplate {
  appId: string;
  name: string;
  packageName: string;
  category: AppCategory;
  dailyTimeLimitMin: number;
  dailyDataCapMb: number;
  accentColor: string;
}

const APP_TEMPLATES: SeedAppTemplate[] = [
  {
    appId: 'youtube',
    name: 'YouTube',
    packageName: 'com.google.android.youtube',
    category: 'Streaming',
    dailyTimeLimitMin: 60,
    dailyDataCapMb: 600,
    accentColor: '#EF4444',
  },
  {
    appId: 'instagram',
    name: 'Instagram',
    packageName: 'com.instagram.android',
    category: 'Social',
    dailyTimeLimitMin: 45,
    dailyDataCapMb: 400,
    accentColor: '#EC4899',
  },
  {
    appId: 'whatsapp',
    name: 'WhatsApp',
    packageName: 'com.whatsapp',
    category: 'Messaging',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 250,
    accentColor: '#10B981',
  },
  {
    appId: 'spotify',
    name: 'Spotify',
    packageName: 'com.spotify.music',
    category: 'Streaming',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 300,
    accentColor: '#22C55E',
  },
  {
    appId: 'chrome',
    name: 'Chrome',
    packageName: 'com.android.chrome',
    category: 'Productivity',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 350,
    accentColor: '#38BDF8',
  },
  {
    appId: 'google_maps',
    name: 'Google Maps',
    packageName: 'com.google.android.apps.maps',
    category: 'Navigation',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 200,
    accentColor: '#F59E0B',
  },
  {
    appId: 'slack',
    name: 'Slack',
    packageName: 'com.Slack',
    category: 'Productivity',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 150,
    accentColor: '#8B5CF6',
  },
  {
    appId: 'strava',
    name: 'Strava',
    packageName: 'com.strava',
    category: 'Fitness',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 100,
    accentColor: '#F97316',
  },
  {
    appId: 'tiktok',
    name: 'TikTok',
    packageName: 'com.zhiliaoapp.musically',
    category: 'Social',
    dailyTimeLimitMin: 30,
    dailyDataCapMb: 350,
    accentColor: '#06B6D4',
  },
  {
    appId: 'notion',
    name: 'Notion',
    packageName: 'notion.id',
    category: 'Productivity',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 100,
    accentColor: '#94A3B8',
  },
  {
    appId: 'gmail',
    name: 'Gmail',
    packageName: 'com.google.android.gm',
    category: 'Messaging',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 100,
    accentColor: '#F43F5E',
  },
  {
    appId: 'brawl_stars',
    name: 'Brawl Stars',
    packageName: 'com.supercell.brawlstars',
    category: 'Gaming',
    dailyTimeLimitMin: 30,
    dailyDataCapMb: 150,
    accentColor: '#EAB308',
  },
  {
    appId: 'x_social',
    name: 'X',
    packageName: 'com.twitter.android',
    category: 'Social',
    dailyTimeLimitMin: 25,
    dailyDataCapMb: 200,
    accentColor: '#64748B',
  },
  {
    appId: 'system_sync',
    name: 'System & Cloud Sync',
    packageName: 'com.android.providers',
    category: 'Utilities',
    dailyTimeLimitMin: 0,
    dailyDataCapMb: 0,
    accentColor: '#475569',
  },
];

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getIsoWeekKey(date = new Date()): string {
  const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getLast7DateKeys(referenceDate = new Date()): string[] {
  const keys: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(referenceDate);
    d.setDate(referenceDate.getDate() - offset);
    keys.push(formatDateKey(d));
  }
  return keys;
}

export function recalculateSnapshotFromApps(
  baseSnapshot: DailySnapshot,
  apps: AppDailyUsage[]
): DailySnapshot {
  const hourlyScreenMinutes = new Array<number>(24).fill(0);
  const hourlyMobileDataMb = new Array<number>(24).fill(0);
  let totalScreenMinutes = 0;
  let totalMobileDataMb = 0;
  let totalWifiDataMb = 0;

  for (const app of apps) {
    totalScreenMinutes += app.screenMinutes;
    totalMobileDataMb += app.foregroundDataMb + app.backgroundDataMb;
    totalWifiDataMb += app.wifiDataMb;
    for (let h = 0; h < 24; h += 1) {
      hourlyScreenMinutes[h] += app.hourlyMinutes[h] ?? 0;
      hourlyMobileDataMb[h] += app.hourlyDataMb[h] ?? 0;
    }
  }

  return {
    ...baseSnapshot,
    totalScreenMinutes: Math.min(1440, Math.round(totalScreenMinutes)),
    totalMobileDataMb: Math.round(totalMobileDataMb * 10) / 10,
    totalWifiDataMb: Math.round(totalWifiDataMb * 10) / 10,
    hourlyScreenMinutes: hourlyScreenMinutes.map((v) => Math.round(v)),
    hourlyMobileDataMb: hourlyMobileDataMb.map((v) => Math.round(v * 10) / 10),
  };
}

export function generateSeedDataset(ownerId = 'local-device'): {
  trackedApps: TrackedAppConfig[];
  snapshots: Record<string, DailySnapshot>;
  appUsagesByDate: Record<string, AppDailyUsage[]>;
} {
  const dateKeys = getLast7DateKeys(new Date());
  const trackedApps: TrackedAppConfig[] = APP_TEMPLATES.map((tpl) => ({
    appId: tpl.appId,
    ownerId,
    name: tpl.name,
    packageName: tpl.packageName,
    category: tpl.category,
    dailyTimeLimitMin: tpl.dailyTimeLimitMin,
    dailyDataCapMb: tpl.dailyDataCapMb,
    accentColor: tpl.accentColor,
  }));

  const snapshots: Record<string, DailySnapshot> = {};
  const appUsagesByDate: Record<string, AppDailyUsage[]> = {};

  dateKeys.forEach((dateKey) => {
    snapshots[dateKey] = {
      dateKey,
      ownerId,
      totalSteps: 0,
      distanceKm: 0,
      activeMinutes: 0,
      caloriesKcal: 0,
      avgHeartRate: 0,
      restingHeartRate: 0,
      totalScreenMinutes: 0,
      totalMobileDataMb: 0,
      totalWifiDataMb: 0,
      hourlySteps: new Array<number>(24).fill(0),
      hourlyScreenMinutes: new Array<number>(24).fill(0),
      hourlyMobileDataMb: new Array<number>(24).fill(0),
    };
    appUsagesByDate[dateKey] = [];
  });

  return { trackedApps, snapshots, appUsagesByDate };
}
