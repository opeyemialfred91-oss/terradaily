export interface MonthGridCell {
  dateKey: string;
  day: number;
  inMonth: boolean;
}

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const MONTH_FULL_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_SHORT_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_TINY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function toDateKeyLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  }
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function shiftDateKeyDays(dateKey: string, deltaDays: number): string {
  const dt = parseDateKeyLocal(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return toDateKeyLocal(dt);
}

/**
 * Returns the Sunday ('YYYY-MM-DD') starting the 7-day week containing `dateKey`.
 */
export function getWeekSundayDateKey(dateKey: string): string {
  const dt = parseDateKeyLocal(dateKey);
  const dow = dt.getDay(); // 0 = Sunday .. 6 = Saturday
  dt.setDate(dt.getDate() - dow);
  return toDateKeyLocal(dt);
}

/**
 * Returns the 7 date keys (Sunday through Saturday) starting at `weekSundayKey`.
 */
export function get7DayWeekKeys(weekSundayKey: string): string[] {
  const sunday = getWeekSundayDateKey(weekSundayKey);
  const keys: string[] = [];
  for (let i = 0; i < 7; i++) {
    keys.push(shiftDateKeyDays(sunday, i));
  }
  return keys;
}

export function formatWeekDayCell(dateKey: string): {
  weekdayShort: string;
  weekdayTiny: string;
  dayNum: number;
} {
  const dt = parseDateKeyLocal(dateKey);
  const dow = dt.getDay();
  return {
    weekdayShort: WEEKDAY_SHORT_NAMES[dow] ?? '',
    weekdayTiny: WEEKDAY_TINY_NAMES[dow] ?? '',
    dayNum: dt.getDate(),
  };
}

export function formatWeekRangeMonthLabel(weekKeys: string[]): string {
  if (weekKeys.length === 0) return '';
  const first = parseDateKeyLocal(weekKeys[0]);
  const last = parseDateKeyLocal(weekKeys[weekKeys.length - 1]);
  const fy = first.getFullYear();
  const ly = last.getFullYear();
  const fm = first.getMonth();
  const lm = last.getMonth();

  if (fy === ly && fm === lm) {
    return `${MONTH_FULL_NAMES[fm]} ${fy}`;
  }
  if (fy === ly) {
    return `${MONTH_SHORT_NAMES[fm]} – ${MONTH_SHORT_NAMES[lm]} ${fy}`;
  }
  return `${MONTH_SHORT_NAMES[fm]} ${fy} – ${MONTH_SHORT_NAMES[lm]} ${ly}`;
}

export function getMonthLabel(year: number, monthIndex: number): string {
  return `${MONTH_FULL_NAMES[monthIndex] ?? ''} ${year}`;
}

/**
 * Builds a Sunday-first calendar grid for `(year, monthIndex)` containing 35 or 42 cells.
 */
export function buildSundayFirstMonthGrid(
  year: number,
  monthIndex: number
): MonthGridCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0);
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12, 0, 0).getDate();
  const startDow = firstOfMonth.getDay(); // 0 = Sunday

  const cells: MonthGridCell[] = [];
  for (let i = 0; i < startDow; i++) {
    const prevDate = new Date(year, monthIndex, 1 - (startDow - i), 12, 0, 0);
    cells.push({
      dateKey: toDateKeyLocal(prevDate),
      day: prevDate.getDate(),
      inMonth: false,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const cur = new Date(year, monthIndex, d, 12, 0, 0);
    cells.push({
      dateKey: toDateKeyLocal(cur),
      day: d,
      inMonth: true,
    });
  }

  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailing = 7 - remainder;
    for (let i = 1; i <= trailing; i++) {
      const nextDate = new Date(year, monthIndex + 1, i, 12, 0, 0);
      cells.push({
        dateKey: toDateKeyLocal(nextDate),
        day: nextDate.getDate(),
        inMonth: false,
      });
    }
  }

  return cells;
}
