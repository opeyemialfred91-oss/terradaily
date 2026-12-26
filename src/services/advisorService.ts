import { auth, getSageAuthHeaders, SageAuthRequiredError } from '../lib/firebase';
import { trackAnalyticsEvent } from '../lib/monitoring';
import { apiUrl } from '../lib/nativeBridge';
import {
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
  MealGoalMode,
  MealTimetableEntry,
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

function describeFetchError(err: unknown): string {
  if (err instanceof Error) {
    const cleanName = err.name && err.name !== 'Error' ? err.name : '';
    const cleanMsg = (err.message || '').replace(/\s+/g, ' ').trim();
    if (cleanName && cleanMsg) return `${cleanName}: ${cleanMsg}`;
    return cleanMsg || cleanName || 'network error';
  }
  return String(err || 'network error');
}

interface ApiHealthProbeResult {
  kind: 'redirect' | 'html' | 'ok' | 'http_error' | 'unreachable';
  detail: string;
}

async function probeApiHealth(): Promise<ApiHealthProbeResult> {
  const controller = new AbortController();
  const timerId = window.setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(apiUrl('/api/health'), {
      method: 'GET',
      credentials: 'same-origin',
      redirect: 'manual',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      return { kind: 'redirect', detail: `redirect (type=${res.type}, status=${res.status})` };
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      return { kind: 'html', detail: `HTTP ${res.status} text/html` };
    }
    if (res.ok) {
      return { kind: 'ok', detail: `HTTP ${res.status} ok` };
    }
    return { kind: 'http_error', detail: `HTTP ${res.status} (${contentType || 'no type'})` };
  } catch (probeErr) {
    return { kind: 'unreachable', detail: describeFetchError(probeErr) };
  } finally {
    window.clearTimeout(timerId);
  }
}

function postViaXhr(
  url: string,
  headers: Record<string, string>,
  serializedBody: string,
  timeoutMs: number
): Promise<{
  status: number;
  contentType: string;
  bodyText: string;
  redirectedToAuth: boolean;
}> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.withCredentials = true;
    xhr.timeout = timeoutMs;
    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.onload = () => {
      const responseUrl = xhr.responseURL || '';
      const redirectedToAuth =
        /__cookie_check|applet-auth-bridge|vercel\.com\/sso-api|\/_vercel/i.test(responseUrl);
      resolve({
        status: xhr.status,
        contentType: (xhr.getResponseHeader('content-type') || '').toLowerCase(),
        bodyText: typeof xhr.responseText === 'string' ? xhr.responseText : '',
        redirectedToAuth,
      });
    };
    xhr.onerror = () => reject(new Error('XHR network error (status 0)'));
    xhr.ontimeout = () => reject(new DOMException('Timeout', 'AbortError'));
    xhr.send(serializedBody);
  });
}

