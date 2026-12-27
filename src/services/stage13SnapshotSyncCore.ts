import { formatDateKey } from '../lib/seedData';
import type { DailySnapshot } from '../types/telemetry';
import {
  TERRA_LOCAL_STORAGE_KEY,
  type StorageLike,
} from './stage12SyncCore';

export const DAILY_SNAPSHOT_PAGE_SIZE = 100;
export const DAILY_SNAPSHOT_MAX_PAGES = 6; // Up to 600 snapshots per paginated scan
export const DAILY_SNAPSHOT_PRIORITY_DAYS = 7;

export type SnapshotChangeKind =
  | 'auto_delta'
  | 'authoritative'
  | 'non_step_update'
  | 'initial_zero';

export interface SnapshotMetaEntry {
  updatedAtMs: number;
  baseCloudUpdatedAtMs: number;
  baseSteps: number;
  pendingDelta: number;
  pending: boolean;
  changeKind: SnapshotChangeKind;
  clientId?: string;
}

export type SnapshotSyncMetaMap = Record<string, SnapshotMetaEntry>;

export interface SnapshotWriteResult {
  dateKey: string;
  status: 'written' | 'rebased_written' | 'conflict_cloud_kept' | 'skipped_zero';
  resolvedSnap: DailySnapshot;
  cloudUpdatedAtMs: number | null;
}

export interface SnapshotReconcileResult {
  dateKey: string;
  winner: 'local' | 'cloud' | 'rebased' | 'merged' | 'none';
  resolvedSnap: DailySnapshot | null;
  nextMeta: SnapshotMetaEntry | null;
  needsUpload: boolean;
  reason: string;
}

const VALID_CHANGE_KINDS: readonly SnapshotChangeKind[] = [
  'auto_delta',
  'authoritative',
  'non_step_update',
  'initial_zero',
];

function resolveDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function isValidSnapshotDateKey(key: string | undefined | null): key is string {
  return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key.trim());
}

function finiteNonNegInt(value: unknown, fallback = 0, max = 9_999_999_999_999): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.min(max, Math.round(num));
}

function finiteInt(value: unknown, min: number, max: number, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function clamp(value: unknown, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

export function normalizeHourlyList(raw: unknown): number[] {
  const out = new Array<number>(24).fill(0);
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < 24; i += 1) {
    const val = Number(raw[i] ?? 0);
    out[i] =
      Number.isFinite(val) && val >= 0
        ? Math.min(500000, Math.round(val * 10) / 10)
        : 0;
  }
  return out;
}

export function normalizeSnapshotRecord(
  raw: unknown,
  fallbackOwnerId: string
): DailySnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const dateKey = typeof d.dateKey === 'string' ? d.dateKey.trim() : '';
  if (!isValidSnapshotDateKey(dateKey)) return null;
  const ownerId =
    typeof d.ownerId === 'string' && d.ownerId.trim().length > 0
      ? d.ownerId.trim()
      : fallbackOwnerId;
  const rawAvgHr = Number(d.avgHeartRate ?? 0);
  const rawRestHr = Number(d.restingHeartRate ?? 0);

  return {
    dateKey,
    ownerId,
    totalSteps: Math.round(clamp(d.totalSteps ?? 0, 0, 250000)),
    distanceKm: Math.round(clamp(d.distanceKm ?? 0, 0, 500) * 100) / 100,
    activeMinutes: Math.round(clamp(d.activeMinutes ?? 0, 0, 1440)),
    caloriesKcal: Math.round(clamp(d.caloriesKcal ?? 0, 0, 25000)),
    avgHeartRate:
      !Number.isFinite(rawAvgHr) || rawAvgHr <= 0
        ? 0
        : Math.round(clamp(rawAvgHr, 30, 240)),
    restingHeartRate:
      !Number.isFinite(rawRestHr) || rawRestHr <= 0
        ? 0
        : Math.round(clamp(rawRestHr, 30, 150)),
    totalScreenMinutes: Math.round(clamp(d.totalScreenMinutes ?? 0, 0, 1440)),
    totalMobileDataMb: Math.round(clamp(d.totalMobileDataMb ?? 0, 0, 500000) * 10) / 10,
    totalWifiDataMb: Math.round(clamp(d.totalWifiDataMb ?? 0, 0, 500000) * 10) / 10,
    hourlySteps: normalizeHourlyList(d.hourlySteps),
    hourlyScreenMinutes: normalizeHourlyList(d.hourlyScreenMinutes),
    hourlyMobileDataMb: normalizeHourlyList(d.hourlyMobileDataMb),
  };
}

