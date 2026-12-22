import { getAgeAudienceTier } from './ageTone';
import {
  getFluidClassification,
  summarizeDailyHydrationHomeostasis,
} from './fluidClassification';
import { getSilentMealTimingNotes } from './silentMealTiming';
import { buildLongitudinalLifestyleSummary } from './longitudinalProfile';
import {
  AppDailyUsage,
  CalorieLog,
  DailySnapshot,
  HealthAdvisorTelemetry,
  LongTermGoal,
  MeasurementLog,
  PlannerTask,
  SavedSageReport,
  SensorLiveMetrics,
  SyncStatusState,
  UserSettings,
  WaterLog,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';

export function computeHealthAdvisorTelemetry(params: {
  preferredName: string;
  profile: WellnessProfile;
  snapshot: DailySnapshot;
  allSnapshots: Record<string, DailySnapshot>;
  appUsages: AppDailyUsage[];
  calorieLogs: CalorieLog[];
  waterLogs?: WaterLog[];
  measurementLogs?: MeasurementLog[];
  plannerTasks?: PlannerTask[];
  longTermGoals?: LongTermGoal[];
  weather?: WeatherForecast | null;
  previousReport?: SavedSageReport | null;
  settings: UserSettings;
  liveHeartRate: number | null;
  continuousScreenMinutes: number;
  sensors?: SensorLiveMetrics;
  sensorNotice?: string | null;
  syncStatus?: SyncStatusState;
  isSignedIn?: boolean;
  isEmailVerified?: boolean;
}): HealthAdvisorTelemetry {
  const {
    preferredName,
    profile,
    snapshot,
    allSnapshots,
    appUsages,
    calorieLogs,
    waterLogs = [],
    measurementLogs = [],
    plannerTasks = [],
    longTermGoals = [],
    weather = null,
    previousReport = null,
    settings,
    liveHeartRate,
    continuousScreenMinutes,
    sensors,
    sensorNotice = null,
    syncStatus,
    isSignedIn = false,
    isEmailVerified = false,
  } = params;

  const hasBodyBmiInputs = profile.weightKg > 0 && profile.heightCm > 0;
  const heightM = hasBodyBmiInputs ? profile.heightCm / 100 : 0;
  const bmi =
    heightM > 0
      ? Math.round((profile.weightKg / (heightM * heightM)) * 10) / 10
      : 0;

  let bmiCategory = 'Not set';
  if (bmi > 0) {
    bmiCategory = 'Healthy Weight';
    if (bmi < 18.5) bmiCategory = 'Underweight';
    else if (bmi >= 30) bmiCategory = 'Obesity Range';
    else if (bmi >= 25) bmiCategory = 'Overweight';
  }

  const hasWhrInputs = profile.waistCm > 0 && profile.hipCm > 0;
  const whr = hasWhrInputs
    ? Math.round((profile.waistCm / profile.hipCm) * 100) / 100
    : 0;
  let whrRisk = 'Not set';
  if (whr > 0) {
    whrRisk = 'Low Health Risk';
    if (profile.sex === 'male') {
      if (whr > 0.99) whrRisk = 'High Health Risk';
      else if (whr > 0.9) whrRisk = 'Moderate Risk';
    } else if (profile.sex === 'non-binary') {
      if (whr > 0.92) whrRisk = 'High Health Risk';
      else if (whr > 0.85) whrRisk = 'Moderate Risk';
    } else {
      if (whr > 0.84) whrRisk = 'High Health Risk';
      else if (whr > 0.8) whrRisk = 'Moderate Risk';
    }
  }

  const bmrSexConstant =
    profile.sex === 'male' ? 5 : profile.sex === 'non-binary' ? -78 : -161;

  const bmrKcal =
    profile.weightKg > 0 && profile.heightCm > 0 && profile.age > 0
      ? Math.round(
          10 * profile.weightKg +
            6.25 * profile.heightCm -
            5 * profile.age +
            bmrSexConstant
        )
      : 0;

  const dayLogs = calorieLogs.filter((l) => l.dateKey === snapshot.dateKey);
  const caloriesTaken = dayLogs
    .filter((l) => l.entryType === 'intake')
    .reduce((sum, l) => sum + l.calories, 0);
  const workoutCaloriesBurnt = dayLogs
    .filter((l) => l.entryType === 'burn')
    .reduce((sum, l) => sum + l.calories, 0);
  const stepCaloriesBurnt = snapshot.caloriesKcal;
  const totalCaloriesBurnt = bmrKcal + stepCaloriesBurnt + workoutCaloriesBurnt;
  const netCalories = caloriesTaken - totalCaloriesBurnt;

  const dayWaterLogs = waterLogs
    .filter((w) => w.dateKey === snapshot.dateKey)
    .sort((a, b) => a.timeHHMM.localeCompare(b.timeHHMM));
  const waterIntakeMl = dayWaterLogs.reduce((sum, w) => sum + w.amountMl, 0);
  const dailyWaterGoalMl = settings.dailyWaterGoalMl || 2500;
  const hydrationSummary = summarizeDailyHydrationHomeostasis({
    logs: dayWaterLogs,
    dailyGoalMl: dailyWaterGoalMl,
    totalSteps: snapshot.totalSteps,
    workoutCaloriesBurnt,
    age: profile.age,
  });
  const hydrationBreakdown: HealthAdvisorTelemetry['hydrationBreakdown'] = {
    totalRawL: hydrationSummary.totalRawL,
    netEffectiveHydrationL: hydrationSummary.netEffectiveHydrationL,
    estimatedFluidSugarG: hydrationSummary.estimatedFluidSugarG,
    totalAlcoholGrams: hydrationSummary.totalAlcoholGrams,
    totalCaffeineMg: hydrationSummary.totalCaffeineMg,
    homeostasisStatus: hydrationSummary.homeostasisStatus,
    homeostasisLabel: hydrationSummary.homeostasisLabel,
    homeostasisSummary: hydrationSummary.homeostasisSummary,
    longestDryGapMin: hydrationSummary.longestDryGapMin,
    fluidLogs: dayWaterLogs.slice(0, 30).map((w) => {
      const cls = getFluidClassification(w.drinkLabel, w.fluidCategory);
      const factor =
        typeof w.hydrationFactorOverride === 'number' &&
        Number.isFinite(w.hydrationFactorOverride)
          ? w.hydrationFactorOverride
          : cls.hydrationFactor;
      const sugarPer100 =
        typeof w.sugarGPer100Ml === 'number' && Number.isFinite(w.sugarGPer100Ml)
          ? w.sugarGPer100Ml
          : cls.estimatedSugarGPer100Ml;
      return {
        timeHHMM: w.timeHHMM,
        drinkLabel: w.drinkLabel,
        fluidCategory: cls.id,
        fluidClassTitle: cls.title,
        amountMl: w.amountMl,
        effectiveHydrationMl: Math.round(w.amountMl * factor),
        estimatedSugarG: Math.round((w.amountMl / 100) * sugarPer100 * 10) / 10,
        alcoholAbvPct:
          typeof w.alcoholAbvPct === 'number' && w.alcoholAbvPct > 0
            ? w.alcoholAbvPct
            : undefined,
        caffeineMg:
          typeof w.caffeineMg === 'number' && w.caffeineMg > 0 ? w.caffeineMg : undefined,
        intakeDetailsSummary: w.intakeDetailsSummary || undefined,
        bloodFluidEffect: cls.bloodFluidEffect,
        bloodSugarEffect: cls.bloodSugarEffect,
        notes: w.notes || '',
      };
    }),
  };

  const snapList = Object.values(allSnapshots);
  const weeklyAvgSteps =
    snapList.length > 0
      ? Math.round(
          snapList.reduce((acc, s) => acc + s.totalSteps, 0) / snapList.length
        )
      : snapshot.totalSteps;
  const weeklyAvgScreenMin =
    snapList.length > 0
      ? Math.round(
          snapList.reduce((acc, s) => acc + s.totalScreenMinutes, 0) /
            snapList.length
        )
      : snapshot.totalScreenMinutes;

  const topApps = [...appUsages]
    .sort((a, b) => b.screenMinutes - a.screenMinutes)
    .slice(0, 5)
    .map((a) => ({
      name: a.name,
      category: a.category,
      screenMinutes: a.screenMinutes,
      mobileDataMb: Math.round(a.foregroundDataMb + a.backgroundDataMb),
    }));

  const flaggedMetrics: string[] = [];

  if (bmi > 0 && bmi < 18.5) {
    flaggedMetrics.push('Body weight looks a bit light for your height');
  } else if (bmi >= 30) {
    flaggedMetrics.push('Body weight is sitting above a comfortable range');
  } else if (bmi >= 25) {
    flaggedMetrics.push('Body weight is slightly above a balanced range');
  }

  if (whr > 0 && whrRisk !== 'Low Health Risk') {
    flaggedMetrics.push('Waist balance could use gentle attention');
  }

  if (caloriesTaken > 0 && caloriesTaken < 1100) {
    flaggedMetrics.push('Very light food intake logged today');
  } else if (caloriesTaken > 0 && caloriesTaken > totalCaloriesBurnt + 750) {
    flaggedMetrics.push('Much heavier meals than movement today');
  } else if (caloriesTaken > 0 && netCalories < -1100) {
    flaggedMetrics.push('Big energy gap — your body may need more nourishing food');
  }

  if (snapshot.totalSteps > 0 && snapshot.totalSteps < 2000 && snapshot.totalScreenMinutes >= 120) {
    flaggedMetrics.push('Very little walking or movement so far today');
  }

  const effectiveHr = liveHeartRate ?? snapshot.restingHeartRate;
  if (effectiveHr > 100 || snapshot.restingHeartRate > 95) {
    flaggedMetrics.push('Your heart seems to be beating faster than usual');
  } else if (effectiveHr > 0 && effectiveHr < 44) {
    flaggedMetrics.push('Your heart rate reading looks unusually slow');
  }

  if (
    continuousScreenMinutes >= 720 ||
    snapshot.totalScreenMinutes >= 720 ||
    (snapshot.totalScreenMinutes > 0 &&
      snapshot.totalScreenMinutes > settings.dailyScreenLimitMin * 1.4)
  ) {
    flaggedMetrics.push('A lot of time spent on screens today');
  }

  const currentHour = new Date().getHours();
  if (
    currentHour >= 15 &&
    hydrationSummary.netEffectiveHydrationMl < dailyWaterGoalMl * 0.4 &&
    (snapshot.totalSteps >= 2500 || workoutCaloriesBurnt > 0 || waterIntakeMl > 0)
  ) {
    flaggedMetrics.push('Your body needs more plain water this afternoon');
  }
  if (hydrationSummary.estimatedFluidSugarG >= 45) {
    flaggedMetrics.push('Several sugary drinks today — water would help');
  }
  if (
    hydrationSummary.totalAlcoholGrams >= 28 ||
    (hydrationSummary.alcoholMl > 0 && hydrationSummary.pureAndCleanMl < hydrationSummary.alcoholMl)
  ) {
    flaggedMetrics.push('Alcohol without extra water can dry your body out');
  }
  if (hydrationSummary.totalCaffeineMg >= 350) {
    flaggedMetrics.push('A high amount of caffeine today — pair with water');
  }

  const mealLogs = dayLogs
    .filter((l) => l.entryType === 'intake')
    .slice(0, 20)
    .map((l) => ({
      label: l.label,
      portion: l.portion ?? '',
      category: l.category,
      calories: l.calories,
      notes: l.notes ?? '',
    }));

  const workoutLogs = dayLogs
    .filter((l) => l.entryType === 'burn')
    .slice(0, 15)
    .map((l) => ({
      label: l.label,
      calories: l.calories,
      notes: l.notes ?? '',
    }));

  const calByDate = new Map<
    string,
    { caloriesTaken: number; workoutCaloriesBurnt: number; mealCount: number }
  >();
  for (const l of calorieLogs) {
    const cur = calByDate.get(l.dateKey) ?? {
      caloriesTaken: 0,
      workoutCaloriesBurnt: 0,
      mealCount: 0,
    };
    if (l.entryType === 'intake') {
      cur.caloriesTaken += l.calories;
      cur.mealCount += 1;
    } else {
      cur.workoutCaloriesBurnt += l.calories;
    }
    calByDate.set(l.dateKey, cur);
  }
  const recentCalorieHistory = Array.from(calByDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-7)
    .map(([dateKey, vals]) => ({ dateKey, ...vals }));

  const dayTasks = plannerTasks
    .filter((t) => t.dateKey === snapshot.dateKey)
    .slice(0, 15)
    .map((t) => ({
      title: t.title,
      timeHHMM: t.timeHHMM,
      notes: t.notes,
      completed: t.completed,
      alarmEnabled: t.alarmEnabled,
    }));

  const recentDailySnapshots = Object.values(allSnapshots)
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-7)
    .map((s) => ({
      dateKey: s.dateKey,
      totalSteps: s.totalSteps,
      avgHeartRate: s.avgHeartRate,
      restingHeartRate: s.restingHeartRate,
      totalScreenMinutes: s.totalScreenMinutes,
    }));

  const weatherSummary = weather
    ? `${weather.conditionLabel}, ${Math.round(weather.temperatureC)}C (feels ${Math.round(
        weather.apparentTempC
      )}C), ${weather.precipProbabilityPct}% precip, UV ${weather.uvIndex}`
    : '';

  const previousAdvice = previousReport
    ? {
        dateKey: previousReport.dateKey,
        overallStatus: previousReport.analysis.overallStatus,
        headline: previousReport.analysis.headline,
        doMore: previousReport.analysis.doMore.slice(0, 4),
        doLess: previousReport.analysis.doLess.slice(0, 4),
      }
    : null;

  const serializedGoals = longTermGoals
    .filter((g) => g.status !== 'completed')
    .slice(0, 12)
    .map((g) => ({
      periodType: g.periodType,
      periodKey: g.periodKey,
      title: g.title,
      category: g.category,
      targetDescription: g.targetDescription,
      progressPct: g.progressPct,
      status: g.status,
      notes: g.notes,
    }));

  const serializedMeasurements = [...measurementLogs]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .slice(-12)
    .map((m) => ({
      dateKey: m.dateKey,
      weightKg: m.weightKg,
      bmi: m.bmi,
      whr: m.whr,
      notes: m.notes,
    }));

  const derivedWalkingSpeedKmh =
    sensors && sensors.gpsSpeedKmh > 0
      ? sensors.gpsSpeedKmh
      : sensors && sensors.cadenceSpm > 0
      ? Math.round(sensors.cadenceSpm * 0.00076 * 60 * 10) / 10
      : sensors?.lastWalkSummary?.avgSpeedKmh ?? 0;

  return {
    preferredName,
    dateKey: snapshot.dateKey,
    bmi,
    bmiCategory,
    whr,
    whrRisk,
    bmrKcal,
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    waistCm: profile.waistCm,
    hipCm: profile.hipCm,
    age: profile.age,
    sex: profile.sex,
    caloriesTaken,
    stepCaloriesBurnt,
    workoutCaloriesBurnt,
    totalCaloriesBurnt,
    netCalories,
    totalSteps: snapshot.totalSteps,
    dailyStepGoal: settings.dailyStepGoal,
    waterIntakeMl,
    dailyWaterGoalMl,
    hydrationBreakdown,
    activeMinutes: snapshot.activeMinutes,
    distanceKm: snapshot.distanceKm,
    avgHeartRate: snapshot.avgHeartRate,
    restingHeartRate: snapshot.restingHeartRate,
    liveHeartRate,
    totalScreenMinutes: snapshot.totalScreenMinutes,
    dailyScreenLimitMin: settings.dailyScreenLimitMin,
    continuousScreenMinutes,
    totalMobileDataMb: Math.round(snapshot.totalMobileDataMb),
    dailyDataCapMb: settings.dailyDataCapMb,
    weeklyAvgSteps,
    weeklyAvgScreenMin,
    topApps,
    flaggedMetrics,
    userBio: settings.bio || '',
    birthday: settings.birthday || '',
    weatherCity: profile.weatherCity || '',
    weatherSummary,
    mealLogs,
    workoutLogs,
    recentCalorieHistory,
    plannerTasks: dayTasks,
    longTermGoals: serializedGoals,
    recentDailySnapshots,
    previousAdvice,
    walkingSpeedKmh: derivedWalkingSpeedKmh,
    lastWalkSummary: sensors?.lastWalkSummary ?? null,
    measurementHistory: serializedMeasurements,
    dailyAffirmation:
      settings.dailyAffirmationDateKey === snapshot.dateKey || !settings.dailyAffirmationDateKey
        ? settings.dailyAffirmation || ''
        : '',
    widgetAccess: {
      homeWidgetAllowed: Boolean(settings.affirmationWidgetAllowed),
      lockScreenAllowed: Boolean(settings.lockScreenAffirmationAllowed),
    },
    sensorStatus: sensors
      ? {
          accelerometerActive: sensors.accelerometerActive,
          gpsActive: sensors.gpsActive,
          bleConnected: sensors.bleConnected,
          lastSensorNotice: sensorNotice,
        }
      : undefined,
    cloudSyncState: syncStatus
      ? {
          signedIn: isSignedIn,
          verified: isEmailVerified,
          syncing: syncStatus.syncing,
          lastSyncedAt: syncStatus.lastSyncedAt,
          error: syncStatus.error,
        }
      : undefined,
    clientLocalTime: new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    silentMealTimingNotes: getSilentMealTimingNotes(snapshot.dateKey),
    longitudinalSummary: buildLongitudinalLifestyleSummary({
      referenceDateKey: snapshot.dateKey,
      allSnapshots,
      calorieLogs,
      waterLogs,
      measurementLogs,
      settings,
    }),
  };
}

