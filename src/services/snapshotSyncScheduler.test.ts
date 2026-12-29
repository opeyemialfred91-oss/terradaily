import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildOrPreserveFirestoreErrorInfo,
  buildSafeSyncFailureLog,
  classifySyncError,
  OwnershipMismatchError,
  redactDiagnosticPath,
  sanitizeSafeErrorMessage,
  shouldRetrySyncError,
} from './firestoreRetryPolicy';
import {
  SnapshotSyncScheduler,
  STEP_SYNC_DEBOUNCE_MS,
  STEP_SYNC_MAX_WAIT_MS,
  TRANSIENT_RETRY_BACKOFF_MS,
  type TimerHandle,
} from './snapshotSyncScheduler';

function createFakeClock() {
  let nowMs = 1_000_000;
  let nextId = 1;
  const timers = new Map<number, { fireAt: number; fn: () => void }>();

  const setTimer = (fn: () => void, ms: number): TimerHandle => {
    const id = nextId++;
    timers.set(id, { fireAt: nowMs + ms, fn });
    return id as unknown as TimerHandle;
  };

  const clearTimer = (handle: TimerHandle) => {
    timers.delete(handle as unknown as number);
  };

  const advanceBy = (ms: number) => {
    const target = nowMs + ms;
    while (true) {
      let earliestId: number | null = null;
      let earliestAt = Infinity;
      for (const [id, entry] of timers.entries()) {
        if (entry.fireAt <= target && entry.fireAt < earliestAt) {
          earliestAt = entry.fireAt;
          earliestId = id;
        }
      }
      if (earliestId === null) break;
      const entry = timers.get(earliestId)!;
      timers.delete(earliestId);
      nowMs = entry.fireAt;
      entry.fn();
    }
    nowMs = target;
  };

  return {
    now: () => nowMs,
    setTimer,
    clearTimer,
    advanceBy,
    pendingCount: () => timers.size,
  };
}

test('debounces live step snapshots by 8 seconds', () => {
  const clock = createFakeClock();
  const flushes: { uid: string; dateKey: string }[] = [];

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: (uid, dateKey) => {
      flushes.push({ uid, dateKey });
    },
  });

  assert.equal(STEP_SYNC_DEBOUNCE_MS, 8_000);
  const delay1 = scheduler.schedule('user-a', '2026-12-27');
  assert.equal(delay1, 8_000);

  clock.advanceBy(4_000);
  assert.equal(flushes.length, 0);

  // Another step resets the 8s debounce window
  scheduler.schedule('user-a', '2026-12-27');
  clock.advanceBy(7_999);
  assert.equal(flushes.length, 0);

  clock.advanceBy(1);
  assert.equal(flushes.length, 1);
  assert.deepEqual(flushes[0], { uid: 'user-a', dateKey: '2026-12-27' });
});

test('caps continuous walking with bounded 25-second maximum wait flush', () => {
  const clock = createFakeClock();
  const flushTimes: number[] = [];

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: () => {
      flushTimes.push(clock.now());
    },
  });

  assert.ok(STEP_SYNC_MAX_WAIT_MS >= 20_000 && STEP_SYNC_MAX_WAIT_MS <= 30_000);

  // Step arrives every 5 seconds continuously for 30 seconds
  scheduler.schedule('user-a', '2026-12-27');
  for (let i = 0; i < 6; i += 1) {
    clock.advanceBy(5_000);
    scheduler.schedule('user-a', '2026-12-27');
  }

  assert.ok(
    flushTimes.length >= 1,
    'continuous walking must flush before max-wait expires'
  );
  assert.equal(flushTimes[0], 1_000_000 + STEP_SYNC_MAX_WAIT_MS);
});