export function createDerivedStepFields(totalSteps: number): {
  totalSteps: number;
  distanceKm: number;
  activeMinutes: number;
  caloriesKcal: number;
} {
  const safeSteps = Math.round(clamp(totalSteps, 0, 250000));
  return {
    totalSteps: safeSteps,
    distanceKm: Math.round(safeSteps * 0.00076 * 100) / 100,
    activeMinutes: Math.round(safeSteps / 115),
    caloriesKcal: Math.round(safeSteps * 0.042),
  };
}

export function isSnapshotEffectivelyZero(
  snap: DailySnapshot | null | undefined
): boolean {
  if (!snap) return true;
  const hasHourlySteps =
    Array.isArray(snap.hourlySteps) && snap.hourlySteps.some((v) => v > 0);
  const hasHourlyScreen =
    Array.isArray(snap.hourlyScreenMinutes) &&
    snap.hourlyScreenMinutes.some((v) => v > 0);
  const hasHourlyMobile =
    Array.isArray(snap.hourlyMobileDataMb) &&
    snap.hourlyMobileDataMb.some((v) => v > 0);
  return (
    snap.totalSteps <= 0 &&
    snap.distanceKm <= 0 &&
    snap.activeMinutes <= 0 &&
    snap.caloriesKcal <= 0 &&
    snap.avgHeartRate <= 0 &&
    snap.restingHeartRate <= 0 &&
    snap.totalScreenMinutes <= 0 &&
    snap.totalMobileDataMb <= 0 &&
    snap.totalWifiDataMb <= 0 &&
    !hasHourlySteps &&
    !hasHourlyScreen &&
    !hasHourlyMobile
  );
}

export function normalizeSnapshotMetaEntry(
  raw: unknown
): SnapshotMetaEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const changeKind = VALID_CHANGE_KINDS.includes(obj.changeKind as SnapshotChangeKind)
    ? (obj.changeKind as SnapshotChangeKind)
    : 'authoritative';
  const entry: SnapshotMetaEntry = {
    updatedAtMs: finiteNonNegInt(obj.updatedAtMs, 0),
    baseCloudUpdatedAtMs: finiteNonNegInt(obj.baseCloudUpdatedAtMs, 0),
    baseSteps: finiteNonNegInt(obj.baseSteps, 0, 250000),
    pendingDelta: finiteInt(obj.pendingDelta, -250000, 250000, 0),
    pending: Boolean(obj.pending),
    changeKind,
  };
  if (typeof obj.clientId === 'string' && obj.clientId.trim().length > 0) {
    entry.clientId = obj.clientId.trim().slice(0, 64);
  }
  return entry;
}

export function normalizeSnapshotSyncMeta(raw: unknown): SnapshotSyncMetaMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: SnapshotSyncMetaMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isValidSnapshotDateKey(k)) continue;
    const entry = normalizeSnapshotMetaEntry(v);
    if (entry) {
      result[k] = entry;
    }
  }
  return result;
}

/**
 * Loads Stage 13.1 daily snapshot sync metadata from the existing
 * `terra_daily_state_v3` localStorage payload (zero new localStorage keys).
 */
export function loadLocalSnapshotSyncMeta(
  storage: StorageLike | null = resolveDefaultStorage()
): SnapshotSyncMetaMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(TERRA_LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return normalizeSnapshotSyncMeta(
      (parsed as Record<string, unknown>).snapshotSyncMeta
    );
  } catch {
    return {};
  }
}

/**
 * Persists Stage 13.1 daily snapshot sync metadata inside the existing
 * `terra_daily_state_v3` localStorage key without disturbing unrelated fields.
 */
export function saveLocalSnapshotSyncMeta(
  snapshotSyncMeta: SnapshotSyncMetaMap,
  storage: StorageLike | null = resolveDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    let base: Record<string, unknown> = {};
    const existingRaw = storage.getItem(TERRA_LOCAL_STORAGE_KEY);
    if (existingRaw) {
      const parsed = JSON.parse(existingRaw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = { ...(parsed as Record<string, unknown>) };
      }
    }
    base.snapshotSyncMeta = normalizeSnapshotSyncMeta(snapshotSyncMeta);
    storage.setItem(TERRA_LOCAL_STORAGE_KEY, JSON.stringify(base));
    return true;
  } catch {
    return false;
  }
}

export function getPendingSnapshotDateKeys(meta: SnapshotSyncMetaMap): string[] {
  return Object.entries(meta)
    .filter(([key, entry]) => isValidSnapshotDateKey(key) && entry.pending)
    .map(([key]) => key)
    .sort();
}

