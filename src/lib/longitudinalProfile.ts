import { getFluidClassification } from './fluidClassification';
import {
  CalorieLog,
  DailySnapshot,
  MeasurementLog,
  UserSettings,
  WaterLog,
} from '../types/telemetry';

export type TrendConfidence = 'insufficient' | 'limited' | 'consistent';
export type TrendDirection = 'higher' | 'lower' | 'steady' | 'insufficient_data';

export interface FrequentFoodItem {
  label: string;
  count: number;
  avgKcal: number;
  categories: string[];
}

export interface NutritionWindowSummary {
  loggedDays: number;
  totalMeals: number;
  avgMealsPerDay: number | null;
  avgDailyKcal: number | null;
  kcalSd: number | null;
  kcalCvPct: number | null;
  weeklyKcalSd: number | null;
  confidence: TrendConfidence;
}

export interface NutritionPatternSummary {
  windows: {
    d7: NutritionWindowSummary;
    d30: NutritionWindowSummary;
    d90: NutritionWindowSummary;
  };
  frequentFoods: FrequentFoodItem[];
  recurringPatterns: string[];
  mealSlotsPct: {
    Breakfast: number;
    Lunch: number;
    Dinner: number;
    Snack: number;
  };
  timingNote: string;
  baseline: {
    kcalDelta7v30: number | null;
    kcalDelta7v90: number | null;
    direction: TrendDirection;
  };
}

export interface FluidCategoryDistributionItem {
  id: string;
  title: string;
  count: number;
  totalMl: number;
  sharePct: number;
}

export interface HydrationWindowSummary {
  loggedDays: number;
  totalLogs: number;
  avgRawMl: number | null;
  avgEffectiveMl: number | null;
  goalMetDays: number;
  goalPct: number | null;
  sugaryCount: number;
  sugaryDays: number;
  avgSugarG: number | null;
  caffeineCount: number;
  avgCaffeineMg: number | null;
  alcoholCount: number;
  alcoholDays: number;
  avgAlcoholG: number | null;
  maxDryGapMin: number | null;
  timedGapDays: number;
  confidence: TrendConfidence;
}

export interface HydrationPatternSummary {
  windows: {
    d7: HydrationWindowSummary;
    d30: HydrationWindowSummary;
    d90: HydrationWindowSummary;
  };
  fluidMix: FluidCategoryDistributionItem[];
  baseline: {
    effMlDelta7v30: number | null;
    effMlDelta7v90: number | null;
    direction: TrendDirection;
  };
}

export interface ActivityWindowSummary {
  recordedDays: number;
  avgSteps: number | null;
  activeDays: number;
  activePerWeek: number | null;
  workouts: number;
  workoutsPerWeek: number | null;
  avgRhr: number | null;
  rhrDays: number;
  avgActiveMin: number | null;
  confidence: TrendConfidence;
}

export interface ActivityPatternSummary {
  windows: {
    d7: ActivityWindowSummary;
    d30: ActivityWindowSummary;
    d90: ActivityWindowSummary;
  };
  frequentWorkouts: Array<{
    label: string;
    count: number;
    avgKcal: number;
  }>;
  baseline: {
    stepsDelta7v30: number | null;
    stepsDelta7v90: number | null;
    rhrDelta7v30: number | null;
    rhrDelta7v90: number | null;
    stepsDir: TrendDirection;
    rhrDir: TrendDirection;
  };
}

export interface ScreenTimeWindowSummary {
  recordedDays: number;
  avgScreenMin: number | null;
  withinLimitDays: number;
  withinLimitPct: number | null;
  highUsageDays: number;
  lateUsageDays: number | null;
  avgLateMin: number | null;
  hourlyDays: number;
  confidence: TrendConfidence;
}

export interface ScreenTimePatternSummary {
  windows: {
    d7: ScreenTimeWindowSummary;
    d30: ScreenTimeWindowSummary;
    d90: ScreenTimeWindowSummary;
  };
  highUsageNote: string | null;
  baseline: {
    screenDelta7v30: number | null;
    screenDelta7v90: number | null;
    direction: TrendDirection;
  };
}

export interface DataQualitySummary {
  referenceDateKey: string;
  overallConfidence: TrendConfidence;
  coveredDays: {
    d7: number;
    d30: number;
    d90: number;
  };
  missingDays: {
    d7: number;
    d30: number;
    d90: number;
  };
  recordCounts: {
    meals: number;
    workouts: number;
    fluids: number;
    snapshots: number;
    measurements: number;
  };
  incompleteRecords: {
    zeroKcalMeals: number;
    unclockedFluids: number;
    noHrSnapshots: number;
    noHourlyScreenSnapshots: number;
  };
  sourceLimitations: string[];
  sleepDataAvailable: false;
}

export interface LongitudinalLifestyleSummary {
  version: 1;
  referenceDateKey: string;
  spanDays: number;
  nutrition: NutritionPatternSummary;
  hydration: HydrationPatternSummary;
  activity: ActivityPatternSummary;
  screenTime: ScreenTimePatternSummary;
  dataQuality: DataQualitySummary;
}

