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
          className="font-sans font-semibold text-[#343B35] dark:text-[#E5EBE3] hover:text-[#284B38] dark:hover:text-[#C8DEC7] transition-colors inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded"
        >
          <span>{monthHeading}</span>
        </button>

        {(!isViewingTodayWeek || !isTodaySelected) && (
          <button
            type="button"
            onClick={handleJumpToday}
            className="text-[#284B38] dark:text-[#A8C2AA] font-semibold hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] rounded whitespace-nowrap"
          >
            Jump to today
          </button>
        )}
      </div>

      {/* Compact 7-day Sunday-Saturday calendar strip */}
      <div
        role="group"
        aria-label="Weekly calendar starting Sunday"
        className="flex items-center gap-0.5 sm:gap-1 p-1 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018]"
      >
        <button
          type="button"
          onClick={() => onChangeWeekSunday(shiftDateKeyDays(visibleWeekSunday, -7))}
          aria-label="Show previous week"
          title="Previous week"
          className="min-h-[44px] min-w-[34px] sm:min-w-[38px] rounded-xl flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1C2C22] hover:text-[#284B38] dark:hover:text-[#F2F0E8] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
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
                className={`min-h-[44px] px-0.5 py-1 rounded-xl flex flex-col items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                  isSelected
                    ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611] font-semibold'
                    : isToday
                    ? 'bg-[#78977B]/12 text-[#284B38] dark:text-[#C8DEC7] ring-1 ring-inset ring-[#78977B]/45 font-semibold hover:bg-[#78977B]/20'
                    : isFuture
                    ? 'text-[#788479] dark:text-[#869688] hover:bg-[#ECEAE0] dark:hover:bg-[#1C2C22]'
                    : 'text-[#343B35] dark:text-[#E5EBE3] hover:bg-[#ECEAE0] dark:hover:bg-[#1C2C22]'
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
                        ? 'bg-[#F6F5EF]/90 dark:bg-[#0D1611]/80 opacity-100'
                        : 'bg-[#78977B] opacity-90'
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
          className="min-h-[44px] min-w-[34px] sm:min-w-[38px] rounded-xl flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1C2C22] hover:text-[#284B38] dark:hover:text-[#F2F0E8] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
        >
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <span
          aria-hidden="true"
          className="w-px h-5 bg-[#DEDCCF] dark:bg-[#24352B] mx-0.5 shrink-0"
        />

        <button
          type="button"
          onClick={onOpenFullCalendar}
          aria-label="Open full month and year calendar"
          title="Full month & multi-year calendar"
          className="min-h-[44px] min-w-[38px] rounded-xl flex items-center justify-center text-[#4A564C] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1C2C22] hover:text-[#284B38] dark:hover:text-[#F2F0E8] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
        >
          <CalendarDays className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