export function buildPriorityDateKeys(params: {
  todayKey?: string;
  recentDays?: number;
  meta?: SnapshotSyncMetaMap;
  extraKeys?: string[];
}): string[] {
  const days = Math.max(1, Math.min(31, params.recentDays ?? DAILY_SNAPSHOT_PRIORITY_DAYS));
  const refKey = isValidSnapshotDateKey(params.todayKey)
    ? params.todayKey
    : formatDateKey(new Date());
  const [y, m, d] = refKey.split('-').map(Number);
  const set = new Set<string>();
  for (let i = 0; i < days; i += 1) {
    const dt = new Date(y, m - 1, d - i, 12, 0, 0);
    set.add(formatDateKey(dt));
  }
  if (params.meta) {
    for (const k of getPendingSnapshotDateKeys(params.meta)) {
      set.add(k);
    }
  }
  if (params.extraKeys) {
    for (const k of params.extraKeys) {
      if (isValidSnapshotDateKey(k)) set.add(k);
    }
  }
  return Array.from(set).sort();
}

export function recordLocalSnapshotMutation(params: {
  prevMeta: SnapshotSyncMetaMap;
  dateKey: string;
  prevSnap: DailySnapshot | null | undefined;
  nextSnap: DailySnapshot;
  changeKind: SnapshotChangeKind;
  stepDelta?: number;
  nowMs?: number;
  clientId?: string;
}): SnapshotSyncMetaMap {
  const { dateKey, prevSnap, nextSnap, changeKind } = params;
  if (!isValidSnapshotDateKey(dateKey)) return params.prevMeta;
  const existing = params.prevMeta[dateKey];
  const nowMs = params.nowMs ?? Date.now();
  // Guarantee monotonically increasing local mutation timestamps within a session
  const updatedAtMs = Math.max(nowMs, (existing?.updatedAtMs ?? 0) + 1);

  if (changeKind === 'initial_zero') {
    if (existing) return params.prevMeta;
    return {
      ...params.prevMeta,
      [dateKey]: {
        updatedAtMs: 0,
        baseCloudUpdatedAtMs: 0,
        baseSteps: 0,
        pendingDelta: 0,
        pending: false,
        changeKind: 'initial_zero',
        ...(params.clientId ? { clientId: params.clientId } : {}),
      },
    };
  }

  const baseCloudUpdatedAtMs = existing?.baseCloudUpdatedAtMs ?? 0;
  const baseSteps = existing?.pending
    ? existing.baseSteps
    : (prevSnap?.totalSteps ?? 0);

  let nextKind: SnapshotChangeKind = changeKind;
  let pendingDelta = existing?.pending ? existing.pendingDelta : 0;

  if (changeKind === 'auto_delta') {
    const delta =
      typeof params.stepDelta === 'number' && Number.isFinite(params.stepDelta)
        ? Math.round(params.stepDelta)
        : nextSnap.totalSteps - (prevSnap?.totalSteps ?? 0);
    if (existing?.pending && existing.changeKind === 'authoritative') {
      // Preserve authoritative status when a correction was already queued locally
      nextKind = 'authoritative';
      pendingDelta = 0;
    } else {
      pendingDelta = finiteInt(pendingDelta + delta, -250000, 250000, 0);
    }
  } else if (changeKind === 'authoritative') {
    pendingDelta = 0;
  } else if (changeKind === 'non_step_update') {
    if (existing?.pending && existing.changeKind !== 'non_step_update') {
      nextKind = existing.changeKind;
    }
  }

  return {
    ...params.prevMeta,
    [dateKey]: {
      updatedAtMs,
      baseCloudUpdatedAtMs,
      baseSteps,
      pendingDelta,
      pending: true,
      changeKind: nextKind,
      ...(params.clientId
        ? { clientId: params.clientId }
        : existing?.clientId
        ? { clientId: existing.clientId }
        : {}),
    },
  };
}

/**
 * Marks a snapshot as synced ONLY if no newer local mutation occurred while
 * the cloud write was in flight.
 */
export function markSnapshotSynced(params: {
  prevMeta: SnapshotSyncMetaMap;
  dateKey: string;
  syncedSnap: DailySnapshot;
  syncedLocalUpdatedAtMs: number;
  cloudUpdatedAtMs: number | null;
}): SnapshotSyncMetaMap {
  const existing = params.prevMeta[params.dateKey];
  if (existing && existing.updatedAtMs > params.syncedLocalUpdatedAtMs) {
    // A newer offline edit arrived while the write was in flight; keep pending.
    // Still advance baseCloudUpdatedAtMs so conflict checks know our last server version.
    const nextBaseMs =
      params.cloudUpdatedAtMs !== null
        ? Math.max(existing.baseCloudUpdatedAtMs, params.cloudUpdatedAtMs)
        : existing.baseCloudUpdatedAtMs;
    if (nextBaseMs === existing.baseCloudUpdatedAtMs) return params.prevMeta;
    return {
      ...params.prevMeta,
      [params.dateKey]: {
        ...existing,
        baseCloudUpdatedAtMs: nextBaseMs,
      },
    };
  }

  const effectiveCloudMs =
    params.cloudUpdatedAtMs !== null && params.cloudUpdatedAtMs > 0
      ? params.cloudUpdatedAtMs
      : params.syncedLocalUpdatedAtMs;

  return {
    ...params.prevMeta,
    [params.dateKey]: {
      updatedAtMs: Math.max(params.syncedLocalUpdatedAtMs, effectiveCloudMs),
      baseCloudUpdatedAtMs: effectiveCloudMs,
      baseSteps: params.syncedSnap.totalSteps,
      pendingDelta: 0,
      pending: false,
      changeKind: 'authoritative',
      ...(existing?.clientId ? { clientId: existing.clientId } : {}),
    },
  };
}

