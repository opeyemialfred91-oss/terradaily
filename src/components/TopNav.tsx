import { User } from 'firebase/auth';
import { Menu } from 'lucide-react';
import { TOOL_IMAGES } from '../lib/toolImages';
import { NavTab } from '../types/telemetry';

interface TopNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenDrawer: () => void;
  user: User | null;
  syncing: boolean;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  onPrimaryAuthAction: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'sage', label: 'Sage' },
  { id: 'health', label: 'Health' },
  { id: 'maps', label: 'Maps' },
  { id: 'apps', label: 'Apps' },
  { id: 'planner', label: 'Plans' },
  { id: 'weather', label: 'Weather' },
  { id: 'friends', label: 'Friends' },
  { id: 'sync', label: 'Cloud+' },
];

export function TopNav({
  activeTab,
  onSelectTab,
  onOpenDrawer,
  user,
  syncing,
  lastSyncedAt,
  syncError,
  onPrimaryAuthAction,
}: TopNavProps) {
  const primarySyncLabel = syncing
    ? 'Syncing...'
    : !user
    ? 'Sign In / Join'
    : !user.emailVerified
    ? 'Verify Email'
    : syncError
    ? 'Retry Sync'
    : lastSyncedAt
    ? 'Cloud Synced'
    : 'Sync Cloud';

  return (
    <header className="sticky top-0 z-30 border-b border-amber-700/15 dark:border-emerald-900/70 bg-[#FAF8F3]/92 dark:bg-[#07140D]/92 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5 lg:gap-6">
        {/* Zone 1: Top-left 3-dash Drawer button + Terra Daily crest */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="Open tools menu and app guide"
            title="Menu, Dashboard & App Guide"
            className="min-h-[42px] min-w-[42px] -ml-1.5 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-amber-500/10 dark:hover:bg-emerald-900/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-lg py-1 pr-1"
          >
            <img
              src="/assets/aistudio/Terra_Daily_124c8731.png"
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover shrink-0 bg-[#FAF8F3] ring-1 ring-amber-500/40 shadow-xs"
            />
            <span className="font-display text-base sm:text-lg lg:text-xl font-bold tracking-[-0.02em] text-emerald-700 dark:text-amber-100">
              Terra Daily
            </span>
          </button>
        </div>

        {/* Zone 2: Desktop nav links with real tool thumbnails */}
        <nav
          aria-label="Primary sections"
          className="hidden lg:flex items-center gap-2.5 xl:gap-4"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            const img = TOOL_IMAGES[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-2 inline-flex items-center gap-1.5 font-display text-[12px] xl:text-[13px] tracking-[-0.01em] whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                  active
                    ? 'border-amber-500 font-semibold text-emerald-700 dark:text-amber-300'
                    : 'border-transparent font-medium text-emerald-700/75 dark:text-emerald-200/75 hover:text-emerald-700 dark:hover:text-amber-200'
                }`}
              >
                <img
                  src={img.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className={`w-4 h-4 rounded-sm object-cover shrink-0 ${
                    active ? 'ring-1 ring-amber-500' : 'opacity-85'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Settings shortcut + primary Auth/Sync action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-label="Account and app settings"
            title="Account & Settings"
            className={`min-h-[40px] min-w-[40px] px-2.5 sm:px-3 rounded-lg border flex items-center justify-center gap-1.5 font-display text-xs font-semibold tracking-[-0.01em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              activeTab === 'settings'
                ? 'border-emerald-500/50 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <img
              src={TOOL_IMAGES.settings.src}
              alt=""
              referrerPolicy="no-referrer"
              className="w-5 h-5 rounded-md object-cover scale-[1.15] shrink-0"
            />
            <span className="hidden lg:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={onPrimaryAuthAction}
            className={`min-h-[40px] px-4 py-2 rounded-lg font-display text-xs font-semibold tracking-[-0.01em] whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
              syncError
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white border border-amber-400/40 shadow-xs'
            }`}
          >
            {primarySyncLabel}
          </button>
        </div>
      </div>
    </header>
  );
}