export function buildProactiveRiskNotification(
  telemetry: HealthAdvisorTelemetry,
  callName: string
): { title: string; message: string } {
  const flags = telemetry.flaggedMetrics;
  const tier = getAgeAudienceTier(telemetry.age);
  const urgentCount = flags.filter((f) =>
    /heart|energy gap|very light food|above a comfortable/i.test(f)
  ).length;

  const adviceTips: string[] = [];
  const joined = flags.join(' ').toLowerCase();

  if (joined.includes('heart')) {
    adviceTips.push(
      tier === 'child'
        ? 'Sit down calmly for a few minutes, take a sip of water, and tell a parent or trusted adult right away if you feel dizzy or unwell.'
        : 'Sit calmly for 5–10 minutes, sip some water, and see a doctor promptly if you feel chest pain, shortness of breath, or dizziness.'
    );
  }
  if (joined.includes('light food') || joined.includes('energy gap')) {
    adviceTips.push(
      tier === 'child'
        ? 'Grab a wholesome meal or snack soon so you have plenty of energy to feel good.'
        : 'Have a nourishing, balanced meal soon so your energy stays steady instead of dipping.'
    );
  } else if (joined.includes('heavier meals')) {
    adviceTips.push(
      'An easy walk and lighter veggies or water next meal will help your body feel comfortable.'
    );
  }
  if (joined.includes('body weight') || joined.includes('waist')) {
    adviceTips.push(
      'Steady daily walks, regular water, and balanced meals gently help your body over time.'
    );
  }
  if (joined.includes('little walking') || joined.includes('screens')) {
    adviceTips.push(
      'Put your phone down for 10 minutes to rest your eyes, stretch, and walk around.'
    );
  }
  if (joined.includes('more plain water')) {
    adviceTips.push(
      'Drink a glass or two of plain water soon so your body stays refreshed.'
    );
  }
  if (joined.includes('sugary') || joined.includes('alcohol') || joined.includes('caffeine')) {
    adviceTips.push(
      'Swap your next drink for plain water or mild herbal tea to give your body an easy reset.'
    );
  }

  const conciseAdvice =
    adviceTips.slice(0, 2).join(' ') ||
    'Open Sage anytime for a simple, caring check-in.';

  const leadObservation =
    flags[0] || 'A few gentle things to pay attention to today.';

  return {
    title:
      urgentCount > 0 || flags.length >= 3
        ? `A quick caring check-in for ${callName}`
        : `Gentle tip from Sage for ${callName}`,
    message: `${leadObservation}. ${conciseAdvice}`,
  };
}
