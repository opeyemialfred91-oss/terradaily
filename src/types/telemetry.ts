import { FluidCategoryId } from '../lib/fluidClassification';
import type {
  LongitudinalLifestyleSummary,
  TrendConfidence,
} from '../lib/longitudinalProfile';

export type AppCategory =
  | 'Social'
  | 'Productivity'
  | 'Streaming'
  | 'Messaging'
  | 'Navigation'
  | 'Fitness'
  | 'Gaming'
  | 'Utilities';

export type ThemeMode = 'dark' | 'light';

export type NavTab =
  | 'home'
  | 'sage'
  | 'apps'
  | 'health'
  | 'maps'
  | 'planner'
  | 'weather'
  | 'friends'
  | 'weekly'
  | 'permissions'
  | 'sync'
  | 'settings'
  | 'guide';

export type OnboardingGoalId =
  | 'calories'
  | 'checkup'
  | 'maps'
  | 'weather'
  | 'steps'
  | 'apps';

export type HealthCheckInFrequency =
  | ''
  | 'hourly'
  | 'daily'
  | 'weekly'
  | 'monthly_yearly';

export type CalorieGoalMode = '' | 'maintain' | 'reduce' | 'increase';

export interface UserSettings {
  uid: string;
  dailyStepGoal: number;
  dailyWaterGoalMl: number;
  dailyScreenLimitMin: number;
  dailyDataCapMb: number;
  theme: ThemeMode;
  deviceName: string;
  nickname: string;
  phoneNumber: string;
  sensorAutoSync: boolean;
  birthday: string;
  bio: string;
  avatarColor: string;
  socialInstagram: string;
  socialX: string;
  socialStrava: string;
  socialWebsite: string;
  dailyAffirmation: string;
  dailyAffirmationDateKey: string;
  affirmationWidgetAllowed: boolean;
  lockScreenAffirmationAllowed: boolean;
  sageChatAutoCloseMin?: number;
  sageChatClosedAtMs?: number;
  avatarPhotoDataUrl?: string;
  onboardingCompleted?: boolean;
  onboardingGoals?: string[];
  calorieGoalMode?: CalorieGoalMode;
  healthCheckInFrequency?: HealthCheckInFrequency;
}

export interface SavedAccountSummary {
  uid: string;
  email: string;
  displayName: string;
  nickname: string;
  providerId: string;
  avatarColor: string;
  lastUsedAt: string;
}

export interface TrackedAppConfig {
  appId: string;
  ownerId: string;
  name: string;
  packageName: string;
  category: AppCategory;
  dailyTimeLimitMin: number;
  dailyDataCapMb: number;
  accentColor: string;
}

export interface AppDailyUsage {
  appId: string;
  dateKey: string;
  ownerId: string;
  name: string;
  category: AppCategory;
  screenMinutes: number;
  foregroundDataMb: number;
  backgroundDataMb: number;
  wifiDataMb: number;
  launches: number;
  hourlyMinutes: number[]; // length 24
  hourlyDataMb: number[]; // length 24
}

export interface DailySnapshot {
  dateKey: string;
  ownerId: string;
  totalSteps: number;
  distanceKm: number;
  activeMinutes: number;
  caloriesKcal: number;
  avgHeartRate: number;
  restingHeartRate: number;
  totalScreenMinutes: number;
  totalMobileDataMb: number;
  totalWifiDataMb: number;
  hourlySteps: number[]; // length 24
  hourlyScreenMinutes: number[]; // length 24
  hourlyMobileDataMb: number[]; // length 24
}

export interface WellnessProfile {
  profileId: string;
  ownerId: string;
  weightKg: number;
  heightCm: number;
  waistCm: number;
  hipCm: number;
  age: number;
  sex: 'male' | 'female' | 'non-binary';
  weatherCity: string;
  weatherLat: number;
  weatherLon: number;
  lockedWeatherCity?: string;
  lockedWeatherLat?: number;
  lockedWeatherLon?: number;
  weatherLocationLocked?: boolean;
}

