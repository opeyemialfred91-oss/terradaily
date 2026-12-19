import { auth, getSageAuthHeaders, SageAuthRequiredError } from '../lib/firebase';
import { trackAnalyticsEvent } from '../lib/monitoring';
import { apiUrl } from '../lib/nativeBridge';
import {
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
  SageChatAttachment,
  SageGroundingSource,
  SageProposedAction,
} from '../types/telemetry';

function throwMappedAdvisorError(
  status: number,
  payload: { error?: string; code?: string },
  fallback: string
): never {
  const message = payload.error || fallback;
  if (status === 401) {
    throw new SageAuthRequiredError('signin', message);
  }
  if (status === 403 && payload.code === 'email_not_verified') {
    throw new SageAuthRequiredError('unverified', message);
  }
  throw new Error(message);
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function postToSageWithRetry<T extends { error?: string; code?: string }>(
  endpoint: string,
  body: unknown,
  fallbackError: string,
  timeoutMs = 28_000
): Promise<T> {
  const maxAttempts = 3;
  let forceTokenRefresh = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const headers = await getSageAuthHeaders(forceTokenRefresh);
    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(apiUrl(endpoint), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch (networkErr) {
      window.clearTimeout(timerId);
      const isTimeout =
        networkErr instanceof DOMException && networkErr.name === 'AbortError';
      if (attempt < maxAttempts) {
        const jitter = Math.round(Math.random() * 200);
        await waitMs(attempt * 420 + jitter);
        continue;
      }
      if (isTimeout) {
        throw new Error(
          'Sage took a moment longer than usual. Tap Retry and he will reply right away.'
        );
      }
      throw new Error(
        'Could not reach Sage right now. Please check your internet connection and tap Retry.'
      );
    } finally {
      window.clearTimeout(timerId);
    }

    const payload = (await res.json().catch(() => ({}))) as T;

    // Recover automatically from stale/cached auth claims on first attempt if user is signed in
    if (
      (res.status === 401 ||
        (res.status === 403 && payload.code === 'email_not_verified')) &&
      auth.currentUser &&
      !forceTokenRefresh
    ) {
      forceTokenRefresh = true;
      await waitMs(180);
      continue;
    }

    // Retry transient server/proxy/model 404, 408, 429, or 5xx hiccups automatically
    if (
      (res.status === 404 ||
        res.status === 408 ||
        res.status === 429 ||
        res.status >= 500) &&
      attempt < maxAttempts
    ) {
      const jitter = Math.round(Math.random() * 180);
      await waitMs(attempt * 380 + jitter);
      continue;
    }

    if (!res.ok) {
      const friendlyPayload =
        res.status === 404
          ? {
              ...payload,
              error: 'Sage service was briefly reconnecting. Please tap Send or Retry once more.',
            }
          : payload;
      throwMappedAdvisorError(res.status, friendlyPayload, fallbackError);
    }

    return payload;
  }

  throw new Error(fallbackError);
}

export async function analyzeHealthTelemetry(
  telemetry: HealthAdvisorTelemetry
): Promise<HealthAdvisorAnalysis> {
  const payload = await postToSageWithRetry<{
    analysis?: HealthAdvisorAnalysis;
    error?: string;
    code?: string;
  }>(
    '/api/advisor/analyze',
    { telemetry },
    'Sage analysis could not complete cleanly. Please try again.',
    38_000
  );

  if (!payload.analysis) {
    throw new Error('Sage returned an incomplete assessment. Please try again.');
  }

  return payload.analysis;
}

export interface SageChatResponse {
  reply: string;
  agentLabel?: string;
  sources?: SageGroundingSource[];
  proposedActions?: SageProposedAction[];
}

export interface SageChatRequestOptions {
  preferredAgent?: string;
  attachment?: SageChatAttachment | null;
  chatScope?: 'health' | 'sanctuary';
}

export async function sendAdvisorChatTurn(
  telemetry: HealthAdvisorTelemetry,
  messages: { role: 'user' | 'model'; text: string }[],
  options?: SageChatRequestOptions
): Promise<SageChatResponse> {
  const payload = await postToSageWithRetry<{
    reply?: string;
    agentLabel?: string;
    sources?: SageGroundingSource[];
    proposedActions?: SageProposedAction[];
    error?: string;
    code?: string;
  }>(
    '/api/advisor/chat',
    {
      telemetry,
      messages,
      ...(options?.chatScope ? { chatScope: options.chatScope } : {}),
      ...(options?.preferredAgent && options.preferredAgent !== 'auto'
        ? { preferredAgent: options.preferredAgent }
        : {}),
      ...(options?.attachment
        ? {
            attachment: {
              mimeType: options.attachment.mimeType,
              dataBase64: options.attachment.dataBase64,
            },
          }
        : {}),
    },
    'Sage could not respond right now. Please try again.',
    36_000
  );

  if (!payload.reply) {
    throw new Error('Sage returned an empty reply. Please try again.');
  }

  return {
    reply: payload.reply,
    agentLabel: payload.agentLabel,
    sources: Array.isArray(payload.sources) ? payload.sources : [],
    proposedActions: Array.isArray(payload.proposedActions)
      ? payload.proposedActions
      : [],
  };
}

export interface SageCalorieEstimate {
  estimatedCalories: number;
  normalizedFoodLabel: string;
  portionSummary: string;
  confidence: 'high' | 'medium' | 'low';
}

export async function estimateFoodCaloriesWithSage(input: {
  food: string;
  portion: string;
  portionCount?: number;
  portionUnit?: string;
  category?: string;
  knownCalories?: number;
  caloriesScope?: 'per_portion' | 'total';
}): Promise<SageCalorieEstimate> {
  const payload = await postToSageWithRetry<{
    estimate?: SageCalorieEstimate;
    error?: string;
    code?: string;
  }>(
    '/api/sage/estimate-calories',
    input,
    'Sage calorie estimation could not complete right now. Please try again.'
  );

  if (!payload.estimate) {
    throw new Error('Sage could not estimate calories for that entry. Please try again.');
  }

  trackAnalyticsEvent('calorie_estimate', {
    confidence: payload.estimate.confidence,
  });
  return payload.estimate;
}

export interface OrganizedMealDraft {
  id: string;
  food: string;
  portionCount: number;
  portionUnit: string;
  customUnit: string;
  dateKey: string;
  category: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
  intakeStage: 'previous' | 'current';
  timingLabel: string;
  knownCalories?: number;
  caloriesScope: 'per_portion' | 'total';
  needsPortion: boolean;
}

export async function organizeMealsWithSage(input: {
  rawText: string;
  selectedDate: string;
  currentMealSlot?: string;
}): Promise<{ organizationNote: string; items: OrganizedMealDraft[] }> {
  const payload = await postToSageWithRetry<{
    organizationNote?: string;
    items?: OrganizedMealDraft[];
    error?: string;
    code?: string;
  }>(
    '/api/sage/organize-meals',
    input,
    'Sage could not organize those meals right now. Please try again.'
  );

  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('Sage could not find individual foods to organize in that note.');
  }

  trackAnalyticsEvent('meal_organize', { itemCount: payload.items.length });
  return {
    organizationNote:
      payload.organizationNote ||
      `Organized ${payload.items.length} meal items ready for review.`,
    items: payload.items,
  };
}

