import type {
  LayerSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';

export type MapSurfaceTheme = 'city3d' | 'night3d' | 'streets' | 'satellite';

export type StreetVectorProviderId = 'openfreemap' | 'tomtom' | 'here';
export type TerrainProviderId = 'aws_terrarium' | 'custom' | 'none';
export type TerrainEncoding = 'terrarium' | 'mapbox';

export interface MapProviderEnv {
  VITE_MAP_STREET_PROVIDER?: string;
  VITE_MAP_TERRAIN_ENABLED?: string;
  VITE_MAP_TERRAIN_URL?: string;
  VITE_MAP_TERRAIN_ENCODING?: string;
  VITE_MAP_SATELLITE_URL?: string;
  VITE_MAP_SATELLITE_ATTRIBUTION?: string;
  /** Reserved for future authenticated street/search providers (never used without a key). */
  VITE_TOMTOM_API_KEY?: string;
  VITE_HERE_API_KEY?: string;
  /** Override build mode detection (defaults to Vite import.meta.env.PROD / NODE_ENV === 'production'). */
  isProduction?: boolean;
}

export interface VectorOverlayConfig {
  providerId: StreetVectorProviderId;
  tileJsonUrl: string;
  glyphsUrl: string;
  attribution: string;
  /** OpenMapTiles-compatible source-layer names used by vector fallback & composed layers */
  sourceLayers: {
    transportation: string;
    transportationName: string;
    boundary: string;
    aeroway: string;
    waterName: string;
    place: string;
    building: string;
    poi: string;
    housenumber: string;
    mountainPeak: string;
  };
}

export interface TerrainProviderConfig {
  enabled: boolean;
  providerId: TerrainProviderId;
  sourceId: string;
  hillshadeLayerId: string;
  sourceSpec: RasterDEMSourceSpecification | null;
  exaggeration: number;
  attribution: string;
}

export interface MapSurfaceDescriptor {
  id: MapSurfaceTheme;
  label: string;
  supportsExtrudedBuildings: boolean;
  supportsTerrain: boolean;
  supportsHillshade: boolean;
  buildingOpacity: number;
}

export interface MapStyleTransformOptions {
  minorRoadLabelMinZoom?: number;
  pathLabelMinZoom?: number;
  showHousenumbers?: boolean;
  showMountainPeaks?: boolean;
}

export interface ResolvedMapStyleResult {
  surface: MapSurfaceTheme;
  tier: number;
  maxFallbackTier: number;
  style: string | StyleSpecification;
  styleUrl?: string;
  baseVectorSourceId: string;
  streetProviderId: StreetVectorProviderId;
  attributions: string[];
  attributionText: string;
}

export interface ComposedMapStyleResult extends ResolvedMapStyleResult {
  style: StyleSpecification;
  fromCache: boolean;
  usedFallbackStyle: boolean;
  styleFetchFailed: boolean;
}

// OpenFreeMap (BSD/open, commercially permitted, unlimited, no API key required; no SLA).
// Verified endpoints, sprite sheet, and OpenMapTiles font stack (Noto Sans Regular / Bold / Italic).
export const OPENFREEMAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  bright: 'https://tiles.openfreemap.org/styles/bright',
  positron: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

export const OPENFREEMAP_PLANET_TILEJSON = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS_URL =
  'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const OPENFREEMAP_SPRITE_URL =
  'https://tiles.openfreemap.org/sprites/ofm_f384/ofm';
export const OPENFREEMAP_ATTRIBUTION =
  '© OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors';

// AWS Open Data Terrain Tiles (Tilezen / Joerd), Terrarium RGB encoding, CORS-enabled,
// free for commercial use with attribution.
export const AWS_TERRARIUM_TILE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const AWS_TERRARIUM_ATTRIBUTION =
  'Terrain © AWS Open Data / Tilezen (SRTM, GMTED, 3DEP, Copernicus)';

// EOX Sentinel-2 Cloudless 2024 global imagery (CC BY 4.0, free, CORS-enabled, zero API key).
export const EOX_S2_CLOUDLESS_TILE_URL =
  'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg';
export const EOX_S2_CLOUDLESS_ATTRIBUTION =
  'Satellite © Sentinel-2 cloudless by EOX IT Services GmbH (CC BY 4.0)';

export const TERRAIN_SOURCE_ID = 'terra-dem-terrain';
export const TERRAIN_HILLSHADE_LAYER_ID = 'terra-terrain-hillshade';
export const SATELLITE_SOURCE_ID = 'terra-satellite-imagery';
export const SATELLITE_LAYER_ID = 'terra-satellite-base';
export const BASE_VECTOR_SOURCE_ID = 'openmaptiles';
export const HYBRID_VECTOR_SOURCE_ID = BASE_VECTOR_SOURCE_ID;
export const BUILDINGS_LAYER_ID = 'terra-3d-buildings';

export const COMPOSED_LAYER_IDS = {
  buildingFootprints2d: 'terra-building-footprints-2d',
  roadConstruction: 'terra-road-construction',
  motorwayName: 'terra-highway-name-motorway',
  boundaryLocal: 'terra-boundary-local',
  nightPoiTransit: 'terra-night-poi-transit',
  nightPoiRank1: 'terra-night-poi-r1',
  nightPoiRank7: 'terra-night-poi-r7',
  nightPoiRank20: 'terra-night-poi-r20',
  housenumbers: 'terra-housenumbers',
  mountainPeaks: 'terra-mountain-peaks',
} as const;

export const CONSTRUCTION_ROAD_CLASSES = [
  'motorway_construction',
  'trunk_construction',
  'primary_construction',
  'secondary_construction',
  'tertiary_construction',
  'minor_construction',
  'service_construction',
] as const;

export const MAP_SURFACE_DESCRIPTORS: readonly MapSurfaceDescriptor[] = [
  {
    id: 'city3d',
    label: '3D City',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: true,
    buildingOpacity: 0.48,
  },
  {
    id: 'night3d',
    label: 'Night 3D',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: false,
    buildingOpacity: 0.58,
  },
  {
    id: 'streets',
    label: 'Streets',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: true,
    buildingOpacity: 0.38,
  },
  {
    id: 'satellite',
    label: 'Satellite',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: true,
    buildingOpacity: 0.18,
  },
] as const;

const SUPPLEMENTAL_SOURCE_PREFIXES = [
  'supplemental-',
  'overture-',
  'extra-',
  'terra-supplement-',
];

const rawStyleCache = new Map<string, StyleSpecification>();
const composedStyleCache = new Map<string, StyleSpecification>();

function cloneStyleSpec<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function clearMapStyleCache(): void {
  rawStyleCache.clear();
  composedStyleCache.clear();
}

export function getMapSurfaceDescriptor(
  surface: MapSurfaceTheme
): MapSurfaceDescriptor {
  return (
    MAP_SURFACE_DESCRIPTORS.find((d) => d.id === surface) ??
    MAP_SURFACE_DESCRIPTORS[0]
  );
}

export function detectIsProduction(
  metaEnv?: Record<string, string | boolean | undefined>
): boolean {
  if (metaEnv) {
    if (metaEnv.PROD === true) return true;
    if (typeof metaEnv.MODE === 'string' && metaEnv.MODE.toLowerCase() === 'production') {
      return true;
    }
    if (metaEnv.PROD === false && typeof metaEnv.MODE === 'string' && metaEnv.MODE.length > 0) {
      return false;
    }
  }
  if (typeof process !== 'undefined' && typeof process.env?.NODE_ENV === 'string') {
    return process.env.NODE_ENV.toLowerCase() === 'production';
  }
  return false;
}

export function readMapProviderEnv(override?: MapProviderEnv): MapProviderEnv {
  if (override) {
    return {
      ...override,
      isProduction:
        typeof override.isProduction === 'boolean'
          ? override.isProduction
          : detectIsProduction(),
    };
  }
  const metaEnv = (
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as {
          env?: Record<string, string | boolean | undefined>;
        }).env
      : undefined
  );
  const str = (key: string): string | undefined =>
    typeof metaEnv?.[key] === 'string' ? (metaEnv[key] as string) : undefined;
  return {
    VITE_MAP_STREET_PROVIDER: str('VITE_MAP_STREET_PROVIDER'),
    VITE_MAP_TERRAIN_ENABLED: str('VITE_MAP_TERRAIN_ENABLED'),
    VITE_MAP_TERRAIN_URL: str('VITE_MAP_TERRAIN_URL'),
    VITE_MAP_TERRAIN_ENCODING: str('VITE_MAP_TERRAIN_ENCODING'),
    VITE_MAP_SATELLITE_URL: str('VITE_MAP_SATELLITE_URL'),
    VITE_MAP_SATELLITE_ATTRIBUTION: str('VITE_MAP_SATELLITE_ATTRIBUTION'),
    VITE_TOMTOM_API_KEY: str('VITE_TOMTOM_API_KEY'),
    VITE_HERE_API_KEY: str('VITE_HERE_API_KEY'),
    isProduction: detectIsProduction(metaEnv),
  };
}

