import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  HYDRATION_VESSEL_PATHS,
  HydrationVessel,
  resolveHydrationFluidColors,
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
    assert.match(html, /data-hydration-tint="water"/);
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

test('resolveHydrationFluidColors distinguishes pure water, alcohol gold, sugar red, caffeine brown, and water dilution', () => {
  const pureWater = resolveHydrationFluidColors({
    totalFluidMl: 1500,
    alcoholGrams: 0,
    sugarGrams: 0,
    caffeineMg: 0,
  });
  assert.equal(pureWater.isTinted, false);
  assert.equal(pureWater.tintKind, 'water');
  assert.equal(pureWater.fillRgba, null);

  const alcoholOnly = resolveHydrationFluidColors({
    totalFluidMl: 350,
    alcoholGrams: 18,
    sugarGrams: 0,
    caffeineMg: 0,
  });
  assert.equal(alcoholOnly.isTinted, true);
  assert.equal(alcoholOnly.tintKind, 'alcohol');
  assert.match(alcoholOnly.fillRgba ?? '', /rgba\(218, 165, 32,/);

  const sugarOnly = resolveHydrationFluidColors({
    totalFluidMl: 350,
    alcoholGrams: 0,
    sugarGrams: 38,
    caffeineMg: 0,
  });
  assert.equal(sugarOnly.isTinted, true);
  assert.equal(sugarOnly.tintKind, 'sugar');
  assert.match(sugarOnly.fillRgba ?? '', /rgba\(214, 69, 69,/);

  const caffeineOnly = resolveHydrationFluidColors({
    totalFluidMl: 250,
    alcoholGrams: 0,
    sugarGrams: 0,
    caffeineMg: 120,
  });
  assert.equal(caffeineOnly.isTinted, true);
  assert.equal(caffeineOnly.tintKind, 'caffeine');
  assert.match(caffeineOnly.fillRgba ?? '', /rgba\(148, 92, 56,/);

  const dilutedCaffeine = resolveHydrationFluidColors({
    totalFluidMl: 2250, // +2L plain water added
    alcoholGrams: 0,
    sugarGrams: 0,
    caffeineMg: 120,
  });
  assert.equal(dilutedCaffeine.isTinted, true);
  assert.ok(dilutedCaffeine.tintStrength < caffeineOnly.tintStrength);

  const mixedDrinks = resolveHydrationFluidColors({
    totalFluidMl: 600,
    alcoholGrams: 14,
    sugarGrams: 30,
    caffeineMg: 95,
  });
  assert.equal(mixedDrinks.tintKind, 'mixed');
});

test('resolveHydrationFluidColors factors medical record filtration rate & glycemic sensitivity without tinting pure water', () => {
  const baseline = resolveHydrationFluidColors({
    totalFluidMl: 1200,
    alcoholGrams: 14,
    sugarGrams: 20,
    caffeineMg: 90,
  });

  const reducedFiltration = resolveHydrationFluidColors({
    totalFluidMl: 1200,
    alcoholGrams: 14,
    sugarGrams: 20,
    caffeineMg: 90,
    medicalRecord: {
      recordId: 'primary',
      ownerId: 'user_1',
      egfrMlMin: 40,
      kidneyStage: 'ckd_stage_3b',
      liverStatus: 'mild_impairment',
      glycemicStatus: 'diabetes',
      hba1cPct: 7.5,
      fluidRestrictionMl: 0,
      heartConditionFluidCaution: false,
      conditionsSummary: '',
      medicationsSummary: '',
      clinicalNotes: '',
      lastLabDate: '',
    },
  });

  assert.ok(reducedFiltration.tintStrength > baseline.tintStrength);
  assert.match(reducedFiltration.tintLabel, /adjusted for eGFR 40/i);

  const waterWithMedicalRecord = resolveHydrationFluidColors({
    totalFluidMl: 1200,
    alcoholGrams: 0,
    sugarGrams: 0,
    caffeineMg: 0,
    medicalRecord: {
      recordId: 'primary',
      ownerId: 'user_1',
      egfrMlMin: 40,
      kidneyStage: 'ckd_stage_3b',
      liverStatus: 'mild_impairment',
      glycemicStatus: 'diabetes',
      hba1cPct: 7.5,
      fluidRestrictionMl: 0,
      heartConditionFluidCaution: false,
      conditionsSummary: '',
      medicationsSummary: '',
      clinicalNotes: '',
      lastLabDate: '',
    },
  });
  assert.equal(waterWithMedicalRecord.isTinted, false);
  assert.equal(waterWithMedicalRecord.tintKind, 'water');
});

test('HydrationVessel renders dynamic tint fill on silhouette without gradients', () => {
  const html = renderToStaticMarkup(
    createElement(HydrationVessel, {
      waterRatio: 0.4,
      waterPct: 40,
      gender: 'male',
      fluidComposition: {
        totalFluidMl: 350,
        alcoholGrams: 0,
        sugarGrams: 38,
        caffeineMg: 0,
      },
    })
  );

  assert.match(html, /data-hydration-tint="sugar"/);
  assert.match(html, /fill:rgba\(214, 69, 69, 0\.72\)/);
  assert.doesNotMatch(html, /linearGradient|radialGradient|filter=/);
});

test('App.tsx wires existing wellnessProfile.sex directly to HomeHubView without creating a new gender setting', () => {
  const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(appSource, /<HomeHubView[\s\S]{0,1400}profileGender=\{wellnessProfile\.sex\}/);
});