test('prevents overlapping Firestore transactions and schedules a debounced follow-up', () => {
  const clock = createFakeClock();
  const flushes: number[] = [];

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: () => {
      flushes.push(clock.now());
    },
  });

  assert.equal(scheduler.beginFlush('2026-12-27'), true);
  // Second concurrent attempt is blocked
  assert.equal(scheduler.beginFlush('2026-12-27'), false);

  // New step arrives during in-flight write: no immediate second flush
  scheduler.schedule('user-a', '2026-12-27');
  clock.advanceBy(10_000);
  assert.equal(flushes.length, 0);

  // In-flight write completes: follow-up is scheduled after debounce, not immediately
  scheduler.endFlush('2026-12-27', true);
  assert.equal(flushes.length, 0);

  clock.advanceBy(STEP_SYNC_DEBOUNCE_MS);
  assert.equal(flushes.length, 1);
});

test('retries transient failures with bounded exponential backoff (10s -> 30s -> 60s, max 3)', () => {
  const clock = createFakeClock();
  const attempts: number[] = [];

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: (_uid, _dk, ctx) => {
      attempts.push(ctx.retryAttempt);
    },
  });

  assert.deepEqual([...TRANSIENT_RETRY_BACKOFF_MS], [10_000, 30_000, 60_000]);

  const r1 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.deepEqual(r1, {
    scheduled: true,
    attempt: 1,
    delayMs: 10_000,
    exhausted: false,
  });
  clock.advanceBy(9_999);
  assert.equal(attempts.length, 0);
  clock.advanceBy(1);
  assert.deepEqual(attempts, [1]);

  const r2 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.deepEqual(r2, {
    scheduled: true,
    attempt: 2,
    delayMs: 30_000,
    exhausted: false,
  });
  clock.advanceBy(30_000);
  assert.deepEqual(attempts, [1, 2]);

  const r3 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.deepEqual(r3, {
    scheduled: true,
    attempt: 3,
    delayMs: 60_000,
    exhausted: false,
  });
  clock.advanceBy(60_000);
  assert.deepEqual(attempts, [1, 2, 3]);

  // Fourth failure in the same cycle stops automatic retrying
  const r4 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.deepEqual(r4, {
    scheduled: false,
    attempt: 3,
    delayMs: null,
    exhausted: true,
  });
  clock.advanceBy(300_000);
  assert.deepEqual(attempts, [1, 2, 3]);

  // Success resets retry state for future cycles
  scheduler.markSuccess('2026-12-27');
  assert.equal(scheduler.getRetryAttempt('2026-12-27'), 0);
  const rNext = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.equal(rNext.scheduled, true);
  assert.equal(rNext.attempt, 1);
  assert.equal(rNext.delayMs, 10_000);
});

test('never auto-retries permission-denied, ownership-mismatch, auth-unverified, offline, or validation errors', () => {
  const clock = createFakeClock();
  let calls = 0;

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: () => {
      calls += 1;
    },
  });

  for (const cat of [
    'permission_denied',
    'ownership_mismatch',
    'auth_unverified',
    'offline',
    'validation',
  ] as const) {
    const res = scheduler.scheduleRetry('user-a', '2026-12-27', cat);
    assert.equal(res.scheduled, false, `${cat} must not auto-retry`);
    assert.equal(shouldRetrySyncError(cat, 0), false);
  }

  clock.advanceBy(600_000);
  assert.equal(calls, 0);
  assert.equal(clock.pendingCount(), 0);
});