export interface BuildLongitudinalInput {
  referenceDateKey: string;
  allSnapshots: Record<string, DailySnapshot>;
  calorieLogs: CalorieLog[];
  waterLogs: WaterLog[];
  measurementLogs?: MeasurementLog[];
  settings: Pick<UserSettings, 'dailyStepGoal' | 'dailyWaterGoalMl' | 'dailyScreenLimitMin'>;
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const MS_PER_DAY = 86_400_000;

function parseDateKeyUtcMs(dateKey: string): number | null {
  const m = DATE_KEY_RE.exec(String(dateKey || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = mean(values);
  if (avg === null) return null;
  let sq = 0;
  for (const v of values) {
    const diff = v - avg;
    sq += diff * diff;
  }
  return Math.sqrt(sq / values.length);
}

function classifyConfidence(loggedDays: number, windowDays: 7 | 30 | 90): TrendConfidence {
  if (windowDays === 7) {
    if (loggedDays < 3) return 'insufficient';
    if (loggedDays < 5) return 'limited';
    return 'consistent';
  }
  if (windowDays === 30) {
    if (loggedDays < 7) return 'insufficient';
    if (loggedDays < 15) return 'limited';
    return 'consistent';
  }
  if (loggedDays < 14) return 'insufficient';
  if (loggedDays < 35) return 'limited';
  return 'consistent';
}

function classifyDirection(
  recentVal: number | null,
  baselineVal: number | null,
  recentConfidence: TrendConfidence,
  baselineConfidence: TrendConfidence,
  steadyPctThreshold = 0.05,
  steadyAbsThreshold = 1
): { delta: number | null; direction: TrendDirection } {
  if (recentVal === null || baselineVal === null) {
    return { delta: null, direction: 'insufficient_data' };
  }
  const delta = round1(recentVal - baselineVal);
  if (recentConfidence === 'insufficient' || baselineConfidence === 'insufficient') {
    return { delta, direction: 'insufficient_data' };
  }
  const threshold = Math.max(Math.abs(baselineVal) * steadyPctThreshold, steadyAbsThreshold);
  if (Math.abs(delta) <= threshold) {
    return { delta, direction: 'steady' };
  }
  return { delta, direction: delta > 0 ? 'higher' : 'lower' };
}

function normalizeLabel(raw: string): { key: string; display: string } {
  const cleaned = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const key = cleaned.toLowerCase();
  return { key, display: cleaned || 'Logged item' };
}

function parseClockMinutesStrict(rawTime: unknown): number | null {
  if (typeof rawTime !== 'string') return null;
  const m = TIME_HHMM_RE.exec(rawTime.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function isNonZeroHourlyArray(arr: unknown): arr is number[] {
  if (!Array.isArray(arr) || arr.length !== 24) return false;
  let sum = 0;
  for (const val of arr) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      sum += val;
    }
  }
  return sum > 0;
}

function snapshotHasActivitySignal(snap: DailySnapshot): boolean {
  return (
    (Number.isFinite(snap.totalSteps) && snap.totalSteps > 0) ||
    (Number.isFinite(snap.activeMinutes) && snap.activeMinutes > 0) ||
    (Number.isFinite(snap.distanceKm) && snap.distanceKm > 0) ||
    isNonZeroHourlyArray(snap.hourlySteps)
  );
}

function snapshotHasScreenSignal(snap: DailySnapshot): boolean {
  return (
    (Number.isFinite(snap.totalScreenMinutes) && snap.totalScreenMinutes > 0) ||
    isNonZeroHourlyArray(snap.hourlyScreenMinutes)
  );
}

function snapshotHasHeartRateSignal(snap: DailySnapshot): boolean {
  return (
    (Number.isFinite(snap.restingHeartRate) && snap.restingHeartRate > 0) ||
    (Number.isFinite(snap.avgHeartRate) && snap.avgHeartRate > 0)
  );
}

function isInWindow(dayMs: number, refMs: number, windowDays: 7 | 30 | 90): boolean {
  if (dayMs > refMs) return false;
  const ageDays = Math.round((refMs - dayMs) / MS_PER_DAY);
  return ageDays >= 0 && ageDays < windowDays;
}

function ageBucketWeekIndex(dayMs: number, refMs: number): number {
  const ageDays = Math.round((refMs - dayMs) / MS_PER_DAY);
  return Math.floor(ageDays / 7);
}

export function buildLongitudinalLifestyleSummary(
  input: BuildLongitudinalInput
): LongitudinalLifestyleSummary {
  const {
    referenceDateKey,
    allSnapshots,
    calorieLogs,
    waterLogs,
    measurementLogs = [],
    settings,
  } = input;

  const refMs =
    parseDateKeyUtcMs(referenceDateKey) ??
    parseDateKeyUtcMs(new Date().toISOString().slice(0, 10))!;

  const dailyWaterGoalMl = Math.max(500, Number(settings.dailyWaterGoalMl) || 2500);
  const dailyStepGoal = Math.max(1000, Number(settings.dailyStepGoal) || 10000);
  const dailyScreenLimitMin = Math.max(15, Number(settings.dailyScreenLimitMin) || 270);

  const snapshots90: Array<{ snap: DailySnapshot; ms: number }> = [];
  for (const snap of Object.values(allSnapshots || {})) {
    if (!snap || typeof snap.dateKey !== 'string') continue;
    const ms = parseDateKeyUtcMs(snap.dateKey);
    if (ms === null || !isInWindow(ms, refMs, 90)) continue;
    snapshots90.push({ snap, ms });
  }
  const snapshotByDate = new Map<string, { snap: DailySnapshot; ms: number }>();
  for (const item of snapshots90) {
    snapshotByDate.set(item.snap.dateKey, item);
  }

  const meals90: Array<{ log: CalorieLog; ms: number }> = [];
  const workouts90: Array<{ log: CalorieLog; ms: number }> = [];
  let zeroKcalMeals = 0;

  for (const log of calorieLogs || []) {
    if (!log || typeof log.dateKey !== 'string') continue;
    const ms = parseDateKeyUtcMs(log.dateKey);
    if (ms === null || !isInWindow(ms, refMs, 90)) continue;
    if (log.entryType === 'burn') {
      workouts90.push({ log, ms });
    } else {
      meals90.push({ log, ms });
      if (!Number.isFinite(log.calories) || log.calories <= 0) {
        zeroKcalMeals += 1;
      }
    }
  }

  const fluids90: Array<{ log: WaterLog; ms: number }> = [];
  let unclockedFluids = 0;
  for (const log of waterLogs || []) {
    if (!log || typeof log.dateKey !== 'string') continue;
    const ms = parseDateKeyUtcMs(log.dateKey);
    if (ms === null || !isInWindow(ms, refMs, 90)) continue;
    if (!Number.isFinite(log.amountMl) || log.amountMl <= 0) continue;
    fluids90.push({ log, ms });
    if (parseClockMinutesStrict(log.timeHHMM) === null) {
      unclockedFluids += 1;
    }
  }

  const measurements90Count = (measurementLogs || []).filter((m) => {
    const ms = parseDateKeyUtcMs(m?.dateKey);
    return ms !== null && isInWindow(ms, refMs, 90);
  }).length;

  const allGenuineDayMs: number[] = [];
  for (const item of snapshots90) {
    if (
      snapshotHasActivitySignal(item.snap) ||
      snapshotHasScreenSignal(item.snap) ||
      snapshotHasHeartRateSignal(item.snap)
    ) {
      allGenuineDayMs.push(item.ms);
    }
  }
  for (const item of meals90) allGenuineDayMs.push(item.ms);
  for (const item of workouts90) allGenuineDayMs.push(item.ms);
  for (const item of fluids90) allGenuineDayMs.push(item.ms);

  const spanDays =
    allGenuineDayMs.length > 0
      ? Math.round((refMs - Math.min(...allGenuineDayMs)) / MS_PER_DAY) + 1
      : 0;

  // ---------------------------------------------------------------------------
  // 1. NUTRITION & FOOD AGGREGATION
  // ---------------------------------------------------------------------------
  const mealsByDate = new Map<
    string,
    { ms: number; totalKcal: number; mealCount: number }
  >();
  for (const { log, ms } of meals90) {
    const cur = mealsByDate.get(log.dateKey) ?? { ms, totalKcal: 0, mealCount: 0 };
    cur.totalKcal += Math.max(0, Number(log.calories) || 0);
    cur.mealCount += 1;
    mealsByDate.set(log.dateKey, cur);
  }

  function computeNutritionWindow(windowDays: 7 | 30 | 90): NutritionWindowSummary {
    const dailyKcalValues: number[] = [];
    let totalMeals = 0;
    const weeklyTotals = new Map<number, number[]>();

    for (const day of mealsByDate.values()) {
      if (!isInWindow(day.ms, refMs, windowDays)) continue;
      dailyKcalValues.push(day.totalKcal);
      totalMeals += day.mealCount;
      const wk = ageBucketWeekIndex(day.ms, refMs);
      const arr = weeklyTotals.get(wk) ?? [];
      arr.push(day.totalKcal);
      weeklyTotals.set(wk, arr);
    }

    const loggedDays = dailyKcalValues.length;
    const avgKcal = mean(dailyKcalValues);
    const sd = stdDev(dailyKcalValues);
    const cv =
      avgKcal !== null && avgKcal > 0 && sd !== null
        ? round1((sd / avgKcal) * 100)
        : null;

    let weeklyKcalSd: number | null = null;
    if (windowDays > 7 && weeklyTotals.size >= 2) {
      const weeklyAvgList = Array.from(weeklyTotals.values())
        .map((vals) => mean(vals))
        .filter((v): v is number => v !== null);
      const wSd = stdDev(weeklyAvgList);
      weeklyKcalSd = wSd !== null ? Math.round(wSd) : null;
    }

    return {
      loggedDays,
      totalMeals,
      avgMealsPerDay: loggedDays > 0 ? round1(totalMeals / loggedDays) : null,
      avgDailyKcal: avgKcal !== null ? Math.round(avgKcal) : null,
      kcalSd: sd !== null ? Math.round(sd) : null,
      kcalCvPct: cv,
      weeklyKcalSd,
      confidence: classifyConfidence(loggedDays, windowDays),
    };
  }

  const foodGroups = new Map<
    string,
    { display: string; count: number; totalKcal: number; categories: Set<string> }
  >();
  const slotCounts: Record<'Breakfast' | 'Lunch' | 'Dinner' | 'Snack', number> = {
    Breakfast: 0,
    Lunch: 0,
    Dinner: 0,
    Snack: 0,
  };

  for (const { log } of meals90) {
    const { key, display } = normalizeLabel(log.label);
    if (key) {
      const cur = foodGroups.get(key) ?? {
        display,
        count: 0,
        totalKcal: 0,
        categories: new Set<string>(),
      };
      cur.count += 1;
      cur.totalKcal += Math.max(0, Number(log.calories) || 0);
      cur.categories.add(log.category);
      foodGroups.set(key, cur);
    }
    if (
      log.category === 'Breakfast' ||
      log.category === 'Lunch' ||
      log.category === 'Dinner' ||
      log.category === 'Snack'
    ) {
      slotCounts[log.category] += 1;
    }
  }

  const frequentFoods: FrequentFoodItem[] = Array.from(foodGroups.values())
    .sort((a, b) => b.count - a.count || b.totalKcal - a.totalKcal)
    .slice(0, 4)
    .map((f) => ({
      label: f.display,
      count: f.count,
      avgKcal: Math.round(f.totalKcal / f.count),
      categories: Array.from(f.categories).slice(0, 2),
    }));

  const totalSlotMeals =
    slotCounts.Breakfast + slotCounts.Lunch + slotCounts.Dinner + slotCounts.Snack;
  const mealSlotsPct = {
    Breakfast: totalSlotMeals > 0 ? Math.round((slotCounts.Breakfast / totalSlotMeals) * 100) : 0,
    Lunch: totalSlotMeals > 0 ? Math.round((slotCounts.Lunch / totalSlotMeals) * 100) : 0,
    Dinner: totalSlotMeals > 0 ? Math.round((slotCounts.Dinner / totalSlotMeals) * 100) : 0,
    Snack: totalSlotMeals > 0 ? Math.round((slotCounts.Snack / totalSlotMeals) * 100) : 0,
  };

  const recurringPatterns: string[] = [];
  if (frequentFoods.length > 0 && frequentFoods[0].count >= 2) {
    recurringPatterns.push(`${frequentFoods[0].label} (${frequentFoods[0].count}x/90d)`);
  }
  if (totalSlotMeals >= 3) {
    const slotOrder = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;
    const topSlot = [...slotOrder].sort((a, b) => slotCounts[b] - slotCounts[a])[0];
    recurringPatterns.push(`Top slot: ${topSlot} (${mealSlotsPct[topSlot]}%)`);
  }
  if (totalSlotMeals >= 4 && slotCounts.Snack / totalSlotMeals >= 0.35) {
    recurringPatterns.push(`Snack share: ${mealSlotsPct.Snack}%`);
  }

  const nutr7 = computeNutritionWindow(7);
  const nutr30 = computeNutritionWindow(30);
  const nutr90 = computeNutritionWindow(90);
  const nutr7v30 = classifyDirection(
    nutr7.avgDailyKcal,
    nutr30.avgDailyKcal,
    nutr7.confidence,
    nutr30.confidence,
    0.08,
    100
  );
  const nutr7v90 = classifyDirection(
    nutr7.avgDailyKcal,
    nutr90.avgDailyKcal,
    nutr7.confidence,
    nutr90.confidence,
    0.08,
    100
  );

  // ---------------------------------------------------------------------------
  // 2. DRINK & HYDRATION AGGREGATION (REUSING fluidClassification.ts)
  // ---------------------------------------------------------------------------
  interface FluidDayAggregate {
    ms: number;
    logCount: number;
    rawMl: number;
    effectiveMl: number;
    sugarG: number;
    caffeineMg: number;
    caffeineCount: number;
    sugaryCount: number;
    alcoholGrams: number;
    alcoholCount: number;
    longestDryGapMin: number | null;
  }

  const fluidsByDate = new Map<string, FluidDayAggregate>();
  const fluidCategoryBuckets = new Map<
    string,
    { id: string; title: string; count: number; totalMl: number }
  >();
  const clockMinutesByDate = new Map<string, number[]>();

  for (const { log, ms } of fluids90) {
    const cls = getFluidClassification(log.drinkLabel, log.fluidCategory);
    const factor =
      typeof log.hydrationFactorOverride === 'number' &&
      Number.isFinite(log.hydrationFactorOverride)
        ? log.hydrationFactorOverride
        : cls.hydrationFactor;
    const sugarPer100 =
      typeof log.sugarGPer100Ml === 'number' && Number.isFinite(log.sugarGPer100Ml)
        ? log.sugarGPer100Ml
        : cls.estimatedSugarGPer100Ml;

    const effectiveMl = log.amountMl * factor;
    const sugarG = (log.amountMl / 100) * sugarPer100;
    const caffeineMg =
      typeof log.caffeineMg === 'number' && Number.isFinite(log.caffeineMg)
        ? Math.max(0, log.caffeineMg)
        : cls.id === 'coffee_caffeinated'
        ? 95
        : 0;
    const isCaffeineDrink = caffeineMg > 0 || cls.id === 'coffee_caffeinated';
    const isSugaryDrink =
      cls.id === 'sweetened_soda' ||
      cls.id === 'fruit_juice' ||
      (sugarPer100 >= 5 && cls.id !== 'milk_dairy_alt');
    const isAlcohol = cls.id === 'alcohol';
    const alcoholAbv =
      typeof log.alcoholAbvPct === 'number' && Number.isFinite(log.alcoholAbvPct)
        ? Math.min(95, Math.max(0, log.alcoholAbvPct))
        : 5.0;
    const alcoholGrams = isAlcohol ? log.amountMl * (alcoholAbv / 100) * 0.789 : 0;

    const dayAgg = fluidsByDate.get(log.dateKey) ?? {
      ms,
      logCount: 0,
      rawMl: 0,
      effectiveMl: 0,
      sugarG: 0,
      caffeineMg: 0,
      caffeineCount: 0,
      sugaryCount: 0,
      alcoholGrams: 0,
      alcoholCount: 0,
      longestDryGapMin: null,
    };
    dayAgg.logCount += 1;
    dayAgg.rawMl += log.amountMl;
    dayAgg.effectiveMl += effectiveMl;
    dayAgg.sugarG += sugarG;
    dayAgg.caffeineMg += caffeineMg;
    if (isCaffeineDrink) dayAgg.caffeineCount += 1;
    if (isSugaryDrink) dayAgg.sugaryCount += 1;
    if (isAlcohol) {
      dayAgg.alcoholCount += 1;
      dayAgg.alcoholGrams += alcoholGrams;
    }
    fluidsByDate.set(log.dateKey, dayAgg);

    const catCur = fluidCategoryBuckets.get(cls.id) ?? {
      id: cls.id,
      title: cls.shortLabel,
      count: 0,
      totalMl: 0,
    };
    catCur.count += 1;
    catCur.totalMl += log.amountMl;
    fluidCategoryBuckets.set(cls.id, catCur);

    const mins = parseClockMinutesStrict(log.timeHHMM);
    if (mins !== null) {
      const list = clockMinutesByDate.get(log.dateKey) ?? [];
      list.push(mins);
      clockMinutesByDate.set(log.dateKey, list);
    }
  }

  for (const [dateKey, minsList] of clockMinutesByDate.entries()) {
    if (minsList.length < 2) continue;
    const sorted = [...minsList].sort((a, b) => a - b);
    let maxGap = 0;
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = sorted[i] - sorted[i - 1];
      if (gap > maxGap) maxGap = gap;
    }
    const dayAgg = fluidsByDate.get(dateKey);
    if (dayAgg) {
      dayAgg.longestDryGapMin = maxGap;
    }
  }

  function computeHydrationWindow(windowDays: 7 | 30 | 90): HydrationWindowSummary {
    const rawVals: number[] = [];
    const effVals: number[] = [];
    const sugarVals: number[] = [];
    const cafVals: number[] = [];
    const alcVals: number[] = [];
    let totalLogs = 0;
    let goalMetDays = 0;
    let sugaryCount = 0;
    let sugaryDays = 0;
    let caffeineCount = 0;
    let alcoholCount = 0;
    let alcoholDays = 0;
    let maxDryGapMin: number | null = null;
    let timedGapDays = 0;

    for (const day of fluidsByDate.values()) {
      if (!isInWindow(day.ms, refMs, windowDays)) continue;
      rawVals.push(day.rawMl);
      effVals.push(day.effectiveMl);
      sugarVals.push(day.sugarG);
      cafVals.push(day.caffeineMg);
      alcVals.push(day.alcoholGrams);
      totalLogs += day.logCount;
      if (day.effectiveMl >= dailyWaterGoalMl * 0.9) {
        goalMetDays += 1;
      }
      sugaryCount += day.sugaryCount;
      if (day.sugaryCount > 0) sugaryDays += 1;
      caffeineCount += day.caffeineCount;
      alcoholCount += day.alcoholCount;
      if (day.alcoholCount > 0) alcoholDays += 1;
      if (day.longestDryGapMin !== null) {
        timedGapDays += 1;
        if (maxDryGapMin === null || day.longestDryGapMin > maxDryGapMin) {
          maxDryGapMin = day.longestDryGapMin;
        }
      }
    }

    const loggedDays = rawVals.length;
    const avgRaw = mean(rawVals);
    const avgEff = mean(effVals);
    const avgSug = mean(sugarVals);
    const avgCaf = mean(cafVals);
    const avgAlc = mean(alcVals);

    return {
      loggedDays,
      totalLogs,
      avgRawMl: avgRaw !== null ? Math.round(avgRaw) : null,
      avgEffectiveMl: avgEff !== null ? Math.round(avgEff) : null,
      goalMetDays,
      goalPct: loggedDays > 0 ? Math.round((goalMetDays / loggedDays) * 100) : null,
      sugaryCount,
      sugaryDays,
      avgSugarG: avgSug !== null ? round1(avgSug) : null,
      caffeineCount,
      avgCaffeineMg: avgCaf !== null ? Math.round(avgCaf) : null,
      alcoholCount,
      alcoholDays,
      avgAlcoholG: avgAlc !== null ? round1(avgAlc) : null,
      maxDryGapMin,
      timedGapDays,
      confidence: classifyConfidence(loggedDays, windowDays),
    };
  }

  const totalFluidMl90 = Array.from(fluidCategoryBuckets.values()).reduce(
    (sum, item) => sum + item.totalMl,
    0
  );
  const fluidMix: FluidCategoryDistributionItem[] = Array.from(
    fluidCategoryBuckets.values()
  )
    .sort((a, b) => b.totalMl - a.totalMl || b.count - a.count)
    .slice(0, 4)
    .map((c) => ({
      id: c.id,
      title: c.title,
      count: c.count,
      totalMl: Math.round(c.totalMl),
      sharePct: totalFluidMl90 > 0 ? Math.round((c.totalMl / totalFluidMl90) * 100) : 0,
    }));

  const hyd7 = computeHydrationWindow(7);
  const hyd30 = computeHydrationWindow(30);
  const hyd90 = computeHydrationWindow(90);
  const hyd7v30 = classifyDirection(
    hyd7.avgEffectiveMl,
    hyd30.avgEffectiveMl,
    hyd7.confidence,
    hyd30.confidence,
    0.08,
    150
  );
  const hyd7v90 = classifyDirection(
    hyd7.avgEffectiveMl,
    hyd90.avgEffectiveMl,
    hyd7.confidence,
    hyd90.confidence,
    0.08,
    150
  );

  // ---------------------------------------------------------------------------
  // 3. PHYSICAL ACTIVITY & RECOVERY AGGREGATION
  // ---------------------------------------------------------------------------
  const workoutsByDate = new Map<string, { ms: number; count: number }>();
  const workoutLabelGroups = new Map<
    string,
    { display: string; count: number; totalKcal: number }
  >();
  for (const { log, ms } of workouts90) {
    const cur = workoutsByDate.get(log.dateKey) ?? { ms, count: 0 };
    cur.count += 1;
    workoutsByDate.set(log.dateKey, cur);

    const { key, display } = normalizeLabel(log.label);
    if (key) {
      const grp = workoutLabelGroups.get(key) ?? { display, count: 0, totalKcal: 0 };
      grp.count += 1;
      grp.totalKcal += Math.max(0, Number(log.calories) || 0);
      workoutLabelGroups.set(key, grp);
    }
  }

  const frequentWorkouts = Array.from(workoutLabelGroups.values())
    .sort((a, b) => b.count - a.count || b.totalKcal - a.totalKcal)
    .slice(0, 3)
    .map((w) => ({
      label: w.display,
      count: w.count,
      avgKcal: Math.round(w.totalKcal / w.count),
    }));

  const activityDates90 = new Set<string>([
    ...snapshots90
      .filter((item) => snapshotHasActivitySignal(item.snap) || item.snap.restingHeartRate > 0)
      .map((item) => item.snap.dateKey),
    ...workoutsByDate.keys(),
  ]);

  function computeActivityWindow(windowDays: 7 | 30 | 90): ActivityWindowSummary {
    const stepValues: number[] = [];
    const activeMinuteValues: number[] = [];
    const rhrValues: number[] = [];
    let recordedDays = 0;
    let activeDays = 0;
    let workouts = 0;

    for (const dateKey of activityDates90) {
      const snapItem = snapshotByDate.get(dateKey);
      const wkItem = workoutsByDate.get(dateKey);
      const ms = snapItem?.ms ?? wkItem?.ms;
      if (ms === undefined || !isInWindow(ms, refMs, windowDays)) continue;

      const snap = snapItem?.snap;
      const hasMovementSnap = snap ? snapshotHasActivitySignal(snap) : false;
      const dayWorkouts = wkItem?.count ?? 0;
      if (hasMovementSnap || dayWorkouts > 0 || (snap && snap.restingHeartRate > 0)) {
        recordedDays += 1;
      }

      if (snap && hasMovementSnap) {
        stepValues.push(Math.max(0, snap.totalSteps));
        if (snap.activeMinutes > 0) {
          activeMinuteValues.push(snap.activeMinutes);
        }
      }

      if (snap && Number.isFinite(snap.restingHeartRate) && snap.restingHeartRate > 0) {
        rhrValues.push(snap.restingHeartRate);
      }

      workouts += dayWorkouts;

      const metActiveThreshold =
        (snap && snap.totalSteps >= Math.min(dailyStepGoal, 6000)) ||
        (snap && snap.activeMinutes >= 30) ||
        dayWorkouts > 0;
      if (metActiveThreshold) {
        activeDays += 1;
      }
    }

    const confidence = classifyConfidence(recordedDays, windowDays);
    const avgSteps = mean(stepValues);
    const avgRhr = mean(rhrValues);
    const avgActiveMin = mean(activeMinuteValues);

    return {
      recordedDays,
      avgSteps: avgSteps !== null ? Math.round(avgSteps) : null,
      activeDays,
      activePerWeek: recordedDays >= 3 ? round1((activeDays / recordedDays) * 7) : null,
      workouts,
      workoutsPerWeek: recordedDays >= 3 ? round1((workouts / recordedDays) * 7) : null,
      avgRhr: avgRhr !== null ? round1(avgRhr) : null,
      rhrDays: rhrValues.length,
      avgActiveMin: avgActiveMin !== null ? Math.round(avgActiveMin) : null,
      confidence,
    };
  }

  const act7 = computeActivityWindow(7);
  const act30 = computeActivityWindow(30);
  const act90 = computeActivityWindow(90);
  const steps7v30 = classifyDirection(
    act7.avgSteps,
    act30.avgSteps,
    act7.confidence,
    act30.confidence,
    0.08,
    300
  );
  const steps7v90 = classifyDirection(
    act7.avgSteps,
    act90.avgSteps,
    act7.confidence,
    act90.confidence,
    0.08,
    300
  );
  const rhr7Conf = classifyConfidence(act7.rhrDays, 7);
  const rhr30Conf = classifyConfidence(act30.rhrDays, 30);
  const rhr90Conf = classifyConfidence(act90.rhrDays, 90);
  const rhr7v30 = classifyDirection(
    act7.avgRhr,
    act30.avgRhr,
    rhr7Conf,
    rhr30Conf,
    0.04,
    2
  );
  const rhr7v90 = classifyDirection(
    act7.avgRhr,
    act90.avgRhr,
    rhr7Conf,
    rhr90Conf,
    0.04,
    2
  );

  // ---------------------------------------------------------------------------
  // 4. SCREEN TIME AGGREGATION
  // ---------------------------------------------------------------------------
  let noHrSnapshots = 0;
  let noHourlyScreenSnapshots = 0;
  let genuineSnapshotCount = 0;

  for (const { snap } of snapshots90) {
    const hasAny =
      snapshotHasActivitySignal(snap) ||
      snapshotHasScreenSignal(snap) ||
      snapshotHasHeartRateSignal(snap);
    if (!hasAny) continue;
    genuineSnapshotCount += 1;
    if (!(snap.restingHeartRate > 0) && !(snap.avgHeartRate > 0)) {
      noHrSnapshots += 1;
    }
    if (!isNonZeroHourlyArray(snap.hourlyScreenMinutes)) {
      noHourlyScreenSnapshots += 1;
    }
  }

  function computeScreenWindow(windowDays: 7 | 30 | 90): ScreenTimeWindowSummary {
    const screenVals: number[] = [];
    const lateVals: number[] = [];
    let withinLimitDays = 0;
    let highUsageDays = 0;
    let lateUsageDaysCount = 0;
    let hourlyDays = 0;

    const highThresholdMin = Math.max(Math.round(dailyScreenLimitMin * 1.25), 360);

    for (const { snap, ms } of snapshots90) {
      if (!isInWindow(ms, refMs, windowDays)) continue;
      if (!snapshotHasScreenSignal(snap)) continue;

      const dayScreen = Math.max(0, Math.round(snap.totalScreenMinutes));
      screenVals.push(dayScreen);
      if (dayScreen <= dailyScreenLimitMin) {
        withinLimitDays += 1;
      }
      if (dayScreen >= highThresholdMin) {
        highUsageDays += 1;
      }

      if (isNonZeroHourlyArray(snap.hourlyScreenMinutes)) {
        hourlyDays += 1;
        const lateMinutes =
          (snap.hourlyScreenMinutes[21] || 0) +
          (snap.hourlyScreenMinutes[22] || 0) +
          (snap.hourlyScreenMinutes[23] || 0) +
          (snap.hourlyScreenMinutes[0] || 0) +
          (snap.hourlyScreenMinutes[1] || 0) +
          (snap.hourlyScreenMinutes[2] || 0) +
          (snap.hourlyScreenMinutes[3] || 0) +
          (snap.hourlyScreenMinutes[4] || 0);
        lateVals.push(lateMinutes);
        if (lateMinutes >= 15) {
          lateUsageDaysCount += 1;
        }
      }
    }

    const recordedDays = screenVals.length;
    const avgScreen = mean(screenVals);
    const avgLate = mean(lateVals);

    return {
      recordedDays,
      avgScreenMin: avgScreen !== null ? Math.round(avgScreen) : null,
      withinLimitDays,
      withinLimitPct:
        recordedDays > 0 ? Math.round((withinLimitDays / recordedDays) * 100) : null,
      highUsageDays,
      lateUsageDays: hourlyDays > 0 ? lateUsageDaysCount : null,
      avgLateMin: avgLate !== null ? Math.round(avgLate) : null,
      hourlyDays,
      confidence: classifyConfidence(recordedDays, windowDays),
    };
  }

  const scr7 = computeScreenWindow(7);
  const scr30 = computeScreenWindow(30);
  const scr90 = computeScreenWindow(90);
  const scr7v30 = classifyDirection(
    scr7.avgScreenMin,
    scr30.avgScreenMin,
    scr7.confidence,
    scr30.confidence,
    0.08,
    20
  );
  const scr7v90 = classifyDirection(
    scr7.avgScreenMin,
    scr90.avgScreenMin,
    scr7.confidence,
    scr90.confidence,
    0.08,
    20
  );

  let highUsageNote: string | null = null;
  if (scr30.recordedDays >= 7 && scr30.highUsageDays >= Math.ceil(scr30.recordedDays * 0.4)) {
    highUsageNote = `High screen time on ${scr30.highUsageDays}/${scr30.recordedDays} recorded days (30d)`;
  } else if (scr7.recordedDays >= 3 && scr7.highUsageDays >= 3) {
    highUsageNote = `High screen time on ${scr7.highUsageDays}/${scr7.recordedDays} recorded days (7d)`;
  }

  // ---------------------------------------------------------------------------
  // 5. DATA QUALITY & CONFIDENCE SUMMARY
  // ---------------------------------------------------------------------------
  const coveredDateKeysForWindow = (windowDays: 7 | 30 | 90): number => {
    const keys = new Set<string>();
    for (const { snap, ms } of snapshots90) {
      if (!isInWindow(ms, refMs, windowDays)) continue;
      if (
        snapshotHasActivitySignal(snap) ||
        snapshotHasScreenSignal(snap) ||
        snapshotHasHeartRateSignal(snap)
      ) {
        keys.add(snap.dateKey);
      }
    }
    for (const { log, ms } of meals90) {
      if (isInWindow(ms, refMs, windowDays)) keys.add(log.dateKey);
    }
    for (const { log, ms } of workouts90) {
      if (isInWindow(ms, refMs, windowDays)) keys.add(log.dateKey);
    }
    for (const { log, ms } of fluids90) {
      if (isInWindow(ms, refMs, windowDays)) keys.add(log.dateKey);
    }
    return keys.size;
  };

  const cov7 = coveredDateKeysForWindow(7);
  const cov30 = coveredDateKeysForWindow(30);
  const cov90 = coveredDateKeysForWindow(90);

  const windowConfidences: TrendConfidence[] = [
    nutr7.confidence,
    hyd7.confidence,
    act7.confidence,
    scr7.confidence,
  ];
  const consistentCount = windowConfidences.filter((c) => c === 'consistent').length;
  const limitedOrBetterCount = windowConfidences.filter((c) => c !== 'insufficient').length;
  let overallConfidence: TrendConfidence = 'insufficient';
  if (consistentCount >= 2 || (cov30 >= 15 && limitedOrBetterCount >= 3)) {
    overallConfidence = 'consistent';
  } else if (limitedOrBetterCount >= 1 || cov7 >= 3) {
    overallConfidence = 'limited';
  }

  const sourceLimitations: string[] = [
    'Meals lack ingredients, macros, timestamps.',
    'Workouts lack duration/intensity.',
    'Sleep not tracked.',
  ];
  if (noHourlyScreenSnapshots > 0) {
    sourceLimitations.push('Some days lack hourly screen data.');
  }
  if (unclockedFluids > 0) {
    sourceLimitations.push('Some drinks lack HH:MM times.');
  }
  if (spanDays >= 55) {
    sourceLimitations.push('Cloud sync caps logs (60d snaps, 200 meals, 250 drinks).');
  }

  return {
    version: 1,
    referenceDateKey,
    spanDays,
    nutrition: {
      windows: { d7: nutr7, d30: nutr30, d90: nutr90 },
      frequentFoods,
      recurringPatterns,
      mealSlotsPct,
      timingNote: 'Meal slots only; timestamps unavailable.',
      baseline: {
        kcalDelta7v30: nutr7v30.delta !== null ? Math.round(nutr7v30.delta) : null,
        kcalDelta7v90: nutr7v90.delta !== null ? Math.round(nutr7v90.delta) : null,
        direction:
          nutr7v30.direction !== 'insufficient_data'
            ? nutr7v30.direction
            : nutr7v90.direction,
      },
    },
    hydration: {
      windows: { d7: hyd7, d30: hyd30, d90: hyd90 },
      fluidMix,
      baseline: {
        effMlDelta7v30: hyd7v30.delta !== null ? Math.round(hyd7v30.delta) : null,
        effMlDelta7v90: hyd7v90.delta !== null ? Math.round(hyd7v90.delta) : null,
        direction:
          hyd7v30.direction !== 'insufficient_data'
            ? hyd7v30.direction
            : hyd7v90.direction,
      },
    },
    activity: {
      windows: { d7: act7, d30: act30, d90: act90 },
      frequentWorkouts,
      baseline: {
        stepsDelta7v30: steps7v30.delta !== null ? Math.round(steps7v30.delta) : null,
        stepsDelta7v90: steps7v90.delta !== null ? Math.round(steps7v90.delta) : null,
        rhrDelta7v30: rhr7v30.delta,
        rhrDelta7v90: rhr7v90.delta,
        stepsDir:
          steps7v30.direction !== 'insufficient_data'
            ? steps7v30.direction
            : steps7v90.direction,
        rhrDir:
          rhr7v30.direction !== 'insufficient_data'
            ? rhr7v30.direction
            : rhr7v90.direction,
      },
    },
    screenTime: {
      windows: { d7: scr7, d30: scr30, d90: scr90 },
      highUsageNote,
      baseline: {
        screenDelta7v30: scr7v30.delta !== null ? Math.round(scr7v30.delta) : null,
        screenDelta7v90: scr7v90.delta !== null ? Math.round(scr7v90.delta) : null,
        direction:
          scr7v30.direction !== 'insufficient_data'
            ? scr7v30.direction
            : scr7v90.direction,
      },
    },
    dataQuality: {
      referenceDateKey,
      overallConfidence,
      coveredDays: { d7: cov7, d30: cov30, d90: cov90 },
      missingDays: {
        d7: Math.max(0, 7 - cov7),
        d30: Math.max(0, 30 - cov30),
        d90: Math.max(0, 90 - cov90),
      },
      recordCounts: {
        meals: meals90.length,
        workouts: workouts90.length,
        fluids: fluids90.length,
        snapshots: genuineSnapshotCount,
        measurements: measurements90Count,
      },
      incompleteRecords: {
        zeroKcalMeals,
        unclockedFluids,
        noHrSnapshots,
        noHourlyScreenSnapshots,
      },
      sourceLimitations,
      sleepDataAvailable: false,
    },
  };
}