async function postToSageWithRetry<T extends { error?: string; code?: string }>(
  endpoint: string,
  body: unknown,
  fallbackError: string,
  timeoutMs = 28_000
): Promise<T> {
  let serializedBody: string;
  try {
    serializedBody = JSON.stringify(body);
  } catch (serializeErr) {
    throw new Error(
      `Unable to prepare your Sage request (${describeFetchError(serializeErr)}). Try again without attachments.`
    );
  }
  const sizeKb = Math.max(1, Math.round(serializedBody.length / 1024));
  const targetUrl = apiUrl(endpoint);
  const maxAttempts = 3;
  let forceTokenRefresh = false;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const headers = await getSageAuthHeaders(forceTokenRefresh);
    const controller = new AbortController();
    const timerId = window.setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: serializedBody,
        signal: controller.signal,
        credentials: 'same-origin',
        redirect: 'manual',
        ...(attempt < maxAttempts ? { cache: 'no-store' as RequestCache } : {}),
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
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error(
          'Your device appears to be offline. Reconnect to Wi-Fi or mobile data and tap Retry.'
        );
      }

      // Fallback attempt via XMLHttpRequest in case fetch/Service Worker/redirect handling dropped the request
      let xhrHandledError: Error | null = null;
      try {
        const xhrRes = await postViaXhr(targetUrl, headers, serializedBody, timeoutMs);
        if (xhrRes.redirectedToAuth || (xhrRes.status >= 300 && xhrRes.status < 400)) {
          xhrHandledError = new Error(
            'This app link redirected to a login or security check before reaching Sage. Open the public app URL directly in your browser (or disable Deployment Protection on Vercel) and try again.'
          );
        } else if (xhrRes.contentType.includes('text/html')) {
          xhrHandledError = new Error(
            'The server returned a sign-in/refresh page instead of a Sage reply. Reload this page or check your deployed app URL and try again.'
          );
        } else {
          const xhrPayload = (() => {
            try {
              return JSON.parse(xhrRes.bodyText) as T;
            } catch {
              return {} as T;
            }
          })();
          if (xhrRes.status >= 200 && xhrRes.status < 300) {
            return xhrPayload;
          }
          if (xhrRes.status > 0) {
            throwMappedAdvisorError(xhrRes.status, xhrPayload, fallbackError);
          }
        }
      } catch (xhrErr) {
        if (xhrErr instanceof Error && !/XHR network error|Timeout/i.test(xhrErr.message)) {
          xhrHandledError = xhrErr;
        }
      }
      if (xhrHandledError) {
        throw xhrHandledError;
      }

      const probe = await probeApiHealth();
      if (probe.kind === 'redirect' || probe.kind === 'html') {
        throw new Error(
          'This app link redirected to a login or security check before reaching Sage. Open your public app URL directly in a browser tab (or turn off Vercel Deployment Protection for testers) and try again.'
        );
      }
      if (probe.kind === 'http_error') {
        throw new Error(
          `Sage could not reach the app server right now (${probe.detail}). Please refresh the page once and tap Retry.`
        );
      }
      if (probe.kind === 'ok') {
        throw new Error(
          `The server is online, but your browser blocked the Sage request (~${sizeKb} KB). Try refreshing once or opening the app directly in a new tab.`
        );
      }
      const inIframe = typeof window !== 'undefined' && window.top !== window.self;
      throw new Error(
        inIframe
          ? 'This preview window is blocking connections to the app server. Open the public app URL directly in its own browser tab (and allow cookies or pause any ad blocker/VPN for this site), then try Sage again.'
          : 'Your browser could not connect to the app server. Check that no ad blocker, VPN, or firewall is blocking this site, refresh the page, and tap Retry.'
      );
    } finally {
      window.clearTimeout(timerId);
    }

    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      throw new Error(
        'Your session needs a quick refresh—please reload this page once and try again.'
      );
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      if (attempt < maxAttempts) {
        const jitter = Math.round(Math.random() * 180);
        await waitMs(attempt * 380 + jitter);
        continue;
      }
      throw new Error(
        'The server returned a web page instead of a Sage reply. Please reload this page once and try again.'
      );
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

export interface SageMealTimetableSafeguardSummary {
  ageTier: 'child' | 'teen' | 'adult' | 'older_adult';
  effectiveGoal: MealGoalMode;
  goalWasAdjusted: boolean;
  targetCaloriesKcal: number;
  safeFloorKcal: number;
  estimatedMaintenanceKcal: number;
  guidanceLabel: string;
  safetyNotice: string;
}

export interface SageMealTimetableResponse {
  summary: string;
  targetCaloriesKcal: number;
  safeguard: SageMealTimetableSafeguardSummary;
  entries: MealTimetableEntry[];
}

export async function generateMealTimetableWithSage(input: {
  scope: 'day' | 'week';
  dayOfWeek?: number;
  goalMode: MealGoalMode;
  preferences?: string;
  onboardingGoals?: string[];
  dailyStepGoal?: number;
  recentCaloriesBurnt?: number;
  profile: {
    weightKg: number;
    heightCm: number;
    waistCm: number;
    hipCm: number;
    age: number;
    sex: 'male' | 'female' | 'non-binary';
    weatherCity: string;
  };
  bmrKcal: number;
  preferredName?: string;
}): Promise<SageMealTimetableResponse> {
  const payload = await postToSageWithRetry<{
    summary?: string;
    targetCaloriesKcal?: number;
    safeguard?: SageMealTimetableSafeguardSummary;
    entries?: MealTimetableEntry[];
    error?: string;
    code?: string;
  }>(
    '/api/sage/meal-timetable',
    input,
    'Sage could not draft a meal timetable right now. Please try again.',
    45_000
  );

  if (!Array.isArray(payload.entries) || payload.entries.length === 0 || !payload.safeguard) {
    throw new Error('Sage returned an incomplete meal timetable. Please try again.');
  }

  trackAnalyticsEvent('meal_timetable_generate', {
    scope: input.scope,
    count: payload.entries.length,
  });

  return {
    summary: payload.summary || 'Balanced timetable ready for review.',
    targetCaloriesKcal: Number(payload.targetCaloriesKcal || payload.safeguard.targetCaloriesKcal),
    safeguard: payload.safeguard,
    entries: payload.entries,
  };
}

