import OpenAI, { toFile } from 'openai';
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/chat/completions';
import { DEFAULT_OPENAI_MODELS, loadAiConfig, type OpenAiModelSet } from './config.ts';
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
  AiImageAttachment,
  GenerateChatWithToolsParams,
  GenerateChatWithToolsResult,
  GenerateStructuredJsonParams,
  GenerateTextParams,
  LlmProvider,
  NormalizedJsonSchema,
  SynthesizeSpeechParams,
  SynthesizeSpeechResult,
  TranscribeAudioParams,
  TranscribeAudioResult,
} from './types.ts';

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

export function toOpenAIStrictSchema(schema: NormalizedJsonSchema): Record<string, unknown> {
  const result: Record<string, unknown> = {
    type: schema.type,
  };
  if (schema.description) result.description = schema.description;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) result.enum = schema.enum;

  if (schema.type === 'object') {
    const props: Record<string, unknown> = {};
    const propKeys: string[] = [];
    if (schema.properties) {
      for (const [k, v] of Object.entries(schema.properties)) {
        props[k] = toOpenAIStrictSchema(v);
        propKeys.push(k);
      }
    }
    result.properties = props;
    // OpenAI strict JSON schema requires additionalProperties: false and every property in required
    result.additionalProperties = false;
    const reqSet = new Set(schema.required ?? []);
    for (const k of propKeys) reqSet.add(k);
    result.required = Array.from(reqSet);
  } else if (schema.type === 'array' && schema.items) {
    result.items = toOpenAIStrictSchema(schema.items);
  }

  return result;
}

export function toOpenAIToolParameters(schema: NormalizedJsonSchema): Record<string, unknown> {
  const result: Record<string, unknown> = {
    type: schema.type,
  };
  if (schema.description) result.description = schema.description;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) result.enum = schema.enum;
  if (schema.type === 'object') {
    const props: Record<string, unknown> = {};
    if (schema.properties) {
      for (const [k, v] of Object.entries(schema.properties)) {
        props[k] = toOpenAIToolParameters(v);
      }
    }
    result.properties = props;
    if (Array.isArray(schema.required) && schema.required.length > 0) {
      result.required = schema.required;
    }
  } else if (schema.type === 'array' && schema.items) {
    result.items = toOpenAIToolParameters(schema.items);
  }
  return result;
}

