import { loadAiConfig, resolveAiProviderId } from './config.ts';
import { GeminiAdapter } from './geminiAdapter.ts';
import { OpenAIAdapter } from './openaiAdapter.ts';
import type { AiProviderId, LlmProvider } from './types.ts';

export interface CreateProviderOptions {
  providerId?: AiProviderId;
  geminiApiKey?: string;
  openaiApiKey?: string;
  env?: NodeJS.ProcessEnv;
}

export function createLlmProvider(options: CreateProviderOptions = {}): LlmProvider {
  const env = options.env ?? process.env;
  const providerId = options.providerId ?? resolveAiProviderId(env);

  if (providerId === 'openai') {
    const cfg = loadAiConfig({ ...env, AI_PROVIDER: 'openai' });
    return new OpenAIAdapter({
      apiKey: options.openaiApiKey ?? cfg.openaiApiKey,
      models: cfg.openaiModels,
    });
  }

  const cfg = loadAiConfig({ ...env, AI_PROVIDER: 'gemini' });
  return new GeminiAdapter({
    apiKey: options.geminiApiKey ?? cfg.geminiApiKey,
    models: cfg.geminiModels,
  });
}

export interface ProviderHealthStatus {
  activeProvider: string;
  providerValid: boolean;
  geminiConfigured: boolean;
  openaiConfigured: boolean;
  activeProviderConfigured: boolean;
}

export function getProviderHealthStatus(
  env: NodeJS.ProcessEnv = process.env
): ProviderHealthStatus {
  const geminiConfigured = Boolean(env.GEMINI_API_KEY?.trim());
  const openaiConfigured = Boolean(env.OPENAI_API_KEY?.trim());

  try {
    const activeProvider = resolveAiProviderId(env);
    return {
      activeProvider,
      providerValid: true,
      geminiConfigured,
      openaiConfigured,
      activeProviderConfigured:
        activeProvider === 'openai' ? openaiConfigured : geminiConfigured,
    };
  } catch {
    return {
      activeProvider: (env.AI_PROVIDER || '').trim().toLowerCase() || 'invalid',
      providerValid: false,
      geminiConfigured,
      openaiConfigured,
      activeProviderConfigured: false,
    };
  }
}
