import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from '../../server.ts';
import type { LlmProvider } from './index.ts';

async function startTestServer(app: ReturnType<typeof createApiApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function makeMockProvider(
  providerId: 'gemini' | 'openai',
  captured: { prompt?: string; systemInstruction?: string },
  returnEntries: unknown[]
): LlmProvider {
  return {
    id: providerId,
    defaultModel: `mock-${providerId}`,
    capabilities: {
      structuredJson: true,
      chatWithTools: true,
      decisionClassification: false,
      audioTranscription: false,
      speechSynthesis: false,
      webSearch: false,
      urlContext: false,
    },
    async generateText() {
      return '';
    },
    async generateStructuredJson<T extends Record<string, unknown>>(input: {
      prompt?: string;
      systemInstruction?: string;
    }) {
      captured.prompt = input.prompt;
      captured.systemInstruction = input.systemInstruction;
      return {
        summary: 'Balanced meals paced evenly through the day.',
        entries: returnEntries,
      } as unknown as T;
    },
    async generateChatWithTools() {
      return {
        text: '',
        sources: [],
        webSearchUsed: false,
        urlContextUsed: false,
        model: `mock-${providerId}`,
      };
    },
    async transcribeAudio() {
      return { text: '', model: `mock-${providerId}` };
    },
    async synthesizeSpeech() {
      return { audioBase64: '', mimeType: 'audio/wav', model: `mock-${providerId}` };
    },
  };
}

test('POST /api/sage/meal-timetable rejects unauthenticated requests', async () => {
  const captured: { prompt?: string; systemInstruction?: string } = {};
  const app = createApiApp({
    aiProvider: makeMockProvider('gemini', captured, []),
    authVerifier: {
      verifyIdToken: async () => {
        throw new Error('missing');
      },
    },
  });
  const srv = await startTestServer(app);
  try {
    const res = await fetch(`${srv.baseUrl}/api/sage/meal-timetable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'day', dayOfWeek: 1, goalMode: 'maintain' }),
    });
    assert.equal(res.status, 401);
  } finally {
    await srv.close();
  }
});

test('POST /api/sage/meal-timetable enforces teen nutritional safeguard and silent country context', async () => {
  const captured: { prompt?: string; systemInstruction?: string } = {};
  const mockEntries = [
    {
      dayOfWeek: 1,
      mealSlot: 'Breakfast',
      timeHHMM: '07:30',
      title: 'Pap and akara',
      estimatedCalories: 300,
      portion: '1 bowl + 3 pieces',
      notes: '',
    },
    {
      dayOfWeek: 1,
      mealSlot: 'Lunch',
      timeHHMM: '13:00',
      title: 'Jollof rice and grilled chicken',
      estimatedCalories: 350,
      portion: '1 plate',
      notes: '',
    },
    {
      dayOfWeek: 1,
      mealSlot: 'Snack',
      timeHHMM: '16:00',
      title: 'Roasted groundnuts and banana',
      estimatedCalories: 150,
      portion: '1 handful',
      notes: '',
    },
    {
      dayOfWeek: 1,
      mealSlot: 'Dinner',
      timeHHMM: '19:00',
      title: 'Beans porridge and plantain',
      estimatedCalories: 200,
      portion: '1 bowl',
      notes: '',
    },
  ];

  const app = createApiApp({
    aiProvider: makeMockProvider('gemini', captured, mockEntries),
    authVerifier: {
      verifyIdToken: async () => ({
        uid: 'teen_user_1',
        email_verified: true,
      }),
    },
  });
  const srv = await startTestServer(app);
  try {
    const res = await fetch(`${srv.baseUrl}/api/sage/meal-timetable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token',
      },
      body: JSON.stringify({
        scope: 'day',
        dayOfWeek: 1,
        goalMode: 'reduce',
        bmrKcal: 1500,
        preferredName: 'Tobi',
        profile: {
          weightKg: 58,
          heightCm: 168,
          waistCm: 70,
          hipCm: 88,
          age: 15,
          sex: 'male',
          weatherCity: 'Lagos, Nigeria',
        },
      }),
    });

    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      safeguard: {
        ageTier: string;
        effectiveGoal: string;
        goalWasAdjusted: boolean;
        safeFloorKcal: number;
      };
      entries: Array<{
        ownerId: string;
        goalMode: string;
        estimatedCalories: number;
        reminderEnabled: boolean;
      }>;
    };

    // Teen deficit request must be overridden to maintain
    assert.equal(data.safeguard.ageTier, 'teen');
    assert.equal(data.safeguard.effectiveGoal, 'maintain');
    assert.equal(data.safeguard.goalWasAdjusted, true);

    // Every returned entry is owned by verified user with effectiveGoal and reminder enabled
    assert.equal(data.entries.length, 4);
    for (const e of data.entries) {
      assert.equal(e.ownerId, 'teen_user_1');
      assert.equal(e.goalMode, 'maintain');
      assert.equal(e.reminderEnabled, true);
    }

    // Low model output (1000 kcal total) must be scaled up to safe teen floor (>= 1600 kcal)
    const totalKcal = data.entries.reduce((s, e) => s + e.estimatedCalories, 0);
    assert.ok(totalKcal >= data.safeguard.safeFloorKcal);

    // Prompt passes location context silently & instructs model not to mention localization
    assert.match(captured.prompt || '', /Lagos, Nigeria/);
    assert.match(captured.systemInstruction || '', /Never mention, explain, or announce/i);
    assert.match(captured.systemInstruction || '', /teenager/i);
  } finally {
    await srv.close();
  }
});

test('POST /api/sage/meal-timetable generates full adult weekly plan via OpenAI provider', async () => {
  const captured: { prompt?: string; systemInstruction?: string } = {};
  const weekDays = [1, 2, 3, 4, 5, 6, 0];
  const entries = weekDays.flatMap((d) => [
    {
      dayOfWeek: d,
      mealSlot: 'Breakfast',
      timeHHMM: '08:00',
      title: `Oats bowl day ${d}`,
      estimatedCalories: 420,
      portion: '1 bowl',
      notes: '',
    },
    {
      dayOfWeek: d,
      mealSlot: 'Lunch',
      timeHHMM: '13:00',
      title: `Rice and chicken day ${d}`,
      estimatedCalories: 620,
      portion: '1 plate',
      notes: '',
    },
  ]);

  const app = createApiApp({
    aiProvider: makeMockProvider('openai', captured, entries),
    authVerifier: {
      verifyIdToken: async () => ({
        uid: 'adult_user_1',
        email_verified: true,
      }),
    },
  });
  const srv = await startTestServer(app);
  try {
    const res = await fetch(`${srv.baseUrl}/api/sage/meal-timetable`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-token',
      },
      body: JSON.stringify({
        scope: 'week',
        goalMode: 'reduce',
        bmrKcal: 1650,
        profile: {
          weightKg: 78,
          heightCm: 175,
          waistCm: 86,
          hipCm: 98,
          age: 32,
          sex: 'male',
          weatherCity: 'London, UK',
        },
      }),
    });

    assert.equal(res.status, 200);
    const data = (await res.json()) as {
      safeguard: { ageTier: string; effectiveGoal: string };
      entries: Array<{ dayOfWeek: number; goalMode: string }>;
    };
    assert.equal(data.safeguard.ageTier, 'adult');
    assert.equal(data.safeguard.effectiveGoal, 'reduce');
    assert.equal(data.entries.length, 14);
    assert.equal(new Set(data.entries.map((e) => e.dayOfWeek)).size, 7);
    assert.ok(data.entries.every((e) => e.goalMode === 'reduce'));
  } finally {
    await srv.close();
  }
});