export function buildOpenAiMessages(params: {
  systemInstruction?: string;
  prompt?: string;
  messages?: AiChatTurn[];
  attachment?: AiImageAttachment | null;
}): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [];
  if (params.systemInstruction && params.systemInstruction.trim()) {
    out.push({
      role: 'system',
      content: params.systemInstruction.trim(),
    });
  }

  if (Array.isArray(params.messages) && params.messages.length > 0) {
    const cleaned = params.messages
      .filter((m) => typeof m?.text === 'string' && m.text.trim().length > 0)
      .slice(-16)
      .map((m) => ({
        role: (m.role === 'model' ? 'assistant' : 'user') as 'user' | 'assistant',
        text: cleanStr(m.text, 2400),
      }));

    // Merge consecutive turns of the same role and drop leading assistant turns
    const normalized: Array<{ role: 'user' | 'assistant'; text: string }> = [];
    for (const item of cleaned) {
      if (normalized.length === 0 && item.role === 'assistant') continue;
      const prev = normalized[normalized.length - 1];
      if (prev && prev.role === item.role) {
        prev.text = `${prev.text}\n\n${item.text}`.trim();
      } else {
        normalized.push({ ...item });
      }
    }

    normalized.forEach((turn, idx) => {
      const isLastUser = idx === normalized.length - 1 && turn.role === 'user';
      if (isLastUser && params.attachment) {
        out.push({
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: {
                url: `data:${params.attachment.mimeType};base64,${params.attachment.dataBase64}`,
              },
            },
            {
              type: 'text',
              text: turn.text,
            },
          ],
        });
      } else {
        out.push({
          role: turn.role,
          content: turn.text,
        });
      }
    });
    return out;
  }

  const promptText = typeof params.prompt === 'string' ? params.prompt : '';
  if (params.attachment) {
    out.push({
      role: 'user',
      content: [
        {
          type: 'image_url',
          image_url: {
            url: `data:${params.attachment.mimeType};base64,${params.attachment.dataBase64}`,
          },
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
    });
  } else {
    out.push({
      role: 'user',
      content: promptText,
    });
  }
  return out;
}

const OPENAI_VOICE_MAP: Record<string, string> = {
  puck: 'ash',
  zephyr: 'nova',
  sage: 'ash',
  lamy: 'nova',
};

function mapOpenAiVoice(voiceName?: string): string {
  const raw = (voiceName || '').trim().toLowerCase();
  if (!raw) return 'ash';
  if (raw in OPENAI_VOICE_MAP) return OPENAI_VOICE_MAP[raw];
  return raw;
}

function mimeToExtension(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp3') || lower.includes('mpeg')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('aac')) return 'aac';
  return 'webm';
}

export interface OpenAiAdapterOptions {
  apiKey?: string;
  models?: Partial<OpenAiModelSet>;
  client?: OpenAI;
}

export class OpenAIAdapter implements LlmProvider {
  readonly id = 'openai' as const;
  readonly capabilities: AiCapabilities = {
    structuredJson: true,
    chatWithTools: true,
    decisionClassification: true,
    audioTranscription: true,
    speechSynthesis: true,
    webSearch: false,
    urlContext: false,
  };
  readonly models: OpenAiModelSet;

  private readonly explicitApiKey?: string;
  private readonly injectedClient: OpenAI | null = null;
  private cachedKey = '';
  private cachedClient: OpenAI | null = null;

  constructor(options: OpenAiAdapterOptions = {}) {
    this.explicitApiKey = options.apiKey?.trim();
    const envCfg = loadAiConfig({
      ...process.env,
      AI_PROVIDER: 'openai',
    });
    this.models = {
      ...DEFAULT_OPENAI_MODELS,
      ...envCfg.openaiModels,
      ...options.models,
    };
    if (options.client) this.injectedClient = options.client;
  }

  get defaultModel(): string {
    return this.models.text;
  }

  private resolveApiKey(): string {
    const apiKey = (this.explicitApiKey || process.env.OPENAI_API_KEY || '').trim();
    if (!apiKey) {
      throw new AiProviderError(
        'OPENAI_API_KEY is not configured. Add it in Settings > Secrets to enable Sage.',
        {
          status: 503,
          code: 'provider_not_configured',
          nonRetryable: true,
          provider: 'openai',
        }
      );
    }
    return apiKey;
  }

  private getClient(): OpenAI {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    const apiKey = this.resolveApiKey();
    if (this.cachedKey !== apiKey) {
      this.cachedKey = apiKey;
      this.cachedClient = null;
    }
    if (!this.cachedClient) {
      this.cachedClient = new OpenAI({ apiKey });
    }
    return this.cachedClient;
  }

  async generateText(params: GenerateTextParams): Promise<string> {
    const client = this.getClient();
    const model = params.model || this.models.text;
    const maxAttempts = params.maxAttempts ?? 2;
    const timeoutMs = params.timeoutMs ?? 20_000;
    const messages = buildOpenAiMessages({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      messages: params.messages,
      attachment: params.attachment,
    });

    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const completion = await withTimeout(
          client.chat.completions.create({
            model,
            messages,
          }),
          timeoutMs,
          'Sage OpenAI call'
        );
        const text = (completion.choices?.[0]?.message?.content ?? '').trim();
        if (text) return text;
        lastErr = new AiProviderError('Sage returned an empty response.', {
          status: 502,
          code: 'empty_response',
          retryable: true,
          provider: 'openai',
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

    throw lastErr ?? new AiProviderError('Unable to reach Sage AI right now.', { status: 502, provider: 'openai' });
  }

  async generateStructuredJson<T extends Record<string, unknown> = Record<string, unknown>>(
    params: GenerateStructuredJsonParams
  ): Promise<T> {
    const client = this.getClient();
    const model = params.model || this.models.structured;
    const maxAttempts = params.maxAttempts ?? 2;
    const timeoutMs = params.timeoutMs ?? 22_000;
    const messages = buildOpenAiMessages({
      systemInstruction: params.systemInstruction,
      prompt: params.prompt,
      messages: params.messages,
      attachment: params.attachment,
    });
    const strictSchema = toOpenAIStrictSchema(params.schema);

    let lastErr: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const completion = await withTimeout(
          client.chat.completions.create({
            model,
            messages,
            response_format: {
              type: 'json_schema',
              json_schema: {
                name: params.schemaName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'response',
                strict: true,
                schema: strictSchema,
              },
            },
          }),
          timeoutMs,
          'Sage OpenAI structured call'
        );
        const rawText = (completion.choices?.[0]?.message?.content ?? '').trim();
        const parsed = parseJsonSafelyFromModel(rawText);
        if (parsed) return parsed as T;
        lastErr = new AiProviderError(
          'Sage returned an unreadable structured response. Please retry.',
          {
            status: 502,
            code: 'malformed_json',
            retryable: true,
            provider: 'openai',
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

    throw lastErr ?? new AiProviderError('Sage returned malformed JSON. Please retry.', { status: 502, provider: 'openai' });
  }

  async generateChatWithTools(
    params: GenerateChatWithToolsParams
  ): Promise<GenerateChatWithToolsResult> {
    if (params.strictCapabilities && (params.enableWebSearch || params.enableUrlContext)) {
      throw new AiProviderError(
        'Web search and URL context grounding are not supported natively by the OpenAI adapter.',
        {
          status: 501,
          code: 'capability_unsupported',
          nonRetryable: true,
          provider: 'openai',
        }
      );
    }

    const client = this.getClient();
    const model = params.model || this.models.text;
    const maxSteps = params.maxSteps ?? 3;
    const timeoutMs = params.timeoutMs ?? 20_000;

    const conversation = buildOpenAiMessages({
      systemInstruction: params.systemInstruction,
      messages: params.messages,
      attachment: params.attachment,
    });

    // Must contain at least one user/assistant message beyond system instruction
    if (conversation.every((m) => m.role === 'system')) {
      throw new AiProviderError('Please enter a message, symptom note, or photo.', {
        status: 400,
        code: 'empty_messages',
        nonRetryable: true,
        provider: 'openai',
      });
    }

    const openAiTools: ChatCompletionTool[] = params.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: toOpenAIToolParameters(t.parameters),
      },
    }));

    let finalText = '';
    for (let step = 0; step < maxSteps; step++) {
      const completion = await withTimeout(
        client.chat.completions.create({
          model,
          messages: conversation,
          ...(openAiTools.length > 0 ? { tools: openAiTools, tool_choice: 'auto' as const } : {}),
        }),
        timeoutMs,
        'Sage OpenAI tool call'
      );

      const message = completion.choices?.[0]?.message;
      const toolCalls = message?.tool_calls ?? [];
      const contentText = (message?.content ?? '').trim();

      if (toolCalls.length === 0) {
        if (contentText) {
          finalText = contentText;
          break;
        }
        throw new AiProviderError('Sage returned an empty response.', {
          status: 502,
          code: 'empty_response',
          retryable: true,
          provider: 'openai',
        });
      }

      conversation.push({
        role: 'assistant',
        content: message?.content ?? null,
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        if (tc.type !== 'function') continue;
        let parsedArgs: Record<string, unknown> = {};
        try {
          const raw = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
          if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
            parsedArgs = raw as Record<string, unknown>;
          }
        } catch {
          parsedArgs = {};
        }

        const toolResponse = await params.onToolCall({
          id: tc.id,
          name: tc.function?.name || 'unknown_tool',
          args: parsedArgs,
        });

        conversation.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolResponse),
        });
      }
    }

    if (!finalText) {
      throw new AiProviderError('Sage did not finalize a text reply.', {
        status: 502,
        code: 'incomplete_tool_loop',
        provider: 'openai',
      });
    }

    return {
      text: finalText,
      sources: [],
      webSearchUsed: false,
      urlContextUsed: false,
      model,
    };
  }

  async transcribeAudio(params: TranscribeAudioParams): Promise<TranscribeAudioResult> {
    const client = this.getClient();
    const model = params.model || this.models.transcribe;
    const timeoutMs = params.timeoutMs ?? 18_000;
    const ext = mimeToExtension(params.mimeType);
    const buffer = Buffer.from(params.audioBase64, 'base64');
    const file = await toFile(buffer, `audio.${ext}`, { type: params.mimeType });

    const response = await withTimeout(
      client.audio.transcriptions.create({
        file,
        model,
        ...(params.prompt ? { prompt: params.prompt } : {}),
      }),
      timeoutMs,
      'OpenAI audio transcription'
    );

    const text = typeof response.text === 'string' ? response.text.trim() : '';
    if (!text) {
      throw new AiProviderError('No speech text returned.', {
        status: 502,
        code: 'empty_transcription',
        provider: 'openai',
      });
    }
    return { text, model };
  }

  async synthesizeSpeech(params: SynthesizeSpeechParams): Promise<SynthesizeSpeechResult> {
    const client = this.getClient();
    const model = params.model || this.models.tts;
    const timeoutMs = params.timeoutMs ?? 18_000;
    const voice = mapOpenAiVoice(params.voiceName);

    const response = await withTimeout(
      client.audio.speech.create({
        model,
        voice,
        input: params.text,
        response_format: 'wav',
        ...(params.style ? { instructions: params.style } : {}),
      }),
      timeoutMs,
      'OpenAI TTS'
    );

    const arrayBuf = await response.arrayBuffer();
    const audioBase64 = Buffer.from(arrayBuf).toString('base64');
    if (!audioBase64) {
      throw new AiProviderError('Voice playback is unavailable right now.', {
        status: 502,
        code: 'empty_tts',
        provider: 'openai',
      });
    }

    return {
      audioBase64,
      mimeType: 'audio/wav',
      model,
    };
  }
}
