import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildLongitudinalLifestyleSummary } from './longitudinalProfile';
import { computeHealthAdvisorTelemetry } from './healthMetrics';
import createApiApp, {
  buildTelemetrySlice,
  formatTelemetrySummary,
  sanitizeTelemetryPayload,
} from '../../server.ts';
import type { LlmProvider } from '../../server/ai/types.ts';
import { GeminiAdapter } from '../../server/ai/geminiAdapter.ts';
import { OpenAIAdapter } from '../../server/ai/openaiAdapter.ts';
import {
  CalorieLog,
  DailySnapshot,
  SleepLog,
  WaterLog,
} from '../types/telemetry';
import {
  DEFAULT_USER_SETTINGS,
  DEFAULT_WELLNESS_PROFILE,
} from './seedData';

function addUtcDays(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function makeSnapshot(
  dateKey: string,
  overrides: Partial<DailySnapshot> = {}
): DailySnapshot {
  return {
    dateKey,
    ownerId: 'u1',
    totalSteps: 0,
    distanceKm: 0,
    activeMinutes: 0,
    caloriesKcal: 0,
    avgHeartRate: 0,
    restingHeartRate: 0,
    totalScreenMinutes: 0,
    totalMobileDataMb: 0,
    totalWifiDataMb: 0,
    hourlySteps: new Array<number>(24).fill(0),
    hourlyScreenMinutes: new Array<number>(24).fill(0),
    hourlyMobileDataMb: new Array<number>(24).fill(0),
    ...overrides,
  };
}

const DEFAULT_LIMIT_SETTINGS = {
  dailyStepGoal: 8000,
  dailyWaterGoalMl: 2500,
  dailyScreenLimitMin: 240,
};

test('1. Empty / zero-history input yields insufficient confidence without NaN or zero-division', () => {
  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: '2026-06-15',
    allSnapshots: {},
    calorieLogs: [],
    waterLogs: [],
    measurementLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.dataQuality.overallConfidence, 'insufficient');
  assert.equal(summary.dataQuality.coveredDays.d7, 0);
  assert.equal(summary.dataQuality.missingDays.d7, 7);
  assert.equal(summary.nutrition.windows.d7.avgDailyKcal, null);
  assert.equal(summary.hydration.windows.d7.avgEffectiveMl, null);
  assert.equal(summary.activity.windows.d7.avgSteps, null);
  assert.equal(summary.screenTime.windows.d7.avgScreenMin, null);
  assert.equal(summary.dataQuality.sleepDataAvailable, false);
});

test('2. Sparse 1-2 day records keep insufficient confidence and do not dilute averages across missing days', () => {
  const ref = '2026-06-15';
  const prev = addUtcDays(ref, -2);
  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalSteps: 9000, totalScreenMinutes: 180, restingHeartRate: 64 }),
      [prev]: makeSnapshot(prev, { totalSteps: 7000, totalScreenMinutes: 120, restingHeartRate: 62 }),
    },
    calorieLogs: [
      {
        logId: 'm1',
        ownerId: 'u1',
        dateKey: ref,
        entryType: 'intake',
        label: 'Oatmeal',
        calories: 400,
        category: 'Breakfast',
      },
      {
        logId: 'm2',
        ownerId: 'u1',
        dateKey: prev,
        entryType: 'intake',
        label: 'Rice & Fish',
        calories: 800,
        category: 'Dinner',
      },
    ],
    waterLogs: [
      {
        logId: 'w1',
        ownerId: 'u1',
        dateKey: ref,
        timeHHMM: '09:00',
        amountMl: 500,
        drinkLabel: 'Water',
        notes: '',
      },
    ],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.nutrition.windows.d7.loggedDays, 2);
  assert.equal(summary.nutrition.windows.d7.confidence, 'insufficient');
  assert.equal(summary.nutrition.windows.d7.avgDailyKcal, 600); // (400 + 800) / 2, NOT / 7
  assert.equal(summary.activity.windows.d7.avgSteps, 8000); // (9000 + 7000) / 2, NOT / 7
  assert.equal(summary.screenTime.windows.d7.avgScreenMin, 150);
  assert.equal(summary.hydration.windows.d7.maxDryGapMin, null); // only 1 fluid log
  assert.equal(summary.nutrition.baseline.direction, 'insufficient_data');
});

test('3. Zeroed snapshot shells, future dates, and invalid date keys are excluded cleanly', () => {
  const ref = '2026-03-01'; // checks UTC calendar leap/month transition too
  const dMinus1 = addUtcDays(ref, -1); // 2026-02-28
  const dFuture = addUtcDays(ref, 1); // 2026-03-02
  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalSteps: 10000, totalScreenMinutes: 200 }),
      [dMinus1]: makeSnapshot(dMinus1, { totalSteps: 8000, totalScreenMinutes: 160 }),
      // Zeroed seed shell on -3d must NOT pull averages down!
      [addUtcDays(ref, -3)]: makeSnapshot(addUtcDays(ref, -3)),
      // Future snapshot must NOT pollute current rolling windows!
      [dFuture]: makeSnapshot(dFuture, { totalSteps: 99999, totalScreenMinutes: 999 }),
      'invalid-date': makeSnapshot('invalid-date', { totalSteps: 50000 }),
    },
    calorieLogs: [],
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.activity.windows.d7.recordedDays, 2);
  assert.equal(summary.activity.windows.d7.avgSteps, 9000);
  assert.equal(summary.screenTime.windows.d7.avgScreenMin, 180);
});

test('4. Confidence thresholds: limited (3-4d in 7d / 7-14d in 30d) vs consistent (>=5d in 7d / >=15d in 30d / >=35d in 90d)', () => {
  const ref = '2026-06-30';
  const limitedSnapshots: Record<string, DailySnapshot> = {};
  for (let i = 0; i < 4; i += 1) {
    const dk = addUtcDays(ref, -i);
    limitedSnapshots[dk] = makeSnapshot(dk, { totalSteps: 7500 });
  }
  for (let i = 7; i < 12; i += 1) {
    const dk = addUtcDays(ref, -i);
    limitedSnapshots[dk] = makeSnapshot(dk, { totalSteps: 7500 });
  }
  const lim = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: limitedSnapshots,
    calorieLogs: [],
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });
  assert.equal(lim.activity.windows.d7.confidence, 'limited'); // 4 days
  assert.equal(lim.activity.windows.d30.confidence, 'limited'); // 9 days
  assert.equal(lim.activity.windows.d90.confidence, 'insufficient'); // 9 days < 14

  const consistentSnapshots: Record<string, DailySnapshot> = {};
  for (let i = 0; i < 40; i += 1) {
    const dk = addUtcDays(ref, -i);
    consistentSnapshots[dk] = makeSnapshot(dk, { totalSteps: 8500 });
  }
  const con = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: consistentSnapshots,
    calorieLogs: [],
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });
  assert.equal(con.activity.windows.d7.confidence, 'consistent');
  assert.equal(con.activity.windows.d30.confidence, 'consistent');
  assert.equal(con.activity.windows.d90.confidence, 'consistent');
});