export interface PlannerTask {
  taskId: string;
  ownerId: string;
  dateKey: string;
  title: string;
  timeHHMM: string;
  notes: string;
  alarmEnabled: boolean;
  completed: boolean;
}

export type LongTermGoalPeriod = 'month' | 'year';
export type LongTermGoalCategory =
  | 'Fitness'
  | 'Nutrition'
  | 'Screen Balance'
  | 'Weight & Body'
  | 'Habit';
export type LongTermGoalStatus = 'on_track' | 'struggling' | 'completed';

export interface LongTermGoal {
  goalId: string;
  ownerId: string;
  periodType: LongTermGoalPeriod;
  periodKey: string; // YYYY-MM or YYYY
  title: string;
  category: LongTermGoalCategory;
  targetDescription: string;
  progressPct: number; // 0..100
  status: LongTermGoalStatus;
  lastRemindedWeek: string; // e.g. 2026-W49 or ''
  notes: string;
}

export type CalorieCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Workout';

export type MealTimeSource =
  | 'user_reported'
  | 'logged_at'
  | 'estimated_slot';

export type NutritionSource =
  | 'user_entered'
  | 'label_reported'
  | 'ai_estimated'
  | 'quick_preset';

export type NutritionConfidence = 'low' | 'medium' | 'high';

export type MacroFieldKey =
  | 'proteinG'
  | 'carbsG'
  | 'fatG'
  | 'fiberG'
  | 'sugarG'
  | 'sodiumMg';

export interface MacroNutrients {
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  sugarG?: number;
  sodiumMg?: number;
}

export type MacroNutrientSources = Partial<Record<MacroFieldKey, NutritionSource>>;

export interface CalorieLog {
  logId: string;
  ownerId: string;
  dateKey: string;
  label: string;
  entryType: 'intake' | 'burn';
  calories: number;
  category: CalorieCategory;
  portion?: string;
  notes?: string;
  timeHHMM?: string;
  timeSource?: MealTimeSource;
  nutritionSource?: NutritionSource;
  nutritionConfidence?: NutritionConfidence;
  ingredients?: string[];
  macros?: MacroNutrients;
  macroSources?: MacroNutrientSources;
  foodGroupTags?: string[];
}

export type MealGoalMode = 'maintain' | 'reduce' | 'increase';

export type MealTimetableSlot = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';

export interface MealTimetableEntry {
  entryId: string;
  ownerId: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  mealSlot: MealTimetableSlot;
  timeHHMM: string; // HH:MM 24-hour clock
  title: string;
  estimatedCalories: number; // 0..5000
  portion: string; // 0..80 chars
  notes: string; // 0..240 chars
  goalMode: MealGoalMode;
  reminderEnabled: boolean;
}

export type KidneyStage =
  | ''
  | 'normal'
  | 'ckd_stage_1_2'
  | 'ckd_stage_3a'
  | 'ckd_stage_3b'
  | 'ckd_stage_4_5';

export type LiverStatus = '' | 'normal' | 'mild_impairment' | 'moderate_or_severe';

export type GlycemicStatus = '' | 'normal' | 'prediabetes' | 'diabetes';

export interface MedicalRecord {
  recordId: string;
  ownerId: string;
  egfrMlMin: number; // 0 = not set, or 5..180 mL/min/1.73m²
  kidneyStage: KidneyStage;
  liverStatus: LiverStatus;
  glycemicStatus: GlycemicStatus;
  hba1cPct: number; // 0 = not set, or 3.5..18%
  fluidRestrictionMl: number; // 0 = none prescribed, or 500..4000 ml/day
  heartConditionFluidCaution: boolean;
  conditionsSummary: string;
  medicationsSummary: string;
  clinicalNotes: string;
  lastLabDate: string; // '' or YYYY-MM-DD
}

export type SleepSource =
  | 'manual'
  | 'health_connect'
  | 'healthkit'
  | 'apple_health_import';

export type SleepDurationSource =
  | 'estimated_from_bed_wake'
  | 'user_reported'
  | 'wearable_measured'
  | 'imported_measured';