function cleanEnvValue(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Resolves the active street vector provider.
 * Authenticated providers (TomTom, HERE) are NEVER selected unless explicitly
 * requested AND their corresponding credential is configured.
 */
export function resolveStreetVectorProvider(
  envOverride?: MapProviderEnv
): StreetVectorProviderId {
  const env = readMapProviderEnv(envOverride);
  const requested = cleanEnvValue(env.VITE_MAP_STREET_PROVIDER).toLowerCase();
  if (requested === 'tomtom' && cleanEnvValue(env.VITE_TOMTOM_API_KEY)) {
    return 'openfreemap';
  }
  if (requested === 'here' && cleanEnvValue(env.VITE_HERE_API_KEY)) {
    return 'openfreemap';
  }
  return 'openfreemap';
}

export function resolveVectorOverlayConfig(
  envOverride?: MapProviderEnv
): VectorOverlayConfig {
  const providerId = resolveStreetVectorProvider(envOverride);
  return {
    providerId,
    tileJsonUrl: OPENFREEMAP_PLANET_TILEJSON,
    glyphsUrl: OPENFREEMAP_GLYPHS_URL,
    attribution: OPENFREEMAP_ATTRIBUTION,
    sourceLayers: {
      transportation: 'transportation',
      transportationName: 'transportation_name',
      boundary: 'boundary',
      aeroway: 'aeroway',
      waterName: 'water_name',
      place: 'place',
      building: 'building',
      poi: 'poi',
      housenumber: 'housenumber',
      mountainPeak: 'mountain_peak',
    },
  };
}

export function resolveTerrainConfig(
  envOverride?: MapProviderEnv
): TerrainProviderConfig {
  const env = readMapProviderEnv(envOverride);
  const enabledRaw = cleanEnvValue(env.VITE_MAP_TERRAIN_ENABLED).toLowerCase();
  if (enabledRaw === 'false' || enabledRaw === '0' || enabledRaw === 'off') {
    return {
      enabled: false,
      providerId: 'none',
      sourceId: TERRAIN_SOURCE_ID,
      hillshadeLayerId: TERRAIN_HILLSHADE_LAYER_ID,
      sourceSpec: null,
      exaggeration: 0,
      attribution: '',
    };
  }

  const customUrl = cleanEnvValue(env.VITE_MAP_TERRAIN_URL);
  const customEncodingRaw = cleanEnvValue(env.VITE_MAP_TERRAIN_ENCODING).toLowerCase();
  const encoding: TerrainEncoding =
    customEncodingRaw === 'mapbox' ? 'mapbox' : 'terrarium';

  if (customUrl.length > 0 && /^https?:\/\//i.test(customUrl)) {
    return {
      enabled: true,
      providerId: 'custom',
      sourceId: TERRAIN_SOURCE_ID,
      hillshadeLayerId: TERRAIN_HILLSHADE_LAYER_ID,
      sourceSpec: {
        type: 'raster-dem',
        tiles: [customUrl],
        tileSize: 256,
        maxzoom: 15,
        encoding,
        attribution: 'Terrain DEM (Custom Configured Source)',
      },
      exaggeration: 1.3,
      attribution: 'Terrain DEM (Custom Configured Source)',
    };
  }

  return {
    enabled: true,
    providerId: 'aws_terrarium',
    sourceId: TERRAIN_SOURCE_ID,
    hillshadeLayerId: TERRAIN_HILLSHADE_LAYER_ID,
    sourceSpec: {
      type: 'raster-dem',
      tiles: [AWS_TERRARIUM_TILE_URL],
      tileSize: 256,
      maxzoom: 15,
      encoding: 'terrarium',
      attribution: AWS_TERRARIUM_ATTRIBUTION,
    },
    exaggeration: 1.3,
    attribution: AWS_TERRARIUM_ATTRIBUTION,
  };
}

export interface SatelliteProviderConfig {
  sourceId: string;
  layerId: string;
  tileUrl: string;
  tileSize: number;
  maxzoom: number;
  attribution: string;
  isCustom: boolean;
}

export function resolveSatelliteConfig(
  envOverride?: MapProviderEnv
): SatelliteProviderConfig {
  const env = readMapProviderEnv(envOverride);
  const customUrl = cleanEnvValue(env.VITE_MAP_SATELLITE_URL);
  const customAttribution = cleanEnvValue(env.VITE_MAP_SATELLITE_ATTRIBUTION);
  if (customUrl.length > 0 && /^https?:\/\//i.test(customUrl)) {
    return {
      sourceId: SATELLITE_SOURCE_ID,
      layerId: SATELLITE_LAYER_ID,
      tileUrl: customUrl,
      tileSize: 256,
      maxzoom: 18,
      attribution: customAttribution || 'Satellite Imagery (Custom Configured Source)',
      isCustom: true,
    };
  }
  return {
    sourceId: SATELLITE_SOURCE_ID,
    layerId: SATELLITE_LAYER_ID,
    tileUrl: EOX_S2_CLOUDLESS_TILE_URL,
    tileSize: 256,
    maxzoom: 14,
    attribution: EOX_S2_CLOUDLESS_ATTRIBUTION,
    isCustom: false,
  };
}

/**
 * Explicitly identifies the primary OpenFreeMap/OpenMapTiles base vector source ID
 * inside a MapLibre style specification, preventing supplemental vector sources
 * from ever hijacking building extrusions or base layers.
 */
export function identifyBaseVectorSourceId(
  style: Partial<StyleSpecification> | null | undefined
): string {
  const sources = style?.sources;
  if (!sources || typeof sources !== 'object') {
    return BASE_VECTOR_SOURCE_ID;
  }

  if (sources[BASE_VECTOR_SOURCE_ID]?.type === 'vector') {
    return BASE_VECTOR_SOURCE_ID;
  }

  if (sources['terra-vector-overlay']?.type === 'vector') {
    return 'terra-vector-overlay';
  }

  for (const [key, src] of Object.entries(sources)) {
    if (!src || src.type !== 'vector') continue;
    if (SUPPLEMENTAL_SOURCE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
      continue;
    }
    const urlStr = typeof src.url === 'string' ? src.url : '';
    const tilesStr = Array.isArray(src.tiles) ? src.tiles.join(' ') : '';
    if (/openfreemap|openmaptiles/i.test(`${key} ${urlStr} ${tilesStr}`)) {
      return key;
    }
  }

  return BASE_VECTOR_SOURCE_ID;
}

function isValidMapLibreStyleSpec(candidate: unknown): candidate is StyleSpecification {
  if (!candidate || typeof candidate !== 'object') return false;
  const obj = candidate as Record<string, unknown>;
  if (obj.version !== 8) return false;
  if (!obj.sources || typeof obj.sources !== 'object' || Array.isArray(obj.sources)) {
    return false;
  }
  if (!Array.isArray(obj.layers)) return false;
  return true;
}

/**
 * Minimal self-contained OpenFreeMap-backed vector style used as a final
 * dark/light fallback when a hosted style JSON endpoint fails to load.
 */
function buildMinimalVectorFallbackStyle(
  isDark: boolean,
  overlay: VectorOverlayConfig
): StyleSpecification {
  const src = BASE_VECTOR_SOURCE_ID;
  const sl = overlay.sourceLayers;
  return {
    version: 8,
    glyphs: overlay.glyphsUrl,
    sprite: OPENFREEMAP_SPRITE_URL,
    sources: {
      [src]: {
        type: 'vector',
        url: overlay.tileJsonUrl,
        attribution: overlay.attribution,
      },
    },
    layers: [
      {
        id: 'fallback-bg',
        type: 'background',
        paint: { 'background-color': isDark ? '#0b1220' : '#f1f5f9' },
      },
      {
        id: 'fallback-water',
        type: 'fill',
        source: src,
        'source-layer': 'water',
        paint: { 'fill-color': isDark ? '#0f2942' : '#bae6fd' },
      },
      {
        id: 'building',
        type: 'fill',
        source: src,
        'source-layer': sl.building,
        minzoom: 13,
        paint: {
          'fill-color': isDark ? '#172033' : '#e2e8f0',
          'fill-outline-color': isDark ? '#27354f' : '#cbd5e1',
          'fill-opacity': 0.85,
        },
      },
      {
        id: 'fallback-roads',
        type: 'line',
        source: src,
        'source-layer': sl.transportation,
        paint: {
          'line-color': isDark ? '#334155' : '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.7, 13, 2, 17, 5],
        },
      },
      {
        id: 'fallback-road-labels',
        type: 'symbol',
        source: src,
        'source-layer': sl.transportationName,
        minzoom: 13.2,
        filter: ['has', 'name'],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': 11,
        },
        paint: {
          'text-color': isDark ? '#cbd5e1' : '#334155',
          'text-halo-color': isDark ? '#0b1220' : '#ffffff',
          'text-halo-width': 1.5,
        },
      },
      {
        id: 'fallback-place-labels',
        type: 'symbol',
        source: src,
        'source-layer': sl.place,
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12.5,
        },
        paint: {
          'text-color': isDark ? '#f8fafc' : '#0f172a',
          'text-halo-color': isDark ? '#0b1220' : '#ffffff',
          'text-halo-width': 1.6,
        },
      },
    ],
  };
}

