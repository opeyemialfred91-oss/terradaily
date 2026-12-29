import {
  redactDiagnosticPath,
  sanitizeSafeErrorMessage,
  type SyncErrorCategory,
} from './firestoreRetryPolicy';

export const SYNC_DIAGNOSTICS_STORAGE_KEY = 'terra_daily_sync_diagnostics_v1';
export const MAX_SYNC_DIAGNOSTIC_ENTRIES = 30;

export type SyncDiagnosticSource = 'TerraDailySync' | 'FirestoreError';

export interface SyncDiagnosticEntry {
  id: string;
  timestamp: string;
  source: SyncDiagnosticSource;
  errorCode: string;
  errorCategory: SyncErrorCategory;
  errorMessage: string;
  operationType: string;
  operationStage: string;
  details?: string;
  path: string | null;
  retryAttempt?: number;
  pendingStepCount?: number;
  isOnline?: boolean;
  dateKey?: string;
  emailVerified?: boolean | null;
}

export type SyncDiagnosticInput = Omit<SyncDiagnosticEntry, 'id' | 'timestamp'> & {
  timestamp?: string;
};

type Listener = (entries: SyncDiagnosticEntry[]) => void;

const ALLOWED_CATEGORIES: readonly SyncErrorCategory[] = [
  'transient',
  'permission_denied',
  'ownership_mismatch',
  'auth_unverified',
  'offline',
  'validation',
  'unknown',
];

let memoryEntries: SyncDiagnosticEntry[] | null = null;
let sequenceCounter = 0;
const listeners = new Set<Listener>();

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions (e.g. private browsing / SSR)
  }
  return null;
}

function normalizeCategory(value: unknown): SyncErrorCategory {
  if (typeof value === 'string' && ALLOWED_CATEGORIES.includes(value as SyncErrorCategory)) {
    return value as SyncErrorCategory;
  }
  return 'unknown';
}

function sanitizeEntry(raw: Partial<SyncDiagnosticEntry> & Record<string, unknown>): SyncDiagnosticEntry {
  const source: SyncDiagnosticSource =
    raw.source === 'FirestoreError' ? 'FirestoreError' : 'TerraDailySync';
  const safeTimestamp =
    typeof raw.timestamp === 'string' && !Number.isNaN(Date.parse(raw.timestamp))
      ? raw.timestamp
      : new Date().toISOString();
  const safeId =
    typeof raw.id === 'string' && raw.id.length > 0 && raw.id.length <= 64
      ? raw.id
      : `${Date.now()}-${++sequenceCounter}`;
  const safeDateKey =
    typeof raw.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateKey)
      ? raw.dateKey
      : typeof raw.dateKey === 'string' && raw.dateKey === 'invalid-date'
        ? raw.dateKey
        : undefined;

  return {
    id: safeId,
    timestamp: safeTimestamp,
    source,
    errorCode: String(raw.errorCode ?? 'unknown').trim().toLowerCase().slice(0, 64) || 'unknown',
    errorCategory: normalizeCategory(raw.errorCategory),
    errorMessage: sanitizeSafeErrorMessage(String(raw.errorMessage ?? '')),
    operationType: String(raw.operationType ?? 'unknown').trim().toLowerCase().slice(0, 16) || 'unknown',
    operationStage: String(raw.operationStage ?? 'unknown').trim().slice(0, 64) || 'unknown',
    ...(typeof raw.details === 'string' && raw.details.trim().length > 0
      ? { details: sanitizeSafeErrorMessage(raw.details.trim()).slice(0, 160) }
      : {}),
    path: redactDiagnosticPath(typeof raw.path === 'string' ? raw.path : null),
    ...(typeof raw.retryAttempt === 'number' && Number.isFinite(raw.retryAttempt)
      ? { retryAttempt: Math.max(0, Math.round(raw.retryAttempt)) }
      : {}),
    ...(typeof raw.pendingStepCount === 'number' && Number.isFinite(raw.pendingStepCount)
      ? { pendingStepCount: Math.max(0, Math.round(raw.pendingStepCount)) }
      : {}),
    ...(typeof raw.isOnline === 'boolean' ? { isOnline: raw.isOnline } : {}),
    ...(safeDateKey ? { dateKey: safeDateKey } : {}),
    ...(typeof raw.emailVerified === 'boolean' || raw.emailVerified === null
      ? { emailVerified: raw.emailVerified }
      : {}),
  };
}

