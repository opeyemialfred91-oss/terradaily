import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildMealGoalPlanningGuidance,
  evaluateMealNutritionalSafeguards,
  findDueMealReminders,
  generateMealTimetableEntryId,
  removeMealTimetableEntry,
  resolveMealGoalFromCalorieGoal,
  sanitizeMealTimetableFields,
  upsertMealTimetableEntry,
  validateMealTimetableInput,
} from './mealTimetable.ts';
import type { MealTimetableEntry } from '../types/telemetry.ts';

function makeEntry(overrides: Partial<MealTimetableEntry> = {}): MealTimetableEntry {
  return {
    entryId: 'mt_1_breakfast_test1',
    ownerId: 'userA',
    dayOfWeek: 1, // Monday
    mealSlot: 'Breakfast',
    timeHHMM: '08:00',
    title: 'Oatmeal and boiled eggs',
    estimatedCalories: 420,
    portion: '1 bowl + 2 eggs',
    notes: '',
    goalMode: 'maintain',
    reminderEnabled: true,
    ...overrides,
  };
}

test('validateMealTimetableInput accepts valid entries and rejects invalid fields', () => {
  assert.deepEqual(
    validateMealTimetableInput({
      dayOfWeek: 3,
      mealSlot: 'Lunch',
      timeHHMM: '13:15',
      title: 'Grilled fish and rice',
      estimatedCalories: 580,
      portion: '1 plate',
      notes: 'Add steamed greens',
      goalMode: 'maintain',
    }),
    { ok: true }
  );

  assert.equal(
    validateMealTimetableInput({
      dayOfWeek: 7,
      mealSlot: 'Lunch',
      timeHHMM: '13:00',
      title: 'Bad day',
      estimatedCalories: 300,
    }).ok,
    false
  );
  assert.equal(
    validateMealTimetableInput({
      dayOfWeek: 1,
      mealSlot: 'Lunch',
      timeHHMM: '25:00',
      title: 'Bad time',
      estimatedCalories: 300,
    }).ok,
    false
  );
  assert.equal(
    validateMealTimetableInput({
      dayOfWeek: 1,
      mealSlot: 'Lunch',
      timeHHMM: '12:00',
      title: '   ',
      estimatedCalories: 300,
    }).ok,
    false
  );
  assert.equal(
    validateMealTimetableInput({
      dayOfWeek: 1,
      mealSlot: 'Lunch',
      timeHHMM: '12:00',
      title: 'Too high calories',
      estimatedCalories: 6000,
    }).ok,
    false
  );
});

test('upsert and remove edit timetable entries deterministically by day and time', () => {
  const breakfast = makeEntry({
    entryId: generateMealTimetableEntryId(1, 'Breakfast', 'b1'),
    timeHHMM: '08:00',
    mealSlot: 'Breakfast',
    dayOfWeek: 1,
  });
  const dinner = makeEntry({
    entryId: generateMealTimetableEntryId(1, 'Dinner', 'd1'),
    timeHHMM: '19:30',
    mealSlot: 'Dinner',
    title: 'Soup and toast',
    dayOfWeek: 1,
  });
  const sundayLunch = makeEntry({
    entryId: generateMealTimetableEntryId(0, 'Lunch', 'l0'),
    timeHHMM: '13:00',
    mealSlot: 'Lunch',
    dayOfWeek: 0,
  });

  let list: MealTimetableEntry[] = [];
  list = upsertMealTimetableEntry(list, sundayLunch);
  list = upsertMealTimetableEntry(list, dinner);
  list = upsertMealTimetableEntry(list, breakfast);

  // Monday sorts before Sunday in WEEK_DISPLAY_ORDER
  assert.deepEqual(
    list.map((e) => e.entryId),
    [breakfast.entryId, dinner.entryId, sundayLunch.entryId]
  );

  // Editing an existing entry updates in place without duplicating
  list = upsertMealTimetableEntry(list, { ...breakfast, title: 'Akara and pap', estimatedCalories: 460 });
  assert.equal(list.length, 3);
  assert.equal(list[0].title, 'Akara and pap');
  assert.equal(list[0].estimatedCalories, 460);

  // Removing deletes only matching entry
  list = removeMealTimetableEntry(list, dinner.entryId);
  assert.equal(list.length, 2);
  assert.ok(!list.some((e) => e.entryId === dinner.entryId));
});

