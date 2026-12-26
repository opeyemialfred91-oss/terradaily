import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANNOUNCEMENT_TICKER_DURATION_MS,
  buildStatusTickerQueue,
  WEATHER_TICKER_DURATION_MS,
} from './statusTicker';

test('low calories with optimal hydration pairs fluid-good note and meal timetable follow-up after 60s weather', () => {
  assert.equal(WEATHER_TICKER_DURATION_MS, 60_000);
  assert.equal(ANNOUNCEMENT_TICKER_DURATION_MS, 30_000);
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy in Mile 12, Nigeria',
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'low',
    hydrationStatus: 'optimal',
  });

  assert.equal(queue[0].target, 'weather');
  assert.equal(queue[0].durationMs, WEATHER_TICKER_DURATION_MS);
  assert.equal(queue[1].id, 'fluid-good-low-energy');
  assert.equal(queue[1].durationMs, ANNOUNCEMENT_TICKER_DURATION_MS);
  assert.match(queue[1].text, /Fluid level is looking good/i);
  assert.equal(queue[2].id, 'check-meal-timetable');
  assert.equal(queue[2].durationMs, ANNOUNCEMENT_TICKER_DURATION_MS);
  assert.match(queue[2].text, /meal timetable.*Fortee06/i);
});

test('low calories with low water shows low-calories + timetable follow-up then weather then drink water note', () => {
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy',
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'low',
    hydrationStatus: 'too_small',
  });

  assert.deepEqual(
    queue.map((q) => q.id),
    ['weather-0', 'low-calories', 'check-meal-timetable', 'weather-1', 'low-water']
  );
  assert.match(queue[4].text, /drink some water, Fortee06/i);
});

test('good energy with low water shows energy-good-low-water note', () => {
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy',
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'balanced',
    hydrationStatus: 'too_small',
  });

  assert.equal(queue[1].id, 'energy-good-low-water');
  assert.match(queue[1].text, /Energy is looking good.*hydration/i);
});

test('all optimal data shows positive optimal health note with user nickname', () => {
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy',
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'balanced',
    hydrationStatus: 'optimal',
  });

  assert.equal(queue.length, 2);
  assert.equal(queue[1].id, 'optimal-all');
  assert.equal(queue[1].tone, 'positive');
  assert.match(queue[1].text, /Your health is optimal, Fortee06/i);
});

test('missing body measurements adds Health & Body prompt and prevents optimal-all badge', () => {
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy',
    callName: 'Fortee06',
    hasBodyMeasurements: false,
    calorieBand: 'balanced',
    hydrationStatus: 'optimal',
  });

  assert.equal(
    queue.some((q) => q.id === 'optimal-all'),
    false
  );
  const bodyPrompt = queue.find((q) => q.id === 'missing-body-measurements');
  assert.ok(bodyPrompt);
  assert.equal(bodyPrompt.target, 'body');
  assert.equal(bodyPrompt.durationMs, ANNOUNCEMENT_TICKER_DURATION_MS);
  assert.match(bodyPrompt.text, /Health & Body/i);
});

test('works cleanly without weather text by cycling only health announcements', () => {
  const queue = buildStatusTickerQueue({
    weatherText: null,
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'balanced',
    hydrationStatus: 'optimal',
  });

  assert.equal(queue.length, 1);
  assert.equal(queue[0].id, 'optimal-all');
});

test('high calories with optimal hydration still rotates after 60s weather instead of getting stuck', () => {
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy in Mile 12, Nigeria',
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'high',
    hydrationStatus: 'optimal',
  });

  assert.deepEqual(
    queue.map((q) => q.id),
    ['weather-0', 'high-calories']
  );
  assert.equal(queue[0].durationMs, WEATHER_TICKER_DURATION_MS);
  assert.equal(queue[1].durationMs, ANNOUNCEMENT_TICKER_DURATION_MS);
  assert.match(queue[1].text, /running a bit high.*Fortee06/i);
});

test('high hydration above target range adds a calm easing-up note', () => {
  const queue = buildStatusTickerQueue({
    weatherText: '28°C Partly Cloudy',
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'balanced',
    hydrationStatus: 'too_much',
  });

  assert.deepEqual(
    queue.map((q) => q.id),
    ['weather-0', 'high-water']
  );
  assert.match(queue[1].text, /above your target range.*Fortee06/i);
});

test('tailors calorie ticker messaging for reduce and increase calorieGoalMode', () => {
  const reduceHigh = buildStatusTickerQueue({
    weatherText: null,
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'high',
    calorieGoalMode: 'reduce',
    hydrationStatus: 'optimal',
  });
  assert.match(reduceHigh[0].text, /trim goal.*deficit/i);

  const increaseLow = buildStatusTickerQueue({
    weatherText: null,
    callName: 'Fortee06',
    hasBodyMeasurements: true,
    calorieBand: 'low',
    calorieGoalMode: 'increase',
    hydrationStatus: 'optimal',
  });
  assert.match(increaseLow[0].text, /calorie surplus goal/i);
});
