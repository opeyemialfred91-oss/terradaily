import type {
  LayerSpecification,
  RasterDEMSourceSpecification,
  StyleSpecification,
} from 'maplibre-gl';

export type MapSurfaceTheme =
  | 'city3d'
  | 'night3d'
  | 'streets'
  | 'hybrid'
  | 'satellite';

export type StreetVectorProviderId = 'openfreemap' | 'tomtom' | 'here';
export type SatelliteRasterProviderId =
  | 'esri_arcgis_keyed'
  | 'esri_public_preview'
  | 'unavailable';
export type SatelliteAvailabilityStatus =
  | 'authenticated'
  | 'dev_preview'
  | 'unavailable';
export type TerrainProviderId = 'aws_terrarium' | 'custom' | 'none';
export type TerrainEncoding = 'terrarium' | 'mapbox';

export interface MapProviderEnv {
  VITE_ARCGIS_API_KEY?: string;
  /** Explicit development/preview-only opt-in for unauthenticated Esri World_Imagery (disabled by default; always ignored in production). */
  VITE_ENABLE_SATELLITE_PREVIEW?: string;
  VITE_MAP_STREET_PROVIDER?: string;
  VITE_MAP_TERRAIN_ENABLED?: string;
  VITE_MAP_TERRAIN_URL?: string;
  VITE_MAP_TERRAIN_ENCODING?: string;
  /** Reserved for Stage M2/M3 authenticated street/search providers (never used without a key). */
  VITE_TOMTOM_API_KEY?: string;
  VITE_HERE_API_KEY?: string;
  /** Override build mode detection (defaults to Vite import.meta.env.PROD / NODE_ENV === 'production'). */
  isProduction?: boolean;
}

export interface SatelliteLayerConfig {
  providerId: SatelliteRasterProviderId;
  status: SatelliteAvailabilityStatus;
  available: boolean;
  tileUrl: string | null;
  tileSize: 256 | 512;
  maxzoom: number;
  attribution: string;
  requiresCommercialKey: boolean;
  commercialKeyConfigured: boolean;
  notice: string | null;
}

