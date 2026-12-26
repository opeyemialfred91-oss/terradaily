import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalorieGoalStep } from './CalorieGoalStep';

test('CalorieGoalStep renders polished English prompt and Maintain, Reduce, and Increase SVG options', () => {
  const html = renderToStaticMarkup(
    createElement(CalorieGoalStep, {
      value: 'increase',
      onChange: () => undefined,
    })
  );

  assert.match(
    html,
    /What would you like Terra Daily to help you achieve with your daily calories\?/
  );
  assert.match(html, /Maintain current balance/);
  assert.match(html, /Reduce daily net surplus/);
  assert.match(html, /Increase daily net surplus/);
  assert.match(html, /role="radiogroup"/);
  assert.match(html, /aria-checked="true"/);
  // All three custom SVG illustrations (middle-sized figure, slim figure, strong bicep) + active Check icon
  assert.equal((html.match(/viewBox="0 0 40 40"/g) ?? []).length, 3);
  assert.equal((html.match(/<svg\b/g) ?? []).length, 4);
});

test('OnboardingFlow integrates CalorieGoalStep as Step 2 in the 5-step onboarding wizard', () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/OnboardingFlow.tsx'),
    'utf8'
  );
  assert.match(source, /const TOTAL_ONBOARDING_STEPS = 5/);
  assert.match(source, /Step 2 · Energy Target/);
  assert.match(source, /<CalorieGoalStep/);
  assert.match(source, /calorieGoalMode/);
});
