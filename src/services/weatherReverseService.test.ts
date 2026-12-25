import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  calculateWeatherDistanceKm,
  clearWeatherReverseCacheForTests,
  formatResolvedWeatherCityLabel,
  isPlaceholderWeatherCity,
  isSpecificWeatherCityLabel,
  reverseGeocodeWeatherCity,
} from './weatherService';

test('formatResolvedWeatherCityLabel enforces City, Country and rejects country-only or placeholder labels', () => {
  assert.equal(formatResolvedWeatherCityLabel('Mile 12', 'Nigeria'), 'Mile 12, Nigeria');
  assert.equal(formatResolvedWeatherCityLabel('Ikeja', 'Nigeria'), 'Ikeja, Nigeria');
  assert.equal(formatResolvedWeatherCityLabel('London', 'United Kingdom'), 'London, United Kingdom');
  assert.equal(formatResolvedWeatherCityLabel('New York', 'United States'), 'New York, United States');
  assert.equal(formatResolvedWeatherCityLabel('Singapore', 'Singapore'), 'Singapore');
  assert.equal(formatResolvedWeatherCityLabel(undefined, 'Nigeria', 'Lagos'), 'Lagos, Nigeria');
  assert.equal(formatResolvedWeatherCityLabel('Current Location', 'Nigeria'), null);
  assert.equal(formatResolvedWeatherCityLabel('GPS Area', 'Nigeria'), null);
  assert.equal(formatResolvedWeatherCityLabel('', 'Nigeria'), null);
  assert.equal(formatResolvedWeatherCityLabel('Current Location', ''), null);

  const veryLongCity = 'Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch';
  const clamped = formatResolvedWeatherCityLabel(veryLongCity, 'United Kingdom of Great Britain');
  assert.ok(clamped !== null && clamped.length <= 80);
});

test('isPlaceholderWeatherCity and isSpecificWeatherCityLabel enforce specific City, Country alerts', () => {
  assert.equal(isPlaceholderWeatherCity('Current Location'), true);
  assert.equal(isPlaceholderWeatherCity(' current location '), true);
  assert.equal(isPlaceholderWeatherCity('GPS Area'), true);
  assert.equal(isPlaceholderWeatherCity('Current GPS'), true);
  assert.equal(isPlaceholderWeatherCity(''), true);
  assert.equal(isPlaceholderWeatherCity(null), true);
  assert.equal(isPlaceholderWeatherCity('Mile 12, Nigeria'), false);

  assert.equal(isSpecificWeatherCityLabel('Mile 12, Nigeria'), true);
  assert.equal(isSpecificWeatherCityLabel('London, United Kingdom'), true);
  assert.equal(isSpecificWeatherCityLabel('Singapore'), true);
  assert.equal(isSpecificWeatherCityLabel('Nigeria'), false);
  assert.equal(isSpecificWeatherCityLabel('GPS Area'), false);
  assert.equal(isSpecificWeatherCityLabel('Current GPS'), false);
  assert.equal(isSpecificWeatherCityLabel('Current Location'), false);
  assert.equal(isSpecificWeatherCityLabel(''), false);
});

test('calculateWeatherDistanceKm distinguishes local jitter from city-level movement', () => {
  const jitterKm = calculateWeatherDistanceKm(6.6018, 3.3515, 6.6028, 3.3522);
  assert.ok(jitterKm < 1.5);

  const crossCityKm = calculateWeatherDistanceKm(6.6018, 3.3515, 6.4281, 3.4219);
  assert.ok(crossCityKm > 15 && crossCityKm < 25);
});

test('reverseGeocodeWeatherCity caches successful city lookups, dedupes in-flight calls, and degrades safely on errors', async () => {
  clearWeatherReverseCacheForTests();
  let calls = 0;
  const mockOkFetch = (async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        city: 'Mile 12',
        country: 'Nigeria',
        label: 'Mile 12, Nigeria',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const [a, b] = await Promise.all([
    reverseGeocodeWeatherCity(6.605, 3.396, mockOkFetch),
    reverseGeocodeWeatherCity(6.6052, 3.3963, mockOkFetch),
  ]);
  assert.equal(a, 'Mile 12, Nigeria');
  assert.equal(b, 'Mile 12, Nigeria');
  assert.equal(calls, 1);

  const cachedHit = await reverseGeocodeWeatherCity(6.605, 3.396, mockOkFetch);
  assert.equal(cachedHit, 'Mile 12, Nigeria');
  assert.equal(calls, 1);

  clearWeatherReverseCacheForTests();
  const mockCountryOnlyFetch = (async () =>
    new Response(
      JSON.stringify({
        city: '',
        country: 'Nigeria',
        label: 'Nigeria',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as unknown as typeof fetch;
  assert.equal(await reverseGeocodeWeatherCity(6.605, 3.396, mockCountryOnlyFetch), null);

  clearWeatherReverseCacheForTests();
  const mockFailFetch = (async () =>
    new Response(JSON.stringify({ error: 'upstream down' }), {
      status: 503,
    })) as unknown as typeof fetch;
  const failed = await reverseGeocodeWeatherCity(51.5074, -0.1278, mockFailFetch);
  assert.equal(failed, null);
  assert.equal(await reverseGeocodeWeatherCity(999, 0, mockOkFetch), null);
});

test('App.tsx and OnboardingFlow.tsx never assign hardcoded Current Location or GPS Area strings', () => {
  const root = process.cwd();
  const stripLineComments = (src: string) => src.replace(/^\s*\/\/.*$/gm, '');
  const appSrc = stripLineComments(fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8'));
  const onboardingSrc = stripLineComments(
    fs.readFileSync(path.join(root, 'src/components/OnboardingFlow.tsx'), 'utf8')
  );
  assert.doesNotMatch(appSrc, /'Current Location'/);
  assert.doesNotMatch(appSrc, /'GPS Area'/);
  assert.doesNotMatch(onboardingSrc, /'Current Location'/);
});
