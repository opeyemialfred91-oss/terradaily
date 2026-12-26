import { getAgeAudienceTier, type AgeAudienceTier } from './ageTone.ts';
import type {
  CalorieGoalMode,
  MealGoalMode,
  MealTimetableEntry,
  MealTimetableSlot,
} from '../types/telemetry.ts';

export const MEAL_DAY_LABELS = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

export const MEAL_DAY_FULL_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** Display order starting Monday through Sunday */
export const WEEK_DISPLAY_ORDER: readonly number[] = [1, 2, 3, 4, 5, 6, 0];

export const MEAL_TIMETABLE_SLOTS: readonly MealTimetableSlot[] = [
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snack',
];

export const DEFAULT_SLOT_TIMES: Record<MealTimetableSlot, string> = {
  Breakfast: '08:00',
  Lunch: '13:00',
  Dinner: '19:00',
  Snack: '16:00',
};

export const GOAL_RECOMMENDED_SLOT_TIMES: Record<
  MealGoalMode,
  Record<MealTimetableSlot, string>
> = {
  maintain: {
    Breakfast: '07:45',
    Lunch: '13:00',
    Snack: '16:00',
    Dinner: '19:00',
  },
  reduce: {
    Breakfast: '07:30',
    Lunch: '12:30',
    Snack: '15:45',
    Dinner: '18:15',
  },
  increase: {
    Breakfast: '07:15',
    Lunch: '12:30',
    Snack: '15:45',
    Dinner: '19:30',
  },
};

export function resolveMealGoalFromCalorieGoal(
  calorieGoalMode?: CalorieGoalMode | null
): MealGoalMode {
  if (calorieGoalMode === 'reduce' || calorieGoalMode === 'increase') {
    return calorieGoalMode;
  }
  return 'maintain';
}

export const MEAL_TIMETABLE_LIMITS = {
  maxEntries: 84, // up to 12 entries per day * 7 days
  maxTitleLen: 100,
  maxPortionLen: 80,
  maxNotesLen: 240,
  maxCalories: 5000,
  maxIdLen: 64,
} as const;

const ENTRY_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const CLOCK_HHMM_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const VALID_SLOTS = new Set<MealTimetableSlot>(MEAL_TIMETABLE_SLOTS);
const VALID_GOALS = new Set<MealGoalMode>(['maintain', 'reduce', 'increase']);

export function isValidMealTimetableId(id: string): boolean {
  return typeof id === 'string' && ENTRY_ID_RE.test(id);
}

export function isValidMealClockHHMM(value: string): boolean {
  return typeof value === 'string' && CLOCK_HHMM_RE.test(value);
}

export function isValidMealDayOfWeek(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 6;
}

export function generateMealTimetableEntryId(
  dayOfWeek: number,
  mealSlot: MealTimetableSlot,
  suffix?: string
): string {
  const day = isValidMealDayOfWeek(dayOfWeek) ? dayOfWeek : 1;
  const slot = mealSlot.toLowerCase().replace(/[^a-z]/g, '').slice(0, 10) || 'meal';
  const rand =
    suffix && ENTRY_ID_RE.test(suffix)
      ? suffix.slice(0, 24)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  return `mt_${day}_${slot}_${rand}`.slice(0, MEAL_TIMETABLE_LIMITS.maxIdLen);
}