test('classifies raw and handleFirestoreError payloads accurately without leaking PII', () => {
  const wrappedPermDenied = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      authInfo: {
        userId: 'secret-uid-123',
        email: 'private@example.com',
        emailVerified: true,
      },
      operationType: 'write',
      path: 'users/secret-uid-123/dailySnapshots/2026-12-27',
    })
  );
  const permClass = classifySyncError(wrappedPermDenied, { isOnline: true });
  assert.deepEqual(permClass, {
    code: 'permission-denied',
    category: 'permission_denied',
    isRetryable: false,
  });

  const mismatch = new OwnershipMismatchError('owner-a', 'owner-b');
  assert.deepEqual(classifySyncError(mismatch, { isOnline: true }), {
    code: 'ownership-mismatch',
    category: 'ownership_mismatch',
    isRetryable: false,
  });

  const transientErr = Object.assign(new Error('Transaction aborted due to contention'), {
    code: 'aborted',
  });
  assert.deepEqual(classifySyncError(transientErr, { isOnline: true }), {
    code: 'aborted',
    category: 'transient',
    isRetryable: true,
  });

  const wrappedUnverified = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      authInfo: { email: 'private@example.com', emailVerified: false },
    })
  );
  assert.equal(
    classifySyncError(wrappedUnverified, { isOnline: true }).category,
    'auth_unverified'
  );

  const safeLog = buildSafeSyncFailureLog({
    error: wrappedPermDenied,
    retryAttempt: 0,
    pendingStepCount: 4321,
    isOnline: true,
    dateKey: '2026-12-27',
  });
  assert.deepEqual(safeLog, {
    errorCode: 'permission-denied',
    errorCategory: 'permission_denied',
    errorMessage: 'Missing or insufficient permissions.',
    operationType: 'write',
    operationStage: 'unknown',
    retryAttempt: 0,
    pendingStepCount: 4321,
    isOnline: true,
    dateKey: '2026-12-27',
  });

  const serialized = JSON.stringify(safeLog);
  assert.equal(serialized.includes('secret-uid-123'), false);
  assert.equal(serialized.includes('private@example.com'), false);
  assert.equal(serialized.includes('token'), false);

  // Preserves original Firebase code even when message text omits the code string
  const wrappedQuota = new Error(
    JSON.stringify({
      error: 'Quota exceeded for users/secret-uid-123 email private@example.com Bearer ya29.abc123',
      code: 'resource-exhausted',
      operationType: 'get',
      operationStage: 'dailySnapshots:tx.get',
      path: 'users/<uid>/dailySnapshots/2026-12-27',
      authInfo: { emailVerified: true, isAnonymous: false },
    })
  );
  const quotaLog = buildSafeSyncFailureLog({
    error: wrappedQuota,
    retryAttempt: 1,
    pendingStepCount: 512,
    isOnline: true,
    dateKey: '2026-12-27',
  });
  assert.equal(quotaLog.errorCode, 'resource-exhausted');
  assert.equal(quotaLog.errorCategory, 'transient');
  assert.equal(quotaLog.operationType, 'get');
  assert.equal(quotaLog.operationStage, 'dailySnapshots:tx.get');
  assert.equal(quotaLog.errorMessage.includes('secret-uid-123'), false);
  assert.equal(quotaLog.errorMessage.includes('private@example.com'), false);
  assert.equal(quotaLog.errorMessage.includes('ya29.abc123'), false);
  assert.ok(quotaLog.errorMessage.includes('Quota exceeded'));

  // Confirm all four instrumented operation stages exist in cloudSync.ts and firebase.ts preserves code without PII
  const cloudSyncSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync.ts'),
    'utf8'
  );
  assert.ok(cloudSyncSrc.includes("'ensureUserRootExists:getDoc'"));
  assert.ok(cloudSyncSrc.includes("'ensureUserRootExists:setDoc'"));
  assert.ok(cloudSyncSrc.includes("'dailySnapshots:tx.get'"));
  assert.ok(cloudSyncSrc.includes("'dailySnapshots:tx.set:create'"));
  assert.ok(cloudSyncSrc.includes("'dailySnapshots:tx.set:update_rebased'"));
  assert.ok(cloudSyncSrc.includes("'dailySnapshots:tx.set:update'"));

  const firebaseSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/firebase.ts'),
    'utf8'
  );
  assert.ok(firebaseSrc.includes('buildOrPreserveFirestoreErrorInfo'));
  assert.ok(firebaseSrc.includes('if (!wasAlreadyWrapped)'));
  assert.equal(firebaseSrc.includes('email: auth.currentUser?.email'), false);
  assert.equal(firebaseSrc.includes('userId: auth.currentUser?.uid'), false);
});

