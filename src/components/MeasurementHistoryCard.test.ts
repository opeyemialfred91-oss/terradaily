import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MeasurementHistoryCard } from './MeasurementHistoryCard.tsx';
import type { MeasurementLog, WellnessProfile } from '../types/telemetry.ts';

test('MeasurementHistoryCard renders multiple measurements on the same date without duplicate keys', () => {
  const originalConsoleError = console.error;
  const errors: string[] = [];
  console.error = (...args: unknown[]) => {
    errors.push(args.map(String).join(' '));
  };

  try {
    const profile: WellnessProfile = {
      profileId: 'default',
      ownerId: 'u1',
      weightKg: 72,
      heightCm: 175,
      waistCm: 82,
      hipCm: 96,
      age: 30,
      sex: 'male',
      weatherCity: 'Lagos',
      weatherLat: 6.5,
      weatherLon: 3.3,
    };

    const logs: MeasurementLog[] = [
      {
        logId: 'meas_1',
        ownerId: 'u1',
        dateKey: '2026-12-26',
        weightKg: 72.4,
        heightCm: 175,
        waistCm: 82,
        hipCm: 96,
        bmi: 23.6,
        whr: 0.85,
        notes: 'Morning check-in',
      },
      {
        logId: 'meas_2',
        ownerId: 'u1',
        dateKey: '2026-12-26',
        weightKg: 72.0,
        heightCm: 175,
        waistCm: 81.5,
        hipCm: 96,
        bmi: 23.5,
        whr: 0.85,
        notes: 'Evening check-in',
      },
      {
        logId: 'meas_3',
        ownerId: 'u1',
        dateKey: '2026-12-26',
        weightKg: 71.8,
        heightCm: 175,
        waistCm: 81.5,
        hipCm: 96,
        bmi: 23.4,
        whr: 0.85,
        notes: 'Night check-in',
      },
    ];

    const html = renderToStaticMarkup(
      createElement(MeasurementHistoryCard, {
        logs,
        currentProfile: profile,
        todayKey: '2026-12-26',
        onAddLog: () => {},
        onDeleteLog: () => {},
      })
    );

    assert.match(html, /Morning check-in/);
    assert.match(html, /Evening check-in/);
    assert.match(html, /Night check-in/);
    assert.equal(
      errors.some((e) => e.includes('same key')),
      false
    );
  } finally {
    console.error = originalConsoleError;
  }
});