export function validateMealTimetableInput(input: {
  dayOfWeek: number;
  mealSlot: MealTimetableSlot;
  timeHHMM: string;
  title: string;
  estimatedCalories: number;
  portion?: string;
  notes?: string;
  goalMode?: MealGoalMode;
  reminderEnabled?: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (!isValidMealDayOfWeek(input.dayOfWeek)) {
    return { ok: false, error: 'Please pick a valid day of the week (Sunday–Saturday).' };
  }
  if (!VALID_SLOTS.has(input.mealSlot)) {
    return { ok: false, error: 'Meal slot must be Breakfast, Lunch, Dinner, or Snack.' };
  }
  if (!isValidMealClockHHMM(input.timeHHMM)) {
    return { ok: false, error: 'Please enter a valid 24-hour time (HH:MM).' };
  }
  const title = (input.title || '').trim();
  if (!title) {
    return { ok: false, error: 'Please enter a meal name.' };
  }
  if (title.length > MEAL_TIMETABLE_LIMITS.maxTitleLen) {
    return {
      ok: false,
      error: `Meal name must be ${MEAL_TIMETABLE_LIMITS.maxTitleLen} characters or fewer.`,
    };
  }
  if (
    !Number.isFinite(input.estimatedCalories) ||
    input.estimatedCalories < 0 ||
    input.estimatedCalories > MEAL_TIMETABLE_LIMITS.maxCalories
  ) {
    return {
      ok: false,
      error: `Estimated calories must be between 0 and ${MEAL_TIMETABLE_LIMITS.maxCalories}.`,
    };
  }
  const portion = (input.portion || '').trim();
  if (portion.length > MEAL_TIMETABLE_LIMITS.maxPortionLen) {
    return {
      ok: false,
      error: `Portion must be ${MEAL_TIMETABLE_LIMITS.maxPortionLen} characters or fewer.`,
    };
  }
  const notes = (input.notes || '').trim();
  if (notes.length > MEAL_TIMETABLE_LIMITS.maxNotesLen) {
    return {
      ok: false,
      error: `Notes must be ${MEAL_TIMETABLE_LIMITS.maxNotesLen} characters or fewer.`,
    };
  }
  if (input.goalMode && !VALID_GOALS.has(input.goalMode)) {
    return { ok: false, error: 'Goal mode must be maintain, reduce, or increase.' };
  }
  return { ok: true };
}

export function sanitizeMealTimetableFields(
  entry: Omit<MealTimetableEntry, 'entryId' | 'ownerId'> & {
    entryId?: string;
    ownerId?: string;
  },
  ownerId: string
): MealTimetableEntry {
  const rawId = typeof entry.entryId === 'string' ? entry.entryId.trim() : '';
  const sanitizedId = rawId
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, MEAL_TIMETABLE_LIMITS.maxIdLen);
  const mealSlot: MealTimetableSlot = VALID_SLOTS.has(entry.mealSlot)
    ? entry.mealSlot
    : 'Lunch';
  const dayOfWeek = isValidMealDayOfWeek(Number(entry.dayOfWeek))
    ? Math.trunc(Number(entry.dayOfWeek))
    : 1;
  const entryId =
    sanitizedId && isValidMealTimetableId(sanitizedId)
      ? sanitizedId
      : generateMealTimetableEntryId(dayOfWeek, mealSlot);
  const timeHHMM = isValidMealClockHHMM(String(entry.timeHHMM || '').trim())
    ? String(entry.timeHHMM).trim()
    : DEFAULT_SLOT_TIMES[mealSlot];
  const rawTitle = typeof entry.title === 'string' ? entry.title.trim() : '';
  const title = (rawTitle || `${mealSlot} meal`).slice(0, MEAL_TIMETABLE_LIMITS.maxTitleLen);
  const rawCals = Number(entry.estimatedCalories);
  const estimatedCalories = Number.isFinite(rawCals)
    ? Math.max(0, Math.min(MEAL_TIMETABLE_LIMITS.maxCalories, Math.round(rawCals)))
    : 0;
  const portion = (typeof entry.portion === 'string' ? entry.portion : '')
    .trim()
    .slice(0, MEAL_TIMETABLE_LIMITS.maxPortionLen);
  const notes = (typeof entry.notes === 'string' ? entry.notes : '')
    .trim()
    .slice(0, MEAL_TIMETABLE_LIMITS.maxNotesLen);
  const goalMode: MealGoalMode = VALID_GOALS.has(entry.goalMode)
    ? entry.goalMode
    : 'maintain';

  return {
    entryId,
    ownerId,
    dayOfWeek,
    mealSlot,
    timeHHMM,
    title,
    estimatedCalories,
    portion,
    notes,
    goalMode,
    reminderEnabled: Boolean(entry.reminderEnabled),
  };
}

