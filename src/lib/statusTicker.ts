import type { CalorieEnergyBand } from '../components/CalorieEnergyVessel';
import type { CalorieGoalMode } from '../types/telemetry';

export type StatusTickerTarget = 'weather' | 'body' | 'hydration' | 'meal' | 'health';
export type StatusTickerTone = 'weather' | 'gentle' | 'positive';

export interface StatusTickerItem {
  id: string;
  text: string;
  durationMs: number;
  target: StatusTickerTarget;
  tone: StatusTickerTone;
}

export const WEATHER_TICKER_DURATION_MS = 60_000;
export const ANNOUNCEMENT_TICKER_DURATION_MS = 30_000;

export interface StatusTickerInput {
  weatherText: string | null;
  callName: string;
  hasBodyMeasurements: boolean;
  calorieBand: CalorieEnergyBand;
  calorieGoalMode?: CalorieGoalMode;
  hydrationStatus: 'too_small' | 'optimal' | 'too_much' | null;
}

function cleanName(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : 'friend';
}

/**
 * Builds the calm Home header rotation queue pairing live weather (~60s)
 * with concise, data-driven wellness notes (~30s each).
 */
export function buildStatusTickerQueue(input: StatusTickerInput): StatusTickerItem[] {
  const name = cleanName(input.callName);
  const {
    weatherText,
    hasBodyMeasurements,
    calorieBand,
    calorieGoalMode = '',
    hydrationStatus,
  } = input;

  const isLowCalories = calorieBand === 'low';
  const isHighCalories = calorieBand === 'high';
  const isBalancedCalories = calorieBand === 'balanced';
  const isGoodCalories = calorieBand === 'balanced' || calorieBand === 'high';
  const isLowWater = hydrationStatus === 'too_small';
  const isOptimalWater = hydrationStatus === 'optimal';
  const isHighWater = hydrationStatus === 'too_much';

  // Group items into beats so the meal-timetable follow-up plays right after the low-calorie note.
  const beats: StatusTickerItem[][] = [];

  if (hasBodyMeasurements && isBalancedCalories && isOptimalWater) {
    beats.push([
      {
        id: 'optimal-all',
        text: `Your health is optimal, ${name} — you're doing well.`,
        durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
        target: 'health',
        tone: 'positive',
      },
    ]);
  } else {
    if (isLowCalories) {
      const leadItem: StatusTickerItem = isOptimalWater
        ? {
            id: 'fluid-good-low-energy',
            text:
              calorieGoalMode === 'increase'
                ? 'Fluid level is looking good, and adding a nourishing meal will help reach your calorie surplus goal.'
                : 'Fluid level is looking good, but you need to eat to boost your energy.',
            durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
            target: 'meal',
            tone: 'gentle',
          }
        : {
            id: 'low-calories',
            text:
              calorieGoalMode === 'increase'
                ? 'Add a nutrient-dense meal or snack to support your surplus goal.'
                : 'You can do better with your meals — you need more energy.',
            durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
            target: 'meal',
            tone: 'gentle',
          };

      beats.push([
        leadItem,
        {
          id: 'check-meal-timetable',
          text: `Check your meal timetable to see what to eat — take it easy, ${name}.`,
          durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
          target: 'meal',
          tone: 'gentle',
        },
      ]);
    } else if (isHighCalories && !isLowWater) {
      beats.push([
        {
          id: 'high-calories',
          text:
            calorieGoalMode === 'reduce'
              ? `Net calories are above your trim goal, ${name} — a light walk or lighter next meal can bring back your deficit.`
              : `Energy is running a bit high today, ${name} — a light walk or balanced next meal can help.`,
          durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
          target: 'meal',
          tone: 'gentle',
        },
      ]);
    }

    if (isLowWater) {
      beats.push([
        isGoodCalories
          ? {
              id: 'energy-good-low-water',
              text: 'Energy is looking good, but you still need some hydration.',
              durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
              target: 'hydration',
              tone: 'gentle',
            }
          : {
              id: 'low-water',
              text: `You need to drink some water, ${name} — you might have to catch up late to hit your optimal level.`,
              durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
              target: 'hydration',
              tone: 'gentle',
            },
      ]);
    } else if (isHighWater && !isLowCalories) {
      beats.push([
        {
          id: 'high-water',
          text: `Hydration is above your target range today, ${name} — ease up on extra fluids for now.`,
          durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
          target: 'hydration',
          tone: 'gentle',
        },
      ]);
    }
  }

  if (!hasBodyMeasurements) {
    beats.push([
      {
        id: 'missing-body-measurements',
        text: 'Update your body measurements in Health & Body for more accurate data.',
        durationMs: ANNOUNCEMENT_TICKER_DURATION_MS,
        target: 'body',
        tone: 'gentle',
      },
    ]);
  }

  const normalizedWeather = weatherText?.trim() || '';
  if (!normalizedWeather) {
    return beats.flat();
  }

  const weatherItem: StatusTickerItem = {
    id: 'weather',
    text: normalizedWeather,
    durationMs: WEATHER_TICKER_DURATION_MS,
    target: 'weather',
    tone: 'weather',
  };

  if (beats.length === 0) {
    return [weatherItem];
  }

  const queue: StatusTickerItem[] = [];
  for (let i = 0; i < beats.length; i += 1) {
    queue.push({ ...weatherItem, id: `weather-${i}` });
    queue.push(...beats[i]);
  }
  return queue;
}
