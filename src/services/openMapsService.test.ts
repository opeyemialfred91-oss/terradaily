import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildSearchCacheKey,
  clearMapSearchCache,
  computeFreeOsmRoutes,
  createLatestRequestGuard,
  isValidMapCoordinate,
  normalizeSearchQuery,
  sanitizeSearchPlaces,
  searchOsmPlaces,
} from './openMapsService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('normalizeSearchQuery collapses extra whitespace', () => {
  assert.equal(normalizeSearchQuery('   Yaba   Lagos\tNigeria  '), 'Yaba Lagos Nigeria');
  assert.equal(normalizeSearchQuery('   '), '');
});

test('isValidMapCoordinate enforces finite WGS-84 bounds', () => {
  assert.equal(isValidMapCoordinate(6.5095, 3.3711), true);
  assert.equal(isValidMapCoordinate(-90, -180), true);
  assert.equal(isValidMapCoordinate(90, 180), true);
  assert.equal(isValidMapCoordinate(91, 3.37), false);
  assert.equal(isValidMapCoordinate(6.5, 181), false);
  assert.equal(isValidMapCoordinate(Number.NaN, 3.37), false);
  assert.equal(isValidMapCoordinate(6.5, Number.POSITIVE_INFINITY), false);
  assert.equal(isValidMapCoordinate('6.5', 3.37), false);
  assert.equal(isValidMapCoordinate(undefined, undefined), false);
});

test('buildSearchCacheKey normalizes case, whitespace, and ~1km origin bucket', () => {
  const a = buildSearchCacheKey('  Yaba  Lagos ', 6.50951, 3.37112);
  const b = buildSearchCacheKey('yaba lagos', 6.5101, 3.3724);
  const c = buildSearchCacheKey('yaba lagos', 6.6018, 3.3515);
  const globalKey = buildSearchCacheKey('yaba lagos');

  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(globalKey, 'yaba lagos::global,global');
});

test('sanitizeSearchPlaces filters invalid coords, blank names, and duplicates', () => {
  const cleaned = sanitizeSearchPlaces([
    { id: '1', name: 'Yaba', address: 'Lagos', category: 'suburb', lat: 6.5095, lng: 3.3711, distanceMeters: 420 },
    { id: '2', name: 'yaba', address: 'Duplicate case', category: 'suburb', lat: 6.50952, lng: 3.37111 },
    { id: '3', name: '   ', address: 'Blank', category: 'place', lat: 6.5, lng: 3.3 },
    { id: '4', name: 'Bad Lat', address: 'Oops', category: 'place', lat: 120, lng: 3.3 },
    { id: '5', name: 'Bad Lng', address: 'Oops', category: 'place', lat: 6.5, lng: Number.NaN },
    { id: '6', name: 'Ikeja', address: 'Lagos', category: 'city', lat: 6.6018, lng: 3.3515, distanceMeters: -10 },
    null,
  ]);

  assert.equal(cleaned.length, 2);
  assert.equal(cleaned[0].name, 'Yaba');
  assert.equal(cleaned[0].distanceMeters, 420);
  assert.equal(cleaned[1].name, 'Ikeja');
  assert.equal(cleaned[1].distanceMeters, undefined);
});

test('createLatestRequestGuard prevents stale out-of-order responses', () => {
  const guard = createLatestRequestGuard();
  const req1 = guard.next();
  const req2 = guard.next();
  assert.equal(guard.isCurrent(req1), false);
  assert.equal(guard.isCurrent(req2), true);

  guard.invalidate();
  assert.equal(guard.isCurrent(req2), false);
});

test('searchOsmPlaces returns empty array without fetching for <2 char queries', async () => {
  let called = 0;
  const results = await searchOsmPlaces(' y ', 6.5, 3.3, undefined, {
    fetchImpl: async () => {
      called += 1;
      return jsonResponse({ places: [] });
    },
  });
  assert.deepEqual(results, []);
  assert.equal(called, 0);
});

