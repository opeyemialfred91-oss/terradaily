import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OwnershipMismatchError,
  runWithSingleTokenRefreshRetry,
} from './firestoreRetryPolicy';

function permDenied(msg = 'Missing or insufficient permissions.'): Error & { code: string } {
  const err = new Error(msg) as Error & { code: string };
  err.code = 'permission-denied';
  return err;
}

test('refreshes expired Firebase token once and retries successfully', async () => {
  let attempts = 0;
  let refreshes = 0;
  let clearedCache = 0;

  const res = await runWithSingleTokenRefreshRetry({
    targetUid: 'user_a',
    getCurrentUserUid: () => 'user_a',
    operation: async () => {
      attempts += 1;
      if (attempts === 1) throw permDenied();
      return 'synced';
    },
    refreshToken: async () => {
      refreshes += 1;
      return true;
    },
    onClearRootCache: () => {
      clearedCache += 1;
    },
  });

  assert.equal(res.value, 'synced');
  assert.equal(res.retried, true);
  assert.equal(attempts, 2);
  assert.equal(refreshes, 1);
  assert.equal(clearedCache, 1);
});

test('does not loop on genuine Firestore permission-denied errors after one refresh', async () => {
  let attempts = 0;
  let refreshes = 0;

  await assert.rejects(
    () =>
      runWithSingleTokenRefreshRetry({
        targetUid: 'user_a',
        getCurrentUserUid: () => 'user_a',
        operation: async () => {
          attempts += 1;
          throw permDenied('Missing or insufficient permissions.');
        },
        refreshToken: async () => {
          refreshes += 1;
          return true;
        },
      }),
    /Missing or insufficient permissions/i
  );

  assert.equal(attempts, 2);
  assert.equal(refreshes, 1);
});

test('fails immediately on account ownership mismatch without refreshing token or retrying', async () => {
  let attempts = 0;
  let refreshes = 0;
  let clearedCache = 0;

  await assert.rejects(
    () =>
      runWithSingleTokenRefreshRetry({
        targetUid: 'user_a',
        getCurrentUserUid: () => 'user_b',
        operation: async () => {
          attempts += 1;
          return 'should-not-run';
        },
        refreshToken: async () => {
          refreshes += 1;
          return true;
        },
        onClearRootCache: () => {
          clearedCache += 1;
        },
      }),
    OwnershipMismatchError
  );

  assert.equal(attempts, 0);
  assert.equal(refreshes, 0);
  assert.equal(clearedCache, 0);
});

test('does not force token refresh on offline or transient Firestore errors', async () => {
  let attempts = 0;
  let refreshes = 0;

  await assert.rejects(
    () =>
      runWithSingleTokenRefreshRetry({
        targetUid: 'user_a',
        getCurrentUserUid: () => 'user_a',
        operation: async () => {
          attempts += 1;
          const err = new Error('Failed to get document because the client is offline.') as Error & { code: string };
          err.code = 'unavailable';
          throw err;
        },
        refreshToken: async () => {
          refreshes += 1;
          return true;
        },
      }),
    /client is offline/i
  );

  assert.equal(attempts, 1);
  assert.equal(refreshes, 0);
});

test('does not retry when token refresh returns false (unverified or failed refresh)', async () => {
  let attempts = 0;
  let refreshes = 0;

  await assert.rejects(
    () =>
      runWithSingleTokenRefreshRetry({
        targetUid: 'user_a',
        getCurrentUserUid: () => 'user_a',
        operation: async () => {
          attempts += 1;
          throw permDenied();
        },
        refreshToken: async () => {
          refreshes += 1;
          return false;
        },
      }),
    /Missing or insufficient permissions/i
  );

  assert.equal(attempts, 1);
  assert.equal(refreshes, 1);
});

test('rethrows non-permission validation errors without refreshing token', async () => {
  let refreshes = 0;

  await assert.rejects(
    () =>
      runWithSingleTokenRefreshRetry({
        targetUid: 'user_a',
        getCurrentUserUid: () => 'user_a',
        operation: async () => {
          const err = new Error('invalid-argument') as Error & { code: string };
          err.code = 'invalid-argument';
          throw err;
        },
        refreshToken: async () => {
          refreshes += 1;
          return true;
        },
      }),
    /invalid-argument/i
  );

  assert.equal(refreshes, 0);
});
