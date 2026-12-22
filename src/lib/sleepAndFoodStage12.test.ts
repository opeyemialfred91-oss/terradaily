import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { CalorieLog, SleepLog } from '../types/telemetry';
import {
  MAX_FOOD_GROUP_TAG_LENGTH,
  MAX_FOOD_GROUP_TAGS,
  MAX_INGREDIENT_LENGTH,
  MAX_INGREDIENTS,
  aggregatePartialMacros,
  isActualConsumptionTime,
  normalizeFoodGroupTags,
  normalizeIngredients,
  normalizeMacroSources,
  normalizeMacros,
  resolveEffectiveMacroSource,
  validateCalorieLogNutrition,
} from './foodNutritionUtils';
import {
  computeCircularBedtimeStats,
  computeCircularClockMean,
  computeElapsedMinutes,
  computeSleepEfficiencyPct,
  computeSleepStageTotals,
  estimateSleepDurationFromBedWake,
  isValidClockHHMM,
  isValidDateKey,
  resolveSleepDateKey,
  validateSleepLog,
} from './sleepUtils';

test('legacy CalorieLog without Stage 12 optional fields remains valid', () => {
  const legacy: CalorieLog = {
    logId: 'cal_legacy_1',
    ownerId: 'userA',
    dateKey: '2026-12-20',
    label: 'Jollof rice and chicken',
    entryType: 'intake',
    calories: 640,
    category: 'Lunch',
    portion: '1 plate',
    notes: 'Home cooked',
  };

  const result = validateCalorieLogNutrition(legacy);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
  assert.equal(isActualConsumptionTime(legacy), false);
});

test('CalorieLog optional nutrition fields accept valid values including label_reported and mixed provenance', () => {
  const modern: CalorieLog = {
    logId: 'cal_stage12_1',
    ownerId: 'userA',
    dateKey: '2026-12-21',
    label: 'Greek yogurt bowl',
    entryType: 'intake',
    calories: 320,
    category: 'Breakfast',
    portion: '1 bowl',
    notes: '',
    timeHHMM: '08:15',
    timeSource: 'user_reported',
    nutritionSource: 'label_reported',
    nutritionConfidence: 'high',
    ingredients: ['Greek yogurt', 'Blueberries', 'Chia seeds'],
    macros: {
      proteinG: 22,
      carbsG: 28,
      sugarG: 9,
    },
    macroSources: {
      proteinG: 'label_reported',
      carbsG: 'ai_estimated',
      sugarG: 'label_reported',
    },
    foodGroupTags: ['dairy', 'fruit', 'seeds'],
  };

  const result = validateCalorieLogNutrition(modern);
  assert.equal(result.valid, true, result.errors.join('; '));
  assert.equal(resolveEffectiveMacroSource(modern, 'proteinG'), 'label_reported');
  assert.equal(resolveEffectiveMacroSource(modern, 'carbsG'), 'ai_estimated');
  assert.equal(resolveEffectiveMacroSource(modern, 'fatG'), 'label_reported');
  assert.equal(isActualConsumptionTime(modern), true);
});

test('CalorieLog validation rejects label_verified, unexpected fields, unpaired time fields, and orphaned macroSources', () => {
  const invalid = {
    logId: 'cal_bad_1',
    ownerId: 'userA',
    dateKey: '2026-12-21',
    label: 'Protein bar',
    entryType: 'intake' as const,
    calories: 210,
    category: 'Snack' as const,
    portion: '1 bar',
    notes: '',
    timeHHMM: '14:30',
    nutritionSource: 'label_verified' as unknown as CalorieLog['nutritionSource'],
    nutritionConfidence: 'certain' as unknown as CalorieLog['nutritionConfidence'],
    macros: { proteinG: 20, extraMicro: 5 } as unknown as CalorieLog['macros'],
    macroSources: {
      proteinG: 'label_verified',
      fatG: 'user_entered',
    } as unknown as CalorieLog['macroSources'],
    isVerified: true,
  };

  const result = validateCalorieLogNutrition(invalid);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.includes('unexpected field: isVerified')));
  assert.ok(result.errors.some((e) => e.includes('timeHHMM and timeSource must be provided together')));
  assert.ok(result.errors.some((e) => e.includes('nutritionSource')));
  assert.ok(result.errors.some((e) => e.includes('nutritionConfidence')));
  assert.ok(result.errors.some((e) => e.includes('unexpected macro field: extraMicro')));
  assert.ok(result.errors.some((e) => e.includes('macroSources.proteinG')));
  assert.ok(result.errors.some((e) => e.includes('macroSources.fatG requires macros.fatG')));
});

