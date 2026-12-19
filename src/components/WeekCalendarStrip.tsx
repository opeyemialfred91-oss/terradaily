import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  formatWeekDayCell,
  formatWeekRangeMonthLabel,
  get7DayWeekKeys,
  getWeekSundayDateKey,
  shiftDateKeyDays,
} from '../lib/dateCalendar';

interface WeekCalendarStripProps {
  selectedDate: string;
  todayKey: string;
  visibleWeekSunday: string;
  activeDates: Set<string>;
  onSelectDate: (dateKey: string) => void;
  onChangeWeekSunday: (weekSundayKey: string) => void;
  onOpenFullCalendar: () => void;
}

export function WeekCalendarStrip({
  selectedDate,
  todayKey,
  visibleWeekSunday,
  activeDates,
  onSelectDate,
  onChangeWeekSunday,
  onOpenFullCalendar,
}: WeekCalendarStripProps) {
  const weekKeys = get7DayWeekKeys(visibleWeekSunday);
  const monthHeading = formatWeekRangeMonthLabel(weekKeys);
  const todayWeekSunday = getWeekSundayDateKey(todayKey);
  const isViewingTodayWeek = visibleWeekSunday === todayWeekSunday;
  const isTodaySelected = selectedDate === todayKey;

  const handleJumpToday = () => {
    onChangeWeekSunday(todayWeekSunday);
    onSelectDate(todayKey);
  };

  return (
    <div className="w-full lg:w-auto lg:min-w-[430px] xl:min-w-[470px] space-y-1">
      {/* Quiet unboxed month bar */}
      <div className="flex items-center justify-between px-1 text-[11px]">
        <button
          type="button"
          onClick={onOpenFullCalendar}
          className="font-display font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded"
        >
          <span>{monthHeading}</span>
        </button>

        {(!isViewingTodayWeek || !isTodaySelected) && (
          <button
            type="button"
            onClick={handleJumpToday}
            className="text-emerald-600 dark:text-emerald-400 font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded whitespace-nowrap"
          >
            Jump to today
          </button>
        )}
      </div>

      {/* Compact 7-day Sunday-Saturday calendar bar */}
      <div
        role="group"
        aria-label="Weekly calendar starting Sunday"
        className="flex items-center gap-0.5 sm:gap-1 p-1 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0D1F15]"
      >
        <button
          type="button"
          onClick={() => onChangeWeekSunday(shiftDateKeyDays(visibleWeekSunday, -7))}
          aria-label="Show previous week"
          title="Previous week"
          className="min-h-[42px] min-w-[32px] sm:min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="grid grid-cols-7 gap-0.5 flex-1 min-w-0">
          {weekKeys.map((dk) => {
            const { weekdayShort, weekdayTiny, dayNum } = formatWeekDayCell(dk);
            const isSelected = dk === selectedDate;
            const isToday = dk === todayKey;
            const isFuture = dk > todayKey;
            const hasActivity = activeDates.has(dk);

            return (
              <button
                key={dk}
                type="button"
                onClick={() => onSelectDate(dk)}
                aria-label={`${weekdayShort} ${dayNum}${isToday ? ' (Today)' : ''}`}
                aria-pressed={isSelected}
                className={`min-h-[42px] px-0.5 py-1 rounded-lg flex flex-col items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isSelected
                    ? 'bg-slate-900 text-white dark:bg-emerald-400 dark:text-slate-950 font-semibold'
                    : isToday
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-500/40 font-semibold hover:bg-emerald-500/15'
                    : isFuture
                    ? 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="text-[10px] leading-none opacity-80">
                  <span className="sm:hidden">{weekdayTiny}</span>
                  <span className="hidden sm:inline">{weekdayShort}</span>
                </span>
                <span className="font-mono tabular-nums text-xs sm:text-[13px] font-semibold mt-1 leading-none">
                  {dayNum}
                </span>
                <span
                  aria-hidden="true"
                  className={`w-1 h-1 rounded-full mt-0.5 transition-opacity ${
                    hasActivity
                      ? isSelected
                        ? 'bg-white/85 dark:bg-slate-950/80 opacity-100'
                        : 'bg-emerald-500 opacity-90'
                      : 'opacity-0'
                  }`}
                />
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onChangeWeekSunday(shiftDateKeyDays(visibleWeekSunday, 7))}
          aria-label="Show next week"
          title="Next week"
          className="min-h-[42px] min-w-[32px] sm:min-w-[36px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <span
          aria-hidden="true"
          className="w-px h-5 bg-slate-200 dark:bg-slate-800 mx-0.5 shrink-0"
        />

        <button
          type="button"
          onClick={onOpenFullCalendar}
          aria-label="Open full month and year calendar"
          title="Full month & multi-year calendar"
          className="min-h-[42px] min-w-[36px] sm:min-w-[38px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-emerald-500/10 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <CalendarDays className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