function loadEntries(): SyncDiagnosticEntry[] {
  if (memoryEntries !== null) {
    return memoryEntries;
  }
  const storage = getSafeStorage();
  if (!storage) {
    memoryEntries = [];
    return memoryEntries;
  }
  try {
    const raw = storage.getItem(SYNC_DIAGNOSTICS_STORAGE_KEY);
    if (!raw) {
      memoryEntries = [];
      return memoryEntries;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      memoryEntries = [];
      return memoryEntries;
    }
    memoryEntries = parsed
      .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
      .slice(0, MAX_SYNC_DIAGNOSTIC_ENTRIES)
      .map((item) => sanitizeEntry(item));
    return memoryEntries;
  } catch {
    memoryEntries = [];
    return memoryEntries;
  }
}

function persistEntries(entries: SyncDiagnosticEntry[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SYNC_DIAGNOSTICS_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Non-fatal: keep in-memory diagnostics if storage quota is full
  }
}

function emit(entries: SyncDiagnosticEntry[]): void {
  const snapshot = entries.slice();
  for (const listener of listeners) {
    try {
      listener(snapshot);
    } catch {
      // Isolate listener errors
    }
  }
}

export function getSyncDiagnostics(): SyncDiagnosticEntry[] {
  return loadEntries().slice();
}

export function recordSyncDiagnostic(input: SyncDiagnosticInput): SyncDiagnosticEntry {
  const entry = sanitizeEntry({
    ...input,
    id: `${Date.now()}-${++sequenceCounter}`,
    timestamp: input.timestamp ?? new Date().toISOString(),
  });
  const current = loadEntries();
  const next = [entry, ...current].slice(0, MAX_SYNC_DIAGNOSTIC_ENTRIES);
  memoryEntries = next;
  persistEntries(next);
  emit(next);
  return entry;
}

export function clearSyncDiagnostics(): void {
  memoryEntries = [];
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.removeItem(SYNC_DIAGNOSTICS_STORAGE_KEY);
    } catch {
      // Ignore storage removal errors
    }
  }
  emit([]);
}

export function subscribeSyncDiagnostics(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function formatSyncDiagnosticsReport(
  entries: SyncDiagnosticEntry[] = getSyncDiagnostics(),
  meta?: {
    isOnline?: boolean;
    isStandalonePwa?: boolean;
    platformHint?: string;
    exportedAt?: string;
  }
): string {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { standalone?: boolean })
      : null;
  const isStandalonePwa =
    meta?.isStandalonePwa ??
    Boolean(
      typeof window !== 'undefined' &&
        (window.matchMedia?.('(display-mode: standalone)').matches || nav?.standalone === true)
    );
  const isOnline = meta?.isOnline ?? (nav ? nav.onLine : true);
  const ua = nav?.userAgent ?? '';
  const platformHint =
    meta?.platformHint ??
    (/iPad|iPhone|iPod/i.test(ua)
      ? 'iOS'
      : /Android/i.test(ua)
        ? 'Android'
        : ua
          ? 'Desktop/Web'
          : 'Unknown');

  const safeEntries = entries.slice(0, MAX_SYNC_DIAGNOSTIC_ENTRIES).map((item) =>
    sanitizeEntry(item as unknown as Record<string, unknown>)
  );

  return JSON.stringify(
    {
      app: 'Terra Daily',
      exportedAt: meta?.exportedAt ?? new Date().toISOString(),
      environment: {
        platform: platformHint,
        standalonePwa: isStandalonePwa,
        isOnline,
      },
      entryCount: safeEntries.length,
      entries: safeEntries,
    },
    null,
    2
  );
}
