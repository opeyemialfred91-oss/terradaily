export function isPermissionDeniedError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '').toLowerCase();
    if (code === 'permission-denied' || code.includes('permission-denied')) {
      return true;
    }
  }
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error ?? '').toLowerCase();
  return (
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

export function isOwnershipMismatchError(
  targetUid: string,
  currentUserUid?: string | null
): boolean {
  if (!currentUserUid) return false;
  return currentUserUid !== targetUid;
}

export function isOfflineOrTransientSyncError(error: unknown): boolean {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '').toLowerCase();
    if (
      code === 'unavailable' ||
      code === 'deadline-exceeded' ||
      code === 'aborted' ||
      code === 'resource-exhausted'
    ) {
      return true;
    }
  }
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : String(error ?? '').toLowerCase();
  return (
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('failed to get document because') ||
    msg.includes('network')
  );
}

export class OwnershipMismatchError extends Error {
  public readonly code = 'permission-denied';
  public readonly targetUid: string;
  public readonly currentUserUid: string | null;

  constructor(targetUid: string, currentUserUid: string | null) {
    super(
      `Account ownership mismatch: attempted to write data for ${targetUid} while signed in as ${currentUserUid ?? 'signed-out'}.`
    );
    this.name = 'OwnershipMismatchError';
    this.targetUid = targetUid;
    this.currentUserUid = currentUserUid;
  }
}

export interface StaleTokenRetryOptions<T> {
  targetUid: string;
  getCurrentUserUid: () => string | null;
  operation: () => Promise<T>;
  refreshToken: () => Promise<boolean>;
  onClearRootCache?: () => void;
  onBeforeRetry?: () => Promise<void>;
  onFinalError?: (error: unknown) => never;
}

/**
 * Executes a Firestore operation with at most ONE forced ID token refresh retry
 * when a permission-denied error could plausibly be caused by a stale token.
 *
 * - Genuine account ownership mismatches fail immediately without retrying.
 * - Offline / transient errors are rethrown without forcing token refreshes.
 * - Non-permission errors are rethrown untouched.
 * - Repeated permission-denied errors after a successful refresh fail as real
 *   security-rule or schema denials (never looping infinitely).
 */
export async function runWithSingleTokenRefreshRetry<T>({
  targetUid,
  getCurrentUserUid,
  operation,
  refreshToken,
  onClearRootCache,
  onBeforeRetry,
  onFinalError,
}: StaleTokenRetryOptions<T>): Promise<{ value: T; retried: boolean }> {
  const initialUid = getCurrentUserUid();
  if (isOwnershipMismatchError(targetUid, initialUid)) {
    const mismatchErr = new OwnershipMismatchError(targetUid, initialUid);
    if (onFinalError) {
      onFinalError(mismatchErr);
    }
    throw mismatchErr;
  }

  try {
    const value = await operation();
    return { value, retried: false };
  } catch (error) {
    if (!isPermissionDeniedError(error) || isOfflineOrTransientSyncError(error)) {
      if (onFinalError) {
        onFinalError(error);
      }
      throw error;
    }

    const activeUid = getCurrentUserUid();
    if (!activeUid || isOwnershipMismatchError(targetUid, activeUid)) {
      const ownershipErr = !activeUid
        ? error
        : new OwnershipMismatchError(targetUid, activeUid);
      if (onFinalError) {
        onFinalError(ownershipErr);
      }
      throw ownershipErr;
    }

    onClearRootCache?.();
    const refreshed = await refreshToken().catch(() => false);
    if (!refreshed) {
      if (onFinalError) {
        onFinalError(error);
      }
      throw error;
    }

    try {
      if (onBeforeRetry) {
        await onBeforeRetry();
      }
      const value = await operation();
      return { value, retried: true };
    } catch (retryError) {
      if (onFinalError) {
        onFinalError(retryError);
      }
      throw retryError;
    }
  }
}

export type SyncErrorCategory =
  | 'transient'
  | 'permission_denied'
  | 'ownership_mismatch'
  | 'auth_unverified'
  | 'offline'
  | 'validation'
  | 'unknown';

export interface ClassifiedSyncError {
  code: string;
  category: SyncErrorCategory;
  isRetryable: boolean;
}

export interface SafeSyncFailureLog {
  errorCode: string;
  errorCategory: SyncErrorCategory;
  retryAttempt: number;
  pendingStepCount: number;
  isOnline: boolean;
  dateKey: string;
}

