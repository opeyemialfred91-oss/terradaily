import type {
  HealthAdvisorAnalysis,
  HealthAdvisorTelemetry,
} from '../types/telemetry';

export interface SageReportSnapshotMeta {
  reportId: string;
  dateKey: string;
  generatedAtMs: number;
  caloriesTaken: number;
  workoutCaloriesBurnt: number;
  waterIntakeMl: number;
  mealLogCount: number;
  workoutLogCount: number;
  sleepLoggedCount: number;
  totalSteps: number;
}

export type SageReportFreshnessStatus =
  | 'missing'
  | 'fresh'
  | 'stale_day'
  | 'stale_telemetry';

export interface SageReportFreshness {
  status: SageReportFreshnessStatus;
  reason: string | null;
  shouldHideReport: boolean;
  caloriesDelta: number;
  waterDeltaMl: number;
}

const META_STORAGE_KEY = 'terra_sage_report_meta_v1';

const NO_MEALS_CLAIM_RE =
  /\b(?:no\s+meals?\s+(?:logged|recorded|entered)|haven['’]?t\s+logged\s+(?:any\s+)?meals?|not\s+logged\s+(?:any\s+)?meals?|without\s+(?:any\s+)?meals?\s+logged|zero\s+meals?\s+logged)\b/i;

function readMetaStore(): Record<string, SageReportSnapshotMeta> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, SageReportSnapshotMeta>)
      : {};
  } catch {
    return {};
  }
}

function makeStoreKey(uid: string | undefined, reportId: string): string {
  return `${uid || 'local-device'}::${reportId}`;
}

export function buildSageReportSnapshotMeta(
  reportId: string,
  telemetry: HealthAdvisorTelemetry,
  generatedAtMs: number = Date.now()
): SageReportSnapshotMeta {
  return {
    reportId,
    dateKey: telemetry.dateKey,
    generatedAtMs,
    caloriesTaken: Math.round(telemetry.caloriesTaken || 0),
    workoutCaloriesBurnt: Math.round(telemetry.workoutCaloriesBurnt || 0),
    waterIntakeMl: Math.round(telemetry.waterIntakeMl || 0),
    mealLogCount: Array.isArray(telemetry.mealLogs) ? telemetry.mealLogs.length : 0,
    workoutLogCount: Array.isArray(telemetry.workoutLogs)
      ? telemetry.workoutLogs.length
      : 0,
    sleepLoggedCount: telemetry.sleepSummary?.selectedDate?.sessions?.length ?? 0,
    totalSteps: Math.round(telemetry.totalSteps || 0),
  };
}