test('evaluateMealNutritionalSafeguards blocks weight-loss deficits for children and teens', () => {
  const child = evaluateMealNutritionalSafeguards({
    age: 9,
    sex: 'female',
    bmrKcal: 1100,
    requestedGoal: 'reduce',
  });
  assert.equal(child.ageTier, 'child');
  assert.equal(child.allowWeightLossGoal, false);
  assert.equal(child.effectiveGoal, 'maintain');
  assert.equal(child.goalWasAdjusted, true);
  assert.ok(child.targetCaloriesKcal >= 1400);

  const teen = evaluateMealNutritionalSafeguards({
    age: 15,
    sex: 'male',
    bmrKcal: 1550,
    requestedGoal: 'reduce',
  });
  assert.equal(teen.ageTier, 'teen');
  assert.equal(teen.allowWeightLossGoal, false);
  assert.equal(teen.effectiveGoal, 'maintain');
  assert.equal(teen.goalWasAdjusted, true);
  assert.ok(teen.targetCaloriesKcal >= 1600);
});

test('evaluateMealNutritionalSafeguards enforces safe floors for adults and gentler cuts for older adults', () => {
  const adultMaleLowBmr = evaluateMealNutritionalSafeguards({
    age: 30,
    sex: 'male',
    bmrKcal: 1100,
    requestedGoal: 'reduce',
  });
  assert.equal(adultMaleLowBmr.allowWeightLossGoal, true);
  assert.ok(adultMaleLowBmr.targetCaloriesKcal >= 1500);

  const adultFemale = evaluateMealNutritionalSafeguards({
    age: 28,
    sex: 'female',
    bmrKcal: 1400,
    requestedGoal: 'reduce',
  });
  assert.ok(adultFemale.targetCaloriesKcal >= 1200);
  assert.ok(adultFemale.targetCaloriesKcal < adultFemale.estimatedMaintenanceKcal);

  const older = evaluateMealNutritionalSafeguards({
    age: 68,
    sex: 'female',
    bmrKcal: 1200,
    requestedGoal: 'reduce',
  });
  assert.equal(older.ageTier, 'older_adult');
  assert.ok(older.targetCaloriesKcal >= 1250);
  assert.ok(older.estimatedMaintenanceKcal - older.targetCaloriesKcal <= 260);
});

test('findDueMealReminders triggers exact and 5-minute pre-alarm only on matching weekday with dedupe', () => {
  const monBreakfast = makeEntry({
    entryId: 'mt_1_breakfast_1',
    dayOfWeek: 1,
    timeHHMM: '08:00',
    reminderEnabled: true,
  });
  const monMuted = makeEntry({
    entryId: 'mt_1_lunch_muted',
    dayOfWeek: 1,
    mealSlot: 'Lunch',
    timeHHMM: '08:00',
    reminderEnabled: false,
  });
  const tueBreakfast = makeEntry({
    entryId: 'mt_2_breakfast_1',
    dayOfWeek: 2,
    timeHHMM: '08:00',
    reminderEnabled: true,
  });

  const fired = new Set<string>();
  const pre = new Set<string>();
  // 2026-12-28 is a Monday
  const preTime = new Date(2026, 11, 28, 7, 57, 0);
  const preMatches = findDueMealReminders({
    entries: [monBreakfast, monMuted, tueBreakfast],
    now: preTime,
    todayKey: '2026-12-28',
    firedKeys: fired,
    preAlarmKeys: pre,
    allowPreAlarm: true,
  });
  assert.equal(preMatches.length, 1);
  assert.equal(preMatches[0].kind, 'pre_alarm');
  assert.equal(preMatches[0].entry.entryId, 'mt_1_breakfast_1');
  assert.equal(preMatches[0].minsLeft, 3);
  pre.add(preMatches[0].dedupeKey);

  // Dedupe prevents repeat pre-alarm
  assert.equal(
    findDueMealReminders({
      entries: [monBreakfast, monMuted, tueBreakfast],
      now: preTime,
      todayKey: '2026-12-28',
      firedKeys: fired,
      preAlarmKeys: pre,
      allowPreAlarm: true,
    }).length,
    0
  );

  // Exact time fires once
  const exactTime = new Date(2026, 11, 28, 8, 0, 0);
  const exactMatches = findDueMealReminders({
    entries: [monBreakfast, monMuted, tueBreakfast],
    now: exactTime,
    todayKey: '2026-12-28',
    firedKeys: fired,
    preAlarmKeys: pre,
    allowPreAlarm: true,
  });
  assert.equal(exactMatches.length, 1);
  assert.equal(exactMatches[0].kind, 'exact');
  assert.equal(exactMatches[0].entry.entryId, 'mt_1_breakfast_1');
  fired.add(exactMatches[0].dedupeKey);

  assert.equal(
    findDueMealReminders({
      entries: [monBreakfast, monMuted, tueBreakfast],
      now: exactTime,
      todayKey: '2026-12-28',
      firedKeys: fired,
      preAlarmKeys: pre,
      allowPreAlarm: true,
    }).length,
    0
  );
});

