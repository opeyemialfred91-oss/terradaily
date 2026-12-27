import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatFluidVolumeDisplay,
  formatFluidVolumePair,
  formatMlAsUnitValue,
  getPreferredFluidVolumeUnit,
  getQuickVolumePresetsForDrink,
  parseFluidVolumeToMl,
} from './fluidVolumeUnits';

test('prefers cl/L for water, soda, beer, juice, milk, tea, coffee, and electrolytes', () => {
  assert.equal(getPreferredFluidVolumeUnit({ category: 'plain_water', drinkLabel: 'Water' }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'sweetened_soda', drinkLabel: 'Coca-Cola' }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Lager Beer', alcoholAbvPct: 4.5 }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Guinness Stout', alcoholAbvPct: 7.5 }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Cider', alcoholAbvPct: 5 }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'fruit_juice', drinkLabel: 'Orange juice' }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'milk_dairy_alt', drinkLabel: 'Whole milk' }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'herbal_unsweetened_tea', drinkLabel: 'Green tea' }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'coffee_caffeinated', drinkLabel: 'Black coffee' }), 'cl');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'electrolyte_ors', drinkLabel: 'ORS' }), 'cl');
});

test('prefers ml for wines, champagne, prosecco, cocktails, spirits, and espresso', () => {
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Red wine', alcoholAbvPct: 12 }), 'ml');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Chardonnay', alcoholAbvPct: 13 }), 'ml');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Champagne', alcoholAbvPct: 12 }), 'ml');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Alcohol', alcoholAbvPct: 12 }), 'ml');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'alcohol', drinkLabel: 'Whiskey neat', alcoholAbvPct: 40 }), 'ml');
  assert.equal(getPreferredFluidVolumeUnit({ category: 'coffee_caffeinated', drinkLabel: 'Double espresso' }), 'ml');
});

test('parses L, cl, and ml accurately into canonical integer ml', () => {
  assert.equal(parseFluidVolumeToMl('0.5', 'L'), 500);
  assert.equal(parseFluidVolumeToMl('1.5', 'L'), 1500);
  assert.equal(parseFluidVolumeToMl('33', 'cl'), 330);
  assert.equal(parseFluidVolumeToMl('50', 'cl'), 500);
  assert.equal(parseFluidVolumeToMl('60', 'cl'), 600);
  assert.equal(parseFluidVolumeToMl('12.5', 'cl'), 125);
  assert.equal(parseFluidVolumeToMl('150', 'ml'), 150);
  assert.equal(parseFluidVolumeToMl('0.5', 'cl'), null);
  assert.equal(parseFluidVolumeToMl('600', 'cl'), null);
});

test('formats values and pairs naturally for cl/L and ml drinks', () => {
  assert.equal(formatMlAsUnitValue(330, 'cl'), '33');
  assert.equal(formatMlAsUnitValue(125, 'cl'), '12.5');
  assert.equal(formatMlAsUnitValue(500, 'L'), '0.50');
  assert.equal(formatFluidVolumeDisplay(500, 'cl'), '50 cl');
  assert.equal(formatFluidVolumeDisplay(330, 'cl'), '33 cl');
  assert.equal(formatFluidVolumeDisplay(1000, 'cl'), '1.00 L');
  assert.equal(formatFluidVolumeDisplay(1500, 'cl'), '1.50 L');
  assert.equal(formatFluidVolumeDisplay(150, 'ml'), '150 ml');
  assert.equal(formatFluidVolumeDisplay(750, 'ml'), '750 ml');

  assert.deepEqual(formatFluidVolumePair(500, 'cl'), { primary: '50 cl', secondary: '0.50 L' });
  assert.deepEqual(formatFluidVolumePair(1000, 'cl'), { primary: '1.00 L', secondary: '100 cl' });
  assert.deepEqual(formatFluidVolumePair(150, 'ml'), { primary: '150 ml', secondary: '0.15 L' });
});

test('returns context-aware quick volume presets', () => {
  const soda = getQuickVolumePresetsForDrink({
    category: 'sweetened_soda',
    drinkLabel: 'Cola',
    displayUnit: 'cl',
  });
  assert.deepEqual(
    soda.map((p) => p.label),
    ['33 cl', '50 cl', '60 cl', '1.00 L']
  );

  const wine = getQuickVolumePresetsForDrink({
    category: 'alcohol',
    drinkLabel: 'Red wine',
    alcoholAbvPct: 12,
    displayUnit: 'ml',
  });
  assert.deepEqual(
    wine.map((p) => p.label),
    ['125 ml', '150 ml', '175 ml', '250 ml', '750 ml']
  );

  const water = getQuickVolumePresetsForDrink({
    category: 'plain_water',
    drinkLabel: 'Water',
    displayUnit: 'cl',
  });
  assert.deepEqual(
    water.map((p) => p.label),
    ['25 cl', '50 cl', '75 cl', '1.00 L']
  );
});