test('5. Nutrition aggregation: normalized labels, meal slot distribution, variability, baseline delta, and honest limitations', () => {
  const ref = '2026-06-30';
  const logs: CalorieLog[] = [];
  // Recent 7 days: higher intake (~2300 kcal/day)
  for (let i = 0; i < 6; i += 1) {
    const dk = addUtcDays(ref, -i);
    logs.push(
      {
        logId: `b_${i}`,
        ownerId: 'u1',
        dateKey: dk,
        entryType: 'intake',
        label: i % 2 === 0 ? 'Oatmeal Bowl' : 'oatmeal bowl ',
        calories: 500,
        category: 'Breakfast',
      },
      {
        logId: `d_${i}`,
        ownerId: 'u1',
        dateKey: dk,
        entryType: 'intake',
        label: 'Grilled Chicken & Rice',
        calories: 1800,
        category: 'Dinner',
      }
    );
  }
  // Days 10..29: lower baseline (~1600 kcal/day)
  for (let i = 10; i < 24; i += 1) {
    const dk = addUtcDays(ref, -i);
    logs.push({
      logId: `old_${i}`,
      ownerId: 'u1',
      dateKey: dk,
      entryType: 'intake',
      label: 'Salad & Eggs',
      calories: 1600,
      category: 'Lunch',
    });
  }

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs: logs,
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.nutrition.windows.d7.loggedDays, 6);
  assert.equal(summary.nutrition.windows.d7.avgDailyKcal, 2300);
  assert.equal(summary.nutrition.windows.d30.loggedDays, 20);
  assert.equal(summary.nutrition.baseline.direction, 'higher');
  assert.ok((summary.nutrition.baseline.kcalDelta7v30 ?? 0) > 300);
  assert.ok(summary.nutrition.windows.d30.weeklyKcalSd !== null);
  assert.equal(summary.nutrition.frequentFoods[0].label, 'Salad & Eggs');
  assert.equal(summary.nutrition.frequentFoods[0].count, 14);
  assert.ok(summary.nutrition.frequentFoods.some((f) => f.label.toLowerCase() === 'oatmeal bowl' && f.count === 6));
  assert.ok(summary.nutrition.timingNote.includes('timestamps unavailable'));
});

test('6. Hydration aggregation reuses fluidClassification rules, dry gap timing, sugar, caffeine, and alcohol math', () => {
  const ref = '2026-06-30';
  const waterLogs: WaterLog[] = [];
  for (let i = 0; i < 6; i += 1) {
    const dk = addUtcDays(ref, -i);
    waterLogs.push(
      {
        logId: `w1_${i}`,
        ownerId: 'u1',
        dateKey: dk,
        timeHHMM: '08:00',
        amountMl: 1500,
        drinkLabel: 'Water',
        fluidCategory: 'plain_water',
        notes: '',
      },
      {
        logId: `w2_${i}`,
        ownerId: 'u1',
        dateKey: dk,
        timeHHMM: '14:30', // 390 min dry gap
        amountMl: 250,
        drinkLabel: 'Black Coffee',
        fluidCategory: 'coffee_caffeinated',
        notes: '',
      },
      {
        logId: `w3_${i}`,
        ownerId: 'u1',
        dateKey: dk,
        timeHHMM: '17:00',
        amountMl: 355,
        drinkLabel: 'Cola',
        fluidCategory: 'sweetened_soda',
        notes: '',
      }
    );
  }
  // Add one alcohol log on ref
  waterLogs.push({
    logId: 'alc_0',
    ownerId: 'u1',
    dateKey: ref,
    timeHHMM: 'bad-time', // tests unclocked fluid detection too
    amountMl: 500,
    drinkLabel: 'Lager Beer',
    fluidCategory: 'alcohol',
    alcoholAbvPct: 5,
    notes: '',
  });

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs: [],
    waterLogs,
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.hydration.windows.d7.loggedDays, 6);
  assert.equal(summary.hydration.windows.d7.caffeineCount, 6);
  assert.equal(summary.hydration.windows.d7.avgCaffeineMg, 95); // coffee default 95mg
  assert.equal(summary.hydration.windows.d7.sugaryCount, 6);
  assert.equal(summary.hydration.windows.d7.alcoholCount, 1);
  assert.ok((summary.hydration.windows.d7.avgAlcoholG ?? 0) > 3);
  assert.equal(summary.hydration.windows.d7.maxDryGapMin, 390);
  assert.equal(summary.hydration.windows.d7.timedGapDays, 6);
  assert.equal(summary.dataQuality.incompleteRecords.unclockedFluids, 1);
  assert.ok(summary.hydration.fluidMix.length >= 3);
});

test('7. Activity & Recovery aggregation + Screen Time late usage detection only when hourly arrays exist', () => {
  const ref = '2026-06-30';
  const snapshots: Record<string, DailySnapshot> = {};
  const workouts: CalorieLog[] = [];
  // Recent 7 days: higher steps (10k), lower RHR (58), late-night screen usage present
  for (let i = 0; i < 6; i += 1) {
    const dk = addUtcDays(ref, -i);
    const hourlyScreen = new Array<number>(24).fill(10);
    hourlyScreen[22] = 45; // late night >= 15 min
    snapshots[dk] = makeSnapshot(dk, {
      totalSteps: 10000,
      activeMinutes: 50,
      restingHeartRate: 58,
      avgHeartRate: 76,
      totalScreenMinutes: 380,
      hourlyScreenMinutes: hourlyScreen,
    });
    workouts.push({
      logId: `wk_${i}`,
      ownerId: 'u1',
      dateKey: dk,
      entryType: 'burn',
      label: 'Evening Run',
      calories: 320,
      category: 'Workout',
    });
  }
  // Days 10..24: lower steps (6k), higher RHR (64), NO hourly breakdown (empty 0 arrays)
  for (let i = 10; i < 22; i += 1) {
    const dk = addUtcDays(ref, -i);
    snapshots[dk] = makeSnapshot(dk, {
      totalSteps: 6000,
      activeMinutes: 20,
      restingHeartRate: 64,
      avgHeartRate: 80,
      totalScreenMinutes: 180,
    });
  }

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: snapshots,
    calorieLogs: workouts,
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.activity.windows.d7.avgSteps, 10000);
  assert.equal(summary.activity.baseline.stepsDir, 'higher');
  assert.equal(summary.activity.baseline.rhrDir, 'lower');
  assert.equal(summary.activity.frequentWorkouts[0].label, 'Evening Run');
  assert.equal(summary.activity.frequentWorkouts[0].count, 6);

  // Screen time late usage: only 6 hourlyDays had non-zero hourly arrays
  assert.equal(summary.screenTime.windows.d7.hourlyDays, 6);
  assert.equal(summary.screenTime.windows.d7.lateUsageDays, 6);
  assert.equal(summary.screenTime.windows.d30.hourlyDays, 6);
  assert.equal(summary.screenTime.windows.d30.lateUsageDays, 6);
  assert.equal(summary.screenTime.windows.d7.highUsageDays, 6);

  // When NO days have hourlyScreenMinutes, lateUsageDays must remain null
  const noHourlySummary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalScreenMinutes: 200 }),
    },
    calorieLogs: [],
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });
  assert.equal(noHourlySummary.screenTime.windows.d7.lateUsageDays, null);
});

