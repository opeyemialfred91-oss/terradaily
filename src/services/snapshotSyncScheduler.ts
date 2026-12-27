import type { SyncErrorCategory } from './firestoreRetryPolicy';

export const STEP_SYNC_DEBOUNCE_MS = 8_000;
export const STEP_SYNC_MAX_WAIT_MS = 25_000;
export const TRANSIENT_RETRY_BACKOFF_MS: readonly number[] = [
  10_000,
  30_000,
  60_000,
];

export type TimerHandle = ReturnType<typeof setTimeout>;

export interface SnapshotSyncSchedulerOptions {
  debounceMs?: number;
  maxWaitMs?: number;
  backoffMs?: readonly number[];
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => TimerHandle;
  clearTimer?: (handle: TimerHandle) => void;
  onFlush: (uid: string, dateKey: string, context: { isRetry: boolean; retryAttempt: number }) => void;
}

export interface RetryScheduleResult {
  scheduled: boolean;
  attempt: number;
  delayMs: number | null;
  exhausted: boolean;
}

/**
 * Coordinates debounced live-step snapshot uploads, bounded maximum-wait flushes
 * during continuous walking, and bounded exponential backoff for transient errors.
 *
 * - Never schedules automatic retries for genuine permission denials, ownership
 *   mismatches, unverified auth, offline state, or validation errors.
 * - Never runs overlapping timers for the same dateKey.
 * - Caps retries per failure cycle to `backoffMs.length` (default: 3).
 */
export class SnapshotSyncScheduler {
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly backoffMs: readonly number[];
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => TimerHandle;
  private readonly clearTimer: (handle: TimerHandle) => void;
  private readonly onFlush: SnapshotSyncSchedulerOptions['onFlush'];

  private readonly debounceTimers = new Map<string, TimerHandle>();
  private readonly firstScheduledAt = new Map<string, number>();
  private readonly retryTimers = new Map<string, TimerHandle>();
  private readonly retryAttempts = new Map<string, number>();
  private readonly activeFlushKeys = new Set<string>();
  private readonly pendingRerunUids = new Map<string, string>();

