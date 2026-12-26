import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWeatherAdvice } from './weatherService';

test('hot partly cloudy day with 0mm rain and 45% probability prioritizes sun/hydration over false rain alert', () => {
  const res = buildWeatherAdvice({
    city: 'Mile 12, Nigeria',
    temperatureC: 33,
    apparentTempC: 37,
    weatherCode: 2, // Partly Cloudy
    precipitationMm: 0,
    precipProbabilityPct: 45,
    windSpeedKmh: 12,
    uvIndex: 8,
  });

  assert.equal(res.needsUmbrella, false);
  assert.match(res.adviceTitle, /Sun & hydration advisory/i);
  assert.match(res.adviceMessage, /45% chance of a passing shower/i);
});

test('clear hot sky ignores moderate 65% probability when no rain is falling', () => {
  const res = buildWeatherAdvice({
    city: 'Mile 12, Nigeria',
    temperatureC: 34,
    apparentTempC: 38,
    weatherCode: 0, // Clear Sky
    precipitationMm: 0,
    precipProbabilityPct: 65,
    windSpeedKmh: 10,
    uvIndex: 9,
  });

  assert.equal(res.needsUmbrella, false);
  assert.match(res.adviceTitle, /Sun & hydration advisory/i);
});

test('actual rain WMO code or measurable rainfall still triggers umbrella alert even when warm', () => {
  const res = buildWeatherAdvice({
    city: 'Mile 12, Nigeria',
    temperatureC: 30,
    apparentTempC: 33,
    weatherCode: 61, // Rain
    precipitationMm: 1.4,
    precipProbabilityPct: 55,
    windSpeedKmh: 14,
    uvIndex: 3,
  });

  assert.equal(res.needsUmbrella, true);
  assert.match(res.adviceTitle, /Bring an umbrella/i);
});

test('strong forecast rain probability >= 70% triggers umbrella alert even before rain starts falling', () => {
  const res = buildWeatherAdvice({
    city: 'Mile 12, Nigeria',
    temperatureC: 29,
    apparentTempC: 32,
    weatherCode: 3, // Overcast / Partly Cloudy
    precipitationMm: 0,
    precipProbabilityPct: 72,
    windSpeedKmh: 18,
    uvIndex: 4,
  });

  assert.equal(res.needsUmbrella, true);
  assert.match(res.adviceTitle, /Bring an umbrella/i);
});

test('thunderstorm WMO code always triggers storm alert and umbrella', () => {
  const res = buildWeatherAdvice({
    city: 'Mile 12, Nigeria',
    temperatureC: 28,
    apparentTempC: 31,
    weatherCode: 95,
    precipitationMm: 0.5,
    precipProbabilityPct: 80,
    windSpeedKmh: 28,
    uvIndex: 2,
  });

  assert.equal(res.needsUmbrella, true);
  assert.match(res.adviceTitle, /Storm alert/i);
});
