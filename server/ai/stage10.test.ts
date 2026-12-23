import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { GoogleGenAI } from '@google/genai';
import type OpenAI from 'openai';
import {
  buildTelemetrySlice,
  createApiApp,
  formatLongitudinalSummaryText,
  formatTelemetrySummary,
  sanitizeLongitudinalSummary,
  sanitizeTelemetryPayload,
} from '../../server.ts';
import {
  AiProviderError,
  GeminiAdapter,
  OpenAIAdapter,
  createLlmProvider,
  getProviderHealthStatus,
  resolveAiProviderId,
  runSageDecisionTriage,
  toGeminiSchema,
  toOpenAIStrictSchema,
  type LlmProvider,
} from './index.ts';

function sampleTelemetry() {
  return {
    preferredName: 'Sam',
    dateKey: '2026-12-22',
    bmi: 22.8,
    bmiCategory: 'Normal',
    whr: 0.82,
    whrRisk: 'Low',
    bmrKcal: 1620,
    weightKg: 70,
    heightCm: 175,
    waistCm: 78,
    hipCm: 95,
    age: 31,
    sex: 'male' as const,
    caloriesTaken: 1450,
    stepCaloriesBurnt: 280,
    workoutCaloriesBurnt: 220,
    totalCaloriesBurnt: 2120,
    netCalories: -670,
    totalSteps: 6400,
    dailyStepGoal: 8000,
    waterIntakeMl: 1500,
    dailyWaterGoalMl: 2500,
    activeMinutes: 42,
    distanceKm: 4.8,
    avgHeartRate: 76,
    restingHeartRate: 62,
    liveHeartRate: null,
    totalScreenMinutes: 145,
    dailyScreenLimitMin: 270,
    continuousScreenMinutes: 25,
    totalMobileDataMb: 420,
    dailyDataCapMb: 2048,
    weeklyAvgSteps: 6900,
    weeklyAvgScreenMin: 160,
    topApps: [{ name: 'Terra Daily', category: 'Health', screenMinutes: 18, mobileDataMb: 12 }],
    flaggedMetrics: ['Hydration below midday target'],
  };
}

async function startTestServer(app: ReturnType<typeof createApiApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function postJson(
  baseUrl: string,
  path: string,
  body: unknown,
  headers: Record<string, string> = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

test('Provider selection defaults to Gemini, switches cleanly to OpenAI, and rejects invalid provider', () => {
  assert.equal(resolveAiProviderId({}), 'gemini');
  assert.equal(resolveAiProviderId({ AI_PROVIDER: '' }), 'gemini');
  assert.equal(resolveAiProviderId({ AI_PROVIDER: 'GEMINI' }), 'gemini');
  assert.equal(resolveAiProviderId({ AI_PROVIDER: 'openai' }), 'openai');

  assert.throws(
    () => resolveAiProviderId({ AI_PROVIDER: 'unknown_provider' }),
    (err: unknown) => err instanceof AiProviderError && err.code === 'invalid_ai_provider' && err.status === 503
  );

  const defaultProvider = createLlmProvider({ env: {} });
  assert.equal(defaultProvider.id, 'gemini');
  assert.equal(defaultProvider.defaultModel, 'gemini-3.5-flash-lite');

  const openaiProvider = createLlmProvider({
    env: { AI_PROVIDER: 'openai', AI_OPENAI_TEXT_MODEL: 'gpt-4o' },
  });
  assert.equal(openaiProvider.id, 'openai');
  assert.equal(openaiProvider.defaultModel, 'gpt-4o');

  const invalidHealth = getProviderHealthStatus({ AI_PROVIDER: 'bad_val', GEMINI_API_KEY: 'test' });
  assert.equal(invalidHealth.providerValid, false);
  assert.equal(invalidHealth.activeProviderConfigured, false);
  assert.equal(invalidHealth.geminiConfigured, true);
});

test('Missing API keys fail cleanly with 503 configuration errors without exposing keys', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    const gemini = new GeminiAdapter({ apiKey: '' });
    await assert.rejects(
      () => gemini.generateText({ prompt: 'Hello' }),
      (err: unknown) =>
        err instanceof AiProviderError &&
        err.status === 503 &&
        err.code === 'provider_not_configured' &&
        err.message.includes('GEMINI_API_KEY')
    );

    const openai = new OpenAIAdapter({ apiKey: '' });
    await assert.rejects(
      () => openai.generateText({ prompt: 'Hello' }),
      (err: unknown) =>
        err instanceof AiProviderError &&
        err.status === 503 &&
        err.code === 'provider_not_configured' &&
        err.message.includes('OPENAI_API_KEY')
    );
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
  }
});