test('8. computeHealthAdvisorTelemetry integrates compact (<=4 KB) longitudinalSummary from full history', () => {
  const ref = '2026-06-30';
  const snapshots: Record<string, DailySnapshot> = {};
  const calories: CalorieLog[] = [];
  const water: WaterLog[] = [];

  for (let i = 0; i < 45; i += 1) {
    const dk = addUtcDays(ref, -i);
    snapshots[dk] = makeSnapshot(dk, {
      totalSteps: 8200,
      restingHeartRate: 62,
      avgHeartRate: 78,
      totalScreenMinutes: 210,
    });
    calories.push({
      logId: `c_${i}`,
      ownerId: 'u1',
      dateKey: dk,
      entryType: 'intake',
      label: `Meal ${(i % 8) + 1}`,
      calories: 1950,
      category: 'Lunch',
    });
    water.push({
      logId: `w_${i}`,
      ownerId: 'u1',
      dateKey: dk,
      timeHHMM: '10:00',
      amountMl: 2000,
      drinkLabel: 'Water',
      notes: '',
    });
  }

  const telemetry = computeHealthAdvisorTelemetry({
    preferredName: 'Sam',
    profile: DEFAULT_WELLNESS_PROFILE,
    snapshot: snapshots[ref],
    allSnapshots: snapshots,
    appUsages: [],
    calorieLogs: calories,
    waterLogs: water,
    settings: DEFAULT_USER_SETTINGS,
    liveHeartRate: null,
    continuousScreenMinutes: 20,
  });

  assert.ok(telemetry.longitudinalSummary);
  assert.equal(telemetry.longitudinalSummary.dataQuality.coveredDays.d30, 30);
  assert.equal(telemetry.longitudinalSummary.dataQuality.coveredDays.d90, 45);
  assert.equal(telemetry.recentDailySnapshots?.length, 7); // legacy 7d slice preserved

  const byteSize = Buffer.byteLength(JSON.stringify(telemetry.longitudinalSummary), 'utf8');
  assert.ok(byteSize >= 1000 && byteSize <= 8192, `Expected compact O(1) JSON (<=8KB with Stage 12 sleep/macro/recovery domains), got ${byteSize} bytes`);
});

test('9. Server sanitizeTelemetryPayload, formatTelemetrySummary, and buildTelemetrySlice preserve & guard longitudinalSummary', () => {
  const ref = '2026-06-30';
  const rawSummary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalSteps: 9100, totalScreenMinutes: 190, restingHeartRate: 60 }),
      [addUtcDays(ref, -1)]: makeSnapshot(addUtcDays(ref, -1), { totalSteps: 8900, totalScreenMinutes: 210, restingHeartRate: 61 }),
      [addUtcDays(ref, -2)]: makeSnapshot(addUtcDays(ref, -2), { totalSteps: 8500, totalScreenMinutes: 180, restingHeartRate: 60 }),
    },
    calorieLogs: [
      {
        logId: 'c1',
        ownerId: 'u1',
        dateKey: ref,
        entryType: 'intake',
        label: 'Avocado Toast\u0007',
        calories: 420,
        category: 'Breakfast',
      },
    ],
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  const sanitized = sanitizeTelemetryPayload({
    bmi: 22.4,
    dateKey: ref,
    longitudinalSummary: {
      ...rawSummary,
      dataQuality: {
        ...rawSummary.dataQuality,
        sleepDataAvailable: true, // server must coerce back to false
      },
    },
  });

  assert.ok(sanitized?.longitudinalSummary);
  assert.equal(sanitized.longitudinalSummary.dataQuality.sleepDataAvailable, false);
  assert.equal(sanitized.longitudinalSummary.nutrition.frequentFoods[0].label, 'Avocado Toast');

  const formatted = formatTelemetrySummary(sanitized);
  assert.ok(formatted.includes('Longitudinal Lifestyle Intelligence'));
  assert.ok(formatted.includes('Sleep data available: No'));

  const slice = buildTelemetrySlice(sanitized, 'longitudinal_lifestyle');
  assert.deepEqual(slice, { longitudinalSummary: sanitized.longitudinalSummary });
});

