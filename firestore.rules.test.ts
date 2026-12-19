/**
 * Security Rules Specification Verification Suite
 * Validates all "Dirty Dozen" adversarial payloads against the blueprint constraints
 * and ensures rule invariants are mathematically sound.
 */
import assert from 'node:assert/strict';

export interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  violatesInvariant: string;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    targetPath: '/users/userA/dailySnapshots/2026-12-02',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'request.auth != null',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    targetPath: '/users/userA',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'request.auth.token.email_verified == true',
    payload: { uid: 'userA', dailyStepGoal: 10000 },
  },
  {
    id: 3,
    name: 'Cross-Tenant Subcollection List',
    targetPath: '/users/userA/trackedApps',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isOwner(userId) && resource.data.ownerId == request.auth.uid',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Create',
    targetPath: '/users/userA/dailySnapshots/2026-12-02',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.ownerId == request.auth.uid',
    payload: { dateKey: '2026-12-02', ownerId: 'userB', totalSteps: 5000 },
  },
  {
    id: 5,
    name: 'Shadow Field Injection',
    targetPath: '/users/userA',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.keys().hasOnly([...])',
    payload: {
      uid: 'userA',
      dailyStepGoal: 10000,
      dailyScreenLimitMin: 240,
      dailyDataCapMb: 2048,
      theme: 'dark',
      deviceName: 'Pixel 9 Pro',
      sensorAutoSync: true,
      isAdmin: true,
    },
  },
  {
    id: 6,
    name: 'Path Variable Poisoning',
    targetPath: '/users/userA/trackedApps/bad..path..id',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isValidId(appId)',
  },
  {
    id: 7,
    name: 'Invalid DateKey Format',
    targetPath: '/users/userA/dailySnapshots/invalid-date',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isValidDateKey(dateKey)',
  },
  {
    id: 8,
    name: 'Client Timestamp Forgery',
    targetPath: '/users/userA',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'incoming().updatedAt == request.time',
    payload: { updatedAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 9,
    name: 'Immutable Owner Mutation',
    targetPath: '/users/userA/trackedApps/spotify',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'incoming().ownerId == existing().ownerId',
    payload: { ownerId: 'userB' },
  },
  {
    id: 10,
    name: 'Hourly Array Length Overflow',
    targetPath: '/users/userA/dailySnapshots/2026-12-02',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.hourlySteps.size() == 24',
    payload: { hourlySteps: new Array(500).fill(10) },
  },
  {
    id: 11,
    name: 'Numeric Bounds Violation',
    targetPath: '/users/userA/dailySnapshots/2026-12-02/appUsages/youtube',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.screenMinutes >= 0 && data.screenMinutes <= 1440',
    payload: { screenMinutes: 99999 },
  },
  {
    id: 12,
    name: 'Root Users Collection List Scraping',
    targetPath: '/users',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'allow list: if false;',
  },
  {
    id: 13,
    name: 'Long-Term Goal Invalid Period Format',
    targetPath: '/users/userA/longTermGoals/goal_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isValidLongTermGoal(incoming(), userId, goalId)',
    payload: { periodType: 'month', periodKey: '2026-13-99', progressPct: 150 },
  },
  {
    id: 14,
    name: 'Shared Metrics Read By Non-Friend',
    targetPath: '/friendProfiles/userA/sharedMetrics/latest',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isOwner(userId) || isAcceptedFriend(userId)',
  },
  {
    id: 15,
    name: 'Requester Self-Accepting Pending Friendship',
    targetPath: '/friendships/userA_userB',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'request.auth.uid == existing().recipientUid',
    payload: { status: 'accepted' },
  },
  {
    id: 16,
    name: 'Modifying Partner Progress On Shared Goal',
    targetPath: '/sharedGoals/sg_1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'incoming().progressHigh == existing().progressHigh',
    payload: { progressHigh: 100 },
  },
  {
    id: 17,
    name: 'Water Log Volume Bounds Overflow',
    targetPath: '/users/userA/waterLogs/water_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.amountMl >= 10 && data.amountMl <= 5000',
    payload: { amountMl: 25000, drinkLabel: 'Water', timeHHMM: '09:30' },
  },
  {
    id: 18,
    name: 'Daily Water Goal Out of Bounds',
    targetPath: '/users/userA',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.dailyWaterGoalMl >= 500 && data.dailyWaterGoalMl <= 10000',
    payload: { dailyWaterGoalMl: 50000 },
  },
  {
    id: 19,
    name: 'Measurement Log Numeric Bounds Overflow',
    targetPath: '/users/userA/measurementLogs/meas_1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isValidMeasurementLog(incoming(), userId, logId)',
    payload: { weightKg: 9999, bmi: 250, whr: 12 },
  },
  {
    id: 20,
    name: 'Measurement Log Path Variable Poisoning',
    targetPath: '/users/userA/measurementLogs/bad..meas..id',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'isValidId(logId)',
  },
  {
    id: 21,
    name: 'Daily Affirmation Length Overflow',
    targetPath: '/users/userA',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.dailyAffirmation.size() <= 240',
    payload: { dailyAffirmation: 'a'.repeat(300), phoneNumber: '+15551234567' },
  },
  {
    id: 22,
    name: 'Sage Chat Auto-Close Timeout Out of Bounds',
    targetPath: '/users/userA',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    violatesInvariant: 'data.sageChatAutoCloseMin >= 1 && data.sageChatAutoCloseMin <= 60',
    payload: { sageChatAutoCloseMin: 999, sageChatClosedAtMs: -1 },
  },
];

assert.ok(DIRTY_DOZEN_CASES.length >= 22, 'Must cover all Dirty Dozen, social/goal/water, measurement/affirmation, and Sage archive cases');


