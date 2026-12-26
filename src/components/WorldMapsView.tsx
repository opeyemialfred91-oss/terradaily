import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { MapMouseEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  AlertTriangle,
  Bike,
  Bus,
  Car,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  Footprints,
  Gauge,
  Globe,
  Layers,
  LocateFixed,
  MapPin,
  Navigation,
  Orbit,
  RefreshCw,
  Route as RouteIcon,
  Search,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SageLoadingMotion } from './SageLoadingMotion';
import {
  askLamyForGuidance,
  fetchLamyLiveUpdate,
  speakLamyDirections,
} from '../services/lamyService';
import {
  clearMapSearchCache,
  computeFreeOsmRoutes,
  createLatestRequestGuard,
  findNearbyOsmPlaces,
  isValidMapCoordinate,
  normalizeSearchQuery,
  OsmSearchPlace,
  QuickNearbyCategory,
  searchOsmPlaces,
} from '../services/openMapsService';
import {
  BASE_VECTOR_SOURCE_ID,
  BUILDINGS_LAYER_ID,
  buildActiveAttributionList,
  clearMapStyleCache,
  getMapSurfaceDescriptor,
  identifyBaseVectorSourceId,
  loadComposedMapStyle,
  MAP_SURFACE_DESCRIPTORS,
  type MapSurfaceTheme,
  resolveTerrainConfig,
  SATELLITE_SOURCE_ID,
  TERRAIN_HILLSHADE_LAYER_ID,
  TERRAIN_SOURCE_ID,
} from '../lib/mapProviders';
import {
  LamyGroundedPlace,
  LamyGuidanceResult,
  LamyLiveUpdateResult,
  LamyRouteOption,
  LamyTravelMode,
  SensorLiveMetrics,
  ThemeMode,
  WeatherForecast,
  WellnessProfile,
} from '../types/telemetry';

// Critical: point MapLibre GL JS to the static same-origin Web Worker bundle so Vite bundling never 404s
const MAPLIBRE_WORKER_URL =
  typeof window !== 'undefined'
    ? new URL('/maplibre-gl-worker.mjs', window.location.origin).href
    : '/maplibre-gl-worker.mjs';
maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);

interface GeoLineFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

interface GeoPointFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
}

interface GeoPolygonFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: {
    type: 'Polygon';
    coordinates: [number, number][][];
  };
}

type AnyGeoFeature = GeoLineFeature | GeoPointFeature | GeoPolygonFeature;

interface GeoFeatureCollection {
  type: 'FeatureCollection';
  features: AnyGeoFeature[];
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

type CameraPerspective = 'street3d' | 'globe' | 'flat2d';

interface WorldMapsViewProps {
  profile: WellnessProfile;
  sensors: SensorLiveMetrics;
  weather: WeatherForecast | null;
  preferredName: string;
  theme: ThemeMode;
  sageAuthState: 'verified' | 'signin' | 'unverified';
  onRequireSignIn: () => void;
  onRequireEmailVerification: () => void;
  onBackToSage: () => void;
}

const TRAVEL_MODES: {
  mode: LamyTravelMode;
  label: string;
  icon: typeof Footprints;
}[] = [
  { mode: 'WALKING', label: 'Walk', icon: Footprints },
  { mode: 'BICYCLING', label: 'Bike', icon: Bike },
  { mode: 'TRANSIT', label: 'Transit', icon: Bus },
  { mode: 'DRIVING', label: 'Drive', icon: Car },
];

const MODE_COLORS: Record<
  LamyTravelMode,
  { stroke: string; casing: string; badgeClass: string; swatchStyle: string }
> = {
  WALKING: {
    stroke: '#10b981',
    casing: '#064e3b',
    badgeClass: 'text-emerald-600 dark:text-emerald-300',
    swatchStyle: '#10b981',
  },
  BICYCLING: {
    stroke: '#06b6d4',
    casing: '#164e63',
    badgeClass: 'text-cyan-600 dark:text-cyan-300',
    swatchStyle: '#06b6d4',
  },
  TRANSIT: {
    stroke: '#f59e0b',
    casing: '#78350f',
    badgeClass: 'text-amber-600 dark:text-amber-300',
    swatchStyle: '#f59e0b',
  },
  DRIVING: {
    stroke: '#38bdf8',
    casing: '#0c4a6e',
    badgeClass: 'text-sky-600 dark:text-sky-300',
    swatchStyle: '#38bdf8',
  },
};

const QUICK_LOST_CHIPS: {
  label: string;
  category: QuickNearbyCategory;
}[] = [
  { label: 'Nearest Transit', category: 'transit' },
  { label: 'Nearest Hospital', category: 'hospital' },
  { label: 'Nearest Police', category: 'police' },
  { label: 'Safe Public Spot', category: 'cafe' },
];

function isTerrainSourceError(evt: unknown): boolean {
  const rec = evt as { sourceId?: string; tile?: { url?: string }; error?: { message?: string } } | null;
  if (rec?.sourceId === TERRAIN_SOURCE_ID) return true;
  const msg = `${rec?.tile?.url ?? ''} ${rec?.error?.message ?? ''}`;
  return /elevation-tiles-prod|terrarium|terra-dem-terrain/i.test(msg);
}

function isSatelliteSourceError(evt: unknown): boolean {
  const rec = evt as { sourceId?: string; tile?: { url?: string }; error?: { message?: string } } | null;
  if (rec?.sourceId === SATELLITE_SOURCE_ID) return true;
  const msg = `${rec?.tile?.url ?? ''} ${rec?.error?.message ?? ''}`;
  return /tiles\.maps\.eox\.at|s2cloudless|terra-satellite-imagery/i.test(msg);
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function computeBearingDeg(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return Math.round(((toDeg(Math.atan2(y, x)) % 360) + 360) % 360);
}

function createCirclePolygon(
  centerLng: number,
  centerLat: number,
  radiusMeters: number,
  steps = 36
): [number, number][] {
  const clampedRadius = Math.max(8, Math.min(450, radiusMeters));
  const earthRadius = 6_371_000;
  const latRad = (centerLat * Math.PI) / 180;
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    const dLat = ((clampedRadius * Math.cos(angle)) / earthRadius) * (180 / Math.PI);
    const dLng =
      ((clampedRadius * Math.sin(angle)) / (earthRadius * Math.max(0.15, Math.cos(latRad)))) *
      (180 / Math.PI);
    coords.push([centerLng + dLng, centerLat + dLat]);
  }
  return coords;
}

function splitRouteIntoColoredLegs(
  coords: [number, number][],
  mode: LamyTravelMode,
  stageColorsEnabled: boolean,
  hasWeatherCaution: boolean
): {
  legFeatures: GeoLineFeature[];
  nodeFeatures: GeoPointFeature[];
} {
  if (coords.length < 2) {
    return { legFeatures: [], nodeFeatures: [] };
  }

  const modeColor = MODE_COLORS[mode].stroke;
  const mainCorridorColor = hasWeatherCaution ? '#f97316' : modeColor;

  if (!stageColorsEnabled || coords.length < 6) {
    return {
      legFeatures: [
        {
          type: 'Feature',
          properties: {
            stage: 'full',
            color: mainCorridorColor,
            casing: MODE_COLORS[mode].casing,
            dashColor: '#ffffff',
          },
          geometry: { type: 'LineString', coordinates: coords },
        },
      ],
      nodeFeatures: [],
    };
  }

  const idx1 = Math.max(1, Math.floor((coords.length - 1) * 0.25));
  const idx2 = Math.min(coords.length - 2, Math.max(idx1 + 1, Math.floor((coords.length - 1) * 0.75)));

  const startSlice = coords.slice(0, idx1 + 1);
  const midSlice = coords.slice(idx1, idx2 + 1);
  const endSlice = coords.slice(idx2);

  const legFeatures: GeoLineFeature[] = [];
  const nodeFeatures: GeoPointFeature[] = [];

  if (startSlice.length >= 2) {
    legFeatures.push({
      type: 'Feature',
      properties: {
        stage: 'start',
        color: '#22c55e',
        casing: '#064e3b',
        dashColor: '#dcfce7',
      },
      geometry: { type: 'LineString', coordinates: startSlice },
    });
  }
  if (midSlice.length >= 2) {
    legFeatures.push({
      type: 'Feature',
      properties: {
        stage: 'mid',
        color: mainCorridorColor,
        casing: MODE_COLORS[mode].casing,
        dashColor: '#ffffff',
      },
      geometry: { type: 'LineString', coordinates: midSlice },
    });
  }
  if (endSlice.length >= 2) {
    legFeatures.push({
      type: 'Feature',
      properties: {
        stage: 'approach',
        color: '#a855f7',
        casing: '#581c87',
        dashColor: '#f3e8ff',
      },
      geometry: { type: 'LineString', coordinates: endSlice },
    });
  }

  nodeFeatures.push(
    {
      type: 'Feature',
      properties: { color: mainCorridorColor, label: 'Midway' },
      geometry: { type: 'Point', coordinates: coords[idx1] },
    },
    {
      type: 'Feature',
      properties: { color: '#a855f7', label: 'Approach' },
      geometry: { type: 'Point', coordinates: coords[idx2] },
    }
  );

  return { legFeatures, nodeFeatures };
}

function classifyMovementSpeed(speedKmh: number, cadenceSpm: number): {
  label: string;
  toneClass: string;
} {
  if (speedKmh >= 24) {
    return { label: 'Vehicle / Fast Transit', toneClass: 'text-sky-300' };
  }
  if (speedKmh >= 12) {
    return { label: 'Cycling / Scooter', toneClass: 'text-cyan-300' };
  }
  if (speedKmh >= 6.8 || cadenceSpm >= 140) {
    return { label: 'Jogging / Run', toneClass: 'text-amber-300' };
  }
  if (speedKmh >= 3.6 || cadenceSpm >= 90) {
    return { label: 'Brisk Walk', toneClass: 'text-emerald-300' };
  }
  if (speedKmh >= 0.9 || cadenceSpm >= 30) {
    return { label: 'Gentle Walk', toneClass: 'text-emerald-300' };
  }
  return { label: 'Stationary', toneClass: 'text-slate-300' };
}

function formatDurationMin(sec: number): string {
  const mins = Math.max(1, Math.round(sec / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatKmAndMiles(meters: number): string {
  const km = Math.max(0.01, meters / 1000);
  const mi = km * 0.621371;
  return `${km.toFixed(2)} km (${mi.toFixed(2)} mi)`;
}

function computeCalibratedDurationSec(
  mode: LamyTravelMode,
  distanceMeters: number,
  baseDurationSec: number,
  liveSpeedKmh: number
): number {
  if (distanceMeters <= 0) return baseDurationSec;
  if (mode === 'WALKING' && liveSpeedKmh >= 1.2 && liveSpeedKmh <= 15) {
    const speedMps = (liveSpeedKmh * 1000) / 3600;
    return Math.max(30, Math.round(distanceMeters / speedMps));
  }
  if (mode === 'BICYCLING' && liveSpeedKmh >= 8 && liveSpeedKmh <= 35) {
    const speedMps = (liveSpeedKmh * 1000) / 3600;
    return Math.max(30, Math.round(distanceMeters / speedMps));
  }
  if (mode === 'DRIVING' && liveSpeedKmh >= 20 && liveSpeedKmh <= 120) {
    const liveSec = distanceMeters / ((liveSpeedKmh * 1000) / 3600);
    return Math.max(30, Math.round(baseDurationSec * 0.65 + liveSec * 0.35));
  }
  return baseDurationSec;
}

function renderSafeMarkdown(md: string) {
  const lines = md.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-2" />;

    const renderInlineBold = (text: string) => {
      const parts = text.split(/(\*\*[^*]+\*\*)/g);
      return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={idx}>{part}</span>;
      });
    };

    if (/^#{1,3}\s+/.test(trimmed)) {
      const heading = trimmed.replace(/^#{1,3}\s+/, '');
      return (
        <h4
          key={i}
          className="font-display text-sm font-bold text-emerald-700 dark:text-emerald-300 mt-3 first:mt-0"
        >
          {renderInlineBold(heading)}
        </h4>
      );
    }
    if (/^[-*•]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const cleanItem = trimmed.replace(/^([-*•]|\d+\.)\s+/, '');
      return (
        <div
          key={i}
          className="flex items-start gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
        >
          <span className="mt-2 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <div>{renderInlineBold(cleanItem)}</div>
        </div>
      );
    }
    return (
      <p key={i} className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
        {renderInlineBold(trimmed)}
      </p>
    );
  });
}

function createDestinationBeaconElement(label: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'flex flex-col items-center select-none pointer-events-auto cursor-pointer';

  const badge = document.createElement('div');
  badge.textContent = label;
  badge.style.padding = '3px 9px';
  badge.style.borderRadius = '8px';
  badge.style.fontSize = '11px';
  badge.style.fontWeight = '800';
  badge.style.letterSpacing = '0.04em';
  badge.style.color = '#ffffff';
  badge.style.boxShadow = '0 6px 18px rgba(0,0,0,0.45)';
  badge.style.border = '1.5px solid rgba(255,255,255,0.88)';
  badge.style.background = 'linear-gradient(135deg, #a855f7, #2563eb)';

  const stem = document.createElement('div');
  stem.style.width = '2px';
  stem.style.height = '14px';
  stem.style.background = '#a855f7';

  const dot = document.createElement('div');
  dot.style.width = '11px';
  dot.style.height = '11px';
  dot.style.borderRadius = '9999px';
  dot.style.border = '2px solid #ffffff';
  dot.style.background = '#a855f7';
  dot.style.boxShadow = '0 0 12px rgba(168,85,247,0.85)';

  wrap.appendChild(badge);
  wrap.appendChild(stem);
  wrap.appendChild(dot);
  return wrap;
}

function createLiveUserPointerElement(): {
  root: HTMLElement;
  arrowEl: HTMLElement;
  labelEl: HTMLElement;
  haloEl: HTMLElement;
} {
  const root = document.createElement('div');
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.style.alignItems = 'center';
  root.style.pointerEvents = 'none';
  root.style.userSelect = 'none';

  const labelEl = document.createElement('div');
  labelEl.textContent = 'YOU';
  labelEl.style.padding = '2px 8px';
  labelEl.style.marginBottom = '4px';
  labelEl.style.borderRadius = '7px';
  labelEl.style.fontSize = '10px';
  labelEl.style.fontWeight = '800';
  labelEl.style.letterSpacing = '0.04em';
  labelEl.style.color = '#022c22';
  labelEl.style.background = '#34d399';
  labelEl.style.border = '1.5px solid #ffffff';
  labelEl.style.boxShadow = '0 4px 14px rgba(0,0,0,0.45)';
  labelEl.style.whiteSpace = 'nowrap';

  const puckWrap = document.createElement('div');
  puckWrap.style.position = 'relative';
  puckWrap.style.width = '38px';
  puckWrap.style.height = '38px';
  puckWrap.style.display = 'flex';
  puckWrap.style.alignItems = 'center';
  puckWrap.style.justifyContent = 'center';

  const haloEl = document.createElement('div');
  haloEl.style.position = 'absolute';
  haloEl.style.inset = '0';
  haloEl.style.borderRadius = '9999px';
  haloEl.style.background = 'rgba(16, 185, 129, 0.28)';
  haloEl.style.border = '1.5px solid rgba(52, 211, 153, 0.75)';
  if (typeof haloEl.animate === 'function') {
    haloEl.animate(
      [
        { transform: 'scale(0.85)', opacity: 0.9 },
        { transform: 'scale(1.65)', opacity: 0 },
      ],
      { duration: 1800, iterations: Infinity, easing: 'ease-out' }
    );
  }

  // Rotating directional arrow cone
  const arrowEl = document.createElement('div');
  arrowEl.style.position = 'absolute';
  arrowEl.style.inset = '-4px';
  arrowEl.style.display = 'flex';
  arrowEl.style.alignItems = 'flex-start';
  arrowEl.style.justifyContent = 'center';
  arrowEl.style.transition = 'transform 220ms ease-out';

  const chevron = document.createElement('div');
  chevron.style.width = '0';
  chevron.style.height = '0';
  chevron.style.borderLeft = '7px solid transparent';
  chevron.style.borderRight = '7px solid transparent';
  chevron.style.borderBottom = '12px solid #ffffff';
  chevron.style.filter = 'drop-shadow(0 2px 4px rgba(0,0,0,0.65))';
  arrowEl.appendChild(chevron);

  const core = document.createElement('div');
  core.style.position = 'relative';
  core.style.width = '18px';
  core.style.height = '18px';
  core.style.borderRadius = '9999px';
  core.style.background = 'linear-gradient(135deg, #34d399, #059669)';
  core.style.border = '3px solid #ffffff';
  core.style.boxShadow = '0 0 18px rgba(16,185,129,0.95)';

  puckWrap.appendChild(haloEl);
  puckWrap.appendChild(arrowEl);
  puckWrap.appendChild(core);

  root.appendChild(labelEl);
  root.appendChild(puckWrap);

  return { root, arrowEl, labelEl, haloEl };
}

function createLandmarkPinElement(index: number, title: string, accentHex = '#fbbf24'): HTMLElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.title = title;
  btn.textContent = String(index + 1);
  btn.style.width = '26px';
  btn.style.height = '26px';
  btn.style.borderRadius = '9999px';
  btn.style.display = 'flex';
  btn.style.alignItems = 'center';
  btn.style.justifyContent = 'center';
  btn.style.fontSize = '11px';
  btn.style.fontWeight = '800';
  btn.style.color = '#0f172a';
  btn.style.background = accentHex;
  btn.style.border = '2px solid #ffffff';
  btn.style.boxShadow = '0 4px 12px rgba(0,0,0,0.4)';
  btn.style.cursor = 'pointer';
  return btn;
}

