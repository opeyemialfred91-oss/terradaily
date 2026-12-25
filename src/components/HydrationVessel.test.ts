import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  HYDRATION_VESSEL_PATHS,
  HydrationVessel,
  resolveHydrationVesselShape,
} from './HydrationVessel';

test('resolveHydrationVesselShape maps male, female, missing, non-binary, and invalid values safely', () => {
  assert.equal(resolveHydrationVesselShape(undefined), 'beaker');
  assert.equal(resolveHydrationVesselShape(null), 'beaker');
  assert.equal(resolveHydrationVesselShape(''), 'beaker');
  assert.equal(resolveHydrationVesselShape('   '), 'beaker');
  assert.equal(resolveHydrationVesselShape('male'), 'male');
  assert.equal(resolveHydrationVesselShape('  Male  '), 'male');
  assert.equal(resolveHydrationVesselShape('female'), 'female');
  assert.equal(resolveHydrationVesselShape('FEMALE'), 'female');
  assert.equal(resolveHydrationVesselShape('non-binary'), 'beaker');
  assert.equal(resolveHydrationVesselShape('other'), 'beaker');
  assert.equal(resolveHydrationVesselShape('unknown'), 'beaker');
});

test('HydrationVessel renders original beaker when no gender is provided or gender is invalid', () => {
  const emptyHtml = renderToStaticMarkup(
    createElement(HydrationVessel, { waterRatio: 0.5, waterPct: 50 })
  );
  const invalidHtml = renderToStaticMarkup(
    createElement(HydrationVessel, { waterRatio: 0.5, waterPct: 50, gender: 'non-binary' })
  );

  for (const html of [emptyHtml, invalidHtml]) {
    assert.match(html, /data-vessel-shape="beaker"/);
    assert.match(html, /rounded-b-\[22px\] rounded-t-\[10px\]/);
    assert.doesNotMatch(html, /<svg/);
    assert.match(html, /scaleY\(0\.5\)/);
    assert.match(html, /50%/);
    assert.match(html, /aria-valuenow="50"/);
  }
});

test('HydrationVessel renders minimal male humanoid silhouette for male gender', () => {
  const html = renderToStaticMarkup(
    createElement(HydrationVessel, { waterRatio: 0.6, waterPct: 60, gender: 'male' })
  );

  assert.match(html, /data-vessel-shape="male"/);
  assert.match(html, /<svg[^>]*viewBox="0 0 64 112"/);
  assert.ok(html.includes(HYDRATION_VESSEL_PATHS.male));
  assert.ok(!html.includes(HYDRATION_VESSEL_PATHS.female));
  assert.match(html, /scaleY\(0\.6\)/);
  assert.match(html, /<line[^>]*y1="40\.6"/); // crest line at 60% (97 - 94 * 0.6)
  assert.match(html, /60%/);
  assert.match(html, /aria-valuenow="60"/);
  assert.doesNotMatch(html, /linearGradient|radialGradient|filter=/);
});

test('HydrationVessel renders minimal female humanoid silhouette for female gender', () => {
  const html = renderToStaticMarkup(
    createElement(HydrationVessel, { waterRatio: 0, waterPct: 0, gender: 'female' })
  );

  assert.match(html, /data-vessel-shape="female"/);
  assert.match(html, /<svg[^>]*viewBox="0 0 64 112"/);
  assert.ok(html.includes(HYDRATION_VESSEL_PATHS.female));
  assert.ok(!html.includes(HYDRATION_VESSEL_PATHS.male));
  assert.match(html, /scaleY\(0\)/);
  assert.doesNotMatch(html, /y1="112"/); // no crest line when empty
  assert.match(html, /0%/);
  assert.match(html, /aria-valuenow="0"/);
  assert.doesNotMatch(html, /linearGradient|radialGradient|filter=/);
});

test('App.tsx wires existing wellnessProfile.sex directly to HomeHubView without creating a new gender setting', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSource, /<HomeHubView[\s\S]{0,600}profileGender=\{wellnessProfile\.sex\}/);
});
