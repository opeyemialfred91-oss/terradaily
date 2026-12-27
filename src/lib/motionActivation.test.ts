import assert from 'node:assert/strict';
import test from 'node:test';
import {
  attachSingleDeviceMotionListener,
  resolveBrowserMotionPermissionState,
  shouldAutoStartWebMotion,
  shouldPromptBrowserMotionTap,
  shouldReactivateWebMotionOnResume,
  type MotionEventTargetLike,
} from './motionActivation';
import { GaitStepDetector } from './stepDetector';
import {
  createInitialStepFusionState,
  reconcileDailySteps,
  selectAuthoritativeNativeReading,
} from './stepFusion';

class FakeEventTarget implements MotionEventTargetLike {
  private listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();

  addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
    this.listeners.get(type)?.delete(listener);
  }

  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  dispatch(type: string, event: Event) {
    for (const listener of this.listeners.get(type) ?? []) {
      if (typeof listener === 'function') {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  }
}

function buildSyntheticWalkEvent(timestampMs: number, sampleIdx: number) {
  // 2 Hz sinusoidal vertical bounce (~120 spm) with steady orientation & gyro
  const phase = (sampleIdx * 20) / 1000 * 2 * Math.PI * 2;
  const accelZ = 9.81 + Math.sin(phase) * 2.4;
  return {
    type: 'devicemotion',
    accelerationIncludingGravity: { x: 0.15, y: 0.1, z: accelZ },
    acceleration: { x: 0.05, y: 0.04, z: Math.sin(phase) * 2.4 },
    rotationRate: { alpha: 8, beta: 14 * Math.sin(phase), gamma: 5 },
    timestampMs,
  };
}

test('iOS browser/PWA requires real in-session grant even when previously remembered', () => {
  assert.equal(
    resolveBrowserMotionPermissionState({
      dmSupported: true,
      requiresPermissionCall: true,
      grantedInSession: false,
    }),
    'prompt'
  );
  assert.equal(
    shouldAutoStartWebMotion({
      effectiveAutoStart: true,
      userPaused: false,
      accelerometerActive: false,
      permissionState: 'idle',
      dmSupported: true,
      requiresPermissionCall: true,
      grantedInSession: false,
    }),
    false
  );
  assert.equal(
    shouldPromptBrowserMotionTap({
      isNative: false,
      requiresPermissionCall: true,
      accelerometerActive: false,
      grantedInSession: false,
    }),
    true
  );

  // After genuine in-session grant via user gesture
  assert.equal(
    resolveBrowserMotionPermissionState({
      dmSupported: true,
      requiresPermissionCall: true,
      grantedInSession: true,
    }),
    'granted'
  );
  assert.equal(
    shouldAutoStartWebMotion({
      effectiveAutoStart: true,
      userPaused: false,
      accelerometerActive: false,
      permissionState: 'idle',
      dmSupported: true,
      requiresPermissionCall: true,
      grantedInSession: true,
    }),
    true
  );
  assert.equal(
    shouldPromptBrowserMotionTap({
      isNative: false,
      requiresPermissionCall: true,
      accelerometerActive: true,
      grantedInSession: true,
    }),
    false
  );
});

test('Android browser without requestPermission auto-starts motion immediately', () => {
  assert.equal(
    resolveBrowserMotionPermissionState({
      dmSupported: true,
      requiresPermissionCall: false,
      grantedInSession: false,
    }),
    'granted'
  );
  assert.equal(
    shouldAutoStartWebMotion({
      effectiveAutoStart: true,
      userPaused: false,
      accelerometerActive: false,
      permissionState: 'idle',
      dmSupported: true,
      requiresPermissionCall: false,
      grantedInSession: false,
    }),
    true
  );
  assert.equal(
    shouldPromptBrowserMotionTap({
      isNative: false,
      requiresPermissionCall: false,
      accelerometerActive: false,
      grantedInSession: false,
    }),
    false
  );
});

test('attaches a single devicemotion listener, delivers samples to GaitStepDetector, and cleans up idempotently', () => {
  const target = new FakeEventTarget();
  const detector = new GaitStepDetector();
  let totalSteps = 0;
  let receivedSamples = 0;

  const detach = attachSingleDeviceMotionListener(target, (ev) => {
    const sample = ev as unknown as ReturnType<typeof buildSyntheticWalkEvent>;
    receivedSamples += 1;
    const out = detector.process({
      withGravity: sample.accelerationIncludingGravity,
      linear: sample.acceleration,
      rotationRate: sample.rotationRate,
      timestampMs: sample.timestampMs,
    });
    totalSteps += out.stepsAdded;
  });

  assert.equal(target.count('devicemotion'), 1);

  for (let i = 0; i < 200; i += 1) {
    target.dispatch(
      'devicemotion',
      buildSyntheticWalkEvent(i * 20, i) as unknown as Event
    );
  }
  assert.equal(receivedSamples, 200);
  assert.ok(totalSteps >= 4, `expected walking samples to register steps, got ${totalSteps}`);

  // Idempotent detach prevents stale listener calls
  detach();
  detach();
  assert.equal(target.count('devicemotion'), 0);

  const stepsBeforeExtra = totalSteps;
  target.dispatch(
    'devicemotion',
    buildSyntheticWalkEvent(5000, 250) as unknown as Event
  );
  assert.equal(receivedSamples, 200);
  assert.equal(totalSteps, stepsBeforeExtra);
});

test('re-attaching after cleanup prevents duplicate listeners and duplicate step events', () => {
  const target = new FakeEventTarget();
  let calls = 0;

  let detach = attachSingleDeviceMotionListener(target, () => {
    calls += 1;
  });
  // Simulate effect teardown + re-mount on motionActivationNonce bump
  detach();
  detach = attachSingleDeviceMotionListener(target, () => {
    calls += 1;
  });

  assert.equal(target.count('devicemotion'), 1);
  target.dispatch('devicemotion', { type: 'devicemotion' } as Event);
  assert.equal(calls, 1);
  detach();
  assert.equal(target.count('devicemotion'), 0);
});

test('resume recovery reactivates web/PWA motion after backgrounding or stalled samples', () => {
  assert.equal(
    shouldReactivateWebMotionOnResume({
      accelerometerActive: true,
      isNative: false,
      userPaused: false,
      wasHidden: true,
      lastValidSampleMs: 1000,
      nowMs: 1500,
    }),
    true
  );
  assert.equal(
    shouldReactivateWebMotionOnResume({
      accelerometerActive: true,
      isNative: false,
      userPaused: false,
      wasHidden: false,
      lastValidSampleMs: 1000,
      nowMs: 6000,
    }),
    true
  );
  assert.equal(
    shouldReactivateWebMotionOnResume({
      accelerometerActive: true,
      isNative: false,
      userPaused: false,
      wasHidden: false,
      lastValidSampleMs: 5000,
      nowMs: 6000,
    }),
    false
  );
  assert.equal(
    shouldReactivateWebMotionOnResume({
      accelerometerActive: true,
      isNative: false,
      userPaused: true,
      wasHidden: true,
      lastValidSampleMs: 0,
      nowMs: 6000,
    }),
    false
  );
  assert.equal(
    shouldReactivateWebMotionOnResume({
      accelerometerActive: true,
      isNative: true,
      userPaused: false,
      wasHidden: true,
      lastValidSampleMs: 0,
      nowMs: 6000,
    }),
    false
  );
});

test('native pedometer priority suppresses duplicate gait steps and falls back when native is unavailable', () => {
  const authoritative = selectAuthoritativeNativeReading({
    platform: 'ios',
    pedometer: {
      supported: true,
      permissionState: 'granted',
      authoritative: true,
      steps: 4200,
      source: 'cmpedometer',
    },
    healthStore: {
      supported: true,
      permissionState: 'granted',
      authoritative: true,
      steps: 4350,
      source: 'healthkit',
    },
  });
  assert.equal(authoritative.authoritative, true);
  assert.equal(authoritative.source, 'healthkit');
  assert.equal(authoritative.steps, 4350);

  const afterNative = reconcileDailySteps({
    currentSteps: 1000,
    currentHourlySteps: new Array(24).fill(0),
    currentHour: 10,
    state: createInitialStepFusionState('2026-12-27'),
    incoming: {
      dateKey: '2026-12-27',
      source: 'healthkit',
      steps: 4350,
      authoritative: true,
      nowMs: 1_000,
      capturedAtMs: 1_000,
    },
  });
  assert.equal(afterNative.accepted, true);
  assert.equal(afterNative.nextSteps, 4350);

  // Adaptive gait delta arriving while HealthKit is authoritative must not double-count
  const gaitWhileNative = reconcileDailySteps({
    currentSteps: afterNative.nextSteps,
    currentHourlySteps: afterNative.nextHourlySteps,
    currentHour: 10,
    state: afterNative.nextState,
    incoming: {
      dateKey: '2026-12-27',
      source: 'adaptive_gait',
      delta: 12,
      authoritative: false,
      nowMs: 2_000,
    },
  });
  assert.equal(gaitWhileNative.accepted, false);
  assert.equal(gaitWhileNative.nextSteps, 4350);

  // When native sources are unavailable, gait fallback counts cleanly
  const gaitFallback = reconcileDailySteps({
    currentSteps: 50,
    currentHourlySteps: new Array(24).fill(0),
    currentHour: 10,
    state: createInitialStepFusionState('2026-12-27'),
    incoming: {
      dateKey: '2026-12-27',
      source: 'adaptive_gait',
      delta: 8,
      authoritative: false,
      nowMs: 3_000,
    },
  });
  assert.equal(gaitFallback.accepted, true);
  assert.equal(gaitFallback.nextSteps, 58);
});