test('searchOsmPlaces retries HTTP 503 and surfaces server error message', async () => {
  let attempts = 0;
  await assert.rejects(
    () =>
      searchOsmPlaces('Yaba', 6.5, 3.3, undefined, {
        fetchImpl: async () => {
          attempts += 1;
          return jsonResponse(
            {
              places: [],
              degraded: true,
              error: 'Place search providers are temporarily unreachable. Please try again in a moment.',
            },
            503
          );
        },
      }),
    /temporarily unreachable/i
  );
  assert.equal(attempts, 2);
});

test('searchOsmPlaces throws retryable error when HTTP 200 payload is degraded and empty', async () => {
  await assert.rejects(
    () =>
      searchOsmPlaces('Ikeja', 6.5, 3.3, undefined, {
        fetchImpl: async () =>
          jsonResponse({
            places: [],
            degraded: true,
            error: 'Upstream geocoder unavailable.',
          }),
      }),
    /Upstream geocoder unavailable/i
  );
});

test('searchOsmPlaces handles HTML login redirects without returning fake empty results', async () => {
  await assert.rejects(
    () =>
      searchOsmPlaces('Unilag', 6.5, 3.3, undefined, {
        fetchImpl: async () =>
          new Response('<html><body>Sign in</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
      }),
    /sign-in\/refresh page/i
  );
});

test('searchOsmPlaces handles timeout aborts and network drops cleanly', async () => {
  let timeoutAttempts = 0;
  await assert.rejects(
    () =>
      searchOsmPlaces('Ikeja', 6.5, 3.3, undefined, {
        timeoutMs: 25,
        fetchImpl: async (_input, init) => {
          timeoutAttempts += 1;
          return await new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Timed out', 'AbortError'));
            });
          });
        },
      }),
    /took a bit too long/i
  );
  assert.equal(timeoutAttempts, 2);

  let dropAttempts = 0;
  await assert.rejects(
    () =>
      searchOsmPlaces('Yaba', 6.5, 3.3, undefined, {
        fetchImpl: async () => {
          dropAttempts += 1;
          throw new TypeError('Failed to fetch');
        },
      }),
    /Connection drop/i
  );
  assert.equal(dropAttempts, 2);
});

test('searchOsmPlaces caches non-empty results, dedupes in-flight calls, supports forceFresh, and isolates sibling aborts', async () => {
  clearMapSearchCache();
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  let resolveShared!: (res: Response) => void;

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    if (fetchCalls === 1) {
      return await new Promise<Response>((resolve) => {
        resolveShared = resolve;
      });
    }
    return jsonResponse({
      places: [{ id: 'yaba-fresh', name: 'Yaba', address: 'Lagos', category: 'suburb', lat: 6.5095, lng: 3.3711 }],
    });
  }) as typeof fetch;

  try {
    const controller1 = new AbortController();
    const p1 = searchOsmPlaces('Yaba', 6.5095, 3.3711, controller1.signal);
    const p2 = searchOsmPlaces('  yaba ', 6.5101, 3.3722);

    // Abort caller 1 — caller 2 must still receive the shared response.
    controller1.abort();
    await assert.rejects(() => p1, (err: unknown) => err instanceof DOMException && err.name === 'AbortError');

    resolveShared(
      jsonResponse({
        places: [{ id: 'yaba-1', name: 'Yaba', address: 'Lagos', category: 'suburb', lat: 6.5095, lng: 3.3711 }],
      })
    );
    const r2 = await p2;
    assert.equal(r2.length, 1);
    assert.equal(r2[0].id, 'yaba-1');
    assert.equal(fetchCalls, 1);

    // Cached hit avoids another network call.
    const r3 = await searchOsmPlaces('YABA', 6.5099, 3.3719);
    assert.equal(r3[0].id, 'yaba-1');
    assert.equal(fetchCalls, 1);

    // forceFresh bypasses cache.
    const r4 = await searchOsmPlaces('Yaba', 6.5095, 3.3711, undefined, { forceFresh: true });
    assert.equal(r4[0].id, 'yaba-fresh');
    assert.equal(fetchCalls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearMapSearchCache();
  }
});