export interface SleepStages {
  remMin?: number;
  deepMin?: number;
  lightMin?: number;
  awakeMin?: number;
}

export interface SleepLog {
  sleepId: string;
  ownerId: string;
  dateKey: string; // Wake-up date for overnight sleep; nap date for naps
  bedtimeHHMM: string;
  wakeTimeHHMM: string;
  durationMinutes: number; // Estimated or recorded actual sleep
  timeInBedMinutes: number; // Elapsed bedtime-to-wake interval
  durationSource: SleepDurationSource;
  stages?: SleepStages;
  qualityRating?: number; // 1..5 integer
  awakeningsCount?: number; // 0..50 integer
  isNap?: boolean;
  source: SleepSource;
  notes?: string;
}

export interface WaterLog {
  logId: string;
  ownerId: string;
  dateKey: string;
  amountMl: number;
  drinkLabel: string;
  fluidCategory?: FluidCategoryId;
  alcoholAbvPct?: number;
  caffeineMg?: number;
  sugarGPer100Ml?: number;
  hydrationFactorOverride?: number;
  intakeDetailsSummary?: string;
  timeHHMM: string;
  notes: string;
}

export interface MeasurementLog {
  logId: string;
  ownerId: string;
  dateKey: string;
  weightKg: number;
  heightCm: number;
  waistCm: number;
  hipCm: number;
  bmi: number;
  whr: number;
  notes: string;
}

export interface WeatherForecast {
  city: string;
  temperatureC: number;
  apparentTempC: number;
  weatherCode: number;
  conditionLabel: string;
  precipitationMm: number;
  precipProbabilityPct: number;
  windSpeedKmh: number;
  uvIndex: number;
  needsUmbrella: boolean;
  adviceTitle: string;
  adviceMessage: string;
  fetchedAt: string;
}

export interface AppNotificationItem {
  id: string;
  kind: 'alarm' | 'rest' | 'weather' | 'health' | 'goal';
  title: string;
  message: string;
  timestamp: string;
  taskId?: string;
  isProactiveHealthAlert?: boolean;
  sourceFlags?: string[];
  sourceDateKey?: string;
  autoDismissAtMs?: number;
}