export function sortMealTimetableEntries(
  entries: MealTimetableEntry[]
): MealTimetableEntry[] {
  const dayRank = (d: number) => WEEK_DISPLAY_ORDER.indexOf(d);
  return [...entries].sort((a, b) => {
    const dayDiff = dayRank(a.dayOfWeek) - dayRank(b.dayOfWeek);
    if (dayDiff !== 0) return dayDiff;
    const timeDiff = a.timeHHMM.localeCompare(b.timeHHMM);
    if (timeDiff !== 0) return timeDiff;
    return a.entryId.localeCompare(b.entryId);
  });
}

export function upsertMealTimetableEntry(
  entries: MealTimetableEntry[],
  next: MealTimetableEntry
): MealTimetableEntry[] {
  const filtered = entries.filter((item) => item.entryId !== next.entryId);
  return sortMealTimetableEntries([...filtered, next]).slice(
    0,
    MEAL_TIMETABLE_LIMITS.maxEntries
  );
}

export function removeMealTimetableEntry(
  entries: MealTimetableEntry[],
  entryId: string
): MealTimetableEntry[] {
  return entries.filter((item) => item.entryId !== entryId);
}

export interface MealNutritionalSafeguard {
  ageTier: AgeAudienceTier;
  allowWeightLossGoal: boolean;
  requestedGoal: MealGoalMode;
  effectiveGoal: MealGoalMode;
  goalWasAdjusted: boolean;
  safeFloorKcal: number;
  estimatedMaintenanceKcal: number;
  targetCaloriesKcal: number;
  bmrAvailable: boolean;
  guidanceLabel: string;
  safetyNotice: string;
}

/**
 * Computes age-appropriate nutritional safeguards and realistic daily calorie targets
 * grounded in resting BMR. Enforces growth-first nutrition for minors (<= 17),
 * safe minimum calorie floors for adults, and gentler adjustments for older adults (>= 60).
 */
