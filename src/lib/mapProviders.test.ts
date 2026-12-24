import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { StyleSpecification } from 'maplibre-gl';
import {
  AWS_TERRARIUM_ATTRIBUTION,
  AWS_TERRARIUM_TILE_URL,
  buildActiveAttributionList,
  buildHybridMapStyle,
  buildSatelliteOnlyStyle,
  detectIsProduction,
  HYBRID_SATELLITE_SOURCE_ID,
  HYBRID_VECTOR_SOURCE_ID,
  isSatelliteSourceError,
  MAP_SURFACE_DESCRIPTORS,
  OPENFREEMAP_ATTRIBUTION,
  OPENFREEMAP_GLYPHS_URL,
  OPENFREEMAP_PLANET_TILEJSON,
  OPENFREEMAP_STYLES,
  resolveMapStyle,
  resolveSatelliteConfig,
  resolveStreetVectorProvider,
  resolveTerrainConfig,
  resolveVectorOverlayConfig,
  SATELLITE_AUTH_FAILED_NOTICE,
  SATELLITE_DEV_PREVIEW_NOTICE,
  SATELLITE_UNAVAILABLE_DEV_NOTICE,
  SATELLITE_UNAVAILABLE_PROD_NOTICE,
  TERRAIN_SOURCE_ID,
} from './mapProviders';

test('Map M1: defaults to OpenFreeMap vector styles with zero required API keys', () => {
  const city = resolveMapStyle({ surface: 'city3d', envOverride: {} });
  assert.equal(city.style, OPENFREEMAP_STYLES.liberty);
  assert.equal(city.streetProviderId, 'openfreemap');
  assert.equal(city.satelliteProviderId, null);
  assert.equal(city.isHybridLayered, false);
  assert.equal(city.requiresSatelliteCommercialKey, false);

  const night = resolveMapStyle({ surface: 'night3d', envOverride: {} });
  assert.equal(night.style, OPENFREEMAP_STYLES.dark);

  const streets = resolveMapStyle({ surface: 'streets', envOverride: {} });
  assert.equal(streets.style, OPENFREEMAP_STYLES.bright);
});

test('Map M1/M2A: authenticated providers are never activated without credentials', () => {
  assert.equal(
    resolveStreetVectorProvider({ VITE_MAP_STREET_PROVIDER: 'tomtom' }),
    'openfreemap'
  );
  assert.equal(
    resolveStreetVectorProvider({ VITE_MAP_STREET_PROVIDER: 'here' }),
    'openfreemap'
  );

  // Authenticated ArcGIS Static Basemap Tiles work in both dev and prod when keyed
  const satWithKey = resolveSatelliteConfig({
    VITE_ARCGIS_API_KEY: 'test-key-123',
    isProduction: true,
  });
  assert.equal(satWithKey.providerId, 'esri_arcgis_keyed');
  assert.equal(satWithKey.status, 'authenticated');
  assert.equal(satWithKey.available, true);
  assert.equal(satWithKey.commercialKeyConfigured, true);
  assert.equal(satWithKey.requiresCommercialKey, false);
  assert.equal(satWithKey.notice, null);
  assert.match(satWithKey.tileUrl || '', /static-map-tiles-api\.arcgis\.com/);
  assert.match(satWithKey.tileUrl || '', /token=test-key-123/);
  assert.match(satWithKey.attribution, /Powered by Esri/);
});