export interface VectorOverlayConfig {
  providerId: StreetVectorProviderId;
  tileJsonUrl: string;
  glyphsUrl: string;
  attribution: string;
  /** OpenMapTiles-compatible source-layer names used by the transparent overlay */
  sourceLayers: {
    transportation: string;
    transportationName: string;
    boundary: string;
    aeroway: string;
    waterName: string;
    place: string;
    building: string;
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
  isHybridLayered: boolean;
  usesSatelliteImagery: boolean;
  buildingOpacity: number;
}

export interface ResolvedMapStyleResult {
  surface: MapSurfaceTheme;
  tier: number;
  maxFallbackTier: number;
  style: string | StyleSpecification;
  streetProviderId: StreetVectorProviderId;
  satelliteProviderId: SatelliteRasterProviderId | null;
  satelliteStatus: SatelliteAvailabilityStatus | null;
  satelliteAvailable: boolean;
  isHybridLayered: boolean;
  requiresSatelliteCommercialKey: boolean;
  notice: string | null;
  attributions: string[];
  attributionText: string;
}

// OpenFreeMap (BSD/open, commercially permitted, unlimited, no API key required; no SLA).
// Verified endpoints and OpenMapTiles font stack (Noto Sans Regular / Bold / Italic).
export const OPENFREEMAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  bright: 'https://tiles.openfreemap.org/styles/bright',
  positron: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

export const OPENFREEMAP_PLANET_TILEJSON = 'https://tiles.openfreemap.org/planet';
export const OPENFREEMAP_GLYPHS_URL =
  'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
export const OPENFREEMAP_ATTRIBUTION =
  '© OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors';

// AWS Open Data Terrain Tiles (Tilezen / Joerd), Terrarium RGB encoding, CORS-enabled,
// free for commercial use with attribution.
export const AWS_TERRARIUM_TILE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const AWS_TERRARIUM_ATTRIBUTION =
  'Terrain © AWS Open Data / Tilezen (SRTM, GMTED, 3DEP, Copernicus)';

// Esri ArcGIS Location Platform (commercial-ready with referrer-restricted API key:
// 2M free basemap tiles/mo). Never invoked without a configured VITE_ARCGIS_API_KEY.
const ARCGIS_KEYED_IMAGERY_URL =
  'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/static/tile/{z}/{y}/{x}';
const ARCGIS_KEYED_ATTRIBUTION =
  'Powered by Esri · Sources: Esri, Maxar, Earthstar Geographics, GIS User Community';

// Legacy unauthenticated Esri World_Imagery endpoint — NEVER allowed in production.
// Only reachable in non-production builds when VITE_ENABLE_SATELLITE_PREVIEW=true is
// explicitly opted in for local testing/QA.
const ESRI_PREVIEW_IMAGERY_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_PREVIEW_ATTRIBUTION =
  'Imagery © Esri, Maxar, Earthstar Geographics, GIS User Community (Dev Preview Only — not for production)';

export const SATELLITE_DEV_PREVIEW_NOTICE =
  'Satellite preview active (development/preview opt-in only) — configure VITE_ARCGIS_API_KEY for licensed production imagery.';
export const SATELLITE_UNAVAILABLE_PROD_NOTICE =
  'Satellite imagery requires a configured ArcGIS API key (VITE_ARCGIS_API_KEY). Showing OpenFreeMap street map instead.';
export const SATELLITE_UNAVAILABLE_DEV_NOTICE =
  'Satellite imagery requires VITE_ARCGIS_API_KEY (or set VITE_ENABLE_SATELLITE_PREVIEW=true for local preview only). Showing OpenFreeMap street map instead.';
export const SATELLITE_AUTH_FAILED_NOTICE =
  'ArcGIS satellite authentication was rejected or unavailable for this origin. Check VITE_ARCGIS_API_KEY, allowed referrers, and static basemap privileges. Showing OpenFreeMap street map instead.';

export function isSatelliteSourceError(evt: unknown): {
  isSatellite: boolean;
  isAuthError: boolean;
} {
  const rec = evt as {
    sourceId?: string;
    tile?: { url?: string };
    error?: { status?: number; message?: string; url?: string };
  } | null;
  const status = rec?.error?.status;
  const urlAndMsg = `${rec?.tile?.url ?? ''} ${rec?.error?.url ?? ''} ${rec?.error?.message ?? ''}`;
  const isSatellite =
    rec?.sourceId === HYBRID_SATELLITE_SOURCE_ID ||
    /static-map-tiles-api\.arcgis\.com|arcgisonline\.com|World_Imagery|terra-satellite-base/i.test(
      urlAndMsg
    );
  const isAuthError =
    status === 401 ||
    status === 403 ||
    status === 499 ||
    /unauthorized|forbidden|token|invalid.*key|privilege|referrer/i.test(urlAndMsg);
  return { isSatellite, isAuthError };
}

export const TERRAIN_SOURCE_ID = 'terra-dem-terrain';
export const TERRAIN_HILLSHADE_LAYER_ID = 'terra-terrain-hillshade';
export const HYBRID_SATELLITE_SOURCE_ID = 'terra-satellite-base';
export const HYBRID_VECTOR_SOURCE_ID = 'terra-vector-overlay';
export const BUILDINGS_LAYER_ID = 'terra-3d-buildings';

export const MAP_SURFACE_DESCRIPTORS: readonly MapSurfaceDescriptor[] = [
  {
    id: 'city3d',
    label: '3D City',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: true,
    isHybridLayered: false,
    usesSatelliteImagery: false,
    buildingOpacity: 0.72,
  },
  {
    id: 'night3d',
    label: 'Night 3D',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: false,
    isHybridLayered: false,
    usesSatelliteImagery: false,
    buildingOpacity: 0.88,
  },
  {
    id: 'streets',
    label: 'Streets',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: true,
    isHybridLayered: false,
    usesSatelliteImagery: false,
    buildingOpacity: 0.55,
  },
  {
    id: 'hybrid',
    label: 'Hybrid',
    supportsExtrudedBuildings: true,
    supportsTerrain: true,
    supportsHillshade: false,
    isHybridLayered: true,
    usesSatelliteImagery: true,
    buildingOpacity: 0.36,
  },
  {
    id: 'satellite',
    label: 'Satellite',
    supportsExtrudedBuildings: false,
    supportsTerrain: true,
    supportsHillshade: false,
    isHybridLayered: false,
    usesSatelliteImagery: true,
    buildingOpacity: 0,
  },
] as const;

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
    VITE_ARCGIS_API_KEY: str('VITE_ARCGIS_API_KEY'),
    VITE_ENABLE_SATELLITE_PREVIEW: str('VITE_ENABLE_SATELLITE_PREVIEW'),
    VITE_MAP_STREET_PROVIDER: str('VITE_MAP_STREET_PROVIDER'),
    VITE_MAP_TERRAIN_ENABLED: str('VITE_MAP_TERRAIN_ENABLED'),
    VITE_MAP_TERRAIN_URL: str('VITE_MAP_TERRAIN_URL'),
    VITE_MAP_TERRAIN_ENCODING: str('VITE_MAP_TERRAIN_ENCODING'),
    VITE_TOMTOM_API_KEY: str('VITE_TOMTOM_API_KEY'),
    VITE_HERE_API_KEY: str('VITE_HERE_API_KEY'),
    isProduction: detectIsProduction(metaEnv),
  };
}