export interface HealthAdvisorTelemetry {
  preferredName: string;
  dateKey: string;
  bmi: number;
  bmiCategory: string;
  whr: number;
  whrRisk: string;
  bmrKcal: number;
  weightKg: number;
  heightCm: number;
  waistCm: number;
  hipCm: number;
  age: number;
  sex: 'male' | 'female' | 'non-binary';
  caloriesTaken: number;
  stepCaloriesBurnt: number;
  workoutCaloriesBurnt: number;
  totalCaloriesBurnt: number;
  netCalories: number;
  calorieGoalMode?: CalorieGoalMode;
  totalSteps: number;
  dailyStepGoal: number;
  waterIntakeMl?: number;
  dailyWaterGoalMl?: number;
  hydrationBreakdown?: {
    totalRawL: number;
    netEffectiveHydrationL: number;
    estimatedFluidSugarG: number;
    totalAlcoholGrams: number;
    totalCaffeineMg: number;
    homeostasisStatus: 'optimal' | 'watch' | 'risk';
    homeostasisLabel: string;
    homeostasisSummary: string;
    longestDryGapMin: number;
    fluidLogs: {
      timeHHMM: string;
      drinkLabel: string;
      fluidCategory: FluidCategoryId;
      fluidClassTitle: string;
      amountMl: number;
      effectiveHydrationMl: number;
      estimatedSugarG: number;
      alcoholAbvPct?: number;
      caffeineMg?: number;
      intakeDetailsSummary?: string;
      bloodFluidEffect: string;
      bloodSugarEffect: string;
      notes: string;
    }[];
  };
  activeMinutes: number;
  distanceKm: number;
  avgHeartRate: number;
  restingHeartRate: number;
  liveHeartRate: number | null;
  totalScreenMinutes: number;
  dailyScreenLimitMin: number;
  continuousScreenMinutes: number;
  totalMobileDataMb: number;
  dailyDataCapMb: number;
  weeklyAvgSteps: number;
  weeklyAvgScreenMin: number;
  topApps: {
    name: string;
    category: string;
    screenMinutes: number;
    mobileDataMb: number;
  }[];
  flaggedMetrics: string[];
  userBio?: string;
  birthday?: string;
  weatherCity?: string;
  weatherSummary?: string;
  sleepSummary?: {
    selectedDate: {
      overnightMin: number;
      overnightSessions: number;
      napMin: number;
      napCount: number;
      totalSleepMin: number;
      totalTimeInBedMin: number;
      efficiencyPct: number | null;
      avgQuality: number | null;
      sessions: {
        bedtimeHHMM: string;
        wakeTimeHHMM: string;
        durationMinutes: number;
        timeInBedMinutes: number;
        durationSource: SleepDurationSource;
        source: SleepSource;
        isNap: boolean;
        qualityRating?: number;
        awakeningsCount?: number;
        stages?: SleepStages;
      }[];
    };
    recentOvernight: {
      d7AvgDurationMin: number | null;
      d7OvernightDays: number;
      d7OvernightSessions: number;
      d7AvgEfficiencyPct: number | null;
      d7AvgBedtimeHHMM: string | null;
      d7BedtimeStdMin: number | null;
      d7NapCount: number;
      d7TotalNapMin: number;
      d7Confidence: TrendConfidence;
      d30AvgDurationMin: number | null;
      d30OvernightDays: number;
    };
    sleepDataAvailable: boolean;
  };
  mealLogs?: {
    label: string;
    portion: string;
    category: string;
    calories: number;
    notes: string;
    timeHHMM?: string;
    timeSource?: MealTimeSource;
    nutritionSource?: NutritionSource;
    nutritionConfidence?: NutritionConfidence;
    ingredients?: string[];
    macros?: MacroNutrients;
    macroSources?: MacroNutrientSources;
    foodGroupTags?: string[];
  }[];
  workoutLogs?: {
    label: string;
    calories: number;
    notes: string;
  }[];
  recentCalorieHistory?: {
    dateKey: string;
    caloriesTaken: number;
    workoutCaloriesBurnt: number;
    mealCount: number;
  }[];
  plannerTasks?: {
    title: string;
    timeHHMM: string;
    notes: string;
    completed: boolean;
    alarmEnabled: boolean;
  }[];
  longTermGoals?: {
    periodType: 'month' | 'year';
    periodKey: string;
    title: string;
    category: string;
    targetDescription: string;
    progressPct: number;
    status: string;
    notes: string;
  }[];
  recentDailySnapshots?: {
    dateKey: string;
    totalSteps: number;
    avgHeartRate: number;
    restingHeartRate: number;
    totalScreenMinutes: number;
  }[];
  previousAdvice?: {
    dateKey: string;
    overallStatus: string;
    headline: string;
    doMore: string[];
    doLess: string[];
  } | null;
  walkingSpeedKmh?: number;
  lastWalkSummary?: WalkSummary | null;
  measurementHistory?: {
    dateKey: string;
    weightKg: number;
    bmi: number;
    whr: number;
    notes: string;
  }[];
  dailyAffirmation?: string;
  widgetAccess?: {
    homeWidgetAllowed: boolean;
    lockScreenAllowed: boolean;
  };
  sensorStatus?: {
    accelerometerActive: boolean;
    gpsActive: boolean;
    bleConnected: boolean;
    lastSensorNotice: string | null;
  };
  cloudSyncState?: {
    signedIn: boolean;
    verified: boolean;
    syncing: boolean;
    lastSyncedAt: string | null;
    error: string | null;
  };
  clientLocalTime?: string;
  silentMealTimingNotes?: string[];
  longitudinalSummary?: LongitudinalLifestyleSummary;
  medicalContext?: {
    egfrMlMin: number;
    effectiveEgfrMlMin: number;
    kidneyStage: KidneyStage;
    liverStatus: LiverStatus;
    glycemicStatus: GlycemicStatus;
    hba1cPct: number;
    fluidRestrictionMl: number;
    heartConditionFluidCaution: boolean;
    renalClearanceFactor: number;
    alcoholClearanceFactor: number;
    caffeineClearanceFactor: number;
    sugarLoadMultiplier: number;
    conditionsSummary: string;
    medicationsSummary: string;
    clinicalNotes: string;
    lastLabDate: string;
  };
}