/**
 * Controlled OpenFreeMap Style Composer (M3-1):
 * Transforms OpenFreeMap / OpenMapTiles styles without replacing OpenFreeMap or MapLibre:
 * - Preserves base attribution and font/sprite integrity
 * - Lowers residential & path label minzoom thresholds
 * - Renders missing construction roads and named motorways
 * - Restores POIs and local/LGA/FCT admin boundaries in Night 3D (and all modes)
 * - Removes premature maxzoom cutoffs on neighbourhood/suburb place labels
 * - Keeps 2D building footprints visible at z14+ when 3D extrusions are disabled
 * - Adds optional housenumber & mountain_peak symbol layers cleanly without duplicate IDs
 */
export function transformOpenFreeMapStyle(
  rawStyle: StyleSpecification,
  surface: MapSurfaceTheme,
  options: MapStyleTransformOptions = {}
): { style: StyleSpecification; baseVectorSourceId: string } {
  if (!isValidMapLibreStyleSpec(rawStyle)) {
    throw new Error('Invalid MapLibre style specification received from OpenFreeMap.');
  }

  const next = cloneStyleSpec(rawStyle);
  const baseVectorSourceId = identifyBaseVectorSourceId(next);
  const isSatellite = surface === 'satellite';
  const isDark = surface === 'night3d' || isSatellite;

  const minorLabelMinZoom = options.minorRoadLabelMinZoom ?? 13.2;
  const pathLabelMinZoom = options.pathLabelMinZoom ?? 14.5;
  const showHousenumbers = options.showHousenumbers !== false;
  const showMountainPeaks = options.showMountainPeaks !== false;

  if (!next.glyphs) {
    next.glyphs = OPENFREEMAP_GLYPHS_URL;
  }
  if (!next.sprite) {
    next.sprite = OPENFREEMAP_SPRITE_URL;
  }

  const baseSource = next.sources[baseVectorSourceId] as
    | { type?: string; url?: string; attribution?: string }
    | undefined;
  if (baseSource && baseSource.type === 'vector') {
    if (!baseSource.attribution || !String(baseSource.attribution).trim()) {
      baseSource.attribution = OPENFREEMAP_ATTRIBUTION;
    }
  } else {
    next.sources[baseVectorSourceId] = {
      type: 'vector',
      url: OPENFREEMAP_PLANET_TILEJSON,
      attribution: OPENFREEMAP_ATTRIBUTION,
    };
  }

  const existingLayerIds = new Set<string>();
  const dedupedLayers: LayerSpecification[] = [];
  for (const layer of next.layers) {
    if (!layer || typeof layer.id !== 'string' || existingLayerIds.has(layer.id)) {
      continue;
    }
    existingLayerIds.add(layer.id);
    dedupedLayers.push(layer);
  }
  next.layers = dedupedLayers;

  const getLayerSourceLayer = (l: LayerSpecification): string | undefined =>
    'source-layer' in l ? l['source-layer'] : undefined;

  const findInsertIndex = (predicates: Array<(l: LayerSpecification) => boolean>): number => {
    for (const pred of predicates) {
      const idx = next.layers.findIndex(pred);
      if (idx >= 0) return idx;
    }
    return next.layers.length;
  };

  const insertUniqueLayer = (layer: LayerSpecification, beforeIdx?: number) => {
    if (existingLayerIds.has(layer.id)) return;
    existingLayerIds.add(layer.id);
    if (typeof beforeIdx === 'number' && beforeIdx >= 0 && beforeIdx <= next.layers.length) {
      next.layers.splice(beforeIdx, 0, layer);
    } else {
      next.layers.push(layer);
    }
  };

  let hasPoiLayers = false;
  let hasBoundaryLevel7 = false;
  let has2dBuildingLayer = false;

  for (const layer of next.layers) {
    const rec = layer as unknown as {
      id: string;
      type: string;
      source?: string;
      'source-layer'?: string;
      minzoom?: number;
      maxzoom?: number;
      filter?: unknown;
      layout?: Record<string, unknown>;
      paint?: Record<string, unknown>;
    };
    const sl = rec['source-layer'];

    if (isSatellite) {
      if (rec.type === 'background') {
        rec.paint = { ...(rec.paint ?? {}), 'background-color': '#0b1220' };
      } else if (rec.type === 'fill' && sl !== 'water' && sl !== 'building') {
        // Hide opaque landcover/landuse/park polygon fills so aerial satellite imagery shows through
        rec.layout = { ...(rec.layout ?? {}), visibility: 'none' };
      } else if (sl === 'water' && rec.type === 'fill') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'fill-color': '#0f3d5e',
          'fill-opacity': 0.36,
        };
      } else if (sl === 'waterway' && rec.type === 'line') {
        rec.paint = { ...(rec.paint ?? {}), 'line-opacity': 0.6 };
      }
    }

    if (sl === 'poi') {
      hasPoiLayers = true;
      if (rec.id === 'poi_r1') {
        rec.minzoom = Math.min(rec.minzoom ?? 15, 14);
      } else if (rec.id === 'poi_r7') {
        rec.minzoom = Math.min(rec.minzoom ?? 16, 15);
      } else if (rec.id === 'poi_r20') {
        rec.minzoom = Math.min(rec.minzoom ?? 17, 16);
      }
      if (isSatellite && rec.type === 'symbol') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'text-color': '#f8fafc',
          'text-halo-color': '#090f1d',
          'text-halo-width': 1.8,
        };
      }
    }

    if (sl === 'building' && rec.type === 'fill') {
      has2dBuildingLayer = true;
      if (rec.id === 'building-top') {
        // OpenFreeMap Bright ships a shifted fake-2.5D roof layer (`fill-translate: [-2, -2]`)
        // that renders skeletal offset box edges even when 3D buildings are disabled.
        rec.layout = { ...(rec.layout ?? {}), visibility: 'none' };
        if (rec.paint) {
          rec.paint = { ...rec.paint, 'fill-opacity': 0, 'fill-translate': [0, 0] };
        }
      } else {
        if (typeof rec.maxzoom === 'number' && rec.maxzoom <= 15) {
          delete rec.maxzoom;
        }
        if (isSatellite) {
          // Keep aerial satellite imagery clean without vector box outlines floating over rooftops
          rec.paint = {
            ...(rec.paint ?? {}),
            'fill-color': '#cbd5e1',
            'fill-outline-color': 'rgba(0, 0, 0, 0)',
            'fill-opacity': 0,
          };
        } else if (surface === 'night3d') {
          rec.paint = {
            ...(rec.paint ?? {}),
            'fill-color': '#131d2e',
            'fill-outline-color': 'rgba(37, 53, 79, 0.35)',
            'fill-opacity': 0.72,
          };
        } else {
          rec.paint = {
            ...(rec.paint ?? {}),
            'fill-outline-color': 'rgba(148, 163, 184, 0.22)',
          };
        }
      }
    }

    if (sl === 'building' && rec.type === 'fill-extrusion') {
      const descriptor = getMapSurfaceDescriptor(surface);
      // Hidden by default so skeletal boxes never flash before `style.load` runs;
      // only extrude buildings with real height data rather than inventing fake 6m boxes.
      rec.layout = { ...(rec.layout ?? {}), visibility: 'none' };
      rec.filter = [
        'all',
        ['!', ['has', 'hide_3d']],
        ['>', ['coalesce', ['get', 'render_height'], ['get', 'height'], 0], 0],
      ];
      rec.paint = {
        ...(rec.paint ?? {}),
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': descriptor.buildingOpacity,
        'fill-extrusion-color': isSatellite
          ? [
              'interpolate',
              ['linear'],
              ['coalesce', ['get', 'render_height'], ['get', 'height'], 0],
              0,
              '#94a3b8',
              40,
              '#cbd5e1',
              120,
              '#e2e8f0',
            ]
          : surface === 'night3d'
          ? [
              'interpolate',
              ['linear'],
              ['coalesce', ['get', 'render_height'], ['get', 'height'], 0],
              0,
              '#1e293b',
              50,
              '#2b3d57',
              160,
              '#1f4e5f',
            ]
          : [
              'interpolate',
              ['linear'],
              ['coalesce', ['get', 'render_height'], ['get', 'height'], 0],
              0,
              '#e7e5e4',
              45,
              '#d6d3d1',
              140,
              '#cbd5e1',
            ],
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 0],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      };
    }

    if (sl === 'transportation') {
      // Lower minzoom for footpaths, pedestrian ways, and minor/service roads so streets aren't dropped
      if (
        rec.id === 'highway_path' ||
        rec.id === 'highway-path' ||
        rec.id === 'road_path_pedestrian'
      ) {
        rec.minzoom = Math.min(rec.minzoom ?? 15, 13.2);
        if (surface === 'night3d') {
          rec.paint = {
            ...(rec.paint ?? {}),
            'line-color': '#3b4b63',
            'line-opacity': 0.85,
          };
        } else if (isSatellite) {
          rec.paint = {
            ...(rec.paint ?? {}),
            'line-color': 'rgba(241, 245, 249, 0.82)',
            'line-opacity': 0.9,
          };
        } else {
          rec.paint = {
            ...(rec.paint ?? {}),
            'line-color': '#d6cec2',
          };
        }
      }

      // Prevent 0px line-width floor hiding residential & minor streets below z13.5
      if (rec.id === 'road_minor' || rec.id === 'highway-minor' || rec.id === 'highway_minor') {
        if (rec.paint && Array.isArray(rec.paint['line-width'])) {
          rec.paint['line-width'] = [
            'interpolate',
            ['exponential', 1.2],
            ['zoom'],
            12,
            0.7,
            13.5,
            1.5,
            14,
            2.8,
            20,
            16,
          ];
        }
        if (surface === 'night3d') {
          rec.paint = {
            ...(rec.paint ?? {}),
            'line-color': '#334155',
            'line-opacity': 0.95,
          };
        } else if (isSatellite) {
          rec.paint = {
            ...(rec.paint ?? {}),
            'line-color': 'rgba(248, 250, 252, 0.92)',
          };
        }
      }

      if (rec.id === 'road_minor_casing' || rec.id === 'highway-minor-casing') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'line-color': isSatellite ? 'rgba(15, 23, 42, 0.72)' : '#b8b5b0',
          'line-width': [
            'interpolate',
            ['exponential', 1.2],
            ['zoom'],
            12,
            1.2,
            13.5,
            2.3,
            14,
            4.2,
            20,
            20,
          ],
        };
      }

      // Prevent 0px line-width floor hiding service/estate/track roads and keep casing synced
      if (rec.id === 'road_service_track') {
        rec.minzoom = Math.min(rec.minzoom ?? 15, 13);
        if (rec.paint && Array.isArray(rec.paint['line-width'])) {
          rec.paint['line-width'] = [
            'interpolate',
            ['exponential', 1.2],
            ['zoom'],
            13,
            0.65,
            14.5,
            1.25,
            16,
            2.4,
            20,
            8.5,
          ];
        }
        if (isSatellite) {
          rec.paint = {
            ...(rec.paint ?? {}),
            'line-color': 'rgba(241, 245, 249, 0.88)',
          };
        }
      }

      if (rec.id === 'road_service_track_casing') {
        rec.minzoom = Math.min(rec.minzoom ?? 15, 13);
        rec.paint = {
          ...(rec.paint ?? {}),
          'line-color': isSatellite ? 'rgba(15, 23, 42, 0.68)' : '#bab6b0',
          'line-width': [
            'interpolate',
            ['exponential', 1.2],
            ['zoom'],
            13,
            1.2,
            14.5,
            2.1,
            16,
            4,
            20,
            11.5,
          ],
        };
      }

      // Lift near-black OpenFreeMap Dark major roads & motorways so they remain clearly legible
      if (surface === 'night3d') {
        if (rec.id === 'highway_major_inner') {
          rec.paint = { ...(rec.paint ?? {}), 'line-color': '#2b3b52' };
        } else if (rec.id === 'highway_major_casing') {
          rec.paint = { ...(rec.paint ?? {}), 'line-color': 'rgba(100, 116, 139, 0.72)' };
        } else if (rec.id === 'highway_major_subtle') {
          rec.paint = { ...(rec.paint ?? {}), 'line-color': '#3f5068' };
        } else if (rec.id === 'highway_motorway_inner') {
          rec.paint = { ...(rec.paint ?? {}), 'line-color': '#3b4f6b' };
        } else if (rec.id === 'highway_motorway_casing') {
          rec.paint = { ...(rec.paint ?? {}), 'line-color': 'rgba(148, 163, 184, 0.78)' };
        } else if (rec.id === 'highway_motorway_subtle') {
          rec.paint = { ...(rec.paint ?? {}), 'line-color': '#475569' };
        }
      }
    }

    if (sl === 'transportation_name') {
      if (rec.id === 'highway-name-minor') {
        rec.minzoom = Math.min(rec.minzoom ?? 15, minorLabelMinZoom);
        rec.layout = {
          ...(rec.layout ?? {}),
          'symbol-spacing': Math.min(Number(rec.layout?.['symbol-spacing'] ?? 300), 260),
        };
        // Include named pedestrian streets alongside minor/service/track roads
        if (Array.isArray(rec.filter)) {
          const serialized = JSON.stringify(rec.filter);
          if (serialized.includes('"minor"') && !serialized.includes('"pedestrian"')) {
            rec.filter = [
              'all',
              ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
              ['match', ['get', 'class'], ['minor', 'service', 'track', 'pedestrian'], true, false],
            ];
          }
        }
      } else if (rec.id === 'highway-name-path') {
        rec.minzoom = Math.min(rec.minzoom ?? 15.5, pathLabelMinZoom);
      } else if (rec.id === 'highway_name_other') {
        if (typeof rec.minzoom === 'number' && rec.minzoom > minorLabelMinZoom) {
          rec.minzoom = minorLabelMinZoom;
        }
        rec.layout = {
          ...(rec.layout ?? {}),
          'symbol-spacing': Math.min(Number(rec.layout?.['symbol-spacing'] ?? 350), 260),
        };
      }
      if (isSatellite && rec.type === 'symbol') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'text-color': '#ffffff',
          'text-halo-color': '#090f1d',
          'text-halo-width': 2,
          'text-halo-blur': 0.4,
        };
      } else if (surface === 'night3d' && rec.type === 'symbol') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'text-color': rec.id === 'highway_name_motorway' ? '#fcd34d' : '#cbd5e1',
          'text-halo-color': '#090f1d',
          'text-halo-width': 1.6,
        };
      }
    }

    if (sl === 'place') {
      if (
        rec.id === 'place_other' ||
        rec.id === 'place_suburb' ||
        rec.id === 'place_village' ||
        rec.id === 'place_town' ||
        rec.id === 'label_other'
      ) {
        delete rec.maxzoom;
      } else if (rec.id === 'place_city' && typeof rec.maxzoom === 'number' && rec.maxzoom < 16) {
        rec.maxzoom = 16;
      }
      if (isSatellite && rec.type === 'symbol') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'text-color': '#ffffff',
          'text-halo-color': '#090f1d',
          'text-halo-width': 2.1,
          'text-halo-blur': 0.4,
        };
      } else if (surface === 'night3d' && rec.type === 'symbol') {
        rec.paint = {
          ...(rec.paint ?? {}),
          'text-color': '#e2e8f0',
          'text-halo-color': '#090f1d',
          'text-halo-width': 1.8,
        };
      }
    }

    if (sl === 'boundary' && rec.id === 'boundary_3') {
      const serialized = JSON.stringify(rec.filter ?? '');
      if (serialized.includes('"<=') || serialized.includes('"<=",["get","admin_level"],6')) {
        rec.filter = [
          'all',
          ['==', ['typeof', ['get', 'admin_level']], 'number'],
          ['>=', ['get', 'admin_level'], 3],
          ['<=', ['get', 'admin_level'], 8],
          ['!=', ['get', 'maritime'], 1],
          ['!=', ['get', 'disputed'], 1],
          ['!', ['has', 'claimed_by']],
        ];
        hasBoundaryLevel7 = true;
      }
    }
  }

  // Inject free Satellite imagery layer right above background & below roads/water/labels
  if (isSatellite) {
    const satConfig = resolveSatelliteConfig();
    next.sources[satConfig.sourceId] = {
      type: 'raster',
      tiles: [satConfig.tileUrl],
      tileSize: satConfig.tileSize,
      maxzoom: satConfig.maxzoom,
      attribution: satConfig.attribution,
    };
    const afterBgIdx = next.layers.findIndex((l) => l.type !== 'background');
    insertUniqueLayer(
      {
        id: satConfig.layerId,
        type: 'raster',
        source: satConfig.sourceId,
        paint: {
          'raster-opacity': 1,
          'raster-contrast': 0.08,
          'raster-saturation': 0.12,
          'raster-brightness-max': 0.98,
        },
      } as LayerSpecification,
      afterBgIdx >= 0 ? afterBgIdx : 0
    );
  }

  // Ensure 2D building footprints exist & stay visible when 3D extrusions are disabled
  if (!has2dBuildingLayer) {
    const before3dOrLabel = findInsertIndex([
      (l) => l.type === 'fill-extrusion',
      (l) => getLayerSourceLayer(l) === 'transportation',
      (l) => l.type === 'symbol',
    ]);
    insertUniqueLayer(
      {
        id: COMPOSED_LAYER_IDS.buildingFootprints2d,
        type: 'fill',
        source: baseVectorSourceId,
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-color': isDark ? '#131d2e' : '#e2e8f0',
          'fill-outline-color': isSatellite
            ? 'rgba(0, 0, 0, 0)'
            : isDark
            ? 'rgba(37, 53, 79, 0.35)'
            : 'rgba(148, 163, 184, 0.22)',
          'fill-opacity': isSatellite ? 0 : 0.72,
        },
      } as LayerSpecification,
      before3dOrLabel
    );
  }

  // Add construction-road rendering (motorway_construction .. service_construction)
  const beforeRoadLabelsIdx = findInsertIndex([
    (l) => getLayerSourceLayer(l) === 'transportation_name',
    (l) => l.type === 'symbol',
  ]);
  insertUniqueLayer(
    {
      id: COMPOSED_LAYER_IDS.roadConstruction,
      type: 'line',
      source: baseVectorSourceId,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: [
        'all',
        ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        ['match', ['get', 'class'], [...CONSTRUCTION_ROAD_CLASSES], true, false],
      ],
      layout: {
        'line-cap': 'butt',
        'line-join': 'round',
      },
      paint: {
        'line-color': isDark ? '#f59e0b' : '#d97706',
        'line-opacity': isDark ? 0.72 : 0.78,
        'line-dasharray': [2.2, 1.8],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.1, 14, 2.4, 18, 5.5],
      },
    } as LayerSpecification,
    beforeRoadLabelsIdx
  );

  // Add named motorway / expressway text labels (for corridors lacking shields/refs)
  const firstPlaceOrPoiIdx = findInsertIndex([
    (l) => getLayerSourceLayer(l) === 'poi',
    (l) => getLayerSourceLayer(l) === 'place',
  ]);
  insertUniqueLayer(
    {
      id: COMPOSED_LAYER_IDS.motorwayName,
      type: 'symbol',
      source: baseVectorSourceId,
      'source-layer': 'transportation_name',
      minzoom: 11.5,
      filter: [
        'all',
        ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
        ['==', ['get', 'class'], 'motorway'],
        ['has', 'name'],
      ],
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 320,
        'text-field': [
          'coalesce',
          ['get', 'name:en'],
          ['get', 'name_en'],
          ['get', 'name'],
        ],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 10.5, 15, 12.5],
        'text-padding': 4,
      },
      paint: {
        'text-color': isDark ? '#fcd34d' : '#78350f',
        'text-halo-color': isDark ? '#0b1220' : '#ffffff',
        'text-halo-width': 1.5,
      },
    } as LayerSpecification,
    firstPlaceOrPoiIdx
  );

  // Ensure LGA (admin_level=6) & FCT Area Council (admin_level=7) & local (5,8) boundaries render
  if (!hasBoundaryLevel7) {
    const beforeLabelsIdx = findInsertIndex([(l) => l.type === 'symbol']);
    insertUniqueLayer(
      {
        id: COMPOSED_LAYER_IDS.boundaryLocal,
        type: 'line',
        source: baseVectorSourceId,
        'source-layer': 'boundary',
        minzoom: 9,
        filter: [
          'all',
          ['==', ['typeof', ['get', 'admin_level']], 'number'],
          ['>=', ['get', 'admin_level'], 5],
          ['<=', ['get', 'admin_level'], 8],
          ['!=', ['get', 'maritime'], 1],
          ['!=', ['get', 'disputed'], 1],
          ['!', ['has', 'claimed_by']],
        ],
        paint: {
          'line-color': isDark ? '#64748b' : '#94a3b8',
          'line-opacity': isDark ? 0.55 : 0.6,
          'line-dasharray': [2, 2],
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 13, 1.4],
        },
      } as LayerSpecification,
      beforeLabelsIdx
    );
  }

  // Restore POIs when missing (e.g. Night 3D `dark` / `positron` / minimal fallback)
  if (!hasPoiLayers) {
    const poiTextColor = isDark ? '#cbd5e1' : '#334155';
    const poiHaloColor = isDark ? '#090f1d' : '#ffffff';
    const poiTransitColor = isDark ? '#7dd3fc' : '#1d4ed8';
    const beforePlaceIdx = findInsertIndex([(l) => getLayerSourceLayer(l) === 'place']);

    insertUniqueLayer(
      {
        id: COMPOSED_LAYER_IDS.nightPoiRank20,
        type: 'symbol',
        source: baseVectorSourceId,
        'source-layer': 'poi',
        minzoom: 16,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['>=', ['get', 'rank'], 20],
        ],
        layout: {
          'icon-image': [
            'match',
            ['get', 'subclass'],
            ['florist', 'furniture'],
            ['get', 'subclass'],
            ['get', 'class'],
          ],
          'text-anchor': 'top',
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Italic'],
          'text-max-width': 9,
          'text-offset': [0, 0.6],
          'text-size': 11.5,
        },
        paint: {
          'text-color': poiTextColor,
          'text-halo-color': poiHaloColor,
          'text-halo-width': 1.4,
        },
      } as LayerSpecification,
      beforePlaceIdx
    );

    insertUniqueLayer(
      {
        id: COMPOSED_LAYER_IDS.nightPoiRank7,
        type: 'symbol',
        source: baseVectorSourceId,
        'source-layer': 'poi',
        minzoom: 15,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['>=', ['get', 'rank'], 7],
          ['<', ['get', 'rank'], 20],
        ],
        layout: {
          'icon-image': [
            'match',
            ['get', 'subclass'],
            ['florist', 'furniture'],
            ['get', 'subclass'],
            ['get', 'class'],
          ],
          'text-anchor': 'top',
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Italic'],
          'text-max-width': 9,
          'text-offset': [0, 0.6],
          'text-size': 11.5,
        },
        paint: {
          'text-color': poiTextColor,
          'text-halo-color': poiHaloColor,
          'text-halo-width': 1.4,
        },
      } as LayerSpecification,
      beforePlaceIdx
    );

    insertUniqueLayer(
      {
        id: COMPOSED_LAYER_IDS.nightPoiRank1,
        type: 'symbol',
        source: baseVectorSourceId,
        'source-layer': 'poi',
        minzoom: 14,
        filter: [
          'all',
          ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
          ['>=', ['get', 'rank'], 1],
          ['<', ['get', 'rank'], 7],
        ],
        layout: {
          'icon-image': [
            'match',
            ['get', 'subclass'],
            ['florist', 'furniture'],
            ['get', 'subclass'],
            ['get', 'class'],
          ],
          'text-anchor': 'top',
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Italic'],
          'text-max-width': 9,
          'text-offset': [0, 0.6],
          'text-size': 11.5,
        },
        paint: {
          'text-color': poiTextColor,
          'text-halo-color': poiHaloColor,
          'text-halo-width': 1.4,
        },
      } as LayerSpecification,
      beforePlaceIdx
    );

    insertUniqueLayer(
      {
        id: COMPOSED_LAYER_IDS.nightPoiTransit,
        type: 'symbol',
        source: baseVectorSourceId,
        'source-layer': 'poi',
        minzoom: 12,
        filter: ['match', ['get', 'class'], ['airport', 'bus', 'rail'], true, false],
        layout: {
          'icon-image': ['to-string', ['get', 'class']],
          'icon-size': 0.75,
          'text-anchor': 'left',
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-max-width': 9,
          'text-offset': [0.9, 0],
          'text-size': 11.5,
        },
        paint: {
          'text-color': poiTransitColor,
          'text-halo-color': poiHaloColor,
          'text-halo-width': 1.4,
        },
      } as LayerSpecification,
      beforePlaceIdx
    );
  }

  // Optional mountain_peak layer (already present in OpenFreeMap /planet tiles z7-14)
  if (showMountainPeaks) {
    insertUniqueLayer({
      id: COMPOSED_LAYER_IDS.mountainPeaks,
      type: 'symbol',
      source: baseVectorSourceId,
      'source-layer': 'mountain_peak',
      minzoom: 11,
      filter: ['has', 'name'],
      layout: {
        'text-field': [
          'case',
          ['has', 'ele'],
          [
            'concat',
            ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
            '\n',
            ['to-string', ['get', 'ele']],
            ' m',
          ],
          ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        ],
        'text-font': ['Noto Sans Italic'],
        'text-size': 11,
        'text-max-width': 8,
        'text-optional': true,
      },
      paint: {
        'text-color': isDark ? '#a7f3d0' : '#065f46',
        'text-halo-color': isDark ? '#0b1220' : '#ffffff',
        'text-halo-width': 1.4,
      },
    } as LayerSpecification);
  }

  // Optional housenumber layer (already present in OpenFreeMap /planet tiles z14, overzoomed z16.5+)
  if (showHousenumbers) {
    insertUniqueLayer({
      id: COMPOSED_LAYER_IDS.housenumbers,
      type: 'symbol',
      source: baseVectorSourceId,
      'source-layer': 'housenumber',
      minzoom: 16.5,
      filter: ['has', 'housenumber'],
      layout: {
        'text-field': ['to-string', ['get', 'housenumber']],
        'text-font': ['Noto Sans Regular'],
        'text-size': 9.5,
        'text-allow-overlap': false,
        'text-optional': true,
      },
      paint: {
        'text-color': isDark ? '#94a3b8' : '#64748b',
        'text-halo-color': isDark ? '#0b1220' : '#ffffff',
        'text-halo-width': 1.2,
      },
    } as LayerSpecification);
  }

  return {
    style: next,
    baseVectorSourceId,
  };
}

