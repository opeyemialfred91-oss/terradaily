import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildSageTelemetrySlides, BuildSageSlidesInput } from './sageSlides';

function makeBaseInput(
  overrides: Partial<BuildSageSlidesInput> = {}
): BuildSageSlidesInput {
  return {
    callName: 'Ada',
    age: 29,
    period: 'morning',
    todayKey: '2026-12-25',
    steps: 4200,
    stepGoal: 10000,
    distanceKm: 3.1,
    yesterdaySteps: 4000,
    caloriesTaken: 650,
    caloriesBurnt: 320,
    waterIntakeMl: 900,
    waterGoalMl: 2500,
    screenMinutes: 45,
    dailyScreenLimitMin: 240,
    mobileDataMb: 120,
    dailyDataCapMb: 2048,
    wifiDataMb: 400,
    affirmation: 'Breathe steadily.',
    affirmationDateKey: '2026-12-25',
    tasks: [],
    weather: null,
    onboardingGoals: ['calories', 'checkup'],
    ...overrides,
  };
}

test('buildSageTelemetrySlides highlights body measurement BMI slide first when hasBodyMeasurements is false', () => {
  const slides = buildSageTelemetrySlides(
    makeBaseInput({ hasBodyMeasurements: false })
  );
  const bodySlide = slides.find((s) => s.id === 'body');
  assert.ok(bodySlide, 'Expected body measurement prompt slide');
  assert.equal(slides[0]?.id, 'body');
  assert.equal(bodySlide.targetTab, 'health');
  assert.equal(bodySlide.focusId, 'body-metrics-calculator');
  assert.equal(bodySlide.actionLabel, 'Enter Body Measurements');
  assert.match(bodySlide.headline, /BMI/i);
});

test('buildSageTelemetrySlides omits body measurement prompt slide once body measurements exist', () => {
  const slides = buildSageTelemetrySlides(
    makeBaseInput({ hasBodyMeasurements: true })
  );
  assert.equal(
    slides.some((s) => s.id === 'body'),
    false
  );
});

test('OnboardingFlow includes optional body measurements without forbidden generic location strings', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/OnboardingFlow.tsx'),
    'utf8'
  );
  assert.match(source, /Body Measurements \(Optional\)/);
  assert.match(source, /Estimated BMI:/);
  assert.doesNotMatch(source, /Current Location|GPS Area/);
});

test('Logging components expose short-timed Added confirmation UI', () => {
  const hydrationSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/HydrationTrackerCard.tsx'),
    'utf8'
  );
  const sensorsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/HealthSensorsView.tsx'),
    'utf8'
  );
  const bodySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/BodyMetricsCalculator.tsx'),
    'utf8'
  );

  assert.match(hydrationSrc, /addedFeedback/);
  assert.match(hydrationSrc, /Added — ready for next drink/);
  assert.match(sensorsSrc, /quickWaterAdded/);
  assert.match(bodySrc, /addedFeedback/);
});
