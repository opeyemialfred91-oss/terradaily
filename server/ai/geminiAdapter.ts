import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Content, FunctionDeclaration, Part, Schema } from '@google/genai';
import { DEFAULT_GEMINI_MODELS, loadAiConfig, type GeminiModelSet } from './config.ts';
import {
  AiProviderError,
  isNonRetryableKeyOrSafetyError,
  isTransientAiError,
  parseJsonSafelyFromModel,
  sleepMs,
  withTimeout,
} from './errors.ts';
import type {
  AiCapabilities,
  AiChatTurn,
  AiGroundingSource,
  AiImageAttachment,
  GenerateChatWithToolsParams,
  GenerateChatWithToolsResult,
  GenerateStructuredJsonParams,
  GenerateTextParams,
  LlmProvider,
  NormalizedJsonSchema,
  NormalizedSchemaType,
  SynthesizeSpeechParams,
  SynthesizeSpeechResult,
  TranscribeAudioParams,
  TranscribeAudioResult,
} from './types.ts';

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function mapSchemaType(t: NormalizedSchemaType): Type {
  switch (t) {
    case 'object':
      return Type.OBJECT;
    case 'array':
      return Type.ARRAY;
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'string':
    default:
      return Type.STRING;
  }
}

export function toGeminiSchema(schema: NormalizedJsonSchema): Schema {
  const mapped: Schema = {
    type: mapSchemaType(schema.type),
  };
  if (schema.description) mapped.description = schema.description;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) mapped.enum = schema.enum;
  if (Array.isArray(schema.required) && schema.required.length > 0) mapped.required = schema.required;
  if (schema.items) mapped.items = toGeminiSchema(schema.items);
  if (schema.properties) {
    const props: Record<string, Schema> = {};
    for (const [key, val] of Object.entries(schema.properties)) {
      props[key] = toGeminiSchema(val);
    }
    mapped.properties = props;
  }
  return mapped;
}

export function normalizeGeminiChatContents(
  messages: AiChatTurn[],
  attachment?: AiImageAttachment | null
): Content[] {
  const cleaned = messages
    .filter((m) => typeof m?.text === 'string' && m.text.trim().length > 0)
    .slice(-16)
    .map((m) => ({
      role: (m.role === 'model' ? 'model' : 'user') as 'user' | 'model',
      text: cleanStr(m.text, 2400),
    }));

  const normalized: Content[] = [];
  for (const item of cleaned) {
    if (normalized.length === 0 && item.role === 'model') {
      continue;
    }
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === item.role) {
      const prevText = prev.parts?.[0]?.text ?? '';
      prev.parts = [{ text: `${prevText}\n\n${item.text}`.trim() }];
    } else {
      normalized.push({
        role: item.role,
        parts: [{ text: item.text }],
      });
    }
  }

  if (attachment && normalized.length > 0) {
    const last = normalized[normalized.length - 1];
    if (last.role === 'user') {
      last.parts = [
        {
          inlineData: {
            mimeType: attachment.mimeType,
            data: attachment.dataBase64,
          },
        },
        ...(last.parts ?? []),
      ];
    }
  }

  return normalized;
}

function buildGeminiContents(
  prompt?: string,
  messages?: AiChatTurn[],
  attachment?: AiImageAttachment | null
): Content[] | string {
  if (Array.isArray(messages) && messages.length > 0) {
    const contents = normalizeGeminiChatContents(messages, attachment);
    if (contents.length > 0) return contents;
  }
  const safePrompt = typeof prompt === 'string' ? prompt : '';
  if (attachment) {
    return [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType: attachment.mimeType,
              data: attachment.dataBase64,
            },
          },
          { text: safePrompt },
        ],
      },
    ];
  }
  return safePrompt;
}

function extractGroundingSources(
  response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>>
): AiGroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: AiGroundingSource[] = [];
  for (const chunk of chunks) {
    const web = (chunk as { web?: { uri?: string; title?: string } }).web;
    const uri = typeof web?.uri === 'string' ? web.uri.trim() : '';
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({
      uri,
      title: cleanStr(web?.title, 90, uri),
    });
    if (sources.length >= 5) break;
  }
  return sources;
}

