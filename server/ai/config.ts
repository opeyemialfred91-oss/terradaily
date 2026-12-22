import { AiProviderError } from './errors.ts';
import type { AiProviderId } from './types.ts';

export interface GeminiModelSet {
  text: string;
  structured: string;
  decision: string;
  transcribe: string;
  tts: string;
}

export interface OpenAiModelSet {
  text: string;
  structured: string;
  decision: string;
  transcribe: string;
  tts: string;
}

export interface AiRuntimeConfig {
  provider: AiProviderId;
  geminiApiKey: string;
  openaiApiKey: string;
  geminiModels: GeminiModelSet;
  openaiModels: OpenAiModelSet;
}

export const DEFAULT_GEMINI_MODELS: GeminiModelSet = {
  text: 'gemini-3.5-flash-lite',
  structured: 'gemini-3.5-flash-lite',
  decision: 'gemini-3.5-flash-lite',
  transcribe: 'gemini-3.5-transcribe',
  tts: 'gemini-3.8-flash-lite-tts',
};

export const DEFAULT_OPENAI_MODELS: OpenAiModelSet = {
  text: 'gpt-4o-mini',
  structured: 'gpt-4o-mini',
  decision: 'gpt-4o-mini',
  transcribe: 'gpt-4o-mini-transcribe',
  tts: 'gpt-4o-mini-tts',
};

function readEnvStr(env: NodeJS.ProcessEnv, ...keys: string[]): string {
  for (const k of keys) {
    const val = env[k];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

export function resolveAiProviderId(env: NodeJS.ProcessEnv = process.env): AiProviderId {
  const raw = readEnvStr(env, 'AI_PROVIDER').toLowerCase();
  if (!raw) return 'gemini';
  if (raw === 'gemini' || raw === 'openai') return raw;
  throw new AiProviderError(
    `Unsupported AI_PROVIDER "${raw}". Supported values are "gemini" and "openai".`,
    {
      status: 503,
      code: 'invalid_ai_provider',
      nonRetryable: true,
    }
  );
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiRuntimeConfig {
  const provider = resolveAiProviderId(env);

  const geminiText =
    readEnvStr(env, 'AI_GEMINI_TEXT_MODEL', 'GEMINI_MODEL_TEXT', 'GEMINI_TEXT_MODEL') ||
    DEFAULT_GEMINI_MODELS.text;
  const geminiStructured =
    readEnvStr(env, 'AI_GEMINI_STRUCTURED_MODEL', 'GEMINI_MODEL_STRUCTURED') || geminiText;
  const geminiDecision =
    readEnvStr(env, 'AI_GEMINI_DECISION_MODEL', 'GEMINI_MODEL_DECISION') || geminiText;
  const geminiTranscribe =
    readEnvStr(env, 'AI_GEMINI_TRANSCRIBE_MODEL', 'GEMINI_MODEL_TRANSCRIBE') ||
    DEFAULT_GEMINI_MODELS.transcribe;
  const geminiTts =
    readEnvStr(env, 'AI_GEMINI_TTS_MODEL', 'GEMINI_MODEL_TTS') || DEFAULT_GEMINI_MODELS.tts;

  const openaiText =
    readEnvStr(env, 'AI_OPENAI_TEXT_MODEL', 'OPENAI_MODEL_TEXT', 'OPENAI_TEXT_MODEL') ||
    DEFAULT_OPENAI_MODELS.text;
  const openaiStructured =
    readEnvStr(env, 'AI_OPENAI_STRUCTURED_MODEL', 'OPENAI_MODEL_STRUCTURED') || openaiText;
  const openaiDecision =
    readEnvStr(env, 'AI_OPENAI_DECISION_MODEL', 'OPENAI_MODEL_DECISION') || openaiText;
  const openaiTranscribe =
    readEnvStr(env, 'AI_OPENAI_TRANSCRIBE_MODEL', 'OPENAI_MODEL_TRANSCRIBE') ||
    DEFAULT_OPENAI_MODELS.transcribe;
  const openaiTts =
    readEnvStr(env, 'AI_OPENAI_TTS_MODEL', 'OPENAI_MODEL_TTS') || DEFAULT_OPENAI_MODELS.tts;

  return {
    provider,
    geminiApiKey: readEnvStr(env, 'GEMINI_API_KEY'),
    openaiApiKey: readEnvStr(env, 'OPENAI_API_KEY'),
    geminiModels: {
      text: geminiText,
      structured: geminiStructured,
      decision: geminiDecision,
      transcribe: geminiTranscribe,
      tts: geminiTts,
    },
    openaiModels: {
      text: openaiText,
      structured: openaiStructured,
      decision: openaiDecision,
      transcribe: openaiTranscribe,
      tts: openaiTts,
    },
  };
}