test('timeSource distinguishes user_reported from logged_at and estimated_slot', () => {
  assert.equal(isActualConsumptionTime({ timeHHMM: '12:30', timeSource: 'user_reported' }), true);
  assert.equal(isActualConsumptionTime({ timeHHMM: '22:15', timeSource: 'logged_at' }), false);
  assert.equal(isActualConsumptionTime({ timeHHMM: '13:00', timeSource: 'estimated_slot' }), false);
  assert.equal(isActualConsumptionTime({ timeHHMM: '25:00', timeSource: 'user_reported' }), false);
});

test('ingredient and foodGroupTag limits and normalization are enforced', () => {
  const tooManyIngredients = Array.from({ length: MAX_INGREDIENTS + 1 }, (_, i) => `ing_${i}`);
  const longIngredient = 'a'.repeat(MAX_INGREDIENT_LENGTH + 1);
  const tooManyTags = Array.from({ length: MAX_FOOD_GROUP_TAGS + 1 }, (_, i) => `tag_${i}`);
  const longTag = 'b'.repeat(MAX_FOOD_GROUP_TAG_LENGTH + 1);

  const badCheck = validateCalorieLogNutrition({
    ingredients: tooManyIngredients,
    foodGroupTags: tooManyTags,
  });
  assert.equal(badCheck.valid, false);
  assert.ok(badCheck.errors.some((e) => e.includes('ingredients exceeds maximum of 12')));
  assert.ok(badCheck.errors.some((e) => e.includes('foodGroupTags exceeds maximum of 6')));

  const badLengths = validateCalorieLogNutrition({
    ingredients: [longIngredient],
    foodGroupTags: [longTag],
  });
  assert.equal(badLengths.valid, false);
  assert.ok(badLengths.errors.some((e) => e.includes('40 characters')));
  assert.ok(badLengths.errors.some((e) => e.includes('24 characters')));

  const normalizedIngredients = normalizeIngredients([
    '  Olive   oil ',
    'olive oil',
    '',
    ...Array.from({ length: 15 }, (_, i) => `Item ${i} ${'x'.repeat(50)}`),
  ]);
  assert.ok(normalizedIngredients);
  assert.equal(normalizedIngredients.length, MAX_INGREDIENTS);
  assert.equal(normalizedIngredients[0], 'Olive oil');
  assert.ok(normalizedIngredients.every((item) => item.length <= MAX_INGREDIENT_LENGTH));

  const normalizedTags = normalizeFoodGroupTags([
    '  Whole Grains ',
    'whole grains',
    ...Array.from({ length: 10 }, (_, i) => `tag-${i}-${'y'.repeat(30)}`),
  ]);
  assert.ok(normalizedTags);
  assert.equal(normalizedTags.length, MAX_FOOD_GROUP_TAGS);
  assert.equal(normalizedTags[0], 'whole grains');
  assert.ok(normalizedTags.every((tag) => tag.length <= MAX_FOOD_GROUP_TAG_LENGTH));
});

test('partial macro normalization preserves explicit zero and excludes missing/invalid values', () => {
  const { macros, invalidFields, unknownFields } = normalizeMacros({
    proteinG: 28.44,
    sugarG: 0,
    carbsG: null,
    fatG: -3,
    fiberG: 250,
    sodiumMg: 640.7,
    calories: 500,
    omega3: 2,
  });

  assert.deepEqual(macros, {
    proteinG: 28.4,
    sugarG: 0,
    sodiumMg: 641,
  });
  assert.equal('carbsG' in (macros ?? {}), false);
  assert.deepEqual(invalidFields.sort(), ['carbsG', 'fatG', 'fiberG']);
  assert.deepEqual(unknownFields.sort(), ['calories', 'omega3']);

  const { macroSources, invalidFields: badSrc, orphanedFields } = normalizeMacroSources(
    {
      proteinG: 'label_reported',
      sugarG: 'label_verified',
      carbsG: 'user_entered',
      sodiumMg: 'ai_estimated',
    },
    macros
  );
  assert.deepEqual(macroSources, {
    proteinG: 'label_reported',
    sodiumMg: 'ai_estimated',
  });
  assert.deepEqual(badSrc, ['sugarG']);
  assert.deepEqual(orphanedFields, ['carbsG']);
});