export function shouldAutoWriteSnapshotOnRollover(
  snap: DailySnapshot | null | undefined,
  meta: SnapshotMetaEntry | null | undefined
): boolean {
  if (!snap) return false;
  if (meta?.changeKind === 'initial_zero') return false;
  if (isSnapshotEffectivelyZero(snap) && !meta?.pending) return false;
  return true;
}

/**
 * Reconciles a single daily snapshot between local state and Firestore.
 * Supports legitimate step decreases/corrections and never blindly uses Math.max().
 */
export function reconcileSnapshotWithCloud(params: {
  dateKey: string;
  localSnap: DailySnapshot | null | undefined;
  cloudSnap: DailySnapshot | null | undefined;
  localMeta: SnapshotMetaEntry | null | undefined;
  cloudUpdatedAtMs: number;
  ownerId: string;
}): SnapshotReconcileResult {
  const { dateKey, localMeta, ownerId } = params;
  const cloudMs = finiteNonNegInt(params.cloudUpdatedAtMs, 0);
  const rawLocalOwnerId = params.localSnap?.ownerId;
  const isForeignLocalOwner = Boolean(
    rawLocalOwnerId &&
      rawLocalOwnerId !== 'local-device' &&
      rawLocalOwnerId !== ownerId
  );
  const localSnap =
    params.localSnap && !isForeignLocalOwner
      ? normalizeSnapshotRecord({ ...params.localSnap, dateKey, ownerId }, ownerId)
      : null;
  const cloudSnap = params.cloudSnap
    ? normalizeSnapshotRecord({ ...params.cloudSnap, dateKey, ownerId }, ownerId)
    : null;

  if (isForeignLocalOwner) {
    if (cloudSnap) {
      return {
        dateKey,
        winner: 'cloud',
        resolvedSnap: cloudSnap,
        nextMeta: {
          updatedAtMs: cloudMs,
          baseCloudUpdatedAtMs: cloudMs,
          baseSteps: cloudSnap.totalSteps,
          pendingDelta: 0,
          pending: false,
          changeKind: 'authoritative',
        },
        needsUpload: false,
        reason: 'owner_mismatch_cloud_kept',
      };
    }
    return {
      dateKey,
      winner: 'none',
      resolvedSnap: null,
      nextMeta: null,
      needsUpload: false,
      reason: 'owner_mismatch_local_ignored',
    };
  }

  if (!localSnap && !cloudSnap) {
    return {
      dateKey,
      winner: 'none',
      resolvedSnap: null,
      nextMeta: null,
      needsUpload: false,
      reason: 'both_missing',
    };
  }

  // Only local exists
  if (localSnap && !cloudSnap) {
    const isEmptyScaffold =
      localMeta?.changeKind === 'initial_zero' ||
      (isSnapshotEffectivelyZero(localSnap) && !localMeta?.pending);
    if (isEmptyScaffold) {
      return {
        dateKey,
        winner: 'local',
        resolvedSnap: localSnap,
        nextMeta: localMeta ?? {
          updatedAtMs: 0,
          baseCloudUpdatedAtMs: 0,
          baseSteps: 0,
          pendingDelta: 0,
          pending: false,
          changeKind: 'initial_zero',
        },
        needsUpload: false,
        reason: 'local_empty_scaffold_not_uploaded',
      };
    }
    return {
      dateKey,
      winner: 'local',
      resolvedSnap: localSnap,
      nextMeta: {
        updatedAtMs: localMeta?.updatedAtMs || Date.now(),
        baseCloudUpdatedAtMs: 0,
        baseSteps: localMeta?.baseSteps ?? 0,
        pendingDelta: localMeta?.pendingDelta ?? 0,
        pending: true,
        changeKind: localMeta?.changeKind ?? 'authoritative',
        ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
      },
      needsUpload: true,
      reason: 'local_only_upload',
    };
  }

  // Only cloud exists
  if (!localSnap && cloudSnap) {
    return {
      dateKey,
      winner: 'cloud',
      resolvedSnap: cloudSnap,
      nextMeta: {
        updatedAtMs: cloudMs,
        baseCloudUpdatedAtMs: cloudMs,
        baseSteps: cloudSnap.totalSteps,
        pendingDelta: 0,
        pending: false,
        changeKind: 'authoritative',
      },
      needsUpload: false,
      reason: 'cloud_only_accept',
    };
  }

  // Both local and cloud exist
  const lSnap = localSnap!;
  const cSnap = cloudSnap!;
  const lTime = localMeta?.updatedAtMs ?? 0;
  const baseCloudMs = localMeta?.baseCloudUpdatedAtMs ?? 0;
  const isPending = Boolean(localMeta?.pending);
  const kind: SnapshotChangeKind = localMeta?.changeKind ?? 'authoritative';
  const localIsEmptyScaffold =
    kind === 'initial_zero' ||
    (!isPending && lTime === 0 && isSnapshotEffectivelyZero(lSnap));

  // Protect valid cloud data from unedited/initial zero local state
  if (localIsEmptyScaffold) {
    return {
      dateKey,
      winner: 'cloud',
      resolvedSnap: cSnap,
      nextMeta: {
        updatedAtMs: cloudMs,
        baseCloudUpdatedAtMs: cloudMs,
        baseSteps: cSnap.totalSteps,
        pendingDelta: 0,
        pending: false,
        changeKind: 'authoritative',
      },
      needsUpload: false,
      reason: 'cloud_protected_from_initial_zero',
    };
  }

  // Protect valid local pending/newer data from an empty cloud snapshot
  if (
    isSnapshotEffectivelyZero(cSnap) &&
    !isSnapshotEffectivelyZero(lSnap) &&
    (isPending || lTime > cloudMs)
  ) {
    return {
      dateKey,
      winner: 'local',
      resolvedSnap: lSnap,
      nextMeta: {
        updatedAtMs: lTime || Date.now(),
        baseCloudUpdatedAtMs: Math.max(baseCloudMs, cloudMs),
        baseSteps: localMeta?.baseSteps ?? 0,
        pendingDelta: localMeta?.pendingDelta ?? 0,
        pending: true,
        changeKind: kind,
        ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
      },
      needsUpload: true,
      reason: 'local_protected_from_zero_cloud',
    };
  }

  // No pending local mutation
  if (!isPending) {
    // Legacy local snapshot with real activity & no recorded metadata vs older/empty cloud
    if (!localMeta && !isSnapshotEffectivelyZero(lSnap) && isSnapshotEffectivelyZero(cSnap)) {
      return {
        dateKey,
        winner: 'local',
        resolvedSnap: lSnap,
        nextMeta: {
          updatedAtMs: Date.now(),
          baseCloudUpdatedAtMs: cloudMs,
          baseSteps: cSnap.totalSteps,
          pendingDelta: 0,
          pending: true,
          changeKind: 'authoritative',
        },
        needsUpload: true,
        reason: 'legacy_local_activity_preserved_over_zero_cloud',
      };
    }

    if (lTime > cloudMs && lTime > 0 && cloudMs > 0) {
      return {
        dateKey,
        winner: 'local',
        resolvedSnap: lSnap,
        nextMeta: {
          updatedAtMs: lTime,
          baseCloudUpdatedAtMs: baseCloudMs,
          baseSteps: localMeta?.baseSteps ?? lSnap.totalSteps,
          pendingDelta: 0,
          pending: true,
          changeKind: kind,
          ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
        },
        needsUpload: true,
        reason: 'newer_local_timestamp',
      };
    }

    return {
      dateKey,
      winner: 'cloud',
      resolvedSnap: cSnap,
      nextMeta: {
        updatedAtMs: cloudMs,
        baseCloudUpdatedAtMs: cloudMs,
        baseSteps: cSnap.totalSteps,
        pendingDelta: 0,
        pending: false,
        changeKind: 'authoritative',
      },
      needsUpload: false,
      reason: 'cloud_newer_or_synced',
    };
  }

  const mergeAutoDeltaHourly = (reasonWhenRebased: string): SnapshotReconcileResult => {
    const delta = localMeta?.pendingDelta ?? 0;
    if (delta <= 0) {
      // Zero or stale negative auto_delta never subtracts from a newer cloud snapshot
      return {
        dateKey,
        winner: 'cloud',
        resolvedSnap: cSnap,
        nextMeta: {
          updatedAtMs: cloudMs,
          baseCloudUpdatedAtMs: cloudMs,
          baseSteps: cSnap.totalSteps,
          pendingDelta: 0,
          pending: false,
          changeKind: 'authoritative',
        },
        needsUpload: false,
        reason:
          delta < 0
            ? 'conflict_stale_negative_delta_ignored'
            : 'conflict_zero_delta_accept_cloud',
      };
    }

    // Hourly-disjoint merge prevents double-counting when two devices record the
    // same walk in overlapping hours, while preserving genuine steps logged in
    // different hours or on a device whose clock trails the server timestamp.
    const nextHourlySteps = new Array<number>(24).fill(0);
    let localHourlySum = 0;
    let cloudHourlySum = 0;
    let mergedHourlySum = 0;
    let gainedFromLocal = false;

    for (let h = 0; h < 24; h += 1) {
      const cH = Math.max(0, Math.round(cSnap.hourlySteps[h] ?? 0));
      const lH = Math.max(0, Math.round(lSnap.hourlySteps[h] ?? 0));
      cloudHourlySum += cH;
      localHourlySum += lH;
      const mergedH = Math.min(500000, Math.max(cH, lH));
      if (mergedH > cH) gainedFromLocal = true;
      nextHourlySteps[h] = mergedH;
      mergedHourlySum += mergedH;
    }

    let rebasedSteps = cSnap.totalSteps;
    if (localHourlySum > 0 && cloudHourlySum > 0) {
      rebasedSteps = Math.min(250000, Math.max(cSnap.totalSteps, mergedHourlySum));
      if (rebasedSteps > cSnap.totalSteps) gainedFromLocal = true;
    } else {
      // Legacy snapshot lacking hourly breakdown: bound by max observed single-device total
      // instead of blindly summing overlapping offline totals.
      rebasedSteps = Math.min(250000, Math.max(cSnap.totalSteps, lSnap.totalSteps));
      gainedFromLocal = rebasedSteps > cSnap.totalSteps;
    }

    const heartRateImproved =
      (lSnap.avgHeartRate > 0 && cSnap.avgHeartRate === 0) ||
      (lSnap.restingHeartRate > 0 && cSnap.restingHeartRate === 0);

    if (!gainedFromLocal && !heartRateImproved) {
      return {
        dateKey,
        winner: 'cloud',
        resolvedSnap: cSnap,
        nextMeta: {
          updatedAtMs: cloudMs,
          baseCloudUpdatedAtMs: cloudMs,
          baseSteps: cSnap.totalSteps,
          pendingDelta: 0,
          pending: false,
          changeKind: 'authoritative',
        },
        needsUpload: false,
        reason: 'conflict_overlap_already_covered_by_cloud',
      };
    }

    const derived = createDerivedStepFields(rebasedSteps);
    // Keep hourly buckets consistent with rebasedSteps when legacy totals lacked hours
    if (localHourlySum === 0 || cloudHourlySum === 0) {
      const targetDiff = rebasedSteps - nextHourlySteps.reduce((a, b) => a + b, 0);
      if (targetDiff > 0) {
        let targetHour = 0;
        for (let h = 23; h >= 0; h -= 1) {
          if ((lSnap.hourlySteps[h] ?? 0) > 0 || (cSnap.hourlySteps[h] ?? 0) > 0) {
            targetHour = h;
            break;
          }
        }
        nextHourlySteps[targetHour] = Math.min(500000, nextHourlySteps[targetHour] + targetDiff);
      }
    }

    const rebasedSnap: DailySnapshot = {
      ...cSnap,
      ...derived,
      avgHeartRate:
        lSnap.avgHeartRate > 0 ? lSnap.avgHeartRate : cSnap.avgHeartRate,
      restingHeartRate:
        lSnap.restingHeartRate > 0 ? lSnap.restingHeartRate : cSnap.restingHeartRate,
      hourlySteps: nextHourlySteps,
    };
    return {
      dateKey,
      winner: 'rebased',
      resolvedSnap: rebasedSnap,
      nextMeta: {
        updatedAtMs: Math.max(lTime, cloudMs + 1),
        baseCloudUpdatedAtMs: cloudMs,
        baseSteps: cSnap.totalSteps,
        pendingDelta: Math.max(0, rebasedSteps - cSnap.totalSteps),
        pending: true,
        changeKind: 'auto_delta',
        ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
      },
      needsUpload: true,
      reason: reasonWhenRebased,
    };
  };

  const mergeNonStepFields = (): SnapshotReconcileResult => {
    const mergedSnap: DailySnapshot = {
      ...cSnap,
      totalScreenMinutes: lSnap.totalScreenMinutes,
      totalMobileDataMb: lSnap.totalMobileDataMb,
      totalWifiDataMb: lSnap.totalWifiDataMb,
      hourlyScreenMinutes: [...lSnap.hourlyScreenMinutes],
      hourlyMobileDataMb: [...lSnap.hourlyMobileDataMb],
    };
    return {
      dateKey,
      winner: 'merged',
      resolvedSnap: mergedSnap,
      nextMeta: {
        updatedAtMs: Math.max(lTime, cloudMs + 1),
        baseCloudUpdatedAtMs: cloudMs,
        baseSteps: cSnap.totalSteps,
        pendingDelta: 0,
        pending: true,
        changeKind: 'non_step_update',
        ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
      },
      needsUpload: true,
      reason: 'conflict_non_step_fields_merged',
    };
  };

  // Local IS pending — check whether cloud advanced since our base version
  const cloudAdvanced = baseCloudMs > 0 && cloudMs > baseCloudMs;
  if (!cloudAdvanced) {
    if (baseCloudMs === 0 && cloudMs > lTime && lTime > 0 && kind !== 'authoritative') {
      // Unknown baseline and cloud timestamp is ahead of local timestamp (possible
      // clock skew or concurrent second device). Reconcile hourly buckets and
      // source authority instead of blindly overwriting newer local steps.
      if (kind === 'auto_delta') {
        return mergeAutoDeltaHourly('unbased_clock_skew_reconciled');
      }
      if (kind === 'non_step_update') {
        return mergeNonStepFields();
      }
    }
    // Local wins (supports legitimate decreases/corrections!)
    return {
      dateKey,
      winner: 'local',
      resolvedSnap: lSnap,
      nextMeta: {
        updatedAtMs: lTime || Date.now(),
        baseCloudUpdatedAtMs: Math.max(baseCloudMs, cloudMs),
        baseSteps: localMeta?.baseSteps ?? lSnap.totalSteps,
        pendingDelta: localMeta?.pendingDelta ?? 0,
        pending: true,
        changeKind: kind,
        ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
      },
      needsUpload: true,
      reason: 'pending_local_no_cloud_conflict',
    };
  }

  // CONCURRENT CLOUD CONFLICT DETECTED (cloudMs > baseCloudMs)
  if (kind === 'authoritative') {
    if (lTime >= cloudMs) {
      // Newer authoritative local correction (may be LOWER than cloud!) wins
      return {
        dateKey,
        winner: 'local',
        resolvedSnap: lSnap,
        nextMeta: {
          updatedAtMs: lTime,
          baseCloudUpdatedAtMs: cloudMs,
          baseSteps: cSnap.totalSteps,
          pendingDelta: 0,
          pending: true,
          changeKind: 'authoritative',
          ...(localMeta?.clientId ? { clientId: localMeta.clientId } : {}),
        },
        needsUpload: true,
        reason: 'conflict_authoritative_local_newer',
      };
    }
    return {
      dateKey,
      winner: 'cloud',
      resolvedSnap: cSnap,
      nextMeta: {
        updatedAtMs: cloudMs,
        baseCloudUpdatedAtMs: cloudMs,
        baseSteps: cSnap.totalSteps,
        pendingDelta: 0,
        pending: false,
        changeKind: 'authoritative',
      },
      needsUpload: false,
      reason: 'conflict_authoritative_cloud_newer',
    };
  }

  if (kind === 'auto_delta') {
    return mergeAutoDeltaHourly('conflict_delta_rebased_onto_cloud');
  }

  // non_step_update: preserve cloud's newer step/HR metrics, keep local screen/data updates
  return mergeNonStepFields();
}

