import { useState } from 'react';
import {
  Bell,
  Clock,
  Footprints,
  HelpCircle,
  MapPin,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  PhonePermissionState,
  PhonePermissionsReport,
} from '../lib/nativeBridge';

interface PhonePermissionsCardProps {
  permissions: PhonePermissionsReport | null;
  statusMessage?: string | null;
  syncBusy?: boolean;
  onPermitBackgroundSteps: () => void;
  onPermitUsageAccess: () => void;
  onSyncPhoneUsage: () => void;
  onPermitNotifications: () => void;
  onPermitLocation: () => void;
  onOpenSystemAppSettings?: () => void;
  onOpenImportUsage?: () => void;
  compact?: boolean;
}

type PermissionKey = 'steps' | 'usage' | 'location' | 'notifications';

function formatStateLabel(state: PhonePermissionState): string {
  switch (state) {
    case 'granted':
      return 'Permitted';
    case 'denied':
      return 'Declined';
    case 'prompt':
      return 'Off';
    case 'unsupported':
      return 'Restricted';
  }
}

function stateTextColor(state: PhonePermissionState): string {
  switch (state) {
    case 'granted':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'denied':
      return 'text-amber-600 dark:text-amber-400';
    case 'prompt':
      return 'text-sky-600 dark:text-sky-400';
    case 'unsupported':
      return 'text-slate-500 dark:text-slate-400';
  }
}