test('partial macro aggregation excludes missing values, burn logs, and returns null when unreported', () => {
  const logs: Array<
    Pick<CalorieLog, 'entryType' | 'macros' | 'nutritionSource' | 'macroSources'>
  > = [
    {
      entryType: 'intake',
      nutritionSource: 'label_reported',
      macros: { proteinG: 30, sugarG: 0 },
    },
    {
      entryType: 'intake',
      nutritionSource: 'ai_estimated',
      macros: { proteinG: 20, carbsG: 45 },
      macroSources: { proteinG: 'user_entered', carbsG: 'ai_estimated' },
    },
    {
      entryType: 'intake',
      // Legacy meal with no macros
    },
    {
      entryType: 'burn',
      // Burn log must not pollute intake macro coverage
      macros: { proteinG: 99 },
    },
  ];

  const agg = aggregatePartialMacros(logs);
  assert.equal(agg.intakeLogCount, 3);
  assert.equal(agg.logsWithAnyMacro, 2);

  assert.equal(agg.byField.proteinG.total, 50);
  assert.equal(agg.byField.proteinG.averagePerReported, 25);
  assert.equal(agg.byField.proteinG.reportedCount, 2);
  assert.equal(agg.byField.proteinG.missingCount, 1);
  assert.equal(agg.byField.proteinG.coveragePct, 66.7);
  assert.deepEqual(agg.byField.proteinG.sourceCounts, {
    label_reported: 1,
    user_entered: 1,
  });

  // Explicit zero counts as reported
  assert.equal(agg.byField.sugarG.total, 0);
  assert.equal(agg.byField.sugarG.averagePerReported, 0);
  assert.equal(agg.byField.sugarG.reportedCount, 1);
  assert.equal(agg.byField.sugarG.missingCount, 2);

  // Completely unreported nutrients stay null, never 0
  assert.equal(agg.byField.fatG.total, null);
  assert.equal(agg.byField.fatG.averagePerReported, null);
  assert.equal(agg.byField.fatG.reportedCount, 0);
  assert.equal(agg.byField.fatG.missingCount, 3);
  assert.equal(agg.byField.fatG.coveragePct, 0);
});

test('sleep midnight crossing, manual estimation, and circular bedtime calculations are accurate', () => {
  assert.equal(computeElapsedMinutes('23:30', '06:45'), 435);
  assert.equal(computeElapsedMinutes('13:15', '14:00'), 45);
  assert.equal(computeElapsedMinutes('23:00', '23:00'), 0);
  assert.equal(computeElapsedMinutes('24:00', '06:00'), null);

  const estimate = estimateSleepDurationFromBedWake(435);
  assert.ok(estimate);
  assert.equal(estimate.timeInBedMinutes, 435);
  assert.equal(estimate.durationMinutes, 392);
  assert.equal(estimate.durationSource, 'estimated_from_bed_wake');
  assert.equal(computeSleepEfficiencyPct(392, 435), 90.1);

  assert.equal(computeCircularClockMean(['23:30', '00:30']), '00:00');
  assert.equal(computeCircularClockMean(['23:00', '01:00']), '00:00');
  assert.equal(computeCircularClockMean(['22:00', '23:00', '00:00']), '23:00');
  assert.equal(computeCircularClockMean(['00:00', '12:00']), null);

  const stats = computeCircularBedtimeStats(['23:30', '00:30']);
  assert.ok(stats);
  assert.equal(stats.meanHHMM, '00:00');
  assert.equal(stats.count, 2);
  assert.ok(stats.circularStdMin > 25 && stats.circularStdMin < 35);
});

test('nap vs overnight sleep dateKey semantics and calendar/clock validation', () => {
  assert.equal(
    resolveSleepDateKey({ wakeDateKey: '2026-12-22', napDateKey: '2026-12-21', isNap: false }),
    '2026-12-22'
  );
  assert.equal(
    resolveSleepDateKey({ wakeDateKey: '2026-12-22', napDateKey: '2026-12-21', isNap: true }),
    '2026-12-21'
  );
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(isValidDateKey('2026-12-22'), true);
  assert.equal(isValidClockHHMM('00:00'), true);
  assert.equal(isValidClockHHMM('23:59'), true);
  assert.equal(isValidClockHHMM('24:00'), false);
  assert.equal(isValidClockHHMM('12:60'), false);
  assert.equal(isValidClockHHMM('9:30'), false);
});

test('SleepLog validation accepts valid manual and wearable records without fabricating stages', () => {
  const manualSleep: SleepLog = {
    sleepId: 'slp_manual_1',
    ownerId: 'userA',
    dateKey: '2026-12-22',
    bedtimeHHMM: '23:30',
    wakeTimeHHMM: '06:45',
    timeInBedMinutes: 435,
    durationMinutes: 392,
    durationSource: 'estimated_from_bed_wake',
    qualityRating: 4,
    isNap: false,
    source: 'manual',
    notes: 'Felt rested',
  };
  assert.deepEqual(validateSleepLog(manualSleep), { valid: true, errors: [] });
  assert.equal(computeSleepStageTotals(manualSleep.stages).hasStages, false);

  const wearableSleep: SleepLog = {
    sleepId: 'slp_hk_1',
    ownerId: 'userA',
    dateKey: '2026-12-22',
    bedtimeHHMM: '23:00',
    wakeTimeHHMM: '07:00',
    timeInBedMinutes: 480,
    durationMinutes: 440,
    durationSource: 'wearable_measured',
    stages: { remMin: 95, deepMin: 85, lightMin: 260, awakeMin: 40 },
    awakeningsCount: 2,
    source: 'healthkit',
  };
  assert.deepEqual(validateSleepLog(wearableSleep), { valid: true, errors: [] });
  assert.deepEqual(computeSleepStageTotals(wearableSleep.stages), {
    asleepStageMin: 440,
    awakeStageMin: 40,
    totalStageMin: 480,
    hasStages: true,
  });
});