export interface GeminiAdapterOptions {
  apiKey?: string;
  models?: Partial<GeminiModelSet>;
  client?: GoogleGenAI;
  betaClient?: GoogleGenAI;
}

export class GeminiAdapter implements LlmProvider {
  readonly id = 'gemini' as const;
  readonly capabilities: AiCapabilities = {
    structuredJson: true,
    chatWithTools: true,
    decisionClassification: true,
    audioTranscription: true,
    speechSynthesis: true,
    webSearch: true,
    urlContext: true,
  };
  readonly models: GeminiModelSet;

  private readonly explicitApiKey?: string;
  private readonly injectedClient: GoogleGenAI | null = null;
  private readonly injectedBetaClient: GoogleGenAI | null = null;
  private cachedKey = '';
  private cachedClient: GoogleGenAI | null = null;
  private cachedBetaClient: GoogleGenAI | null = null;

  constructor(options: GeminiAdapterOptions = {}) {
    this.explicitApiKey = options.apiKey?.trim();
    const envCfg = loadAiConfig({
      ...process.env,
      AI_PROVIDER: 'gemini',
    });
    this.models = {
      ...DEFAULT_GEMINI_MODELS,
      ...envCfg.geminiModels,
      ...options.models,
    };
    if (options.client) this.injectedClient = options.client;
    if (options.betaClient) this.injectedBetaClient = options.betaClient;
  }

  get defaultModel(): string {
    return this.models.text;
  }

  private resolveApiKey(): string {
    const apiKey = (this.explicitApiKey || process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      throw new AiProviderError(
        'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable Sage.',
        {
          status: 503,
          code: 'provider_not_configured',
          nonRetryable: true,
          provider: 'gemini',
        }
      );
    }
    return apiKey;
  }