export function reconcileAllSnapshotsWithCloud(params: {
  localSnapshots: Record<string, DailySnapshot>;
  cloudSnapshots: Record<string, DailySnapshot>;
  localMeta: SnapshotSyncMetaMap;
  cloudUpdatedAtMs: Record<string, number>;
  ownerId: string;
}): {
  mergedSnapshots: Record<string, DailySnapshot>;
  nextMeta: SnapshotSyncMetaMap;
  pendingUploadDateKeys: string[];
  resultsByDate: Record<string, SnapshotReconcileResult>;
} {
  const allKeys = new Set<string>([
    ...Object.keys(params.localSnapshots),
    ...Object.keys(params.cloudSnapshots),
  ]);
  const mergedSnapshots: Record<string, DailySnapshot> = {};
  const nextMeta: SnapshotSyncMetaMap = { ...params.localMeta };
  const pendingUploadDateKeys: string[] = [];
  const resultsByDate: Record<string, SnapshotReconcileResult> = {};

  for (const dk of Array.from(allKeys).sort()) {
    if (!isValidSnapshotDateKey(dk)) continue;
    const res = reconcileSnapshotWithCloud({
      dateKey: dk,
      localSnap: params.localSnapshots[dk],
      cloudSnap: params.cloudSnapshots[dk],
      localMeta: params.localMeta[dk],
      cloudUpdatedAtMs: params.cloudUpdatedAtMs[dk] ?? 0,
      ownerId: params.ownerId,
    });
    resultsByDate[dk] = res;
    if (res.resolvedSnap) {
      mergedSnapshots[dk] = res.resolvedSnap;
    }
    if (res.nextMeta) {
      nextMeta[dk] = res.nextMeta;
    }
    if (res.needsUpload) {
      pendingUploadDateKeys.push(dk);
    }
  }

  return {
    mergedSnapshots,
    nextMeta,
    pendingUploadDateKeys,
    resultsByDate,
  };
}