test('10. Sanctuary & Health Sage adapters (GeminiAdapter & OpenAIAdapter) receive longitudinal context and inspect_terra_telemetry slice cleanly', async () => {
  const ref = '2026-06-30';
  const telemetry = computeHealthAdvisorTelemetry({
    preferredName: 'Ayo',
    profile: DEFAULT_WELLNESS_PROFILE,
    snapshot: makeSnapshot(ref, { totalSteps: 9200, totalScreenMinutes: 210, restingHeartRate: 61 }),
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalSteps: 9200, totalScreenMinutes: 210, restingHeartRate: 61 }),
      [addUtcDays(ref, -1)]: makeSnapshot(addUtcDays(ref, -1), { totalSteps: 8600, totalScreenMinutes: 230, restingHeartRate: 62 }),
      [addUtcDays(ref, -2)]: makeSnapshot(addUtcDays(ref, -2), { totalSteps: 8100, totalScreenMinutes: 220, restingHeartRate: 62 }),
    },
    appUsages: [],
    calorieLogs: [
      {
        logId: 'c1',
        ownerId: 'u1',
        dateKey: ref,
        entryType: 'intake',
        label: 'Rice Bowl',
        calories: 650,
        category: 'Lunch',
      },
    ],
    waterLogs: [
      {
        logId: 'w1',
        ownerId: 'u1',
        dateKey: ref,
        timeHHMM: '09:00',
        amountMl: 750,
        drinkLabel: 'Water',
        notes: '',
      },
    ],
    settings: DEFAULT_USER_SETTINGS,
    liveHeartRate: null,
    continuousScreenMinutes: 15,
  });

  const sanitized = sanitizeTelemetryPayload(telemetry)!;
  const sanctuarySlice = buildTelemetrySlice(sanitized, 'longitudinal_lifestyle');
  assert.ok((sanctuarySlice as { longitudinalSummary?: unknown }).longitudinalSummary);

  // Mock GeminiAdapter tool loop calling inspect_terra_telemetry(longitudinal_lifestyle)
  let geminiCall = 0;
  let capturedToolResponse: unknown = null;
  const gemini = new GeminiAdapter({
    apiKey: 'mock-key',
    client: {
      models: {
        generateContent: async (req: { contents: Array<{ parts?: Array<{ functionResponse?: { response?: unknown } }> }> }) => {
          geminiCall += 1;
          if (geminiCall === 1) {
            return {
              text: '',
              functionCalls: [
                { id: 'fc_1', name: 'inspect_terra_telemetry', args: { section: 'longitudinal_lifestyle' } },
              ],
              candidates: [
                {
                  content: {
                    role: 'model',
                    parts: [{ text: 'checking longitudinal history' }],
                  },
                },
              ],
            };
          }
          const last = req.contents[req.contents.length - 1];
          capturedToolResponse = last?.parts?.[0]?.functionResponse?.response ?? null;
          return { text: 'Your movement over the last few days has been steady.' };
        },
      },
    } as never,
  });

  const gemRes = await gemini.generateChatWithTools({
    messages: [{ role: 'user', text: 'How have my habits been lately?' }],
    systemInstruction: formatTelemetrySummary(sanitized),
    tools: [
      {
        name: 'inspect_terra_telemetry',
        description: 'Inspect longitudinal telemetry',
        parameters: {
          type: 'object',
          properties: { section: { type: 'string' } },
          required: ['section'],
        },
      },
    ],
    onToolCall: (call) => buildTelemetrySlice(sanitized, String(call.args.section)),
  });

  assert.equal(gemRes.text, 'Your movement over the last few days has been steady.');
  assert.ok(capturedToolResponse);

  // Mock OpenAIAdapter structured analysis + tool loop receiving longitudinal context
  let openAiPromptSeen = '';
  let openAiChatCall = 0;
  let openAiToolPayloadSeen = '';
  const openai = new OpenAIAdapter({
    apiKey: 'mock-openai-key',
    client: {
      chat: {
        completions: {
          create: async (body: { messages: Array<{ role?: string; content?: unknown }>; response_format?: unknown }) => {
            if (body.response_format) {
              openAiPromptSeen = JSON.stringify(body.messages);
              return {
                choices: [
                  {
                    message: {
                      content: JSON.stringify({
                        overallStatus: 'optimal',
                        headline: 'Steady recent habits',
                        summary: 'Recent walking and hydration look steady.',
                        detectedFlags: [],
                        doMore: ['Keep drinking plain water'],
                        doLess: [],
                        symptomFollowUpQuestions: ['How has your energy felt this week?'],
                        professionalReminder: 'Check with a doctor if anything feels off.',
                      }),
                    },
                  },
                ],
              };
            }
            openAiChatCall += 1;
            if (openAiChatCall === 1) {
              return {
                choices: [
                  {
                    message: {
                      content: null,
                      tool_calls: [
                        {
                          id: 'call_long_1',
                          type: 'function',
                          function: {
                            name: 'inspect_terra_telemetry',
                            arguments: JSON.stringify({ section: 'longitudinal_lifestyle' }),
                          },
                        },
                      ],
                    },
                  },
                ],
              };
            }
            openAiToolPayloadSeen = JSON.stringify(body.messages);
            return {
              choices: [
                {
                  message: {
                    content: 'Across recent days your walking and water intake look steady.',
                  },
                },
              ],
            };
          },
        },
      },
    } as never,
  });

  const openAiOut = await openai.generateStructuredJson({
    schemaName: 'sage_health_analysis',
    prompt: formatTelemetrySummary(sanitized),
    systemInstruction: 'Review longitudinal lifestyle habits.',
    schema: {
      type: 'object',
      properties: { overallStatus: { type: 'string' } },
      required: ['overallStatus'],
    },
  });

  assert.equal(openAiOut.overallStatus, 'optimal');
  assert.ok(openAiPromptSeen.includes('Longitudinal Lifestyle Intelligence'));

  const openAiChatRes = await openai.generateChatWithTools({
    messages: [{ role: 'user', text: 'Summarize my lifestyle trends.' }],
    systemInstruction: 'Sanctuary assistant',
    tools: [
      {
        name: 'inspect_terra_telemetry',
        description: 'Inspect longitudinal telemetry',
        parameters: {
          type: 'object',
          properties: { section: { type: 'string' } },
          required: ['section'],
        },
      },
    ],
    onToolCall: (call) => buildTelemetrySlice(sanitized, String(call.args.section)),
  });

  assert.equal(openAiChatRes.text, 'Across recent days your walking and water intake look steady.');
  assert.ok(openAiToolPayloadSeen.includes('longitudinalSummary'));
});