test('preserves original Firebase code, operationType, and operationStage through nested wrapping without double-wrapping', () => {
  const inner = buildOrPreserveFirestoreErrorInfo({
    error: Object.assign(
      new Error('Quota exceeded for users/AbCdEf1234567890XyZ123456789'),
      { code: 'resource-exhausted' }
    ),
    fallbackOperationType: 'get',
    fallbackPath: 'users/AbCdEf1234567890XyZ123456789',
    fallbackOperationStage: 'ensureUserRootExists:getDoc',
    authInfo: { emailVerified: true, isAnonymous: false },
    extraUids: ['AbCdEf1234567890XyZ123456789'],
  });
  assert.equal(inner.wasAlreadyWrapped, false);
  assert.equal(inner.errInfo.code, 'resource-exhausted');
  assert.equal(inner.errInfo.operationType, 'get');
  assert.equal(inner.errInfo.operationStage, 'ensureUserRootExists:getDoc');

  // Re-passing the wrapped error from onBeforeRetry through outer syncDailySnapshotSafely must NOT overwrite stage/op/code
  const outer = buildOrPreserveFirestoreErrorInfo({
    error: new Error(JSON.stringify(inner.errInfo)),
    fallbackOperationType: 'write',
    fallbackPath: 'users/AbCdEf1234567890XyZ123456789/dailySnapshots/2026-12-27',
    fallbackOperationStage: 'dailySnapshots:tx.set',
    authInfo: { emailVerified: true, isAnonymous: false },
    extraUids: ['AbCdEf1234567890XyZ123456789'],
  });
  assert.equal(outer.wasAlreadyWrapped, true);
  assert.equal(outer.errInfo.code, 'resource-exhausted');
  assert.equal(outer.errInfo.operationType, 'get');
  assert.equal(outer.errInfo.operationStage, 'ensureUserRootExists:getDoc');
  assert.equal(outer.errInfo.path, 'users/<uid>');
  assert.equal(outer.errInfo.error.startsWith('{'), false);
  assert.equal(outer.errInfo.error.includes('AbCdEf1234567890XyZ123456789'), false);
  assert.ok(outer.errInfo.error.includes('Quota exceeded'));

  // buildSafeSyncFailureLog also unwraps legacy double-wrapped payloads preferring innermost metadata
  const legacyDoubleWrapped = new Error(
    JSON.stringify({
      error: JSON.stringify({
        error: 'Permission denied on friendEmailIndex/0123456789abcdef0123456789abcdef',
        code: 'resource-exhausted',
        operationType: 'get',
        operationStage: 'ensureUserRootExists:setDoc',
        path: 'users/<uid>',
        authInfo: { emailVerified: true, isAnonymous: false },
      }),
      operationType: 'write',
      operationStage: 'dailySnapshots:tx.set',
      authInfo: { emailVerified: true, isAnonymous: false },
    })
  );
  const log = buildSafeSyncFailureLog({
    error: legacyDoubleWrapped,
    retryAttempt: 0,
    pendingStepCount: 100,
    isOnline: true,
    dateKey: '2026-12-27',
  });
  assert.equal(log.errorCode, 'resource-exhausted');
  assert.equal(log.operationType, 'get');
  assert.equal(log.operationStage, 'ensureUserRootExists:setDoc');
  assert.equal(log.errorMessage.includes('0123456789abcdef0123456789abcdef'), false);
  assert.ok(log.errorMessage.includes('friendEmailIndex/<hash>'));
});