test('GeminiAdapter supports structured JSON, tool calling, grounding sources, STT, and TTS with mocked SDK client', async () => {
  let step = 0;
  const fakeClient = {
    models: {
      generateContent: async (req: Record<string, unknown>) => {
        if ((req.config as Record<string, unknown>)?.responseMimeType === 'application/json') {
          return { text: '```json\n{"ok": true, "score": 9}\n```' };
        }
        step++;
        if (step === 1) {
          return {
            text: '',
            functionCalls: [
              { id: 'fc_1', name: 'inspect_terra_telemetry', args: { section: 'all' } },
            ],
            candidates: [
              {
                content: { role: 'model', parts: [{ text: 'calling tool' }] },
                groundingMetadata: {
                  groundingChunks: [
                    { web: { uri: 'https://example.org/hydration', title: 'Hydration Guide' } },
                  ],
                },
              },
            ],
          };
        }
        return { text: 'Here is your personalized guidance.' };
      },
    },
  } as unknown as GoogleGenAI;

  const fakeBetaClient = {
    interactions: {
      create: async (req: Record<string, unknown>) => {
        if (req.response_format) {
          return { output_audio: { data: 'UklGRg==' } };
        }
        return { output_text: 'I walked twenty minutes today' };
      },
    },
    models: {
      generateContent: async () => ({ text: 'fallback transcription' }),
    },
  } as unknown as GoogleGenAI;

  const gemini = new GeminiAdapter({
    apiKey: 'fake-gemini-key',
    client: fakeClient,
    betaClient: fakeBetaClient,
  });

  const structured = await gemini.generateStructuredJson<{ ok: boolean; score: number }>({
    schemaName: 'sample',
    schema: {
      type: 'object',
      properties: { ok: { type: 'boolean' }, score: { type: 'integer' } },
      required: ['ok', 'score'],
    },
    prompt: 'Test JSON',
  });
  assert.deepEqual(structured, { ok: true, score: 9 });

  const toolCallsSeen: string[] = [];
  const chatRes = await gemini.generateChatWithTools({
    messages: [{ role: 'user', text: 'Check my vitals from https://example.org' }],
    systemInstruction: 'Be helpful.',
    tools: [
      {
        name: 'inspect_terra_telemetry',
        description: 'Inspect vitals',
        parameters: {
          type: 'object',
          properties: { section: { type: 'string' } },
          required: ['section'],
        },
      },
    ],
    enableWebSearch: true,
    enableUrlContext: true,
    onToolCall: (call) => {
      toolCallsSeen.push(call.name);
      return { steps: 6400 };
    },
  });
  assert.equal(chatRes.text, 'Here is your personalized guidance.');
  assert.deepEqual(toolCallsSeen, ['inspect_terra_telemetry']);
  assert.equal(chatRes.webSearchUsed, true);
  assert.equal(chatRes.urlContextUsed, true);
  assert.equal(chatRes.sources[0]?.uri, 'https://example.org/hydration');

  const stt = await gemini.transcribeAudio({ audioBase64: 'AAAA', mimeType: 'audio/webm' });
  assert.equal(stt.text, 'I walked twenty minutes today');

  const tts = await gemini.synthesizeSpeech({ text: 'Keep sipping water today.' });
  assert.equal(tts.audioBase64, 'UklGRg==');
  assert.equal(tts.mimeType, 'audio/wav');

  // Verify schema mapping
  const gemSchema = toGeminiSchema({
    type: 'object',
    properties: { count: { type: 'integer' } },
    required: ['count'],
  });
  assert.equal(gemSchema.type, 'OBJECT');
});

test('OpenAIAdapter supports strict structured JSON, function calling, audio, and explicit unsupported web capabilities', async () => {
  let chatStep = 0;
  let capturedSchemaFormat: Record<string, unknown> | undefined;

  const fakeOpenAiClient = {
    chat: {
      completions: {
        create: async (req: Record<string, unknown>) => {
          if (req.response_format) {
            capturedSchemaFormat = req.response_format as Record<string, unknown>;
            return {
              choices: [{ message: { content: '{"estimatedCalories": 320, "note": "ok"}' } }],
            };
          }
          chatStep++;
          if (chatStep === 1 && Array.isArray(req.tools) && req.tools.length > 0) {
            return {
              choices: [
                {
                  message: {
                    role: 'assistant',
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_oai_1',
                        type: 'function',
                        function: {
                          name: 'propose_app_action',
                          arguments: JSON.stringify({
                            kind: 'log_water',
                            buttonLabel: 'Log 250 ml Water',
                            amountMl: 250,
                          }),
                        },
                      },
                    ],
                  },
                },
              ],
            };
          }
          return {
            choices: [{ message: { content: 'Tap the button below to log your water.' } }],
          };
        },
      },
    },
    audio: {
      transcriptions: {
        create: async () => ({ text: 'OpenAI transcribed check-in' }),
      },
      speech: {
        create: async () => ({
          arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer,
        }),
      },
    },
  } as unknown as OpenAI;

  const openai = new OpenAIAdapter({
    apiKey: 'fake-openai-key',
    client: fakeOpenAiClient,
  });

  assert.equal(openai.capabilities.webSearch, false);
  assert.equal(openai.capabilities.urlContext, false);
  assert.equal(openai.capabilities.structuredJson, true);
  assert.equal(openai.capabilities.chatWithTools, true);

  const strictCheck = toOpenAIStrictSchema({
    type: 'object',
    properties: { estimatedCalories: { type: 'integer' }, note: { type: 'string' } },
    required: ['estimatedCalories'],
  });
  assert.equal(strictCheck.additionalProperties, false);
  assert.deepEqual(strictCheck.required, ['estimatedCalories', 'note']);

  const jsonOut = await openai.generateStructuredJson<{ estimatedCalories: number }>({
    schemaName: 'cal_test',
    schema: {
      type: 'object',
      properties: { estimatedCalories: { type: 'integer' }, note: { type: 'string' } },
      required: ['estimatedCalories', 'note'],
    },
    prompt: 'Estimate oatmeal',
  });
  assert.equal(jsonOut.estimatedCalories, 320);
  assert.equal((capturedSchemaFormat as { type?: string })?.type, 'json_schema');

  const toolResult = await openai.generateChatWithTools({
    messages: [{ role: 'user', text: 'Log 250ml water for me' }],
    systemInstruction: 'Use propose_app_action.',
    tools: [
      {
        name: 'propose_app_action',
        description: 'Propose button',
        parameters: {
          type: 'object',
          properties: { kind: { type: 'string' }, buttonLabel: { type: 'string' } },
          required: ['kind', 'buttonLabel'],
        },
      },
    ],
    enableWebSearch: true,
    onToolCall: (call) => ({ queued: call.name === 'propose_app_action' }),
  });
  assert.equal(toolResult.text, 'Tap the button below to log your water.');
  assert.equal(toolResult.webSearchUsed, false);
  assert.deepEqual(toolResult.sources, []);

  // Strict capability enforcement rejects unsupported Gemini-only web tools cleanly with 501
  await assert.rejects(
    () =>
      openai.generateChatWithTools({
        messages: [{ role: 'user', text: 'Search latest news' }],
        systemInstruction: 'Search.',
        tools: [],
        enableWebSearch: true,
        strictCapabilities: true,
        onToolCall: () => ({}),
      }),
    (err: unknown) => err instanceof AiProviderError && err.status === 501 && err.code === 'capability_unsupported'
  );

  const stt = await openai.transcribeAudio({ audioBase64: 'AAAA', mimeType: 'audio/mp3' });
  assert.equal(stt.text, 'OpenAI transcribed check-in');

  const tts = await openai.synthesizeSpeech({ text: 'Steady pace ahead.' });
  assert.equal(tts.audioBase64, Buffer.from([1, 2, 3, 4]).toString('base64'));
  assert.equal(tts.mimeType, 'audio/wav');
});