  constructor(options: SnapshotSyncSchedulerOptions) {
    this.debounceMs = options.debounceMs ?? STEP_SYNC_DEBOUNCE_MS;
    this.maxWaitMs = options.maxWaitMs ?? STEP_SYNC_MAX_WAIT_MS;
    this.backoffMs = options.backoffMs ?? TRANSIENT_RETRY_BACKOFF_MS;
    this.now = options.now ?? (() => Date.now());
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle));
    this.onFlush = options.onFlush;
  }

  /**
   * Schedules a debounced snapshot flush for `dateKey`.
   * During continuous activity, the timer is capped so a flush always fires
   * within `maxWaitMs` of the first un-flushed step in the current window.
   */
  public schedule(uid: string, dateKey: string): number {
    const nowMs = this.now();

    // If a flush for this dateKey is already in flight, remember to schedule a
    // debounced follow-up once it finishes rather than firing overlapping writes.
    if (this.activeFlushKeys.has(dateKey)) {
      this.pendingRerunUids.set(dateKey, uid);
      if (!this.firstScheduledAt.has(dateKey)) {
        this.firstScheduledAt.set(dateKey, nowMs);
      }
      return this.debounceMs;
    }

    const existingTimer = this.debounceTimers.get(dateKey);
    if (existingTimer !== undefined) {
      this.clearTimer(existingTimer);
      this.debounceTimers.delete(dateKey);
    }

    let windowStart = this.firstScheduledAt.get(dateKey);
    if (windowStart === undefined) {
      windowStart = nowMs;
      this.firstScheduledAt.set(dateKey, windowStart);
    }

    const elapsedMs = Math.max(0, nowMs - windowStart);
    const remainingMaxWaitMs = Math.max(0, this.maxWaitMs - elapsedMs);
    const delayMs = Math.min(this.debounceMs, remainingMaxWaitMs);

    const handle = this.setTimer(() => {
      this.debounceTimers.delete(dateKey);
      this.firstScheduledAt.delete(dateKey);
      this.cancelRetryTimer(dateKey);
      this.onFlush(uid, dateKey, {
        isRetry: false,
        retryAttempt: this.retryAttempts.get(dateKey) ?? 0,
      });
    }, delayMs);

    this.debounceTimers.set(dateKey, handle);
    return delayMs;
  }

  /**
   * Marks the start of an active network flush for `dateKey`.
   * Returns `false` if a flush for `dateKey` is already running.
   */
  public beginFlush(dateKey: string): boolean {
    if (this.activeFlushKeys.has(dateKey)) {
      return false;
    }
    this.activeFlushKeys.add(dateKey);
    return true;
  }

  /**
   * Marks the end of an active network flush for `dateKey`.
   * If new steps arrived while the flush was running, schedules a debounced
   * follow-up flush instead of looping immediately with zero cooldown.
   */
  public endFlush(dateKey: string, scheduleFollowUp = true): void {
    this.activeFlushKeys.delete(dateKey);
    const rerunUid = this.pendingRerunUids.get(dateKey);
    this.pendingRerunUids.delete(dateKey);
    if (rerunUid && scheduleFollowUp) {
      this.schedule(rerunUid, dateKey);
    } else if (!scheduleFollowUp) {
      this.firstScheduledAt.delete(dateKey);
    }
  }

  public isFlushActive(dateKey: string): boolean {
    return this.activeFlushKeys.has(dateKey);
  }

  /**
   * Schedules a bounded exponential backoff retry ONLY for transient errors.
   * Stops immediately on permission-denied, ownership mismatch, unverified auth,
   * offline state, validation failures, or once `backoffMs.length` attempts fail.
   */
  public scheduleRetry(
    uid: string,
    dateKey: string,
    category: SyncErrorCategory
  ): RetryScheduleResult {
    this.cancelRetryTimer(dateKey);

    if (category !== 'transient') {
      return {
        scheduled: false,
        attempt: this.retryAttempts.get(dateKey) ?? 0,
        delayMs: null,
        exhausted: false,
      };
    }

    const nextAttempt = (this.retryAttempts.get(dateKey) ?? 0) + 1;
    if (nextAttempt > this.backoffMs.length) {
      this.retryAttempts.set(dateKey, this.backoffMs.length);
      return {
        scheduled: false,
        attempt: this.backoffMs.length,
        delayMs: null,
        exhausted: true,
      };
    }

    this.retryAttempts.set(dateKey, nextAttempt);
    const delayMs = this.backoffMs[nextAttempt - 1];

    // Prevent a parallel debounce timer from colliding with the backoff window
    this.cancelDebounceTimer(dateKey);

    const handle = this.setTimer(() => {
      this.retryTimers.delete(dateKey);
      if (this.activeFlushKeys.has(dateKey)) {
        this.pendingRerunUids.set(dateKey, uid);
        return;
      }
      this.onFlush(uid, dateKey, {
        isRetry: true,
        retryAttempt: nextAttempt,
      });
    }, delayMs);

    this.retryTimers.set(dateKey, handle);
    return {
      scheduled: true,
      attempt: nextAttempt,
      delayMs,
      exhausted: false,
    };
  }

  public markSuccess(dateKey: string): void {
    this.retryAttempts.delete(dateKey);
    this.cancelRetryTimer(dateKey);
    // Keep any newly scheduled follow-up debounce timer if steps arrived during flush
    if (!this.debounceTimers.has(dateKey)) {
      this.firstScheduledAt.delete(dateKey);
    }
  }

  public getRetryAttempt(dateKey: string): number {
    return this.retryAttempts.get(dateKey) ?? 0;
  }

  public hasPendingRetry(dateKey?: string): boolean {
    if (dateKey !== undefined) {
      return this.retryTimers.has(dateKey);
    }
    return this.retryTimers.size > 0;
  }

  public hasPendingDebounce(dateKey?: string): boolean {
    if (dateKey !== undefined) {
      return this.debounceTimers.has(dateKey);
    }
    return this.debounceTimers.size > 0;
  }

  public cancel(dateKey: string): void {
    this.cancelDebounceTimer(dateKey);
    this.cancelRetryTimer(dateKey);
    this.firstScheduledAt.delete(dateKey);
    this.pendingRerunUids.delete(dateKey);
    this.retryAttempts.delete(dateKey);
  }

  public cancelAll(): void {
    for (const handle of this.debounceTimers.values()) {
      this.clearTimer(handle);
    }
    for (const handle of this.retryTimers.values()) {
      this.clearTimer(handle);
    }
    this.debounceTimers.clear();
    this.retryTimers.clear();
    this.firstScheduledAt.clear();
    this.pendingRerunUids.clear();
    this.retryAttempts.clear();
    this.activeFlushKeys.clear();
  }

  private cancelDebounceTimer(dateKey: string): void {
    const existing = this.debounceTimers.get(dateKey);
    if (existing !== undefined) {
      this.clearTimer(existing);
      this.debounceTimers.delete(dateKey);
    }
  }

  private cancelRetryTimer(dateKey: string): void {
    const existing = this.retryTimers.get(dateKey);
    if (existing !== undefined) {
      this.clearTimer(existing);
      this.retryTimers.delete(dateKey);
    }
  }
}