export interface HealthAdvisorFlag {
  metric: string;
  observation: string;
  severity: 'info' | 'warning' | 'urgent';
}

export interface HealthAdvisorAnalysis {
  overallStatus: 'optimal' | 'attention' | 'flagged';
  headline: string;
  summary: string;
  detectedFlags: HealthAdvisorFlag[];
  doMore: string[];
  doLess: string[];
  symptomFollowUpQuestions: string[];
  professionalReminder: string;
}

export interface SavedSageReport {
  reportId: string;
  dateKey: string;
  analysis: HealthAdvisorAnalysis;
}

export type SageActionKind =
  | 'navigate_tab'
  | 'run_health_checkup'
  | 'log_water'
  | 'log_meal_or_workout'
  | 'add_planner_task'
  | 'add_long_term_goal'
  | 'open_permission_or_sensor';

export interface SageProposedAction {
  id: string;
  kind: SageActionKind;
  buttonLabel: string;
  description?: string;
  tab?: NavTab;
  focusId?: string;
  amountMl?: number;
  drinkLabel?: string;
  entryType?: 'intake' | 'burn';
  label?: string;
  portion?: string;
  category?: CalorieCategory | LongTermGoalCategory;
  calories?: number;
  title?: string;
  timeHHMM?: string;
  alarmEnabled?: boolean;
  notes?: string;
  periodType?: LongTermGoalPeriod;
  targetDescription?: string;
  sensorTarget?:
    | 'step_counter'
    | 'gps_walk'
    | 'ble_heart_rate'
    | 'usage_access'
    | 'notifications'
    | 'location_weather';
}

export interface SageGroundingSource {
  title: string;
  uri: string;
}

export interface SageChatAttachment {
  mimeType: string;
  dataBase64: string;
  name?: string;
}

export interface AdvisorChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  dateKey?: string;
  createdAtMs?: number;
  agentLabel?: string;
  sources?: SageGroundingSource[];
  proposedActions?: SageProposedAction[];
  attachmentLabel?: string;
}

export interface SavedSageChatSession {
  sessionId: string;
  dateKey: string;
  startedAtMs: number;
  endedAtMs: number;
  startTimeLabel: string;
  endTimeLabel: string;
  preview: string;
  messages: AdvisorChatMessage[];
}

export interface WalkSummary {
  distanceKm: number;
  avgSpeedKmh: number;
  paceMinPerKm: number | null;
  durationSec: number;
  steps: number;
  endedAtLabel: string;
}

export interface SensorLiveMetrics {
  accelerometerSupported: boolean;
  accelerometerActive: boolean;
  permissionState: 'idle' | 'granted' | 'denied' | 'unsupported';
  accelMagnitude: number;
  sessionSteps: number;
  cadenceSpm: number;
  stepLockState?: 'idle' | 'confirming' | 'walking' | 'flip_rejected';
  pendingCadenceBeats?: number;
  motionSignalLive?: boolean;
  wakeLockActive?: boolean;
  stepSourceLabel?: string;
  gpsActive: boolean;
  gpsAcquiring: boolean;
  gpsSupported: boolean;
  gpsDistanceKm: number;
  gpsSpeedKmh: number;
  gpsLat?: number | null;
  gpsLon?: number | null;
  gpsHeadingDeg?: number | null;
  gpsAccuracyM?: number | null;
  gpsUpdatedAtMs?: number | null;
  currentWalkDurationSec: number;
  lastWalkSummary: WalkSummary | null;
  bleSupported: boolean;
  bleConnected: boolean;
  bleDeviceName: string | null;
  liveHeartRate: number | null;
  networkType: string;
  downlinkMbps: number | null;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
}