test('Decision router works provider-independently across Gemini/OpenAI, fast-paths Sanctuary, and falls back safely', async () => {
  let calledClassifier = false;
  const mockProvider: LlmProvider = {
    id: 'openai',
    defaultModel: 'gpt-4o-mini',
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
    generateStructuredJson: async <T extends Record<string, unknown>>() => {
      calledClassifier = true;
      return {
        primaryAgent: 'nutrition_fitness',
        needsLiveWeb: false,
        humorAppropriate: true,
        symptomUrgency: 0,
        confidence: 0.92,
      } as unknown as T;
    },
    generateChatWithTools: async () => ({
      text: 'ok',
      sources: [],
      webSearchUsed: false,
      urlContextUsed: false,
      model: 'gpt-4o-mini',
    }),
    transcribeAudio: async () => ({ text: 'ok', model: 'gpt-4o-mini-transcribe' }),
    synthesizeSpeech: async () => ({ audioBase64: 'AA==', mimeType: 'audio/wav', model: 'gpt-4o-mini-tts' }),
  };

  // Sanctuary greeting fast-path avoids extra roundtrip
  const greetingTriage = await runSageDecisionTriage(
    mockProvider,
    'Hey Sage, how is my morning going?',
    { flaggedMetrics: [], totalSteps: 2000, totalScreenMinutes: 30 },
    'sanctuary'
  );
  assert.equal(greetingTriage.primaryAgent, 'general_advisor');
  assert.equal(calledClassifier, false);

  // Regular food message routes via structured classification
  const foodTriage = await runSageDecisionTriage(
    mockProvider,
    'How many calories are in 6 spoons of jollof rice?',
    { flaggedMetrics: [], totalSteps: 2000, totalScreenMinutes: 30 },
    'health'
  );
  assert.equal(calledClassifier, true);
  assert.equal(foodTriage.primaryAgent, 'nutrition_fitness');
  assert.equal(foodTriage.symptomUrgency, 0);

  // Failing classifier triggers deterministic safe fallback + urgency guardrails
  const failingProvider: LlmProvider = {
    ...mockProvider,
    generateStructuredJson: async () => {
      throw new Error('Classifier timeout');
    },
  };
  const urgentFallback = await runSageDecisionTriage(
    failingProvider,
    'I have severe chest pain and feel dizzy',
    { flaggedMetrics: [], totalSteps: 100, totalScreenMinutes: 10 },
    'health'
  );
  assert.equal(urgentFallback.primaryAgent, 'health_clinician');
  assert.equal(urgentFallback.symptomUrgency, 3);
  assert.equal(urgentFallback.humorAppropriate, false);
});

function buildMockProviderForRoutes(id: 'gemini' | 'openai'): LlmProvider {
  return {
    id,
    defaultModel: id === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini',
    capabilities: {
      structuredJson: true,
      chatWithTools: true,
      decisionClassification: true,
      audioTranscription: true,
      speechSynthesis: true,
      webSearch: id === 'gemini',
      urlContext: id === 'gemini',
    },
    generateText: async () => `Mock ${id} guidance text`,
    generateStructuredJson: async <T extends Record<string, unknown>>(params: {
      schemaName: string;
    }) => {
      if (params.schemaName === 'sage_decision_triage') {
        return {
          primaryAgent: 'nutrition_fitness',
          needsLiveWeb: true,
          humorAppropriate: true,
          symptomUrgency: 0,
          confidence: 0.9,
        } as unknown as T;
      }
      if (params.schemaName === 'sage_health_analysis') {
        return {
          overallStatus: 'attention',
          headline: 'Drink a glass of water soon',
          summary: 'Your activity looks steady today, and adding water will help energy.',
          detectedFlags: [
            { metric: 'Hydration', observation: 'Slightly behind midday fluid target.', severity: 'warning' },
          ],
          doMore: ['Sip plain water', 'Take a short stretch walk'],
          doLess: ['Skip extra sweet drinks'],
          symptomFollowUpQuestions: ['Have you felt thirsty or tired this afternoon?'],
          professionalReminder: 'Check with a doctor if you feel unwell.',
        } as unknown as T;
      }
      if (params.schemaName === 'sage_estimate_calories') {
        return {
          caloriesPerPortion: 32,
          estimatedCalories: 256,
          normalizedFoodLabel: 'Jollof rice (8 spoons)',
          portionSummary: '~32 kcal per spoon × 8 spoons = 256 kcal.',
          confidence: 'high',
        } as unknown as T;
      }
      if (params.schemaName === 'sage_organize_meals') {
        return {
          organizationNote: 'Split lunch rice and chicken cleanly.',
          items: [
            {
              food: 'Jollof rice',
              portionCount: 8,
              portionUnit: 'spoons',
              customUnit: '',
              dateKey: '2026-12-22',
              category: 'Lunch',
              intakeStage: 'current',
              timingLabel: 'Current · Lunch',
              knownCalories: 0,
              caloriesScope: 'total',
              needsPortion: false,
            },
          ],
        } as unknown as T;
      }
      if (params.schemaName === 'sage_estimate_calories_batch') {
        return {
          results: [
            {
              id: 'b1',
              caloriesPerPortion: 32,
              estimatedCalories: 256,
              normalizedFoodLabel: 'Jollof rice (8 spoons)',
              portionSummary: '~32 kcal × 8 spoons = 256 kcal.',
              confidence: 'high',
            },
          ],
        } as unknown as T;
      }
      return {} as T;
    },
    generateChatWithTools: async (params) => {
      await params.onToolCall({ name: 'inspect_terra_telemetry', args: { section: 'nutrition_calories_hydration' } });
      await params.onToolCall({
        name: 'propose_app_action',
        args: { kind: 'log_water', buttonLabel: 'Log 250 ml Water', amountMl: 250 },
      });
      return {
        text: `Sage (${id}) checked your hydration and added a 1-tap water button.`,
        sources: params.enableWebSearch ? [{ title: 'Source', uri: 'https://example.com' }] : [],
        webSearchUsed: Boolean(params.enableWebSearch),
        urlContextUsed: Boolean(params.enableUrlContext),
        model: id === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini',
      };
    },
    transcribeAudio: async () => ({ text: `Transcribed via ${id}`, model: 'stt-model' }),
    synthesizeSpeech: async () => ({ audioBase64: 'UklGRg==', mimeType: 'audio/wav', model: 'tts-model' }),
  };
}

