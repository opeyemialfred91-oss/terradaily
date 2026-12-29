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

  constructor(_targetUid: string, currentUserUid: string | null) {
    super(
      currentUserUid
        ? 'Account ownership mismatch: attempted to access data belonging to a different account.'
        : 'Account ownership mismatch: attempted to access account data while signed out.'
    );
    this.name = 'OwnershipMismatchError';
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
  errorMessage: string;
  operationType: string;
  operationStage: string;
  retryAttempt: number;
  pendingStepCount: number;
  isOnline: boolean;
  dateKey: string;
}

export function redactDiagnosticPath(path: string | null): string | null {
  if (!path) return null;
  return path
    .replace(/\/(users|friendProfiles)\/[^/]+/g, '/$1/<uid>')
    .replace(/^(users|friendProfiles)\/[^/]+/g, '$1/<uid>')
    .replace(/\/(friendEmailIndex)\/[^/]+/gi, '/$1/<hash>')
    .replace(/^(friendEmailIndex)\/[^/]+/gi, '$1/<hash>');
}

export function sanitizeSafeErrorMessage(
  raw: string,
  extraUids?: Array<string | null | undefined>
): string {
  let out = String(raw ?? '');
  if (extraUids) {
    for (const candidate of extraUids) {
      if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        if (trimmed.length >= 6) {
          out = out.split(trimmed).join('<uid>');
        }
      }
    }
  }
  return out
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer <redacted>')
    .replace(/\bya29\.[A-Za-z0-9\-_]+/g, '<token>')
    .replace(/\beyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, '<jwt>')
    .replace(/\bAIza[0-9A-Za-z\-_]{20,}/g, '<api-key>')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
    .replace(/\b(users|friendProfiles)\/[^/\s"'`),;.]+/g, '$1/<uid>')
    .replace(/\b(friendEmailIndex)\/[^/\s"'`),;.]+/gi, '$1/<hash>')
    .replace(
      /\b(uid|userId|user_id)(["']?\s*[:=]\s*["']?)[A-Za-z0-9_-]{6,128}(["']?)/gi,
      '$1$2<uid>$3'
    )
    .replace(
      /\b(?=[A-Za-z0-9]{20,128}\b)(?=[A-Za-z0-9]*[0-9])(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]+\b/g,
      '<uid>'
    )
    .trim()
    .slice(0, 500);
}

export interface DiagnosticFirestoreErrorInfo<Op extends string = string> {
  error: string;
  code?: string;
  operationType: Op;
  operationStage?: string;
  details?: string;
  path: string | null;
  authInfo: {
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

function isWrappedFirestoreErrorPayload(
  parsed: unknown
): parsed is {
  error: string;
  code?: unknown;
  operationType: string;
  operationStage?: unknown;
  path?: unknown;
  authInfo: { emailVerified?: boolean | null; isAnonymous?: boolean | null };
} {
  return (
    typeof parsed === 'object' &&
    parsed !== null &&
    typeof (parsed as { error?: unknown }).error === 'string' &&
    typeof (parsed as { operationType?: unknown }).operationType === 'string' &&
    typeof (parsed as { authInfo?: unknown }).authInfo === 'object' &&
    (parsed as { authInfo?: unknown }).authInfo !== null
  );
}

/**
 * Unwraps an already-wrapped FirestoreErrorInfo JSON payload (up to 3 levels)
 * while preserving the innermost original Firebase code, safe message,
 * operationType, operationStage, and path without double-wrapping.
 */
export function buildOrPreserveFirestoreErrorInfo<Op extends string>(params: {
  error: unknown;
  fallbackOperationType: Op;
  fallbackPath: string | null;
  fallbackOperationStage?: string;
  fallbackDetails?: string;
  authInfo: { emailVerified?: boolean | null; isAnonymous?: boolean | null };
  extraUids?: Array<string | null | undefined>;
}): { errInfo: DiagnosticFirestoreErrorInfo<Op>; wasAlreadyWrapped: boolean } {
  const rawMessage =
    params.error instanceof Error ? params.error.message : String(params.error ?? '');
  const rawCode =
    typeof params.error === 'object' && params.error !== null && 'code' in params.error
      ? String((params.error as { code?: unknown }).code ?? '').trim().toLowerCase().slice(0, 64)
      : '';

  let innerMessage = rawMessage;
  let wrappedPayload: Record<string, unknown> | null = null;

  for (let depth = 0; depth < 3; depth += 1) {
    if (!innerMessage.startsWith('{')) break;
    try {
      const parsed = JSON.parse(innerMessage) as unknown;
      if (!isWrappedFirestoreErrorPayload(parsed)) break;
      wrappedPayload = parsed as unknown as Record<string, unknown>;
      innerMessage = parsed.error;
    } catch {
      break;
    }
  }

  if (wrappedPayload) {
    const innerCode =
      typeof wrappedPayload.code === 'string' && wrappedPayload.code.trim().length > 0
        ? wrappedPayload.code.trim().toLowerCase().slice(0, 64)
        : rawCode;
    const innerOp = String(wrappedPayload.operationType ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 16) as Op;
    const innerStage =
      typeof wrappedPayload.operationStage === 'string' &&
      wrappedPayload.operationStage.trim().length > 0
        ? wrappedPayload.operationStage.trim().slice(0, 64)
        : undefined;
    const innerPath =
      typeof wrappedPayload.path === 'string'
        ? redactDiagnosticPath(wrappedPayload.path)
        : wrappedPayload.path === null
          ? null
          : redactDiagnosticPath(params.fallbackPath);
    const innerAuth = wrappedPayload.authInfo as
      | { emailVerified?: boolean | null; isAnonymous?: boolean | null }
      | undefined;

    const innerDetails =
      typeof wrappedPayload.details === 'string' && wrappedPayload.details.trim().length > 0
        ? sanitizeSafeErrorMessage(wrappedPayload.details.trim(), params.extraUids).slice(0, 160)
        : undefined;

    return {
      wasAlreadyWrapped: true,
      errInfo: {
        error: sanitizeSafeErrorMessage(innerMessage, params.extraUids),
        ...(innerCode ? { code: innerCode } : {}),
        operationType: innerOp || params.fallbackOperationType,
        ...(innerStage ? { operationStage: innerStage } : {}),
        ...(innerDetails ? { details: innerDetails } : {}),
        path: innerPath,
        authInfo: {
          emailVerified:
            innerAuth?.emailVerified !== undefined
              ? innerAuth.emailVerified
              : params.authInfo.emailVerified ?? null,
          isAnonymous:
            innerAuth?.isAnonymous !== undefined
              ? innerAuth.isAnonymous
              : params.authInfo.isAnonymous ?? null,
        },
      },
    };
  }

  const safeStage =
    typeof params.fallbackOperationStage === 'string' &&
    params.fallbackOperationStage.trim().length > 0
      ? params.fallbackOperationStage.trim().slice(0, 64)
      : undefined;
  const safeDetails =
    typeof params.fallbackDetails === 'string' &&
    params.fallbackDetails.trim().length > 0
      ? sanitizeSafeErrorMessage(params.fallbackDetails.trim(), params.extraUids).slice(0, 160)
      : undefined;

  return {
    wasAlreadyWrapped: false,
    errInfo: {
      error: sanitizeSafeErrorMessage(rawMessage, params.extraUids),
      ...(rawCode ? { code: rawCode } : {}),
      operationType: params.fallbackOperationType,
      ...(safeStage ? { operationStage: safeStage } : {}),
      ...(safeDetails ? { details: safeDetails } : {}),
      path: redactDiagnosticPath(params.fallbackPath),
      authInfo: {
        emailVerified: params.authInfo.emailVerified ?? null,
        isAnonymous: params.authInfo.isAnonymous ?? null,
      },
    },
  };
}

function extractRawErrorDetails(error: unknown): {
  code: string;
  message: string;
  emailUnverified: boolean;
  operationType: string;
  operationStage: string;
} {
  let code = '';
  let message =
    error instanceof Error ? error.message : String(error ?? '');
  let emailUnverified = false;
  let operationType = 'unknown';
  let operationStage = 'unknown';

  if (typeof error === 'object' && error !== null && 'code' in error) {
    code = String((error as { code?: unknown }).code ?? '').trim().toLowerCase();
  }

  // Unwrap JSON error payloads produced by handleFirestoreError without exposing authInfo/PII.
  for (let depth = 0; depth < 3; depth += 1) {
    if (!message.startsWith('{')) break;
    try {
      const parsed = JSON.parse(message) as {
        error?: unknown;
        code?: unknown;
        operationType?: unknown;
        operationStage?: unknown;
        authInfo?: { emailVerified?: boolean | null };
      };
      if (parsed.authInfo?.emailVerified === false) {
        emailUnverified = true;
      }
      if (typeof parsed.code === 'string' && parsed.code.trim().length > 0) {
        code = parsed.code.trim().toLowerCase();
      }
      if (typeof parsed.operationType === 'string' && parsed.operationType.trim().length > 0) {
        operationType = parsed.operationType.trim().toLowerCase().slice(0, 16);
      }
      if (typeof parsed.operationStage === 'string' && parsed.operationStage.trim().length > 0) {
        operationStage = parsed.operationStage.trim().slice(0, 64);
      }
      if (typeof parsed.error === 'string' && parsed.error.length > 0) {
        message = parsed.error;
      } else {
        break;
      }
    } catch {
      // Non-JSON payload, keep raw message for classification only
      break;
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

  return { code, message, emailUnverified, operationType, operationStage };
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
  const details = extractRawErrorDetails(params.error);
  const classified = classifySyncError(params.error, { isOnline: params.isOnline });
  const safeDateKey = /^\d{4}-\d{2}-\d{2}$/.test(params.dateKey)
    ? params.dateKey
    : 'invalid-date';
  return {
    errorCode: classified.code,
    errorCategory: classified.category,
    errorMessage: sanitizeSafeErrorMessage(details.message),
    operationType: details.operationType,
    operationStage: details.operationStage,
    retryAttempt: Math.max(0, Math.round(params.retryAttempt)),
    pendingStepCount: Math.max(0, Math.round(params.pendingStepCount)),
    isOnline: Boolean(params.isOnline),
    dateKey: safeDateKey,
  };
}

