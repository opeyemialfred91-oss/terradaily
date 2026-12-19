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