for (const providerId of ['gemini', 'openai'] as const) {
  test(`All 7 Sage endpoints + Lamy speak + health preserve full contracts under ${providerId}`, async () => {
    const app = createApiApp({
      aiProvider: buildMockProviderForRoutes(providerId),
      authVerifier: {
        verifyIdToken: async () => ({ uid: 'test-uid-1', email_verified: true }),
      },
    });
    const srv = await startTestServer(app);
    const authHeaders = { Authorization: 'Bearer valid-test-token' };

    try {
      // 1. /api/advisor/analyze
      const analyze = await postJson(
        srv.baseUrl,
        '/api/advisor/analyze',
        { telemetry: sampleTelemetry() },
        authHeaders
      );
      assert.equal(analyze.status, 200);
      assert.equal((analyze.json.analysis as { overallStatus: string }).overallStatus, 'attention');

      // 2. /api/advisor/chat (with tool calling + capability-aware web grounding fallback)
      const chat = await postJson(
        srv.baseUrl,
        '/api/advisor/chat',
        {
          telemetry: sampleTelemetry(),
          messages: [{ role: 'user', text: 'Latest news on hydration and help me log water' }],
          chatScope: 'health',
        },
        authHeaders
      );
      assert.equal(chat.status, 200);
      assert(String(chat.json.reply).includes(providerId));
      assert.equal((chat.json.proposedActions as Array<{ kind: string }>)[0]?.kind, 'log_water');
      if (providerId === 'gemini') {
        assert.equal((chat.json.sources as unknown[]).length, 1);
      } else {
        assert.equal((chat.json.sources as unknown[]).length, 0);
      }

      // 3. /api/sage/estimate-calories
      const cal = await postJson(
        srv.baseUrl,
        '/api/sage/estimate-calories',
        { food: 'Jollof rice', portion: '8 spoons', portionCount: 8, portionUnit: 'spoons' },
        authHeaders
      );
      assert.equal(cal.status, 200);
      assert.equal((cal.json.estimate as { estimatedCalories: number }).estimatedCalories, 256);

      // 4. /api/sage/organize-meals
      const org = await postJson(
        srv.baseUrl,
        '/api/sage/organize-meals',
        { rawText: '8 spoons of jollof rice for lunch', selectedDate: '2026-12-22' },
        authHeaders
      );
      assert.equal(org.status, 200);
      assert.equal((org.json.items as Array<{ food: string }>)[0]?.food, 'Jollof rice');

      // 5. /api/sage/estimate-calories-batch
      const batch = await postJson(
        srv.baseUrl,
        '/api/sage/estimate-calories-batch',
        {
          items: [
            { id: 'b1', food: 'Jollof rice', portion: '8 spoons', portionCount: 8, portionUnit: 'spoons' },
            {
              id: 'b2',
              food: 'Protein bar',
              portion: '2 packs',
              portionCount: 2,
              portionUnit: 'packs',
              knownCalories: 150,
              caloriesScope: 'per_portion',
            },
          ],
        },
        authHeaders
      );
      assert.equal(batch.status, 200);
      const batchResults = batch.json.results as Array<{ id: string; estimatedCalories: number }>;
      assert.equal(batchResults.length, 2);
      assert.equal(batchResults[0].estimatedCalories, 256);
      assert.equal(batchResults[1].estimatedCalories, 300);

      // 6. /api/sage/transcribe
      const stt = await postJson(
        srv.baseUrl,
        '/api/sage/transcribe',
        { audioBase64: 'AAAA', mimeType: 'audio/webm' },
        authHeaders
      );
      assert.equal(stt.status, 200);
      assert.equal(stt.json.text, `Transcribed via ${providerId}`);

      // 7. /api/sage/speak
      const tts = await postJson(
        srv.baseUrl,
        '/api/sage/speak',
        { text: 'Good evening Sam!' },
        authHeaders
      );
      assert.equal(tts.status, 200);
      assert.equal(tts.json.audioBase64, 'UklGRg==');
      assert.equal(tts.json.mimeType, 'audio/wav');

      // Lamy speak
      const lamyTts = await postJson(
        srv.baseUrl,
        '/api/lamy/speak',
        { text: 'Turn left onto Oak Street.' },
        authHeaders
      );
      assert.equal(lamyTts.status, 200);
      assert.equal(lamyTts.json.mimeType, 'audio/wav');
    } finally {
      await srv.close();
    }
  });
}

test('Unsupported audio capabilities return clean 501 errors on Sage audio endpoints', async () => {
  const limitedProvider: LlmProvider = {
    ...buildMockProviderForRoutes('openai'),
    capabilities: {
      structuredJson: true,
      chatWithTools: true,
      decisionClassification: true,
      audioTranscription: false,
      speechSynthesis: false,
      webSearch: false,
      urlContext: false,
    },
  };
  const app = createApiApp({
    aiProvider: limitedProvider,
    authVerifier: { verifyIdToken: async () => ({ uid: 'u1', email_verified: true }) },
  });
  const srv = await startTestServer(app);
  try {
    const stt = await postJson(
      srv.baseUrl,
      '/api/sage/transcribe',
      { audioBase64: 'AAAA', mimeType: 'audio/webm' },
      { Authorization: 'Bearer tok' }
    );
    assert.equal(stt.status, 501);

    const speak = await postJson(
      srv.baseUrl,
      '/api/sage/speak',
      { text: 'Hello' },
      { Authorization: 'Bearer tok' }
    );
    assert.equal(speak.status, 501);
  } finally {
    await srv.close();
  }
});