test('11. Express /api/advisor/analyze and /api/advisor/chat (Sanctuary & Health) preserve longitudinal summary end-to-end', async () => {
  const ref = '2026-06-30';
  const telemetry = computeHealthAdvisorTelemetry({
    preferredName: 'Zoe',
    profile: { ...DEFAULT_WELLNESS_PROFILE, weightKg: 64, heightCm: 168, age: 29 },
    snapshot: makeSnapshot(ref, { totalSteps: 9400, totalScreenMinutes: 195, restingHeartRate: 60 }),
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalSteps: 9400, totalScreenMinutes: 195, restingHeartRate: 60 }),
      [addUtcDays(ref, -1)]: makeSnapshot(addUtcDays(ref, -1), { totalSteps: 8800, totalScreenMinutes: 205, restingHeartRate: 61 }),
      [addUtcDays(ref, -2)]: makeSnapshot(addUtcDays(ref, -2), { totalSteps: 8200, totalScreenMinutes: 215, restingHeartRate: 61 }),
    },
    appUsages: [],
    calorieLogs: [
      { logId: 'c1', ownerId: 'u1', dateKey: ref, entryType: 'intake', label: 'Oatmeal', calories: 420, category: 'Breakfast' },
    ],
    waterLogs: [
      { logId: 'w1', ownerId: 'u1', dateKey: ref, timeHHMM: '09:00', amountMl: 600, drinkLabel: 'Water', notes: '' },
    ],
    settings: DEFAULT_USER_SETTINGS,
    liveHeartRate: null,
    continuousScreenMinutes: 10,
  });

  let analyzePromptSeen = '';
  let sanctuarySysSeen = '';
  let sanctuaryInspectSlice: unknown = null;
  let healthSysSeen = '';

  const mockProvider: LlmProvider = {
    id: 'gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    capabilities: {
      structuredJson: true,
      chatWithTools: true,
      decisionClassification: true,
      audioTranscription: true,
      speechSynthesis: true,
      webSearch: false,
      urlContext: false,
    },
    generateText: async () => 'ok',
    generateStructuredJson: async <T extends Record<string, unknown>>(params: {
      schemaName: string;
      prompt?: string;
    }) => {
      if (params.schemaName === 'sage_decision_triage') {
        return {
          primaryAgent: 'health_clinician',
          needsLiveWeb: false,
          humorAppropriate: true,
          symptomUrgency: 0,
          confidence: 0.9,
        } as unknown as T;
      }
      analyzePromptSeen = params.prompt ?? '';
      return {
        overallStatus: 'optimal',
        headline: 'Balanced week overall',
        summary: 'Steps and hydration remain steady across recent days.',
        detectedFlags: [],
        doMore: ['Keep your steady morning water habit'],
        doLess: [],
        symptomFollowUpQuestions: ['How has your energy been this week?'],
        professionalReminder: 'Talk with a clinician if you ever feel unwell.',
      } as unknown as T;
    },
    generateChatWithTools: async (params) => {
      if (params.systemInstruction.includes('SANCTUARY OPEN-TOPIC MODE')) {
        sanctuarySysSeen = params.systemInstruction;
        sanctuaryInspectSlice = await params.onToolCall({
          name: 'inspect_terra_telemetry',
          args: { section: 'longitudinal_lifestyle' },
        });
      } else {
        healthSysSeen = params.systemInstruction;
      }
      return {
        text: 'Longitudinal trends reviewed cleanly.',
        sources: [],
        webSearchUsed: false,
        urlContextUsed: false,
        model: 'gemini-3.5-flash-lite',
      };
    },
    transcribeAudio: async () => ({ text: '', model: 'mock' }),
    synthesizeSpeech: async () => ({ audioBase64: '', mimeType: 'audio/wav', model: 'mock' }),
  };

  const app = createApiApp({
    aiProvider: mockProvider,
    authVerifier: {
      verifyIdToken: async () => ({ uid: 'u_test', email_verified: true }),
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const headers = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer test-token',
    };

    const analyzeRes = await fetch(`${baseUrl}/api/advisor/analyze`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ telemetry }),
    });
    assert.equal(analyzeRes.status, 200);
    assert.ok(analyzePromptSeen.includes('Longitudinal Lifestyle Intelligence'));

    const sanctuaryRes = await fetch(`${baseUrl}/api/advisor/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        telemetry,
        chatScope: 'sanctuary',
        messages: [{ role: 'user', text: 'How have my habits looked lately?' }],
      }),
    });
    assert.equal(sanctuaryRes.status, 200);
    assert.ok(sanctuarySysSeen.includes('Longitudinal History Available'));
    assert.ok(!sanctuarySysSeen.includes('Body Metrics: BMI')); // Sanctuary privacy preserved!
    assert.ok((sanctuaryInspectSlice as { longitudinalSummary?: unknown })?.longitudinalSummary);

    const healthRes = await fetch(`${baseUrl}/api/advisor/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        telemetry,
        chatScope: 'health',
        messages: [{ role: 'user', text: 'Check my multi-week progress' }],
      }),
    });
    assert.equal(healthRes.status, 200);
    assert.ok(healthSysSeen.includes('Longitudinal Lifestyle Intelligence'));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// ---------------------------------------------------------------------------
// Stage 12 Phase 3 — Step 1 tests
// ---------------------------------------------------------------------------

function makeValidSleep(overrides: Partial<SleepLog> = {}): SleepLog {
  return {
    sleepId: 'slp_default',
    ownerId: 'u1',
    dateKey: '2026-06-30',
    bedtimeHHMM: '23:00',
    wakeTimeHHMM: '07:00',
    durationMinutes: 432,
    timeInBedMinutes: 480,
    durationSource: 'estimated_from_bed_wake',
    source: 'manual',
    isNap: false,
    ...overrides,
  };
}

test('12. Legacy caller without sleepLogs keeps sleepDataAvailable false and emits no NaN', () => {
  const ref = '2026-06-30';
  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {
      [ref]: makeSnapshot(ref, { totalSteps: 7500, restingHeartRate: 62 }),
    },
    calorieLogs: [
      {
        logId: 'legacy_1',
        ownerId: 'u1',
        dateKey: ref,
        entryType: 'intake',
        label: 'Rice & Beans',
        calories: 600,
        category: 'Lunch',
      },
    ],
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.dataQuality.sleepDataAvailable, false);
  assert.equal(summary.dataQuality.recordCounts.sleepOvernight, 0);
  assert.equal(summary.dataQuality.recordCounts.sleepNaps, 0);
  assert.ok(summary.sleep);
  assert.ok(summary.recovery);
  assert.equal(summary.sleep.windows.d7.avgDurationMin, null);
  assert.equal(summary.sleep.windows.d7.avgEfficiencyPct, null);
  assert.equal(summary.sleep.windows.d7.avgBedtimeHHMM, null);
  assert.equal(summary.sleep.windows.d7.napCount, 0);
  assert.equal(summary.sleep.windows.d7.avgNapMin, null);
  assert.equal(summary.sleep.windows.d7.confidence, 'insufficient');
  assert.equal(summary.sleep.baseline.direction, 'insufficient_data');
  assert.equal(summary.recovery.inputsAvailable.sleep, false);
  assert.equal(summary.recovery.status, 'insufficient_data');
  assert.ok(summary.dataQuality.sourceLimitations.includes('Sleep not tracked.'));
  assert.ok(!JSON.stringify(summary).includes('NaN'));
});