export function saveSageReportMeta(
  uid: string | undefined,
  meta: SageReportSnapshotMeta
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const store = readMetaStore();
    store[makeStoreKey(uid, meta.reportId)] = meta;
    // Keep at most 30 recent report snapshots
    const keys = Object.keys(store);
    if (keys.length > 30) {
      keys
        .sort((a, b) => (store[a]?.generatedAtMs ?? 0) - (store[b]?.generatedAtMs ?? 0))
        .slice(0, keys.length - 30)
        .forEach((k) => {
          delete store[k];
        });
    }
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function loadSageReportMeta(
  uid: string | undefined,
  reportId: string | undefined
): SageReportSnapshotMeta | null {
  if (!reportId) return null;
  const store = readMetaStore();
  return store[makeStoreKey(uid, reportId)] ?? null;
}

export function analysisClaimsNoMealsLogged(
  analysis: HealthAdvisorAnalysis | null | undefined
): boolean {
  if (!analysis) return false;
  const combinedText = [
    analysis.headline,
    analysis.summary,
    ...(analysis.detectedFlags ?? []).map((f) => `${f.metric} ${f.observation}`),
    ...(analysis.doMore ?? []),
    ...(analysis.doLess ?? []),
  ].join(' ');
  return NO_MEALS_CLAIM_RE.test(combinedText);
}

/**
 * Evaluates whether a saved Sage report is still accurate for the currently selected day
 * and live telemetry totals. Prevents older-day reports or reports contradicting newly
 * logged meals/water/sleep from displaying as current truth.
 */
export function evaluateSageReportFreshness(params: {
  reportDateKey: string | null | undefined;
  selectedDate: string;
  analysis: HealthAdvisorAnalysis | null | undefined;
  savedMeta: SageReportSnapshotMeta | null;
  liveTelemetry: HealthAdvisorTelemetry;
}): SageReportFreshness {
  const { reportDateKey, selectedDate, analysis, savedMeta, liveTelemetry } = params;
  if (!analysis) {
    return {
      status: 'missing',
      reason: null,
      shouldHideReport: true,
      caloriesDelta: 0,
      waterDeltaMl: 0,
    };
  }

  // Never show a report from another date as today's active Sage update
  if (!reportDateKey || reportDateKey !== selectedDate) {
    return {
      status: 'stale_day',
      reason: reportDateKey
        ? `This summary is from ${reportDateKey}. Run a check-up for ${selectedDate}.`
        : 'This summary is from an earlier day. Run a check-up for today.',
      shouldHideReport: true,
      caloriesDelta: 0,
      waterDeltaMl: 0,
    };
  }

  const liveCalories = Math.round(liveTelemetry.caloriesTaken || 0);
  const liveWater = Math.round(liveTelemetry.waterIntakeMl || 0);
  const liveMealCount = Array.isArray(liveTelemetry.mealLogs)
    ? liveTelemetry.mealLogs.length
    : 0;
  const liveWorkoutBurn = Math.round(liveTelemetry.workoutCaloriesBurnt || 0);
  const liveSleepCount =
    liveTelemetry.sleepSummary?.selectedDate?.sessions?.length ?? 0;

  // Immediate contradiction guard: works even for legacy reports stored before metadata tracking
  if ((liveCalories > 0 || liveMealCount > 0) && analysisClaimsNoMealsLogged(analysis)) {
    return {
      status: 'stale_telemetry',
      reason: `You've logged ${liveCalories.toLocaleString()} kcal today since this summary was generated.`,
      shouldHideReport: true,
      caloriesDelta: liveCalories - (savedMeta?.caloriesTaken ?? 0),
      waterDeltaMl: liveWater - (savedMeta?.waterIntakeMl ?? 0),
    };
  }

  if (savedMeta && savedMeta.dateKey === selectedDate) {
    const caloriesDelta = liveCalories - savedMeta.caloriesTaken;
    const waterDeltaMl = liveWater - savedMeta.waterIntakeMl;
    const workoutDelta = liveWorkoutBurn - savedMeta.workoutCaloriesBurnt;
    const mealCountChanged = liveMealCount !== savedMeta.mealLogCount;
    const sleepCountChanged = liveSleepCount !== savedMeta.sleepLoggedCount;

    if (
      savedMeta.caloriesTaken === 0 &&
      liveCalories > 0
    ) {
      return {
        status: 'stale_telemetry',
        reason: `You've logged ${liveCalories.toLocaleString()} kcal since this check-up. Refresh for an updated summary.`,
        shouldHideReport: true,
        caloriesDelta,
        waterDeltaMl,
      };
    }

    if (mealCountChanged || Math.abs(caloriesDelta) >= 150) {
      const sign = caloriesDelta >= 0 ? '+' : '';
      return {
        status: 'stale_telemetry',
        reason:
          caloriesDelta !== 0
            ? `Meals updated since this check-up (${sign}${caloriesDelta.toLocaleString()} kcal). Refresh for fresh guidance.`
            : 'Meals updated since this check-up. Refresh for fresh guidance.',
        shouldHideReport: false,
        caloriesDelta,
        waterDeltaMl,
      };
    }

    if (Math.abs(waterDeltaMl) >= 300) {
      const deltaL = Math.abs(waterDeltaMl / 1000).toFixed(2);
      return {
        status: 'stale_telemetry',
        reason: `Hydration updated since this check-up (${waterDeltaMl > 0 ? '+' : '-'}${deltaL} L). Refresh for fresh guidance.`,
        shouldHideReport: false,
        caloriesDelta,
        waterDeltaMl,
      };
    }

    if (Math.abs(workoutDelta) >= 150 || sleepCountChanged) {
      return {
        status: 'stale_telemetry',
        reason: 'New workout or sleep data logged since this check-up. Refresh for fresh guidance.',
        shouldHideReport: false,
        caloriesDelta,
        waterDeltaMl,
      };
    }
  }

  return {
    status: 'fresh',
    reason: null,
    shouldHideReport: false,
    caloriesDelta: 0,
    waterDeltaMl: 0,
  };
}
