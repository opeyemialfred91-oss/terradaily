import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  buildSundayFirstMonthGrid,
  getMonthLabel,
  parseDateKeyLocal,
} from '../lib/dateCalendar';
import { formatDateShort } from '../lib/formatters';
import { ZodiacSeasonEmblem } from './ZodiacSeasonEmblem';

interface FullCalendarModalProps {
  isOpen: boolean;
  selectedDate: string;
  todayKey: string;
  initialFocusDate: string;
  activeDates: Set<string>;
  onSelectDate: (dateKey: string) => void;
  onClose: () => void;
}

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const YEAR_OPTIONS = Array.from({ length: 101 }, (_, idx) => 1950 + idx);

export function FullCalendarModal({
  isOpen,
  selectedDate,
  todayKey,
  initialFocusDate,
  activeDates,
  onSelectDate,
  onClose,
}: FullCalendarModalProps) {
  const focusParsed = useMemo(
    () => parseDateKeyLocal(initialFocusDate || selectedDate || todayKey),
    [initialFocusDate, selectedDate, todayKey]
  );
  const initialYear = focusParsed.getFullYear();

  const [years, setYears] = useState<number[]>(() => [
    initialYear - 1,
    initialYear,
    initialYear + 1,
  ]);
  const [visibleYear, setVisibleYear] = useState<number>(initialYear);
  const [pendingScrollMonthKey, setPendingScrollMonthKey] = useState<string | null>(
    null
  );

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const prevScrollHeightRef = useRef<number | null>(null);
  const autoReadyRef = useRef(false);

  // Reset centered 3-year window & scroll target cleanly whenever modal opens
  useEffect(() => {
    if (!isOpen) {
      autoReadyRef.current = false;
      return;
    }
    const target = parseDateKeyLocal(initialFocusDate || selectedDate || todayKey);
    const y = target.getFullYear();
    const mKey = `${y}-${String(target.getMonth() + 1).padStart(2, '0')}`;
    setYears([y - 1, y, y + 1]);
    setVisibleYear(y);
    setPendingScrollMonthKey(mKey);
    autoReadyRef.current = false;
  }, [isOpen, initialFocusDate, selectedDate, todayKey]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Scroll smoothly to target month after years array renders
  useLayoutEffect(() => {
    if (!isOpen || !pendingScrollMonthKey) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const targetEl = container.querySelector<HTMLElement>(
      `[data-month-key="${pendingScrollMonthKey}"]`
    );
    if (targetEl) {
      container.scrollTop = Math.max(0, targetEl.offsetTop - 8);
      setPendingScrollMonthKey(null);
      window.setTimeout(() => {
        autoReadyRef.current = true;
      }, 80);
    }
  }, [isOpen, years, pendingScrollMonthKey]);

  // Preserve scroll position when prepending an earlier year above current viewport
  useLayoutEffect(() => {
    if (prevScrollHeightRef.current === null) return;
    const container = scrollContainerRef.current;
    if (container) {
      const delta = container.scrollHeight - prevScrollHeightRef.current;
      container.scrollTop += delta;
    }
    prevScrollHeightRef.current = null;
  }, [years]);

  const monthBlocks = useMemo(() => {
    const list: {
      year: number;
      monthIndex: number;
      monthKey: string;
      label: string;
      cells: ReturnType<typeof buildSundayFirstMonthGrid>;
    }[] = [];
    for (const y of years) {
      for (let m = 0; m < 12; m++) {
        const monthKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        list.push({
          year: y,
          monthIndex: m,
          monthKey,
          label: getMonthLabel(y, m),
          cells: buildSundayFirstMonthGrid(y, m),
        });
      }
    }
    return list;
  }, [years]);

  if (!isOpen) return null;

  const prependEarlierYear = () => {
    const firstYear = years[0];
    if (firstYear <= 1950) return;
    if (scrollContainerRef.current) {
      prevScrollHeightRef.current = scrollContainerRef.current.scrollHeight;
    }
    setYears((prev) => {
      const minY = prev[0];
      if (minY <= 1950) return prev;
      return [minY - 1, ...prev];
    });
  };

  const appendNextYear = () => {
    const lastYear = years[years.length - 1];
    if (lastYear >= 2050) return;
    setYears((prev) => {
      const maxY = prev[prev.length - 1];
      if (maxY >= 2050) return prev;
      return [...prev, maxY + 1];
    });
  };

  const jumpToYearMonth = (targetYear: number, monthIndex = 0) => {
    const clamped = Math.max(1950, Math.min(2050, targetYear));
    const mKey = `${clamped}-${String(monthIndex + 1).padStart(2, '0')}`;
    autoReadyRef.current = false;
    setVisibleYear(clamped);
    if (!years.includes(clamped)) {
      setYears([
        Math.max(1950, clamped - 1),
        clamped,
        Math.min(2050, clamped + 1),
      ]);
    }
    setPendingScrollMonthKey(mKey);
  };

  const jumpToToday = () => {
    const todayDate = parseDateKeyLocal(todayKey);
    const ty = todayDate.getFullYear();
    const tm = todayDate.getMonth();
    jumpToYearMonth(ty, tm);
    onSelectDate(todayKey);
    onClose();
  };

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;

    // Update visible year label dynamically based on top visible month block
    const midY = container.scrollTop + 48;
    const monthEls = container.querySelectorAll<HTMLElement>('[data-year]');
    for (let i = monthEls.length - 1; i >= 0; i--) {
      if (monthEls[i].offsetTop <= midY) {
        const yr = Number(monthEls[i].dataset.year);
        if (yr && yr !== visibleYear) setVisibleYear(yr);
        break;
      }
    }

    if (!autoReadyRef.current) return;
    if (container.scrollTop < 110) {
      prependEarlierYear();
    } else if (
      container.scrollTop + container.clientHeight >
      container.scrollHeight - 180
    ) {
      appendNextYear();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-sm sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Full year and month calendar"
    >
      <div
        className="w-full sm:max-w-lg max-h-[88vh] sm:max-h-[84vh] bg-white dark:bg-[#0B1D13] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
              Calendar
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <ZodiacSeasonEmblem dateKey={selectedDate} size="sm" />
              <span aria-hidden="true">·</span>
              <span className="tabular-nums truncate">
                {formatDateShort(selectedDate)} · {selectedDate.slice(0, 4)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={jumpToToday}
              className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
            >
              Today
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close calendar"
              className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Year selector & quick jumper */}
        <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => jumpToYearMonth(visibleYear - 1, 0)}
            disabled={visibleYear <= 1950}
            aria-label="Previous year"
            className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="font-mono tabular-nums">{visibleYear - 1}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <label htmlFor="calendar-year-select" className="sr-only">
              Select year
            </label>
            <select
              id="calendar-year-select"
              value={visibleYear}
              onChange={(e) => jumpToYearMonth(Number(e.target.value), 0)}
              className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1F15] text-sm font-display font-bold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {YEAR_OPTIONS.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => jumpToYearMonth(visibleYear + 1, 0)}
            disabled={visibleYear >= 2050}
            aria-label="Next year"
            className="min-h-[38px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1 whitespace-nowrap"
          >
            <span className="font-mono tabular-nums">{visibleYear + 1}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Sticky Sunday-Saturday weekday guide */}
        <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {WEEKDAY_HEADERS.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        {/* Scrollable multi-year months feed */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-4 py-3 space-y-6 overscroll-contain"
        >
          {years[0] > 1950 && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={prependEarlierYear}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 py-1 px-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
              >
                ↑ Load {years[0] - 1}
              </button>
            </div>
          )}

          {monthBlocks.map((month) => (
            <section
              key={month.monthKey}
              data-month-key={month.monthKey}
              data-year={month.year}
              aria-label={month.label}
              className="space-y-2"
            >
              <div className="flex items-baseline justify-between border-b border-slate-100 dark:border-slate-800/80 pb-1.5">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  {month.label}
                </h3>
                {month.monthKey === todayKey.slice(0, 7) && (
                  <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                    Current month
                  </span>
                )}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {month.cells.map((cell) => {
                  if (!cell.inMonth) {
                    return <div key={cell.dateKey} className="min-h-[40px]" aria-hidden="true" />;
                  }

                  const isSelected = cell.dateKey === selectedDate;
                  const isToday = cell.dateKey === todayKey;
                  const isFuture = cell.dateKey > todayKey;
                  const hasActivity = activeDates.has(cell.dateKey);

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        onSelectDate(cell.dateKey);
                        onClose();
                      }}
                      aria-label={`${month.label} ${cell.day}${isToday ? ' (Today)' : ''}`}
                      aria-pressed={isSelected}
                      className={`min-h-[40px] rounded-xl flex flex-col items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                        isSelected
                          ? 'bg-slate-900 text-white dark:bg-emerald-400 dark:text-slate-950 font-bold'
                          : isToday
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-500/50 font-bold hover:bg-emerald-500/20'
                          : isFuture
                          ? 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          : 'text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-mono tabular-nums text-[13px] leading-none">
                        {cell.day}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`w-1 h-1 rounded-full mt-1 ${
                          hasActivity
                            ? isSelected
                              ? 'bg-white/85 dark:bg-slate-950/80'
                              : 'bg-emerald-500'
                            : 'opacity-0'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          {years[years.length - 1] < 2050 && (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                onClick={appendNextYear}
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 py-1 px-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors"
              >
                ↓ Load {years[years.length - 1] + 1}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