export function evaluateMealNutritionalSafeguards(params: {
  age?: number | null;
  sex?: 'male' | 'female' | 'non-binary';
  bmrKcal?: number | null;
  requestedGoal?: MealGoalMode;
}): MealNutritionalSafeguard {
  const ageTier = getAgeAudienceTier(params.age);
  const sex = params.sex ?? 'non-binary';
  const requestedGoal: MealGoalMode =
    params.requestedGoal && VALID_GOALS.has(params.requestedGoal)
      ? params.requestedGoal
      : 'maintain';

  const rawBmr = Number(params.bmrKcal);
  const bmrAvailable = Number.isFinite(rawBmr) && rawBmr >= 600 && rawBmr <= 5000;
  const fallbackMaintenance =
    ageTier === 'child'
      ? 1700
      : ageTier === 'teen'
      ? sex === 'male'
        ? 2300
        : 2000
      : ageTier === 'older_adult'
      ? sex === 'male'
        ? 2000
        : 1700
      : sex === 'male'
      ? 2200
      : sex === 'female'
      ? 1850
      : 2000;

  const estimatedMaintenanceKcal = bmrAvailable
    ? Math.round((rawBmr * 1.375) / 10) * 10
    : fallbackMaintenance;

  if (ageTier === 'child') {
    const safeFloorKcal = 1400;
    const effectiveGoal: MealGoalMode =
      requestedGoal === 'reduce' ? 'maintain' : requestedGoal;
    const targetCaloriesKcal = Math.max(
      safeFloorKcal,
      effectiveGoal === 'increase'
        ? Math.min(2600, estimatedMaintenanceKcal + 200)
        : estimatedMaintenanceKcal
    );
    return {
      ageTier,
      allowWeightLossGoal: false,
      requestedGoal,
      effectiveGoal,
      goalWasAdjusted: effectiveGoal !== requestedGoal,
      safeFloorKcal,
      estimatedMaintenanceKcal,
      targetCaloriesKcal: Math.round(targetCaloriesKcal / 10) * 10,
      bmrAvailable,
      guidanceLabel: 'Steady fuel for growing bodies',
      safetyNotice:
        'Calorie-cutting targets are paused for children. Focus on colorful, balanced meals and check with a parent, guardian, or pediatrician for any special diet plans.',
    };
  }

  if (ageTier === 'teen') {
    const safeFloorKcal = 1600;
    const effectiveGoal: MealGoalMode =
      requestedGoal === 'reduce' ? 'maintain' : requestedGoal;
    const targetCaloriesKcal = Math.max(
      safeFloorKcal,
      effectiveGoal === 'increase'
        ? Math.min(3400, estimatedMaintenanceKcal + 250)
        : estimatedMaintenanceKcal
    );
    return {
      ageTier,
      allowWeightLossGoal: false,
      requestedGoal,
      effectiveGoal,
      goalWasAdjusted: effectiveGoal !== requestedGoal,
      safeFloorKcal,
      estimatedMaintenanceKcal,
      targetCaloriesKcal: Math.round(targetCaloriesKcal / 10) * 10,
      bmrAvailable,
      guidanceLabel: 'Balanced energy for growth & activity',
      safetyNotice:
        'Weight-loss deficits are paused under age 18 to support healthy growth. Aim for regular balanced meals, and talk with a parent, guardian, or doctor before making major diet changes.',
    };
  }

  if (ageTier === 'older_adult') {
    const safeFloorKcal = sex === 'male' ? 1400 : sex === 'female' ? 1250 : 1300;
    const delta =
      requestedGoal === 'reduce'
        ? -Math.min(250, Math.round(estimatedMaintenanceKcal * 0.12))
        : requestedGoal === 'increase'
        ? 250
        : 0;
    const targetCaloriesKcal = Math.max(
      safeFloorKcal,
      Math.min(3200, estimatedMaintenanceKcal + delta)
    );
    return {
      ageTier,
      allowWeightLossGoal: true,
      requestedGoal,
      effectiveGoal: requestedGoal,
      goalWasAdjusted: false,
      safeFloorKcal,
      estimatedMaintenanceKcal,
      targetCaloriesKcal: Math.round(targetCaloriesKcal / 10) * 10,
      bmrAvailable,
      guidanceLabel:
        requestedGoal === 'reduce'
          ? 'Gentle reduction with protein & hydration focus'
          : requestedGoal === 'increase'
          ? 'Gentle nourishment to rebuild strength'
          : 'Steady maintenance with protein & fiber',
      safetyNotice:
        'Recommendations keep gentle calorie bounds and prioritize protein, hydration, and fiber. Check with your doctor or dietitian before major calorie shifts.',
    };
  }

  // Adult (18..59)
  const safeFloorKcal = sex === 'male' ? 1500 : sex === 'female' ? 1200 : 1350;
  const maxSafeDeficit = Math.min(400, Math.round(estimatedMaintenanceKcal * 0.2));
  const delta =
    requestedGoal === 'reduce'
      ? -maxSafeDeficit
      : requestedGoal === 'increase'
      ? 300
      : 0;
  const targetCaloriesKcal = Math.max(
    safeFloorKcal,
    Math.min(4000, estimatedMaintenanceKcal + delta)
  );
  return {
    ageTier,
    allowWeightLossGoal: true,
    requestedGoal,
    effectiveGoal: requestedGoal,
    goalWasAdjusted: false,
    safeFloorKcal,
    estimatedMaintenanceKcal,
    targetCaloriesKcal: Math.round(targetCaloriesKcal / 10) * 10,
    bmrAvailable,
    guidanceLabel:
      requestedGoal === 'reduce'
        ? 'Gradual calorie reduction'
        : requestedGoal === 'increase'
        ? 'Gradual calorie increase'
        : 'Steady daily maintenance',
    safetyNotice:
      'Daily targets stay above safe minimum floors. Consult a healthcare professional or registered dietitian for medical nutrition advice.',
  };
}

export interface MealGoalPlanningGuidance {
  safeguard: MealNutritionalSafeguard;
  recommendedSlotTimes: Record<MealTimetableSlot, string>;
  strategySummary: string;
  foodPriorityPrompt: string;
  timingPriorityPrompt: string;
  notesInstruction: string;
}

