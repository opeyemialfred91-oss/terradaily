import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { StyleSpecification } from 'maplibre-gl';
import {
  AWS_TERRARIUM_ATTRIBUTION,
  AWS_TERRARIUM_TILE_URL,
  BASE_VECTOR_SOURCE_ID,
  buildActiveAttributionList,
  clearMapStyleCache,
  COMPOSED_LAYER_IDS,
  CONSTRUCTION_ROAD_CLASSES,
  detectIsProduction,
  EOX_S2_CLOUDLESS_ATTRIBUTION,
  EOX_S2_CLOUDLESS_TILE_URL,
  HYBRID_VECTOR_SOURCE_ID,
  identifyBaseVectorSourceId,
  loadComposedMapStyle,
  MAP_SURFACE_DESCRIPTORS,
  OPENFREEMAP_ATTRIBUTION,
  OPENFREEMAP_GLYPHS_URL,
  OPENFREEMAP_PLANET_TILEJSON,
  OPENFREEMAP_SPRITE_URL,
  OPENFREEMAP_STYLES,
  resolveMapStyle,
  resolveStreetVectorProvider,
  resolveTerrainConfig,
  resolveVectorOverlayConfig,
  SATELLITE_LAYER_ID,
  SATELLITE_SOURCE_ID,
  TERRAIN_SOURCE_ID,
  transformOpenFreeMapStyle,
} from './mapProviders';

function createLibertyLikeStyle(customAttribution?: string): StyleSpecification {
  return {
    version: 8,
    name: 'OpenFreeMap Liberty Fixture',
    sprite: OPENFREEMAP_SPRITE_URL,
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources: {
      [BASE_VECTOR_SOURCE_ID]: {
        type: 'vector',
        url: OPENFREEMAP_PLANET_TILEJSON,
        ...(customAttribution ? { attribution: customAttribution } : {}),
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f8fafc' } },
      {
        id: 'building',
        type: 'fill',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'building',
        minzoom: 13,
        maxzoom: 14,
        paint: { 'fill-color': '#e2e8f0' },
      },
      {
        id: 'building-3d',
        type: 'fill-extrusion',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'building',
        minzoom: 14,
        paint: { 'fill-extrusion-height': ['get', 'render_height'] },
      },
      {
        id: 'road_minor',
        type: 'line',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation',
        filter: ['==', ['get', 'class'], 'minor'],
        paint: {
          'line-color': '#fff',
          'line-width': ['interpolate', ['exponential', 1.2], ['zoom'], 13.5, 0, 14, 2.5, 20, 18],
        },
      },
      {
        id: 'road_service_track',
        type: 'line',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['service', 'track'], true, false],
        paint: {
          'line-color': '#fff',
          'line-width': ['interpolate', ['exponential', 1.2], ['zoom'], 15.5, 0, 16, 2, 20, 7.5],
        },
      },
      {
        id: 'boundary_3',
        type: 'line',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'boundary',
        minzoom: 5,
        filter: [
          'all',
          ['==', ['typeof', ['get', 'admin_level']], 'number'],
          ['>=', ['get', 'admin_level'], 3],
          ['<=', ['get', 'admin_level'], 6],
        ],
        paint: { 'line-color': '#94a3b8' },
      },
      {
        id: 'highway-name-minor',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation_name',
        minzoom: 15,
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'] },
      },
      {
        id: 'highway-name-path',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation_name',
        minzoom: 15.5,
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'] },
      },
      {
        id: 'poi_r1',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'poi',
        minzoom: 15,
        layout: { 'text-field': ['get', 'name'] },
      },
      {
        id: 'label_other',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'place',
        minzoom: 8,
        maxzoom: 14,
        layout: { 'text-field': ['get', 'name'] },
      },
    ],
  };
}

