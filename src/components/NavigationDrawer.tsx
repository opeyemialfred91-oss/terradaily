import { useEffect } from 'react';
import { User } from 'firebase/auth';
import {
  ChevronRight,
  Droplets,
  Flame,
  Footprints,
  LogIn,
  LogOut,
  ShieldAlert,
  Timer,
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
  onSignOut: () => void;
}

const TOOL_ITEMS: {
  id: NavTab;
  label: string;
  subtitle: string;
}[] = [
  {
    id: 'sage',
    label: 'Ask Sage',
    subtitle: 'ask me anything',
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
  onSignOut,
}: NavigationDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const displayName =
    settings.nickname.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Guest Session';

  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'TD';

  const navigateTo = (tab: NavTab) => {
    onSelectTab(tab);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Terra Daily navigation drawer"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
      />

      {/* Drawer Panel */}
      <aside className="relative z-10 w-[86vw] max-w-[360px] h-full bg-[#FAF8F3] dark:bg-[#07140D] border-r border-amber-700/15 dark:border-emerald-900/70 flex flex-col overflow-hidden shadow-2xl">
        {/* Top Brand Row */}
        <div className="px-4 h-16 border-b border-amber-700/15 dark:border-emerald-900/70 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/Terra_Daily_124c8731.png"
              alt=""
              className="w-9 h-9 rounded-xl object-cover shrink-0 bg-[#FAF8F3] ring-1 ring-amber-500/40 shadow-xs"
            />
            <div className="min-w-0">
              <div className="font-display text-base font-bold tracking-tight text-emerald-700 dark:text-slate-50 truncate">
                Terra Daily
              </div>
              <div className="text-[11px] text-amber-700 dark:text-amber-300 font-medium truncate">
                Live Healthy · Live Better
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* 1. Account / Login-Logout Space */}
          <section
            aria-label="Account session"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/60 p-3.5 space-y-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              {settings.avatarPhotoDataUrl ? (
                <img
                  src={settings.avatarPhotoDataUrl}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover ring-1 ring-emerald-500/40 shrink-0"
                />
              ) : (
                <div
                  style={{ backgroundColor: settings.avatarColor || '#10B981' }}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white font-display text-sm font-bold shrink-0"
                >
                  {initials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {displayName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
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
                className="w-full min-h-[36px] px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>Verify Email for Cloud Sync</span>
              </button>
            )}

            <div className="flex items-center gap-2">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigateTo('settings')}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSignOut();
                      onClose();
                    }}
                    className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-rose-500/15 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Log Out</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In / Create Account</span>
                </button>
              )}
            </div>

            {user && syncStatus.lastSyncedAt && (
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Synced {syncStatus.lastSyncedAt}
              </div>
            )}
          </section>

          {/* 2. Small Live Dashboard */}
          <section aria-label="Today snapshot" className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="font-display text-xs font-semibold tracking-tight text-slate-500 dark:text-slate-400">
                Today&apos;s Summary
              </h2>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {pendingTasksCount} plan{pendingTasksCount === 1 ? '' : 's'} due
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => navigateTo('health')}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 hover:border-emerald-500/40 transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Steps</span>
                  <Footprints className="w-3.5 h-3.5 text-emerald-500" />
                </div>
                <div className="mt-1 font-display text-base font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {stepsToday.toLocaleString()}
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('health')}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 hover:border-amber-500/40 transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Burnt</span>
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                </div>
                <div className="mt-1 font-display text-base font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {caloriesBurnt.toLocaleString()} <span className="text-[11px] font-normal text-slate-500">kcal</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('apps')}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 hover:border-sky-500/40 transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Screen</span>
                  <Timer className="w-3.5 h-3.5 text-sky-500" />
                </div>
                <div className="mt-1 font-display text-base font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {formatDuration(screenMinutes)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => navigateTo('health')}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 hover:border-sky-500/40 transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Water</span>
                  <Droplets className="w-3.5 h-3.5 text-sky-500" />
                </div>
                <div className="mt-1 font-display text-base font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {waterIntakeMl.toLocaleString()} <span className="text-[11px] font-normal text-slate-500">ml</span>
                </div>
              </button>
            </div>
          </section>

          {/* 3. All Tools in Clean List Format */}
          <nav aria-label="All Terra Daily tools" className="space-y-1.5">
            <h2 className="px-0.5 font-display text-xs font-semibold tracking-tight text-slate-500 dark:text-slate-400">
              Tools &amp; Guide
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 overflow-hidden">
              {TOOL_ITEMS.map((item) => {
                const img = TOOL_IMAGES[item.id];
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full min-h-[54px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      isActive
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={img.src}
                        alt={img.alt}
                        referrerPolicy="no-referrer"
                        className={`w-8 h-8 rounded-lg object-cover shrink-0 bg-slate-900 ${
                          isActive
                            ? 'ring-2 ring-emerald-500'
                            : 'ring-1 ring-amber-500/25'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </aside>
    </div>
  );
}
