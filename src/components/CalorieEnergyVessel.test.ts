import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CalorieEnergyVessel,
  formatNetCaloriesValue,
  resolveCalorieEnergyState,
} from './CalorieEnergyVessel';
import { HYDRATION_VESSEL_PATHS } from './HydrationVessel';

test('formatNetCaloriesValue prefixes positive surpluses with + and preserves negative deficits', () => {
  assert.equal(formatNetCaloriesValue(450), '+450');
  assert.equal(formatNetCaloriesValue(0), '0');
  assert.equal(formatNetCaloriesValue(-920), '-920');
  assert.equal(formatNetCaloriesValue(1234.6), '+1,235');
});

test('resolveCalorieEnergyState maps empty, low, balanced, and high net calories accurately', () => {
  const empty = resolveCalorieEnergyState(0, false);
  assert.equal(empty.band, 'empty');
  assert.equal(empty.fillRatio, 0);
  assert.equal(empty.shortLabel, '—');

  const low = resolveCalorieEnergyState(-900, true);
  assert.equal(low.band, 'low');
  assert.equal(low.shortLabel, 'Low');
  assert.ok(low.fillRatio > 0 && low.fillRatio < 0.35);

  const balanced = resolveCalorieEnergyState(120, true);
  assert.equal(balanced.band, 'balanced');
  assert.equal(balanced.shortLabel, 'Balanced');
  assert.ok(balanced.fillRatio > 0.45 && balanced.fillRatio < 0.65);

  const high = resolveCalorieEnergyState(750, true);
  assert.equal(high.band, 'high');
  assert.equal(high.shortLabel, 'High');
  assert.ok(high.fillRatio > 0.7 && high.fillRatio <= 1);
});

test('CalorieEnergyVessel reuses gender-adaptive silhouettes and falls back to beaker', () => {
  const maleLow = renderToStaticMarkup(
    createElement(CalorieEnergyVessel, { netCalories: -800, hasData: true, gender: 'male' })
  );
  assert.match(maleLow, /data-vessel-shape="male"/);
  assert.match(maleLow, /data-energy-band="low"/);
  assert.match(maleLow, /role="meter"/);
  assert.ok(maleLow.includes(HYDRATION_VESSEL_PATHS.male));
  assert.match(maleLow, /red-600/);
  assert.match(maleLow, />Low</);

  const femaleHigh = renderToStaticMarkup(
    createElement(CalorieEnergyVessel, { netCalories: 600, hasData: true, gender: 'female' })
  );
  assert.match(femaleHigh, /data-vessel-shape="female"/);
  assert.match(femaleHigh, /data-energy-band="high"/);
  assert.ok(femaleHigh.includes(HYDRATION_VESSEL_PATHS.female));
  assert.match(femaleHigh, /orange-600/);
  assert.match(femaleHigh, />High</);

  const beakerBalanced = renderToStaticMarkup(
    createElement(CalorieEnergyVessel, { netCalories: 0, hasData: true, gender: 'non-binary' })
  );
  assert.match(beakerBalanced, /data-vessel-shape="beaker"/);
  assert.match(beakerBalanced, /data-energy-band="balanced"/);
  assert.doesNotMatch(beakerBalanced, /<svg/);
  assert.match(beakerBalanced, /amber-500/);
  assert.match(beakerBalanced, />Balanced</);
});

test('resolveCalorieEnergyState calibrates low/on-target/high bands for reduce and increase goals', () => {
  // Reduce net surplus: gentle deficit is On Target; deep crash is Too Low; surplus is Surplus
  const reduceTarget = resolveCalorieEnergyState(-350, true, 'reduce');
  assert.equal(reduceTarget.band, 'balanced');
  assert.equal(reduceTarget.shortLabel, 'On Target');

  const reduceTooLow = resolveCalorieEnergyState(-950, true, 'reduce');
  assert.equal(reduceTooLow.band, 'low');
  assert.equal(reduceTooLow.shortLabel, 'Too Low');

  const reduceSurplus = resolveCalorieEnergyState(250, true, 'reduce');
  assert.equal(reduceSurplus.band, 'high');
  assert.equal(reduceSurplus.shortLabel, 'Surplus');

  // Increase net surplus: healthy surplus is On Target; deficit/zero is Too Low; extreme >750 is Very High
  const increaseTarget = resolveCalorieEnergyState(400, true, 'increase');
  assert.equal(increaseTarget.band, 'balanced');
  assert.equal(increaseTarget.shortLabel, 'On Target');

  const increaseTooLow = resolveCalorieEnergyState(-50, true, 'increase');
  assert.equal(increaseTooLow.band, 'low');
  assert.equal(increaseTooLow.shortLabel, 'Too Low');

  const increaseTooHigh = resolveCalorieEnergyState(950, true, 'increase');
  assert.equal(increaseTooHigh.band, 'high');
  assert.equal(increaseTooHigh.shortLabel, 'Very High');
});

test('HomeHubView and App.tsx wire net calories, calorieGoalMode, and homeBmrKcal without touching HydrationVessel', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  const homeSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/HomeHubView.tsx'), 'utf8');

  assert.match(appSource, /const homeBmrKcal = useMemo/);
  assert.match(appSource, /<HomeHubView[\s\S]{0,1500}bmrKcal=\{homeBmrKcal\}/);
  assert.match(appSource, /calorieGoalMode=\{settings\.calorieGoalMode\}/);
  assert.match(homeSource, /net kcal/);
  assert.match(homeSource, /<CalorieEnergyVessel/);
  assert.match(homeSource, /<HydrationVessel/);
});