test('Map M2A: unauthenticated Esri World Imagery is strictly blocked in production and disabled by default in dev', () => {
  // Production detection must fail closed whenever MODE='production' even if PROD=false
  assert.equal(detectIsProduction({ PROD: true, MODE: 'development' }), true);
  assert.equal(detectIsProduction({ PROD: false, MODE: 'production' }), true);
  assert.equal(detectIsProduction({ PROD: false, MODE: 'development' }), false);

  // Production without key -> blocked (even if VITE_ENABLE_SATELLITE_PREVIEW=true!)
  const prodNoKey = resolveSatelliteConfig({ isProduction: true });
  assert.equal(prodNoKey.providerId, 'unavailable');
  assert.equal(prodNoKey.status, 'unavailable');
  assert.equal(prodNoKey.available, false);
  assert.equal(prodNoKey.tileUrl, null);
  assert.equal(prodNoKey.requiresCommercialKey, true);
  assert.equal(prodNoKey.notice, SATELLITE_UNAVAILABLE_PROD_NOTICE);

  const prodOptInIgnored = resolveSatelliteConfig({
    isProduction: true,
    VITE_ENABLE_SATELLITE_PREVIEW: 'true',
  });
  assert.equal(prodOptInIgnored.providerId, 'unavailable');
  assert.equal(prodOptInIgnored.available, false);
  assert.equal(prodOptInIgnored.tileUrl, null);
  assert.equal(prodOptInIgnored.notice, SATELLITE_UNAVAILABLE_PROD_NOTICE);

  // Direct style builders must reject unavailable configs
  const overlay = resolveVectorOverlayConfig({});
  assert.throws(() => buildSatelliteOnlyStyle(prodNoKey));
  assert.throws(() => buildHybridMapStyle(prodNoKey, overlay));

  // Production satellite & hybrid fall back gracefully to OpenFreeMap without Esri URLs
  for (const surface of ['satellite', 'hybrid'] as const) {
    for (const tier of [0, 1, 2]) {
      const resolved = resolveMapStyle({
        surface,
        tier,
        envOverride: {
          isProduction: true,
          VITE_ENABLE_SATELLITE_PREVIEW: 'true',
        },
      });
      const serialized =
        typeof resolved.style === 'string'
          ? resolved.style
          : JSON.stringify(resolved.style as StyleSpecification);
      assert.doesNotMatch(serialized, /arcgisonline\.com/i);
      assert.doesNotMatch(serialized, /static-map-tiles-api\.arcgis\.com/i);
      assert.equal(resolved.satelliteAvailable, false);
      assert.equal(resolved.satelliteStatus, 'unavailable');
      assert.equal(resolved.isHybridLayered, false);
      assert.equal(resolved.requiresSatelliteCommercialKey, true);
      assert.equal(resolved.notice, SATELLITE_UNAVAILABLE_PROD_NOTICE);
      assert.ok(resolved.attributions.includes(OPENFREEMAP_ATTRIBUTION));
      assert.equal(
        resolved.attributions.some((c) => /Esri/i.test(c)),
        false
      );
    }
  }

  // Dev without explicit opt-in -> disabled by default
  const devDefault = resolveSatelliteConfig({ isProduction: false });
  assert.equal(devDefault.providerId, 'unavailable');
  assert.equal(devDefault.status, 'unavailable');
  assert.equal(devDefault.available, false);
  assert.equal(devDefault.tileUrl, null);
  assert.equal(devDefault.notice, SATELLITE_UNAVAILABLE_DEV_NOTICE);

  // Dev with explicit VITE_ENABLE_SATELLITE_PREVIEW=true -> allowed as preview only
  const devPreview = resolveSatelliteConfig({
    isProduction: false,
    VITE_ENABLE_SATELLITE_PREVIEW: 'true',
  });
  assert.equal(devPreview.providerId, 'esri_public_preview');
  assert.equal(devPreview.status, 'dev_preview');
  assert.equal(devPreview.available, true);
  assert.equal(devPreview.requiresCommercialKey, true);
  assert.match(devPreview.tileUrl || '', /server\.arcgisonline\.com/);
  assert.equal(devPreview.notice, SATELLITE_DEV_PREVIEW_NOTICE);
  assert.match(devPreview.attribution, /Dev Preview Only/i);

  const devHybrid = resolveMapStyle({
    surface: 'hybrid',
    envOverride: {
      isProduction: false,
      VITE_ENABLE_SATELLITE_PREVIEW: 'true',
    },
  });
  assert.equal(devHybrid.isHybridLayered, true);
  assert.equal(devHybrid.satelliteStatus, 'dev_preview');
  assert.equal(devHybrid.satelliteAvailable, true);
  assert.equal(devHybrid.notice, SATELLITE_DEV_PREVIEW_NOTICE);
});

test('Map M2B: ArcGIS authentication failures are detected and fall back gracefully without Esri credits', () => {
  assert.deepEqual(
    isSatelliteSourceError({
      sourceId: HYBRID_SATELLITE_SOURCE_ID,
      error: { status: 401, message: 'Unauthorized' },
    }),
    { isSatellite: true, isAuthError: true }
  );
  assert.deepEqual(
    isSatelliteSourceError({
      error: {
        status: 403,
        url: 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/static/tile/14/7890/8340',
        message: 'Forbidden',
      },
    }),
    { isSatellite: true, isAuthError: true }
  );
  assert.deepEqual(
    isSatelliteSourceError({
      sourceId: 'composite',
      error: { status: 500, message: 'Internal Server Error' },
    }),
    { isSatellite: false, isAuthError: false }
  );

  for (const surface of ['satellite', 'hybrid'] as const) {
    const fallback = resolveMapStyle({
      surface,
      tier: 0,
      terrainEnabled: true,
      satelliteAuthFailed: true,
      envOverride: { VITE_ARCGIS_API_KEY: 'invalid-or-rejected-key', isProduction: true },
    });
    const serialized =
      typeof fallback.style === 'string'
        ? fallback.style
        : JSON.stringify(fallback.style as StyleSpecification);
    assert.doesNotMatch(serialized, /static-map-tiles-api\.arcgis\.com/i);
    assert.doesNotMatch(serialized, /arcgisonline\.com/i);
    assert.equal(fallback.satelliteAvailable, false);
    assert.equal(fallback.satelliteStatus, 'unavailable');
    assert.equal(fallback.isHybridLayered, false);
    assert.equal(fallback.notice, SATELLITE_AUTH_FAILED_NOTICE);
    assert.ok(fallback.attributions.includes(OPENFREEMAP_ATTRIBUTION));
    assert.ok(fallback.attributions.includes(AWS_TERRARIUM_ATTRIBUTION));
    assert.equal(
      fallback.attributions.some((c) => /Esri/i.test(c)),
      false
    );
  }
});

