import { useMemo, useState } from 'react';
import {
  Bell,
  Clock,
  Footprints,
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
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';

export type PermissionsToolSpace = 'steps' | 'usage' | 'location' | 'alerts';

interface PermissionsSyncViewProps {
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
}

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

function stateBadgeStyle(state: PhonePermissionState): string {
  switch (state) {
    case 'granted':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
    case 'denied':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300';
    case 'prompt':
      return 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300';
    case 'unsupported':
      return 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400';
  }
}

export function PermissionsSyncView({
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
}: PermissionsSyncViewProps) {
  const [activeSpace, setActiveSpace] = useState<PermissionsToolSpace | null>(
    null
  );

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

  const grantedCount = [
    activityState,
    usageState,
    locState,
    notifState,
  ].filter((state) => state === 'granted').length;

  const toolSpaces = useMemo<ToolSpaceItem<PermissionsToolSpace>[]>(
    () => [
      {
        id: 'steps',
        title: '24/7 Step Counter',
        description:
          'Allow pocket step counting so walks register even when the screen is off.',
        artwork: 'perm_steps',
        statText: formatStateLabel(activityState),
        tone: 'emerald',
      },
      {
        id: 'usage',
        title: 'Screen Time & Data',
        description:
          'Connect phone usage access or import app screen time and mobile data logs.',
        artwork: 'perm_usage',
        statText: formatStateLabel(usageState),
        tone: 'sky',
      },
      {
        id: 'location',
        title: 'GPS & Weather',
        description:
          'Measure outdoor route speed, live map position, and local weather forecasts.',
        artwork: 'perm_location',
        statText: formatStateLabel(locState),
        tone: 'indigo',
      },
      {
        id: 'alerts',
        title: 'Alerts & Alarms',
        description:
          'Enable task reminders, 5-minute countdown chimes, and Sage wellness alerts.',
        artwork: 'perm_alerts',
        statText: formatStateLabel(notifState),
        tone: 'amber',
      },
    ],
    [activityState, usageState, locState, notifState]
  );

  const activeSpaceMeta =
    toolSpaces.find((space) => space.id === activeSpace) ?? null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {!activeSpaceMeta ? (
        <>
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
                  <ShieldCheck className="w-6 h-6 text-emerald-500 shrink-0" />
                  <span>Permissions &amp; Device Sync</span>
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {platformSummary} · {grantedCount} of 4 device permissions enabled
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={onSyncPhoneUsage}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`}
                  />
                  <span>{syncBusy ? 'Syncing...' : 'Sync Device'}</span>
                </button>
                {isNative && onOpenSystemAppSettings && (
                  <button
                    type="button"
                    onClick={onOpenSystemAppSettings}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
          </section>

          <ToolSpaceLauncherGrid
            heading="Device Access Tools"
            subheading="Choose a permission card below to grant access, sync readings, or read how it works."
            items={toolSpaces}
            onSelect={(id) => setActiveSpace(id)}
          />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={toolSpaces}
          parentTab="permissions"
          onSelectTool={(id) => setActiveSpace(id)}
          onBack={() => setActiveSpace(null)}
          backLabel="Back to Permissions Summary"
        >
          {statusMessage && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
              {statusMessage}
            </div>
          )}

          {activeSpaceMeta.id === 'steps' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Footprints className="w-5 h-5 text-emerald-500" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    24/7 Step Counter ({platformSummary})
                  </h2>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${stateBadgeStyle(
                    activityState
                  )}`}
                >
                  {formatStateLabel(activityState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isNative
                  ? 'Reads your phone’s hardware step chip (CMPedometer / Step Counter + Health store) even while Terra Daily is closed.'
                  : 'In a browser tab, motion sensors pause when locked. Install the mobile app for 24/7 pocket step counting.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPermitBackgroundSteps}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  {activityState === 'granted'
                    ? 'Steps Permitted · Sync Now'
                    : 'Permit Background Steps'}
                </button>
                {isNative && onOpenSystemAppSettings && (
                  <button
                    type="button"
                    onClick={onOpenSystemAppSettings}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                  >
                    <Settings className="w-4 h-4" />
                    <span>Open System Settings</span>
                  </button>
                )}
              </div>
            </section>
          )}

          {activeSpaceMeta.id === 'usage' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Clock className="w-5 h-5 text-sky-500" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    Screen Time &amp; Mobile Data Access
                  </h2>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${stateBadgeStyle(
                    usageState
                  )}`}
                >
                  {formatStateLabel(usageState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {platform === 'android' && isNative
                  ? 'Android Usage Access lets Terra Daily read real screen time, opens, foreground/background cellular MB, and Wi-Fi for all apps 24/7.'
                  : platform === 'ios' && isNative
                  ? 'Apple iOS blocks third-party apps from reading other apps’ Screen Time & SIM bytes directly. Import CSV/JSON anytime.'
                  : 'Browsers isolate websites from other apps. Use the Android app with Usage Access ON, or import Digital Wellbeing / Screen Time CSV.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {platform === 'android' && isNative ? (
                  <button
                    type="button"
                    onClick={
                      usageState === 'granted'
                        ? onSyncPhoneUsage
                        : onPermitUsageAccess
                    }
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors"
                  >
                    {usageState === 'granted'
                      ? 'Usage Access ON · Refresh'
                      : 'Permit Usage Access'}
                  </button>
                ) : onOpenImportUsage ? (
                  <button
                    type="button"
                    onClick={onOpenImportUsage}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Log / Import Usage</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPermitUsageAccess}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Permit Usage Access
                  </button>
                )}
              </div>
            </section>
          )}

          {activeSpaceMeta.id === 'location' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <MapPin className="w-5 h-5 text-indigo-500" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    GPS &amp; Local Weather
                  </h2>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${stateBadgeStyle(
                    locState
                  )}`}
                >
                  {formatStateLabel(locState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Measures outdoor walking distance, average speed (km/h), live map location, and local rain/UV forecasts.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPermitLocation}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                >
                  {locState === 'granted'
                    ? 'Location Permitted · Refresh'
                    : 'Permit Location'}
                </button>
              </div>
            </section>
          )}

          {activeSpaceMeta.id === 'alerts' && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Bell className="w-5 h-5 text-amber-500" />
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50">
                    Alerts &amp; Alarms
                  </h2>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${stateBadgeStyle(
                    notifState
                  )}`}
                >
                  {formatStateLabel(notifState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Sends 5-minute goal countdowns, Sage health warnings, weather advisories, and lock-screen affirmations when enabled.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPermitNotifications}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors"
                >
                  {notifState === 'granted'
                    ? 'Alerts Permitted ✓'
                    : 'Permit Alerts'}
                </button>
              </div>
            </section>
          )}
        </ToolSpaceShell>
      )}
    </div>
  );
}