test('redacts bare UIDs, uid=/userId: assignments, friendEmailIndex hashes, and keeps OwnershipMismatchError UID-free', () => {
  const bareUid = 'AbCdEf1234567890XyZ123456789';
  const emailHash = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
  const rawMsg =
    `Denied for ${bareUid} at friendEmailIndex/${emailHash}. ` +
    `uid=short_user_99 userId: "custom_id_42" email=user@example.com ` +
    `Bearer ya29.secret_tok AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz`;
  const redacted = sanitizeSafeErrorMessage(rawMsg, ['literalUidOnly']);

  assert.equal(redacted.includes(bareUid), false);
  assert.equal(redacted.includes(emailHash), false);
  assert.equal(redacted.includes('short_user_99'), false);
  assert.equal(redacted.includes('custom_id_42'), false);
  assert.equal(redacted.includes('user@example.com'), false);
  assert.equal(redacted.includes('ya29.secret_tok'), false);
  assert.equal(redacted.includes('AIzaSyAbCdEfGhIjKlMnOpQrStUvWxYz'), false);
  assert.ok(redacted.includes('friendEmailIndex/<hash>'));
  assert.ok(redacted.includes('uid=<uid>'));
  assert.ok(redacted.includes('userId: "<uid>"'));
  assert.ok(redacted.includes('<email>'));
  assert.ok(redacted.includes('Bearer <redacted>'));

  // Non-PII error codes and dates remain untouched
  const codeMsg = 'Failed with resource-exhausted and deadline-exceeded on 2026-12-27';
  assert.equal(sanitizeSafeErrorMessage(codeMsg), codeMsg);

  // Leading-slash-less friendEmailIndex path is redacted too
  assert.equal(
    redactDiagnosticPath(`friendEmailIndex/${emailHash}`),
    'friendEmailIndex/<hash>'
  );

  // extraUids strips short/all-letter known UIDs
  assert.equal(
    sanitizeSafeErrorMessage('Read denied for alphaOnlyUid', ['alphaOnlyUid']),
    'Read denied for <uid>'
  );

  // OwnershipMismatchError never exposes either UID in message or enumerable properties
  const signedInMismatch = new OwnershipMismatchError(bareUid, 'otherUid98765432109876543210');
  assert.equal(signedInMismatch.message.includes(bareUid), false);
  assert.equal(signedInMismatch.message.includes('otherUid98765432109876543210'), false);
  assert.equal(JSON.stringify(signedInMismatch).includes(bareUid), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(signedInMismatch, 'targetUid'),
    false
  );
  assert.equal(
    Object.prototype.hasOwnProperty.call(signedInMismatch, 'currentUserUid'),
    false
  );

  const signedOutMismatch = new OwnershipMismatchError(bareUid, null);
  assert.equal(signedOutMismatch.message.includes(bareUid), false);
  assert.ok(signedOutMismatch.message.toLowerCase().includes('signed out'));
  assert.equal(
    classifySyncError(signedInMismatch, { isOnline: true }).category,
    'ownership_mismatch'
  );
});

test('labels pre-operation and mid-retry ownership failures as ownership_check in cloudSync.ts', () => {
  const cloudSyncSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync.ts'),
    'utf8'
  );

  const ensureStart = cloudSyncSrc.indexOf('async function ensureUserRootExists');
  const ensureEnd = cloudSyncSrc.indexOf('export function sanitizeTrackedApp');
  assert.ok(ensureStart > 0 && ensureEnd > ensureStart);
  const ensureBlock = cloudSyncSrc.slice(ensureStart, ensureEnd);
  assert.ok(ensureBlock.includes("= 'ownership_check';"));
  assert.ok(ensureBlock.includes('if (error instanceof OwnershipMismatchError)'));
  assert.ok(ensureBlock.includes("operationStage: 'ownership_check'"));

  const snapStart = cloudSyncSrc.indexOf('export async function syncDailySnapshotSafely');
  const snapEnd = cloudSyncSrc.indexOf('let confirmedUpdatedAtMs = txResult.cloudUpdatedAtMs;');
  assert.ok(snapStart > 0 && snapEnd > snapStart);
  const snapBlock = cloudSyncSrc.slice(snapStart, snapEnd);
  assert.ok(snapBlock.includes("= 'ownership_check';"));
  assert.ok(snapBlock.includes('if (error instanceof OwnershipMismatchError)'));
  assert.ok(snapBlock.includes("operationStage: 'ownership_check'"));
});

