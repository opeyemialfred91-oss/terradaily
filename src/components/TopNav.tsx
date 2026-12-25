import { User } from 'firebase/auth';
import { Menu, Settings } from 'lucide-react';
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
    ? 'Syncing…'
    : !user
    ? 'Sign In'
    : !user.emailVerified
    ? 'Verify Email'
    : syncError
    ? 'Retry Sync'
    : lastSyncedAt
    ? 'Synced'
    : 'Sync';

  return (
    <header className="sticky top-0 z-30 border-b border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF]/92 dark:bg-[#0D1611]/92 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 lg:gap-6">
        {/* Zone 1: Menu drawer trigger + Terra Daily wordmark */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenDrawer}
            aria-label="Open tools menu and app guide"
            title="Menu, Dashboard & App Guide"
            className="min-h-[44px] min-w-[44px] -ml-2 rounded-full flex items-center justify-center text-[#343B35] dark:text-[#E5EBE3] hover:bg-[#ECEAE0] dark:hover:bg-[#18261E] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="min-h-[44px] flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-full pr-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <img
              src="/assets/aistudio/terra_daily_new_logo_50c47092.png"
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain shrink-0 bg-[#FDFAF3] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32]"
            />
            <span className="font-[family-name:var(--font-botanical)] text-[1.125rem] sm:text-xl font-medium tracking-[-0.025em] text-[#284B38] dark:text-[#F2F0E8]">
              Terra Daily
            </span>
          </button>
        </div>

        {/* Zone 2: Clean typographic navigation (no thumbnails or pills) */}
        <nav
          aria-label="Primary sections"
          className="hidden lg:flex items-center gap-3.5 xl:gap-5 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] px-0.5 inline-flex items-center font-sans text-[13px] whitespace-nowrap shrink-0 border-b-2 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F5EF] dark:focus-visible:ring-offset-[#0D1611] rounded-xs ${
                  active
                    ? 'border-[#284B38] dark:border-[#91AD94] font-semibold text-[#284B38] dark:text-[#F2F0E8]'
                    : 'border-transparent font-medium text-[#525F54] dark:text-[#A9B7AA] hover:text-[#284B38] dark:hover:text-[#F2F0E8]'
                }`}
              >
                {item.label}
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
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            title="Account & Settings"
            className={`min-h-[44px] min-w-[44px] xl:px-3.5 rounded-full flex items-center justify-center gap-1.5 font-sans text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
              activeTab === 'settings'
                ? 'bg-[#ECEAE0] dark:bg-[#1A2B21] text-[#284B38] dark:text-[#F2F0E8]'
                : 'text-[#4A564C] dark:text-[#A9B7AA] hover:bg-[#ECEAE0]/80 dark:hover:bg-[#18261E] hover:text-[#284B38] dark:hover:text-[#F2F0E8]'
            }`}
          >
            <Settings className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span className="hidden xl:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={onPrimaryAuthAction}
            className={`min-h-[44px] px-4 sm:px-5 rounded-full font-sans text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F5EF] dark:focus-visible:ring-offset-[#0D1611] ${
              syncError
                ? 'bg-rose-700 hover:bg-rose-600 text-[#F6F5EF]'
                : 'bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A68C] text-[#F6F5EF] dark:text-[#0D1611]'
            }`}
          >
            {primarySyncLabel}
          </button>
        </div>
      </div>
    </header>
  );
}
