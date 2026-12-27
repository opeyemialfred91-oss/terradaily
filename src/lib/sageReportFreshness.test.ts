import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analysisClaimsNoMealsLogged,
  buildSageReportSnapshotMeta,
  evaluateSageReportFreshness,
} from './sageReportFreshness.ts';
import type {
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
} from '../types/telemetry.ts';

function makeAnalysis(overrides: Partial<HealthAdvisorAnalysis> = {}): HealthAdvisorAnalysis {
  return {
    overallStatus: 'attention',
    headline: "Hi Fortee06, let's catch up on rest and nourishment.",
    summary:
      "Your body has been running on a shorter amount of sleep recently, and we haven't logged any meals yet today.",
    detectedFlags: [
      {
        metric: 'Energy',
        severity: 'warning',
        observation:
          'With no meals logged yet, your body might need some wholesome fuel to keep going strong.',
      },
    ],
    doMore: ['Enjoy a nourishing, balanced meal.'],
    doLess: ['Try not to skip meals.'],
    symptomFollowUpQuestions: [],
    professionalReminder: '',
    ...overrides,
  };
}

function makeTelemetry(overrides: Partial<HealthAdvisorTelemetry> = {}): HealthAdvisorTelemetry {
  return {
    preferredName: 'Fortee06',
    dateKey: '2026-12-27',
    bmi: 22.5,
    bmiCategory: 'Normal',
    whr: 0.82,
    whrRisk: 'Low Health Risk',
    bmrKcal: 1650,
    weightKg: 70,
    heightCm: 176,
    waistCm: 80,
    hipCm: 97,
    age: 29,
    sex: 'male',
    caloriesTaken: 0,
    stepCaloriesBurnt: 150,
    workoutCaloriesBurnt: 0,
    totalCaloriesBurnt: 1800,
    netCalories: -1800,
    totalSteps: 3000,
    dailyStepGoal: 8000,
    waterIntakeMl: 500,
    dailyWaterGoalMl: 2500,
    activeMinutes: 25,
    distanceKm: 2.1,
    avgHeartRate: 74,
    restingHeartRate: 62,
    liveHeartRate: null,
    totalScreenMinutes: 120,
    dailyScreenLimitMin: 240,
    continuousScreenMinutes: 20,
    totalMobileDataMb: 200,
    dailyDataCapMb: 1000,
    weeklyAvgSteps: 4500,
    weeklyAvgScreenMin: 180,
    topApps: [],
    flaggedMetrics: [],
    userBio: '',
    birthday: '',
    weatherCity: 'Lagos',
    weatherSummary: 'Hot 31°C',
    mealLogs: [],
    workoutLogs: [],
    ...overrides,
  } as HealthAdvisorTelemetry;
}

test('hides older-day Sage reports so yesterday text never masquerades as today', () => {
  const result = evaluateSageReportFreshness({
    reportDateKey: '2026-12-26',
    selectedDate: '2026-12-27',
    analysis: makeAnalysis(),
    savedMeta: null,
    liveTelemetry: makeTelemetry({ dateKey: '2026-12-27', caloriesTaken: 1400 }),
  });
  assert.equal(result.status, 'stale_day');
  assert.equal(result.shouldHideReport, true);
});

test('immediately detects and hides legacy report claiming "no meals logged" once user logs food', () => {
  const stale = makeAnalysis();
  assert.equal(analysisClaimsNoMealsLogged(stale), true);

  const result = evaluateSageReportFreshness({
    reportDateKey: '2026-12-27',
    selectedDate: '2026-12-27',
    analysis: stale,
    savedMeta: null,
    liveTelemetry: makeTelemetry({
      dateKey: '2026-12-27',
      caloriesTaken: 720,
      mealLogs: [{ label: 'Jollof rice (4 serving spoons)', calories: 360 } as never],
    }),
  });
  assert.equal(result.status, 'stale_telemetry');
  assert.equal(result.shouldHideReport, true);
  assert.match(result.reason ?? '', /720 kcal/);
});

test('flags updated meal/water totals after report snapshot and stays fresh when unchanged', () => {
  const baseTelemetry = makeTelemetry({
    caloriesTaken: 450,
    waterIntakeMl: 750,
    mealLogs: [{ label: 'Oatmeal', calories: 450 } as never],
  });
  const savedMeta = buildSageReportSnapshotMeta('rep_2026-12-27', baseTelemetry, 1000);
  const currentAnalysis = makeAnalysis({
    headline: 'Steady start to your day.',
    summary: 'You logged breakfast and water so far today.',
    detectedFlags: [],
  });

  const fresh = evaluateSageReportFreshness({
    reportDateKey: '2026-12-27',
    selectedDate: '2026-12-27',
    analysis: currentAnalysis,
    savedMeta,
    liveTelemetry: baseTelemetry,
  });
  assert.equal(fresh.status, 'fresh');
  assert.equal(fresh.shouldHideReport, false);

  const afterMeal = evaluateSageReportFreshness({
    reportDateKey: '2026-12-27',
    selectedDate: '2026-12-27',
    analysis: currentAnalysis,
    savedMeta,
    liveTelemetry: makeTelemetry({
      caloriesTaken: 1350,
      waterIntakeMl: 750,
      mealLogs: [
        { label: 'Oatmeal', calories: 450 } as never,
        { label: 'Jollof rice', calories: 900 } as never,
      ],
    }),
  });
  assert.equal(afterMeal.status, 'stale_telemetry');
  assert.equal(afterMeal.caloriesDelta, 900);
  assert.equal(afterMeal.shouldHideReport, false);
  assert.match(afterMeal.reason ?? '', /\+900 kcal/);
});
