import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearSyncDiagnostics,
  formatSyncDiagnosticsReport,
  getSyncDiagnostics,
  MAX_SYNC_DIAGNOSTIC_ENTRIES,
  recordSyncDiagnostic,
  subscribeSyncDiagnostics,
} from './syncDiagnostics';

test('records privacy-safe diagnostic entries newest-first and notifies subscribers', () => {
  clearSyncDiagnostics();
  const seenCounts: number[] = [];
  const unsubscribe = subscribeSyncDiagnostics((entries) => {
    seenCounts.push(entries.length);
  });

  try {
    recordSyncDiagnostic({
      source: 'FirestoreError',
      errorCode: 'permission-denied',
      errorCategory: 'permission_denied',
      errorMessage:
        'Denied for users/SecretUid1234567890AbCdEf email=user@example.com Bearer ya29.tok_secret friendEmailIndex/0123456789abcdef0123456789abcdef',
      operationType: 'get',
      operationStage: 'dailySnapshots:tx.get',
      path: 'users/SecretUid1234567890AbCdEf/dailySnapshots/2026-12-28',
      isOnline: true,
      emailVerified: true,
    });

    recordSyncDiagnostic({
      source: 'TerraDailySync',
      errorCode: 'aborted',
      errorCategory: 'transient',
      errorMessage: 'Transaction aborted due to contention',
      operationType: 'write',
      operationStage: 'dailySnapshots:tx.set',
      path: 'users/OtherUid9876543210XyZ123/dailySnapshots/2026-12-28',
      retryAttempt: 1,
      pendingStepCount: 1234,
      isOnline: true,
      dateKey: '2026-12-28',
    });

    const entries = getSyncDiagnostics();
    assert.equal(entries.length, 2);
    assert.equal(entries[0].source, 'TerraDailySync');
    assert.equal(entries[0].errorCode, 'aborted');
    assert.equal(entries[0].operationStage, 'dailySnapshots:tx.set');
    assert.equal(entries[0].path, 'users/<uid>/dailySnapshots/2026-12-28');
    assert.equal(entries[1].source, 'FirestoreError');
    assert.equal(entries[1].path, 'users/<uid>/dailySnapshots/2026-12-28');

    const serialized = JSON.stringify(entries);
    assert.equal(serialized.includes('SecretUid1234567890AbCdEf'), false);
    assert.equal(serialized.includes('OtherUid9876543210XyZ123'), false);
    assert.equal(serialized.includes('user@example.com'), false);
    assert.equal(serialized.includes('ya29.tok_secret'), false);
    assert.equal(serialized.includes('0123456789abcdef0123456789abcdef'), false);
    assert.ok(serialized.includes('friendEmailIndex/<hash>'));

    const report = formatSyncDiagnosticsReport(entries, {
      isOnline: true,
      isStandalonePwa: true,
      platformHint: 'iOS',
      exportedAt: '2026-12-28T17:00:00.000Z',
    });
    const parsed = JSON.parse(report) as {
      app: string;
      entryCount: number;
      environment: { platform: string; standalonePwa: boolean; isOnline: boolean };
    };
    assert.equal(parsed.app, 'Terra Daily');
    assert.equal(parsed.entryCount, 2);
    assert.deepEqual(parsed.environment, {
      platform: 'iOS',
      standalonePwa: true,
      isOnline: true,
    });
    assert.deepEqual(seenCounts, [1, 2]);
  } finally {
    unsubscribe();
    clearSyncDiagnostics();
  }
});

test('caps stored diagnostic entries to MAX_SYNC_DIAGNOSTIC_ENTRIES and clears cleanly', () => {
  clearSyncDiagnostics();
  for (let i = 0; i < MAX_SYNC_DIAGNOSTIC_ENTRIES + 10; i += 1) {
    recordSyncDiagnostic({
      source: 'TerraDailySync',
      errorCode: 'unavailable',
      errorCategory: 'transient',
      errorMessage: `Attempt ${i}`,
      operationType: 'write',
      operationStage: 'dailySnapshots:tx.set',
      path: 'users/<uid>/dailySnapshots/2026-12-28',
    });
  }
  const entries = getSyncDiagnostics();
  assert.equal(entries.length, MAX_SYNC_DIAGNOSTIC_ENTRIES);
  assert.equal(entries[0].errorMessage, `Attempt ${MAX_SYNC_DIAGNOSTIC_ENTRIES + 9}`);

  clearSyncDiagnostics();
  assert.equal(getSyncDiagnostics().length, 0);
});