test('SleepLog validation rejects invalid times, durations, stage totals, source spoofing, and ghost fields', () => {
  const badSleep = {
    sleepId: 'bad..id',
    ownerId: 'userA',
    dateKey: '2026-02-30',
    bedtimeHHMM: '23:30',
    wakeTimeHHMM: '06:45',
    timeInBedMinutes: 400, // does not match 435
    durationMinutes: 420, // exceeds timeInBedMinutes
    durationSource: 'wearable_measured', // disallowed for manual
    source: 'manual',
    stages: { remMin: 200, deepMin: 200, lightMin: 50, awakeMin: 20 },
    qualityRating: 4.5,
    awakeningsCount: 99,
    ghostField: 'nope',
  } as Record<string, unknown>;

  const res = validateSleepLog(badSleep);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.includes('unexpected field: ghostField')));
  assert.ok(res.errors.some((e) => e.includes('sleepId')));
  assert.ok(res.errors.some((e) => e.includes('dateKey')));
  assert.ok(res.errors.some((e) => e.includes('does not match elapsed interval')));
  assert.ok(res.errors.some((e) => e.includes('durationMinutes cannot exceed timeInBedMinutes')));
  assert.ok(res.errors.some((e) => e.includes('is not allowed for source "manual"')));
  assert.ok(res.errors.some((e) => e.includes('asleep stages')));
  assert.ok(res.errors.some((e) => e.includes('qualityRating')));
  assert.ok(res.errors.some((e) => e.includes('awakeningsCount')));

  const emptyStages = validateSleepLog({
    sleepId: 'slp_empty_stage',
    ownerId: 'userA',
    dateKey: '2026-12-22',
    bedtimeHHMM: '23:00',
    wakeTimeHHMM: '06:00',
    timeInBedMinutes: 420,
    durationMinutes: 378,
    durationSource: 'estimated_from_bed_wake',
    source: 'manual',
    stages: {},
  });
  assert.equal(emptyStages.valid, false);
  assert.ok(emptyStages.errors.some((e) => e.includes('stages must include at least one stage')));
});

test('firestore.rules and firebase-blueprint.json enforce Stage 12 food & sleep security invariants', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
  ) as {
    entities: Record<string, { properties: Record<string, unknown>; required: string[] }>;
    firestore: Record<string, unknown>;
  };

  // Never claim label_verified anywhere in rules or blueprint
  assert.equal(rulesText.includes('label_verified'), false);
  assert.equal(JSON.stringify(blueprint).includes('label_verified'), false);
  assert.equal(rulesText.includes("'label_reported'"), true);

  // Blueprint registers new SleepLog entity & path and extends CalorieLog
  assert.ok(blueprint.entities.CalorieLog.properties.macroSources);
  assert.ok(blueprint.entities.CalorieLog.properties.timeSource);
  assert.ok(blueprint.entities.SleepLog);
  assert.ok(blueprint.firestore['/users/{userId}/sleepLogs/{sleepId}']);

  // Firestore rules enforce strict CalorieLog + SleepLog contracts
  assert.ok(rulesText.includes("match /sleepLogs/{sleepId}"));
  assert.ok(rulesText.includes("isValidSleepLog(incoming(), userId, sleepId)"));
  assert.ok(rulesText.includes("isValidSleepSourcePair(data.source, data.durationSource)"));
  assert.ok(rulesText.includes("isValidSleepStages(data.stages, data.durationMinutes, data.timeInBedMinutes)"));
  assert.ok(rulesText.includes("incoming().ownerId == existing().ownerId"));
  assert.ok(rulesText.includes("incoming().sleepId == existing().sleepId"));
  assert.ok(rulesText.includes("allow list: if isOwner(userId) && resource.data.ownerId == request.auth.uid;"));
  assert.ok(rulesText.includes("isValidIngredientList(data.ingredients)"));
  assert.ok(rulesText.includes("isValidFoodGroupTagList(data.foodGroupTags)"));
  assert.ok(rulesText.includes("isValidMacroNutrients(data.macros)"));
  assert.ok(rulesText.includes("isValidMacroSources(data.macroSources, data)"));
  assert.ok(rulesText.includes("(('timeHHMM' in data) == ('timeSource' in data))"));
  assert.ok(rulesText.includes("data.durationMinutes <= data.timeInBedMinutes"));
  assert.ok(rulesText.includes("incoming().updatedAt == request.time"));
});
