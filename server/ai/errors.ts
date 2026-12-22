import type { AiProviderId } from './types.ts';

export class AiProviderError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;
  readonly nonRetryable: boolean;
  readonly provider?: AiProviderId;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      retryable?: boolean;
      nonRetryable?: boolean;
      provider?: AiProviderId;
      cause?: unknown;
    } = {}
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'AiProviderError';
    this.status = options.status ?? 500;
    this.code = options.code ?? 'ai_provider_error';
    this.retryable = Boolean(options.retryable);
    this.nonRetryable = Boolean(options.nonRetryable);
    this.provider = options.provider;
  }
}

export function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new AiProviderError(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`, {
          status: 504,
          code: 'timeout',
          retryable: true,
        })
      );
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export function parseEmbeddedSdkError(
  rawMsg: string
): { code?: number; message?: string; statusText?: string } {
  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
        status?: string;
      };
      const inner = parsed.error ?? parsed;
      return {
        code: typeof inner.code === 'number' ? inner.code : undefined,
        message: typeof inner.message === 'string' ? inner.message : undefined,
        statusText: typeof inner.status === 'string' ? inner.status : undefined,
      };
    } catch {
      // Fall through to plain message parsing
    }
  }
  return {};
}

export function friendlyAiErrorMessage(status: number, rawMessage: string): string {
  if (
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|invalid_api_key|incorrect api key/i.test(
      rawMessage
    ) ||
    status === 401 ||
    status === 403
  ) {
    return 'Sage API key could not be validated. Please check Settings > Secrets.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate_limit|insufficient_quota/i.test(rawMessage)) {
    return 'Sage is handling a lot of requests right now. Wait a moment and tap Retry.';
  }
  if (status === 501 || /capability_unsupported|unsupported capability/i.test(rawMessage)) {
    return rawMessage || 'This AI capability is not supported by the active provider.';
  }
  if (
    status === 404 ||
    (status >= 500 && status !== 503) ||
    /NOT_FOUND|overloaded|UNAVAILABLE|DEADLINE_EXCEEDED|timed out|timeout|ECONNRESET|fetch failed/i.test(
      rawMessage
    )
  ) {
    return 'Sage had a brief connection hiccup. Please tap Retry and he will answer right away.';
  }
  if (status === 503 && /is not configured|invalid_ai_provider/i.test(rawMessage)) {
    return rawMessage;
  }
  if (status === 503) {
    return 'Sage had a brief connection hiccup. Please tap Retry and he will answer right away.';
  }
  const clean = rawMessage.replace(/\s+/g, ' ').trim();
  return clean && clean.length <= 220 ? clean : 'Unable to reach Sage right now. Please try again.';
}

export function extractAiErrorDetails(err: unknown): {
  status: number;
  message: string;
  rawMessage: string;
  code?: string;
} {
  if (err instanceof AiProviderError) {
    const rawNormalizedStatus = err.status >= 400 && err.status < 600 ? err.status : 500;
    const normalizedStatus = rawNormalizedStatus === 404 ? 502 : rawNormalizedStatus;
    return {
      status: normalizedStatus,
      message: friendlyAiErrorMessage(normalizedStatus, err.message),
      rawMessage: err.message,
      code: err.code,
    };
  }

  if (err && typeof err === 'object') {
    const maybe = err as {
      status?: number;
      statusCode?: number;
      code?: number | string;
      message?: string;
      cause?: { code?: string; message?: string };
      error?: { message?: string; code?: string };
    };
    const rawMsg = [
      typeof maybe.message === 'string' ? maybe.message : '',
      typeof maybe.error?.message === 'string' ? maybe.error.message : '',
      typeof maybe.cause?.message === 'string' ? maybe.cause.message : '',
      typeof maybe.cause?.code === 'string' ? maybe.cause.code : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    const embedded = parseEmbeddedSdkError(rawMsg);
    let status =
      typeof maybe.status === 'number'
        ? maybe.status
        : typeof maybe.statusCode === 'number'
        ? maybe.statusCode
        : typeof embedded.code === 'number'
        ? embedded.code
        : 500;

    if (status === 500 && /\b503\b|UNAVAILABLE|overloaded/i.test(rawMsg)) status = 503;
    else if (status === 500 && /\b429\b|RESOURCE_EXHAUSTED|insufficient_quota/i.test(rawMsg)) status = 429;
    else if (status === 500 && /\b504\b|DEADLINE_EXCEEDED|timed out/i.test(rawMsg)) status = 504;
    else if (status === 500 && /\b404\b|NOT_FOUND/i.test(rawMsg)) status = 404;
    else if (status === 500 && /\b400\b|INVALID_ARGUMENT/i.test(rawMsg)) status = 400;
    else if (status === 500 && /\b401\b|invalid_api_key/i.test(rawMsg)) status = 401;
    else if (status === 500 && /\b403\b|PERMISSION_DENIED/i.test(rawMsg)) status = 403;

    // Never propagate upstream provider 404 as Express API 404 (confuses client/proxy routing)
    const rawNormalizedStatus = status >= 400 && status < 600 ? status : 500;
    const normalizedStatus = rawNormalizedStatus === 404 ? 502 : rawNormalizedStatus;
    const baseMsg = embedded.message || rawMsg || 'Unable to reach AI service.';
    return {
      status: normalizedStatus,
      message: friendlyAiErrorMessage(normalizedStatus, baseMsg),
      rawMessage: baseMsg,
      code: typeof maybe.code === 'string' ? maybe.code : maybe.error?.code,
    };
  }

  return {
    status: 500,
    message: 'Unexpected server error calling Sage AI.',
    rawMessage: 'Unexpected error',
  };
}

export function isNonRetryableKeyOrSafetyError(err: unknown): boolean {
  if (err instanceof AiProviderError && err.nonRetryable) return true;
  const { status, rawMessage, code } = extractAiErrorDetails(err);
  if (status === 401 || status === 403 || status === 501) return true;
  if (
    code === 'provider_not_configured' ||
    code === 'invalid_ai_provider' ||
    code === 'capability_unsupported'
  ) {
    return true;
  }
  if (
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|GEMINI_API_KEY is not configured|OPENAI_API_KEY is not configured|invalid_api_key|incorrect api key/i.test(
      rawMessage
    )
  ) {
    return true;
  }
  if (/PROHIBITED_CONTENT|SAFETY|BLOCKLIST|content_filter/i.test(rawMessage)) return true;
  return false;
}

export function isTransientAiError(err: unknown): boolean {
  if (isNonRetryableKeyOrSafetyError(err)) return false;
  if (err instanceof AiProviderError && err.retryable) return true;
  const { status, rawMessage } = extractAiErrorDetails(err);
  if (status === 404 || status === 408 || status === 429 || status >= 500) return true;
  return /not_found|timeout|timed out|econnreset|enotfound|etimedout|socket|abort|fetch failed|overloaded|unavailable|resource_exhausted|deadline_exceeded|internal|empty response|rate_limit/i.test(
    rawMessage
  );
}

export function parseJsonSafelyFromModel(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const candidates = [trimmed];
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (unfenced && unfenced !== trimmed) {
    candidates.push(unfenced);
  }
  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(unfenced.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}
