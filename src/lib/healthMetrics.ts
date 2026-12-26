import { getAgeAudienceTier } from './ageTone';
import {
  computeAdjustedFluidDemandDeltaMl,
  computeBmiWhrFluidTargetBand,
  getFluidClassification,
  summarizeDailyHydrationHomeostasis,
} from './fluidClassification';
import { getSilentMealTimingNotes } from './silentMealTiming';
import { buildLongitudinalLifestyleSummary } from './longitudinalProfile';
import { validateCalorieLogNutrition } from './foodNutritionUtils';
import { computeSleepEfficiencyPct, validateSleepLog } from './sleepUtils';
import {
  computeMedicalFluidModifiers,
  hasMedicalRecordData,
  sanitizeMedicalRecordFields,
} from './medicalRecords';
import {
  AppDailyUsage,
  CalorieLog,
  DailySnapshot,
  HealthAdvisorTelemetry,
  LongTermGoal,
  MeasurementLog,
  MedicalRecord,
  PlannerTask,
  SavedSageReport,
  SensorLiveMetrics,
  SleepLog,
  SyncStatusState,
  UserSettings,
  WaterLog,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';

function formatSleepHrsMin(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export interface AdaptiveMetabolicContext {
  baseBmrKcal: number;
  weatherBmrDeltaKcal: number;
  bmrKcal: number;
  stepCaloriesBurnt: number;
  totalCaloriesBurnt: number;
  netCalories: number;
  thermalC: number | null;
}

export function computeAdaptiveMetabolicContext(params: {
  weightKg?: number;
  heightCm?: number;
  age?: number;
  sex?: 'male' | 'female' | 'non-binary';
  totalSteps?: number;
  rawStepCaloriesKcal?: number;
  workoutCaloriesBurnt?: number;
  caloriesTaken?: number;
  weather?: Pick<WeatherForecast, 'temperatureC' | 'apparentTempC' | 'uvIndex'> | null;
}): AdaptiveMetabolicContext {
  const {
    weightKg = 0,
    heightCm = 0,
    age = 0,
    sex = 'male',
    totalSteps = 0,
    rawStepCaloriesKcal = 0,
    workoutCaloriesBurnt = 0,
    caloriesTaken = 0,
    weather = null,
  } = params;

  const bmrSexConstant =
    sex === 'male' ? 5 : sex === 'non-binary' ? -78 : -161;
  const baseBmrKcal =
    weightKg > 0 && heightCm > 0 && age > 0
      ? Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + bmrSexConstant)
      : 0;

  const thermalC =
    weather && Number.isFinite(weather.temperatureC)
      ? Math.max(
          weather.temperatureC,
          typeof weather.apparentTempC === 'number' && Number.isFinite(weather.apparentTempC)
            ? weather.apparentTempC
            : weather.temperatureC
        )
      : null;

  let weatherBmrDeltaKcal = 0;
  let weatherExertionMultiplier = 1;
  if (thermalC !== null) {
    if (thermalC < 14) {
      const coldGap = 14 - Math.max(-10, thermalC);
      if (baseBmrKcal > 0) {
        weatherBmrDeltaKcal = Math.min(90, Math.round(baseBmrKcal * coldGap * 0.0018));
      }
      weatherExertionMultiplier = 1 + Math.min(0.05, coldGap * 0.0022);
    } else if (thermalC > 27) {
      const heatGap = Math.min(42, thermalC) - 27;
      if (baseBmrKcal > 0) {
        weatherBmrDeltaKcal = Math.min(65, Math.round(baseBmrKcal * heatGap * 0.0016));
      }
      weatherExertionMultiplier = 1 + Math.min(0.05, heatGap * 0.0032);
    }
  }

  const bmrKcal = baseBmrKcal + weatherBmrDeltaKcal;
  const safeRawStepKcal = Math.max(0, Math.round(rawStepCaloriesKcal));
  const defaultFlatEstimate = Math.round(Math.max(0, totalSteps) * 0.042);

  let calibratedStepKcal = safeRawStepKcal;
  if (totalSteps > 0) {
    const isDefaultEstimate =
      safeRawStepKcal === 0 || Math.abs(safeRawStepKcal - defaultFlatEstimate) <= 2;
    const baseStepKcal = safeRawStepKcal > 0 ? safeRawStepKcal : defaultFlatEstimate;
    const weightScale =
      isDefaultEstimate && weightKg > 0
        ? Math.min(1.55, Math.max(0.72, weightKg / 70))
        : 1;
    calibratedStepKcal = Math.round(baseStepKcal * weightScale * weatherExertionMultiplier);
  }

  const totalCaloriesBurnt =
    bmrKcal + calibratedStepKcal + Math.max(0, Math.round(workoutCaloriesBurnt));
  const netCalories = Math.round(caloriesTaken) - totalCaloriesBurnt;

  return {
    baseBmrKcal,
    weatherBmrDeltaKcal,
    bmrKcal,
    stepCaloriesBurnt: calibratedStepKcal,
    totalCaloriesBurnt,
    netCalories,
    thermalC,
  };
}

export function computeHealthAdvisorTelemetry(params: {
  preferredName: string;
  profile: WellnessProfile;
  snapshot: DailySnapshot;
  allSnapshots: Record<string, DailySnapshot>;
  appUsages: AppDailyUsage[];
  calorieLogs: CalorieLog[];
  waterLogs?: WaterLog[];
  sleepLogs?: SleepLog[];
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
  medicalRecord?: MedicalRecord | null;
}): HealthAdvisorTelemetry {
  const {
    preferredName,
    profile,
    snapshot,
    allSnapshots,
    appUsages,
    calorieLogs,
    waterLogs = [],
    sleepLogs = [],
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
    medicalRecord = null,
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

  const dayLogs = calorieLogs.filter((l) => l.dateKey === snapshot.dateKey);
  const caloriesTaken = dayLogs
    .filter((l) => l.entryType === 'intake')
    .reduce((sum, l) => sum + l.calories, 0);
  const workoutCaloriesBurnt = dayLogs
    .filter((l) => l.entryType === 'burn')
    .reduce((sum, l) => sum + l.calories, 0);

  const metabolic = computeAdaptiveMetabolicContext({
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    age: profile.age,
    sex: profile.sex,
    totalSteps: snapshot.totalSteps,
    rawStepCaloriesKcal: snapshot.caloriesKcal,
    workoutCaloriesBurnt,
    caloriesTaken,
    weather,
  });
  const bmrKcal = metabolic.bmrKcal;
  const stepCaloriesBurnt = metabolic.stepCaloriesBurnt;
  const totalCaloriesBurnt = metabolic.totalCaloriesBurnt;
  const netCalories = metabolic.netCalories;

  const dayWaterLogs = waterLogs
    .filter((w) => w.dateKey === snapshot.dateKey)
    .sort((a, b) => a.timeHHMM.localeCompare(b.timeHHMM));
  const waterIntakeMl = dayWaterLogs.reduce((sum, w) => sum + w.amountMl, 0);
  const medicalModifiers = computeMedicalFluidModifiers(medicalRecord);
  const baseWaterGoalMl = settings.dailyWaterGoalMl || 2500;
  const adaptiveFluidDeltaMl = medicalModifiers.hasFluidCaution
    ? 0
    : computeAdjustedFluidDemandDeltaMl({
        bmrKcal,
        totalSteps: snapshot.totalSteps,
        workoutCaloriesBurnt,
        weather,
      });
  const uncappedWaterGoalMl = Math.min(
    5200,
    Math.max(500, baseWaterGoalMl + Math.max(0, adaptiveFluidDeltaMl))
  );
  const dailyWaterGoalMl =
    medicalModifiers.dailyFluidCeilingMl !== null
      ? Math.min(uncappedWaterGoalMl, medicalModifiers.dailyFluidCeilingMl)
      : uncappedWaterGoalMl;
  const hydrationSummary = summarizeDailyHydrationHomeostasis({
    logs: dayWaterLogs,
    dailyGoalMl: baseWaterGoalMl,
    totalSteps: snapshot.totalSteps,
    workoutCaloriesBurnt,
    bmrKcal,
    weather,
    age: profile.age,
    medicalRecord,
  });
  const adaptiveFluidBand = computeBmiWhrFluidTargetBand({
    totalRawL: hydrationSummary.totalRawL,
    netEffectiveHydrationL: hydrationSummary.netEffectiveHydrationL,
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    waistCm: profile.waistCm,
    hipCm: profile.hipCm,
    sex: profile.sex,
    bmrKcal,
    totalSteps: snapshot.totalSteps,
    workoutCaloriesBurnt,
    weather,
    medicalRecord,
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

  const calorieGoalMode = settings.calorieGoalMode ?? '';
  if (caloriesTaken > 0 && caloriesTaken < 1100) {
    flaggedMetrics.push('Very light food intake logged today');
  } else if (calorieGoalMode === 'reduce') {
    if (caloriesTaken > 0 && netCalories > 150) {
      flaggedMetrics.push('Above your reduce-surplus calorie target today');
    } else if (caloriesTaken > 0 && netCalories < -1100) {
      flaggedMetrics.push('Big energy gap — keep your deficit gentle and steady');
    }
  } else if (calorieGoalMode === 'increase') {
    if (caloriesTaken > 0 && netCalories > 900) {
      flaggedMetrics.push('Very high calorie surplus today — aim for a steady gain pace');
    } else if (caloriesTaken > 0 && netCalories < -1100) {
      flaggedMetrics.push('Big energy gap — your body needs extra fuel for your surplus goal');
    } else if (caloriesTaken > 0 && netCalories < 0) {
      flaggedMetrics.push('Below your daily calorie surplus target — add a nourishing snack or meal');
    }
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
  const isWarmAmbient = metabolic.thermalC !== null && metabolic.thermalC >= 27;
  const hasStrictCap = medicalModifiers.dailyFluidCeilingMl !== null;
  const effectiveTargetMl = Math.max(
    dailyWaterGoalMl,
    Math.round(adaptiveFluidBand.minL * 1000)
  );
  if (
    medicalModifiers.dailyFluidCeilingMl !== null &&
    hydrationSummary.totalRawMl > medicalModifiers.dailyFluidCeilingMl
  ) {
    flaggedMetrics.push(
      `Fluid intake (${hydrationSummary.totalRawL.toFixed(2)} L) exceeds your saved clinician limit (${(medicalModifiers.dailyFluidCeilingMl / 1000).toFixed(2)} L)`
    );
  } else if (
    !hasStrictCap &&
    isWarmAmbient &&
    (snapshot.totalSteps >= 4500 || workoutCaloriesBurnt >= 180) &&
    hydrationSummary.netEffectiveHydrationMl < effectiveTargetMl * 0.55
  ) {
    flaggedMetrics.push(
      'Warm weather and activity today are raising fluid needs — add plain water or electrolytes'
    );
  } else if (
    !hasStrictCap &&
    currentHour >= 15 &&
    hydrationSummary.netEffectiveHydrationMl < dailyWaterGoalMl * 0.45 &&
    (snapshot.totalSteps >= 2500 || workoutCaloriesBurnt > 0 || waterIntakeMl > 0)
  ) {
    flaggedMetrics.push('Your body needs more plain water this afternoon');
  }
  if (
    hydrationSummary.totalRawMl >= 800 &&
    hydrationSummary.totalRawMl - hydrationSummary.netEffectiveHydrationMl >= 350
  ) {
    flaggedMetrics.push(
      'Sugary, caffeinated, or alcoholic drinks are lowering your effective hydration today'
    );
  }
  if (
    caloriesTaken > 0 &&
    netCalories < -950 &&
    (hydrationSummary.netEffectiveHydrationMl < effectiveTargetMl * 0.55 || isWarmAmbient)
  ) {
    flaggedMetrics.push(
      'Large energy deficit paired with heat or low hydration — refuel with food and water'
    );
  }
  if (hydrationSummary.estimatedFluidSugarG >= (medicalModifiers.sugarLoadMultiplier >= 1.2 ? 30 : 45)) {
    flaggedMetrics.push('Several sugary drinks today — water would help');
  }
  if (
    hydrationSummary.totalAlcoholGrams >= 28 ||
    (hydrationSummary.alcoholMl > 0 && hydrationSummary.pureAndCleanMl < hydrationSummary.alcoholMl)
  ) {
    flaggedMetrics.push('Alcohol without extra water can dry your body out');
  }
  if (hydrationSummary.totalCaffeineMg >= (medicalModifiers.caffeineClearanceFactor < 0.8 ? 220 : 350)) {
    flaggedMetrics.push('A high amount of caffeine today — pair with water');
  }

  const longitudinalSummary = buildLongitudinalLifestyleSummary({
    referenceDateKey: snapshot.dateKey,
    allSnapshots,
    calorieLogs,
    waterLogs,
    sleepLogs,
    measurementLogs,
    settings,
  });

  const slp7 = longitudinalSummary.sleep?.windows.d7;
  const slp30 = longitudinalSummary.sleep?.windows.d30;
  const scr7 = longitudinalSummary.screenTime.windows.d7;

  if (
    slp7 &&
    slp7.confidence !== 'insufficient' &&
    slp7.avgDurationMin !== null &&
    slp7.avgDurationMin < 360
  ) {
    flaggedMetrics.push(
      `Short recent overnight sleep average (${formatSleepHrsMin(
        slp7.avgDurationMin
      )} across ${slp7.overnightSessions} logged night${
        slp7.overnightSessions === 1 ? '' : 's'
      } in 7d)`
    );
  }

  if (
    slp7 &&
    slp7.confidence !== 'insufficient' &&
    slp7.avgDurationMin !== null &&
    slp7.avgDurationMin < 420 &&
    scr7.hourlyDays >= 3 &&
    scr7.lateUsageDays !== null &&
    scr7.lateUsageDays >= 2
  ) {
    flaggedMetrics.push(
      `Late-night screen activity (${scr7.lateUsageDays}/${scr7.hourlyDays} tracked days) observed alongside shorter 7d overnight sleep (${formatSleepHrsMin(
        slp7.avgDurationMin
      )} avg across ${slp7.overnightSessions} night${
        slp7.overnightSessions === 1 ? '' : 's'
      })`
    );
  }

  let sleepSummary: HealthAdvisorTelemetry['sleepSummary'];
  if (longitudinalSummary.dataQuality.sleepDataAvailable) {
    const seenSleepIds = new Set<string>();
    const daySleepLogs: SleepLog[] = [];
    for (const entry of sleepLogs) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.dateKey !== snapshot.dateKey) continue;
      if (!validateSleepLog(entry).valid) continue;
      if (seenSleepIds.has(entry.sleepId)) continue;
      seenSleepIds.add(entry.sleepId);
      daySleepLogs.push(entry);
    }

    const dayOvernight = daySleepLogs.filter((l) => !l.isNap);
    const dayNaps = daySleepLogs.filter((l) => l.isNap);
    const overnightMin = dayOvernight.reduce((sum, l) => sum + l.durationMinutes, 0);
    const napMin = dayNaps.reduce((sum, l) => sum + l.durationMinutes, 0);
    const totalSleepMin = overnightMin + napMin;
    const totalTimeInBedMin = daySleepLogs.reduce(
      (sum, l) => sum + l.timeInBedMinutes,
      0
    );
    const efficiencyPct =
      totalTimeInBedMin > 0
        ? computeSleepEfficiencyPct(totalSleepMin, totalTimeInBedMin)
        : null;
    const qualityVals = daySleepLogs
      .map((l) => l.qualityRating)
      .filter((q): q is number => typeof q === 'number' && Number.isFinite(q));
    const avgQuality =
      qualityVals.length > 0
        ? Math.round((qualityVals.reduce((s, q) => s + q, 0) / qualityVals.length) * 10) / 10
        : null;

    sleepSummary = {
      selectedDate: {
        overnightMin,
        overnightSessions: dayOvernight.length,
        napMin,
        napCount: dayNaps.length,
        totalSleepMin,
        totalTimeInBedMin,
        efficiencyPct,
        avgQuality,
        sessions: daySleepLogs.slice(0, 10).map((l) => ({
          bedtimeHHMM: l.bedtimeHHMM,
          wakeTimeHHMM: l.wakeTimeHHMM,
          durationMinutes: l.durationMinutes,
          timeInBedMinutes: l.timeInBedMinutes,
          durationSource: l.durationSource,
          source: l.source,
          isNap: Boolean(l.isNap),
          ...(typeof l.qualityRating === 'number'
            ? { qualityRating: l.qualityRating }
            : {}),
          ...(typeof l.awakeningsCount === 'number'
            ? { awakeningsCount: l.awakeningsCount }
            : {}),
          ...(l.stages && Object.keys(l.stages).length > 0
            ? { stages: l.stages }
            : {}),
        })),
      },
      recentOvernight: {
        d7AvgDurationMin: slp7?.avgDurationMin ?? null,
        d7OvernightDays: slp7?.overnightDays ?? 0,
        d7OvernightSessions: slp7?.overnightSessions ?? 0,
        d7AvgEfficiencyPct: slp7?.avgEfficiencyPct ?? null,
        d7AvgBedtimeHHMM: slp7?.avgBedtimeHHMM ?? null,
        d7BedtimeStdMin: slp7?.bedtimeStdMin ?? null,
        d7NapCount: slp7?.napCount ?? 0,
        d7TotalNapMin: slp7?.totalNapMin ?? 0,
        d7Confidence: slp7?.confidence ?? 'insufficient',
        d30AvgDurationMin: slp30?.avgDurationMin ?? null,
        d30OvernightDays: slp30?.overnightDays ?? 0,
      },
      sleepDataAvailable: true,
    };
  }

  const mealLogs = dayLogs
    .filter((l) => l.entryType === 'intake')
    .slice(0, 20)
    .map((l) => {
      const stage12Valid = validateCalorieLogNutrition(l).valid;
      return {
        label: l.label,
        portion: l.portion ?? '',
        category: l.category,
        calories: l.calories,
        notes: l.notes ?? '',
        ...(stage12Valid && l.timeHHMM && l.timeSource
          ? { timeHHMM: l.timeHHMM, timeSource: l.timeSource }
          : {}),
        ...(stage12Valid && l.nutritionSource
          ? { nutritionSource: l.nutritionSource }
          : {}),
        ...(stage12Valid && l.nutritionConfidence
          ? { nutritionConfidence: l.nutritionConfidence }
          : {}),
        ...(stage12Valid && l.ingredients && l.ingredients.length > 0
          ? { ingredients: l.ingredients }
          : {}),
        ...(stage12Valid && l.macros && Object.keys(l.macros).length > 0
          ? { macros: l.macros }
          : {}),
        ...(stage12Valid && l.macroSources && Object.keys(l.macroSources).length > 0
          ? { macroSources: l.macroSources }
          : {}),
        ...(stage12Valid && l.foodGroupTags && l.foodGroupTags.length > 0
          ? { foodGroupTags: l.foodGroupTags }
          : {}),
      };
    });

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
    calorieGoalMode,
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
    medicalContext:
      medicalRecord && hasMedicalRecordData(medicalRecord)
        ? (() => {
            const cleanMed = sanitizeMedicalRecordFields(medicalRecord, medicalRecord.ownerId);
            return {
              egfrMlMin: cleanMed.egfrMlMin,
              effectiveEgfrMlMin: medicalModifiers.effectiveEgfrMlMin,
              kidneyStage: cleanMed.kidneyStage,
              liverStatus: cleanMed.liverStatus,
              glycemicStatus: cleanMed.glycemicStatus,
              hba1cPct: cleanMed.hba1cPct,
              fluidRestrictionMl: cleanMed.fluidRestrictionMl,
              heartConditionFluidCaution: cleanMed.heartConditionFluidCaution,
              renalClearanceFactor: medicalModifiers.renalClearanceFactor,
              alcoholClearanceFactor: medicalModifiers.alcoholClearanceFactor,
              caffeineClearanceFactor: medicalModifiers.caffeineClearanceFactor,
              sugarLoadMultiplier: medicalModifiers.sugarLoadMultiplier,
              conditionsSummary: cleanMed.conditionsSummary,
              medicationsSummary: cleanMed.medicationsSummary,
              clinicalNotes: cleanMed.clinicalNotes,
              lastLabDate: cleanMed.lastLabDate,
            };
          })()
        : undefined,
    silentMealTimingNotes: getSilentMealTimingNotes(snapshot.dateKey),
    ...(sleepSummary ? { sleepSummary } : {}),
    longitudinalSummary,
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
  if (joined.includes('more plain water') || joined.includes('raising fluid needs')) {
    adviceTips.push(
      'Drink a glass or two of plain water or electrolytes soon so your body stays refreshed.'
    );
  }
  if (
    joined.includes('sugary') ||
    joined.includes('alcohol') ||
    joined.includes('caffeine') ||
    joined.includes('effective hydration')
  ) {
    adviceTips.push(
      'Swap your next drink for plain water or mild herbal tea to restore real hydration.'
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

export interface ProactiveAlertLike {
  id: string;
  isProactiveHealthAlert?: boolean;
  sourceFlags?: string[];
  sourceDateKey?: string;
}

export interface ProactiveAlertReconciliation {
  removeIds: string[];
  action: 'none' | 'notify' | 'silent_refresh_if_visible';
  nextSignature: string;
}

function parseProactiveSignature(sig: string): { dateKey: string | null; flags: string[] } {
  if (!sig) return { dateKey: null, flags: [] };
  const sepIdx = sig.indexOf('::');
  if (sepIdx === -1) {
    return { dateKey: null, flags: sig.split('|').filter(Boolean) };
  }
  const dateKey = sig.slice(0, sepIdx) || null;
  const rest = sig.slice(sepIdx + 2);
  return { dateKey, flags: rest ? rest.split('|').filter(Boolean) : [] };
}

export function formatProactiveAlertSignature(dateKey: string, flags: string[]): string {
  if (flags.length === 0) return '';
  return `${dateKey}::${flags.join('|')}`;
}

/**
 * Determines which existing proactive health alerts must disappear automatically
 * because the user's logged meals, hydration, steps, or other readings improved,
 * and whether to notify loudly (new risk) or silently refresh an already-visible
 * banner (partial improvement where some warnings remain).
 */
export function reconcileProactiveHealthAlerts(params: {
  prevSignature: string;
  currentFlags: string[];
  currentDateKey: string;
  existingAlerts: ProactiveAlertLike[];
}): ProactiveAlertReconciliation {
  const { prevSignature, currentFlags, currentDateKey, existingAlerts } = params;
  const currentSet = new Set(currentFlags);
  const nextSignature = formatProactiveAlertSignature(currentDateKey, currentFlags);
  const proactiveAlerts = existingAlerts.filter((a) => a.isProactiveHealthAlert === true);

  // Any visible proactive alert from another day or mentioning a flag that is now resolved must disappear.
  const removeIds = proactiveAlerts
    .filter((alert) => {
      if (alert.sourceDateKey !== currentDateKey) return true;
      const flags = alert.sourceFlags ?? [];
      if (flags.length === 0) return true;
      return flags.some((flag) => !currentSet.has(flag));
    })
    .map((a) => a.id);

  if (currentFlags.length === 0) {
    return {
      removeIds: proactiveAlerts.map((a) => a.id),
      action: 'none',
      nextSignature: '',
    };
  }

  if (nextSignature === prevSignature) {
    return {
      removeIds,
      action: 'none',
      nextSignature,
    };
  }

  const prev = parseProactiveSignature(prevSignature);
  const sameDay = prev.dateKey === null || prev.dateKey === currentDateKey;
  const prevSet = sameDay ? new Set(prev.flags) : new Set<string>();
  const hasNewFlag = currentFlags.some((flag) => !prevSet.has(flag));

  if (hasNewFlag) {
    // Replace all previous proactive alerts with the new alert so warnings never stack or contradict.
    return {
      removeIds: proactiveAlerts.map((a) => a.id),
      action: 'notify',
      nextSignature,
    };
  }

  // Only improvements occurred (subset of prior flags remain): drop stale alert,
  // and silently update only if the user still had a proactive banner visible.
  return {
    removeIds,
    action: removeIds.length > 0 ? 'silent_refresh_if_visible' : 'none',
    nextSignature,
  };
}

/**
 * Returns true for meal, calorie, and hydration warnings that are already handled
 * softly in the Home header ticker so the large notification banner does not repeat them.
 * Urgent warnings (heart rate, sleep, screen time, inactivity, body weight/waist) stay enabled.
 */
export function isTickerCoveredHealthFlag(flag: string): boolean {
  const lower = flag.toLowerCase();
  return (
    lower.includes('light food') ||
    lower.includes('heavier meals') ||
    lower.includes('energy gap') ||
    lower.includes('energy deficit') ||
    lower.includes('more plain water') ||
    lower.includes('raising fluid needs') ||
    lower.includes('effective hydration') ||
    lower.includes('sugary drinks') ||
    lower.includes('alcohol without extra water') ||
    lower.includes('high amount of caffeine')
  );
}

export function filterBannerEligibleRiskFlags(flags: string[]): string[] {
  return flags.filter((flag) => !isTickerCoveredHealthFlag(flag));
}

export const SAGE_ANNOUNCEMENT_TTL_MS = 5 * 60 * 1000;

export function pruneExpiredNotifications<T extends { autoDismissAtMs?: number }>(
  items: T[],
  nowMs = Date.now()
): T[] {
  return items.filter(
    (item) => typeof item.autoDismissAtMs !== 'number' || item.autoDismissAtMs > nowMs
  );
}