/**
 * Returns the full attribution list covering every active map layer
 * (OpenFreeMap vector map and optional AWS Terrarium 3D terrain DEM).
 */
export function buildActiveAttributionList(params: {
  surface: MapSurfaceTheme;
  terrainEnabled: boolean;
  tier?: number;
  envOverride?: MapProviderEnv;
}): string[] {
  const { surface, terrainEnabled, envOverride } = params;
  const credits = new Set<string>();
  const overlay = resolveVectorOverlayConfig(envOverride);
  const terrain = resolveTerrainConfig(envOverride);

  if (surface === 'satellite') {
    const satellite = resolveSatelliteConfig(envOverride);
    if (satellite.attribution) {
      credits.add(satellite.attribution);
    }
  }

  credits.add(overlay.attribution);

  if (terrainEnabled && terrain.enabled && terrain.attribution) {
    credits.add(terrain.attribution);
  }

  return Array.from(credits);
}

export function resolveMapStyle(params: {
  surface: MapSurfaceTheme;
  tier?: number;
  terrainEnabled?: boolean;
  envOverride?: MapProviderEnv;
}): ResolvedMapStyleResult {
  const { surface, envOverride } = params;
  const safeTier = Math.max(0, Math.min(2, Math.floor(params.tier ?? 0)));
  const terrainEnabled = Boolean(params.terrainEnabled);
  const streetProviderId = resolveStreetVectorProvider(envOverride);
  const overlay = resolveVectorOverlayConfig(envOverride);

  let style: string | StyleSpecification;
  let styleUrl: string | undefined;
  const maxFallbackTier = 2;

  if (surface === 'night3d') {
    if (safeTier === 0) {
      styleUrl = OPENFREEMAP_STYLES.dark;
      style = styleUrl;
    } else if (safeTier === 1) {
      style = transformOpenFreeMapStyle(
        buildMinimalVectorFallbackStyle(true, overlay),
        surface
      ).style;
    } else {
      styleUrl = OPENFREEMAP_STYLES.positron;
      style = styleUrl;
    }
  } else if (surface === 'streets') {
    if (safeTier === 0) {
      styleUrl = OPENFREEMAP_STYLES.bright;
      style = styleUrl;
    } else if (safeTier === 1) {
      styleUrl = OPENFREEMAP_STYLES.liberty;
      style = styleUrl;
    } else {
      style = transformOpenFreeMapStyle(
        buildMinimalVectorFallbackStyle(false, overlay),
        surface
      ).style;
    }
  } else if (surface === 'satellite') {
    if (safeTier === 0) {
      styleUrl = OPENFREEMAP_STYLES.liberty;
      style = styleUrl;
    } else if (safeTier === 1) {
      styleUrl = OPENFREEMAP_STYLES.bright;
      style = styleUrl;
    } else {
      style = transformOpenFreeMapStyle(
        buildMinimalVectorFallbackStyle(true, overlay),
        surface
      ).style;
    }
  } else {
    // city3d
    if (safeTier === 0) {
      styleUrl = OPENFREEMAP_STYLES.liberty;
      style = styleUrl;
    } else if (safeTier === 1) {
      styleUrl = OPENFREEMAP_STYLES.bright;
      style = styleUrl;
    } else {
      style = transformOpenFreeMapStyle(
        buildMinimalVectorFallbackStyle(false, overlay),
        surface
      ).style;
    }
  }

  const baseVectorSourceId =
    typeof style === 'string'
      ? BASE_VECTOR_SOURCE_ID
      : identifyBaseVectorSourceId(style);

  const attributions = buildActiveAttributionList({
    surface,
    terrainEnabled,
    tier: safeTier,
    envOverride,
  });

  return {
    surface,
    tier: safeTier,
    maxFallbackTier,
    style,
    styleUrl,
    baseVectorSourceId,
    streetProviderId,
    attributions,
    attributionText: attributions.join(' · '),
  };
}

