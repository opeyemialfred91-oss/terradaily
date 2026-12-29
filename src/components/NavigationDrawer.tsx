import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { User } from 'firebase/auth';
import {
  ArrowUpRight,
  Droplets,
  Flame,
  Footprints,
  LogIn,
  LogOut,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
import { formatDuration } from '../lib/formatters';
import { TOOL_IMAGES } from '../lib/toolImages';
import { NavTab, SyncStatusState, UserSettings } from '../types/telemetry';

interface NavigationDrawerProps {
  open: boolean;
  onClose: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  user: User | null;
  settings: UserSettings;
  syncStatus: SyncStatusState;
  stepsToday: number;
  caloriesBurnt: number;
  screenMinutes: number;
  waterIntakeMl: number;
  pendingTasksCount: number;
  onOpenAuth: () => void;
  onEditOnboarding?: () => void;
  onSignOut: () => void;
}

const TOOL_ITEMS: {
  id: NavTab;
  label: string;
  subtitle: string;
}[] = [
  {
    id: 'home',
    label: 'Home',
    subtitle: 'Daily check-in, hydration & meals',
  },
  {
    id: 'sage',
    label: 'Ask Sage',
    subtitle: 'Personal wellness companion & guidance',
  },
  {
    id: 'health',
    label: 'Health & Body',
    subtitle: 'Steps, Sage, hydration & BMI',
  },
  {
    id: 'maps',
    label: '3D Maps & Lamy',
    subtitle: 'World map & live route guidance',
  },
  {
    id: 'apps',
    label: '24h Apps',
    subtitle: 'Screen time & data usage',
  },
  {
    id: 'planner',
    label: 'Plans & Goals',
    subtitle: 'Alarms, affirmations & goals',
  },
  {
    id: 'weather',
    label: 'Weather & Gear',
    subtitle: 'Forecast alerts & gear picks',
  },
  {
    id: 'friends',
    label: 'Friends',
    subtitle: 'Shared goals & progress',
  },
  {
    id: 'weekly',
    label: 'Weekly Report',
    subtitle: '7-day steps & usage trends',
  },
  {
    id: 'permissions',
    label: 'Permissions & Sync',
    subtitle: 'Device sensors & OS access',
  },
  {
    id: 'sync',
    label: 'Cloud & Plus',
    subtitle: 'Backup & partner perks',
  },
  {
    id: 'settings',
    label: 'Settings',
    subtitle: 'Profile, targets & theme',
  },
  {
    id: 'guide',
    label: 'App Guide',
    subtitle: 'About Terra Daily & how tools work',
  },
];

export function NavigationDrawer({
  open,
  onClose,
  activeTab,
  onSelectTab,
  user,
  settings,
  syncStatus,
  stepsToday,
  caloriesBurnt,
  screenMinutes,
  waterIntakeMl,
  pendingTasksCount,
  onOpenAuth,
  onEditOnboarding,
  onSignOut,
}: NavigationDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.overscrollBehavior = prevOverscroll;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const displayName =
    settings.nickname.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Guest Session';

  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'TD';

  const navigateTo = (tab: NavTab) => {
    onSelectTab(tab);
    onClose();
  };

  const drawerContent = (
    <div
      className="fixed inset-0 z-50 flex overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label="Terra Daily navigation drawer"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className="fixed inset-0 bg-[#0D1611]/45 backdrop-blur-xs transition-opacity"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 w-[88vw] max-w-[360px] h-[100dvh] max-h-[100dvh] bg-[#F6F5EF] dark:bg-[#0D1611] border-r border-[#DEDCCF] dark:border-[#24352B] flex flex-col overflow-hidden">
        {/* Top Brand Row */}
        <div className="px-5 h-16 border-b border-[#DEDCCF] dark:border-[#24352B] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/terra_daily_new_logo_50c47092.png"
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-lg object-contain shrink-0 bg-[#FDFAF3] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32]"
            />
            <div className="min-w-0">
              <div className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#284B38] dark:text-[#F2F0E8] truncate leading-tight">
                Terra Daily
              </div>
              <div className="font-sans text-[11px] text-[#525F54] dark:text-[#98A89A] truncate">
                Live Healthy · Live Better
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#18261E] hover:text-[#343B35] dark:hover:text-[#F2F0E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))] space-y-7">
          {/* 1. Account Session (single tonal surface) */}
          <section
            aria-label="Account session"
            className="rounded-2xl bg-[#ECEAE0] dark:bg-[#132018] p-4 space-y-3.5"
          >
            <div className="flex items-center gap-3 min-w-0">
              {settings.avatarPhotoDataUrl ? (
                <img
                  src={settings.avatarPhotoDataUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover ring-1 ring-[#78977B]/45 shrink-0"
                />
              ) : (
                <div
                  style={{ backgroundColor: settings.avatarColor || '#284B38' }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-[#F6F5EF] font-sans text-sm font-semibold shrink-0"
                >
                  {initials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="font-sans text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] truncate">
                  {displayName}
                </div>
                <div className="font-sans text-[11px] text-[#525F54] dark:text-[#A9B7AA] truncate">
                  {user
                    ? user.email || 'Signed in'
                    : 'Not signed in · sign in to sync'}
                </div>
              </div>
            </div>

            {user && !user.emailVerified && (
              <button
                type="button"
                onClick={() => navigateTo('sync')}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-full bg-[#F6F5EF] dark:bg-[#1E2B22] text-[#7E622B] dark:text-[#E2C98A] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Verify Email for Cloud Sync</span>
              </button>
            )}

            <div className="flex items-center gap-2">
              {user ? (
                <div className="grid w-full grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-2">
                  <button
                    type="button"
                    onClick={() => navigateTo('settings')}
                    className="min-w-0 min-h-[44px] px-2.5 py-2 rounded-full bg-[#F6F5EF] dark:bg-[#1A2B21] hover:bg-white dark:hover:bg-[#22372A] text-[11px] sm:text-xs font-semibold text-[#284B38] dark:text-[#E8EFE7] transition-colors whitespace-nowrap truncate flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onEditOnboarding) {
                        onEditOnboarding();
                      } else {
                        navigateTo('settings');
                      }
                    }}
                    className="min-w-0 min-h-[44px] px-2.5 py-2 rounded-full border border-[#284B38]/20 dark:border-[#91AD94]/30 bg-transparent hover:bg-[#F6F5EF]/70 dark:hover:bg-[#1A2B21]/70 text-[11px] sm:text-xs font-semibold text-[#284B38] dark:text-[#E8EFE7] transition-colors whitespace-nowrap truncate flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Edit onboarding
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A68C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign In / Create Account</span>
                </button>
              )}
            </div>

            {user && syncStatus.lastSyncedAt && (
              <div className="font-mono text-[11px] text-[#525F54] dark:text-[#98A89A] tabular-nums">
                Synced {syncStatus.lastSyncedAt}
              </div>
            )}
          </section>

          {/* 2. Today's Summary — clean hairline grid (no nested card boxes) */}
          <section aria-label="Today snapshot" className="space-y-3">
            <div className="flex items-baseline justify-between pb-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
              <h2 className="font-sans text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA]">
                Today&apos;s Summary
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-[#525F54] dark:text-[#98A89A]">
                {pendingTasksCount} plan{pendingTasksCount === 1 ? '' : 's'} due
              </span>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
              <button
                type="button"
                onClick={() => navigateTo('health')}
                className="min-h-[48px] p-1.5 -m-1.5 rounded-xl flex items-center gap-2.5 text-left group hover:bg-[#ECEAE0]/55 dark:hover:bg-[#132018]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                  <Footprints className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-sans text-[11px] text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#C8DEC7] leading-tight">
                    Steps
                  </div>
                  <div className="mt-0.5 font-mono text-sm sm:text-[15px] font-medium tabular-nums text-[#343B35] dark:text-[#F2F0E8] truncate leading-tight">
                    {stepsToday.toLocaleString()}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('health')}
                className="min-h-[48px] p-1.5 -m-1.5 rounded-xl flex items-center gap-2.5 text-left group hover:bg-[#ECEAE0]/55 dark:hover:bg-[#132018]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                  <Flame className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-sans text-[11px] text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#C8DEC7] leading-tight">
                    Burnt
                  </div>
                  <div className="mt-0.5 font-mono text-sm sm:text-[15px] font-medium tabular-nums text-[#343B35] dark:text-[#F2F0E8] truncate leading-tight">
                    {caloriesBurnt.toLocaleString()}{' '}
                    <span className="font-sans text-[11px] font-normal text-[#525F54] dark:text-[#98A89A]">
                      kcal
                    </span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('apps')}
                className="min-h-[48px] p-1.5 -m-1.5 rounded-xl flex items-center gap-2.5 text-left group hover:bg-[#ECEAE0]/55 dark:hover:bg-[#132018]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-sans text-[11px] text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#C8DEC7] leading-tight">
                    Screen
                  </div>
                  <div className="mt-0.5 font-mono text-sm sm:text-[15px] font-medium tabular-nums text-[#343B35] dark:text-[#F2F0E8] truncate leading-tight">
                    {formatDuration(screenMinutes)}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('health')}
                className="min-h-[48px] p-1.5 -m-1.5 rounded-xl flex items-center gap-2.5 text-left group hover:bg-[#ECEAE0]/55 dark:hover:bg-[#132018]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <span className="w-9 h-9 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
                  <Droplets className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="font-sans text-[11px] text-[#525F54] dark:text-[#A9B7AA] group-hover:text-[#284B38] dark:group-hover:text-[#C8DEC7] leading-tight">
                    Water
                  </div>
                  <div className="mt-0.5 font-mono text-sm sm:text-[15px] font-medium tabular-nums text-[#343B35] dark:text-[#F2F0E8] truncate leading-tight">
                    {waterIntakeMl.toLocaleString()}{' '}
                    <span className="font-sans text-[11px] font-normal text-[#525F54] dark:text-[#98A89A]">
                      ml
                    </span>
                  </div>
                </div>
              </button>
            </div>
          </section>

          {/* 3. Tools & Guide — clean open hairline list */}
          <nav aria-label="All Terra Daily tools" className="space-y-1.5">
            <h2 className="font-sans text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA] pb-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
              Tools &amp; Guide
            </h2>
            <ul className="divide-y divide-[#DEDCCF]/70 dark:divide-[#24352B]/80">
              {TOOL_ITEMS.map((item) => {
                const img = TOOL_IMAGES[item.id];
                const isActive = activeTab === item.id;
                const isSage = item.id === 'sage';
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`group w-full min-h-[54px] py-2.5 -mx-2 px-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        isActive
                          ? 'bg-[#ECEAE0] dark:bg-[#132018] text-[#284B38] dark:text-[#C8DEC7]'
                          : 'text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0]/55 dark:hover:bg-[#132018]/70'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 overflow-hidden shrink-0 bg-[#E6E4DA] dark:bg-[#1B2B22] ${
                            isSage
                              ? 'rounded-full ring-1 ring-[#78977B]/50'
                              : 'rounded-xl'
                          }`}
                        >
                          <img
                            src={img.src}
                            alt={img.alt}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover object-center ${
                              item.id === 'settings' ? 'scale-[1.15]' : ''
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="font-sans text-[13px] font-semibold truncate">
                            {item.label}
                          </div>
                          <div className="font-sans text-[11px] text-[#525F54] dark:text-[#98A89A] truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <ArrowUpRight
                        className={`w-4 h-4 shrink-0 transition-opacity ${
                          isActive
                            ? 'text-[#284B38] dark:text-[#91AD94] opacity-100'
                            : 'text-[#78977B] opacity-50 group-hover:opacity-100'
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* 4. Spaced Menu End Footer (definitive full stop across all devices) */}
          <footer
            aria-label="End of menu"
            className="mt-8 pt-6 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-5"
          >
            {user ? (
              <button
                type="button"
                onClick={() => {
                  onSignOut();
                  onClose();
                }}
                className="w-full min-h-[44px] px-4 py-2 rounded-full border border-rose-700/25 dark:border-rose-400/30 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-rose-500/8 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Log Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="w-full min-h-[44px] px-4 py-2 rounded-full bg-[#ECEAE0] dark:bg-[#132018] hover:bg-[#E2DFD3] dark:hover:bg-[#1A2B21] text-[#284B38] dark:text-[#E8EFE7] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In / Switch Account</span>
              </button>
            )}

            <div className="flex flex-col items-center justify-center gap-1.5 pb-1 text-center">
              <img
                src="/assets/aistudio/terra_daily_new_logo_50c47092.png"
                alt="Terra Daily"
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-contain bg-[#FDFAF3] ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32]"
              />
              <div className="font-[family-name:var(--font-botanical)] text-xs font-medium tracking-[-0.01em] text-[#525F54] dark:text-[#A9B7AA]">
                Terra Daily · Live Healthy, Live Better
              </div>
            </div>
          </footer>
        </div>
      </aside>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(drawerContent, document.body)
    : drawerContent;
}
