import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { GoogleGenAI } from '@google/genai';
import type OpenAI from 'openai';
import { createApiApp } from '../../server.ts';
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