test('Security regression: Firebase Auth, email_verified, App Check, payload validation, and /api/health', async () => {
  const prevAppCheck = process.env.ENFORCE_APP_CHECK;
  try {
    process.env.ENFORCE_APP_CHECK = 'true';
    const app = createApiApp({
      aiProvider: buildMockProviderForRoutes('gemini'),
      authVerifier: {
        verifyIdToken: async (token) => {
          if (token === 'unverified') return { uid: 'u2', email_verified: false };
          if (token === 'verified') return { uid: 'u1', email_verified: true };
          throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
        },
      },
      appCheckVerifier: {
        verifyToken: async () => ({ appId: 'app1' }),
      },
    });
    const srv = await startTestServer(app);
    try {
      // Missing token -> 401
      const noAuth = await postJson(srv.baseUrl, '/api/advisor/analyze', {
        telemetry: sampleTelemetry(),
      });
      assert.equal(noAuth.status, 401);
      assert.equal(noAuth.json.code, 'auth_required');

      // Invalid/expired token -> 401
      const badAuth = await postJson(
        srv.baseUrl,
        '/api/advisor/analyze',
        { telemetry: sampleTelemetry() },
        { Authorization: 'Bearer bad' }
      );
      assert.equal(badAuth.status, 401);
      assert.equal(badAuth.json.code, 'invalid_token');

      // Unverified email -> 403
      const unverified = await postJson(
        srv.baseUrl,
        '/api/advisor/analyze',
        { telemetry: sampleTelemetry() },
        { Authorization: 'Bearer unverified' }
      );
      assert.equal(unverified.status, 403);
      assert.equal(unverified.json.code, 'email_not_verified');

      // Verified email but missing App Check when enforced -> 401
      const noAppCheck = await postJson(
        srv.baseUrl,
        '/api/advisor/analyze',
        { telemetry: sampleTelemetry() },
        { Authorization: 'Bearer verified' }
      );
      assert.equal(noAppCheck.status, 401);
      assert.equal(noAppCheck.json.code, 'app_check_required');

      // Verified email + valid App Check + invalid telemetry -> 400
      const badPayload = await postJson(
        srv.baseUrl,
        '/api/advisor/analyze',
        { telemetry: { bad: true } },
        { Authorization: 'Bearer verified', 'X-Firebase-AppCheck': 'valid-appcheck' }
      );
      assert.equal(badPayload.status, 400);

      // Verified email + valid App Check + valid telemetry -> 200
      const validCall = await postJson(
        srv.baseUrl,
        '/api/advisor/analyze',
        { telemetry: sampleTelemetry() },
        { Authorization: 'Bearer verified', 'X-Firebase-AppCheck': 'valid-appcheck' }
      );
      assert.equal(validCall.status, 200);

      // /api/health returns provider status without leaking secrets
      const healthRes = await fetch(`${srv.baseUrl}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = (await healthRes.json()) as Record<string, unknown>;
      assert.equal(healthJson.ok, true);
      assert.equal('geminiConfigured' in healthJson, true);
      assert.equal('aiProvider' in healthJson, true);
      assert.equal(JSON.stringify(healthJson).includes('fake-'), false);
    } finally {
      await srv.close();
    }
  } finally {
    if (prevAppCheck === undefined) delete process.env.ENFORCE_APP_CHECK;
    else process.env.ENFORCE_APP_CHECK = prevAppCheck;
  }
});

function buildStage12LongitudinalFixture(): Record<string, unknown> {
  const emptyWin = {
    loggedDays: 3,
    totalMeals: 6,
    avgMealsPerDay: 2,
    avgDailyKcal: 1850,
    kcalSd: 120,
    kcalCvPct: 6.5,
    weeklyKcalSd: null,
    confidence: 'limited',
  };
  const emptyHydWin = {
    loggedDays: 3,
    totalLogs: 9,
    avgRawMl: 2100,
    avgEffectiveMl: 1950,
    goalMetDays: 2,
    goalPct: 67,
    sugaryCount: 0,
    sugaryDays: 0,
    avgSugarG: null,
    caffeineCount: 1,
    avgCaffeineMg: 90,
    alcoholCount: 0,
    alcoholDays: 0,
    avgAlcoholG: null,
    maxDryGapMin: 180,
    timedGapDays: 3,
    confidence: 'limited',
  };
  const emptyActWin = {
    recordedDays: 3,
    avgSteps: 7200,
    activeDays: 2,
    activePerWeek: 4.7,
    workouts: 1,
    workoutsPerWeek: 2.3,
    avgRhr: 61,
    rhrDays: 3,
    avgActiveMin: 40,
    confidence: 'limited',
  };
  const emptyScrWin = {
    recordedDays: 3,
    avgScreenMin: 190,
    withinLimitDays: 3,
    withinLimitPct: 100,
    highUsageDays: 0,
    lateUsageDays: 1,
    avgLateMin: 25,
    hourlyDays: 3,
    confidence: 'limited',
  };
  const sleepWin7 = {
    overnightDays: 4,
    overnightSessions: 4,
    avgDurationMin: 435,
    durationSdMin: 22,
    avgTimeInBedMin: 465,
    avgEfficiencyPct: 93.5,
    avgQuality: 4.3,
    qualityCount: 4,
    avgAwakenings: 1.0,
    awakeningsCount: 3,
    avgBedtimeHHMM: '23:12',
    bedtimeStdMin: 18,
    bedtimeResultantLength: 0.996,
    stages: {
      sessionCount: 2,
      avgDeepMin: 82,
      avgRemMin: 95,
      avgLightMin: 240,
      avgAwakeMin: 24,
    },
    napCount: 2,
    napDays: 2,
    totalNapMin: 55,
    avgNapMin: 28,
    durationSources: { wearable_measured: 2, user_reported: 2, estimated_from_bed_wake: 2 },
    confidence: 'limited',
  };
  const sleepWin30 = {
    ...sleepWin7,
    overnightDays: 6,
    overnightSessions: 6,
    confidence: 'limited',
  };
  const sleepWin90 = {
    ...sleepWin7,
    overnightDays: 6,
    overnightSessions: 6,
    confidence: 'limited',
  };
  const macroWin = {
    intakeLogCount: 6,
    logsWithAnyMacro: 4,
    byField: {
      proteinG: {
        total: 120,
        averagePerReported: 30,
        reportedCount: 4,
        missingCount: 2,
        coveragePct: 66.7,
        sourceCounts: { label_reported: 3, ai_estimated: 1 },
      },
      // Explicit zero reported macro (e.g., zero sugar logged)
      sugarG: {
        total: 0,
        averagePerReported: 0,
        reportedCount: 2,
        missingCount: 4,
        coveragePct: 33.3,
        sourceCounts: { label_reported: 2 },
      },
      // Missing/unreported macro must stay null
      sodiumMg: {
        total: null,
        averagePerReported: null,
        reportedCount: 0,
        missingCount: 6,
        coveragePct: 0,
        sourceCounts: {},
      },
    },
  };
  return {
    version: 1,
    referenceDateKey: '2026-12-22',
    spanDays: 14,
    nutrition: {
      windows: { d7: emptyWin, d30: emptyWin, d90: emptyWin },
      macros: { d7: macroWin, d30: macroWin, d90: macroWin },
      timing: {
        actualTimedMeals: 4,
        estimatedOrLoggedOnlyMeals: 1,
        untimedMeals: 1,
        avgFirstMealHHMM: '08:15',
        avgLastMealHHMM: '19:45',
        avgEatingSpanMin: 690,
        timedSpanDays: 2,
      },
      foodGroups: [
        { tag: 'grain', count: 4, sharePct: 50 },
        { tag: 'protein', count: 3, sharePct: 37.5 },
      ],
      topIngredients: [
        { name: 'oats', count: 3 },
        { name: 'eggs', count: 2 },
      ],
      provenance: {
        sources: { label_reported: 3, user_entered: 1, ai_estimated: 1 },
        confidence: { high: 3, medium: 1, low: 1 },
        unspecifiedCount: 1,
        estimatedCount: 1,
        labelOrUserEnteredCount: 4,
      },
      frequentFoods: [{ label: 'Oats', count: 3, avgKcal: 380, categories: ['Breakfast'] }],
      recurringPatterns: ['Consistent morning meal'],
      mealSlotsPct: { Breakfast: 33, Lunch: 33, Dinner: 34, Snack: 0 },
      timingNote: 'Actual user-reported times only.',
      baseline: { kcalDelta7v30: 0, kcalDelta7v90: 0, direction: 'steady' },
    },
    hydration: {
      windows: { d7: emptyHydWin, d30: emptyHydWin, d90: emptyHydWin },
      fluidMix: [{ id: 'plain_water', title: 'Plain Water', count: 7, totalMl: 1800, sharePct: 85 }],
      baseline: { effMlDelta7v30: 0, effMlDelta7v90: 0, direction: 'steady' },
    },
    activity: {
      windows: { d7: emptyActWin, d30: emptyActWin, d90: emptyActWin },
      frequentWorkouts: [{ label: 'Walk', count: 2, avgKcal: 180 }],
      baseline: {
        stepsDelta7v30: 0,
        stepsDelta7v90: 0,
        rhrDelta7v30: 0,
        rhrDelta7v90: 0,
        stepsDir: 'steady',
        rhrDir: 'steady',
      },
    },
    screenTime: {
      windows: { d7: emptyScrWin, d30: emptyScrWin, d90: emptyScrWin },
      highUsageNote: null,
      baseline: { screenDelta7v30: 0, screenDelta7v90: 0, direction: 'steady' },
    },
    sleep: {
      windows: { d7: sleepWin7, d30: sleepWin30, d90: sleepWin90 },
      sources: { health_connect: 2, manual: 4 },
      durationSourceTotals: { wearable_measured: 2, user_reported: 2, estimated_from_bed_wake: 2 },
      measuredSessions: 2,
      estimatedSessions: 2,
      userReportedSessions: 2,
      baseline: { durationDelta7v30: 0, durationDelta7v90: 0, direction: 'steady' },
    },
    recovery: {
      status: 'balanced_pattern',
      confidence: 'limited',
      inputsAvailable: { sleep: true, activity: true, nutrition: true, hydration: true, rhr: true },
      indicators: ['Steady 7d overnight average: 7h 15m across 4 sessions.'],
      limitations: ['Descriptive pattern only; not medical advice.'],
    },
    dataQuality: {
      referenceDateKey: '2026-12-22',
      overallConfidence: 'limited',
      coveredDays: { d7: 4, d30: 6, d90: 6 },
      missingDays: { d7: 3, d30: 24, d90: 84 },
      recordCounts: {
        meals: 6,
        workouts: 1,
        fluids: 9,
        snapshots: 3,
        measurements: 0,
        sleepOvernight: 6,
        sleepNaps: 2,
      },
      incompleteRecords: {
        zeroKcalMeals: 0,
        unclockedFluids: 0,
        noHrSnapshots: 0,
        noHourlyScreenSnapshots: 0,
        invalidSleepLogs: 1,
        invalidNutritionLogs: 1,
        estimatedSleepLogs: 2,
      },
      sourceLimitations: ['1 invalid sleep log(s) excluded.'],
      sleepDataAvailable: true,
    },
  };
}

test('Stage 12 Step 3: sanitizeLongitudinalSummary preserves sleep, naps, stages, provenance, macros, recovery, and recordCounts', () => {
  const raw = buildStage12LongitudinalFixture();
  const clean = sanitizeLongitudinalSummary(raw);
  assert.ok(clean);

  // 1 & 2. Sleep summary and sleepDataAvailable
  assert.equal(clean.dataQuality.sleepDataAvailable, true);
  assert.ok(clean.sleep);
  assert.equal(clean.sleep.windows.d7.overnightDays, 4);
  assert.equal(clean.sleep.windows.d7.avgDurationMin, 435);
  assert.equal(clean.sleep.windows.d7.avgEfficiencyPct, 93.5);
  assert.equal(clean.sleep.windows.d7.avgQuality, 4.3);
  assert.equal(clean.sleep.windows.d7.avgBedtimeHHMM, '23:12');
  assert.equal(clean.sleep.windows.d7.bedtimeStdMin, 18);
  assert.equal(clean.sleep.windows.d7.napCount, 2);
  assert.equal(clean.sleep.windows.d7.totalNapMin, 55);
  assert.deepEqual(clean.sleep.windows.d7.stages, {
    sessionCount: 2,
    avgDeepMin: 82,
    avgRemMin: 95,
    avgLightMin: 240,
    avgAwakeMin: 24,
  });
  assert.equal(clean.sleep.measuredSessions, 2);
  assert.equal(clean.sleep.estimatedSessions, 2);
  assert.equal(clean.sleep.userReportedSessions, 2);

  // 4 & 5. Missing vs explicit zero macros
  assert.ok(clean.nutrition.macros);
  assert.equal(clean.nutrition.macros.d7.byField.proteinG?.averagePerReported, 30);
  assert.equal(clean.nutrition.macros.d7.byField.sugarG?.total, 0);
  assert.equal(clean.nutrition.macros.d7.byField.sugarG?.averagePerReported, 0);
  assert.equal(clean.nutrition.macros.d7.byField.sodiumMg?.total, null);
  assert.equal(clean.nutrition.macros.d7.byField.sodiumMg?.averagePerReported, null);

  // 6. Nutrition provenance, timing, food groups, ingredients
  assert.deepEqual(clean.nutrition.provenance?.sources, {
    label_reported: 3,
    user_entered: 1,
    ai_estimated: 1,
  });
  assert.equal(clean.nutrition.provenance?.estimatedCount, 1);
  assert.equal(clean.nutrition.provenance?.labelOrUserEnteredCount, 4);
  assert.equal(clean.nutrition.provenance?.unspecifiedCount, 1);
  assert.equal(clean.nutrition.timing?.actualTimedMeals, 4);
  assert.equal(clean.nutrition.timing?.avgFirstMealHHMM, '08:15');
  assert.equal(clean.nutrition.foodGroups?.length, 2);
  assert.equal(clean.nutrition.topIngredients?.length, 2);

  // 7. Recovery synthesis & new dataQuality counts
  assert.ok(clean.recovery);
  assert.equal(clean.recovery.status, 'balanced_pattern');
  assert.equal(clean.recovery.confidence, 'limited');
  assert.equal(clean.recovery.inputsAvailable.sleep, true);
  assert.equal(clean.recovery.indicators.length, 1);
  assert.equal(clean.recovery.limitations.length, 1);
  assert.equal(clean.dataQuality.recordCounts.sleepOvernight, 6);
  assert.equal(clean.dataQuality.recordCounts.sleepNaps, 2);
  assert.equal(clean.dataQuality.incompleteRecords.invalidSleepLogs, 1);
  assert.equal(clean.dataQuality.incompleteRecords.invalidNutritionLogs, 1);
  assert.equal(clean.dataQuality.incompleteRecords.estimatedSleepLogs, 2);
});

test('Stage 12 Step 3: sanitizer rejects invalid/NaN/Infinity/spoofed values and preserves legacy payloads', () => {
  // Invalid values, NaN, Infinity, spoofed wearable counts, label_verified, out-of-range
  const malformed = buildStage12LongitudinalFixture() as Record<string, unknown>;
  const sl = malformed.sleep as Record<string, unknown>;
  sl.sources = { manual: 4, bogus_source: 9 };
  sl.durationSourceTotals = { estimated_from_bed_wake: 4, wearable_measured: 3 };
  sl.measuredSessions = 99;
  const slWin = sl.windows as Record<string, Record<string, unknown>>;
  slWin.d7.avgDurationMin = Number.POSITIVE_INFINITY;
  slWin.d7.avgEfficiencyPct = 999;
  slWin.d7.avgQuality = 9;
  slWin.d7.avgBedtimeHHMM = '25:99';
  slWin.d7.bedtimeStdMin = Number.NaN;
  slWin.d7.durationSources = { estimated_from_bed_wake: 4, bad_enum: 5 };

  const nutr = malformed.nutrition as Record<string, unknown>;
  nutr.provenance = {
    sources: { label_verified: 5, ai_estimated: 2, user_entered: -3 },
    confidence: { high: 2, bogus: 4 },
    unspecifiedCount: 0,
    estimatedCount: 50,
    labelOrUserEnteredCount: 50,
  };
  const macros = nutr.macros as Record<string, Record<string, unknown>>;
  const byField = macros.d7.byField as Record<string, Record<string, unknown>>;
  byField.proteinG.total = '';
  byField.proteinG.averagePerReported = Number.NaN;
  byField.fatG = {
    total: 0,
    averagePerReported: 0,
    reportedCount: 0,
    missingCount: 6,
    coveragePct: 0,
    sourceCounts: { label_verified: 2 },
  };

  const rec = malformed.recovery as Record<string, unknown>;
  rec.status = 'clinically_diagnosed_insomnia';
  rec.indicators = ['a', 123, 'b', 'c', 'd', 'e', 'f'];

  const sanitized = sanitizeLongitudinalSummary(malformed);
  assert.ok(sanitized);
  // manual-only source forces measuredSessions to 0
  assert.equal(sanitized.sleep?.measuredSessions, 0);
  assert.equal(sanitized.sleep?.windows.d7.avgDurationMin, null);
  assert.equal(sanitized.sleep?.windows.d7.avgEfficiencyPct, 100);
  assert.equal(sanitized.sleep?.windows.d7.avgQuality, 5);
  assert.equal(sanitized.sleep?.windows.d7.avgBedtimeHHMM, null);
  assert.equal(sanitized.sleep?.windows.d7.bedtimeStdMin, null);
  assert.deepEqual(sanitized.sleep?.windows.d7.durationSources, { estimated_from_bed_wake: 4 });
  assert.equal('label_verified' in (sanitized.nutrition.provenance?.sources ?? {}), false);
  assert.equal(sanitized.nutrition.provenance?.estimatedCount, 2);
  assert.equal(sanitized.nutrition.provenance?.labelOrUserEnteredCount, 0);
  // Non-number string "" and NaN must become null, never 0
  assert.equal(sanitized.nutrition.macros?.d7.byField.proteinG?.total, null);
  assert.equal(sanitized.nutrition.macros?.d7.byField.proteinG?.averagePerReported, null);
  // reportedCount === 0 forces total/averagePerReported to null
  assert.equal(sanitized.nutrition.macros?.d7.byField.fatG?.total, null);
  assert.equal(sanitized.nutrition.macros?.d7.byField.fatG?.averagePerReported, null);
  assert.deepEqual(sanitized.nutrition.macros?.d7.byField.fatG?.sourceCounts, {});
  // Invalid recovery status defaults safely & array capped at 5
  assert.equal(sanitized.recovery?.status, 'insufficient_data');
  assert.equal(sanitized.recovery?.indicators.length, 5);

  // Spoofed sleepDataAvailable: true without sleep object becomes false
  const noSleepRaw = buildStage12LongitudinalFixture();
  delete noSleepRaw.sleep;
  (noSleepRaw.dataQuality as Record<string, unknown>).recordCounts = {
    meals: 1, workouts: 0, fluids: 0, snapshots: 1, measurements: 0,
  };
  const noSleepClean = sanitizeLongitudinalSummary(noSleepRaw);
  assert.equal(noSleepClean?.dataQuality.sleepDataAvailable, false);
  assert.equal(noSleepClean?.sleep, undefined);

  // sanitizeTelemetryPayload: extended mealLogs & sleepSummary provenance/bounds
  const payload = sanitizeTelemetryPayload({
    ...sampleTelemetry(),
    mealLogs: [
      {
        label: 'Eggs & Oats',
        portion: '1 bowl',
        category: 'Breakfast',
        calories: 400,
        notes: '',
        timeHHMM: '08:30',
        timeSource: 'user_reported',
        nutritionSource: 'label_reported',
        nutritionConfidence: 'high',
        ingredients: ['eggs', 'oats'],
        macros: { proteinG: 20, sugarG: 0, fatG: -5, carbsG: Number.POSITIVE_INFINITY },
        macroSources: { proteinG: 'label_reported', fatG: 'label_reported', carbsG: 'label_verified' },
        foodGroupTags: ['protein', 'grain'],
      },
      {
        label: 'Bad Time Meal',
        portion: '',
        category: 'Lunch',
        calories: 500,
        notes: '',
        timeHHMM: '13:00', // missing timeSource
        nutritionSource: 'label_verified',
      },
    ],
    sleepSummary: {
      sleepDataAvailable: true,
      selectedDate: {
        overnightMin: 420,
        overnightSessions: 1,
        napMin: 30,
        napCount: 1,
        totalSleepMin: 450,
        totalTimeInBedMin: 480,
        efficiencyPct: 93.8,
        avgQuality: 4,
        sessions: [
          {
            bedtimeHHMM: '23:00',
            wakeTimeHHMM: '06:30',
            durationMinutes: 420,
            timeInBedMinutes: 450,
            source: 'health_connect',
            durationSource: 'wearable_measured',
            isNap: false,
            qualityRating: 4,
            stages: { deepMin: 80, remMin: 90, lightMin: 250, awakeMin: -10 },
          },
          {
            // Spoofed manual wearable_measured -> must be dropped
            bedtimeHHMM: '14:00',
            wakeTimeHHMM: '14:30',
            durationMinutes: 30,
            timeInBedMinutes: 30,
            source: 'manual',
            durationSource: 'wearable_measured',
            isNap: true,
          },
        ],
      },
      recentOvernight: {
        d7AvgDurationMin: 420,
        d7OvernightDays: 4,
        d7OvernightSessions: 4,
        d7AvgEfficiencyPct: 93.8,
        d7AvgBedtimeHHMM: '23:10',
        d7BedtimeStdMin: 15,
        d7NapCount: 1,
        d7TotalNapMin: 30,
        d7Confidence: 'limited',
        d30AvgDurationMin: 430,
        d30OvernightDays: 6,
      },
    },
    longitudinalSummary: buildStage12LongitudinalFixture(),
  });
  assert.ok(payload);
  assert.equal(payload.mealLogs?.[0].timeHHMM, '08:30');
  assert.deepEqual(payload.mealLogs?.[0].macros, { proteinG: 20, sugarG: 0 });
  assert.deepEqual(payload.mealLogs?.[0].macroSources, { proteinG: 'label_reported' });
  assert.equal(payload.mealLogs?.[1].timeHHMM, undefined);
  assert.equal(payload.mealLogs?.[1].nutritionSource, undefined);
  assert.equal(payload.sleepSummary?.selectedDate.sessions.length, 1);
  assert.deepEqual(payload.sleepSummary?.selectedDate.sessions[0].stages, {
    deepMin: 80,
    remMin: 90,
    lightMin: 250,
  });

  // Formatters & buildTelemetrySlice
  const lsText = formatLongitudinalSummaryText(payload.longitudinalSummary);
  assert.match(lsText, /Sleep \(7d\/30d\/90d, overnight only\)/);
  assert.match(lsText, /Naps \(separate from overnight\)/);
  assert.match(lsText, /bedtime avg 23:12 ±18m/);
  assert.match(lsText, /2 measured, 2 user-reported, 2 estimated/);
  assert.match(lsText, /protein avg 30g\/reported \(4\/6, 66.7% cov/);
  assert.match(lsText, /sugar avg 0g\/reported/);
  assert.doesNotMatch(lsText, /sodium avg 0mg/);
  assert.match(lsText, /Eating timing \(user-reported only/);
  assert.match(lsText, /Recovery Synthesis \(descriptive, non-diagnostic\): status balanced_pattern/);

  const summaryText = formatTelemetrySummary(payload);
  assert.match(summaryText, /Sleep Today \(2026-12-22\): overnight 7h \(1s\), naps 30m \(1\)/);
  assert.match(summaryText, /@08:30/);
  assert.match(summaryText, /protein 20g\/sugar 0g/);

  const slice = buildTelemetrySlice(payload, 'longitudinal_lifestyle');
  assert.ok(slice.longitudinalSummary);
  assert.ok(slice.sleepSummary);

  // Backward compatibility: legacy payload without Stage 12 fields still works
  const legacyPayload = sanitizeTelemetryPayload(sampleTelemetry());
  assert.ok(legacyPayload);
  assert.equal(legacyPayload.sleepSummary, undefined);
  assert.equal(legacyPayload.longitudinalSummary, undefined);
  assert.equal('sleepSummary' in buildTelemetrySlice(legacyPayload, 'longitudinal_lifestyle'), false);
});

test('Stage 12 Step 3: /api/advisor/chat and /api/advisor/analyze handle Stage 12 and malformed longitudinal payloads safely', async () => {
  const app = createApiApp({
    aiProvider: buildMockProviderForRoutes('gemini'),
    authVerifier: { verifyIdToken: async () => ({ uid: 'u1', email_verified: true }) },
  });
  const srv = await startTestServer(app);
  try {
    const authHeaders = { Authorization: 'Bearer valid' };
    const goodAnalyze = await postJson(
      srv.baseUrl,
      '/api/advisor/analyze',
      {
        telemetry: {
          ...sampleTelemetry(),
          longitudinalSummary: buildStage12LongitudinalFixture(),
        },
      },
      authHeaders
    );
    assert.equal(goodAnalyze.status, 200);

    const badNestedChat = await postJson(
      srv.baseUrl,
      '/api/advisor/chat',
      {
        telemetry: {
          ...sampleTelemetry(),
          sleepSummary: { sleepDataAvailable: true, selectedDate: 'bad', recentOvernight: [] },
          longitudinalSummary: {
            nutrition: { windows: null, macros: 'bad', timing: 123, foodGroups: 'nope' },
            hydration: {},
            activity: {},
            screenTime: {},
            sleep: [],
            recovery: 'oops',
            dataQuality: { sleepDataAvailable: true },
          },
        },
        messages: [{ role: 'user', text: 'How has my sleep been?' }],
        chatScope: 'sanctuary',
      },
      authHeaders
    );
    assert.equal(badNestedChat.status, 200);
  } finally {
    await srv.close();
  }
});
