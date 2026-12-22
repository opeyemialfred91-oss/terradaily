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
  assert.ok(byteSize >= 1000 && byteSize <= 4096, `Expected compact JSON (~2-4KB), got ${byteSize} bytes`);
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
