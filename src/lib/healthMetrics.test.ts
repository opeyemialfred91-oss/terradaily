import assert from 'node:assert/strict';
import test from 'node:test';
import {
  filterBannerEligibleRiskFlags,
  formatProactiveAlertSignature,
  pruneExpiredNotifications,
  reconcileProactiveHealthAlerts,
  SAGE_ANNOUNCEMENT_TTL_MS,
} from './healthMetrics';

const DEFICIT_FLAG =
  'Large energy deficit paired with heat or low hydration — refuel with food and water';
const WATER_FLAG = 'Your body needs more plain water this afternoon';
const HEAVY_FLAG = 'Much heavier meals than movement today';

test('auto-dismisses calorie deficit warning once user logs a meal and reaches surplus', () => {
  const prevSignature = formatProactiveAlertSignature('2026-12-26', [DEFICIT_FLAG]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature,
    currentFlags: [],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      {
        id: 'health_deficit_1',
        isProactiveHealthAlert: true,
        sourceFlags: [DEFICIT_FLAG],
        sourceDateKey: '2026-12-26',
      },
      {
        id: 'health_logged_1',
        isProactiveHealthAlert: false,
      },
    ],
  });

  assert.deepEqual(res.removeIds, ['health_deficit_1']);
  assert.equal(res.action, 'none');
  assert.equal(res.nextSignature, '');
});

test('partial improvement removes stale combined alert and silently refreshes visible banner without re-pinging', () => {
  const prevSignature = formatProactiveAlertSignature('2026-12-26', [
    DEFICIT_FLAG,
    WATER_FLAG,
  ]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature,
    currentFlags: [WATER_FLAG],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      {
        id: 'health_combo_1',
        isProactiveHealthAlert: true,
        sourceFlags: [DEFICIT_FLAG, WATER_FLAG],
        sourceDateKey: '2026-12-26',
      },
    ],
  });

  assert.deepEqual(res.removeIds, ['health_combo_1']);
  assert.equal(res.action, 'silent_refresh_if_visible');
  assert.equal(
    res.nextSignature,
    formatProactiveAlertSignature('2026-12-26', [WATER_FLAG])
  );
});

test('partial improvement does not bring back a banner the user already dismissed', () => {
  const prevSignature = formatProactiveAlertSignature('2026-12-26', [
    DEFICIT_FLAG,
    WATER_FLAG,
  ]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature,
    currentFlags: [WATER_FLAG],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      {
        id: 'health_logged_2',
        isProactiveHealthAlert: false,
      },
    ],
  });

  assert.deepEqual(res.removeIds, []);
  assert.equal(res.action, 'none');
});

test('new warning flag replaces old alert and notifies normally', () => {
  const prevSignature = formatProactiveAlertSignature('2026-12-26', [DEFICIT_FLAG]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature,
    currentFlags: [HEAVY_FLAG],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      {
        id: 'health_deficit_2',
        isProactiveHealthAlert: true,
        sourceFlags: [DEFICIT_FLAG],
        sourceDateKey: '2026-12-26',
      },
    ],
  });

  assert.deepEqual(res.removeIds, ['health_deficit_2']);
  assert.equal(res.action, 'notify');
  assert.equal(
    res.nextSignature,
    formatProactiveAlertSignature('2026-12-26', [HEAVY_FLAG])
  );
});

test('unchanged flags do not re-trigger or remove valid active alert', () => {
  const sig = formatProactiveAlertSignature('2026-12-26', [WATER_FLAG]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature: sig,
    currentFlags: [WATER_FLAG],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      {
        id: 'health_water_1',
        isProactiveHealthAlert: true,
        sourceFlags: [WATER_FLAG],
        sourceDateKey: '2026-12-26',
      },
    ],
  });

  assert.deepEqual(res.removeIds, []);
  assert.equal(res.action, 'none');
  assert.equal(res.nextSignature, sig);
});

test('date change clears previous day alert even when the flag text matches', () => {
  const prevSignature = formatProactiveAlertSignature('2026-12-25', [WATER_FLAG]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature,
    currentFlags: [WATER_FLAG],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      {
        id: 'health_yesterday',
        isProactiveHealthAlert: true,
        sourceFlags: [WATER_FLAG],
        sourceDateKey: '2026-12-25',
      },
    ],
  });

  assert.deepEqual(res.removeIds, ['health_yesterday']);
  assert.equal(res.action, 'notify');
  assert.equal(
    res.nextSignature,
    formatProactiveAlertSignature('2026-12-26', [WATER_FLAG])
  );
});

test('never removes non-proactive health confirmations', () => {
  const prevSignature = formatProactiveAlertSignature('2026-12-26', [DEFICIT_FLAG]);
  const res = reconcileProactiveHealthAlerts({
    prevSignature,
    currentFlags: [],
    currentDateKey: '2026-12-26',
    existingAlerts: [
      { id: 'meal_saved_confirm' },
      { id: 'new_day_notice', isProactiveHealthAlert: false },
    ],
  });

  assert.deepEqual(res.removeIds, []);
  assert.equal(res.action, 'none');
});

test('excludes meal, calorie, and hydration flags from the large notification banner while keeping urgent flags', () => {
  const heartFlag = 'Your heart seems to be beating faster than usual';
  const screenFlag = 'A lot of time spent on screens today';
  const filtered = filterBannerEligibleRiskFlags([
    HEAVY_FLAG,
    DEFICIT_FLAG,
    WATER_FLAG,
    'Very light food intake logged today',
    'Big energy gap — your body may need more nourishing food',
    'Sugary, caffeinated, or alcoholic drinks are lowering your effective hydration today',
    heartFlag,
    screenFlag,
  ]);

  assert.deepEqual(filtered, [heartFlag, screenFlag]);
});

test('prunes expired 5-minute Sage announcements while keeping active alarms and unexpired notices', () => {
  assert.equal(SAGE_ANNOUNCEMENT_TTL_MS, 5 * 60 * 1000);
  const startMs = 1_700_000_000_000;
  const items = [
    { id: 'sage_health_1', autoDismissAtMs: startMs + SAGE_ANNOUNCEMENT_TTL_MS },
    { id: 'sage_goal_2', autoDismissAtMs: startMs + SAGE_ANNOUNCEMENT_TTL_MS + 60_000 },
    { id: 'alarm_1' },
  ];

  const atFourMinutes = pruneExpiredNotifications(items, startMs + 4 * 60 * 1000);
  assert.deepEqual(
    atFourMinutes.map((i) => i.id),
    ['sage_health_1', 'sage_goal_2', 'alarm_1']
  );

  const atFiveMinutes = pruneExpiredNotifications(items, startMs + SAGE_ANNOUNCEMENT_TTL_MS);
  assert.deepEqual(
    atFiveMinutes.map((i) => i.id),
    ['sage_goal_2', 'alarm_1']
  );
});