function createDarkLikeStyle(): StyleSpecification {
  return {
    version: 8,
    name: 'OpenFreeMap Dark Fixture',
    sprite: OPENFREEMAP_SPRITE_URL,
    glyphs: OPENFREEMAP_GLYPHS_URL,
    sources: {
      [BASE_VECTOR_SOURCE_ID]: {
        type: 'vector',
        url: OPENFREEMAP_PLANET_TILEJSON,
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#0b1220' } },
      {
        id: 'building',
        type: 'fill',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'building',
        minzoom: 12,
        paint: { 'fill-color': '#111827' },
      },
      {
        id: 'highway_minor',
        type: 'line',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation',
        minzoom: 8,
        paint: { 'line-color': '#1f2937' },
      },
      {
        id: 'highway_path',
        type: 'line',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation',
        minzoom: 15,
        paint: { 'line-color': '#334155' },
      },
      {
        id: 'highway_name_other',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'transportation_name',
        layout: { 'text-field': ['get', 'name'], 'symbol-spacing': 350 },
      },
      {
        id: 'boundary_state',
        type: 'line',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'boundary',
        filter: ['==', ['get', 'admin_level'], 4],
        paint: { 'line-color': '#475569' },
      },
      {
        id: 'place_other',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'place',
        maxzoom: 14,
        layout: { 'text-field': ['get', 'name'] },
      },
      {
        id: 'place_suburb',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'place',
        maxzoom: 15,
        layout: { 'text-field': ['get', 'name'] },
      },
      {
        id: 'place_city',
        type: 'symbol',
        source: BASE_VECTOR_SOURCE_ID,
        'source-layer': 'place',
        maxzoom: 14,
        layout: { 'text-field': ['get', 'name'] },
      },
    ],
  };
}

test('Map M1/M2-Final: defaults to OpenFreeMap vector styles with zero required API keys', () => {
  const city = resolveMapStyle({ surface: 'city3d', envOverride: {} });
  assert.equal(city.style, OPENFREEMAP_STYLES.liberty);
  assert.equal(city.baseVectorSourceId, BASE_VECTOR_SOURCE_ID);
  assert.equal(city.streetProviderId, 'openfreemap');
  assert.deepEqual(
    MAP_SURFACE_DESCRIPTORS.map((d) => d.id),
    ['city3d', 'night3d', 'streets', 'satellite']
  );

  const night = resolveMapStyle({ surface: 'night3d', envOverride: {} });
  assert.equal(night.style, OPENFREEMAP_STYLES.dark);

  const streets = resolveMapStyle({ surface: 'streets', envOverride: {} });
  assert.equal(streets.style, OPENFREEMAP_STYLES.bright);

  const satellite = resolveMapStyle({ surface: 'satellite', envOverride: {} });
  assert.equal(satellite.style, OPENFREEMAP_STYLES.liberty);
  assert.ok(satellite.attributions.includes(EOX_S2_CLOUDLESS_ATTRIBUTION));
  assert.ok(satellite.attributions.includes(OPENFREEMAP_ATTRIBUTION));
});

test('Map M3-1: transforms style JSON cleanly — street thresholds, construction roads, motorway names, and 2D building fallback', () => {
  const raw = createLibertyLikeStyle();
  const { style, baseVectorSourceId } = transformOpenFreeMapStyle(raw, 'city3d');

  assert.equal(baseVectorSourceId, BASE_VECTOR_SOURCE_ID);
  assert.equal(style.version, 8);

  // Original raw fixture remains unmutated
  assert.equal((raw.layers.find((l) => l.id === 'highway-name-minor') as { minzoom?: number }).minzoom, 15);
  assert.equal((raw.layers.find((l) => l.id === 'building') as { maxzoom?: number }).maxzoom, 14);

  // Lowered residential & path label thresholds
  const minorLabel = style.layers.find((l) => l.id === 'highway-name-minor') as { minzoom?: number };
  const pathLabel = style.layers.find((l) => l.id === 'highway-name-path') as { minzoom?: number };
  assert.ok((minorLabel.minzoom ?? 99) <= 13.2);
  assert.ok((pathLabel.minzoom ?? 99) <= 14.5);

  // 0px line-width floor eliminated for residential & service roads
  const minorLine = style.layers.find((l) => l.id === 'road_minor') as {
    paint?: { 'line-width'?: unknown[] };
  };
  assert.equal(minorLine.paint?.['line-width']?.[3], 12);
  assert.ok(Number(minorLine.paint?.['line-width']?.[4]) > 0);

  // Construction road & named motorway text layers added
  const construction = style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.roadConstruction) as {
    filter?: unknown;
    'source-layer'?: string;
  };
  assert.equal(construction['source-layer'], 'transportation');
  for (const cls of CONSTRUCTION_ROAD_CLASSES) {
    assert.ok(JSON.stringify(construction.filter).includes(cls));
  }
  const motorwayName = style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.motorwayName);
  assert.ok(motorwayName);

  // 2D building footprints persist above zoom 14 when 3D extrusions are disabled
  const bldg2d = style.layers.find((l) => l.id === 'building') as { maxzoom?: number };
  assert.equal(bldg2d.maxzoom, undefined);

  // Administrative boundary upper bound widened past level 6 to cover level 7-8 (e.g. Abuja Area Councils)
  const b3 = style.layers.find((l) => l.id === 'boundary_3') as { filter?: unknown };
  assert.ok(JSON.stringify(b3.filter).includes('8'));

  // Optional housenumber & mountain_peak layers present
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.housenumbers));
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.mountainPeaks));
});