/**
 * Translates a user's calorie goal, age safeguards, and daily activity context into
 * explicit food-selection and meal-timing priorities for Sage's meal planner and UI defaults.
 */
export function buildMealGoalPlanningGuidance(params: {
  requestedGoal?: MealGoalMode | CalorieGoalMode | null;
  age?: number | null;
  sex?: 'male' | 'female' | 'non-binary';
  bmrKcal?: number | null;
  dailyStepGoal?: number | null;
  recentCaloriesBurnt?: number | null;
  onboardingGoals?: string[];
}): MealGoalPlanningGuidance {
  const normalizedGoal = resolveMealGoalFromCalorieGoal(params.requestedGoal);
  const safeguard = evaluateMealNutritionalSafeguards({
    age: params.age,
    sex: params.sex,
    bmrKcal: params.bmrKcal,
    requestedGoal: normalizedGoal,
  });

  const recommendedSlotTimes = GOAL_RECOMMENDED_SLOT_TIMES[safeguard.effectiveGoal];
  const stepGoal = Number(params.dailyStepGoal);
  const activeStepCue =
    Number.isFinite(stepGoal) && stepGoal >= 8500
      ? ` User has an active step target (${Math.round(stepGoal).toLocaleString()} steps/day), so place slow-release carbs and protein around midday activity.`
      : '';
  const focusList = (params.onboardingGoals ?? [])
    .map((g) => String(g || '').trim())
    .filter(Boolean)
    .slice(0, 6);
  const onboardingCue =
    focusList.length > 0
      ? ` Broader wellness priorities: ${focusList.join(', ')}.`
      : '';

  if (safeguard.effectiveGoal === 'reduce') {
    return {
      safeguard,
      recommendedSlotTimes,
      strategySummary:
        'High-satiety, nutrient-dense available whole foods timed earlier in the active day with a lighter early dinner to lower net surplus comfortably.',
      foodPriorityPrompt:
        'FOOD STRATEGY (Reduce daily net surplus): Pick the best filling, lower-energy-density locally available whole foods — lean protein (fish, eggs, skinless poultry, beans, lentils, tofu), high-fiber vegetables and leafy greens, moderate whole grains or starchy staples, and hydrating whole fruit; minimize heavy fried foods and added sugars so portions still feel generous and satisfying.' +
        activeStepCue +
        onboardingCue,
      timingPriorityPrompt: `TIMING STRATEGY (Reduce daily net surplus): Recommend the best eating times to curb evening hunger and align fuel with daytime energy — Breakfast around ${recommendedSlotTimes.Breakfast}, main balanced Lunch around ${recommendedSlotTimes.Lunch}, a protein-and-fiber Snack around ${recommendedSlotTimes.Snack} to prevent late-day cravings, and an earlier, lighter Dinner around ${recommendedSlotTimes.Dinner} leaving a comfortable overnight rest window before sleep.`,
      notesInstruction:
        'In `notes` (4–12 words), concisely state why the food choice and eating time support lowering daily net surplus (e.g., "High-fiber protein curbs evening hunger; early dinner aids digestion.").',
    };
  }

  if (safeguard.effectiveGoal === 'increase') {
    return {
      safeguard,
      recommendedSlotTimes,
      strategySummary:
        'Wholesome calorie- and protein-dense available foods spaced evenly across 4 fueling windows so increasing daily net surplus feels comfortable.',
      foodPriorityPrompt:
        'FOOD STRATEGY (Increase daily net surplus): Pick the best nourishing, energy-dense locally available whole foods — hearty complex carbohydrates (oats, rice, yam, sweet potato, plantain, whole grains), quality proteins (eggs, oily fish, poultry, beans, yogurt/milk), and healthy fats (nuts, seeds, avocado, olive/groundnut oil) combined naturally so calories build cleanly without empty junk food.' +
        activeStepCue +
        onboardingCue,
      timingPriorityPrompt: `TIMING STRATEGY (Increase daily net surplus): Recommend evenly spaced fueling times across the waking day so digestion stays comfortable and surplus targets are met smoothly — energizing Breakfast around ${recommendedSlotTimes.Breakfast}, substantial Lunch around ${recommendedSlotTimes.Lunch}, nutrient-dense afternoon fueling Snack around ${recommendedSlotTimes.Snack}, and a hearty recovery Dinner around ${recommendedSlotTimes.Dinner}.`,
      notesInstruction:
        'In `notes` (4–12 words), concisely state why the food pairing and timing build healthy surplus (e.g., "Complex carbs + protein timed after midday activity for steady gain.").',
    };
  }

  return {
    safeguard,
    recommendedSlotTimes,
    strategySummary:
      'Balanced locally common proteins, fiber, complex carbs, and healthy fats spaced across steady daytime meal intervals.',
    foodPriorityPrompt:
      'FOOD STRATEGY (Maintain balance): Pick the best everyday locally available staples pairing lean protein, high-fiber produce, unrefined carbs, and healthy fats for steady energy and micronutrient coverage.' +
      activeStepCue +
      onboardingCue,
    timingPriorityPrompt: `TIMING STRATEGY (Maintain balance): Recommend consistent, circadian-friendly meal times spaced roughly 3–5 hours apart — Breakfast around ${recommendedSlotTimes.Breakfast}, Lunch around ${recommendedSlotTimes.Lunch}, Snack around ${recommendedSlotTimes.Snack}, and Dinner around ${recommendedSlotTimes.Dinner} for steady daytime focus and restful sleep.`,
    notesInstruction:
      'In `notes` (4–12 words), briefly note the food/timing benefit (e.g., "Balanced protein and fiber timed for steady afternoon focus.").',
  };
}