test('sanitizeMealTimetableFields clamps strings, bounds, and forces ownerId', () => {
  const clean = sanitizeMealTimetableFields(
    {
      entryId: 'bad..id/here',
      dayOfWeek: 4,
      mealSlot: 'Snack',
      timeHHMM: '99:99',
      title: 'A'.repeat(150),
      estimatedCalories: 99999,
      portion: 'P'.repeat(120),
      notes: 'N'.repeat(400),
      goalMode: 'increase',
      reminderEnabled: true,
    },
    'verified_user_1'
  );
  assert.equal(clean.ownerId, 'verified_user_1');
  assert.match(clean.entryId, /^[a-zA-Z0-9_-]+$/);
  assert.equal(clean.timeHHMM, '16:00');
  assert.equal(clean.title.length, 100);
  assert.equal(clean.estimatedCalories, 5000);
  assert.equal(clean.portion.length, 80);
  assert.equal(clean.notes.length, 240);
});

test('resolveMealGoalFromCalorieGoal and buildMealGoalPlanningGuidance tailor food and eating times to user goals', () => {
  assert.equal(resolveMealGoalFromCalorieGoal(''), 'maintain');
  assert.equal(resolveMealGoalFromCalorieGoal(undefined), 'maintain');
  assert.equal(resolveMealGoalFromCalorieGoal('reduce'), 'reduce');
  assert.equal(resolveMealGoalFromCalorieGoal('increase'), 'increase');

  const reducePlan = buildMealGoalPlanningGuidance({
    requestedGoal: 'reduce',
    age: 31,
    sex: 'female',
    bmrKcal: 1420,
    dailyStepGoal: 10000,
    onboardingGoals: ['Weight & meal rhythm'],
  });
  assert.equal(reducePlan.safeguard.effectiveGoal, 'reduce');
  assert.equal(reducePlan.recommendedSlotTimes.Dinner, '18:15');
  assert.match(reducePlan.foodPriorityPrompt, /Reduce daily net surplus/i);
  assert.match(reducePlan.foodPriorityPrompt, /10,000 steps\/day/);
  assert.match(reducePlan.foodPriorityPrompt, /Weight & meal rhythm/);
  assert.match(reducePlan.timingPriorityPrompt, /18:15/);

  const increasePlan = buildMealGoalPlanningGuidance({
    requestedGoal: 'increase',
    age: 26,
    sex: 'male',
    bmrKcal: 1750,
  });
  assert.equal(increasePlan.safeguard.effectiveGoal, 'increase');
  assert.equal(increasePlan.recommendedSlotTimes.Breakfast, '07:15');
  assert.equal(increasePlan.recommendedSlotTimes.Dinner, '19:30');
  assert.match(increasePlan.foodPriorityPrompt, /Increase daily net surplus/i);
  assert.match(increasePlan.timingPriorityPrompt, /19:30/);

  // Under-18 safeguard overrides reduce -> maintain and avoids reduction timing/food prompts
  const teenReducePlan = buildMealGoalPlanningGuidance({
    requestedGoal: 'reduce',
    age: 16,
    sex: 'male',
    bmrKcal: 1600,
  });
  assert.equal(teenReducePlan.safeguard.effectiveGoal, 'maintain');
  assert.equal(teenReducePlan.safeguard.goalWasAdjusted, true);
  assert.equal(teenReducePlan.recommendedSlotTimes.Dinner, '19:00');
  assert.doesNotMatch(teenReducePlan.foodPriorityPrompt, /Reduce daily net surplus/i);
});

test('App, HealthSensorsView, BodyMetricsCalculator, MealTimetableCard, and server wire user calorie goal into Sage meal planning', () => {
  const healthSensorsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/HealthSensorsView.tsx'),
    'utf8'
  );
  const bodyCalcSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BodyMetricsCalculator.tsx'),
    'utf8'
  );
  const mealCardSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/MealTimetableCard.tsx'),
    'utf8'
  );
  const serverSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server.ts'),
    'utf8'
  );

  assert.match(healthSensorsSrc, /defaultGoalMode=\{settings\.calorieGoalMode\}/);
  assert.match(healthSensorsSrc, /onboardingGoals=\{settings\.onboardingGoals\}/);
  assert.match(bodyCalcSrc, /defaultGoalMode=\{defaultGoalMode\}/);
  assert.match(mealCardSrc, /resolveMealGoalFromCalorieGoal\(defaultGoalMode\)/);
  assert.match(mealCardSrc, /buildMealGoalPlanningGuidance/);
  assert.match(mealCardSrc, /entry\.notes/);
  assert.match(serverSrc, /buildMealGoalPlanningGuidance/);
  assert.match(serverSrc, /planningGuidance\.foodPriorityPrompt/);
  assert.match(serverSrc, /planningGuidance\.timingPriorityPrompt/);
});