function extractRawErrorDetails(error: unknown): {
  code: string;
  message: string;
  emailUnverified: boolean;
} {
  let code = '';
  let message =
    error instanceof Error ? error.message : String(error ?? '');
  let emailUnverified = false;

  if (typeof error === 'object' && error !== null && 'code' in error) {
    code = String((error as { code?: unknown }).code ?? '').trim().toLowerCase();
  }

  // Unwrap JSON error payloads produced by handleFirestoreError without exposing authInfo/PII.
  if (message.startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as {
        error?: unknown;
        code?: unknown;
        authInfo?: { emailVerified?: boolean | null };
      };
      if (parsed.authInfo?.emailVerified === false) {
        emailUnverified = true;
      }
      if (!code && typeof parsed.code === 'string') {
        code = parsed.code.trim().toLowerCase();
      }
      if (typeof parsed.error === 'string' && parsed.error.length > 0) {
        message = parsed.error;
      }
    } catch {
      // Non-JSON payload, keep raw message for classification only
    }
  }

  if (!code) {
    const lower = message.toLowerCase();
    for (const candidate of [
      'permission-denied',
      'unavailable',
      'deadline-exceeded',
      'aborted',
      'resource-exhausted',
      'failed-precondition',
      'invalid-argument',
      'out-of-range',
      'unauthenticated',
      'cancelled',
      'internal',
    ]) {
      if (lower.includes(candidate)) {
        code = candidate;
        break;
      }
    }
  }

  return { code, message, emailUnverified };
}

/**
 * Classifies a Firestore sync error without leaking tokens, emails, UIDs, or
 * other sensitive fields.
 */
export function classifySyncError(
  error: unknown,
  options?: { isOnline?: boolean }
): ClassifiedSyncError {
  if (error instanceof OwnershipMismatchError) {
    return {
      code: 'ownership-mismatch',
      category: 'ownership_mismatch',
      isRetryable: false,
    };
  }

  const { code, message, emailUnverified } = extractRawErrorDetails(error);
  const lower = message.toLowerCase();

  if (lower.includes('account ownership mismatch')) {
    return {
      code: 'ownership-mismatch',
      category: 'ownership_mismatch',
      isRetryable: false,
    };
  }

  if (
    emailUnverified ||
    lower.includes('email is not marked as verified') ||
    lower.includes('verify your email')
  ) {
    return {
      code: code || 'auth-unverified',
      category: 'auth_unverified',
      isRetryable: false,
    };
  }

  if (
    options?.isOnline === false ||
    lower.includes('client is offline') ||
    lower.includes('could not reach cloud firestore') ||
    lower.includes('failed to get document because') ||
    lower.includes('network request failed') ||
    lower.includes('network error')
  ) {
    return {
      code: code || 'offline',
      category: 'offline',
      isRetryable: false,
    };
  }

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'resource-exhausted' ||
    code === 'cancelled' ||
    code === 'internal' ||
    lower.includes('deadline exceeded') ||
    lower.includes('transaction lock timeout') ||
    lower.includes('temporarily unavailable')
  ) {
    return {
      code: code || 'transient',
      category: 'transient',
      isRetryable: true,
    };
  }

  if (
    code === 'permission-denied' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    return {
      code: 'permission-denied',
      category: 'permission_denied',
      isRetryable: false,
    };
  }

  if (
    code === 'invalid-argument' ||
    code === 'failed-precondition' ||
    code === 'out-of-range'
  ) {
    return {
      code,
      category: 'validation',
      isRetryable: false,
    };
  }

  return {
    code: code || 'unknown',
    category: 'unknown',
    isRetryable: false,
  };
}

export function shouldRetrySyncError(
  category: SyncErrorCategory,
  attemptIndex: number,
  maxAttempts = 3
): boolean {
  return category === 'transient' && attemptIndex < maxAttempts;
}

/**
 * Builds a strictly privacy-safe structured diagnostic record for failed
 * snapshot writes. Never includes tokens, email addresses, user IDs, or PII.
 */
export function buildSafeSyncFailureLog(params: {
  error: unknown;
  retryAttempt: number;
  pendingStepCount: number;
  isOnline: boolean;
  dateKey: string;
}): SafeSyncFailureLog {
  const classified = classifySyncError(params.error, { isOnline: params.isOnline });
  const safeDateKey = /^\d{4}-\d{2}-\d{2}$/.test(params.dateKey)
    ? params.dateKey
    : 'invalid-date';
  return {
    errorCode: classified.code,
    errorCategory: classified.category,
    retryAttempt: Math.max(0, Math.round(params.retryAttempt)),
    pendingStepCount: Math.max(0, Math.round(params.pendingStepCount)),
    isOnline: Boolean(params.isOnline),
    dateKey: safeDateKey,
  };
}