test('13. Overnight vs nap separation across 7d/30d/90d windows and dynamic sleepDataAvailable', () => {
  const ref = '2026-06-30';
  const sleepLogs: SleepLog[] = [];

  // 5 recent overnight nights (avg 420m, high confidence in 7d)
  for (let i = 0; i < 5; i += 1) {
    sleepLogs.push(
      makeValidSleep({
        sleepId: `slp_7_${i}`,
        dateKey: addUtcDays(ref, -i),
        bedtimeHHMM: '23:00',
        wakeTimeHHMM: '07:00',
        durationMinutes: 420,
        timeInBedMinutes: 480,
        durationSource: 'wearable_measured',
        source: 'healthkit',
        qualityRating: 4,
        awakeningsCount: 1,
        isNap: false,
      })
    );
  }

  // 2 naps in 7d window (must NEVER dilute overnight averages or bedtime mean)
  sleepLogs.push(
    makeValidSleep({
      sleepId: 'slp_nap_1',
      dateKey: ref,
      bedtimeHHMM: '13:30',
      wakeTimeHHMM: '14:10',
      durationMinutes: 35,
      timeInBedMinutes: 40,
      durationSource: 'user_reported',
      source: 'manual',
      isNap: true,
    }),
    makeValidSleep({
      sleepId: 'slp_nap_2',
      dateKey: addUtcDays(ref, -2),
      bedtimeHHMM: '15:00',
      wakeTimeHHMM: '15:30',
      durationMinutes: 25,
      timeInBedMinutes: 30,
      durationSource: 'user_reported',
      source: 'manual',
      isNap: true,
    })
  );

  // 10 older overnight nights in 30d window (longer baseline: 480m)
  for (let i = 10; i < 20; i += 1) {
    sleepLogs.push(
      makeValidSleep({
        sleepId: `slp_30_${i}`,
        dateKey: addUtcDays(ref, -i),
        bedtimeHHMM: '22:30',
        wakeTimeHHMM: '07:00',
        durationMinutes: 480,
        timeInBedMinutes: 510,
        durationSource: 'imported_measured',
        source: 'apple_health_import',
        qualityRating: 5,
        isNap: false,
      })
    );
  }

  // 5 older overnight nights in 90d window (40d-44d ago) + 1 nap
  for (let i = 40; i < 45; i += 1) {
    sleepLogs.push(
      makeValidSleep({
        sleepId: `slp_90_${i}`,
        dateKey: addUtcDays(ref, -i),
        bedtimeHHMM: '23:00',
        wakeTimeHHMM: '07:00',
        durationMinutes: 450,
        timeInBedMinutes: 480,
        durationSource: 'estimated_from_bed_wake',
        source: 'manual',
        isNap: false,
      })
    );
  }
  sleepLogs.push(
    makeValidSleep({
      sleepId: 'slp_nap_old',
      dateKey: addUtcDays(ref, -42),
      bedtimeHHMM: '14:00',
      wakeTimeHHMM: '14:45',
      durationMinutes: 40,
      timeInBedMinutes: 45,
      durationSource: 'estimated_from_bed_wake',
      source: 'manual',
      isNap: true,
    })
  );

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs: [],
    waterLogs: [],
    sleepLogs,
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.equal(summary.dataQuality.sleepDataAvailable, true);
  assert.ok(!summary.dataQuality.sourceLimitations.includes('Sleep not tracked.'));
  assert.equal(summary.dataQuality.recordCounts.sleepOvernight, 20);
  assert.equal(summary.dataQuality.recordCounts.sleepNaps, 3);
  assert.ok(summary.sleep);

  // 7d overnight strictly excludes naps (5 nights @ 420m)
  assert.equal(summary.sleep.windows.d7.overnightDays, 5);
  assert.equal(summary.sleep.windows.d7.overnightSessions, 5);
  assert.equal(summary.sleep.windows.d7.avgDurationMin, 420);
  assert.equal(summary.sleep.windows.d7.avgBedtimeHHMM, '23:00');
  assert.equal(summary.sleep.windows.d7.avgEfficiencyPct, 87.5);
  assert.equal(summary.sleep.windows.d7.avgQuality, 4);
  assert.equal(summary.sleep.windows.d7.qualityCount, 5);
  assert.equal(summary.sleep.windows.d7.avgAwakenings, 1);
  assert.equal(summary.sleep.windows.d7.confidence, 'consistent');
  // 7d naps reported separately
  assert.equal(summary.sleep.windows.d7.napCount, 2);
  assert.equal(summary.sleep.windows.d7.napDays, 2);
  assert.equal(summary.sleep.windows.d7.totalNapMin, 60);
  assert.equal(summary.sleep.windows.d7.avgNapMin, 30);

  // 30d & 90d rollups
  assert.equal(summary.sleep.windows.d30.overnightDays, 15);
  assert.equal(summary.sleep.windows.d30.avgDurationMin, 460); // (5*420 + 10*480) / 15
  assert.equal(summary.sleep.windows.d30.confidence, 'consistent');
  assert.equal(summary.sleep.windows.d30.napCount, 2);

  assert.equal(summary.sleep.windows.d90.overnightDays, 20);
  assert.equal(summary.sleep.windows.d90.avgDurationMin, 458); // round((5*420 + 10*480 + 5*450) / 20)
  assert.equal(summary.sleep.windows.d90.napCount, 3);
  assert.equal(summary.sleep.windows.d90.totalNapMin, 100);
  assert.equal(summary.sleep.windows.d90.confidence, 'limited');

  // 7d (420) vs 30d (460) = -40m (> 8% threshold) => lower
  assert.equal(summary.sleep.baseline.durationDelta7v30, -40);
  assert.equal(summary.sleep.baseline.direction, 'lower');

  // Duration source & sleep source provenance totals
  assert.equal(summary.sleep.measuredSessions, 15);
  assert.equal(summary.sleep.estimatedSessions, 6);
  assert.equal(summary.sleep.userReportedSessions, 2);
  assert.equal(summary.sleep.sources.healthkit, 5);
  assert.equal(summary.sleep.sources.apple_health_import, 10);
  assert.equal(summary.sleep.sources.manual, 8);
  assert.ok(summary.dataQuality.sourceLimitations.some((s) => s.includes('estimated from bed/wake')));
});

test('14. Bedtime circular stats cross midnight accurately and partial sleep stages never coerce missing stages to zero', () => {
  const ref = '2026-06-30';
  const sleepLogs: SleepLog[] = [
    makeValidSleep({
      sleepId: 'slp_mid_1',
      dateKey: ref,
      bedtimeHHMM: '23:30',
      wakeTimeHHMM: '07:00',
      durationMinutes: 420,
      timeInBedMinutes: 450,
      durationSource: 'wearable_measured',
      source: 'healthkit',
      stages: { deepMin: 90, remMin: 100, lightMin: 230, awakeMin: 30 },
    }),
    makeValidSleep({
      sleepId: 'slp_mid_2',
      dateKey: addUtcDays(ref, -1),
      bedtimeHHMM: '00:30',
      wakeTimeHHMM: '08:00',
      durationMinutes: 420,
      timeInBedMinutes: 450,
      durationSource: 'wearable_measured',
      source: 'healthkit',
      stages: { deepMin: 110 }, // only deep stage recorded
    }),
    makeValidSleep({
      sleepId: 'slp_mid_3',
      dateKey: addUtcDays(ref, -2),
      bedtimeHHMM: '23:30',
      wakeTimeHHMM: '07:00',
      durationMinutes: 420,
      timeInBedMinutes: 450,
      durationSource: 'estimated_from_bed_wake',
      source: 'manual',
      // no stages at all
    }),
    makeValidSleep({
      sleepId: 'slp_mid_4',
      dateKey: addUtcDays(ref, -3),
      bedtimeHHMM: '00:30',
      wakeTimeHHMM: '08:00',
      durationMinutes: 420,
      timeInBedMinutes: 450,
      durationSource: 'estimated_from_bed_wake',
      source: 'manual',
    }),
  ];

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs: [],
    waterLogs: [],
    sleepLogs,
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.ok(summary.sleep);
  // Circular mean of 23:30 & 00:30 must be 00:00 (NOT 12:00)
  assert.equal(summary.sleep.windows.d7.avgBedtimeHHMM, '00:00');
  assert.ok(summary.sleep.windows.d7.bedtimeStdMin !== null && summary.sleep.windows.d7.bedtimeStdMin < 40);
  assert.ok(summary.sleep.windows.d7.bedtimeResultantLength !== null && summary.sleep.windows.d7.bedtimeResultantLength > 0.9);

  // Stage averages only include sessions that recorded each specific stage
  assert.ok(summary.sleep.windows.d7.stages);
  assert.equal(summary.sleep.windows.d7.stages.sessionCount, 2);
  assert.equal(summary.sleep.windows.d7.stages.avgDeepMin, 100); // (90 + 110) / 2
  assert.equal(summary.sleep.windows.d7.stages.avgRemMin, 100); // only 1 session reported REM, NOT / 2 or / 4
  assert.equal(summary.sleep.windows.d7.stages.avgLightMin, 230);
  assert.equal(summary.sleep.windows.d7.stages.avgAwakeMin, 30);
});

