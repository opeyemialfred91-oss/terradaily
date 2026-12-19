import { Moon, Sun } from 'lucide-react';
import { formatDateShort } from '../lib/formatters';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { ThemeMode } from '../types/telemetry';
import { PWAInstallButton } from './PWAInstallButton';
import { WeekCalendarStrip } from './WeekCalendarStrip';
import { ZodiacSeasonEmblem } from './ZodiacSeasonEmblem';

interface WorkspaceToolbarProps {
  selectedDate: string;
  todayKey: string;
  visibleWeekSunday: string;
  activeDates: Set<string>;
  onSelectDate: (dateKey: string) => void;
  onChangeWeekSunday: (weekSundayKey: string) => void;
  onOpenFullCalendar: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSage?: () => void;
  lastSyncedAt: string | null;
  isSignedIn: boolean;
}

export function WorkspaceToolbar({
  selectedDate,
  todayKey,
  visibleWeekSunday,
  activeDates,
  onSelectDate,
  onChangeWeekSunday,
  onOpenFullCalendar,
  theme,
  onToggleTheme,
  onOpenSage,
  lastSyncedAt,
  isSignedIn,
}: WorkspaceToolbarProps) {
  return (
    <section
      aria-label="Date and workspace controls"
      className="relative z-20 border-b border-amber-700/15 dark:border-emerald-900/70 bg-[#F6F2E6]/88 dark:bg-[#0A1911]/88 backdrop-blur-md"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left: Live horoscopic season emblem & active date */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400 min-w-0">
            <ZodiacSeasonEmblem dateKey={selectedDate} />
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
              {formatDateShort(selectedDate)}
            </span>
            {isSignedIn && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline whitespace-nowrap">
                  {lastSyncedAt
                    ? `Cloud Synced · ${lastSyncedAt}`
                    : 'Cloud sync pending'}
                </span>
              </>
            )}
          </div>

          {/* Compact mobile action strip aligns on top-right when toolbar stacks */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1F15] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-700" />
              )}
            </button>

            {onOpenSage && (
              <button
                type="button"
                onClick={onOpenSage}
                className="min-h-[38px] px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <img
                  src={SAGE_PORTRAIT_IMAGE.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-4 h-4 rounded-full object-cover ring-1 ring-emerald-500/50 shrink-0"
                />
                <span>Sage</span>
              </button>
            )}
          </div>
        </div>

        {/* Center/Right: Sleek 7-day Sunday-Sunday strip + desktop actions */}
        <div className="flex items-end justify-between lg:justify-end gap-3 min-w-0">
          <WeekCalendarStrip
            selectedDate={selectedDate}
            todayKey={todayKey}
            visibleWeekSunday={visibleWeekSunday}
            activeDates={activeDates}
            onSelectDate={onSelectDate}
            onChangeWeekSunday={onChangeWeekSunday}
            onOpenFullCalendar={onOpenFullCalendar}
          />

          <div className="hidden lg:flex items-center gap-2 shrink-0 pb-0.5">
            <PWAInstallButton />

            {onOpenSage && (
              <button
                type="button"
                onClick={onOpenSage}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <img
                  src={SAGE_PORTRAIT_IMAGE.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover ring-1 ring-emerald-500/50 shrink-0"
                />
                <span>Ask Sage</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="min-h-[42px] min-w-[42px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1F15] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-slate-700" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
