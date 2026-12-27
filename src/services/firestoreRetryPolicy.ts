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