function cleanEnvValue(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

function isExplicitlyEnabled(value: string | undefined): boolean {
  const normalized = cleanEnvValue(value).toLowerCase();
  return (
    normalized === 'true' ||
    normalized === '1' ||
    normalized === 'yes' ||
    normalized === 'on'
  );
}

/**
 * Resolves the active street vector provider.
 * Authenticated providers (TomTom, HERE) are NEVER selected unless explicitly
 * requested AND their corresponding credential is configured.
 * Stage M1/M2A ships OpenFreeMap as the active vector provider; TomTom/HERE slots
 * are reserved for later stages once Lagos coverage benchmarks complete.
 */
export function resolveStreetVectorProvider(
  envOverride?: MapProviderEnv
): StreetVectorProviderId {
  const env = readMapProviderEnv(envOverride);
  const requested = cleanEnvValue(env.VITE_MAP_STREET_PROVIDER).toLowerCase();
  if (requested === 'tomtom' && cleanEnvValue(env.VITE_TOMTOM_API_KEY)) {
    // Reserved for TomTom Orbis/Vector adapter; falls back safely until wired.
    return 'openfreemap';
  }
  if (requested === 'here' && cleanEnvValue(env.VITE_HERE_API_KEY)) {
    // Reserved for HERE Vector adapter; falls back safely until wired.
    return 'openfreemap';
  }
  return 'openfreemap';
}

export function resolveSatelliteConfig(
  envOverride?: MapProviderEnv
): SatelliteLayerConfig {
  const env = readMapProviderEnv(envOverride);
  const arcgisKey = cleanEnvValue(env.VITE_ARCGIS_API_KEY);
  if (arcgisKey.length > 0) {
    return {
      providerId: 'esri_arcgis_keyed',
      status: 'authenticated',
      available: true,
      tileUrl: `${ARCGIS_KEYED_IMAGERY_URL}?token=${encodeURIComponent(arcgisKey)}`,
      tileSize: 256,
      maxzoom: 19,
      attribution: ARCGIS_KEYED_ATTRIBUTION,
      requiresCommercialKey: false,
      commercialKeyConfigured: true,
      notice: null,
    };
  }

  const isProd = env.isProduction === true;
  const previewOptIn = isExplicitlyEnabled(env.VITE_ENABLE_SATELLITE_PREVIEW);

  // Strict production safety gate: unauthenticated Esri World_Imagery is NEVER
  // served in production builds even if VITE_ENABLE_SATELLITE_PREVIEW is set.
  if (!isProd && previewOptIn) {
    return {
      providerId: 'esri_public_preview',
      status: 'dev_preview',
      available: true,
      tileUrl: ESRI_PREVIEW_IMAGERY_URL,
      tileSize: 256,
      maxzoom: 19,
      attribution: ESRI_PREVIEW_ATTRIBUTION,
      requiresCommercialKey: true,
      commercialKeyConfigured: false,
      notice: SATELLITE_DEV_PREVIEW_NOTICE,
    };
  }

  return {
    providerId: 'unavailable',
    status: 'unavailable',
    available: false,
    tileUrl: null,
    tileSize: 256,
    maxzoom: 19,
    attribution: '',
    requiresCommercialKey: true,
    commercialKeyConfigured: false,
    notice: isProd
      ? SATELLITE_UNAVAILABLE_PROD_NOTICE
      : SATELLITE_UNAVAILABLE_DEV_NOTICE,
  };
}

export function resolveVectorOverlayConfig(
  envOverride?: MapProviderEnv
): VectorOverlayConfig {
  const providerId = resolveStreetVectorProvider(envOverride);
  // OpenMapTiles schema served by OpenFreeMap (transparent roads + haloed labels over satellite)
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

/**
 * Transparent vector road, boundary, aeroway, and readable label layers
 * overlaid directly above satellite imagery for a genuine Hybrid map mode.
 * No opaque background layer is included so satellite imagery stays fully visible.
 */
function buildTransparentVectorOverlayLayers(
  overlay: VectorOverlayConfig
): LayerSpecification[] {
  const src = HYBRID_VECTOR_SOURCE_ID;
  const sl = overlay.sourceLayers;

  return [
    // Subtle country / state boundary lines
    {
      id: 'hybrid-boundary-line',
      type: 'line',
      source: src,
      'source-layer': sl.boundary,
      filter: ['<=', ['get', 'admin_level'], 4],
      paint: {
        'line-color': 'rgba(255, 255, 255, 0.55)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 10, 1.8],
        'line-dasharray': [3, 2],
      },
    },
    // Airport runways / taxiways
    {
      id: 'hybrid-aeroway-line',
      type: 'line',
      source: src,
      'source-layer': sl.aeroway,
      minzoom: 11,
      paint: {
        'line-color': 'rgba(226, 232, 240, 0.55)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.5, 16, 6],
      },
    },
    // Road dark casings for crisp contrast over bright rooftops and terrain
    {
      id: 'hybrid-roads-minor-casing',
      type: 'line',
      source: src,
      'source-layer': sl.transportation,
      minzoom: 13,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['minor', 'service', 'track']],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(2, 6, 23, 0.55)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.8, 16, 5.2, 18, 9.5],
      },
    },
    {
      id: 'hybrid-roads-major-casing',
      type: 'line',
      source: src,
      'source-layer': sl.transportation,
      minzoom: 6,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(2, 6, 23, 0.72)',
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          6,
          1.4,
          11,
          3.4,
          15,
          7.2,
          18,
          14,
        ],
      },
    },
    // Translucent road fills
    {
      id: 'hybrid-roads-minor',
      type: 'line',
      source: src,
      'source-layer': sl.transportation,
      minzoom: 13,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['minor', 'service', 'track']],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(241, 245, 249, 0.62)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.9, 16, 3.4, 18, 6.8],
      },
    },
    {
      id: 'hybrid-roads-secondary',
      type: 'line',
      source: src,
      'source-layer': sl.transportation,
      minzoom: 9,
      filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': 'rgba(255, 255, 255, 0.78)',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.9, 13, 2.5, 16, 5.2, 18, 10],
      },
    },
    {
      id: 'hybrid-roads-primary',
      type: 'line',
      source: src,
      'source-layer': sl.transportation,
      minzoom: 6,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': [
          'match',
          ['get', 'class'],
          'motorway',
          'rgba(251, 191, 36, 0.9)',
          'trunk',
          'rgba(253, 224, 71, 0.86)',
          'rgba(255, 255, 255, 0.88)',
        ],
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          6,
          0.9,
          11,
          2.2,
          15,
          5.0,
          18,
          10.5,
        ],
      },
    },
    // Subtle water labels
    {
      id: 'hybrid-water-labels',
      type: 'symbol',
      source: src,
      'source-layer': sl.waterName,
      minzoom: 8,
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        'text-font': ['Noto Sans Italic'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 8, 10, 14, 13],
        'text-letter-spacing': 0.08,
      },
      paint: {
        'text-color': '#bae6fd',
        'text-halo-color': 'rgba(2, 6, 23, 0.88)',
        'text-halo-width': 1.4,
      },
    },
    // Street names curved along roads with strong dark halo for legibility over imagery
    {
      id: 'hybrid-road-labels',
      type: 'symbol',
      source: src,
      'source-layer': sl.transportationName,
      minzoom: 12,
      filter: ['has', 'name'],
      layout: {
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 12.5, 18, 14],
        'text-max-angle': 30,
        'symbol-spacing': 260,
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': 'rgba(2, 6, 23, 0.92)',
        'text-halo-width': 1.8,
        'text-halo-blur': 0.4,
      },
    },
    // Neighborhood / suburb / district labels
    {
      id: 'hybrid-place-neighborhood',
      type: 'symbol',
      source: src,
      'source-layer': sl.place,
      minzoom: 11,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['suburb', 'neighbourhood', 'quarter', 'district']],
      ],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11, 10.5, 15, 13],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      },
      paint: {
        'text-color': '#f8fafc',
        'text-halo-color': 'rgba(2, 6, 23, 0.9)',
        'text-halo-width': 1.8,
      },
    },
    // City / town / country labels
    {
      id: 'hybrid-place-major',
      type: 'symbol',
      source: src,
      'source-layer': sl.place,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['country', 'state', 'city', 'town', 'village']],
      ],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']],
        'text-font': ['Noto Sans Bold'],
        'text-size': [
          'match',
          ['get', 'class'],
          'country',
          15,
          'city',
          14.5,
          'state',
          12.5,
          12,
        ],
      },
      paint: {
        'text-color': '#ffffff',
        'text-halo-color': 'rgba(2, 6, 23, 0.92)',
        'text-halo-width': 2.0,
      },
    },
  ];
}