/**
 * Reconciles state updates coming from another browser tab via `storage` event
 * on `terra_daily_state_v3` so stale tabs never clobber newer edits.
 */
export function mergeLocalSnapshotsAcrossTabs(params: {
  currentSnapshots: Record<string, DailySnapshot>;
  currentMeta: SnapshotSyncMetaMap;
  incomingSnapshots: Record<string, DailySnapshot>;
  incomingMeta: SnapshotSyncMetaMap;
  ownerId: string;
}): {
  mergedSnapshots: Record<string, DailySnapshot>;
  mergedMeta: SnapshotSyncMetaMap;
  changed: boolean;
} {
  const allKeys = new Set<string>([
    ...Object.keys(params.currentSnapshots),
    ...Object.keys(params.incomingSnapshots),
  ]);
  const mergedSnapshots: Record<string, DailySnapshot> = { ...params.currentSnapshots };
  const mergedMeta: SnapshotSyncMetaMap = { ...params.currentMeta };
  let changed = false;

  for (const dk of allKeys) {
    if (!isValidSnapshotDateKey(dk)) continue;
    const curSnap = params.currentSnapshots[dk];
    const incSnap = params.incomingSnapshots[dk];
    const curM = params.currentMeta[dk];
    const incM = params.incomingMeta[dk];

    if (!incSnap) continue;
    if (!curSnap) {
      mergedSnapshots[dk] = incSnap;
      if (incM) mergedMeta[dk] = incM;
      changed = true;
      continue;
    }

    const curT = curM?.updatedAtMs ?? 0;
    const incT = incM?.updatedAtMs ?? 0;
    const curCloud = curM?.baseCloudUpdatedAtMs ?? 0;
    const incCloud = incM?.baseCloudUpdatedAtMs ?? 0;

    if (incM?.changeKind === 'initial_zero' && !isSnapshotEffectivelyZero(curSnap)) {
      continue;
    }
    if (curM?.changeKind === 'initial_zero' && !isSnapshotEffectivelyZero(incSnap)) {
      mergedSnapshots[dk] = incSnap;
      if (incM) mergedMeta[dk] = incM;
      changed = true;
      continue;
    }

    const incIsNewer =
      incT > curT ||
      (incT === curT && incCloud > curCloud) ||
      (incT === curT && curM?.pending && incM && !incM.pending);

    if (incIsNewer) {
      mergedSnapshots[dk] = incSnap;
      if (incM) mergedMeta[dk] = incM;
      changed = true;
    }
  }

  return { mergedSnapshots, mergedMeta, changed };
}