test('15. Partial macro reporting preserves missing nutrients as absent/null and keeps explicit zeros', () => {
  const ref = '2026-06-30';
  const calorieLogs: CalorieLog[] = [
    {
      logId: 'mac_1',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Eggs & Toast',
      calories: 400,
      category: 'Breakfast',
      nutritionSource: 'label_reported',
      nutritionConfidence: 'high',
      macros: { proteinG: 20, sugarG: 0 }, // explicit zero sugar preserved
      macroSources: { sugarG: 'label_reported' },
    },
    {
      logId: 'mac_2',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Chicken Bowl',
      calories: 650,
      category: 'Lunch',
      nutritionSource: 'ai_estimated',
      nutritionConfidence: 'medium',
      macros: { proteinG: 40 },
    },
    {
      logId: 'mac_3',
      ownerId: 'u1',
      dateKey: addUtcDays(ref, -1),
      entryType: 'intake',
      label: 'Apple',
      calories: 95,
      category: 'Snack',
      // no macros, no nutritionSource
    },
    {
      logId: 'mac_4',
      ownerId: 'u1',
      dateKey: addUtcDays(ref, -1),
      entryType: 'intake',
      label: 'Soup',
      calories: 300,
      category: 'Dinner',
      nutritionSource: 'quick_preset',
      // no macros
    },
  ];

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs,
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.ok(summary.nutrition.macros);
  assert.ok(summary.nutrition.provenance);
  const m7 = summary.nutrition.macros.d7;
  assert.equal(m7.intakeLogCount, 4);
  assert.equal(m7.logsWithAnyMacro, 2);

  // Protein reported on 2/4 meals => coverage 50%, avg per reported = 30 (NOT 15)
  assert.ok(m7.byField.proteinG);
  assert.equal(m7.byField.proteinG.total, 60);
  assert.equal(m7.byField.proteinG.averagePerReported, 30);
  assert.equal(m7.byField.proteinG.reportedCount, 2);
  assert.equal(m7.byField.proteinG.missingCount, 2);
  assert.equal(m7.byField.proteinG.coveragePct, 50);
  assert.deepEqual(m7.byField.proteinG.sourceCounts, {
    label_reported: 1,
    ai_estimated: 1,
  });

  // Explicit zero sugar preserved
  assert.ok(m7.byField.sugarG);
  assert.equal(m7.byField.sugarG.total, 0);
  assert.equal(m7.byField.sugarG.reportedCount, 1);
  assert.equal(m7.byField.sugarG.missingCount, 3);

  // Unreported nutrients remain absent (never coerced to zero)
  assert.equal(m7.byField.sodiumMg, undefined);
  assert.equal(m7.byField.carbsG, undefined);

  // Record-level provenance separates estimated vs label/user-entered vs unspecified
  assert.equal(summary.nutrition.provenance.estimatedCount, 2); // ai_estimated + quick_preset
  assert.equal(summary.nutrition.provenance.labelOrUserEnteredCount, 1);
  assert.equal(summary.nutrition.provenance.unspecifiedCount, 1);
  assert.equal(summary.nutrition.provenance.confidence.high, 1);
  assert.equal(summary.nutrition.provenance.confidence.medium, 1);
});

test('16. Meal consumption timing uses only user_reported timestamps and aggregates food groups & ingredients', () => {
  const ref = '2026-06-30';
  const calorieLogs: CalorieLog[] = [
    {
      logId: 'tm_1',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Oatmeal',
      calories: 380,
      category: 'Breakfast',
      timeHHMM: '08:00',
      timeSource: 'user_reported',
      foodGroupTags: ['grains', 'fruit'],
      ingredients: ['Oats', 'Banana'],
    },
    {
      logId: 'tm_2',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Salmon Salad',
      calories: 620,
      category: 'Dinner',
      timeHHMM: '19:00',
      timeSource: 'user_reported',
      foodGroupTags: ['protein', 'vegetables'],
      ingredients: ['Salmon', 'Spinach'],
    },
    {
      logId: 'tm_logged',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Protein Bar',
      calories: 210,
      category: 'Snack',
      timeHHMM: '23:45',
      timeSource: 'logged_at', // MUST NOT pollute eating-window stats!
      foodGroupTags: ['protein'],
      ingredients: ['Oats'],
    },
    {
      logId: 'tm_est',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Yogurt',
      calories: 150,
      category: 'Snack',
      timeHHMM: '04:00',
      timeSource: 'estimated_slot', // MUST NOT pollute eating-window stats!
    },
    {
      logId: 'tm_none',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Apple',
      calories: 95,
      category: 'Snack',
    },
  ];

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs,
    waterLogs: [],
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.ok(summary.nutrition.timing);
  assert.ok(summary.nutrition.foodGroups);
  assert.ok(summary.nutrition.topIngredients);
  // Only 08:00 and 19:00 are user_reported (eating span = 660m, NOT 04:00..23:45!)
  assert.equal(summary.nutrition.timing.actualTimedMeals, 2);
  assert.equal(summary.nutrition.timing.estimatedOrLoggedOnlyMeals, 2);
  assert.equal(summary.nutrition.timing.untimedMeals, 1);
  assert.equal(summary.nutrition.timing.avgFirstMealHHMM, '08:00');
  assert.equal(summary.nutrition.timing.avgLastMealHHMM, '19:00');
  assert.equal(summary.nutrition.timing.avgEatingSpanMin, 660);
  assert.equal(summary.nutrition.timing.timedSpanDays, 1);
  assert.ok(summary.nutrition.timingNote.includes('2 user-reported'));
  assert.ok(summary.nutrition.timingNote.includes('2 logged/estimated excluded'));

  // Food groups & ingredients
  assert.equal(summary.nutrition.foodGroups[0].tag, 'protein');
  assert.equal(summary.nutrition.foodGroups[0].count, 2);
  assert.equal(summary.nutrition.topIngredients[0].name, 'Oats');
  assert.equal(summary.nutrition.topIngredients[0].count, 2);
});