test('searchOsmPlaces does not cache empty results or errors', async () => {
  clearMapSearchCache();
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;

  globalThis.fetch = (async () => {
    fetchCalls += 1;
    if (fetchCalls === 1) {
      return jsonResponse({ places: [] });
    }
    if (fetchCalls === 2) {
      return jsonResponse({ error: 'Temporary error' }, 500);
    }
    return jsonResponse({
      places: [{ id: 'u1', name: 'University of Lagos', address: 'Akoka, Yaba', category: 'university', lat: 6.5158, lng: 3.3898 }],
    });
  }) as typeof fetch;

  try {
    const empty = await searchOsmPlaces('University of Lagos', 6.51, 3.38);
    assert.deepEqual(empty, []);
    assert.equal(fetchCalls, 1);

    const recovered = await searchOsmPlaces('University of Lagos', 6.51, 3.38);
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].id, 'u1');
    // Second call hit 500 and retried once (call 3 succeeded).
    assert.equal(fetchCalls, 3);
  } finally {
    globalThis.fetch = originalFetch;
    clearMapSearchCache();
  }
});

test('computeFreeOsmRoutes validates coordinates before calling network and returns routes', async () => {
  let called = 0;
  await assert.rejects(
    () =>
      computeFreeOsmRoutes(
        { lat: Number.NaN, lng: 3.3711 },
        { lat: 6.6018, lng: 3.3515 },
        undefined,
        {
          fetchImpl: async () => {
            called += 1;
            return jsonResponse({ routes: {} });
          },
        }
      ),
    /Valid origin and destination coordinates/i
  );
  assert.equal(called, 0);

  const routes = await computeFreeOsmRoutes(
    { lat: 6.5095, lng: 3.3711 },
    { lat: 6.6018, lng: 3.3515 },
    undefined,
    {
      fetchImpl: async () => {
        called += 1;
        return jsonResponse({
          routes: {
            DRIVING: [
              {
                mode: 'DRIVING',
                routeIndex: 0,
                summary: 'Via Ikorodu Rd',
                distanceMeters: 12400,
                baseDurationSec: 1680,
                calibratedDurationSec: 1740,
                steps: ['Head north on Ikorodu Rd'],
                geometry: [
                  [3.3711, 6.5095],
                  [3.3515, 6.6018],
                ],
              },
            ],
          },
        });
      },
    }
  );
  assert.equal(called, 1);
  assert.equal(routes.DRIVING?.[0].distanceMeters, 12400);
});

test('WorldMapsView and server.ts uphold M3-2 immediate route preview and degraded search invariants', () => {
  const worldMapsSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/WorldMapsView.tsx'), 'utf8');
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');

  // Route panel must show immediately during loading and error states without clicking Guide Me, Lamy.
  assert.match(
    worldMapsSource,
    /destination\s*&&\s*\(lamyLiveActive\s*\|\|\s*liveNavUpdate\s*\|\|\s*activeRouteOption\s*\|\|\s*routesLoading\s*\|\|\s*Boolean\(routesError\)\)/
  );
  assert.match(worldMapsSource, /routeRequestGuardRef/);
  assert.match(worldMapsSource, /searchRequestGuardRef/);
  assert.match(worldMapsSource, /Retry Route/);
  assert.match(worldMapsSource, /handleSelectPlace[\s\S]*setRoutesByMode\(\{\}\)/);
  assert.match(worldMapsSource, /handleSelectPlace[\s\S]*setRoutesError\(null\)/);
  assert.match(worldMapsSource, /handleSelectPlace[\s\S]*setRoutesLoading\(true\)/);
  assert.match(worldMapsSource, /map\.getSource\('terra-route-legs'\)\s*\|\|\s*map\.isStyleLoaded\(\)/);

  // Typing in search input must not call computeFreeOsmRoutes.
  const searchInputMatch = worldMapsSource.match(/onChange=\{\(e\) => \{[\s\S]{0,300}\}\}/);
  assert.ok(searchInputMatch, 'Expected search input onChange handler');
  assert.doesNotMatch(searchInputMatch[0], /computeFreeOsmRoutes/);

  // Server must distinguish total upstream outages with HTTP 503 degraded response.
  assert.match(serverSource, /providerSuccessCount === 0/);
  assert.match(serverSource, /res\.status\(503\)\.json/);
  assert.match(serverSource, /mapSearchCache/);
});