/**
 * Fetches, validates, transforms, and caches an OpenFreeMap style specification
 * for the requested surface and tier, falling back cleanly down the tier chain
 * if any remote style JSON fails to load or validate.
 */
export async function loadComposedMapStyle(params: {
  surface: MapSurfaceTheme;
  tier?: number;
  terrainEnabled?: boolean;
  envOverride?: MapProviderEnv;
  transformOptions?: MapStyleTransformOptions;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<ComposedMapStyleResult> {
  const { surface, terrainEnabled, envOverride, transformOptions, signal } = params;
  const startTier = Math.max(0, Math.min(2, Math.floor(params.tier ?? 0)));
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  let styleFetchFailed = false;

  for (let candidateTier = startTier; candidateTier <= 2; candidateTier++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const baseResolved = resolveMapStyle({
      surface,
      tier: candidateTier,
      terrainEnabled,
      envOverride,
    });

    if (typeof baseResolved.style !== 'string') {
      const composed = transformOpenFreeMapStyle(
        baseResolved.style,
        surface,
        transformOptions
      );
      return {
        ...baseResolved,
        style: composed.style,
        baseVectorSourceId: composed.baseVectorSourceId,
        tier: candidateTier,
        fromCache: false,
        usedFallbackStyle: candidateTier > startTier || candidateTier === 2 || (surface === 'night3d' && candidateTier === 1),
        styleFetchFailed,
      };
    }

    const styleUrl = baseResolved.style;
    const cacheKey = `${styleUrl}::${surface}::${JSON.stringify(transformOptions ?? {})}`;
    const cachedComposed = composedStyleCache.get(cacheKey);
    if (cachedComposed) {
      const cloned = cloneStyleSpec(cachedComposed);
      return {
        ...baseResolved,
        style: cloned,
        baseVectorSourceId: identifyBaseVectorSourceId(cloned),
        tier: candidateTier,
        fromCache: true,
        usedFallbackStyle: candidateTier > startTier,
        styleFetchFailed,
      };
    }

    try {
      let rawSpec = rawStyleCache.get(styleUrl);
      if (!rawSpec) {
        if (typeof fetchFn !== 'function') {
          throw new Error('Fetch implementation unavailable for style loading.');
        }
        const timeoutCtrl = new AbortController();
        const timerId = setTimeout(() => timeoutCtrl.abort(), 6500);
        const onOuterAbort = () => timeoutCtrl.abort();
        signal?.addEventListener('abort', onOuterAbort, { once: true });

        let res: Response;
        try {
          res = await fetchFn(styleUrl, { signal: timeoutCtrl.signal });
        } finally {
          clearTimeout(timerId);
          signal?.removeEventListener('abort', onOuterAbort);
        }

        if (!res.ok) {
          throw new Error(`OpenFreeMap style HTTP ${res.status}`);
        }
        const parsed = (await res.json()) as unknown;
        if (!isValidMapLibreStyleSpec(parsed)) {
          throw new Error('Invalid OpenFreeMap style JSON payload.');
        }
        rawSpec = parsed;
        rawStyleCache.set(styleUrl, cloneStyleSpec(rawSpec));
      }

      const composed = transformOpenFreeMapStyle(
        rawSpec,
        surface,
        transformOptions
      );
      composedStyleCache.set(cacheKey, cloneStyleSpec(composed.style));

      return {
        ...baseResolved,
        style: composed.style,
        baseVectorSourceId: composed.baseVectorSourceId,
        tier: candidateTier,
        fromCache: false,
        usedFallbackStyle: candidateTier > startTier,
        styleFetchFailed,
      };
    } catch (err) {
      if (signal?.aborted) {
        throw err instanceof Error ? err : new DOMException('Aborted', 'AbortError');
      }
      styleFetchFailed = true;
    }
  }

  // Defensive terminal guarantee (tier 2 minimal fallback is synchronous and always succeeds)
  const overlay = resolveVectorOverlayConfig(envOverride);
  const emergency = transformOpenFreeMapStyle(
    buildMinimalVectorFallbackStyle(surface === 'night3d', overlay),
    surface,
    transformOptions
  );
  const attributions = buildActiveAttributionList({
    surface,
    terrainEnabled: Boolean(terrainEnabled),
    tier: 2,
    envOverride,
  });
  return {
    surface,
    tier: 2,
    maxFallbackTier: 2,
    style: emergency.style,
    baseVectorSourceId: emergency.baseVectorSourceId,
    streetProviderId: resolveStreetVectorProvider(envOverride),
    attributions,
    attributionText: attributions.join(' · '),
    fromCache: false,
    usedFallbackStyle: true,
    styleFetchFailed: true,
  };
}