export function buildSatelliteOnlyStyle(
  satellite: SatelliteLayerConfig
): StyleSpecification {
  if (!satellite.available || !satellite.tileUrl) {
    throw new Error(
      satellite.notice ||
        'Cannot build satellite style without an authorized ArcGIS API key or dev preview opt-in.'
    );
  }
  return {
    version: 8,
    sources: {
      [HYBRID_SATELLITE_SOURCE_ID]: {
        type: 'raster',
        tiles: [satellite.tileUrl],
        tileSize: satellite.tileSize,
        maxzoom: satellite.maxzoom,
        attribution: satellite.attribution,
      },
    },
    layers: [
      {
        id: 'satellite-base',
        type: 'raster',
        source: HYBRID_SATELLITE_SOURCE_ID,
      },
    ],
  };
}

/**
 * Genuine layered Hybrid MapLibre style combining independent satellite imagery
 * with a transparent vector street, boundary, and label overlay.
 */
export function buildHybridMapStyle(
  satellite: SatelliteLayerConfig,
  overlay: VectorOverlayConfig
): StyleSpecification {
  if (!satellite.available || !satellite.tileUrl) {
    throw new Error(
      satellite.notice ||
        'Cannot build hybrid style without an authorized ArcGIS API key or dev preview opt-in.'
    );
  }
  return {
    version: 8,
    glyphs: overlay.glyphsUrl,
    sources: {
      [HYBRID_SATELLITE_SOURCE_ID]: {
        type: 'raster',
        tiles: [satellite.tileUrl],
        tileSize: satellite.tileSize,
        maxzoom: satellite.maxzoom,
        attribution: satellite.attribution,
      },
      [HYBRID_VECTOR_SOURCE_ID]: {
        type: 'vector',
        url: overlay.tileJsonUrl,
        attribution: overlay.attribution,
      },
    },
    layers: [
      {
        id: 'hybrid-satellite-base',
        type: 'raster',
        source: HYBRID_SATELLITE_SOURCE_ID,
      },
      ...buildTransparentVectorOverlayLayers(overlay),
    ],
  };
}

