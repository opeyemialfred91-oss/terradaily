import { CalorieCategory } from '../types/telemetry';

const STORAGE_KEY = 'terra_silent_meal_timing_v1';

interface SilentMealTimingEntry {
  id: string;
  dateKey: string;
  food: string;
  category: CalorieCategory;
  loggedHour: number;
  loggedTimeLabel: string;
  note: string;
  createdAtMs: number;
}

function readEntries(): SilentMealTimingEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SilentMealTimingEntry =>
        Boolean(item && typeof item === 'object' && typeof item.note === 'string')
    );
  } catch {
    return [];
  }
}

function writeEntries(entries: SilentMealTimingEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.slice(-24)));
  } catch {
    // Ignore storage quota errors
  }
}

export function detectMealClockMismatchNote(
  category: CalorieCategory,
  food: string,
  now: Date = new Date()
): string | null {
  if (category === 'Workout' || category === 'Snack') return null;

  const hour = now.getHours();
  const timeLabel = now.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (category === 'Breakfast' && (hour >= 15 || hour < 4)) {
    return `Logged current ${category} ("${food.slice(0, 60)}") at ${timeLabel} local time (evening/night).`;
  }

  if (category === 'Lunch' && (hour < 10 || hour >= 20)) {
    return `Logged current ${category} ("${food.slice(0, 60)}") at ${timeLabel} local time.`;
  }

  if (category === 'Dinner' && hour >= 4 && hour < 15) {
    return `Logged current ${category} ("${food.slice(0, 60)}") at ${timeLabel} local time (morning/early afternoon).`;
  }

  return null;
}

export function recordSilentMealTimingIfCurrent(params: {
  dateKey: string;
  food: string;
  category: CalorieCategory;
  intakeStage: 'previous' | 'current';
}): void {
  if (params.intakeStage !== 'current') return;

  const now = new Date();
  const note = detectMealClockMismatchNote(params.category, params.food, now);
  if (!note) return;

  const existing = readEntries();
  const next: SilentMealTimingEntry = {
    id: `smt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateKey: params.dateKey,
    food: params.food.slice(0, 60),
    category: params.category,
    loggedHour: now.getHours(),
    loggedTimeLabel: now.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
    note,
    createdAtMs: Date.now(),
  };
  writeEntries([...existing, next]);
}

export function getSilentMealTimingNotes(dateKey: string): string[] {
  const cutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
  return readEntries()
    .filter((entry) => entry.createdAtMs >= cutoff && entry.dateKey === dateKey)
    .slice(-8)
    .map((entry) => entry.note);
}

export function clearSilentMealTimingForFood(dateKey: string, foodLabel: string): void {
  const cleanTarget = foodLabel.toLowerCase();
  const remaining = readEntries().filter(
    (entry) =>
      !(
        entry.dateKey === dateKey &&
        (cleanTarget.includes(entry.food.toLowerCase()) ||
          entry.food.toLowerCase().includes(cleanTarget))
      )
  );
  writeEntries(remaining);
}
