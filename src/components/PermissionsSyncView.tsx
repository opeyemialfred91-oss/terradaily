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
      return 'border-[#78977B]/55 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]';
    case 'denied':
      return 'border-[#B6985A]/55 bg-[#F9F6EE] dark:bg-[#231D12] text-[#7E622B] dark:text-[#DBC189]';
    case 'prompt':
      return 'border-[#78977B]/40 bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#DDE3DC]';
    case 'unsupported':
      return 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#ECEAE0] dark:bg-[#1E2C23] text-[#525F54] dark:text-[#A9B7AA]';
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
    <div className="max-w-5xl mx-auto space-y-6 animate-terra-fade-in">
      {!activeSpaceMeta ? (
        <>
          <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="min-w-0">
                <h1 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2.5">
                  <ShieldCheck
                    className="w-6 h-6 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                    aria-hidden="true"
                  />
                  <span>Permissions &amp; Device Sync</span>
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                  {platformSummary} · {grantedCount} of 4 device permissions enabled
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={onSyncPhoneUsage}
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{syncBusy ? 'Syncing...' : 'Sync Device'}</span>
                </button>
                {isNative && onOpenSystemAppSettings && (
                  <button
                    type="button"
                    onClick={onOpenSystemAppSettings}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-[#343B35] dark:text-[#F2F0E8] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>System Settings</span>
                  </button>
                )}
              </div>
            </div>

            {statusMessage && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-[#78977B]/55 bg-[#E6EFE6]/70 dark:bg-[#1E3125]/70 px-4 py-3 text-xs text-[#284B38] dark:text-[#A8C2AA] leading-relaxed"
              >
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
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl border border-[#78977B]/55 bg-[#E6EFE6]/70 dark:bg-[#1E3125]/70 px-4 py-3 text-xs text-[#284B38] dark:text-[#A8C2AA] leading-relaxed"
            >
              {statusMessage}
            </div>
          )}

          {activeSpaceMeta.id === 'steps' && (
            <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Footprints
                    className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                    24/7 Step Counter ({platformSummary})
                  </h2>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${stateBadgeStyle(
                    activityState
                  )}`}
                >
                  {formatStateLabel(activityState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                {isNative
                  ? 'Reads your phone’s hardware step chip (CMPedometer / Step Counter + Health store) even while Terra Daily is closed.'
                  : 'In a browser tab, motion sensors pause when locked. Install the mobile app for 24/7 pocket step counting.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPermitBackgroundSteps}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  {activityState === 'granted'
                    ? 'Steps Permitted · Sync Now'
                    : 'Permit Background Steps'}
                </button>
                {isNative && onOpenSystemAppSettings && (
                  <button
                    type="button"
                    onClick={onOpenSystemAppSettings}
                    className="min-h-[44px] px-4 py-2.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Settings className="w-4 h-4" aria-hidden="true" />
                    <span>Open System Settings</span>
                  </button>
                )}
              </div>
            </section>
          )}

          {activeSpaceMeta.id === 'usage' && (
            <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Clock
                    className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                    Screen Time &amp; Mobile Data Access
                  </h2>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${stateBadgeStyle(
                    usageState
                  )}`}
                >
                  {formatStateLabel(usageState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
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
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    {usageState === 'granted'
                      ? 'Usage Access ON · Refresh'
                      : 'Permit Usage Access'}
                  </button>
                ) : onOpenImportUsage ? (
                  <button
                    type="button"
                    onClick={onOpenImportUsage}
                    className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    <Smartphone className="w-4 h-4" aria-hidden="true" />
                    <span>Log / Import Usage</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPermitUsageAccess}
                    className="min-h-[44px] px-5 py-2.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                  >
                    Permit Usage Access
                  </button>
                )}
              </div>
            </section>
          )}

          {activeSpaceMeta.id === 'location' && (
            <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <MapPin
                    className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                    GPS &amp; Local Weather
                  </h2>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${stateBadgeStyle(
                    locState
                  )}`}
                >
                  {formatStateLabel(locState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                Measures outdoor walking distance, average speed (km/h), live map location, and local rain/UV forecasts.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPermitLocation}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  {locState === 'granted'
                    ? 'Location Permitted · Refresh'
                    : 'Permit Location'}
                </button>
              </div>
            </section>
          )}

          {activeSpaceMeta.id === 'alerts' && (
            <section className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bell
                    className="w-5 h-5 text-[#7E622B] dark:text-[#DBC189] shrink-0"
                    aria-hidden="true"
                  />
                  <h2 className="font-[family-name:var(--font-botanical)] text-lg sm:text-xl font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8]">
                    Alerts &amp; Alarms
                  </h2>
                </div>
                <span
                  className={`px-3 py-1 rounded-full border text-xs font-semibold shrink-0 ${stateBadgeStyle(
                    notifState
                  )}`}
                >
                  {formatStateLabel(notifState)}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                Sends 5-minute goal countdowns, Sage health warnings, weather advisories, and lock-screen affirmations when enabled.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPermitNotifications}
                  className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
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
