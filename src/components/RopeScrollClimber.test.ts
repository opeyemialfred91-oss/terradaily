import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  clampRopeProgress,
  computeRopeTrackBounds,
  detectRopeScrollDirection,
  isScrollableVerticalTarget,
  ROPE_CLIMBER_IMAGE_SRC,
  shouldShowRopeClimber,
} from './RopeScrollClimber';

test('clampRopeProgress safely clamps values to [0, 1]', () => {
  assert.equal(clampRopeProgress(0, 1000), 0);
  assert.equal(clampRopeProgress(500, 1000), 0.5);
  assert.equal(clampRopeProgress(1000, 1000), 1);
  assert.equal(clampRopeProgress(1500, 1000), 1);
  assert.equal(clampRopeProgress(-40, 1000), 0);
  assert.equal(clampRopeProgress(200, 0), 0);
  assert.equal(clampRopeProgress(Number.NaN, 500), 0);
  assert.equal(clampRopeProgress(100, Number.NaN), 0);
});

test('detectRopeScrollDirection identifies down/up and ignores sub-pixel jitter', () => {
  assert.equal(detectRopeScrollDirection(0, 12, 'idle'), 'down');
  assert.equal(detectRopeScrollDirection(120, 90, 'down'), 'up');
  assert.equal(detectRopeScrollDirection(100, 100.2, 'up'), 'up');
  assert.equal(detectRopeScrollDirection(100, 99.7, 'down'), 'down');
});

test('isScrollableVerticalTarget filters non-scrollable or hidden overflow elements', () => {
  assert.equal(isScrollableVerticalTarget(900, 400, 'auto'), true);
  assert.equal(isScrollableVerticalTarget(900, 400, 'scroll'), true);
  assert.equal(isScrollableVerticalTarget(900, 400, 'overlay'), true);
  assert.equal(isScrollableVerticalTarget(900, 400, 'hidden'), false);
  assert.equal(isScrollableVerticalTarget(900, 400, 'visible'), false);
  assert.equal(isScrollableVerticalTarget(420, 400, 'auto'), false);
});

test('shouldShowRopeClimber disables on maps tab, toggle off, or reduced motion, and allows onboarding override', () => {
  assert.equal(
    shouldShowRopeClimber({ enabled: true, isMapTab: false, prefersReducedMotion: false }),
    true
  );
  assert.equal(
    shouldShowRopeClimber({ enabled: false, isMapTab: false, prefersReducedMotion: false }),
    false
  );
  assert.equal(
    shouldShowRopeClimber({ enabled: true, isMapTab: true, prefersReducedMotion: false }),
    false
  );
  assert.equal(
    shouldShowRopeClimber({ enabled: true, isMapTab: false, prefersReducedMotion: true }),
    false
  );
  assert.equal(
    shouldShowRopeClimber({
      enabled: false,
      isMapTab: true,
      prefersReducedMotion: false,
      forceEnabled: true,
    }),
    true
  );
  assert.equal(
    shouldShowRopeClimber({
      enabled: false,
      isMapTab: false,
      prefersReducedMotion: true,
      forceEnabled: true,
    }),
    false
  );
});

test('computeRopeTrackBounds places climber cleanly for document and nested panels', () => {
  const desktopDoc = computeRopeTrackBounds(null, { width: 1440, height: 900 }, true);
  assert.equal(desktopDoc.climberWidth, 44);
  assert.equal(desktopDoc.top, 72);
  assert.ok(desktopDoc.trackX + desktopDoc.climberWidth <= 1440);
  assert.ok(desktopDoc.travel > 500);

  const mobileDoc = computeRopeTrackBounds(null, { width: 390, height: 844 }, true);
  assert.equal(mobileDoc.climberWidth, 36);
  assert.equal(mobileDoc.top, 64);
  assert.ok(mobileDoc.trackX + mobileDoc.climberWidth <= 390);
  assert.ok(mobileDoc.travel > 400);

  const sageChat = computeRopeTrackBounds(
    { top: 180, bottom: 720, left: 40, right: 640, height: 540 },
    { width: 1440, height: 900 },
    false
  );
  assert.equal(sageChat.climberWidth, 40);
  assert.equal(sageChat.top, 188);
  assert.ok(sageChat.trackX < 640);
  assert.ok(sageChat.trackX + sageChat.climberWidth <= 640);
  assert.ok(sageChat.height > 400);

  // Offscreen-top panel clamps cleanly inside viewport
  const clipped = computeRopeTrackBounds(
    { top: -80, bottom: 1200, left: 1000, right: 1600, height: 1280 },
    { width: 1280, height: 720 },
    false
  );
  assert.ok(clipped.top >= 12);
  assert.ok(clipped.top + clipped.height <= 720);
  assert.ok(clipped.trackX + clipped.climberWidth <= 1280);
});

test('RopeScrollClimber asset and non-blocking safety invariants hold', () => {
  const componentSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/RopeScrollClimber.tsx'),
    'utf8'
  );
  assert.ok(componentSrc.includes('pointer-events-none'));
  assert.ok(componentSrc.includes('aria-hidden="true"'));
  assert.ok(componentSrc.includes('createPortal'));
  assert.ok(componentSrc.includes('prefers-reduced-motion: reduce'));
  assert.equal(componentSrc.includes('localStorage'), false);

  const assetDiskPath = path.resolve(process.cwd(), `public${ROPE_CLIMBER_IMAGE_SRC}`);
  assert.equal(fs.existsSync(assetDiskPath), true, `Missing asset: ${assetDiskPath}`);

  const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('<RopeScrollClimber'));
  assert.ok(appSrc.includes("isMapTab={activeTab === 'maps'}"));
});
