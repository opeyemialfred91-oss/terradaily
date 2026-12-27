import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSmartMealInput } from './smartMealParser.ts';

test('splits user example: "Jollof rice, 1 chicken, 3 turkey" with 4 serving spoons', () => {
  const result = parseSmartMealInput({
    rawText: 'Jollof rice, 1 chicken, 3 turkey',
    mainPortionCount: 4,
    mainPortionUnit: 'serving spoons',
    mainCustomUnit: '',
  });

  assert.equal(result.isSplit, true);
  assert.equal(result.needsMainPortion, true);
  assert.equal(result.allHaveInlinePortions, false);
  assert.equal(result.items.length, 3);

  assert.deepEqual(
    result.items.map((i) => ({
      food: i.food,
      count: i.portionCount,
      unit: i.portionUnit,
      text: i.portionText,
      source: i.source,
    })),
    [
      {
        food: 'Jollof rice',
        count: 4,
        unit: 'serving spoons',
        text: '4 serving spoons',
        source: 'main_portion',
      },
      {
        food: 'Chicken',
        count: 1,
        unit: 'pieces',
        text: '1 piece',
        source: 'inline',
      },
      {
        food: 'Turkey',
        count: 3,
        unit: 'pieces',
        text: '3 pieces',
        source: 'inline',
      },
    ]
  );
});

test('supports floats, fractions, number words, and inline units', () => {
  const result = parseSmartMealInput({
    rawText: 'Fried rice with 1.5 chicken, two eggs, half avocado, 150g beef, and 2 slices bread',
    mainPortionCount: 3,
    mainPortionUnit: 'spoons',
    mainCustomUnit: '',
  });

  assert.equal(result.isSplit, true);
  assert.deepEqual(
    result.items.map((i) => [i.food, i.portionText, i.source]),
    [
      ['Fried rice', '3 spoons', 'main_portion'],
      ['Chicken', '1.5 pieces', 'inline'],
      ['Eggs', '2 pieces', 'inline'],
      ['Avocado', '0.5 piece', 'inline'],
      ['Beef', '150 g', 'inline'],
      ['Bread', '2 slices', 'inline'],
    ]
  );

  const mixedFrac = parseSmartMealInput({
    rawText: 'Beans, 1 1/2 plantain, one and a half egg',
    mainPortionCount: 2,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(mixedFrac.isSplit, true);
  assert.deepEqual(
    mixedFrac.items.map((i) => [i.food, i.portionText]),
    [
      ['Beans', '2 serving spoons'],
      ['Plantain', '1.5 pieces'],
      ['Egg', '1.5 pieces'],
    ]
  );
});

test('does not require main portion when every food item already includes its own count', () => {
  const result = parseSmartMealInput({
    rawText: '2 eggs, 1 slice toast, 250ml orange juice',
    mainPortionCount: '',
    mainPortionUnit: 'spoons',
  });

  assert.equal(result.isSplit, true);
  assert.equal(result.allHaveInlinePortions, true);
  assert.equal(result.needsMainPortion, false);
  assert.deepEqual(
    result.items.map((i) => [i.food, i.portionText]),
    [
      ['Eggs', '2 pieces'],
      ['Toast', '1 slice'],
      ['Orange juice', '250 ml'],
    ]
  );
});

test('keeps single-food and paired dishes untouched without false splitting', () => {
  const single = parseSmartMealInput({
    rawText: 'Jollof rice',
    mainPortionCount: 4,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(single.isSplit, false);
  assert.equal(single.items.length, 1);

  const paired = parseSmartMealInput({
    rawText: 'Rice and beans',
    mainPortionCount: 2,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(paired.isSplit, false);
  assert.equal(paired.items.length, 1);

  const mac = parseSmartMealInput({
    rawText: 'Mac and cheese',
    mainPortionCount: 1,
    mainPortionUnit: 'bowls',
  });
  assert.equal(mac.isSplit, false);

  // Comma-separated uncounted items should NOT falsely duplicate portion
  const uncountedComma = parseSmartMealInput({
    rawText: 'Jollof rice, stew',
    mainPortionCount: 4,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(uncountedComma.isSplit, false);

  // Brand name with digit should not split
  const brand = parseSmartMealInput({
    rawText: '7up',
    mainPortionCount: 1,
    mainPortionUnit: 'cups',
  });
  assert.equal(brand.isSplit, false);
});

test('supports explicit + separator and trailing counts', () => {
  const plus = parseSmartMealInput({
    rawText: 'Oatmeal + banana',
    mainPortionCount: 1,
    mainPortionUnit: 'bowls',
  });
  assert.equal(plus.isSplit, true);
  assert.equal(plus.items.length, 2);

  const trailing = parseSmartMealInput({
    rawText: 'Rice, chicken x2, turkey (3)',
    mainPortionCount: 3,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(trailing.isSplit, true);
  assert.deepEqual(
    trailing.items.map((i) => [i.food, i.portionText]),
    [
      ['Rice', '3 serving spoons'],
      ['Chicken', '2 pieces'],
      ['Turkey', '3 pieces'],
    ]
  );
});

test('splits uncounted proteins and sides like "Jollof rice and chicken" while protecting sauces and stews', () => {
  const screenshotCase = parseSmartMealInput({
    rawText: 'Jollof rice and chicken',
    mainPortionCount: 4,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(screenshotCase.isSplit, true);
  assert.deepEqual(
    screenshotCase.items.map((i) => [i.food, i.portionText, i.source]),
    [
      ['Jollof rice', '4 serving spoons', 'main_portion'],
      ['Chicken', '1 piece', 'inline'],
    ]
  );

  const mixedAdjectives = parseSmartMealInput({
    rawText: 'Fried rice with grilled chicken, plantain, and coleslaw',
    mainPortionCount: 3,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(mixedAdjectives.isSplit, true);
  assert.deepEqual(
    mixedAdjectives.items.map((i) => [i.food, i.portionText]),
    [
      ['Fried rice', '3 serving spoons'],
      ['Grilled chicken', '1 piece'],
      ['Plantain', '1 piece'],
      ['Coleslaw', '1 serving'],
    ]
  );

  const chickenStew = parseSmartMealInput({
    rawText: 'Jollof rice and chicken stew',
    mainPortionCount: 4,
    mainPortionUnit: 'serving spoons',
  });
  assert.equal(chickenStew.isSplit, false);

  const eggSauce = parseSmartMealInput({
    rawText: 'Yam and egg sauce',
    mainPortionCount: 2,
    mainPortionUnit: 'slices',
  });
  assert.equal(eggSauce.isSplit, false);
});