  private getClient(): GoogleGenAI {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    const apiKey = this.resolveApiKey();
    if (this.cachedKey !== apiKey) {
      this.cachedKey = apiKey;
      this.cachedClient = null;
      this.cachedBetaClient = null;
    }
    if (!this.cachedClient) {
      this.cachedClient = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.cachedClient;
  }

  private getBetaClient(): GoogleGenAI {
    if (this.injectedBetaClient) {
      return this.injectedBetaClient;
    }
    const apiKey = this.resolveApiKey();
    if (this.cachedKey !== apiKey) {
      this.cachedKey = apiKey;
      this.cachedClient = null;
      this.cachedBetaClient = null;
    }
    if (!this.cachedBetaClient) {
      this.cachedBetaClient = new GoogleGenAI({
        apiKey,
        apiVersion: 'v1beta',
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.cachedBetaClient;
  }

  async generateText(params: GenerateTextParams): Promise<string> {
    const ai = this.getClient();
    const model = params.model || this.models.text;
    const maxAttempts = params.maxAttempts ?? 2;
    const timeoutMs = params.timeoutMs ?? 20_000;
    const contents = buildGeminiContents(params.prompt, params.messages, params.attachment);

    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
            },
          }),
          timeoutMs,
          'Sage Gemini call'
        );
        const text = (response.text ?? '').trim();
        if (text) return text;
        lastErr = new AiProviderError('Sage returned an empty response.', {
          status: 502,
          code: 'empty_response',
          retryable: true,
          provider: 'gemini',
        });
      } catch (err) {
        lastErr = err;
        if (isNonRetryableKeyOrSafetyError(err)) {
          throw err;
        }
        if (!isTransientAiError(err) && attempt >= 1) {
          break;
        }
      }
      if (attempt < maxAttempts) {
        await sleepMs(180);
      }
    }

    throw lastErr ?? new AiProviderError('Unable to reach Sage AI right now.', { status: 502, provider: 'gemini' });
  }

  async generateStructuredJson<T extends Record<string, unknown> = Record<string, unknown>>(
    params: GenerateStructuredJsonParams
  ): Promise<T> {
    const ai = this.getClient();
    const model = params.model || this.models.structured;
    const maxAttempts = params.maxAttempts ?? 2;
    const timeoutMs = params.timeoutMs ?? 22_000;
    const contents = buildGeminiContents(params.prompt, params.messages, params.attachment);
    const responseSchema = toGeminiSchema(params.schema);

    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model,
            contents,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
          timeoutMs,
          'Sage Gemini call'
        );
        const rawText = (response.text ?? '').trim();
        const parsed = parseJsonSafelyFromModel(rawText);
        if (parsed) return parsed as T;
        lastErr = new AiProviderError(
          'Sage returned an unreadable structured response. Please retry.',
          {
            status: 502,
            code: 'malformed_json',
            retryable: true,
            provider: 'gemini',
          }
        );
      } catch (err) {
        lastErr = err;
        if (isNonRetryableKeyOrSafetyError(err)) {
          throw err;
        }
        if (!isTransientAiError(err) && attempt >= 1) {
          break;
        }
      }
      if (attempt < maxAttempts) {
        await sleepMs(180);
      }
    }

    throw lastErr ?? new AiProviderError('Sage returned malformed JSON. Please retry.', { status: 502, provider: 'gemini' });
  }

  async generateChatWithTools(
    params: GenerateChatWithToolsParams
  ): Promise<GenerateChatWithToolsResult> {
    const ai = this.getClient();
    const model = params.model || this.models.text;
    const maxSteps = params.maxSteps ?? 3;
    const contents = normalizeGeminiChatContents(params.messages, params.attachment);
    if (contents.length === 0) {
      throw new AiProviderError('Please enter a message, symptom note, or photo.', {
        status: 400,
        code: 'empty_messages',
        nonRetryable: true,
        provider: 'gemini',
      });
    }

    const builtInTools: Record<string, unknown>[] = [];
    const webSearchUsed = Boolean(params.enableWebSearch && this.capabilities.webSearch);
    const urlContextUsed = Boolean(params.enableUrlContext && this.capabilities.urlContext);
    if (webSearchUsed) builtInTools.push({ googleSearch: {} });
    if (urlContextUsed) builtInTools.push({ urlContext: {} });

    const functionDeclarations: FunctionDeclaration[] = params.tools.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: toGeminiSchema(t.parameters),
    }));

    const tools = [
      ...builtInTools,
      ...(functionDeclarations.length > 0 ? [{ functionDeclarations }] : []),
    ];

    const baseConfig: Record<string, unknown> = {
      systemInstruction: params.systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      tools,
    };
    if (builtInTools.length > 0) {
      baseConfig.toolConfig = { includeServerSideToolInvocations: true };
    }

    const timeoutMs = params.timeoutMs ?? (builtInTools.length > 0 ? 15_000 : 20_000);
    const turnContents: Content[] = [...contents];
    const collectedSources: AiGroundingSource[] = [];
    let finalText = '';

    for (let step = 0; step < maxSteps; step++) {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: turnContents,
          config: baseConfig,
        }),
        timeoutMs,
        'Sage Gemini call'
      );

      for (const src of extractGroundingSources(response)) {
        if (!collectedSources.some((s) => s.uri === src.uri)) {
          collectedSources.push(src);
        }
      }

      const fcs = response.functionCalls;
      const stepText = (response.text ?? '').trim();

      if (!fcs || fcs.length === 0) {
        if (stepText) {
          finalText = stepText;
          break;
        }
        throw new AiProviderError('Sage returned an empty response.', {
          status: 502,
          code: 'empty_response',
          retryable: true,
          provider: 'gemini',
        });
      }

      const modelContent = response.candidates?.[0]?.content;
      if (!modelContent) {
        if (stepText) {
          finalText = stepText;
          break;
        }
        throw new AiProviderError('Sage tool turn lacked response content.', {
          status: 502,
          code: 'missing_tool_content',
          provider: 'gemini',
        });
      }
      turnContents.push(modelContent);

      const functionResponseParts: Part[] = [];
      for (const fc of fcs) {
        const args = (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>;
        const toolResponse = await params.onToolCall({
          id: fc.id,
          name: fc.name || 'unknown_tool',
          args,
        });
        functionResponseParts.push({
          functionResponse: {
            id: fc.id,
            name: fc.name || 'unknown_tool',
            response: toolResponse,
          },
        });
      }

      turnContents.push({
        role: 'user',
        parts: functionResponseParts,
      });
    }

    if (!finalText) {
      throw new AiProviderError('Sage did not finalize a text reply.', {
        status: 502,
        code: 'incomplete_tool_loop',
        provider: 'gemini',
      });
    }

    return {
      text: finalText,
      sources: collectedSources.slice(0, 5),
      webSearchUsed,
      urlContextUsed,
      model,
    };
  }

  async transcribeAudio(params: TranscribeAudioParams): Promise<TranscribeAudioResult> {
    const betaAi = this.getBetaClient();
    const model = params.model || this.models.transcribe;
    const timeoutMs = params.timeoutMs ?? 18_000;
    const promptText =
      params.prompt ||
      'Transcribe the spoken user question or wellness note accurately into clean, natural plain text without extra commentary.';

    let text = '';
    let transcribeErr: unknown;

    try {
      const interaction = await withTimeout(
        betaAi.interactions.create({
          model,
          input: [
            {
              type: 'audio',
              data: params.audioBase64,
              mime_type: params.mimeType,
            },
            {
              type: 'text',
              text: promptText,
            },
          ],
          store: false,
        }),
        timeoutMs,
        'Sage audio transcription'
      );
      const maybeText = (interaction as { output_text?: string }).output_text;
      text = typeof maybeText === 'string' ? maybeText.trim() : '';
    } catch (err) {
      transcribeErr = err;
    }

    if (!text && (!transcribeErr || !isNonRetryableKeyOrSafetyError(transcribeErr))) {
      const response = await withTimeout(
        betaAi.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.audioBase64,
                },
              },
              {
                text: promptText,
              },
            ],
          },
        }),
        Math.max(timeoutMs - 2000, 10_000),
        'Sage audio transcription fallback'
      );
      text = (response.text ?? '').trim();
    }

    if (!text) {
      throw (
        transcribeErr ??
        new AiProviderError('No speech text returned.', {
          status: 502,
          code: 'empty_transcription',
          provider: 'gemini',
        })
      );
    }

    return { text, model };
  }

  async synthesizeSpeech(params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult> {
    const betaAi = this.getBetaClient();
    const model = params.model || this.models.tts;
    const timeoutMs = params.timeoutMs ?? 18_000;
    const voiceName = params.voiceName || 'Puck';
    const languageCode = params.languageCode || 'en-US';
    const style =
      params.style ||
      'Warm, empathetic, witty male best-friend wellness companion speaking naturally and clearly';

    let lastErr: unknown;
    let audioBase64 = '';

    try {
      const interaction = await withTimeout(
        betaAi.interactions.create({
          model,
          input: [
            {
              type: 'text',
              text: params.text,
              annotations: [{ type: 'speech_metadata', style }],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ language: languageCode, voice: voiceName }],
          },
          store: false,
        }),
        timeoutMs,
        'Gemini TTS'
      );
      audioBase64 = (interaction as { output_audio?: { data?: string } }).output_audio?.data ?? '';
    } catch (err) {
      lastErr = err;
      if (isNonRetryableKeyOrSafetyError(err)) throw err;
    }

    if (!audioBase64) {
      const response = await withTimeout(
        betaAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: params.text,
                  speechMetadata: { style },
                } as Part & { speechMetadata?: { style: string } },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        }),
        timeoutMs,
        'Gemini TTS fallback'
      );
      audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? '';
    }

    if (!audioBase64) {
      throw (
        lastErr ??
        new AiProviderError('Voice playback is unavailable right now.', {
          status: 502,
          code: 'empty_tts',
          provider: 'gemini',
        })
      );
    }

    return {
      audioBase64,
      mimeType: 'audio/wav',
      model,
    };
  }
}