test('Map M1: Hybrid mode is genuinely layered with satellite raster base + transparent vector overlay', () => {
  const satellite = resolveSatelliteConfig({ VITE_ARCGIS_API_KEY: 'arc-key' });
  const overlay = resolveVectorOverlayConfig({});
  const hybridStyle = buildHybridMapStyle(satellite, overlay);

  assert.equal(hybridStyle.version, 8);
  assert.equal(hybridStyle.glyphs, OPENFREEMAP_GLYPHS_URL);

  const satSource = hybridStyle.sources[HYBRID_SATELLITE_SOURCE_ID];
  const vecSource = hybridStyle.sources[HYBRID_VECTOR_SOURCE_ID];
  assert.equal(satSource?.type, 'raster');
  assert.equal(vecSource?.type, 'vector');
  if (vecSource?.type === 'vector') {
    assert.equal(vecSource.url, OPENFREEMAP_PLANET_TILEJSON);
  }

  // First layer must be satellite raster base; no opaque background layer may cover it
  assert.equal(hybridStyle.layers[0]?.type, 'raster');
  assert.equal(
    hybridStyle.layers.some((l) => l.type === 'background'),
    false
  );

  // Must include both vector road lines and road/place symbol labels above imagery
  const layerIds = hybridStyle.layers.map((l) => l.id);
  assert.ok(layerIds.includes('hybrid-roads-primary'));
  assert.ok(layerIds.includes('hybrid-roads-secondary'));
  assert.ok(layerIds.includes('hybrid-roads-minor'));
  assert.ok(layerIds.includes('hybrid-road-labels'));
  assert.ok(layerIds.includes('hybrid-place-major'));
  assert.ok(layerIds.includes('hybrid-place-neighborhood'));

  // All hybrid symbol layers must reference OpenFreeMap verified Noto Sans font stack
  for (const layer of hybridStyle.layers) {
    if (layer.type === 'symbol') {
      const textFont = (layer.layout as Record<string, unknown> | undefined)?.['text-font'];
      assert.ok(Array.isArray(textFont));
      assert.match(String(textFont[0]), /^Noto Sans (Regular|Bold|Italic)$/);
    }
  }

  const resolvedHybrid = resolveMapStyle({
    surface: 'hybrid',
    tier: 0,
    terrainEnabled: true,
    envOverride: { VITE_ARCGIS_API_KEY: 'arc-key' },
  });
  assert.equal(resolvedHybrid.isHybridLayered, true);
  assert.equal(resolvedHybrid.satelliteProviderId, 'esri_arcgis_keyed');
  assert.equal(resolvedHybrid.streetProviderId, 'openfreemap');
  assert.equal(resolvedHybrid.requiresSatelliteCommercialKey, false);
});

test('Map M1: 3D terrain uses raster-dem AWS Terrarium by default and supports disable/override', () => {
  const defaultTerrain = resolveTerrainConfig({});
  assert.equal(defaultTerrain.enabled, true);
  assert.equal(defaultTerrain.providerId, 'aws_terrarium');
  assert.equal(defaultTerrain.sourceId, TERRAIN_SOURCE_ID);
  assert.equal(defaultTerrain.sourceSpec?.type, 'raster-dem');
  assert.equal(defaultTerrain.sourceSpec?.encoding, 'terrarium');
  assert.deepEqual(defaultTerrain.sourceSpec?.tiles, [AWS_TERRARIUM_TILE_URL]);
  assert.equal(defaultTerrain.attribution, AWS_TERRARIUM_ATTRIBUTION);

  const disabled = resolveTerrainConfig({ VITE_MAP_TERRAIN_ENABLED: 'false' });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.sourceSpec, null);

  const custom = resolveTerrainConfig({
    VITE_MAP_TERRAIN_URL: 'https://tiles.example.com/dem/{z}/{x}/{y}.png',
    VITE_MAP_TERRAIN_ENCODING: 'mapbox',
  });
  assert.equal(custom.enabled, true);
  assert.equal(custom.providerId, 'custom');
  assert.equal(custom.sourceSpec?.encoding, 'mapbox');
  assert.deepEqual(custom.sourceSpec?.tiles, [
    'https://tiles.example.com/dem/{z}/{x}/{y}.png',
  ]);
});