test('17. Malformed, corrupted, duplicate, and future sleep/nutrition records are safely excluded without NaN', () => {
  const ref = '2026-06-30';
  const sleepLogs: SleepLog[] = [
    // Valid baseline record
    makeValidSleep({ sleepId: 'slp_ok', dateKey: ref }),
    // Duplicate sleepId must be ignored
    makeValidSleep({ sleepId: 'slp_ok', dateKey: ref, durationMinutes: 200 }),
    // Future date must be excluded
    makeValidSleep({ sleepId: 'slp_future', dateKey: addUtcDays(ref, 2) }),
    // Incompatible (manual, wearable_measured)
    makeValidSleep({
      sleepId: 'slp_bad_prov1',
      dateKey: ref,
      source: 'manual',
      durationSource: 'wearable_measured',
    }),
    // Incompatible (healthkit, user_reported) — policy enforced
    makeValidSleep({
      sleepId: 'slp_bad_prov2',
      dateKey: ref,
      source: 'healthkit',
      durationSource: 'user_reported',
    }),
    // Mismatched timeInBedMinutes vs bed/wake interval
    makeValidSleep({
      sleepId: 'slp_bad_bed',
      dateKey: ref,
      timeInBedMinutes: 999,
    }),
    // Corrupted non-finite duration
    makeValidSleep({
      sleepId: 'slp_bad_nan',
      dateKey: ref,
      durationMinutes: Number.NaN,
    }),
  ];

  const calorieLogs: CalorieLog[] = [
    {
      logId: 'nut_ok',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Valid Meal',
      calories: 500,
      category: 'Lunch',
    },
    {
      logId: 'nut_nan',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'NaN Meal',
      calories: Number.NaN,
      category: 'Lunch',
    },
    {
      logId: 'nut_neg',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Negative Meal',
      calories: -100,
      category: 'Lunch',
    },
    {
      logId: 'nut_unpaired_time',
      ownerId: 'u1',
      dateKey: ref,
      entryType: 'intake',
      label: 'Unpaired Time Meal',
      calories: 300,
      category: 'Dinner',
      timeHHMM: '18:00',
      // missing timeSource!
    },
    {
      logId: 'nut_bad_date',
      ownerId: 'u1',
      dateKey: '2026-02-31',
      entryType: 'intake',
      label: 'Invalid Date Meal',
      calories: 400,
      category: 'Breakfast',
    },
  ];

  const summary = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: {},
    calorieLogs,
    waterLogs: [],
    sleepLogs,
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.ok(summary.sleep);
  assert.equal(summary.dataQuality.recordCounts.sleepOvernight, 1);
  assert.equal(summary.dataQuality.incompleteRecords.invalidSleepLogs, 4);
  assert.equal(summary.sleep.windows.d7.avgDurationMin, 432);

  assert.equal(summary.dataQuality.recordCounts.meals, 1);
  assert.equal(summary.dataQuality.incompleteRecords.invalidNutritionLogs, 4);
  assert.equal(summary.nutrition.windows.d7.avgDailyKcal, 500);
  assert.ok(!JSON.stringify(summary).includes('NaN'));
});

test('18. Descriptive recovery synthesis reports balanced and attention patterns without diagnoses or causal claims', () => {
  const ref = '2026-06-30';
  const balancedSnaps: Record<string, DailySnapshot> = {};
  const balancedSleep: SleepLog[] = [];
  const balancedMeals: CalorieLog[] = [];
  for (let i = 0; i < 6; i += 1) {
    const dk = addUtcDays(ref, -i);
    balancedSnaps[dk] = makeSnapshot(dk, { totalSteps: 8500, restingHeartRate: 60 });
    balancedSleep.push(
      makeValidSleep({
        sleepId: `bal_${i}`,
        dateKey: dk,
        bedtimeHHMM: '23:00',
        wakeTimeHHMM: '07:00',
        durationMinutes: 450,
        timeInBedMinutes: 480,
        durationSource: 'wearable_measured',
        source: 'healthkit',
      })
    );
    balancedMeals.push({
      logId: `bal_m_${i}`,
      ownerId: 'u1',
      dateKey: dk,
      entryType: 'intake',
      label: 'Balanced Dinner',
      calories: 1900,
      category: 'Dinner',
    });
  }

  const balanced = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: balancedSnaps,
    calorieLogs: balancedMeals,
    waterLogs: [],
    sleepLogs: balancedSleep,
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.ok(balanced.recovery);
  assert.equal(balanced.recovery.confidence, 'consistent');
  assert.equal(balanced.recovery.status, 'balanced_pattern');
  assert.ok(balanced.recovery.indicators.some((s) => s.includes('Steady 7d overnight average')));
  assert.ok(!/diagnos|causes|caused|disease|insomnia/i.test(balanced.recovery.indicators.join(' ')));

  // Attention pattern: short sleep + wide bedtime spread + late-night screen overlap
  const attnSnaps: Record<string, DailySnapshot> = {};
  const attnSleep: SleepLog[] = [];
  for (let i = 0; i < 5; i += 1) {
    const dk = addUtcDays(ref, -i);
    const hourlyScreen = new Array<number>(24).fill(5);
    hourlyScreen[23] = 40;
    attnSnaps[dk] = makeSnapshot(dk, {
      totalSteps: 5000,
      totalScreenMinutes: 260,
      hourlyScreenMinutes: hourlyScreen,
    });
    attnSleep.push(
      makeValidSleep({
        sleepId: `attn_${i}`,
        dateKey: dk,
        bedtimeHHMM: i % 2 === 0 ? '22:00' : '02:00',
        wakeTimeHHMM: i % 2 === 0 ? '03:30' : '07:30',
        durationMinutes: 310,
        timeInBedMinutes: 330,
        durationSource: 'estimated_from_bed_wake',
        source: 'manual',
      })
    );
  }
  const attention = buildLongitudinalLifestyleSummary({
    referenceDateKey: ref,
    allSnapshots: attnSnaps,
    calorieLogs: [],
    waterLogs: [],
    sleepLogs: attnSleep,
    settings: DEFAULT_LIMIT_SETTINGS,
  });

  assert.ok(attention.recovery);
  assert.equal(attention.recovery.status, 'attention_pattern');
  assert.ok(attention.recovery.indicators.some((s) => s.includes('Short 7d overnight average')));
  assert.ok(attention.recovery.indicators.some((s) => s.includes('Late-night screen activity')));
  assert.ok(!/diagnos|causes|caused|disease|insomnia/i.test(attention.recovery.indicators.join(' ')));
});
