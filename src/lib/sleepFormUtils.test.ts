import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildSleepLogDraft,
  createDraftFromSleepLog,
  formatSleepMinutes,
  getSleepDurationSourceLabel,
  getSleepSourceLabel,
  SleepFormDraft,
} from './sleepFormUtils';
import type { SleepLog } from '../types/telemetry';

function makeBaseDraft(overrides: Partial<SleepFormDraft> = {}): SleepFormDraft {
  return {
    dateKey: '2026-12-21',
    bedtimeHHMM: '23:30',
    wakeTimeHHMM: '06:45',
    durationMode: 'estimate',
    manualHours: '7',
    manualMinutes: '0',
    isNap: false,
    qualityRating: 4,
    awakeningsCount: '1',
    notes: 'Slept well',
    ...overrides,
  };
}

test('formatSleepMinutes formats durations cleanly and rejects invalid inputs', () => {
  assert.equal(formatSleepMinutes(0), '0m');
  assert.equal(formatSleepMinutes(45), '45m');
  assert.equal(formatSleepMinutes(420), '7h');
  assert.equal(formatSleepMinutes(435), '7h 15m');
  assert.equal(formatSleepMinutes(-10), '—');
  assert.equal(formatSleepMinutes(Number.NaN), '—');
});

test('source and durationSource labels remain honest and distinct', () => {
  assert.equal(getSleepSourceLabel('manual'), 'Manual');
  assert.equal(getSleepSourceLabel('health_connect'), 'Health Connect');
  assert.equal(getSleepSourceLabel('healthkit'), 'HealthKit');
  assert.equal(getSleepSourceLabel('apple_health_import'), 'Apple Health');

  assert.equal(
    getSleepDurationSourceLabel('estimated_from_bed_wake'),
    'Estimated from bed/wake'
  );
  assert.equal(getSleepDurationSourceLabel('user_reported'), 'User reported');
  assert.equal(
    getSleepDurationSourceLabel('wearable_measured'),
    'Wearable measured'
  );
  assert.equal(
    getSleepDurationSourceLabel('imported_measured'),
    'Imported measured'
  );
});