export function WorldMapsView({
  profile,
  sensors,
  weather,
  preferredName,
  theme,
  sageAuthState,
  onRequireSignIn,
  onRequireEmailVerification,
  onBackToSage,
}: WorldMapsViewProps) {
  const [webglAvailable, setWebglAvailable] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  });

  const [surfaceTheme, setSurfaceTheme] = useState<MapSurfaceTheme>(() =>
    theme === 'dark' ? 'night3d' : 'city3d'
  );
  const [perspective, setPerspective] = useState<CameraPerspective>('street3d');
  const [terrainEnabled, setTerrainEnabled] = useState<boolean>(() => resolveTerrainConfig().enabled);
  const [buildingsEnabled, setBuildingsEnabled] = useState<boolean>(true);
  const [isOrbiting, setIsOrbiting] = useState(false);
  const [autoFollowMe, setAutoFollowMe] = useState(true);
  const [showAllModeColors, setShowAllModeColors] = useState(true);
  const [lamyStageColors, setLamyStageColors] = useState(true);
  const [mapNotice, setMapNotice] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const [origin, setOrigin] = useState<LatLngPoint>(() => ({
    lat:
      sensors.gpsActive && typeof sensors.gpsLat === 'number'
        ? sensors.gpsLat
        : Number.isFinite(profile.weatherLat)
        ? profile.weatherLat
        : 37.7749,
    lng:
      sensors.gpsActive && typeof sensors.gpsLon === 'number'
        ? sensors.gpsLon
        : Number.isFinite(profile.weatherLon)
        ? profile.weatherLon
        : -122.4194,
  }));
  const [originSourceLabel, setOriginSourceLabel] = useState<string>(
    sensors.gpsActive && typeof sensors.gpsLat === 'number'
      ? 'Live Device GPS'
      : profile.weatherCity
      ? `${profile.weatherCity} (Saved City)`
      : 'Saved Location'
  );
  const [gpsTracking, setGpsTracking] = useState(false);
  const [gpsLocked, setGpsLocked] = useState(
    Boolean(sensors.gpsActive && typeof sensors.gpsLat === 'number')
  );
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [liveGpsSpeedKmh, setLiveGpsSpeedKmh] = useState<number | null>(null);
  const [liveHeadingDeg, setLiveHeadingDeg] = useState<number | null>(
    typeof sensors.gpsHeadingDeg === 'number' ? sensors.gpsHeadingDeg : null
  );
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(
    typeof sensors.gpsAccuracyM === 'number' ? sensors.gpsAccuracyM : null
  );
  const [userTrailCoords, setUserTrailCoords] = useState<[number, number][]>(() =>
    sensors.gpsActive && typeof sensors.gpsLat === 'number' && typeof sensors.gpsLon === 'number'
      ? [[sensors.gpsLon, sensors.gpsLat]]
      : []
  );

  const [destination, setDestination] = useState<{
    name: string;
    lat: number;
    lng: number;
    address?: string;
  } | null>(null);

  // Search & Nearby State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<OsmSearchPlace[]>([]);
  const [nearbyPlacesList, setNearbyPlacesList] = useState<{ label: string; places: OsmSearchPlace[] } | null>(null);
  const [pinModeActive, setPinModeActive] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchEmptyQuery, setSearchEmptyQuery] = useState<string | null>(null);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);

  // Route Options State
  const [routesByMode, setRoutesByMode] = useState<
    Partial<Record<LamyTravelMode, LamyRouteOption[]>>
  >({});
  const [selectedMode, setSelectedMode] = useState<LamyTravelMode>('WALKING');
  const [routesLoading, setRoutesLoading] = useState(false);
  const [routesError, setRoutesError] = useState<string | null>(null);
  const [routeRetryTick, setRouteRetryTick] = useState(0);

  // Lamy AI, Live Guidance & Voice State
  const [lamyResult, setLamyResult] = useState<LamyGuidanceResult | null>(null);
  const [lamyLoading, setLamyLoading] = useState(false);
  const [lamyError, setLamyError] = useState<string | null>(null);
  const [lamyQuestion, setLamyQuestion] = useState('');
  const [lamyLiveActive, setLamyLiveActive] = useState(false);
  const [liveNavUpdate, setLiveNavUpdate] = useState<LamyLiveUpdateResult | null>(null);
  const [liveUpdateLoading, setLiveUpdateLoading] = useState(false);
  const [showUpcomingTurns, setShowUpcomingTurns] = useState(false);
  const [lamyAudioLoading, setLamyAudioLoading] = useState(false);
  const [lamySpeaking, setLamySpeaking] = useState(false);
  const [autoSpeakLamy, setAutoSpeakLamy] = useState(true);
  const [lamyVoiceError, setLamyVoiceError] = useState<string | null>(null);
  const lamyAudioRef = useRef<HTMLAudioElement | null>(null);
  const lamyAudioCacheRef = useRef<Map<string, string>>(new Map());
  const lamyBaselineSecRef = useRef<number | null>(null);
  const lamyFastestPolylineRef = useRef<[number, number][]>([]);
  const lastLiveCheckRef = useRef<{ lat: number; lng: number; heading: number | null; ms: number } | null>(null);
  const lastSpokenAlertRef = useRef<{ text: string; key: string; ms: number }>({
    text: '',
    key: '',
    ms: 0,
  });

  // MapLibre Refs & Mutable Mirrors
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const originMarkerRef = useRef<maplibregl.Marker | null>(null);
  const pointerRefs = useRef<{
    arrowEl: HTMLElement;
    labelEl: HTMLElement;
    haloEl: HTMLElement;
  } | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);
  const landmarkMarkersRef = useRef<maplibregl.Marker[]>([]);
  const orbitFrameRef = useRef<number | null>(null);
  const pointerAnimFrameRef = useRef<number | null>(null);
  const displayedOriginRef = useRef<LatLngPoint>(origin);

  const surfaceThemeRef = useRef<MapSurfaceTheme>(surfaceTheme);
  const perspectiveRef = useRef<CameraPerspective>(perspective);
  const terrainEnabledRef = useRef<boolean>(terrainEnabled);
  const buildingsEnabledRef = useRef<boolean>(buildingsEnabled);
  const terrainRuntimeDisabledRef = useRef<boolean>(false);
  const terrainErrorCountRef = useRef<number>(0);
  const attributionControlRef = useRef<maplibregl.AttributionControl | null>(null);
  const autoFollowRef = useRef<boolean>(autoFollowMe);
  const pinModeRef = useRef<boolean>(pinModeActive);
  const liveHeadingRef = useRef<number | null>(liveHeadingDeg);
  const fallbackTierRef = useRef<Record<MapSurfaceTheme, number>>({
    city3d: 0,
    night3d: 0,
    streets: 0,
    satellite: 0,
  });
  const baseVectorSourceIdRef = useRef<string>(BASE_VECTOR_SOURCE_ID);
  const styleRequestSeqRef = useRef<number>(0);
  const styleLoadAbortRef = useRef<AbortController | null>(null);
  const firstTileRenderedRef = useRef(false);

  const lastGpsSampleRef = useRef<{ lat: number; lng: number; ms: number } | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const routeRequestKeyRef = useRef<string | null>(null);
  const routeRequestGuardRef = useRef(createLatestRequestGuard());
  const searchRequestGuardRef = useRef(createLatestRequestGuard());
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchDebounceTimerRef = useRef<number | null>(null);
  const nearbyAbortRef = useRef<AbortController | null>(null);
  const nearbyRequestGuardRef = useRef(createLatestRequestGuard());
  const originCoordsRef = useRef(origin);
  originCoordsRef.current = origin;
  const destinationCoordsRef = useRef(destination);
  destinationCoordsRef.current = destination;
  const routesCountRef = useRef(0);
  routesCountRef.current = Object.keys(routesByMode).length;

  useEffect(() => {
    surfaceThemeRef.current = surfaceTheme;
  }, [surfaceTheme]);

  useEffect(() => {
    perspectiveRef.current = perspective;
  }, [perspective]);

  useEffect(() => {
    terrainEnabledRef.current = terrainEnabled;
  }, [terrainEnabled]);

  useEffect(() => {
    buildingsEnabledRef.current = buildingsEnabled;
  }, [buildingsEnabled]);

  useEffect(() => {
    autoFollowRef.current = autoFollowMe;
  }, [autoFollowMe]);

  useEffect(() => {
    pinModeRef.current = pinModeActive;
  }, [pinModeActive]);

  useEffect(() => {
    liveHeadingRef.current = liveHeadingDeg;
  }, [liveHeadingDeg]);

  // Combine live GPS velocity + Terra Daily step gait cadence
  const effectiveMovement = useMemo(() => {
    const cadenceSpeedKmh =
      sensors.cadenceSpm >= 35
        ? Math.round(((sensors.cadenceSpm * 0.76 * 60) / 1000) * 10) / 10
        : 0;
    const rawGps =
      liveGpsSpeedKmh !== null
        ? liveGpsSpeedKmh
        : sensors.gpsActive && sensors.gpsSpeedKmh > 0
        ? sensors.gpsSpeedKmh
        : 0;

    const speedKmh = Math.round(Math.max(rawGps, cadenceSpeedKmh) * 10) / 10;
    const detectionSource =
      liveGpsSpeedKmh !== null && cadenceSpeedKmh > 0
        ? 'Live GPS + Gait Cadence'
        : liveGpsSpeedKmh !== null || (sensors.gpsActive && sensors.gpsSpeedKmh > 0)
        ? 'Real-Time GPS Velocity'
        : cadenceSpeedKmh > 0
        ? 'Step Gait Cadence'
        : gpsLocked
        ? 'Live GPS Position'
        : 'Saved Anchor (Lock GPS for live speed)';

    const classification = classifyMovementSpeed(speedKmh, sensors.cadenceSpm);
    return {
      speedKmh,
      cadenceSpm: sensors.cadenceSpm,
      detectionSource,
      classification: classification.label,
      toneClass: classification.toneClass,
    };
  }, [liveGpsSpeedKmh, sensors.gpsActive, sensors.gpsSpeedKmh, sensors.cadenceSpm, gpsLocked]);

  const appendTrailPoint = useCallback((lng: number, lat: number) => {
    setUserTrailCoords((prev) => {
      const last = prev[prev.length - 1];
      if (last && haversineMeters(last[1], last[0], lat, lng) < 3) {
        return prev;
      }
      const next = [...prev, [lng, lat] as [number, number]];
      return next.length > 320 ? next.slice(next.length - 320) : next;
    });
  }, []);

  // Sync live GPS coordinates streaming from Health Checkup (and gently follow camera across views)
  useEffect(() => {
    if (
      !sensors.gpsActive ||
      typeof sensors.gpsLat !== 'number' ||
      typeof sensors.gpsLon !== 'number'
    ) {
      return;
    }
    const nextLat = sensors.gpsLat;
    const nextLng = sensors.gpsLon;
    let computedHeading =
      typeof sensors.gpsHeadingDeg === 'number' ? sensors.gpsHeadingDeg : liveHeadingRef.current;

    const prev = originCoordsRef.current;
    if (
      prev.lat !== nextLat &&
      prev.lng !== nextLng &&
      haversineMeters(prev.lat, prev.lng, nextLat, nextLng) >= 2 &&
      sensors.gpsHeadingDeg == null
    ) {
      computedHeading = computeBearingDeg(prev.lat, prev.lng, nextLat, nextLng);
      setLiveHeadingDeg(computedHeading);
    }
    if (prev.lat !== nextLat || prev.lng !== nextLng) {
      setOrigin({ lat: nextLat, lng: nextLng });
    }
    setOriginSourceLabel('Live Device GPS');
    setGpsLocked(true);
    if (typeof sensors.gpsHeadingDeg === 'number') {
      setLiveHeadingDeg(sensors.gpsHeadingDeg);
    }
    if (typeof sensors.gpsAccuracyM === 'number') {
      setGpsAccuracyM(sensors.gpsAccuracyM);
    }
    appendTrailPoint(nextLng, nextLat);

    const map = mapRef.current;
    if (map && autoFollowRef.current) {
      map.easeTo({
        center: [nextLng, nextLat],
        bearing:
          perspectiveRef.current === 'street3d' &&
          computedHeading !== null &&
          sensors.gpsSpeedKmh >= 1.2
            ? computedHeading
            : map.getBearing(),
        duration: 450,
      });
    }
  }, [
    sensors.gpsActive,
    sensors.gpsLat,
    sensors.gpsLon,
    sensors.gpsSpeedKmh,
    sensors.gpsHeadingDeg,
    sensors.gpsAccuracyM,
    sensors.gpsUpdatedAtMs,
    appendTrailPoint,
  ]);

  const activeRouteOption = routesByMode[selectedMode]?.[0] ?? null;

  // Build latest GeoJSON collections so any style switch immediately restores all lines
  const latestGeoJsonRef = useRef<{
    compareRoutes: GeoFeatureCollection;
    activeLegs: GeoFeatureCollection;
    routeNodes: GeoFeatureCollection;
    lamyConnector: GeoFeatureCollection;
    userTrail: GeoFeatureCollection;
    userAccuracy: GeoFeatureCollection;
  }>({
    compareRoutes: { type: 'FeatureCollection', features: [] },
    activeLegs: { type: 'FeatureCollection', features: [] },
    routeNodes: { type: 'FeatureCollection', features: [] },
    lamyConnector: { type: 'FeatureCollection', features: [] },
    userTrail: { type: 'FeatureCollection', features: [] },
    userAccuracy: { type: 'FeatureCollection', features: [] },
  });

  const pushAllGeoJsonToMap = useCallback((map: maplibregl.Map | null) => {
    if (!map) return;
    const data = latestGeoJsonRef.current;
    const syncSource = (id: string, fc: GeoFeatureCollection) => {
      const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(fc as Parameters<maplibregl.GeoJSONSource['setData']>[0]);
    };
    syncSource('terra-user-accuracy', data.userAccuracy);
    syncSource('terra-user-trail', data.userTrail);
    syncSource('terra-routes-compare', data.compareRoutes);
    syncSource('terra-route-legs', data.activeLegs);
    syncSource('terra-lamy-connector', data.lamyConnector);
    syncSource('terra-route-nodes', data.routeNodes);
  }, []);

  const refreshAttributionControl = useCallback(
    (
      map: maplibregl.Map,
      activeSurface: MapSurfaceTheme,
      tier: number,
      activeTerrain: boolean
    ) => {
      const credits = buildActiveAttributionList({
        surface: activeSurface,
        terrainEnabled: activeTerrain && !terrainRuntimeDisabledRef.current,
        tier,
      });
      if (attributionControlRef.current) {
        try {
          map.removeControl(attributionControlRef.current);
        } catch {
          // Ignore if already detached
        }
      }
      const nextCtrl = new maplibregl.AttributionControl({
        compact: true,
        customAttribution: credits,
      });
      attributionControlRef.current = nextCtrl;
      map.addControl(nextCtrl, 'bottom-left');
    },
    []
  );

  // Independently applies 3D Terrain DEM (elevation) and 3D Building extrusions
  const applyTerrainAndBuildings = useCallback(
    (
      map: maplibregl.Map,
      activeSurface: MapSurfaceTheme,
      activePerspective: CameraPerspective,
      activeTerrainEnabled: boolean,
      activeBuildingsEnabled: boolean
    ) => {
      const descriptor = getMapSurfaceDescriptor(activeSurface);
      const terrainConfig = resolveTerrainConfig();
      const shouldShowTerrain =
        activeTerrainEnabled &&
        !terrainRuntimeDisabledRef.current &&
        terrainConfig.enabled &&
        terrainConfig.sourceSpec !== null &&
        descriptor.supportsTerrain &&
        activePerspective !== 'flat2d';

      const style = map.getStyle();
      const layers = style?.layers ?? [];
      const firstLabelOrRouteId = layers.find(
        (l: maplibregl.LayerSpecification) =>
          (l.type === 'symbol' &&
            Boolean((l as { layout?: Record<string, unknown> }).layout?.['text-field'])) ||
          l.id.startsWith('terra-user-') ||
          l.id.startsWith('terra-route')
      )?.id;

      // 1) Genuine 3D Elevation Terrain (raster-dem + setTerrain + optional subtle hillshade)
      if (shouldShowTerrain && terrainConfig.sourceSpec) {
        try {
          if (!map.getSource(terrainConfig.sourceId)) {
            map.addSource(terrainConfig.sourceId, terrainConfig.sourceSpec);
          }
          map.setTerrain({
            source: terrainConfig.sourceId,
            exaggeration: terrainConfig.exaggeration,
          });
          if (descriptor.supportsHillshade) {
            if (!map.getLayer(terrainConfig.hillshadeLayerId)) {
              map.addLayer(
                {
                  id: terrainConfig.hillshadeLayerId,
                  type: 'hillshade',
                  source: terrainConfig.sourceId,
                  paint: {
                    'hillshade-exaggeration': 0.28,
                    'hillshade-shadow-color': 'rgba(15, 23, 42, 0.45)',
                    'hillshade-highlight-color': 'rgba(255, 255, 255, 0.32)',
                  },
                },
                firstLabelOrRouteId
              );
            } else {
              map.setLayoutProperty(terrainConfig.hillshadeLayerId, 'visibility', 'visible');
            }
          } else if (map.getLayer(terrainConfig.hillshadeLayerId)) {
            map.setLayoutProperty(terrainConfig.hillshadeLayerId, 'visibility', 'none');
          }
        } catch {
          // Graceful fallback if renderer cannot apply DEM terrain
        }
      } else {
        try {
          map.setTerrain(null);
          if (map.getLayer(terrainConfig.hillshadeLayerId)) {
            map.setLayoutProperty(terrainConfig.hillshadeLayerId, 'visibility', 'none');
          }
        } catch {
          // Ignore if terrain is not initialized
        }
      }

      // 2) 3D Building Extrusions (kept independent from DEM elevation terrain)
      const sources = style?.sources ?? {};
      const candidateBaseId =
        baseVectorSourceIdRef.current || identifyBaseVectorSourceId(style);
      const vectorSourceName =
        sources[candidateBaseId]?.type === 'vector' ? candidateBaseId : null;
      const existingExtrusions = (map.getStyle()?.layers ?? []).filter(
        (l: maplibregl.LayerSpecification) => l.type === 'fill-extrusion'
      );
      const shouldShowBuildings =
        activeBuildingsEnabled && descriptor.supportsExtrudedBuildings && Boolean(vectorSourceName);

      if (vectorSourceName && existingExtrusions.length === 0 && shouldShowBuildings) {
        const isNight = activeSurface === 'night3d';
        try {
          map.addLayer(
            {
              id: BUILDINGS_LAYER_ID,
              source: vectorSourceName,
              'source-layer': 'building',
              type: 'fill-extrusion',
              minzoom: 14,
              paint: {
                'fill-extrusion-color': [
                  'interpolate',
                  ['linear'],
                  ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
                  0,
                  isNight ? '#1e293b' : '#cbd5e1',
                  60,
                  isNight ? '#334155' : '#94a3b8',
                  180,
                  isNight ? '#0f766e' : '#64748b',
                ],
                'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 12],
                'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
                'fill-extrusion-opacity': descriptor.buildingOpacity || (isNight ? 0.88 : 0.72),
              },
            },
            firstLabelOrRouteId
          );
        } catch {
          // Ignore if vector source-layer structure differs
        }
      }

      for (const layer of (map.getStyle()?.layers ?? []).filter(
        (l: maplibregl.LayerSpecification) => l.type === 'fill-extrusion'
      )) {
        try {
          map.setLayoutProperty(
            layer.id,
            'visibility',
            shouldShowBuildings ? 'visible' : 'none'
          );
        } catch {
          // Ignore if layer visibility cannot be mutated
        }
      }
    },
    []
  );

  // Helper to configure projection, sky, terrain, buildings, and custom route/pointer layers
  const configureMapStyleLayers = useCallback(
    (map: maplibregl.Map, activeSurface: MapSurfaceTheme, activePerspective: CameraPerspective) => {
      try {
        map.setProjection({ type: activePerspective === 'globe' ? 'globe' : 'mercator' });
      } catch {
        // Ignore if renderer doesn't switch projection
      }

      try {
        map.setSky({
          'sky-color':
            activeSurface === 'night3d'
              ? '#080e1c'
              : activeSurface === 'satellite'
              ? '#38bdf8'
              : '#7dd3fc',
          'sky-horizon-blend': 0.55,
          'horizon-color':
            activeSurface === 'night3d'
              ? '#1e293b'
              : activeSurface === 'satellite'
              ? '#bae6fd'
              : '#e0f2fe',
          'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0.4, 14, 0],
        });
      } catch {
        // Ignore if sky spec unsupported
      }

      applyTerrainAndBuildings(
        map,
        activeSurface,
        activePerspective,
        terrainEnabledRef.current,
        buildingsEnabledRef.current
      );

      const ensureGeoSource = (id: string) => {
        if (!map.getSource(id)) {
          map.addSource(id, {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
        }
      };

      // 1) User Live Accuracy Circle
      ensureGeoSource('terra-user-accuracy');
      if (!map.getLayer('terra-user-accuracy-fill')) {
        map.addLayer({
          id: 'terra-user-accuracy-fill',
          type: 'fill',
          source: 'terra-user-accuracy',
          paint: { 'fill-color': '#10b981', 'fill-opacity': 0.14 },
        });
      }
      if (!map.getLayer('terra-user-accuracy-ring')) {
        map.addLayer({
          id: 'terra-user-accuracy-ring',
          type: 'line',
          source: 'terra-user-accuracy',
          paint: { 'line-color': '#34d399', 'line-width': 1.5, 'line-opacity': 0.55 },
        });
      }

      // 2) Live User Movement Breadcrumb Trail
      ensureGeoSource('terra-user-trail');
      if (!map.getLayer('terra-user-trail-line')) {
        map.addLayer({
          id: 'terra-user-trail-line',
          type: 'line',
          source: 'terra-user-trail',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#34d399',
            'line-width': 4,
            'line-dasharray': [1.5, 1.5],
            'line-opacity': 0.88,
          },
        });
      }

      // 3) Alternate Mode Colored Comparison Routes (clickable right on map)
      ensureGeoSource('terra-routes-compare');
      if (!map.getLayer('terra-routes-compare-line')) {
        map.addLayer({
          id: 'terra-routes-compare-line',
          type: 'line',
          source: 'terra-routes-compare',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#38bdf8'],
            'line-width': 4,
            'line-dasharray': [2.2, 1.6],
            'line-opacity': 0.65,
          },
        });
      }

      // 4) Active / Lamy Recommended Stage-Colored Route
      ensureGeoSource('terra-route-legs');
      if (!map.getLayer('terra-route-legs-casing')) {
        map.addLayer({
          id: 'terra-route-legs-casing',
          type: 'line',
          source: 'terra-route-legs',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'casing'], '#064e3b'],
            'line-width': 11,
            'line-opacity': 0.78,
          },
        });
      }
      if (!map.getLayer('terra-route-legs-line')) {
        map.addLayer({
          id: 'terra-route-legs-line',
          type: 'line',
          source: 'terra-route-legs',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'color'], '#10b981'],
            'line-width': 6,
            'line-opacity': 0.96,
          },
        });
      }
      if (!map.getLayer('terra-route-legs-direction')) {
        map.addLayer({
          id: 'terra-route-legs-direction',
          type: 'line',
          source: 'terra-route-legs',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': ['coalesce', ['get', 'dashColor'], '#ffffff'],
            'line-width': 2,
            'line-dasharray': [1.6, 2.8],
            'line-opacity': 0.85,
          },
        });
      }

      // 5) Lamy First-Move / Orientation Magenta Line
      ensureGeoSource('terra-lamy-connector');
      if (!map.getLayer('terra-lamy-connector-line')) {
        map.addLayer({
          id: 'terra-lamy-connector-line',
          type: 'line',
          source: 'terra-lamy-connector',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#ec4899',
            'line-width': 4.5,
            'line-dasharray': [2, 2],
            'line-opacity': 0.95,
          },
        });
      }

      // 6) Colored Stage Transition Waypoint Nodes
      ensureGeoSource('terra-route-nodes');
      if (!map.getLayer('terra-route-nodes-circle')) {
        map.addLayer({
          id: 'terra-route-nodes-circle',
          type: 'circle',
          source: 'terra-route-nodes',
          paint: {
            'circle-radius': 7,
            'circle-color': ['coalesce', ['get', 'color'], '#06b6d4'],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ffffff',
          },
        });
      }

      pushAllGeoJsonToMap(map);
      refreshAttributionControl(
        map,
        activeSurface,
        fallbackTierRef.current[activeSurface],
        terrainEnabledRef.current
      );
    },
    [pushAllGeoJsonToMap, applyTerrainAndBuildings, refreshAttributionControl]
  );

  // Initialize MapLibre GL JS instance once using the OpenFreeMap Style Composer
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || !webglAvailable) return;

    maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);

    let disposed = false;
    const bootAbort = new AbortController();
    styleLoadAbortRef.current?.abort();
    styleLoadAbortRef.current = bootAbort;
    const bootReqSeq = ++styleRequestSeqRef.current;

    let map: maplibregl.Map | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const onContextLost = () => setWebglAvailable(false);

    void (async () => {
      let initialComposed;
      try {
        initialComposed = await loadComposedMapStyle({
          surface: surfaceThemeRef.current,
          tier: fallbackTierRef.current[surfaceThemeRef.current],
          terrainEnabled: terrainEnabledRef.current,
          signal: bootAbort.signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        return;
      }

      if (disposed || bootAbort.signal.aborted || bootReqSeq !== styleRequestSeqRef.current) {
        return;
      }

      fallbackTierRef.current[surfaceThemeRef.current] = initialComposed.tier;
      baseVectorSourceIdRef.current = initialComposed.baseVectorSourceId;

      let createdMap: maplibregl.Map;
      try {
        createdMap = new maplibregl.Map({
          container,
          style: initialComposed.style,
          center: [origin.lng, origin.lat],
          zoom: 15.6,
          pitch: 58,
          bearing: liveHeadingDeg ?? -15,
          maxPitch: 75,
          attributionControl: false,
        });
      } catch {
        setWebglAvailable(false);
        return;
      }

      map = createdMap;
      createdMap.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      refreshAttributionControl(
        createdMap,
        surfaceThemeRef.current,
        initialComposed.tier,
        terrainEnabledRef.current
      );

      canvas = createdMap.getCanvas();
      canvas.addEventListener('webglcontextlost', onContextLost);

      const onUserInteract = () => {
        setIsOrbiting(false);
      };
      const onUserDrag = () => {
        setIsOrbiting(false);
        setAutoFollowMe(false);
      };
      createdMap.on('dragstart', onUserDrag);
      createdMap.on('wheel', onUserInteract);
      createdMap.on('touchstart', onUserInteract);

      // Keep the live YOU pointer cone aligned whenever the user or Orbit rotates the map
      const syncArrowToBearing = () => {
        if (!pointerRefs.current) return;
        const heading = liveHeadingRef.current;
        const angle = heading !== null ? heading - (createdMap.getBearing() || 0) : 0;
        pointerRefs.current.arrowEl.style.transform = `rotate(${Math.round(angle)}deg)`;
      };
      createdMap.on('rotate', syncArrowToBearing);

      // Clicking a colored comparison route line directly switches active travel mode
      createdMap.on('click', 'terra-routes-compare-line', (e) => {
        const modeProp = e.features?.[0]?.properties?.mode as LamyTravelMode | undefined;
        if (modeProp && MODE_COLORS[modeProp]) {
          setSelectedMode(modeProp);
        }
      });
      createdMap.on('mouseenter', 'terra-routes-compare-line', () => {
        createdMap.getCanvas().style.cursor = 'pointer';
      });
      createdMap.on('mouseleave', 'terra-routes-compare-line', () => {
        createdMap.getCanvas().style.cursor = '';
      });

      createdMap.on('click', (e: MapMouseEvent) => {
        const lng = e.lngLat.lng;
        const lat = e.lngLat.lat;
        if (e.originalEvent.shiftKey || pinModeRef.current) {
          setDestination({
            name: `Pinned Spot (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
            lat,
            lng,
          });
          setPinModeActive(false);
          setLamyResult(null);
          setLamyError(null);
        }
      });

      createdMap.on('sourcedata', (evt) => {
        if (evt.isSourceLoaded && !isTerrainSourceError(evt)) {
          firstTileRenderedRef.current = true;
          setMapNotice((prev) =>
            prev && /3D elevation terrain/i.test(prev) ? prev : null
          );
        }
      });

      createdMap.on('style.load', () => {
        configureMapStyleLayers(createdMap, surfaceThemeRef.current, perspectiveRef.current);
        if (originMarkerRef.current) {
          originMarkerRef.current.addTo(createdMap);
        }
        syncArrowToBearing();
      });

      // Automatic style resilience if a tile/style CDN has network trouble.
      // Terrain DEM tile errors are isolated so they disable elevation cleanly without reloading the base style.
      createdMap.on('error', (evt) => {
        if (isTerrainSourceError(evt)) {
          terrainErrorCountRef.current += 1;
          if (terrainErrorCountRef.current >= 3 && !terrainRuntimeDisabledRef.current) {
            terrainRuntimeDisabledRef.current = true;
            terrainEnabledRef.current = false;
            setTerrainEnabled(false);
            try {
              createdMap.setTerrain(null);
              if (createdMap.getLayer(TERRAIN_HILLSHADE_LAYER_ID)) {
                createdMap.setLayoutProperty(TERRAIN_HILLSHADE_LAYER_ID, 'visibility', 'none');
              }
            } catch {
              // Ignore cleanup failure
            }
            refreshAttributionControl(
              createdMap,
              surfaceThemeRef.current,
              fallbackTierRef.current[surfaceThemeRef.current],
              false
            );
            setMapNotice(
              '3D elevation terrain is temporarily unavailable on your network. Base map and 3D buildings remain active.'
            );
          }
          return;
        }

        if (isSatelliteSourceError(evt)) {
          return;
        }

        const activeSurface = surfaceThemeRef.current;
        const currentTier = fallbackTierRef.current[activeSurface];
        const msg = String(evt?.error?.message || '');
        if (/aborterror|aborted/i.test(msg)) {
          return;
        }
        const isStyleOrTileBootFailure =
          !firstTileRenderedRef.current ||
          /Failed to fetch|NetworkError|style|openfreemap|pbf|tile/i.test(msg);

        if (isStyleOrTileBootFailure && currentTier < 2) {
          const nextTier = currentTier + 1;
          fallbackTierRef.current[activeSurface] = nextTier;
          styleLoadAbortRef.current?.abort();
          const fallbackAbort = new AbortController();
          styleLoadAbortRef.current = fallbackAbort;
          const fallbackReqSeq = ++styleRequestSeqRef.current;

          void loadComposedMapStyle({
            surface: activeSurface,
            tier: nextTier,
            terrainEnabled: terrainEnabledRef.current,
            signal: fallbackAbort.signal,
          })
            .then((composed) => {
              if (
                disposed ||
                fallbackAbort.signal.aborted ||
                fallbackReqSeq !== styleRequestSeqRef.current ||
                mapRef.current !== createdMap
              ) {
                return;
              }
              fallbackTierRef.current[activeSurface] = composed.tier;
              baseVectorSourceIdRef.current = composed.baseVectorSourceId;
              createdMap.setStyle(composed.style);
              refreshAttributionControl(
                createdMap,
                activeSurface,
                composed.tier,
                terrainEnabledRef.current
              );
            })
            .catch(() => {
              // Ignore aborted or redundant fallback load
            });
        } else if (currentTier >= 2 && isStyleOrTileBootFailure) {
          setMapNotice(
            'Map tile servers are temporarily unreachable on your network. Lamy navigation and GPS speed telemetry remain active.'
          );
        }
      });

      resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => {
              createdMap.resize();
            })
          : null;
      resizeObserver?.observe(container);

      mapRef.current = createdMap;
      setMapReady(true);
    })();

    return () => {
      disposed = true;
      setMapReady(false);
      bootAbort.abort();
      styleLoadAbortRef.current?.abort();
      styleLoadAbortRef.current = null;
      resizeObserver?.disconnect();
      if (canvas) {
        canvas.removeEventListener('webglcontextlost', onContextLost);
      }
      if (orbitFrameRef.current !== null) cancelAnimationFrame(orbitFrameRef.current);
      if (pointerAnimFrameRef.current !== null) cancelAnimationFrame(pointerAnimFrameRef.current);
      originMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      landmarkMarkersRef.current.forEach((m) => m.remove());
      map?.remove();
      mapRef.current = null;
      originMarkerRef.current = null;
      pointerRefs.current = null;
      attributionControlRef.current = null;
    };
    // Intentionally initialize once; react to style/perspective/routes via dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglAvailable]);

  // Switch map surface theme cleanly via OpenFreeMap Style Composer
  const handleSurfaceChange = useCallback(
    (nextSurface: MapSurfaceTheme) => {
      setSurfaceTheme(nextSurface);
      surfaceThemeRef.current = nextSurface;
      firstTileRenderedRef.current = false;
      setMapNotice(null);

      const map = mapRef.current;
      if (!map) return;

      styleLoadAbortRef.current?.abort();
      const abortCtrl = new AbortController();
      styleLoadAbortRef.current = abortCtrl;
      const reqSeq = ++styleRequestSeqRef.current;

      void loadComposedMapStyle({
        surface: nextSurface,
        tier: fallbackTierRef.current[nextSurface],
        terrainEnabled: terrainEnabledRef.current,
        signal: abortCtrl.signal,
      })
        .then((composed) => {
          if (
            abortCtrl.signal.aborted ||
            reqSeq !== styleRequestSeqRef.current ||
            mapRef.current !== map
          ) {
            return;
          }
          fallbackTierRef.current[nextSurface] = composed.tier;
          baseVectorSourceIdRef.current = composed.baseVectorSourceId;
          map.setStyle(composed.style);
          refreshAttributionControl(
            map,
            nextSurface,
            composed.tier,
            terrainEnabledRef.current
          );
        })
        .catch(() => {
          // Ignore aborted surface transition
        });
    },
    [refreshAttributionControl]
  );

  // Independently toggle 3D elevation terrain (DEM) or 3D building extrusions without reloading style
  const handleToggleTerrain = useCallback(() => {
    const next = !terrainEnabledRef.current;
    if (next) {
      terrainRuntimeDisabledRef.current = false;
      terrainErrorCountRef.current = 0;
    }
    terrainEnabledRef.current = next;
    setTerrainEnabled(next);
    const map = mapRef.current;
    if (!map) return;
    applyTerrainAndBuildings(
      map,
      surfaceThemeRef.current,
      perspectiveRef.current,
      next,
      buildingsEnabledRef.current
    );
    refreshAttributionControl(
      map,
      surfaceThemeRef.current,
      fallbackTierRef.current[surfaceThemeRef.current],
      next
    );
  }, [applyTerrainAndBuildings, refreshAttributionControl]);

  const handleToggleBuildings = useCallback(() => {
    const next = !buildingsEnabledRef.current;
    buildingsEnabledRef.current = next;
    setBuildingsEnabled(next);
    const map = mapRef.current;
    if (!map) return;
    applyTerrainAndBuildings(
      map,
      surfaceThemeRef.current,
      perspectiveRef.current,
      terrainEnabledRef.current,
      next
    );
  }, [applyTerrainAndBuildings]);

  // Switch camera perspective cleanly (Street 3D / Earth Globe / 2D Flat)
  const applyCameraPerspective = useCallback(
    (nextPerspective: CameraPerspective) => {
      setPerspective(nextPerspective);
      perspectiveRef.current = nextPerspective;
      setIsOrbiting(false);
      const map = mapRef.current;
      if (!map) return;
      try {
        map.setProjection({ type: nextPerspective === 'globe' ? 'globe' : 'mercator' });
      } catch {
        // Ignore projection switch if unsupported
      }
      applyTerrainAndBuildings(
        map,
        surfaceThemeRef.current,
        nextPerspective,
        terrainEnabledRef.current,
        buildingsEnabledRef.current
      );
      const focusTarget = destination
        ? {
            lng: (origin.lng + destination.lng) / 2,
            lat: (origin.lat + destination.lat) / 2,
          }
        : origin;

      if (nextPerspective === 'globe') {
        map.flyTo({
          center: [origin.lng, origin.lat],
          zoom: Math.max(2.6, Math.min(map.getZoom(), 5.2)),
          pitch: 14,
          bearing: 0,
          duration: 1100,
          essential: true,
        });
      } else if (nextPerspective === 'flat2d') {
        map.easeTo({
          center: [focusTarget.lng, focusTarget.lat],
          zoom: destination ? 13.8 : 15.8,
          pitch: 0,
          bearing: 0,
          duration: 650,
        });
      } else {
        map.flyTo({
          center: [focusTarget.lng, focusTarget.lat],
          zoom: destination ? 14.3 : 16.0,
          pitch: 58,
          bearing: liveHeadingDeg ?? -15,
          duration: 950,
          essential: true,
        });
      }
    },
    [destination, origin, liveHeadingDeg, applyTerrainAndBuildings]
  );

  // Smooth 360° orbit tour loop (respects reduced motion)
  useEffect(() => {
    if (!isOrbiting || !mapRef.current) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setIsOrbiting(false);
      return;
    }

    let lastTs = performance.now();
    const tick = (now: number) => {
      const map = mapRef.current;
      if (!map) return;
      const dt = Math.min(64, now - lastTs);
      lastTs = now;
      if (perspectiveRef.current === 'globe') {
        const c = map.getCenter();
        map.setCenter([c.lng + dt * 0.008, c.lat]);
      } else {
        map.setBearing((map.getBearing() + dt * 0.015) % 360);
      }
      orbitFrameRef.current = requestAnimationFrame(tick);
    };
    orbitFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (orbitFrameRef.current !== null) {
        cancelAnimationFrame(orbitFrameRef.current);
        orbitFrameRef.current = null;
      }
    };
  }, [isOrbiting]);

  // Smooth Real-Time Gliding User Pointer + Live Heading Chevron Rotation
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!originMarkerRef.current) {
      const created = createLiveUserPointerElement();
      created.root.style.zIndex = '25';
      pointerRefs.current = {
        arrowEl: created.arrowEl,
        labelEl: created.labelEl,
        haloEl: created.haloEl,
      };
      displayedOriginRef.current = origin;
      originMarkerRef.current = new maplibregl.Marker({
        element: created.root,
        anchor: 'center',
      })
        .setLngLat([origin.lng, origin.lat])
        .addTo(map);
    }

    if (pointerRefs.current) {
      const headingAngle =
        liveHeadingDeg !== null
          ? liveHeadingDeg - (map.getBearing() || 0)
          : 0;
      pointerRefs.current.arrowEl.style.transform = `rotate(${Math.round(headingAngle)}deg)`;
      pointerRefs.current.labelEl.textContent =
        effectiveMovement.speedKmh >= 0.8
          ? `YOU · ${effectiveMovement.speedKmh.toFixed(1)} km/h`
          : 'YOU';
      pointerRefs.current.haloEl.style.borderColor =
        effectiveMovement.speedKmh >= 0.8 ? '#34d399' : 'rgba(52, 211, 153, 0.55)';
    }

    const startPos = displayedOriginRef.current;
    const distM = haversineMeters(startPos.lat, startPos.lng, origin.lat, origin.lng);
    if (distM < 0.3 || distM > 1500) {
      displayedOriginRef.current = origin;
      originMarkerRef.current.setLngLat([origin.lng, origin.lat]);
      return;
    }

    if (pointerAnimFrameRef.current !== null) {
      cancelAnimationFrame(pointerAnimFrameRef.current);
    }

    const animStart = performance.now();
    const durationMs = 420;
    const step = (now: number) => {
      const t = Math.min(1, (now - animStart) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const lat = startPos.lat + (origin.lat - startPos.lat) * eased;
      const lng = startPos.lng + (origin.lng - startPos.lng) * eased;
      displayedOriginRef.current = { lat, lng };
      originMarkerRef.current?.setLngLat([lng, lat]);
      if (t < 1) {
        pointerAnimFrameRef.current = requestAnimationFrame(step);
      }
    };
    pointerAnimFrameRef.current = requestAnimationFrame(step);
  }, [origin, liveHeadingDeg, effectiveMovement.speedKmh, mapReady]);

  // Sync Destination Marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (destination) {
      if (!destMarkerRef.current) {
        destMarkerRef.current = new maplibregl.Marker({
          element: createDestinationBeaconElement('GO'),
          anchor: 'bottom',
        })
          .setLngLat([destination.lng, destination.lat])
          .addTo(map);
      } else {
        destMarkerRef.current.setLngLat([destination.lng, destination.lat]);
      }
    } else if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }
  }, [destination, mapReady]);

  // Sync Lamy Grounded Landmark Pins & Suggested Focus Spot Pin on Map
  useEffect(() => {
    const map = mapRef.current;
    landmarkMarkersRef.current.forEach((m) => m.remove());
    landmarkMarkersRef.current = [];
    if (!map || !lamyResult?.groundedPlaces.length) return;

    lamyResult.groundedPlaces.forEach((place: LamyGroundedPlace, idx: number) => {
      if (typeof place.lat !== 'number' || typeof place.lng !== 'number') return;
      const isFocus =
        lamyResult.focusSpot &&
        Math.abs(lamyResult.focusSpot.lat - place.lat) < 0.0002 &&
        Math.abs(lamyResult.focusSpot.lng - place.lng) < 0.0002;
      const el = createLandmarkPinElement(idx, place.title, isFocus ? '#ec4899' : '#fbbf24');
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        setIsOrbiting(false);
        map.flyTo({
          center: [place.lng as number, place.lat as number],
          zoom: 16.8,
          pitch: perspectiveRef.current === 'flat2d' ? 0 : 60,
          duration: 900,
        });
      });
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([place.lng, place.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 18, closeButton: false }).setHTML(
            `<div style="font-family:sans-serif;font-size:12px;color:#0f172a;padding:2px 4px;">
              <strong>${place.title.replace(/</g, '&lt;')}</strong><br/>
              <span style="color:#475569;">${(place.kind || 'Place').replace(/</g, '&lt;')}${
              typeof place.distanceMeters === 'number' ? ` · ${formatKmAndMiles(place.distanceMeters)}` : ''
            }</span>
            </div>`
          )
        )
        .addTo(map);
      landmarkMarkersRef.current.push(marker);
    });
  }, [lamyResult, mapReady]);

  // GPS Watch Lifecycle
  const stopGpsLock = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== 'undefined' &&
      'geolocation' in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsTracking(false);
  }, []);

  const startGpsLock = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatusMsg('Geolocation is unavailable in this browser.');
      return;
    }
    stopGpsLock();
    setGpsTracking(true);
    setAutoFollowMe(true);
    setGpsStatusMsg('Acquiring live satellite GPS lock...');

    let initialSnapDone = false;
    const onPos = (pos: GeolocationPosition) => {
      const { latitude, longitude, speed, heading, accuracy } = pos.coords;
      const nowMs = Date.now();
      let speedKmh: number | null =
        typeof speed === 'number' && Number.isFinite(speed) && speed >= 0
          ? Math.round(speed * 3.6 * 10) / 10
          : null;
      let resolvedHeading: number | null =
        typeof heading === 'number' && Number.isFinite(heading) ? Math.round(heading) : null;

      if (lastGpsSampleRef.current) {
        const distM = haversineMeters(
          lastGpsSampleRef.current.lat,
          lastGpsSampleRef.current.lng,
          latitude,
          longitude
        );
        const dtSec = Math.max(0.5, (nowMs - lastGpsSampleRef.current.ms) / 1000);
        if (speedKmh === null && distM >= 3 && distM <= 1500) {
          const calcKmh = (distM / dtSec) * 3.6;
          if (calcKmh <= 200) speedKmh = Math.round(calcKmh * 10) / 10;
        }
        if (resolvedHeading === null && distM >= 3) {
          resolvedHeading = computeBearingDeg(
            lastGpsSampleRef.current.lat,
            lastGpsSampleRef.current.lng,
            latitude,
            longitude
          );
        }
      }
      lastGpsSampleRef.current = { lat: latitude, lng: longitude, ms: nowMs };

      setOrigin({ lat: latitude, lng: longitude });
      setOriginSourceLabel('Live Device GPS');
      setGpsLocked(true);
      setGpsStatusMsg(null);
      if (speedKmh !== null) setLiveGpsSpeedKmh(speedKmh);
      if (resolvedHeading !== null) setLiveHeadingDeg(resolvedHeading);
      if (typeof accuracy === 'number' && Number.isFinite(accuracy)) {
        setGpsAccuracyM(Math.round(accuracy));
      }
      appendTrailPoint(longitude, latitude);

      if (mapRef.current && autoFollowRef.current) {
        if (!initialSnapDone) {
          initialSnapDone = true;
          mapRef.current.flyTo({
            center: [longitude, latitude],
            zoom: perspectiveRef.current === 'globe' ? Math.max(mapRef.current.getZoom(), 3.2) : 16.2,
            pitch: perspectiveRef.current === 'flat2d' ? 0 : perspectiveRef.current === 'globe' ? 14 : 58,
            bearing: perspectiveRef.current === 'street3d' ? (resolvedHeading ?? -12) : 0,
            duration: 950,
          });
        } else {
          mapRef.current.easeTo({
            center: [longitude, latitude],
            bearing:
              perspectiveRef.current === 'street3d' &&
              resolvedHeading !== null &&
              (speedKmh ?? 0) >= 1.2
                ? resolvedHeading
                : mapRef.current.getBearing(),
            duration: 450,
          });
        }
      }
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      onPos,
      (err) => {
        setGpsTracking(false);
        setGpsStatusMsg(
          err.code === 1
            ? 'Location access is off. Allow Location in browser settings to lock live GPS.'
            : 'Unable to acquire high-precision GPS right now. Using saved city center.'
        );
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 }
    );
  }, [stopGpsLock, appendTrailPoint]);

  // Live Device Compass Heading Listener so YOU pointer rotates immediately when you turn
  useEffect(() => {
    if (typeof window === 'undefined' || !gpsTracking) return;
    const onOrientation = (ev: Event) => {
      const e = ev as DeviceOrientationEvent & { webkitCompassHeading?: number };
      let deg: number | null = null;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        deg = Math.round(e.webkitCompassHeading);
      } else if (e.absolute && typeof e.alpha === 'number' && Number.isFinite(e.alpha)) {
        deg = Math.round((360 - e.alpha) % 360);
      }
      if (deg !== null) {
        const normalized = ((deg % 360) + 360) % 360;
        setLiveHeadingDeg(normalized);
      }
    };
    window.addEventListener('deviceorientationabsolute', onOrientation, true);
    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientation, true);
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [gpsTracking]);

  // Automatically start real-time GPS tracking on mount if already granted or Permissions API unavailable
  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    let active = true;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (active && status.state === 'granted') {
            startGpsLock();
          }
        })
        .catch(() => {
          // Permissions API optional on some browsers
        });
    }
    return () => {
      active = false;
      stopGpsLock();
    };
  }, [startGpsLock, stopGpsLock]);

  // Debounced Zero-Cost OpenStreetMap Search (abort-safe & stale-result guarded)
  useEffect(() => {
    const trimmed = normalizeSearchQuery(searchQuery);
    if (searchDebounceTimerRef.current !== null) {
      window.clearTimeout(searchDebounceTimerRef.current);
      searchDebounceTimerRef.current = null;
    }
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;

    if (trimmed.length < 2) {
      searchRequestGuardRef.current.invalidate();
      setSearchResults([]);
      setSearchEmptyQuery(null);
      setSearchError(null);
      setSearchLoading(false);
      return;
    }
    if (destination && trimmed === normalizeSearchQuery(destination.name)) {
      searchRequestGuardRef.current.invalidate();
      setSearchEmptyQuery(null);
      setSearchLoading(false);
      return;
    }

    const reqSeq = searchRequestGuardRef.current.next();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    const timer = window.setTimeout(() => {
      searchDebounceTimerRef.current = null;
      if (controller.signal.aborted || !searchRequestGuardRef.current.isCurrent(reqSeq)) return;
      setSearchLoading(true);
      setSearchError(null);
      setSearchEmptyQuery(null);
      searchOsmPlaces(trimmed, origin.lat, origin.lng, controller.signal)
        .then((places) => {
          if (controller.signal.aborted || !searchRequestGuardRef.current.isCurrent(reqSeq)) return;
          setSearchResults(places);
          setSearchEmptyQuery(places.length === 0 ? trimmed : null);
          setSearchLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || !searchRequestGuardRef.current.isCurrent(reqSeq)) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setSearchResults([]);
          setSearchEmptyQuery(null);
          setSearchError(err instanceof Error ? err.message : 'Unable to search places.');
          setSearchLoading(false);
        });
    }, 320);
    searchDebounceTimerRef.current = timer;

    return () => {
      controller.abort();
      window.clearTimeout(timer);
      if (searchDebounceTimerRef.current === timer) {
        searchDebounceTimerRef.current = null;
      }
      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
      }
    };
  }, [searchQuery, origin.lat, origin.lng, destination]);

  const handleSelectPlace = useCallback(
    (place: { name: string; lat: number; lng: number; address?: string }) => {
      if (!isValidMapCoordinate(place.lat, place.lng)) {
        setSearchError('That location has invalid coordinates. Please choose another result.');
        return;
      }
      if (searchDebounceTimerRef.current !== null) {
        window.clearTimeout(searchDebounceTimerRef.current);
        searchDebounceTimerRef.current = null;
      }
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
      searchRequestGuardRef.current.invalidate();

      // Clear previous destination's route immediately so stale lines never linger
      routeRequestKeyRef.current = null;
      routeRequestGuardRef.current.invalidate();
      setRoutesByMode({});
      setRoutesError(null);
      setRoutesLoading(true);

      setDestination(place);
      setSearchQuery(place.name);
      setSearchResults([]);
      setSearchEmptyQuery(null);
      setSearchError(null);
      setSearchLoading(false);
      setLamyResult(null);
      setLamyError(null);
      setLamyLiveActive(false);
      setLiveNavUpdate(null);
      setShowUpcomingTurns(false);
      lamyBaselineSecRef.current = null;
      lamyFastestPolylineRef.current = [];
      lastLiveCheckRef.current = null;
      setIsOrbiting(false);
      setAutoFollowMe(false);

      if (mapRef.current) {
        if (perspectiveRef.current === 'globe') {
          setPerspective('street3d');
          perspectiveRef.current = 'street3d';
          try {
            mapRef.current.setProjection({ type: 'mercator' });
          } catch {
            // ignore
          }
        }
        const bounds = new maplibregl.LngLatBounds(
          [Math.min(origin.lng, place.lng), Math.min(origin.lat, place.lat)],
          [Math.max(origin.lng, place.lng), Math.max(origin.lat, place.lat)]
        );
        mapRef.current.fitBounds(bounds, {
          padding: { top: 80, bottom: 90, left: 60, right: 60 },
          pitch: perspectiveRef.current === 'flat2d' ? 0 : 54,
          maxZoom: 16.2,
          duration: 1050,
        });
      }
    },
    [origin.lat, origin.lng]
  );

  const runImmediateSearch = useCallback(
    async (queryStr: string, options: { forceFresh?: boolean } = {}) => {
      const trimmed = normalizeSearchQuery(queryStr);
      if (trimmed.length < 2) {
        setSearchEmptyQuery(null);
        setSearchError('Enter at least 2 characters to search a street, landmark, or area.');
        return;
      }
      if (searchDebounceTimerRef.current !== null) {
        window.clearTimeout(searchDebounceTimerRef.current);
        searchDebounceTimerRef.current = null;
      }
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      const reqSeq = searchRequestGuardRef.current.next();

      if (options.forceFresh) {
        clearMapSearchCache();
      }

      setSearchLoading(true);
      setSearchError(null);
      setSearchEmptyQuery(null);
      setNearbyPlacesList(null);
      try {
        const places = await searchOsmPlaces(trimmed, origin.lat, origin.lng, controller.signal, {
          forceFresh: options.forceFresh,
        });
        if (controller.signal.aborted || !searchRequestGuardRef.current.isCurrent(reqSeq)) return;
        setSearchResults(places);
        if (places.length === 0) {
          setSearchEmptyQuery(trimmed);
        }
      } catch (err) {
        if (controller.signal.aborted || !searchRequestGuardRef.current.isCurrent(reqSeq)) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchResults([]);
        setSearchEmptyQuery(null);
        setSearchError(err instanceof Error ? err.message : 'Unable to search places.');
      } finally {
        if (searchRequestGuardRef.current.isCurrent(reqSeq)) {
          setSearchLoading(false);
        }
        if (searchAbortRef.current === controller) {
          searchAbortRef.current = null;
        }
      }
    },
    [origin.lat, origin.lng]
  );

  const handleQuickLostChip = useCallback(
    async (label: string, category: QuickNearbyCategory) => {
      nearbyAbortRef.current?.abort();
      const controller = new AbortController();
      nearbyAbortRef.current = controller;
      const reqSeq = nearbyRequestGuardRef.current.next();

      setQuickBusy(label);
      setSearchError(null);
      setSearchEmptyQuery(null);
      setNearbyPlacesList(null);
      try {
        const places = await findNearbyOsmPlaces(origin.lat, origin.lng, category, controller.signal);
        if (controller.signal.aborted || !nearbyRequestGuardRef.current.isCurrent(reqSeq)) return;
        const first = places[0];
        if (!first) {
          setSearchError(
            `No ${label.toLowerCase()} found within 100 km of your current pin. Lock live GPS or search your city first.`
          );
          return;
        }
        setNearbyPlacesList({ label, places: places.slice(0, 5) });
        handleSelectPlace({
          name: first.name,
          lat: first.lat,
          lng: first.lng,
          address: first.address,
        });
      } catch (err) {
        if (controller.signal.aborted || !nearbyRequestGuardRef.current.isCurrent(reqSeq)) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setSearchError(err instanceof Error ? err.message : 'Nearby lookup failed.');
      } finally {
        if (nearbyRequestGuardRef.current.isCurrent(reqSeq)) {
          setQuickBusy(null);
        }
        if (nearbyAbortRef.current === controller) {
          nearbyAbortRef.current = null;
        }
      }
    },
    [origin.lat, origin.lng, handleSelectPlace]
  );

  const handleRetryRoutes = useCallback(() => {
    routeRequestKeyRef.current = null;
    setRoutesError(null);
    setRouteRetryTick((n) => n + 1);
  }, []);

  // Compute Free OSRM Routes immediately whenever a valid Destination is selected or Origin Grid (~15m) changes
  const originGridLat = Math.round(origin.lat * 6500) / 6500;
  const originGridLng = Math.round(origin.lng * 6500) / 6500;
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';

  useEffect(() => {
    const dest = destinationCoordsRef.current;
    if (!dest || !destKey) {
      routeRequestKeyRef.current = null;
      routeRequestGuardRef.current.invalidate();
      setRoutesByMode((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      setRoutesError((prev) => (prev === null ? prev : null));
      setRoutesLoading((prev) => (prev ? false : prev));
      return;
    }

    if (lamyLiveActive && routesCountRef.current > 0) {
      return;
    }

    const reqKey = `${originGridLat.toFixed(5)},${originGridLng.toFixed(5)}->${destKey}`;
    if (routeRequestKeyRef.current === reqKey) return;
    routeRequestKeyRef.current = reqKey;

    const reqSeq = routeRequestGuardRef.current.next();
    const controller = new AbortController();
    setRoutesByMode({});
    setRoutesLoading(true);
    setRoutesError(null);

    computeFreeOsmRoutes(
      originCoordsRef.current,
      { lat: dest.lat, lng: dest.lng },
      controller.signal
    )
      .then((routes) => {
        if (controller.signal.aborted || !routeRequestGuardRef.current.isCurrent(reqSeq)) return;
        setRoutesByMode(routes);
        setRoutesLoading(false);
        if (Object.keys(routes).length === 0) {
          routeRequestKeyRef.current = null;
          setRoutesError('No continuous road or footpath route found across that stretch.');
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || !routeRequestGuardRef.current.isCurrent(reqSeq)) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        routeRequestKeyRef.current = null;
        setRoutesLoading(false);
        setRoutesError(err instanceof Error ? err.message : 'Route calculation could not complete.');
      });

    return () => controller.abort();
  }, [originGridLat, originGridLng, destKey, lamyLiveActive, routeRetryTick]);

  // Auto-select first available mode
  useEffect(() => {
    if (routesByMode[selectedMode]?.length) return;
    const first = (['WALKING', 'BICYCLING', 'DRIVING', 'TRANSIT'] as LamyTravelMode[]).find(
      (m) => (routesByMode[m]?.length ?? 0) > 0
    );
    if (first) setSelectedMode(first);
  }, [routesByMode, selectedMode]);

  // Update ALL colored GeoJSON layers (multi-mode routes, Lamy 3-stage split, Lamy connector, user trail, GPS halo)
  const hasWeatherCaution = useMemo(
    () => Boolean(weather && (weather.needsUmbrella || weather.windSpeedKmh >= 32)),
    [weather]
  );

  useEffect(() => {
    // 1) All non-active mode routes in distinct comparison colors
    const compareFeatures: GeoLineFeature[] = [];
    if (showAllModeColors) {
      for (const { mode } of TRAVEL_MODES) {
        if (mode === selectedMode) continue;
        const opt = routesByMode[mode]?.[0];
        if (!opt?.geometry || opt.geometry.length < 2) continue;
        compareFeatures.push({
          type: 'Feature',
          properties: {
            mode,
            color: MODE_COLORS[mode].stroke,
          },
          geometry: { type: 'LineString', coordinates: opt.geometry },
        });
      }
    }

    // 2) Active / Lamy-spotlighted route broken into Lamy colored stages
    const activeCoords = activeRouteOption?.geometry ?? [];
    const { legFeatures, nodeFeatures } = splitRouteIntoColoredLegs(
      activeCoords,
      selectedMode,
      lamyStageColors || Boolean(lamyResult),
      hasWeatherCaution
    );

    // 3) Lamy magenta guide connector (especially when lost without destination, or pointing to focusSpot)
    const connectorFeatures: GeoLineFeature[] = [];
    if (lamyResult?.focusSpot) {
      connectorFeatures.push({
        type: 'Feature',
        properties: { label: lamyResult.focusSpot.title },
        geometry: {
          type: 'LineString',
          coordinates: [
            [origin.lng, origin.lat],
            [lamyResult.focusSpot.lng, lamyResult.focusSpot.lat],
          ],
        },
      });
    }

    // 4) Real-time User Breadcrumb Trail
    const trailFeatures: GeoLineFeature[] =
      userTrailCoords.length >= 2
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: userTrailCoords },
            },
          ]
        : [];

    // 5) Real-time GPS Accuracy Halo
    const accuracyFeatures: GeoPolygonFeature[] =
      gpsLocked
        ? [
            {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'Polygon',
                coordinates: [
                  createCirclePolygon(origin.lng, origin.lat, gpsAccuracyM ?? 22),
                ],
              },
            },
          ]
        : [];

    latestGeoJsonRef.current = {
      compareRoutes: { type: 'FeatureCollection', features: compareFeatures },
      activeLegs: { type: 'FeatureCollection', features: legFeatures },
      routeNodes: { type: 'FeatureCollection', features: nodeFeatures },
      lamyConnector: { type: 'FeatureCollection', features: connectorFeatures },
      userTrail: { type: 'FeatureCollection', features: trailFeatures },
      userAccuracy: { type: 'FeatureCollection', features: accuracyFeatures },
    };

    const map = mapRef.current;
    if (!map) return;
    try {
      if (map.getSource('terra-route-legs') || map.isStyleLoaded()) {
        pushAllGeoJsonToMap(map);
      }
    } catch {
      // Style is transitioning; configureMapStyleLayers will re-push latestGeoJsonRef on style.load
    }
  }, [
    routesByMode,
    selectedMode,
    activeRouteOption,
    showAllModeColors,
    lamyStageColors,
    lamyResult,
    hasWeatherCaution,
    userTrailCoords,
    gpsLocked,
    gpsAccuracyM,
    origin.lat,
    origin.lng,
    pushAllGeoJsonToMap,
  ]);

  const allRouteOptions: LamyRouteOption[] = useMemo(() => {
    const list: LamyRouteOption[] = [];
    for (const { mode } of TRAVEL_MODES) {
      const opts = routesByMode[mode] ?? [];
      for (const opt of opts) {
        list.push({
          ...opt,
          calibratedDurationSec: computeCalibratedDurationSec(
            opt.mode,
            opt.distanceMeters,
            opt.baseDurationSec,
            effectiveMovement.speedKmh
          ),
        });
      }
    }
    return list;
  }, [routesByMode, effectiveMovement.speedKmh]);

  const stopLamyAudio = useCallback(() => {
    if (lamyAudioRef.current) {
      lamyAudioRef.current.pause();
      lamyAudioRef.current = null;
    }
    setLamySpeaking(false);
    setLamyAudioLoading(false);
  }, []);

  const handleEndLamyGuide = useCallback(() => {
    setLamyLiveActive(false);
    setLamyResult(null);
    setLiveNavUpdate(null);
    setLamyQuestion('');
    setLamyError(null);
    setLamyVoiceError(null);
    setShowUpcomingTurns(false);
    lamyBaselineSecRef.current = null;
    lamyFastestPolylineRef.current = [];
    lastLiveCheckRef.current = null;
    lastSpokenAlertRef.current = { text: '', key: '', ms: 0 };
    stopLamyAudio();
  }, [stopLamyAudio]);

  useEffect(() => {
    return () => {
      if (lamyAudioRef.current) {
        lamyAudioRef.current.pause();
        lamyAudioRef.current = null;
      }
    };
  }, []);

  const buildLamySpokenText = useCallback(
    (
      result: LamyGuidanceResult | null,
      routeOpt: LamyRouteOption | null,
      liveUpdate?: LamyLiveUpdateResult | null
    ): string => {
      if (liveUpdate?.spokenAlert) {
        return liveUpdate.spokenAlert.slice(0, 1450);
      }
      const parts: string[] = [];
      if (result?.nextMoveHeadline) {
        parts.push(`Your immediate next move: ${result.nextMoveHeadline}.`);
      } else if (routeOpt?.steps?.[0]) {
        parts.push(`Your immediate next move: ${routeOpt.steps[0]}.`);
      }
      if (result?.trafficHeadline) {
        parts.push(result.trafficHeadline);
      }
      if (result?.speedAssessment) {
        parts.push(result.speedAssessment);
      }
      if (parts.length === 0 && result?.guidanceMarkdown) {
        const cleaned = result.guidanceMarkdown
          .replace(/\*\*([^*]+)\*\*/g, '$1')
          .replace(/^#{1,4}\s+/gm, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleaned) parts.push(cleaned);
      }
      return parts.join(' ').trim().slice(0, 1450);
    },
    []
  );

  const playLamyAudio = useCallback(
    async (textToSpeak: string) => {
      const clean = textToSpeak.trim();
      if (!clean) return;
      if (sageAuthState === 'signin') {
        onRequireSignIn();
        return;
      }
      if (sageAuthState === 'unverified') {
        onRequireEmailVerification();
        return;
      }

      if (lamyAudioRef.current) {
        lamyAudioRef.current.pause();
        lamyAudioRef.current = null;
      }
      setLamySpeaking(false);
      setLamyVoiceError(null);

      try {
        let dataUrl = lamyAudioCacheRef.current.get(clean);
        if (!dataUrl) {
          setLamyAudioLoading(true);
          const speech = await speakLamyDirections(clean);
          dataUrl = `data:${speech.mimeType};base64,${speech.audioBase64}`;
          lamyAudioCacheRef.current.set(clean, dataUrl);
        }

        const audio = new Audio(dataUrl);
        lamyAudioRef.current = audio;
        setLamyAudioLoading(false);
        setLamySpeaking(true);
        audio.onended = () => {
          if (lamyAudioRef.current === audio) {
            lamyAudioRef.current = null;
            setLamySpeaking(false);
          }
        };
        audio.onerror = () => {
          if (lamyAudioRef.current === audio) {
            lamyAudioRef.current = null;
            setLamySpeaking(false);
          }
          setLamyVoiceError('Could not play Lamy audio right now.');
        };
        await audio.play();
      } catch (err) {
        setLamyAudioLoading(false);
        setLamySpeaking(false);
        setLamyVoiceError(
          err instanceof Error ? err.message : 'Lamy voice directions could not play right now.'
        );
      }
    },
    [sageAuthState, onRequireSignIn, onRequireEmailVerification]
  );

  const runLiveGuidanceCheck = useCallback(
    async (
      announceIfChanged: boolean,
      signal?: AbortSignal,
      override?: { mode?: LamyTravelMode; geometry?: [number, number][] }
    ) => {
      if (!destination || sageAuthState !== 'verified') return;
      const modeToCheck = override?.mode ?? selectedMode;
      const corridorGeom =
        override?.geometry && override.geometry.length >= 2
          ? override.geometry
          : lamyFastestPolylineRef.current.length >= 2
          ? lamyFastestPolylineRef.current
          : activeRouteOption?.geometry;
      const nowMs = Date.now();
      lastLiveCheckRef.current = {
        lat: origin.lat,
        lng: origin.lng,
        heading: liveHeadingDeg,
        ms: nowMs,
      };
      setLiveUpdateLoading(true);
      try {
        const update = await fetchLamyLiveUpdate(
          {
            origin: {
              lat: origin.lat,
              lng: origin.lng,
              label: originSourceLabel,
            },
            destination: {
              name: destination.name,
              lat: destination.lat,
              lng: destination.lng,
            },
            activeMode: modeToCheck,
            speedKmh: effectiveMovement.speedKmh,
            headingDeg: liveHeadingDeg,
            baselineDurationSec: lamyBaselineSecRef.current,
            currentGeometry: corridorGeom,
            weatherSummary: weather
              ? `${weather.conditionLabel}, ${Math.round(weather.temperatureC)}°C, ${weather.adviceTitle}`
              : undefined,
          },
          signal
        );
        setLiveNavUpdate(update);

        if (update.rerouteGeometry && update.rerouteGeometry.length >= 2) {
          lamyFastestPolylineRef.current = update.rerouteGeometry;
          setRoutesByMode((prev) => {
            const existing = prev[modeToCheck];
            if (!existing || existing.length === 0) return prev;
            const updatedFirst: LamyRouteOption = {
              ...existing[0],
              geometry: update.rerouteGeometry,
              steps:
                update.rerouteSteps && update.rerouteSteps.length > 0
                  ? update.rerouteSteps
                  : existing[0].steps,
              distanceMeters:
                typeof update.rerouteDistanceMeters === 'number'
                  ? update.rerouteDistanceMeters
                  : existing[0].distanceMeters,
              baseDurationSec:
                typeof update.rerouteDurationSec === 'number'
                  ? update.rerouteDurationSec
                  : existing[0].baseDurationSec,
            };
            return {
              ...prev,
              [modeToCheck]: [updatedFirst, ...existing.slice(1)],
            };
          });
        }

        if (update.status === 'arrived') {
          setLamyLiveActive(false);
        }

        if (announceIfChanged && autoSpeakLamy && update.spokenAlert) {
          const eventKey = `${update.status}:${update.nextMoveStreet}:${update.trafficStatus}`;
          const prevSpoken = lastSpokenAlertRef.current;
          const minCooldownMs =
            update.status === 'off_route'
              ? 12_000
              : update.status === 'traffic_alert'
              ? 20_000
              : 15_000;
          const isNewEvent = prevSpoken.key !== eventKey && prevSpoken.text !== update.spokenAlert;
          const cooldownPassed = nowMs - prevSpoken.ms >= minCooldownMs;
          const shouldSpeak =
            update.status === 'arrived' ||
            (isNewEvent && (cooldownPassed || update.status === 'off_route' || update.status === 'approaching_turn'));

          if (shouldSpeak) {
            lastSpokenAlertRef.current = {
              text: update.spokenAlert,
              key: eventKey,
              ms: nowMs,
            };
            void playLamyAudio(update.spokenAlert);
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      } finally {
        setLiveUpdateLoading(false);
      }
    },
    [
      destination,
      sageAuthState,
      origin.lat,
      origin.lng,
      originSourceLabel,
      liveHeadingDeg,
      selectedMode,
      effectiveMovement.speedKmh,
      activeRouteOption?.geometry,
      weather,
      autoSpeakLamy,
      playLamyAudio,
    ]
  );

  // Continuous real-time Lamy monitoring while "Guide me Lamy" session is active
  useEffect(() => {
    if (!lamyLiveActive || !destination || sageAuthState !== 'verified') return;

    const last = lastLiveCheckRef.current;
    const movedMeters = last
      ? haversineMeters(last.lat, last.lng, origin.lat, origin.lng)
      : 999;
    const headingDelta =
      last && last.heading !== null && liveHeadingDeg !== null
        ? Math.abs((((liveHeadingDeg - last.heading) % 360) + 540) % 360 - 180)
        : 0;
    const elapsedMs = last ? Date.now() - last.ms : 999_999;

    const shouldTriggerMoveCheck =
      movedMeters >= 28 ||
      (headingDelta >= 50 && effectiveMovement.speedKmh >= 1.8 && elapsedMs >= 5000);

    if (shouldTriggerMoveCheck) {
      const controller = new AbortController();
      void runLiveGuidanceCheck(true, controller.signal);
      return () => controller.abort();
    }
    return undefined;
  }, [
    lamyLiveActive,
    destination,
    sageAuthState,
    origin.lat,
    origin.lng,
    liveHeadingDeg,
    effectiveMovement.speedKmh,
    runLiveGuidanceCheck,
  ]);

  useEffect(() => {
    if (!lamyLiveActive || !destination || sageAuthState !== 'verified') return;
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runLiveGuidanceCheck(true);
    }, 18_000);
    return () => window.clearInterval(intervalId);
  }, [lamyLiveActive, destination, sageAuthState, runLiveGuidanceCheck]);

  const handleGuideMeLamy = useCallback(
    async (customQuestion?: string) => {
      if (sageAuthState === 'signin') {
        onRequireSignIn();
        return;
      }
      if (sageAuthState === 'unverified') {
        onRequireEmailVerification();
        return;
      }

      const targetDest = destination ?? {
        name: profile.weatherCity
          ? `${profile.weatherCity} city center & nearby landmarks`
          : 'Nearest transit hub or safe landmark around my position',
        lat: null,
        lng: null,
      };

      stopLamyAudio();
      setLamyVoiceError(null);
      setLamyLoading(true);
      setLamyError(null);
      try {
        const result = await askLamyForGuidance({
          preferredName,
          origin: {
            lat: origin.lat,
            lng: origin.lng,
            label: originSourceLabel,
          },
          destination: {
            name: targetDest.name,
            lat: targetDest.lat,
            lng: targetDest.lng,
          },
          hasExplicitDestination: Boolean(destination),
          userCity: profile.weatherCity || undefined,
          movement: {
            speedKmh: effectiveMovement.speedKmh,
            cadenceSpm: effectiveMovement.cadenceSpm,
            detectionSource: effectiveMovement.detectionSource,
            classification: effectiveMovement.classification,
          },
          routes: allRouteOptions,
          question:
            customQuestion?.trim() ||
            (destination
              ? `Guide me live to ${destination.name}. Give my immediate next move (exact street name and distance in km and miles) plus current traffic or route alerts.`
              : 'I feel lost right now. Describe real streets around me in km and miles and give my immediate next move toward the safest nearby transit or landmark.'),
          weatherSummary: weather
            ? `${weather.conditionLabel}, ${Math.round(weather.temperatureC)}°C, ${weather.adviceTitle}`
            : undefined,
        });
        setLamyResult(result);
        setLamyStageColors(true);
        setShowAllModeColors(true);
        setShowUpcomingTurns(false);
        const pickedMode = routesByMode[result.recommendedMode]?.length
          ? result.recommendedMode
          : selectedMode;
        if (routesByMode[result.recommendedMode]?.length) {
          setSelectedMode(result.recommendedMode);
        }
        const pickedRoute = routesByMode[pickedMode]?.[0] ?? activeRouteOption;
        lamyBaselineSecRef.current = pickedRoute?.baseDurationSec ?? null;
        lamyFastestPolylineRef.current = pickedRoute?.geometry ?? [];

        if (destination) {
          setLamyLiveActive(true);
          setAutoFollowMe(true);
          lastLiveCheckRef.current = {
            lat: origin.lat,
            lng: origin.lng,
            heading: liveHeadingDeg,
            ms: Date.now(),
          };
          void runLiveGuidanceCheck(false, undefined, {
            mode: pickedMode,
            geometry: pickedRoute?.geometry,
          });
        } else {
          setLamyLiveActive(false);
        }

        // Lamy actively frames the 3D map around her colored lines and landmarks
        const map = mapRef.current;
        if (map && perspectiveRef.current !== 'globe') {
          if (destination) {
            map.flyTo({
              center: [origin.lng, origin.lat],
              zoom: 16.0,
              pitch: perspectiveRef.current === 'flat2d' ? 0 : 58,
              bearing: liveHeadingDeg ?? map.getBearing(),
              duration: 950,
            });
          } else if (result.focusSpot) {
            setAutoFollowMe(false);
            const bounds = new maplibregl.LngLatBounds(
              [
                Math.min(origin.lng, result.focusSpot.lng),
                Math.min(origin.lat, result.focusSpot.lat),
              ],
              [
                Math.max(origin.lng, result.focusSpot.lng),
                Math.max(origin.lat, result.focusSpot.lat),
              ]
            );
            map.fitBounds(bounds, {
              padding: { top: 90, bottom: 100, left: 70, right: 70 },
              pitch: perspectiveRef.current === 'flat2d' ? 0 : 56,
              maxZoom: 16.6,
              duration: 1000,
            });
          }
        }
        if (customQuestion) setLamyQuestion('');

        if (autoSpeakLamy) {
          const script = buildLamySpokenText(result, pickedRoute);
          if (script) {
            lastSpokenAlertRef.current = {
              text: script,
              key: `init:${pickedMode}`,
              ms: Date.now(),
            };
            void playLamyAudio(script);
          }
        }
      } catch (err) {
        setLamyError(
          err instanceof Error ? err.message : 'Lamy could not prepare route guidance right now.'
        );
      } finally {
        setLamyLoading(false);
      }
    },
    [
      sageAuthState,
      onRequireSignIn,
      onRequireEmailVerification,
      destination,
      profile.weatherCity,
      preferredName,
      origin.lat,
      origin.lng,
      originSourceLabel,
      effectiveMovement,
      allRouteOptions,
      weather,
      routesByMode,
      selectedMode,
      activeRouteOption,
      liveHeadingDeg,
      autoSpeakLamy,
      buildLamySpokenText,
      playLamyAudio,
      stopLamyAudio,
      runLiveGuidanceCheck,
    ]
  );

  const handleFollowUpSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!lamyQuestion.trim() || lamyLoading) return;
    void handleGuideMeLamy(lamyQuestion.trim());
  };

  const handleRecenter = useCallback(() => {
    setIsOrbiting(false);
    const map = mapRef.current;
    if (!map) return;
    if (destination) {
      const bounds = new maplibregl.LngLatBounds(
        [Math.min(origin.lng, destination.lng), Math.min(origin.lat, destination.lat)],
        [Math.max(origin.lng, destination.lng), Math.max(origin.lat, destination.lat)]
      );
      map.fitBounds(bounds, {
        padding: { top: 80, bottom: 90, left: 60, right: 60 },
        pitch: perspectiveRef.current === 'flat2d' ? 0 : 56,
        maxZoom: 16.2,
        duration: 900,
      });
    } else {
      setAutoFollowMe(true);
      map.flyTo({
        center: [origin.lng, origin.lat],
        zoom: perspectiveRef.current === 'globe' ? 2.4 : 16.2,
        pitch: perspectiveRef.current === 'flat2d' ? 0 : perspectiveRef.current === 'globe' ? 14 : 58,
        bearing: liveHeadingDeg ?? -12,
        duration: 900,
      });
    }
  }, [destination, origin, liveHeadingDeg]);

  return (
    <div className="space-y-6">
      {/* Main Interactive 3D Map & Search Stage */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1320]/95 p-4 sm:p-6 shadow-sm space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Globe className="w-4 h-4 shrink-0" />
              <span>Real-Time 3D World Map · Live Speed Telemetry</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Explore the World in 3D with Lamy
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextFollow = !autoFollowMe;
                setAutoFollowMe(nextFollow);
                if (nextFollow && mapRef.current) {
                  mapRef.current.flyTo({
                    center: [origin.lng, origin.lat],
                    zoom: Math.max(mapRef.current.getZoom(), 15.8),
                    pitch: perspectiveRef.current === 'flat2d' ? 0 : 58,
                    bearing: liveHeadingDeg ?? mapRef.current.getBearing(),
                    duration: 750,
                  });
                }
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                autoFollowMe
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Navigation className="w-3.5 h-3.5 shrink-0" />
              <span>{autoFollowMe ? 'Follow: ON' : 'Follow: Paused'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (gpsTracking) {
                  stopGpsLock();
                } else {
                  startGpsLock();
                }
              }}
              className={`min-h-[44px] px-4 py-2 rounded-xl font-display text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                gpsTracking
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90'
              }`}
            >
              <LocateFixed className="w-4 h-4 shrink-0" />
              <span>{gpsTracking ? 'Live GPS Active' : 'Lock My GPS'}</span>
            </button>
          </div>
        </div>

        {gpsStatusMsg && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
            <span>{gpsStatusMsg}</span>
            <button
              type="button"
              onClick={() => setGpsStatusMsg(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {mapNotice && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
            <span>{mapNotice}</span>
            <button
              type="button"
              onClick={() => {
                clearMapStyleCache();
                fallbackTierRef.current[surfaceTheme] = 0;
                handleSurfaceChange(surfaceTheme);
              }}
              className="text-xs font-semibold underline shrink-0"
            >
              Retry Map Tiles
            </button>
          </div>
        )}

        {/* Destination Search + Quick Lost-User Lookups */}
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runImmediateSearch(searchQuery);
            }}
            className="relative"
          >
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchError(null);
              }}
              placeholder="Search any street, neighborhood, estate, hospital, station, or city worldwide..."
              className="w-full min-h-[44px] pl-10 pr-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {searchLoading ? (
                <span className="p-1.5 flex items-center justify-center">
                  <SageLoadingMotion variant="compact" />
                </span>
              ) : (
                <>
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        if (searchDebounceTimerRef.current !== null) {
                          window.clearTimeout(searchDebounceTimerRef.current);
                          searchDebounceTimerRef.current = null;
                        }
                        searchAbortRef.current?.abort();
                        searchAbortRef.current = null;
                        searchRequestGuardRef.current.invalidate();
                        routeRequestKeyRef.current = null;
                        routeRequestGuardRef.current.invalidate();
                        setSearchQuery('');
                        setSearchResults([]);
                        setSearchEmptyQuery(null);
                        setSearchError(null);
                        setSearchLoading(false);
                        setNearbyPlacesList(null);
                        setDestination(null);
                        setRoutesByMode({});
                        setRoutesError(null);
                        setRoutesLoading(false);
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-1"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={searchQuery.trim().length < 2}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold"
                  >
                    Find
                  </button>
                </>
              )}
            </div>

            {searchResults.length > 0 && (
              <ul
                role="listbox"
                className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1624] shadow-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto"
              >
                {searchResults.map((place) => (
                  <li key={place.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setNearbyPlacesList(null);
                        handleSelectPlace({
                          name: place.name,
                          lat: place.lat,
                          lng: place.lng,
                          address: place.address,
                        });
                      }}
                      className="w-full text-left px-4 py-3 text-xs sm:text-sm text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <MapPin className="w-4 h-4 text-emerald-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{place.name}</div>
                          {place.address && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {place.address}
                            </div>
                          )}
                        </div>
                      </div>
                      {typeof place.distanceMeters === 'number' && (
                        <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                          {formatKmAndMiles(place.distanceMeters)}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
              Lost right now?
            </span>
            {QUICK_LOST_CHIPS.map((chip) => {
              const busy = quickBusy === chip.label;
              return (
                <button
                  key={chip.label}
                  type="button"
                  disabled={Boolean(quickBusy)}
                  onClick={() => {
                    void handleQuickLostChip(chip.label, chip.category);
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70 hover:border-emerald-500/50 hover:bg-emerald-500/10 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                >
                  {busy ? (
                    <SageLoadingMotion variant="compact" />
                  ) : (
                    <Compass className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  <span>{chip.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setPinModeActive((p) => !p)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                pinModeActive
                  ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-300'
                  : 'border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-purple-500/40'
              }`}
            >
              <MapPin className="w-3.5 h-3.5 text-purple-500" />
              <span>{pinModeActive ? 'Tap Map Now...' : 'Drop Pin on Map'}</span>
            </button>

            {destination && !gpsTracking && (
              <button
                type="button"
                onClick={() => {
                  const next = { lat: destination.lat, lng: destination.lng };
                  setOrigin(next);
                  setOriginSourceLabel(destination.name);
                  setAutoFollowMe(true);
                  setDestination(null);
                  setNearbyPlacesList(null);
                  setSearchError(null);
                  if (mapRef.current) {
                    mapRef.current.flyTo({
                      center: [next.lng, next.lat],
                      zoom: perspectiveRef.current === 'globe' ? Math.max(mapRef.current.getZoom(), 4) : 15.8,
                      pitch: perspectiveRef.current === 'flat2d' ? 0 : perspectiveRef.current === 'globe' ? 14 : 58,
                      duration: 950,
                    });
                  }
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/12 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-emerald-500/20 transition-colors"
              >
                <LocateFixed className="w-3.5 h-3.5 text-emerald-500" />
                <span>Move YOU Here</span>
              </button>
            )}
          </div>

          {nearbyPlacesList && nearbyPlacesList.places.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/70 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Closest {nearbyPlacesList.label.replace(/^Nearest\s+/i, '')} Matches ({nearbyPlacesList.places.length})
                </span>
                <button
                  type="button"
                  onClick={() => setNearbyPlacesList(null)}
                  className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Hide
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {nearbyPlacesList.places.map((p) => {
                  const selected = destination && destination.name === p.name && Math.abs(destination.lat - p.lat) < 0.0002;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        handleSelectPlace({
                          name: p.name,
                          lat: p.lat,
                          lng: p.lng,
                          address: p.address,
                        })
                      }
                      className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-left text-xs transition-colors flex items-center gap-2 ${
                        selected
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 font-semibold'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500/50'
                      }`}
                    >
                      <span className="truncate max-w-[180px]">{p.name}</span>
                      {typeof p.distanceMeters === 'number' && (
                        <span className="font-mono tabular-nums text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0">
                          {formatKmAndMiles(p.distanceMeters)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {searchEmptyQuery && !searchLoading && !searchError && searchResults.length === 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/85 dark:bg-slate-900/70 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 flex items-center justify-between gap-3">
              <span>
                No locations matched &ldquo;{searchEmptyQuery}&rdquo;. Try adding the city or state name (for example, &ldquo;{searchEmptyQuery}, Lagos&rdquo;).
              </span>
              <button
                type="button"
                onClick={() => {
                  void runImmediateSearch(searchEmptyQuery, { forceFresh: true });
                }}
                className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 font-semibold hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0 transition-colors"
              >
                Retry
              </button>
            </div>
          )}

          {searchError && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
              <span>{searchError}</span>
              {searchQuery.trim().length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    void runImmediateSearch(searchQuery, { forceFresh: true });
                  }}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-amber-500/45 font-semibold hover:bg-amber-500/15 shrink-0 transition-colors"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        {/* Interactive 3D Map Viewport with Floating Spatial HUD */}
        <div className="relative h-[460px] sm:h-[560px] w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950 shadow-inner">
          {webglAvailable ? (
            <div ref={mapContainerRef} className="w-full h-full" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 text-slate-200 space-y-3">
              <Globe className="w-10 h-10 text-emerald-400" />
              <div className="font-display text-base font-bold">
                3D WebGL Canvas Unavailable on This Display
              </div>
              <p className="text-xs text-slate-400 max-w-md">
                Your browser paused WebGL rendering, but live speed calculation, route options, and Lamy’s street &amp; landmark briefing below still work in full.
              </p>
              <a
                href={`https://www.openstreetmap.org/?mlat=${origin.lat.toFixed(5)}&mlon=${origin.lng.toFixed(5)}#map=15/${origin.lat.toFixed(5)}/${origin.lng.toFixed(5)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Open Area on OpenStreetMap</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {/* Top-Left Live Speed & Active Next-Move HUD */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 max-w-[calc(100%-4.5rem)] space-y-2">
            <div className="rounded-xl bg-slate-950/78 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-white shadow-lg">
              <div className="flex items-center gap-2.5">
                <Gauge className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-mono tabular-nums text-base font-bold text-white">
                    {effectiveMovement.speedKmh.toFixed(1)} km/h
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className={`font-semibold ${effectiveMovement.toneClass}`}>
                    {effectiveMovement.classification}
                  </span>
                </div>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-300 truncate">
                {effectiveMovement.detectionSource}
                {liveHeadingDeg !== null ? ` · Heading ${liveHeadingDeg}°` : ''}
              </div>
            </div>

            {lamyLiveActive && (liveNavUpdate || lamyResult?.nextMoveHeadline) && (
              <div
                className={`rounded-xl backdrop-blur-md border px-3.5 py-2 text-xs text-white shadow-lg max-w-sm ${
                  liveNavUpdate?.status === 'off_route' || liveNavUpdate?.status === 'traffic_alert'
                    ? 'bg-amber-950/88 border-amber-400/55'
                    : 'bg-slate-950/84 border-emerald-400/45'
                }`}
              >
                <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  {liveNavUpdate?.status === 'off_route' ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  ) : (
                    <Navigation className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span>
                    {liveNavUpdate?.status === 'off_route'
                      ? 'Off Fastest Route · Track Back'
                      : liveNavUpdate?.status === 'traffic_alert'
                      ? 'Traffic Update'
                      : 'Lamy Next Move'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-slate-100">
                  {liveNavUpdate?.offRouteTrackBackInstruction ||
                    liveNavUpdate?.nextMoveTitle ||
                    lamyResult?.nextMoveHeadline}
                </div>
              </div>
            )}
          </div>

          {/* Colored Route Legend Overlay (Bottom-Left) */}
          {(destination || lamyResult || userTrailCoords.length >= 2) && (
            <div className="pointer-events-auto hidden sm:block absolute left-3 bottom-10 z-10 max-w-sm rounded-xl bg-slate-950/82 backdrop-blur-md border border-white/15 px-3.5 py-2.5 text-white text-[11px] space-y-1.5 shadow-lg">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-emerald-300">Map Color Key</span>
                <button
                  type="button"
                  onClick={() => setLamyStageColors((s) => !s)}
                  className="text-[10px] font-semibold text-sky-300 hover:underline flex items-center gap-1"
                >
                  <Layers className="w-3 h-3" />
                  <span>{lamyStageColors ? 'Stage Colors: ON' : 'Solid Route'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {destination && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-1 rounded-full bg-emerald-500" />
                      Walk
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-1 rounded-full bg-cyan-400" />
                      Bike
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-1 rounded-full bg-amber-400" />
                      Transit
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-1 rounded-full bg-sky-400" />
                      Drive
                    </span>
                  </>
                )}
                {(lamyStageColors || lamyResult) && destination && (
                  <span className="inline-flex items-center gap-1 text-slate-200">
                    <span className="w-2 h-2 rounded-full bg-green-500" />
                    Start &rarr;
                    <span className="w-2 h-2 rounded-full bg-purple-500" />
                    Approach
                  </span>
                )}
                {lamyResult?.focusSpot && (
                  <span className="inline-flex items-center gap-1 text-pink-300">
                    <span className="w-2.5 h-1 rounded-full bg-pink-500" />
                    Lamy Guide Line
                  </span>
                )}
                {userTrailCoords.length >= 2 && (
                  <span className="inline-flex items-center gap-1 text-emerald-200">
                    <span className="w-2.5 h-1 rounded-full bg-emerald-400" />
                    Live Trail
                  </span>
                )}
              </div>
            </div>
          )}

          {!destination && !lamyResult && userTrailCoords.length < 2 && (
            <div className="pointer-events-none hidden sm:block absolute left-3 bottom-10 z-10 max-w-xs rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 px-3 py-2 text-white text-xs space-y-0.5 shadow-lg">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold text-emerald-300 truncate">{originSourceLabel}</span>
                <span className="font-mono tabular-nums text-[10px] text-slate-300 shrink-0">
                  {origin.lat.toFixed(4)}, {origin.lng.toFixed(4)}
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                Tip: Shift + Click anywhere on the map to drop a pin
              </div>
            </div>
          )}

          {/* Bottom-Right Interactive Surface & Camera Controls Dock */}
          <div className="absolute bottom-3 right-3 z-10 flex flex-wrap items-center justify-end gap-1.5 max-w-[calc(100%-1.5rem)]">
            <div className="inline-flex items-center rounded-xl bg-slate-950/82 backdrop-blur-md border border-white/15 p-1 gap-0.5 shadow-lg">
              {MAP_SURFACE_DESCRIPTORS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSurfaceChange(item.id)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    surfaceTheme === item.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center rounded-xl bg-slate-950/82 backdrop-blur-md border border-white/15 p-1 gap-0.5 shadow-lg">
              {(
                [
                  { id: 'street3d', label: 'Street 3D' },
                  { id: 'globe', label: 'Globe' },
                  { id: 'flat2d', label: '2D' },
                ] as { id: CameraPerspective; label: string }[]
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => applyCameraPerspective(cam.id)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    perspective === cam.id
                      ? 'bg-sky-400 text-slate-950'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center rounded-xl bg-slate-950/82 backdrop-blur-md border border-white/15 p-1 gap-0.5 shadow-lg">
              <button
                type="button"
                onClick={handleToggleTerrain}
                title="Toggle 3D elevation terrain (DEM)"
                disabled={!resolveTerrainConfig().enabled && !terrainEnabled}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 ${
                  terrainEnabled && perspective !== 'flat2d'
                    ? 'bg-emerald-500/90 text-slate-950'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                Terrain
              </button>
              <button
                type="button"
                onClick={handleToggleBuildings}
                title="Toggle 3D building extrusions"
                disabled={!getMapSurfaceDescriptor(surfaceTheme).supportsExtrudedBuildings}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 ${
                  buildingsEnabled && getMapSurfaceDescriptor(surfaceTheme).supportsExtrudedBuildings
                    ? 'bg-emerald-500/90 text-slate-950'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                Buildings
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsOrbiting((o) => !o)}
              className={`min-h-[42px] px-3 py-1.5 rounded-xl backdrop-blur-md border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-lg transition-colors ${
                isOrbiting
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-950/82 text-white border-white/15 hover:bg-slate-900'
              }`}
            >
              <Orbit className="w-3.5 h-3.5" />
              <span>{isOrbiting ? 'Stop Orbit' : '3D Orbit'}</span>
            </button>

            <button
              type="button"
              onClick={handleRecenter}
              className="min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-950/82 backdrop-blur-md border border-white/15 text-xs font-semibold text-white hover:bg-slate-900 flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-lg transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>Recenter</span>
            </button>
          </div>
        </div>
      </section>

      {/* Lamy Female Voice Navigator & Street-Named Directions Console */}
      <section className="rounded-2xl border border-emerald-500/35 bg-white/95 dark:bg-[#0B1422]/95 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/lamy_55fc132b.png"
              alt="Lamy navigation specialist"
              className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover border-2 border-emerald-500/60 shadow-md ring-2 ring-emerald-500/20 shrink-0"
            />
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Lamy</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-sans font-semibold">
                  Maps &amp; Navigation Specialist
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Turn-by-turn voice directions, speed calibration &amp; road intelligence
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoSpeakLamy((v) => !v)}
              title="Toggle automatic voice directions when Lamy guides you"
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                autoSpeakLamy
                  ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {autoSpeakLamy ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{autoSpeakLamy ? 'Auto-Voice: ON' : 'Auto-Voice: OFF'}</span>
            </button>

            {(liveNavUpdate || lamyResult || (activeRouteOption && activeRouteOption.steps.length > 0)) && (
              <button
                type="button"
                disabled={lamyAudioLoading}
                onClick={() => {
                  if (lamySpeaking) {
                    stopLamyAudio();
                  } else {
                    const script = buildLamySpokenText(lamyResult, activeRouteOption, liveNavUpdate);
                    if (script) {
                      void playLamyAudio(script);
                    }
                  }
                }}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  lamySpeaking
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 hover:border-emerald-500/50'
                }`}
              >
                {lamyAudioLoading ? (
                  <>
                    <SageLoadingMotion variant="compact" />
                    <span>Loading Voice...</span>
                  </>
                ) : lamySpeaking ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Voice</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Listen</span>
                  </>
                )}
              </button>
            )}

            {(lamyLiveActive || Boolean(lamyResult) || Boolean(liveNavUpdate)) && (
              <button
                type="button"
                onClick={handleEndLamyGuide}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200 text-xs font-semibold whitespace-nowrap hover:bg-rose-500/15 transition-colors"
              >
                End Guide
              </button>
            )}

            <button
              type="button"
              disabled={lamyLoading || liveUpdateLoading}
              onClick={() => {
                if (lamyLiveActive && destination) {
                  void runLiveGuidanceCheck(true);
                } else {
                  void handleGuideMeLamy();
                }
              }}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display text-sm font-extrabold shadow-sm flex items-center justify-center gap-2 whitespace-nowrap transition-colors disabled:opacity-60"
            >
              {lamyLoading || liveUpdateLoading ? (
                <>
                  <SageLoadingMotion variant="compact" />
                  <span>{lamyLiveActive ? 'Checking Live...' : 'Guiding...'}</span>
                </>
              ) : (
                <>
                  <Navigation className="w-4 h-4" />
                  <span>{lamyLiveActive ? 'Refresh Live Move' : 'Guide me Lamy'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {sageAuthState !== 'verified' && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-200">
            <span>
              {sageAuthState === 'signin'
                ? 'Sign in with your verified Terra Daily account to let Lamy guide and speak directions to you.'
                : 'Verify your email in Cloud Sync to unlock Lamy’s live route and voice guidance.'}
            </span>
            <button
              type="button"
              onClick={
                sageAuthState === 'signin' ? onRequireSignIn : onRequireEmailVerification
              }
              className="min-h-[44px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold shrink-0"
            >
              {sageAuthState === 'signin' ? 'Sign In' : 'Verify Email'}
            </button>
          </div>
        )}

        {lamyVoiceError && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
            <span>{lamyVoiceError}</span>
            <button
              type="button"
              onClick={() => setLamyVoiceError(null)}
              className="text-xs font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {lamyError && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{lamyError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                void handleGuideMeLamy();
              }}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-rose-500/40 font-semibold hover:bg-rose-500/15 transition-colors shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Active Route Preview, Travel Modes, Loading/Error & Live Next-Move Panel */}
        {destination &&
          (lamyLiveActive || liveNavUpdate || activeRouteOption || routesLoading || Boolean(routesError)) && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {TRAVEL_MODES.map(({ mode, label, icon: Icon }) => {
                const option = routesByMode[mode]?.[0];
                const active = selectedMode === mode;
                const modePalette = MODE_COLORS[mode];
                const calSec = option
                  ? computeCalibratedDurationSec(
                      mode,
                      option.distanceMeters,
                      option.baseDurationSec,
                      effectiveMovement.speedKmh
                    )
                  : null;

                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={!option}
                    onClick={() => setSelectedMode(mode)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs flex items-center gap-2 transition-colors disabled:opacity-45 ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/12 text-slate-900 dark:text-white font-bold'
                        : 'border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:border-emerald-500/40'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: modePalette.swatchStyle }}
                    />
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                    {option && calSec !== null && (
                      <span className="font-mono tabular-nums text-[11px] opacity-85">
                        {formatDurationMin(calSec)} · {formatKmAndMiles(option.distanceMeters)}
                      </span>
                    )}
                  </button>
                );
              })}

              {routesLoading && <SageLoadingMotion variant="compact" className="ml-1" />}
            </div>

            {(lamyLoading || liveUpdateLoading || routesLoading) && (
              <SageLoadingMotion
                variant="inline"
                message={
                  routesLoading
                    ? 'Please wait, computing live route options...'
                    : 'Please wait, Sage & Lamy are preparing your live guidance...'
                }
              />
            )}

            {routesError && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3">
                <span>{routesError}</span>
                <button
                  type="button"
                  onClick={handleRetryRoutes}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-amber-500/45 font-semibold hover:bg-amber-500/15 shrink-0 transition-colors"
                >
                  Retry Route
                </button>
              </div>
            )}

            {/* Immediate Next Move Spotlight + Real-Time Traffic / Off-Route Recovery */}
            {(liveNavUpdate || lamyResult?.nextMoveHeadline || activeRouteOption?.steps?.[0]) && (
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  liveNavUpdate?.status === 'off_route'
                    ? 'border-amber-500/60 bg-amber-500/12'
                    : liveNavUpdate?.trafficStatus === 'delayed'
                    ? 'border-amber-500/45 bg-amber-500/8'
                    : 'border-emerald-500/35 bg-emerald-500/8'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    {liveNavUpdate?.status === 'off_route' ? (
                      <>
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                        <span className="text-amber-700 dark:text-amber-300">
                          Off Fastest Route · Track Back
                        </span>
                      </>
                    ) : (
                      <span>
                        {lamyLiveActive ? 'Live Next Move' : 'Immediate Next Move'}
                      </span>
                    )}
                  </span>

                  <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                    {liveNavUpdate
                      ? `${liveNavUpdate.remainingEtaMin} min · ${liveNavUpdate.remainingKmMi}`
                      : activeRouteOption
                      ? `${formatDurationMin(activeRouteOption.calibratedDurationSec)} · ${formatKmAndMiles(activeRouteOption.distanceMeters)}`
                      : ''}
                  </span>
                </div>

                {liveNavUpdate?.offRouteTrackBackInstruction ? (
                  <p className="text-sm font-bold text-amber-900 dark:text-amber-200 leading-snug">
                    {liveNavUpdate.offRouteTrackBackInstruction}
                  </p>
                ) : (
                  <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
                    {liveNavUpdate?.nextMoveTitle ||
                      lamyResult?.nextMoveHeadline ||
                      activeRouteOption?.steps?.[0]}
                  </p>
                )}

                {(liveNavUpdate?.trafficSummary || lamyResult?.trafficHeadline) && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                    {liveNavUpdate?.trafficStatus === 'delayed' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    ) : null}
                    <span>{liveNavUpdate?.trafficSummary || lamyResult?.trafficHeadline}</span>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Upcoming Turns (Never dumped upfront unless user taps) */}
            {activeRouteOption && activeRouteOption.steps.length > 1 && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowUpcomingTurns((s) => !s)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-emerald-500/40 inline-flex items-center gap-1.5 transition-colors"
                >
                  {showUpcomingTurns ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {showUpcomingTurns
                      ? 'Hide upcoming turns'
                      : `Peek upcoming turns (${activeRouteOption.steps.length - 1} later)`}
                  </span>
                </button>

                {showUpcomingTurns && (
                  <ol className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
                    {activeRouteOption.steps.slice(1).map((step, idx) => (
                      <li
                        key={idx}
                        className="rounded-lg bg-slate-50 dark:bg-slate-900/75 border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2"
                      >
                        <span className="font-mono tabular-nums font-bold text-emerald-500 shrink-0">
                          {idx + 2}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </div>
        )}

          {lamyResult && (
            <div className="space-y-4">
              {/* Speed Outcome Summary + Map Color Highlights */}
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    Speed-Calibrated Outcome · Best Mode: {lamyResult.recommendedMode}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                    {effectiveMovement.speedKmh.toFixed(1)} km/h
                  </span>
                </div>
                <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100">
                  {lamyResult.speedAssessment}
                </p>

                {lamyResult.mapHighlights && lamyResult.mapHighlights.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-2">
                    {lamyResult.mapHighlights.map((hl) => (
                      <div
                        key={hl.id}
                        className="rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 px-2.5 py-1.5 text-[11px] flex items-center gap-2"
                      >
                        <span
                          className="w-3 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: hl.color }}
                        />
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {hl.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {!destination && lamyResult.focusSpot && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleSelectPlace({
                          name: lamyResult.focusSpot!.title,
                          lat: lamyResult.focusSpot!.lat,
                          lng: lamyResult.focusSpot!.lng,
                          address: lamyResult.focusSpot!.reason,
                        })
                      }
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <RouteIcon className="w-3.5 h-3.5" />
                      <span>Route Colored Line to {lamyResult.focusSpot.title}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Grounded Markdown Briefing */}
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/75 p-4 space-y-3">
                <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                  <img
                    src="/assets/aistudio/lamy_55fc132b.png"
                    alt="Lamy"
                    className="w-8 h-8 rounded-full object-cover ring-2 ring-emerald-500/40 shrink-0"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block leading-tight">
                      Lamy’s Guidance
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block leading-tight">
                      Maps &amp; Movement Specialist
                    </span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {renderSafeMarkdown(lamyResult.guidanceMarkdown)}
                </div>
              </div>

              {/* Verified OpenStreetMap Nearby Landmarks */}
              {lamyResult.groundedPlaces.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>Verified Nearby Landmarks &amp; Transit Around Your Route</span>
                    <span>Click pin to fly 3D map</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {lamyResult.groundedPlaces.map((place, idx) => (
                      <div
                        key={`${place.uri}-${idx}`}
                        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/90 p-3 flex flex-col justify-between gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                mapRef.current &&
                                typeof place.lat === 'number' &&
                                typeof place.lng === 'number'
                              ) {
                                setIsOrbiting(false);
                                setAutoFollowMe(false);
                                mapRef.current.flyTo({
                                  center: [place.lng, place.lat],
                                  zoom: 16.8,
                                  pitch: perspectiveRef.current === 'flat2d' ? 0 : 60,
                                  duration: 950,
                                });
                              }
                            }}
                            className="text-left text-xs font-bold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-300 flex items-center gap-2 transition-colors"
                          >
                            <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 font-mono text-[11px] font-extrabold inline-flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="line-clamp-1">{place.title}</span>
                          </button>
                          <a
                            href={place.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Open on OpenStreetMap"
                            className="text-slate-400 hover:text-emerald-500 shrink-0 p-0.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                        {place.reviewSnippets.length > 0 && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {place.reviewSnippets[0]}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Ask Lamy Follow-up */}
          <form onSubmit={handleFollowUpSubmit} className="flex flex-col sm:flex-row items-center gap-2 pt-1">
            <div className="flex items-center gap-2 w-full flex-1">
              <img
                src="/assets/aistudio/lamy_55fc132b.png"
                alt="Lamy"
                className="w-9 h-9 rounded-full object-cover ring-2 ring-emerald-500/40 shrink-0 hidden sm:block"
              />
              <input
                type="text"
                value={lamyQuestion}
                onChange={(e) => setLamyQuestion(e.target.value)}
                placeholder="Ask Lamy about roads, places, or movements"
                className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/90 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={!lamyQuestion.trim() || lamyLoading}
              className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-display text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Ask Lamy</span>
            </button>
          </form>

          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Map data © OpenStreetMap contributors · OpenFreeMap · AWS Terrain Tiles</span>
            <button
              type="button"
              onClick={onBackToSage}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Talk to Sage &rarr;
            </button>
          </div>
      </section>
    </div>
  );
}
