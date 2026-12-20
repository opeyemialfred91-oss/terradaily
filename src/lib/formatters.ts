export function formatDuration(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h 0m`;
  return `${h}h ${m}m`;
}

export function formatDataSize(mb: number): string {
  if (!Number.isFinite(mb) || mb <= 0) return '0 MB';
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(2)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

export function formatDateShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDayPill(dateKey: string): { weekday: string; day: string } {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return { weekday: '', day: dateKey };
  const date = new Date(y, m - 1, d);
  return {
    weekday: date.toLocaleDateString('en-US', { weekday: 'short' }),
    day: String(d),
  };
}

export function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

const CALORIE_CATEGORY_ORDER: Record<string, number> = {
  Dinner: 4,
  Snack: 3,
  Lunch: 2,
  Breakfast: 1,
  Workout: 0,
};

function extractCalorieLogTimestamp(logId: string): number {
  const match = /^cal_(\d{10,})/.exec(logId);
  if (!match) return 0;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function sortCalorieLogsNewestFirst<
  T extends { logId: string; dateKey: string; category?: string }
>(logs: T[]): T[] {
  return [...logs].sort((a, b) => {
    const dateCmp = b.dateKey.localeCompare(a.dateKey);
    if (dateCmp !== 0) return dateCmp;

    const tsA = extractCalorieLogTimestamp(a.logId);
    const tsB = extractCalorieLogTimestamp(b.logId);
    if (tsA !== tsB) return tsB - tsA;

    const catA = CALORIE_CATEGORY_ORDER[a.category ?? ''] ?? 0;
    const catB = CALORIE_CATEGORY_ORDER[b.category ?? ''] ?? 0;
    if (catA !== catB) return catB - catA;

    return b.logId.localeCompare(a.logId);
  });
}