export interface BatchCalorieRequestItem {
  id: string;
  food: string;
  portion: string;
  portionCount?: number;
  portionUnit?: string;
  category: string;
  dateKey?: string;
  timingLabel?: string;
  knownCalories?: number;
  caloriesScope?: 'per_portion' | 'total';
}

export interface BatchCalorieEstimateResult extends SageCalorieEstimate {
  id: string;
}

export async function estimateBatchCaloriesWithSage(
  items: BatchCalorieRequestItem[]
): Promise<BatchCalorieEstimateResult[]> {
  const payload = await postToSageWithRetry<{
    results?: BatchCalorieEstimateResult[];
    error?: string;
    code?: string;
  }>(
    '/api/sage/estimate-calories-batch',
    { items },
    'Sage could not calculate the organized meals right now. Please try again.',
    40_000
  );

  if (!Array.isArray(payload.results) || payload.results.length === 0) {
    throw new Error('Sage did not return calorie calculations for your organized meal list.');
  }

  trackAnalyticsEvent('calorie_estimate_batch', { itemCount: payload.results.length });
  return payload.results;
}

export async function transcribeSageAudio(input: {
  audioBase64: string;
  mimeType: string;
}): Promise<string> {
  const payload = await postToSageWithRetry<{
    text?: string;
    error?: string;
    code?: string;
  }>(
    '/api/sage/transcribe',
    input,
    'Sage could not transcribe that voice note. Please try again.',
    32_000
  );

  const text = (payload.text ?? '').trim();
  if (!text) {
    throw new Error('No clear speech was detected in that recording. Try speaking closer to the mic.');
  }

  trackAnalyticsEvent('sage_voice_transcribe');
  return text;
}

export async function speakSageReply(input: {
  text: string;
  style?: string;
}): Promise<{ audioBase64: string; mimeType: string }> {
  const payload = await postToSageWithRetry<{
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    code?: string;
  }>(
    '/api/sage/speak',
    input,
    'Sage voice playback could not load right now.',
    32_000
  );

  if (!payload.audioBase64) {
    throw new Error('Sage voice playback returned empty audio.');
  }

  trackAnalyticsEvent('sage_voice_speak');
  return {
    audioBase64: payload.audioBase64,
    mimeType: payload.mimeType || 'audio/wav',
  };
}