/**
 * Minimal self-contained OpenFreeMap-backed vector style used as a final
 * dark/light fallback when a hosted style JSON endpoint fails to load.
 */
function buildMinimalVectorFallbackStyle(
  isDark: boolean,
  overlay: VectorOverlayConfig
): StyleSpecification {
  const src = HYBRID_VECTOR_SOURCE_ID;
  const sl = overlay.sourceLayers;
  return {
    version: 8,
    glyphs: overlay.glyphsUrl,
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
        minzoom: 12,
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
 * Returns the full attribution list covering every active map layer
 * (base vector/satellite, hybrid vector overlay, and optional 3D terrain DEM).
 */
export function buildActiveAttributionList(params: {
  surface: MapSurfaceTheme;
  terrainEnabled: boolean;
  tier?: number;
  satelliteAuthFailed?: boolean;
  envOverride?: MapProviderEnv;
}): string[] {
  const { surface, terrainEnabled, tier = 0, satelliteAuthFailed = false, envOverride } = params;
  const credits = new Set<string>();
  const satellite = resolveSatelliteConfig(envOverride);
  const overlay = resolveVectorOverlayConfig(envOverride);
  const terrain = resolveTerrainConfig(envOverride);
  const canCreditSatellite = satellite.available && !satelliteAuthFailed && Boolean(satellite.attribution);

  if (surface === 'satellite') {
    if (tier === 0 && canCreditSatellite) {
      credits.add(satellite.attribution);
    } else {
      credits.add(overlay.attribution);
    }
  } else if (surface === 'hybrid') {
    if (tier === 0 && canCreditSatellite) {
      credits.add(satellite.attribution);
      credits.add(overlay.attribution);
    } else if (tier === 1 && canCreditSatellite) {
      credits.add(satellite.attribution);
    } else {
      credits.add(overlay.attribution);
    }
  } else {
    credits.add(overlay.attribution);
  }

  if (terrainEnabled && terrain.enabled && terrain.attribution) {
    credits.add(terrain.attribution);
  }

  return Array.from(credits);
}

export function resolveMapStyle(params: {
  surface: MapSurfaceTheme;
  tier?: number;
  terrainEnabled?: boolean;
  satelliteAuthFailed?: boolean;
  envOverride?: MapProviderEnv;
}): ResolvedMapStyleResult {
  const { surface, satelliteAuthFailed = false, envOverride } = params;
  const safeTier = Math.max(0, Math.min(2, Math.floor(params.tier ?? 0)));
  const terrainEnabled = Boolean(params.terrainEnabled);
  const streetProviderId = resolveStreetVectorProvider(envOverride);
  const satellite = resolveSatelliteConfig(envOverride);
  const overlay = resolveVectorOverlayConfig(envOverride);

  let style: string | StyleSpecification;
  let satelliteProviderId: SatelliteRasterProviderId | null = null;
  let satelliteStatus: SatelliteAvailabilityStatus | null = null;
  let satelliteAvailable = false;
  let isHybridLayered = false;
  let requiresSatelliteCommercialKey = false;
  let notice: string | null = null;
  const maxFallbackTier = 2;

  if (surface === 'night3d') {
    if (safeTier === 0) {
      style = OPENFREEMAP_STYLES.dark;
    } else if (safeTier === 1) {
      style = buildMinimalVectorFallbackStyle(true, overlay);
    } else {
      style = OPENFREEMAP_STYLES.positron;
    }
  } else if (surface === 'streets') {
    if (safeTier === 0) {
      style = OPENFREEMAP_STYLES.bright;
    } else if (safeTier === 1) {
      style = OPENFREEMAP_STYLES.liberty;
    } else {
      style = buildMinimalVectorFallbackStyle(false, overlay);
    }
  } else if (surface === 'satellite') {
    const usableSatellite = satellite.available && !satelliteAuthFailed;
    satelliteStatus = satelliteAuthFailed ? 'unavailable' : satellite.status;
    satelliteAvailable = usableSatellite;
    if (safeTier === 0 && usableSatellite) {
      style = buildSatelliteOnlyStyle(satellite);
      satelliteProviderId = satellite.providerId;
      requiresSatelliteCommercialKey = satellite.requiresCommercialKey;
      notice = satellite.notice;
    } else if (!usableSatellite) {
      satelliteProviderId = satelliteAuthFailed ? 'unavailable' : satellite.providerId;
      requiresSatelliteCommercialKey = true;
      notice = satelliteAuthFailed ? SATELLITE_AUTH_FAILED_NOTICE : satellite.notice;
      style =
        safeTier === 0
          ? OPENFREEMAP_STYLES.liberty
          : safeTier === 1
            ? OPENFREEMAP_STYLES.bright
            : buildMinimalVectorFallbackStyle(false, overlay);
    } else if (safeTier === 1) {
      style = OPENFREEMAP_STYLES.liberty;
    } else {
      style = buildMinimalVectorFallbackStyle(false, overlay);
    }
  } else if (surface === 'hybrid') {
    const usableSatellite = satellite.available && !satelliteAuthFailed;
    satelliteStatus = satelliteAuthFailed ? 'unavailable' : satellite.status;
    satelliteAvailable = usableSatellite;
    if (safeTier === 0 && usableSatellite) {
      style = buildHybridMapStyle(satellite, overlay);
      satelliteProviderId = satellite.providerId;
      isHybridLayered = true;
      requiresSatelliteCommercialKey = satellite.requiresCommercialKey;
      notice = satellite.notice;
    } else if (safeTier === 1 && usableSatellite) {
      style = buildSatelliteOnlyStyle(satellite);
      satelliteProviderId = satellite.providerId;
      requiresSatelliteCommercialKey = satellite.requiresCommercialKey;
      notice = satellite.notice;
    } else if (!usableSatellite) {
      satelliteProviderId = satelliteAuthFailed ? 'unavailable' : satellite.providerId;
      requiresSatelliteCommercialKey = true;
      notice = satelliteAuthFailed ? SATELLITE_AUTH_FAILED_NOTICE : satellite.notice;
      style =
        safeTier === 0
          ? OPENFREEMAP_STYLES.liberty
          : safeTier === 1
            ? OPENFREEMAP_STYLES.bright
            : buildMinimalVectorFallbackStyle(false, overlay);
    } else {
      style = OPENFREEMAP_STYLES.liberty;
    }
  } else {
    // city3d
    if (safeTier === 0) {
      style = OPENFREEMAP_STYLES.liberty;
    } else if (safeTier === 1) {
      style = OPENFREEMAP_STYLES.bright;
    } else {
      style = buildMinimalVectorFallbackStyle(false, overlay);
    }
  }

  const attributions = buildActiveAttributionList({
    surface,
    terrainEnabled,
    tier: safeTier,
    satelliteAuthFailed,
    envOverride,
  });

  return {
    surface,
    tier: safeTier,
    maxFallbackTier,
    style,
    streetProviderId,
    satelliteProviderId,
    satelliteStatus,
    satelliteAvailable,
    isHybridLayered,
    requiresSatelliteCommercialKey,
    notice,
    attributions,
    attributionText: attributions.join(' · '),
  };
}