export function PhonePermissionsCard({
  permissions,
  statusMessage,
  syncBusy = false,
  onPermitBackgroundSteps,
  onPermitUsageAccess,
  onSyncPhoneUsage,
  onPermitNotifications,
  onPermitLocation,
  onOpenSystemAppSettings,
  onOpenImportUsage,
  compact = false,
}: PhonePermissionsCardProps) {
  const [openHelp, setOpenHelp] = useState<Record<PermissionKey, boolean>>({
    steps: false,
    usage: false,
    location: false,
    notifications: false,
  });

  const toggleHelp = (key: PermissionKey) => {
    setOpenHelp((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const platform = permissions?.platform ?? 'web';
  const isNative = permissions?.isNative ?? false;
  const activityState = permissions?.activityRecognition ?? 'prompt';
  const usageState = permissions?.usageAccess ?? 'unsupported';
  const notifState = permissions?.notifications ?? 'prompt';
  const locState = permissions?.location ?? 'prompt';

  const platformSummary =
    platform === 'android' && isNative
      ? 'Android Native'
      : platform === 'ios' && isNative
      ? 'iPhone Native'
      : 'Web Mode';

  return (
    <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Permissions &amp; Device Sync</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {platformSummary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={syncBusy}
            onClick={onSyncPhoneUsage}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
            <span>{syncBusy ? 'Syncing...' : 'Sync Device'}</span>
          </button>
          {isNative && onOpenSystemAppSettings && (
            <button
              type="button"
              onClick={onOpenSystemAppSettings}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>System Settings</span>
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
          {statusMessage}
        </div>
      )}

      <div
        className={`grid grid-cols-1 ${
          compact ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-4'
        } gap-3.5`}
      >
        {/* 1. 24/7 Step Counter */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Footprints className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  24/7 Step Counter
                </span>
                <button
                  type="button"
                  onClick={() => toggleHelp('steps')}
                  aria-expanded={openHelp.steps}
                  aria-label="About 24/7 Step Counter permission"
                  className={`p-0.5 rounded-full transition-colors shrink-0 ${
                    openHelp.steps
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className={`text-[11px] font-semibold shrink-0 ${stateTextColor(activityState)}`}>
                {formatStateLabel(activityState)}
              </span>
            </div>

            {openHelp.steps && (
              <p className="rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-950/80 p-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {isNative
                  ? 'Reads your phone’s hardware step chip (CMPedometer / Step Counter + Health store) even while Terra Daily is closed.'
                  : 'In a browser tab, motion sensors pause when locked. Install the mobile app for 24/7 pocket step counting.'}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onPermitBackgroundSteps}
            className={`min-h-[42px] w-full px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activityState === 'granted'
                ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {activityState === 'granted'
              ? 'Steps Permitted · Sync'
              : 'Permit Background Steps'}
          </button>
        </div>

        {/* 2. Screen Time & Data */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Clock className="w-4 h-4 text-sky-500 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  Screen Time &amp; Data
                </span>
                <button
                  type="button"
                  onClick={() => toggleHelp('usage')}
                  aria-expanded={openHelp.usage}
                  aria-label="About Screen Time & Data permission"
                  className={`p-0.5 rounded-full transition-colors shrink-0 ${
                    openHelp.usage
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className={`text-[11px] font-semibold shrink-0 ${stateTextColor(usageState)}`}>
                {formatStateLabel(usageState)}
              </span>
            </div>

            {openHelp.usage && (
              <p className="rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-950/80 p-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {platform === 'android' && isNative
                  ? 'Android Usage Access lets Terra Daily read real screen time, opens, foreground/background cellular MB, and Wi-Fi for all apps 24/7.'
                  : platform === 'ios' && isNative
                  ? 'Apple iOS blocks third-party apps from reading other apps’ Screen Time & SIM bytes directly. Import CSV/JSON anytime.'
                  : 'Browsers isolate websites from other apps. Use the Android app with Usage Access ON, or import Digital Wellbeing / Screen Time CSV.'}
              </p>
            )}
          </div>

          {platform === 'android' && isNative ? (
            <button
              type="button"
              onClick={usageState === 'granted' ? onSyncPhoneUsage : onPermitUsageAccess}
              className={`min-h-[42px] w-full px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                usageState === 'granted'
                  ? 'border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15'
                  : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              {usageState === 'granted'
                ? 'Usage Access ON · Refresh'
                : 'Permit Usage Access'}
            </button>
          ) : onOpenImportUsage ? (
            <button
              type="button"
              onClick={onOpenImportUsage}
              className="min-h-[42px] w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Smartphone className="w-3.5 h-3.5 text-sky-500" />
              <span>Log / Import Usage</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onPermitUsageAccess}
              className="min-h-[42px] w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Permit Usage Access
            </button>
          )}
        </div>

        {/* 3. GPS & Weather */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <MapPin className="w-4 h-4 text-indigo-500 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  GPS &amp; Weather
                </span>
                <button
                  type="button"
                  onClick={() => toggleHelp('location')}
                  aria-expanded={openHelp.location}
                  aria-label="About GPS & Weather permission"
                  className={`p-0.5 rounded-full transition-colors shrink-0 ${
                    openHelp.location
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className={`text-[11px] font-semibold shrink-0 ${stateTextColor(locState)}`}>
                {formatStateLabel(locState)}
              </span>
            </div>

            {openHelp.location && (
              <p className="rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-950/80 p-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Measures outdoor walking distance, average speed (km/h), live map location, and local rain/UV alerts.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onPermitLocation}
            className={`min-h-[42px] w-full px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              locState === 'granted'
                ? 'border border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/15'
                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            {locState === 'granted' ? 'Location Permitted ✓' : 'Permit Location'}
          </button>
        </div>

        {/* 4. Alerts & Alarms */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Bell className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  Alerts &amp; Alarms
                </span>
                <button
                  type="button"
                  onClick={() => toggleHelp('notifications')}
                  aria-expanded={openHelp.notifications}
                  aria-label="About Alerts & Alarms permission"
                  className={`p-0.5 rounded-full transition-colors shrink-0 ${
                    openHelp.notifications
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className={`text-[11px] font-semibold shrink-0 ${stateTextColor(notifState)}`}>
                {formatStateLabel(notifState)}
              </span>
            </div>

            {openHelp.notifications && (
              <p className="rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-950/80 p-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Sends 5-minute goal countdowns, Sage health warnings, and lock-screen affirmations when enabled.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onPermitNotifications}
            className={`min-h-[42px] w-full px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              notifState === 'granted'
                ? 'border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15'
                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100'
            }`}
          >
            {notifState === 'granted' ? 'Alerts Permitted ✓' : 'Permit Alerts'}
          </button>
        </div>
      </div>
    </section>
  );
}