test('static wiring confirms single authoritative token refresh, replay error clearing, and untouched step detector', () => {
  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );
  const cloudSyncSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/cloudSync.ts'),
    'utf8'
  );

  // App.tsx no longer runs a duplicate ensureFreshVerifiedToken inside flushSnapshotToCloud
  const flushStart = appSource.indexOf('const flushSnapshotToCloud = useCallback');
  const flushEnd = appSource.indexOf('const runSnapshotReplay = useCallback');
  assert.ok(flushStart > 0 && flushEnd > flushStart);
  const flushSection = appSource.slice(flushStart, flushEnd);
  assert.equal(
    flushSection.includes('ensureFreshVerifiedToken('),
    false,
    'App.tsx flushSnapshotToCloud must rely on cloudSync.ts token refresh'
  );
  assert.equal(
    flushSection.includes('while (true)'),
    false,
    'flushSnapshotToCloud must not loop back-to-back with zero cooldown'
  );
  assert.ok(flushSection.includes('buildSafeSyncFailureLog'));

  // cloudSync.ts keeps the authoritative token refresh and single-retry wrapper
  assert.ok(cloudSyncSource.includes('await ensureFreshVerifiedToken().catch(() => false);'));
  assert.ok(cloudSyncSource.includes('runWithSingleTokenRefreshRetry'));

  // Replay handlers clear stale errors on genuine recovery
  const replayStart = appSource.indexOf('const runSnapshotReplay = useCallback');
  const replayEnd = appSource.indexOf('// Replay pending offline Stage 12 mutations');
  const replaySection = appSource.slice(replayStart, replayEnd);
  assert.ok(replaySection.includes('error: null, errorKind: null'));

  // Banner distinguishes retrying vs paused states
  assert.ok(appSource.includes("'Cloud sync retrying: '"));
  assert.ok(appSource.includes("'Cloud sync paused: '"));
});

test('active 10s -> 30s -> 60s retry backoff timers survive continuous walking', () => {
  const clock = createFakeClock();
  const events: { at: number; isRetry: boolean; retryAttempt: number }[] = [];

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: (_uid, _dk, ctx) => {
      events.push({ at: clock.now(), isRetry: ctx.isRetry, retryAttempt: ctx.retryAttempt });
    },
  });

  // Simulate flush in flight while new steps arrive, then transient failure
  assert.equal(scheduler.beginFlush('2026-12-27'), true);
  scheduler.schedule('user-a', '2026-12-27');
  const r1 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.equal(r1.delayMs, 10_000);
  // Even if caller passes scheduleFollowUp=true, active retry timer must not be bypassed
  scheduler.endFlush('2026-12-27', true);

  // Continuous walking every 2s during the 10s backoff window
  for (let i = 0; i < 4; i += 1) {
    clock.advanceBy(2_000);
    scheduler.schedule('user-a', '2026-12-27');
  }
  assert.equal(events.length, 0);
  assert.equal(scheduler.hasPendingDebounce('2026-12-27'), false);
  assert.equal(scheduler.hasPendingRetry('2026-12-27'), true);

  clock.advanceBy(2_000);
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { at: 1_010_000, isRetry: true, retryAttempt: 1 });

  // Second failure -> 30s backoff survives continuous walking
  assert.equal(scheduler.beginFlush('2026-12-27'), true);
  const r2 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.equal(r2.delayMs, 30_000);
  scheduler.endFlush('2026-12-27', false);
  for (let i = 0; i < 5; i += 1) {
    clock.advanceBy(5_000);
    scheduler.schedule('user-a', '2026-12-27');
  }
  assert.equal(events.length, 1);
  clock.advanceBy(5_000);
  assert.equal(events.length, 2);
  assert.deepEqual(events[1], { at: 1_040_000, isRetry: true, retryAttempt: 2 });

  // Third failure -> 60s backoff survives continuous walking
  assert.equal(scheduler.beginFlush('2026-12-27'), true);
  const r3 = scheduler.scheduleRetry('user-a', '2026-12-27', 'transient');
  assert.equal(r3.delayMs, 60_000);
  scheduler.endFlush('2026-12-27', false);
  for (let i = 0; i < 10; i += 1) {
    clock.advanceBy(5_000);
    scheduler.schedule('user-a', '2026-12-27');
  }
  assert.equal(events.length, 2);
  clock.advanceBy(10_000);
  assert.equal(events.length, 3);
  assert.deepEqual(events[2], { at: 1_100_000, isRetry: true, retryAttempt: 3 });
});