test('Map M1: attribution covers every active layer across street, hybrid, satellite, and terrain', () => {
  const cityCredits = buildActiveAttributionList({
    surface: 'city3d',
    terrainEnabled: true,
    envOverride: {},
  });
  assert.ok(cityCredits.includes(OPENFREEMAP_ATTRIBUTION));
  assert.ok(cityCredits.includes(AWS_TERRARIUM_ATTRIBUTION));

  const hybridCredits = buildActiveAttributionList({
    surface: 'hybrid',
    terrainEnabled: true,
    envOverride: { VITE_ARCGIS_API_KEY: 'arc-key' },
  });
  assert.ok(hybridCredits.some((c) => c.includes('Esri') && c.includes('Maxar')));
  assert.ok(hybridCredits.includes(OPENFREEMAP_ATTRIBUTION));
  assert.ok(hybridCredits.includes(AWS_TERRARIUM_ATTRIBUTION));

  const satNoTerrainPreview = buildActiveAttributionList({
    surface: 'satellite',
    terrainEnabled: false,
    envOverride: { isProduction: false, VITE_ENABLE_SATELLITE_PREVIEW: 'true' },
  });
  assert.ok(satNoTerrainPreview.some((c) => c.includes('Esri') && c.includes('Dev Preview Only')));
  assert.equal(satNoTerrainPreview.includes(AWS_TERRARIUM_ATTRIBUTION), false);

  const satNoKeyProd = buildActiveAttributionList({
    surface: 'satellite',
    terrainEnabled: false,
    envOverride: { isProduction: true },
  });
  assert.ok(satNoKeyProd.includes(OPENFREEMAP_ATTRIBUTION));
  assert.equal(
    satNoKeyProd.some((c) => /Esri/i.test(c)),
    false
  );
});

test('Map M1: fallback tiers stay valid without CARTO or tile.openstreetmap.org', () => {
  for (const desc of MAP_SURFACE_DESCRIPTORS) {
    for (const tier of [0, 1, 2]) {
      const res = resolveMapStyle({ surface: desc.id, tier, envOverride: {} });
      const serialized =
        typeof res.style === 'string'
          ? res.style
          : JSON.stringify(res.style as StyleSpecification);
      assert.doesNotMatch(serialized, /cartocdn\.com/i);
      assert.doesNotMatch(serialized, /tile\.openstreetmap\.org/i);
      assert.doesNotMatch(serialized, /World_Transportation/i);
      assert.doesNotMatch(serialized, /World_Boundaries_and_Places/i);
    }
  }
});

test('Map M1: static invariants — no hardcoded URLs in WorldMapsView, no Esri caching in vite.config.ts', () => {
  const root = process.cwd();
  const viewSrc = fs.readFileSync(
    path.join(root, 'src/components/WorldMapsView.tsx'),
    'utf8'
  );
  const viteSrc = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
  const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');

  assert.doesNotMatch(viewSrc, /cartocdn\.com/i);
  assert.doesNotMatch(viewSrc, /tile\.openstreetmap\.org/i);
  assert.doesNotMatch(viewSrc, /server\.arcgisonline\.com/i);
  assert.doesNotMatch(viewSrc, /tiles\.openfreemap\.org/i);
  assert.match(viewSrc, /from '\.\.\/lib\/mapProviders'/);
  assert.match(viewSrc, /map\.setTerrain\(/);
  assert.match(viewSrc, /handleToggleTerrain/);
  assert.match(viewSrc, /handleToggleBuildings/);
  assert.match(viewSrc, /initialResolved\.notice/);
  assert.match(viewSrc, /VITE_ENABLE_SATELLITE_PREVIEW/);
  assert.match(viewSrc, /isSatelliteSourceError/);
  assert.match(viewSrc, /satelliteAuthFailedRef/);

  // Workbox must cache only OpenFreeMap and AWS Terrarium, never Esri/ArcGIS tiles
  assert.match(viteSrc, /openfreemap-tiles-cache/);
  assert.match(viteSrc, /terrain-dem-cache/);
  assert.doesNotMatch(viteSrc, /arcgisonline|arcgis\.com/i);

  // Env placeholders present and empty (no secrets committed)
  assert.match(envExample, /^VITE_ARCGIS_API_KEY=$/m);
  assert.match(envExample, /^VITE_ENABLE_SATELLITE_PREVIEW=$/m);
  assert.match(envExample, /^VITE_MAP_STREET_PROVIDER=$/m);
  assert.match(envExample, /^VITE_MAP_TERRAIN_ENABLED=$/m);
  assert.match(envExample, /^TOMTOM_API_KEY=$/m);
  assert.match(envExample, /^HERE_API_KEY=$/m);
});