test('Map M3-1: Night 3D restores POIs, local/LGA/FCT admin boundaries, and street-level neighbourhood labels', () => {
  const { style } = transformOpenFreeMapStyle(createDarkLikeStyle(), 'night3d');

  // Restored POI layers (transit + rank bands)
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.nightPoiTransit));
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.nightPoiRank1));
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.nightPoiRank7));
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.nightPoiRank20));

  // Local admin boundaries (LGA admin_level=6, FCT Area Council admin_level=7) restored
  const localBoundary = style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.boundaryLocal) as {
    filter?: unknown;
  };
  assert.ok(localBoundary);
  assert.ok(JSON.stringify(localBoundary.filter).includes('5'));
  assert.ok(JSON.stringify(localBoundary.filter).includes('8'));

  // Neighbourhood & suburb maxzoom caps removed so labels stay visible at z15-z18
  const placeOther = style.layers.find((l) => l.id === 'place_other') as { maxzoom?: number };
  const placeSuburb = style.layers.find((l) => l.id === 'place_suburb') as { maxzoom?: number };
  const placeCity = style.layers.find((l) => l.id === 'place_city') as { maxzoom?: number };
  assert.equal(placeOther.maxzoom, undefined);
  assert.equal(placeSuburb.maxzoom, undefined);
  assert.ok((placeCity.maxzoom ?? 24) >= 16);
});

test('Map M3-1: optional housenumbers & mountain peaks respect opt-out and fallback injects 2D building footprints', () => {
  const base = createDarkLikeStyle();
  base.layers = base.layers.filter(
    (l) => !('source-layer' in l && l['source-layer'] === 'building')
  );
  const { style } = transformOpenFreeMapStyle(base, 'night3d', {
    showHousenumbers: false,
    showMountainPeaks: false,
  });

  assert.equal(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.housenumbers), undefined);
  assert.equal(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.mountainPeaks), undefined);
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.buildingFootprints2d));
});