export interface DueMealReminderMatch {
  kind: 'exact' | 'pre_alarm';
  dedupeKey: string;
  entry: MealTimetableEntry;
  minsLeft: number;
}

/**
 * Pure matcher reused by Terra Daily's existing 5-second alarm polling loop in App.tsx.
 * Matches only recurring meal entries scheduled for `now.getDay()` with `reminderEnabled`.
 */
export function findDueMealReminders(params: {
  entries: MealTimetableEntry[];
  now: Date;
  todayKey: string;
  firedKeys: Set<string>;
  preAlarmKeys: Set<string>;
  allowPreAlarm: boolean;
}): DueMealReminderMatch[] {
  const { entries, now, todayKey, firedKeys, preAlarmKeys, allowPreAlarm } = params;
  const dayOfWeek = now.getDay();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  const matches: DueMealReminderMatch[] = [];

  for (const entry of entries) {
    if (
      !entry.reminderEnabled ||
      entry.dayOfWeek !== dayOfWeek ||
      !isValidMealClockHHMM(entry.timeHHMM)
    ) {
      continue;
    }

    if (entry.timeHHMM === hhmm) {
      const fireKey = `meal:${entry.entryId}:${todayKey}:${hhmm}`;
      if (!firedKeys.has(fireKey)) {
        matches.push({ kind: 'exact', dedupeKey: fireKey, entry, minsLeft: 0 });
      }
      continue;
    }

    if (allowPreAlarm) {
      const [th, tm] = entry.timeHHMM.split(':').map(Number);
      const target = new Date(now);
      target.setHours(th, tm, 0, 0);
      const diffMs = target.getTime() - now.getTime();
      if (diffMs > 0 && diffMs <= 5 * 60_000) {
        const preKey = `meal:${entry.entryId}:${todayKey}:${entry.timeHHMM}`;
        if (!preAlarmKeys.has(preKey)) {
          matches.push({
            kind: 'pre_alarm',
            dedupeKey: preKey,
            entry,
            minsLeft: Math.max(1, Math.ceil(diffMs / 60_000)),
          });
        }
      }
    }
  }

  return matches;
}

export function extractCountryOrCityHint(weatherCity?: string | null): string {
  const clean = (weatherCity || '').trim().slice(0, 100);
  if (!clean) return '';
  return clean;
}