/**
 * Paginated snapshot loader helper (mirrors Stage 12 fetchPaginatedRecords pattern,
 * zero composite orderBy required). Always fetches any missing priority keys
 * (today + recent + pending offline keys) via direct document lookup.
 */
export async function fetchSnapshotsWithPriority<TCursor>(params: {
  pageSize?: number;
  maxPages?: number;
  priorityDateKeys: string[];
  fetchPage: (
    cursor: TCursor | null,
    pageSize: number
  ) => Promise<{
    items: Array<{ snapshot: DailySnapshot; updatedAtMs: number }>;
    rawCount: number;
    lastCursor: TCursor | null;
  }>;
  fetchByDateKey: (
    dateKey: string
  ) => Promise<{ snapshot: DailySnapshot; updatedAtMs: number } | null>;
}): Promise<{
  snapshots: Record<string, DailySnapshot>;
  updatedAtMs: Record<string, number>;
  truncated: boolean;
}> {
  const pageSize = Math.max(1, params.pageSize ?? DAILY_SNAPSHOT_PAGE_SIZE);
  const maxPages = Math.max(1, params.maxPages ?? DAILY_SNAPSHOT_MAX_PAGES);
  const snapshots: Record<string, DailySnapshot> = {};
  const updatedAtMs: Record<string, number> = {};

  let cursor: TCursor | null = null;
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    const res = await params.fetchPage(cursor, pageSize);
    for (const item of res.items) {
      const dk = item.snapshot.dateKey;
      snapshots[dk] = item.snapshot;
      if (item.updatedAtMs > 0) {
        updatedAtMs[dk] = item.updatedAtMs;
      }
    }
    if (res.rawCount < pageSize || !res.lastCursor) {
      truncated = false;
      break;
    }
    cursor = res.lastCursor;
    if (page === maxPages - 1) {
      truncated = true;
    }
  }

  // Direct O(1) lookup for todayKey and any recent/pending dateKeys not in the scan
  const uniquePriority = Array.from(
    new Set(params.priorityDateKeys.filter(isValidSnapshotDateKey))
  ).sort();
  for (const dk of uniquePriority) {
    if (snapshots[dk]) continue;
    const direct = await params.fetchByDateKey(dk);
    if (direct) {
      snapshots[dk] = direct.snapshot;
      if (direct.updatedAtMs > 0) {
        updatedAtMs[dk] = direct.updatedAtMs;
      }
    }
  }

  return { snapshots, updatedAtMs, truncated };
}