test('paused days stop repeated automatic writes after non-retryable or exhausted failures', () => {
  const clock = createFakeClock();
  let flushCount = 0;

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: () => {
      flushCount += 1;
    },
  });

  // Non-retryable categories immediately pause the dateKey
  for (const cat of [
    'permission_denied',
    'ownership_mismatch',
    'auth_unverified',
    'validation',
  ] as const) {
    const dk = `2026-12-27-${cat}`;
    assert.equal(scheduler.beginFlush(dk), true);
    scheduler.schedule('user-a', dk);
    const res = scheduler.scheduleRetry('user-a', dk, cat);
    assert.equal(res.scheduled, false);
    assert.equal(scheduler.isPaused(dk), true);
    scheduler.endFlush(dk, true);

    // Repeated new steps must not schedule any automatic flush
    for (let i = 0; i < 10; i += 1) {
      assert.equal(scheduler.schedule('user-a', dk), 0);
      clock.advanceBy(10_000);
    }
    assert.equal(scheduler.hasPendingDebounce(dk), false);
    assert.equal(scheduler.hasPendingRetry(dk), false);
  }

  // Exhausted transient retries (3/3) also pause the dateKey
  const exhaustedDk = '2026-12-28';
  assert.equal(scheduler.scheduleRetry('user-a', exhaustedDk, 'transient').scheduled, true);
  assert.equal(scheduler.scheduleRetry('user-a', exhaustedDk, 'transient').scheduled, true);
  assert.equal(scheduler.scheduleRetry('user-a', exhaustedDk, 'transient').scheduled, true);
  const r4 = scheduler.scheduleRetry('user-a', exhaustedDk, 'transient');
  assert.equal(r4.exhausted, true);
  assert.equal(scheduler.isPaused(exhaustedDk), true);
  flushCount = 0;
  for (let i = 0; i < 10; i += 1) {
    assert.equal(scheduler.schedule('user-a', exhaustedDk), 0);
    clock.advanceBy(15_000);
  }
  assert.equal(flushCount, 0);

  // Offline error must NOT permanently pause the dateKey
  const offlineDk = '2026-12-29';
  const offlineRes = scheduler.scheduleRetry('user-a', offlineDk, 'offline');
  assert.equal(offlineRes.scheduled, false);
  assert.equal(scheduler.isPaused(offlineDk), false);
});

test('manual resume clears pause/retry state and restores automatic debounced syncing after recovery', () => {
  const clock = createFakeClock();
  const flushes: { dk: string; isRetry: boolean }[] = [];

  const scheduler = new SnapshotSyncScheduler({
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onFlush: (_uid, dk, ctx) => {
      flushes.push({ dk, isRetry: ctx.isRetry });
    },
  });

  const dk = '2026-12-27';
  scheduler.scheduleRetry('user-a', dk, 'permission_denied');
  assert.equal(scheduler.isPaused(dk), true);
  scheduler.schedule('user-a', dk);
  clock.advanceBy(30_000);
  assert.equal(flushes.length, 0);

  // Simulate manual Retry Sync / reconnect calling resume() then succeeding
  scheduler.resume(dk);
  assert.equal(scheduler.isPaused(dk), false);
  assert.equal(scheduler.getRetryAttempt(dk), 0);
  scheduler.markSuccess(dk);

  // Future motion updates schedule normally again
  assert.equal(scheduler.schedule('user-a', dk), STEP_SYNC_DEBOUNCE_MS);
  clock.advanceBy(STEP_SYNC_DEBOUNCE_MS);
  assert.deepEqual(flushes, [{ dk, isRetry: false }]);
});