test('buildSleepLogDraft handles overnight midnight crossing and honest estimation', () => {
  const res = buildSleepLogDraft({
    draft: makeBaseDraft(),
    sleepId: 'slp_test_overnight',
    ownerId: 'uid_1',
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.record.timeInBedMinutes, 435);
  assert.equal(res.record.source, 'manual');
  assert.equal(res.record.durationSource, 'estimated_from_bed_wake');
  assert.ok(res.record.durationMinutes > 0 && res.record.durationMinutes <= 435);
  assert.equal(res.record.qualityRating, 4);
  assert.equal(res.record.awakeningsCount, 1);
  assert.equal(res.record.notes, 'Slept well');
});

test('buildSleepLogDraft supports user-reported manual duration for naps and overnight', () => {
  const res = buildSleepLogDraft({
    draft: makeBaseDraft({
      bedtimeHHMM: '13:30',
      wakeTimeHHMM: '14:20',
      durationMode: 'manual',
      manualHours: '0',
      manualMinutes: '40',
      isNap: true,
      qualityRating: null,
      awakeningsCount: '',
      notes: '   ',
    }),
    sleepId: 'slp_test_nap',
    ownerId: 'uid_1',
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.record.timeInBedMinutes, 50);
  assert.equal(res.record.durationMinutes, 40);
  assert.equal(res.record.durationSource, 'user_reported');
  assert.equal(res.record.source, 'manual');
  assert.equal(res.record.isNap, true);
  assert.equal(res.record.qualityRating, undefined);
  assert.equal(res.record.awakeningsCount, undefined);
  assert.equal(res.record.notes, undefined);
});

test('buildSleepLogDraft rejects invalid intervals, durations, quality, awakenings, and notes', () => {
  // Equal bed/wake time
  const sameTime = buildSleepLogDraft({
    draft: makeBaseDraft({ bedtimeHHMM: '07:00', wakeTimeHHMM: '07:00' }),
    sleepId: 'slp_bad_1',
    ownerId: 'uid_1',
  });
  assert.equal(sameTime.ok, false);

  // Manual duration exceeding time in bed
  const tooLong = buildSleepLogDraft({
    draft: makeBaseDraft({
      bedtimeHHMM: '23:30',
      wakeTimeHHMM: '06:30',
      durationMode: 'manual',
      manualHours: '8',
      manualMinutes: '0',
    }),
    sleepId: 'slp_bad_2',
    ownerId: 'uid_1',
  });
  assert.equal(tooLong.ok, false);

  // Invalid manual duration (0m)
  const zeroMin = buildSleepLogDraft({
    draft: makeBaseDraft({
      durationMode: 'manual',
      manualHours: '0',
      manualMinutes: '0',
    }),
    sleepId: 'slp_bad_3',
    ownerId: 'uid_1',
  });
  assert.equal(zeroMin.ok, false);

  // Out-of-range quality rating
  const badQuality = buildSleepLogDraft({
    draft: makeBaseDraft({ qualityRating: 6 }),
    sleepId: 'slp_bad_4',
    ownerId: 'uid_1',
  });
  assert.equal(badQuality.ok, false);

  // Invalid awakenings
  const badAwakenings = buildSleepLogDraft({
    draft: makeBaseDraft({ awakeningsCount: '99' }),
    sleepId: 'slp_bad_5',
    ownerId: 'uid_1',
  });
  assert.equal(badAwakenings.ok, false);

  // Overlong notes
  const badNotes = buildSleepLogDraft({
    draft: makeBaseDraft({ notes: 'x'.repeat(241) }),
    sleepId: 'slp_bad_6',
    ownerId: 'uid_1',
  });
  assert.equal(badNotes.ok, false);
});

test('createDraftFromSleepLog and buildSleepLogDraft preserve wearable provenance and stages', () => {
  const wearable: SleepLog = {
    sleepId: 'slp_wearable_1',
    ownerId: 'uid_1',
    dateKey: '2026-12-20',
    bedtimeHHMM: '22:45',
    wakeTimeHHMM: '06:30',
    durationMinutes: 430,
    timeInBedMinutes: 465,
    durationSource: 'wearable_measured',
    source: 'healthkit',
    isNap: false,
    qualityRating: 5,
    awakeningsCount: 2,
    notes: 'Apple Watch import',
    stages: {
      deepMin: 90,
      remMin: 110,
      lightMin: 230,
      awakeMin: 35,
    },
  };

  const draft = createDraftFromSleepLog(wearable);
  assert.equal(draft.durationMode, 'manual');
  assert.equal(draft.manualHours, '7');
  assert.equal(draft.manualMinutes, '10');
  assert.equal(draft.source, 'healthkit');
  assert.equal(draft.existingDurationSource, 'wearable_measured');

  // Round-trip keeping duration unchanged preserves wearable provenance and stages
  const rebuilt = buildSleepLogDraft({
    draft: { ...draft, notes: 'Updated note' },
    sleepId: wearable.sleepId,
    ownerId: wearable.ownerId,
  });
  assert.equal(rebuilt.ok, true);
  if (rebuilt.ok) {
    assert.equal(rebuilt.record.source, 'healthkit');
    assert.equal(rebuilt.record.durationSource, 'wearable_measured');
    assert.deepEqual(rebuilt.record.stages, wearable.stages);
    assert.equal(rebuilt.record.notes, 'Updated note');
  }

  // Manually changing duration on a wearable record is blocked honestly instead of
  // falsely keeping wearable_measured or sending an illegal (healthkit, user_reported) pair
  const editedDuration = buildSleepLogDraft({
    draft: { ...draft, manualHours: '7', manualMinutes: '20' },
    sleepId: wearable.sleepId,
    ownerId: wearable.ownerId,
  });
  assert.equal(editedDuration.ok, false);
  if (!editedDuration.ok) {
    assert.ok(editedDuration.error.includes('user-reported'));
  }

  // Shrinking interval below wearable stages is rejected
  const shrunk = buildSleepLogDraft({
    draft: {
      ...draft,
      bedtimeHHMM: '04:00',
      wakeTimeHHMM: '06:30',
      manualHours: '2',
      manualMinutes: '30',
    },
    sleepId: wearable.sleepId,
    ownerId: wearable.ownerId,
  });
  assert.equal(shrunk.ok, false);
});

test('Checkpoint 4 wiring checks across App, HealthSensorsView, and SleepTrackingCard', () => {
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const viewSrc = fs.readFileSync(
    path.resolve('src/components/HealthSensorsView.tsx'),
    'utf8'
  );
  const cardSrc = fs.readFileSync(
    path.resolve('src/components/SleepTrackingCard.tsx'),
    'utf8'
  );

  // App wires full sleep CRUD handlers and passes them down
  for (const token of [
    'handleAddSleepLog',
    'handleUpdateSleepLog',
    'handleDeleteSleepLog',
    'handleRetrySleepLogSync',
    'syncSleepEditWithHonestStatus',
    'sleepEditSeqRef',
    'syncSleepLogToCloud',
    'deleteSleepLogFromCloud',
    'sleepLogs={sleepLogs}',
    'sleepSyncStates={sleepSyncStates}',
  ]) {
    assert.ok(appSrc.includes(token), `Missing ${token} in src/App.tsx`);
  }

  // HealthSensorsView mounts the Sleep tool space & card cleanly using durationMinutes
  for (const token of [
    "'sleep'",
    '<SleepTrackingCard',
    'l.durationMinutes',
  ]) {
    assert.ok(
      viewSrc.includes(token),
      `Missing ${token} in src/components/HealthSensorsView.tsx`
    );
  }
  assert.ok(
    !viewSrc.includes('l.durationMin\n') && !viewSrc.includes('l.durationMin)'),
    'HealthSensorsView must not reference deprecated durationMin property'
  );

  // SleepTrackingCard avoids forbidden browser dialogs and creates no new localStorage keys
  assert.ok(!cardSrc.includes('window.confirm'));
  assert.ok(!cardSrc.includes('window.alert'));
  assert.ok(!cardSrc.includes('localStorage'));
});

test('Phase 2 hardening regression checks: guest reload, pending init, manual sync, delete feedback, and trend wording', () => {
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const cardSrc = fs.readFileSync(
    path.resolve('src/components/SleepTrackingCard.tsx'),
    'utf8'
  );

  // 1. Guest reload only clears local telemetry when transitioning away from an authenticated user
  assert.ok(appSrc.includes('lastAuthUidRef'));
  assert.ok(appSrc.includes('hadAuthenticatedOwner'));
  assert.ok(
    appSrc.includes('if (hadAuthenticatedOwner) {'),
    'onAuthStateChanged(!nextUser) must guard clearLocalTelemetryOnSignOut with hadAuthenticatedOwner'
  );

  // 2. sleepSyncStates initializes pending records immediately from stage12SyncMeta.pendingSleepLogIds
  assert.ok(
    appSrc.includes('for (const id of stage12SyncMeta.pendingSleepLogIds)'),
    'sleepSyncStates initializer must seed pending entries from stage12SyncMeta.pendingSleepLogIds'
  );
  assert.ok(
    appSrc.includes('if (mergedMeta.pendingSleepLogIds.length > 0)'),
    'Post-merge hydration must populate pending sleep sync badges'
  );

  // 3. handleManualSync prevents concurrency, reads latestStateRef, and excludes replay failures
  assert.ok(appSrc.includes('manualSyncInFlightRef'));
  assert.ok(appSrc.includes('const latest = latestStateRef.current;'));
  assert.ok(appSrc.includes('failedSleepIds'));
  assert.ok(appSrc.includes('failedCalorieIds'));
  assert.ok(appSrc.includes('skippedPendingSleepIds'));

  // 4. Truthful async deletion feedback (never unconditionally says "Sleep record deleted.")
  assert.ok(appSrc.includes("status: 'deleted_cloud'"));
  assert.ok(appSrc.includes("status: 'pending'"));
  assert.ok(appSrc.includes("status: 'failed'"));
  assert.ok(
    !cardSrc.includes("setFeedbackNotice('Sleep record deleted.')"),
    'SleepTrackingCard must not claim unconditional deletion success'
  );
  assert.ok(cardSrc.includes('confirming cloud deletion'));
  assert.ok(cardSrc.includes('Cloud deletion is pending reconnection'));

  // 6. Accurate trend wording for up to 7 recent recorded overnight sessions
  assert.ok(cardSrc.includes('recent overnight session'));
  assert.ok(cardSrc.includes('Up to 7 latest logged'));
});

test('All registered HealthToolSpace tools have direct entry points on the Health landing directory', () => {
  const viewSrc = fs.readFileSync(
    path.resolve('src/components/HealthSensorsView.tsx'),
    'utf8'
  );
  const directoryStart = viewSrc.indexOf('aria-label="Health & Body spaces"');
  assert.ok(directoryStart !== -1, 'Health landing directory section must exist');
  const landingDirectory = viewSrc.slice(directoryStart);

  for (const id of ['calories', 'hydration', 'sleep'] as const) {
    assert.ok(
      landingDirectory.includes(`openSpace('${id}')`),
      `Health landing Daily Logging directory must include openSpace('${id}')`
    );
  }
  for (const id of ['medical', 'body', 'sensors'] as const) {
    assert.ok(
      landingDirectory.includes(`id: '${id}' as HealthToolSpace`),
      `Health landing More Health Tools directory must include '${id}'`
    );
  }
  assert.ok(
    landingDirectory.includes('Sleep'),
    'Health landing directory must render a visible Sleep entry'
  );
});