test('Map M3-1: explicit base-vector-source selection resists supplemental sources and prevents duplicate IDs', () => {
  const multiSourceStyle: StyleSpecification = {
    version: 8,
    sources: {
      'supplemental-extra-vector': {
        type: 'vector',
        url: 'https://example.com/supplemental.json',
      },
      [BASE_VECTOR_SOURCE_ID]: {
        type: 'vector',
        url: OPENFREEMAP_PLANET_TILEJSON,
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#fff' } },
      { id: 'bg', type: 'background', paint: { 'background-color': '#fff' } },
    ],
  };

  assert.equal(identifyBaseVectorSourceId(multiSourceStyle), BASE_VECTOR_SOURCE_ID);

  // Even if openmaptiles isn't first or supplemental comes first, supplemental- prefix is ignored
  const renamedOrder: StyleSpecification = {
    version: 8,
    sources: {
      'overture-buildings': { type: 'vector', url: 'https://example.com/overture.json' },
      'supplemental-places': { type: 'vector', url: 'https://example.com/places.json' },
    },
    layers: [],
  };
  assert.equal(identifyBaseVectorSourceId(renamedOrder), BASE_VECTOR_SOURCE_ID);

  // Repeated transform produces zero duplicate layer IDs
  const firstPass = transformOpenFreeMapStyle(multiSourceStyle, 'city3d');
  const secondPass = transformOpenFreeMapStyle(firstPass.style, 'city3d');
  const ids = secondPass.style.layers.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(firstPass.baseVectorSourceId, BASE_VECTOR_SOURCE_ID);
});

test('Map M3-1: attribution preservation during transformation and runtime credit assembly', () => {
  const customCredit = '© Custom OpenStreetMap Attribution';
  const withExisting = transformOpenFreeMapStyle(
    createLibertyLikeStyle(customCredit),
    'city3d'
  );
  const srcA = withExisting.style.sources[BASE_VECTOR_SOURCE_ID] as { attribution?: string };
  assert.equal(srcA.attribution, customCredit);

  const withoutExisting = transformOpenFreeMapStyle(createLibertyLikeStyle(), 'city3d');
  const srcB = withoutExisting.style.sources[BASE_VECTOR_SOURCE_ID] as { attribution?: string };
  assert.equal(srcB.attribution, OPENFREEMAP_ATTRIBUTION);

  const creditsWithTerrain = buildActiveAttributionList({
    surface: 'city3d',
    terrainEnabled: true,
    envOverride: {},
  });
  assert.ok(creditsWithTerrain.includes(OPENFREEMAP_ATTRIBUTION));
  assert.ok(creditsWithTerrain.includes(AWS_TERRARIUM_ATTRIBUTION));
});

test('Map M3-1: loadComposedMapStyle caches successful loads and gracefully falls back on remote style failures', async () => {
  clearMapStyleCache();
  let fetchCalls = 0;

  const okFetch: typeof fetch = async () => {
    fetchCalls += 1;
    return new Response(JSON.stringify(createLibertyLikeStyle()), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const first = await loadComposedMapStyle({
    surface: 'city3d',
    terrainEnabled: true,
    fetchImpl: okFetch,
  });
  assert.equal(first.tier, 0);
  assert.equal(first.fromCache, false);
  assert.equal(first.styleFetchFailed, false);
  assert.equal(first.baseVectorSourceId, BASE_VECTOR_SOURCE_ID);
  assert.equal(fetchCalls, 1);

  const second = await loadComposedMapStyle({
    surface: 'city3d',
    terrainEnabled: true,
    fetchImpl: okFetch,
  });
  assert.equal(second.fromCache, true);
  assert.equal(fetchCalls, 1);

  // Simulate remote OpenFreeMap style endpoint returning HTTP 503 across tiers -> must fall back cleanly to valid v8 Tier 2 style
  clearMapStyleCache();
  const failingFetch: typeof fetch = async () =>
    new Response('Service Unavailable', { status: 503 });

  const fallback = await loadComposedMapStyle({
    surface: 'city3d',
    terrainEnabled: true,
    fetchImpl: failingFetch,
  });
  assert.equal(fallback.styleFetchFailed, true);
  assert.equal(fallback.usedFallbackStyle, true);
  assert.equal(fallback.tier, 2);
  assert.equal(fallback.style.version, 8);
  assert.equal(fallback.baseVectorSourceId, BASE_VECTOR_SOURCE_ID);
  assert.ok(fallback.style.layers.some((l) => l.id === 'building' || l.id === COMPOSED_LAYER_IDS.buildingFootprints2d));

  // Invalid JSON or non-v8 style JSON also falls back gracefully without throwing
  clearMapStyleCache();
  const invalidJsonFetch: typeof fetch = async () =>
    new Response(JSON.stringify({ version: 7, broken: true }), { status: 200 });

  const fallbackNight = await loadComposedMapStyle({
    surface: 'night3d',
    terrainEnabled: false,
    fetchImpl: invalidJsonFetch,
  });
  assert.equal(fallbackNight.styleFetchFailed, true);
  assert.equal(fallbackNight.style.version, 8);
  assert.ok(fallbackNight.style.layers.some((l) => l.id === COMPOSED_LAYER_IDS.nightPoiTransit));
});

test('Map M2-Final: future vector providers remain inactive without explicit selection and credentials', () => {
  assert.equal(resolveStreetVectorProvider({}), 'openfreemap');
  assert.equal(
    resolveStreetVectorProvider({ VITE_MAP_STREET_PROVIDER: 'tomtom' }),
    'openfreemap'
  );
  assert.equal(
    resolveStreetVectorProvider({ VITE_MAP_STREET_PROVIDER: 'here' }),
    'openfreemap'
  );
  assert.equal(detectIsProduction({ PROD: true, MODE: 'development' }), true);
  assert.equal(detectIsProduction({ PROD: false, MODE: 'production' }), true);
  assert.equal(detectIsProduction({ PROD: false, MODE: 'development' }), false);
});

test('Map M1/M2-Final: 3D terrain uses raster-dem AWS Terrarium by default and supports disable/override', () => {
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

test('Map M2/M3-1: fallback tiers stay OpenFreeMap-backed and preserve static invariants (zero ArcGIS, Overture, or fragile vector source find)', () => {
  const overlay = resolveVectorOverlayConfig({});
  assert.equal(overlay.tileJsonUrl, OPENFREEMAP_PLANET_TILEJSON);
  assert.equal(overlay.glyphsUrl, OPENFREEMAP_GLYPHS_URL);

  for (const desc of MAP_SURFACE_DESCRIPTORS) {
    for (const tier of [0, 1, 2]) {
      const res = resolveMapStyle({
        surface: desc.id,
        tier,
        terrainEnabled: true,
        envOverride: {},
      });
      if (typeof res.style !== 'string') {
        assert.equal(res.style.version, 8);
        assert.equal(res.style.glyphs, OPENFREEMAP_GLYPHS_URL);
        assert.equal(res.style.sources[HYBRID_VECTOR_SOURCE_ID]?.type, 'vector');
      }
    }
  }

  const root = process.cwd();
  const providersSrc = fs.readFileSync(
    path.join(root, 'src/lib/mapProviders.ts'),
    'utf8'
  );
  const viewSrc = fs.readFileSync(
    path.join(root, 'src/components/WorldMapsView.tsx'),
    'utf8'
  );
  const viteSrc = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
  const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');

  // Zero ArcGIS/Esri & no Overture/paid services introduced in M3-1
  const prohibitedPattern =
    /arcgis|esri|basemapstyles-api|ibasemaps-api|static-map-tiles-api|arcgisonline|World_Imagery|VITE_ARCGIS_API_KEY|overturemaps/i;
  assert.doesNotMatch(providersSrc, prohibitedPattern);
  assert.doesNotMatch(viewSrc, prohibitedPattern);
  assert.doesNotMatch(viteSrc, prohibitedPattern);
  assert.doesNotMatch(envExample, prohibitedPattern);

  // Fragile generic `Object.keys(sources).find(... === 'vector')` removed from WorldMapsView
  assert.doesNotMatch(viewSrc, /Object\.keys\(sources\)\.find\(/);
  assert.match(viewSrc, /baseVectorSourceIdRef/);
  assert.match(viewSrc, /loadComposedMapStyle/);
  assert.match(viewSrc, /map\.setTerrain\(/);
  assert.match(viewSrc, /handleToggleTerrain/);
  assert.match(viewSrc, /handleToggleBuildings/);
  assert.match(viteSrc, /openfreemap-tiles-cache/);
  assert.match(viteSrc, /terrain-dem-cache/);
  assert.match(viteSrc, /satellite-tiles-cache/);
});

test('Map Satellite Hybrid: composites free EOX Sentinel-2 imagery under OpenFreeMap streets, white/dark-halo labels, and fallback styles', async () => {
  const raw = createLibertyLikeStyle();
  raw.layers.splice(1, 0, {
    id: 'landcover_grass',
    type: 'fill',
    source: BASE_VECTOR_SOURCE_ID,
    'source-layer': 'landcover',
    paint: { 'fill-color': '#bbf7d0' },
  } as StyleSpecification['layers'][number]);

  const { style, baseVectorSourceId } = transformOpenFreeMapStyle(raw, 'satellite');
  assert.equal(baseVectorSourceId, BASE_VECTOR_SOURCE_ID);

  // Satellite raster source configured with native maxzoom 14 for smooth overzooming
  const satSource = style.sources[SATELLITE_SOURCE_ID] as {
    type?: string;
    tiles?: string[];
    maxzoom?: number;
    attribution?: string;
  };
  assert.equal(satSource?.type, 'raster');
  assert.deepEqual(satSource?.tiles, [EOX_S2_CLOUDLESS_TILE_URL]);
  assert.equal(satSource?.maxzoom, 14);
  assert.equal(satSource?.attribution, EOX_S2_CLOUDLESS_ATTRIBUTION);

  // Satellite base layer placed immediately after background layer
  assert.equal(style.layers[0]?.id, 'bg');
  assert.equal(style.layers[1]?.id, SATELLITE_LAYER_ID);

  // Opaque landcover fill hidden so imagery shows through, while roads/labels remain crisp
  const landcover = style.layers.find((l) => l.id === 'landcover_grass') as {
    layout?: Record<string, unknown>;
  };
  assert.equal(landcover?.layout?.visibility, 'none');

  const minorRoadLabel = style.layers.find((l) => l.id === 'highway-name-minor') as {
    paint?: Record<string, unknown>;
  };
  assert.equal(minorRoadLabel?.paint?.['text-color'], '#ffffff');
  assert.equal(minorRoadLabel?.paint?.['text-halo-color'], '#090f1d');

  const placeLabel = style.layers.find((l) => l.id === 'label_other') as {
    paint?: Record<string, unknown>;
  };
  assert.equal(placeLabel?.paint?.['text-color'], '#ffffff');
  assert.equal(placeLabel?.paint?.['text-halo-color'], '#090f1d');

  // Vector street, construction, and boundary layers preserved over satellite
  assert.ok(style.layers.find((l) => l.id === 'road_minor'));
  assert.ok(style.layers.find((l) => l.id === COMPOSED_LAYER_IDS.roadConstruction));
  assert.ok(style.layers.find((l) => l.id === 'boundary_3'));

  // Attribution list includes EOX + OpenFreeMap + Terrain DEM
  const credits = buildActiveAttributionList({
    surface: 'satellite',
    terrainEnabled: true,
    envOverride: {},
  });
  assert.ok(credits.includes(EOX_S2_CLOUDLESS_ATTRIBUTION));
  assert.ok(credits.includes(OPENFREEMAP_ATTRIBUTION));
  assert.ok(credits.includes(AWS_TERRARIUM_ATTRIBUTION));

  // Tier 0 & Tier 2 fallback keep satellite imagery + streets intact
  clearMapStyleCache();
  const tier0 = await loadComposedMapStyle({
    surface: 'satellite',
    terrainEnabled: true,
    fetchImpl: async () =>
      new Response(JSON.stringify(createLibertyLikeStyle()), { status: 200 }),
  });
  assert.equal(tier0.tier, 0);
  assert.ok(tier0.style.sources[SATELLITE_SOURCE_ID]);
  assert.ok(tier0.style.layers.some((l) => l.id === SATELLITE_LAYER_ID));

  clearMapStyleCache();
  const tier2Fallback = await loadComposedMapStyle({
    surface: 'satellite',
    terrainEnabled: true,
    fetchImpl: async () => new Response('Down', { status: 503 }),
  });
  assert.equal(tier2Fallback.tier, 2);
  assert.equal(tier2Fallback.usedFallbackStyle, true);
  assert.ok(tier2Fallback.style.sources[SATELLITE_SOURCE_ID]);
  assert.ok(tier2Fallback.style.layers.some((l) => l.id === SATELLITE_LAYER_ID));
  assert.ok(tier2Fallback.style.layers.some((l) => l.id === 'fallback-roads'));
});

test('Map polish: softens 3D extrusions, keeps satellite/night streets legible, and shows service/path roads earlier', () => {
  const liberty = createLibertyLikeStyle();
  liberty.layers.push(
    {
      id: 'road_minor_casing',
      type: 'line',
      source: BASE_VECTOR_SOURCE_ID,
      'source-layer': 'transportation',
      paint: { 'line-color': '#cfcdca', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 20, 20] },
    },
    {
      id: 'road_service_track_casing',
      type: 'line',
      source: BASE_VECTOR_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 15,
      paint: { 'line-color': '#cfcdca', 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1, 20, 11] },
    },
    {
      id: 'road_path_pedestrian',
      type: 'line',
      source: BASE_VECTOR_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 14,
      paint: { 'line-color': '#ffffff' },
    }
  );

  // Satellite hides opaque fill-extrusion boxes by default, hides 2D box outlines, and adds dark casings under white roads
  const sat = transformOpenFreeMapStyle(liberty, 'satellite').style;
  const satExtrusion = sat.layers.find((l) => l.id === 'building-3d') as {
    layout?: Record<string, unknown>;
    filter?: unknown;
    paint?: Record<string, unknown>;
  };
  assert.equal(satExtrusion.layout?.visibility, 'none');
  assert.match(JSON.stringify(satExtrusion.filter), /render_height/);
  assert.equal(satExtrusion.paint?.['fill-extrusion-vertical-gradient'], true);
  assert.ok(Number(satExtrusion.paint?.['fill-extrusion-opacity']) <= 0.25);

  const satFootprints = sat.layers.find((l) => l.id === 'building') as {
    paint?: Record<string, unknown>;
  };
  assert.equal(satFootprints.paint?.['fill-opacity'], 0);

  const satMinorCasing = sat.layers.find((l) => l.id === 'road_minor_casing') as {
    paint?: Record<string, unknown>;
  };
  assert.equal(satMinorCasing.paint?.['line-color'], 'rgba(15, 23, 42, 0.72)');
  const satServiceCasing = sat.layers.find((l) => l.id === 'road_service_track_casing') as {
    minzoom?: number;
    paint?: Record<string, unknown>;
  };
  assert.ok((satServiceCasing.minzoom ?? 99) <= 13);
  assert.equal(satServiceCasing.paint?.['line-color'], 'rgba(15, 23, 42, 0.68)');

  const satPath = sat.layers.find((l) => l.id === 'road_path_pedestrian') as { minzoom?: number };
  assert.ok((satPath.minzoom ?? 99) <= 13.2);

  // City 3D hides extrusions by default and keeps softer translucent extrusions when enabled
  const city = transformOpenFreeMapStyle(liberty, 'city3d').style;
  const cityExtrusion = city.layers.find((l) => l.id === 'building-3d') as {
    layout?: Record<string, unknown>;
    paint?: Record<string, unknown>;
  };
  assert.equal(cityExtrusion.layout?.visibility, 'none');
  assert.ok(Number(cityExtrusion.paint?.['fill-extrusion-opacity']) <= 0.6);

  // Streets mode suppresses OpenFreeMap Bright's offset fake-2.5D building-top layer
  const brightWithTop = createLibertyLikeStyle();
  brightWithTop.layers.push({
    id: 'building-top',
    type: 'fill',
    source: BASE_VECTOR_SOURCE_ID,
    'source-layer': 'building',
    paint: { 'fill-color': '#f2eae2', 'fill-opacity': 1, 'fill-translate': [-2, -2] },
  });
  const streets = transformOpenFreeMapStyle(brightWithTop, 'streets').style;
  const buildingTop = streets.layers.find((l) => l.id === 'building-top') as {
    layout?: Record<string, unknown>;
    paint?: Record<string, unknown>;
  };
  assert.equal(buildingTop.layout?.visibility, 'none');
  assert.equal(buildingTop.paint?.['fill-opacity'], 0);

  // Night 3D lifts near-black roads & dim labels for legibility
  const dark = createDarkLikeStyle();
  dark.layers.push(
    {
      id: 'highway_major_inner',
      type: 'line',
      source: BASE_VECTOR_SOURCE_ID,
      'source-layer': 'transportation',
      paint: { 'line-color': 'hsl(0,0%,7%)' },
    },
    {
      id: 'highway_motorway_inner',
      type: 'line',
      source: BASE_VECTOR_SOURCE_ID,
      'source-layer': 'transportation',
      paint: { 'line-color': '#000' },
    }
  );
  const night = transformOpenFreeMapStyle(dark, 'night3d').style;
  const nightMinor = night.layers.find((l) => l.id === 'highway_minor') as {
    paint?: Record<string, unknown>;
  };
  const nightMajor = night.layers.find((l) => l.id === 'highway_major_inner') as {
    paint?: Record<string, unknown>;
  };
  const nightMotorway = night.layers.find((l) => l.id === 'highway_motorway_inner') as {
    paint?: Record<string, unknown>;
  };
  const nightRoadLabel = night.layers.find((l) => l.id === 'highway_name_other') as {
    paint?: Record<string, unknown>;
  };
  const nightPlace = night.layers.find((l) => l.id === 'place_other') as {
    paint?: Record<string, unknown>;
  };
  assert.equal(nightMinor.paint?.['line-color'], '#334155');
  assert.equal(nightMajor.paint?.['line-color'], '#2b3b52');
  assert.equal(nightMotorway.paint?.['line-color'], '#3b4f6b');
  assert.equal(nightRoadLabel.paint?.['text-color'], '#cbd5e1');
  assert.equal(nightPlace.paint?.['text-color'], '#e2e8f0');
});