test('App.tsx guards paused keys, wires manual/reconnect recovery, and fixes paused banner copy', () => {
  const appSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/App.tsx'),
    'utf8'
  );

  // flushSnapshotToCloud passes `ok` to endFlush and skips paused keys unless allowPaused is set
  const flushStart = appSource.indexOf('const flushSnapshotToCloud = useCallback');
  const flushEnd = appSource.indexOf('const runSnapshotReplay = useCallback');
  assert.ok(flushStart > 0 && flushEnd > flushStart);
  const flushSection = appSource.slice(flushStart, flushEnd);
  assert.ok(flushSection.includes('options?: { allowPaused?: boolean }'));
  assert.ok(flushSection.includes('scheduler?.isPaused(dateKey)'));
  assert.ok(flushSection.includes('scheduler?.endFlush(dateKey, ok);'));
  assert.ok(flushSection.includes('{ isPaused: false }'));
  assert.ok(flushSection.includes('{ isPaused: true }'));
  assert.equal(
    flushSection.includes('scheduler?.endFlush(dateKey, true);'),
    false,
    'flushSnapshotToCloud must not force follow-up scheduling after failure'
  );

  // Both step-recording handlers respect paused keys before scheduling
  const stepStart = appSource.indexOf('const handleStepsRecorded = useCallback');
  const stepEnd = appSource.indexOf('const handleNativeDailyStepsSynced = useCallback');
  const nativeStart = stepEnd;
  const nativeEnd = appSource.indexOf('const {\n    metrics: sensorMetrics,');
  assert.ok(stepStart > 0 && stepEnd > stepStart && nativeEnd > nativeStart);
  const stepSection = appSource.slice(stepStart, stepEnd);
  const nativeSection = appSource.slice(nativeStart, nativeEnd);
  assert.ok(stepSection.includes('!snapshotPausedKeysRef.current.has(targetDateKey)'));
  assert.ok(stepSection.includes('stepSyncSchedulerRef.current?.isPaused(targetDateKey)'));
  assert.ok(nativeSection.includes('!snapshotPausedKeysRef.current.has(targetDateKey)'));
  assert.ok(nativeSection.includes('stepSyncSchedulerRef.current?.isPaused(targetDateKey)'));

  // Manual Retry Sync and offline->online reconnect resume paused keys
  assert.ok(appSource.includes('const reconnected = !wasOnlineRef.current && isOnline;'));
  assert.ok(appSource.includes('void runSnapshotReplay(user.uid, true, { resumePaused: reconnected });'));
  assert.ok(
    appSource.includes('const failedSnapshotKeys = await runSnapshotReplay(user.uid, true, {\n        resumePaused: true,\n      });')
  );

  // Paused error wording does not promise automatic retries
  const fmtStart = appSource.indexOf('function formatFriendlySyncError(');
  const fmtEnd = appSource.indexOf('function loadSavedAccounts(');
  assert.ok(fmtStart > 0 && fmtEnd > fmtStart);
  const fmtSection = appSource.slice(fmtStart, fmtEnd);
  assert.ok(
    fmtSection.includes(
      'Cloud sync was interrupted and automatic retries are paused. Your steps stay saved on this device. Tap Retry Sync to try again.'
    )
  );
  assert.ok(
    fmtSection.includes(
      'Cloud Firestore is temporarily unreachable from this network. Your changes stay saved on this device. Tap Retry Sync once connected.'
    )
  );
  assert.ok(
    fmtSection.includes(
      'Cloud sync was briefly interrupted while updating. Your steps stay saved on this device and will retry automatically.'
    )
  );
});
