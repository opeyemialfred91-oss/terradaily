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
      className="relative z-20 border-b border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF]/80 dark:bg-[#0D1611]/80 backdrop-blur-md"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 sm:py-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        {/* Left: Season emblem, active date & subtle sync status */}
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] min-w-0">
            <ZodiacSeasonEmblem dateKey={selectedDate} />
            <span aria-hidden="true" className="text-[#C8C5B8] dark:text-[#354C3E]">
              ·
            </span>
            <span className="font-sans font-medium tabular-nums text-[#343B35] dark:text-[#E5EBE3] whitespace-nowrap">
              {formatDateShort(selectedDate)}
            </span>
            {isSignedIn && (
              <>
                <span
                  aria-hidden="true"
                  className="hidden sm:inline text-[#C8C5B8] dark:text-[#354C3E]"
                >
                  ·
                </span>
                <span className="hidden sm:inline whitespace-nowrap text-[#525F54] dark:text-[#98A89A] tabular-nums">
                  {lastSyncedAt
                    ? `Synced ${lastSyncedAt}`
                    : 'Sync pending'}
                </span>
              </>
            )}
          </div>

          {/* Mobile action strip aligned top-right when toolbar stacks */}
          <div className="flex flex-wrap lg:hidden items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={
                theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
              className="min-h-[44px] min-w-[44px] rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-transparent hover:bg-[#ECEAE0] dark:hover:bg-[#18261E] text-[#343B35] dark:text-[#E5EBE3] transition-colors flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#CFB57E]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#343B35]" aria-hidden="true" />
              )}
            </button>

            {onOpenSage && (
              <button
                type="button"
                onClick={onOpenSage}
                className="min-h-[44px] px-3.5 rounded-full bg-[#ECEAE0] dark:bg-[#16241C] hover:bg-[#E3E0D4] dark:hover:bg-[#1E3025] text-[#284B38] dark:text-[#DCE4DB] transition-colors flex items-center gap-2 text-xs font-semibold whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <img
                  src={SAGE_PORTRAIT_IMAGE.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover ring-1 ring-[#78977B]/45 shrink-0"
                />
                <span>Sage</span>
              </button>
            )}
          </div>
        </div>

        {/* Center/Right: 7-day strip + desktop controls */}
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
                className="min-h-[44px] px-4 rounded-full bg-[#ECEAE0] dark:bg-[#16241C] hover:bg-[#E3E0D4] dark:hover:bg-[#1E3025] text-[#284B38] dark:text-[#DCE4DB] transition-colors flex items-center gap-2 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <img
                  src={SAGE_PORTRAIT_IMAGE.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover ring-1 ring-[#78977B]/45 shrink-0"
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
              className="min-h-[44px] px-3.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-transparent hover:bg-[#ECEAE0] dark:hover:bg-[#18261E] text-[#343B35] dark:text-[#E5EBE3] transition-colors flex items-center gap-2 text-xs font-medium whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-[#CFB57E]" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[#343B35]" aria-hidden="true" />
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