export interface SyncStatusState {
  syncing: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  errorKind?: 'retrying' | 'paused' | null;
}

export interface FriendSharingPreferences {
  shareCalories: boolean;
  shareSteps: boolean;
  shareScreenTime: boolean;
}

export interface FriendProfile {
  uid: string;
  displayName: string;
  nickname: string;
  avatarColor: string;
  friendCode: string;
  bio: string;
  shareCalories: boolean;
  shareSteps: boolean;
  shareScreenTime: boolean;
}

export interface SharedFriendMetrics {
  ownerId: string;
  dateKey: string;
  caloriesTaken: number;
  caloriesBurnt: number;
  steps: number;
  stepGoal: number;
  screenMinutes: number;
  mealHighlight: string;
}

export interface FriendshipRecord {
  pairId: string;
  uidLow: string;
  uidHigh: string;
  participants: [string, string];
  requesterUid: string;
  recipientUid: string;
  requesterName: string;
  recipientName: string;
  status: 'pending' | 'accepted';
}

export interface SharedGoal {
  goalId: string;
  friendshipPairId: string;
  participants: [string, string];
  creatorUid: string;
  title: string;
  periodType: 'week' | 'month' | 'year';
  periodKey: string;
  targetDescription: string;
  progressLow: number;
  progressHigh: number;
  status: 'active' | 'completed';
  lastNudgeMessage: string;
  lastNudgeBy: string;
}

export type LamyTravelMode = 'WALKING' | 'BICYCLING' | 'TRANSIT' | 'DRIVING';

export interface LamyRouteStep {
  instruction: string;
  streetName: string;
  maneuverType: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  durationSec: number;
  bearingAfterDeg?: number;
}

export interface LamyRouteOption {
  mode: LamyTravelMode;
  routeIndex: number;
  summary: string;
  distanceMeters: number;
  baseDurationSec: number;
  calibratedDurationSec: number;
  steps: string[];
  stepDetails?: LamyRouteStep[];
  geometry?: [number, number][];
  estimated?: boolean;
}

export interface LamyGroundedPlace {
  title: string;
  uri: string;
  kind?: string;
  distanceMeters?: number;
  lat?: number;
  lng?: number;
  reviewSnippets: string[];
}

export interface LamyMapHighlight {
  id: string;
  kind: 'recommended_corridor' | 'first_move_connector' | 'weather_caution' | 'safety_checkpoint';
  label: string;
  color: string;
  mode?: LamyTravelMode;
  lat?: number;
  lng?: number;
  subtitle?: string;
}

export interface LamyLiveUpdateResult {
  status: 'on_route' | 'approaching_turn' | 'off_route' | 'traffic_alert' | 'arrived';
  nextMoveTitle: string;
  nextMoveStreet: string;
  distanceToTurnKmMi: string;
  distanceToTurnMeters: number;
  remainingKmMi: string;
  remainingEtaMin: number;
  trafficStatus: 'clear' | 'moderate' | 'delayed';
  trafficSummary: string;
  offRouteTrackBackInstruction?: string;
  rerouteGeometry?: [number, number][];
  rerouteSteps?: string[];
  rerouteDistanceMeters?: number;
  rerouteDurationSec?: number;
  rerouteMode?: LamyTravelMode;
  spokenAlert: string;
  advisoryNotes: string[];
  updatedAtIso: string;
}

export interface LamyGuidanceResult {
  guidanceMarkdown: string;
  nextMoveHeadline?: string;
  trafficHeadline?: string;
  groundedPlaces: LamyGroundedPlace[];
  speedAssessment: string;
  recommendedMode: LamyTravelMode;
  mapHighlights?: LamyMapHighlight[];
  focusSpot?: {
    title: string;
    lat: number;
    lng: number;
    color: string;
    reason: string;
  } | null;
  model: string;
}
