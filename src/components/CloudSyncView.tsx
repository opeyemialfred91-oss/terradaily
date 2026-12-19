import { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  LogOut,
  MailCheck,
  RefreshCw,
  RotateCcw,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import {
  HealthAdvisorTelemetry,
  SensorLiveMetrics,
  SyncStatusState,
  UserSettings,
  WeatherForecast,
} from '../types/telemetry';
import { formatUserProviderLabel } from '../lib/firebase';
import { AppleBrandMark, GoogleBrandMark } from './AuthModal';
import { GuidedSettingsHelp, inferHelpTopicFromMessage } from './GuidedSettingsHelp';
import { MonetizationHub } from './MonetizationHub';
import { PWAInstallButton } from './PWAInstallButton';
import { SageLoadingMotion } from './SageLoadingMotion';
import { TerraLogoLiveMotion } from './TerraLogoLiveMotion';
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';

export type CloudToolSpace = 'auth' | 'targets';

interface CloudSyncViewProps {
  user: User | null;
  authReady: boolean;
  settings: UserSettings;
  syncStatus: SyncStatusState;
  activeSection: 'cloud' | 'partners';
  onSelectSection: (section: 'cloud' | 'partners') => void;
  callName: string;
  weather: WeatherForecast | null;
  sensors: SensorLiveMetrics;
  telemetry: HealthAdvisorTelemetry;
  onSyncNativeHealth: () => void;
  onOpenAuthModal: (mode: 'signin' | 'signup') => void;
  onSignInWithApple: () => void;
  onSignInWithGoogle: () => void;
  onSwitchToGoogle?: () => void;
  onResendVerification: () => Promise<{ alreadyVerified?: boolean; sentTo?: string | null } | void>;
  onCheckVerificationAndSync: () => Promise<void>;
  onSignOut: () => void;
  onManualSync: () => void;
  onSaveProfileAndSettings: (next: UserSettings, displayName?: string) => Promise<void>;
  onResetLocalDataset: () => void;
  onOpenSettings?: () => void;
}

export function CloudSyncView({
  user,
  authReady,
  settings,
  syncStatus,
  activeSection,
  onSelectSection,
  callName,
  weather,
  sensors,
  telemetry,
  onSyncNativeHealth,
  onOpenAuthModal,
  onSignInWithApple,
  onSignInWithGoogle,
  onSwitchToGoogle,
  onResendVerification,
  onCheckVerificationAndSync,
  onSignOut,
  onManualSync,
  onSaveProfileAndSettings,
  onResetLocalDataset,
  onOpenSettings,
}: CloudSyncViewProps) {
  const [accountName, setAccountName] = useState(user?.displayName ?? '');
  const [nickname, setNickname] = useState(settings.nickname ?? '');
  const [deviceName, setDeviceName] = useState(settings.deviceName);
  const [stepGoal, setStepGoal] = useState(String(settings.dailyStepGoal));
  const [screenLimit, setScreenLimit] = useState(
    String(settings.dailyScreenLimitMin)
  );
  const [dataCap, setDataCap] = useState(String(settings.dailyDataCapMb));
  const [sensorAutoSync, setSensorAutoSync] = useState(settings.sensorAutoSync);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);
  const [verificationErr, setVerificationErr] = useState<string | null>(null);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [activeSpace, setActiveSpace] = useState<CloudToolSpace | null>(null);

  useEffect(() => {
    setAccountName(user?.displayName ?? '');
  }, [user?.displayName]);

  useEffect(() => {
    setNickname(settings.nickname ?? '');
    setDeviceName(settings.deviceName);
    setStepGoal(String(settings.dailyStepGoal));
    setScreenLimit(String(settings.dailyScreenLimitMin));
    setDataCap(String(settings.dailyDataCapMb));
    setSensorAutoSync(settings.sensorAutoSync);
  }, [
    settings.nickname,
    settings.deviceName,
    settings.dailyStepGoal,
    settings.dailyScreenLimitMin,
    settings.dailyDataCapMb,
    settings.sensorAutoSync,
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveProfileAndSettings(
      {
        ...settings,
        nickname: nickname.trim().slice(0, 40),
        deviceName: deviceName.trim() || 'Mobile Handset',
        dailyStepGoal: Math.min(100000, Math.max(1000, Number(stepGoal) || 10000)),
        dailyScreenLimitMin: Math.min(
          1440,
          Math.max(15, Number(screenLimit) || 240)
        ),
        dailyDataCapMb: Math.min(500000, Math.max(50, Number(dataCap) || 2048)),
        sensorAutoSync,
      },
      accountName.trim().slice(0, 64)
    );
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2500);
  };

  const providerLabel = formatUserProviderLabel(user);

  const cloudSpaces: ToolSpaceItem<CloudToolSpace>[] = [
    {
      id: 'auth',
      title: 'Cloud Account & Install',
      description:
        'Sign in, verify your email, sync across devices, or install the Terra Daily app.',
      artwork: 'cloud_auth',
      statText: user
        ? user.emailVerified
          ? 'Synced'
          : 'Verify email'
        : 'Signed out',
      tone: 'emerald',
    },
    {
      id: 'targets',
      title: 'Profile & Daily Targets',
      description:
        'Update your greeting nickname, phone name, daily step goal, and usage caps.',
      artwork: 'cloud_targets',
      statText: `${settings.dailyStepGoal.toLocaleString()} steps`,
      tone: 'sky',
    },
  ];

  const activeSpaceMeta =
    activeSection === 'cloud'
      ? cloudSpaces.find((space) => space.id === activeSpace) ?? null
      : null;

  return (
    <div className="space-y-6">
      {(!activeSpaceMeta || activeSection === 'partners') && (
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
              {activeSection === 'cloud'
                ? 'Account, Cloud Sync & Daily Goals'
                : 'Free Forever, Gear Picks, Teams & Support'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {activeSection === 'cloud'
                ? 'Manage your cloud account, greeting nickname, and daily goals across devices.'
                : 'Everything you use today stays 100% free. Explore contextual partner gear, gym/employer licensing, upcoming cloud add-ons, and native iOS/Android capabilities.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveSpace(null);
                onSelectSection('cloud');
              }}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeSection === 'cloud'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Account &amp; Targets
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSpace(null);
                onSelectSection('partners');
              }}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeSection === 'partners'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Gear, Teams &amp; Support
            </button>
          </div>
        </div>
      )}

      {activeSection === 'partners' ? (
        <MonetizationHub
          callName={callName}
          userEmail={user?.email ?? null}
          weather={weather}
          sensors={sensors}
          telemetry={telemetry}
          onSyncNativeHealth={onSyncNativeHealth}
        />
      ) : !activeSpaceMeta ? (
        <>
          <section className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-white/90 to-sky-500/10 dark:from-emerald-500/12 dark:via-[#0D1F15]/90 dark:to-sky-500/10 backdrop-blur-md p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Cloud Status
              </div>
              <div className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50 truncate">
                {user
                  ? user.emailVerified
                    ? syncStatus.lastSyncedAt
                      ? `Synced · ${syncStatus.lastSyncedAt}`
                      : 'Connected & Ready'
                    : 'Verification Needed'
                  : 'Local Device Only'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {user ? user.email ?? providerLabel : 'Sign in to back up across devices'}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                Greeting &amp; Device
              </div>
              <div className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50 truncate">
                {callName || 'Terra User'}
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {settings.deviceName}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Daily Goals
              </div>
              <div className="mt-1 font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-slate-50">
                {settings.dailyStepGoal.toLocaleString()} steps
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
                {settings.dailyScreenLimitMin}m screen · {settings.dailyDataCapMb} MB data
              </div>
            </div>
          </section>

          <ToolSpaceLauncherGrid
            heading="Account & Sync Spaces"
            subheading="Open a space below to manage cloud login and install options, or edit your profile and daily targets."
            items={cloudSpaces}
            onSelect={(id) => setActiveSpace(id)}
          />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={cloudSpaces}
          parentTab="sync"
          onSelectTool={(id) => setActiveSpace(id)}
          onBack={() => setActiveSpace(null)}
          backLabel="Back to Cloud Summary"
        >
          {activeSpaceMeta.id === 'auth' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6 space-y-5">
          <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100 dark:border-slate-800">
            <Cloud className="w-5 h-5 text-emerald-500" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Cloud Account Status
            </h2>
          </div>

          {!authReady ? (
            <SageLoadingMotion
              variant="inline"
              message="Please wait, let Sage verify your Terra Daily session..."
            />
          ) : user ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {user.displayName ?? settings.nickname ?? 'Authenticated Account'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {user.email ?? 'Private Relay Email'} · {providerLabel}
                </div>
              </div>

              {!user.emailVerified && (
                <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 space-y-2.5 leading-relaxed">
                  <div className="font-semibold flex items-center gap-1.5">
                    <MailCheck className="w-4 h-4 shrink-0" />
                    <span>Verify your email to enable Firestore cloud sync</span>
                  </div>
                  <p>
                    Check Inbox, Spam &amp; Promotions ({user.email}) for the link from{' '}
                    <span className="font-mono text-[11px]">firebaseapp.com</span>, click it, then tap refresh below. Your profile and data stay safely saved on this device in the meantime.
                  </p>
                  {verificationMsg && (
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 flex items-start gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{verificationMsg}</span>
                    </div>
                  )}
                  {verificationErr && (
                    <div className="p-2.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-[11px] font-medium text-rose-700 dark:text-rose-300 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{verificationErr}</span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setVerificationMsg(null);
                        setVerificationErr(null);
                        void onCheckVerificationAndSync();
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors"
                    >
                      I Verified · Sync Now
                    </button>
                    <button
                      type="button"
                      disabled={resendingVerification}
                      onClick={() => {
                        setVerificationMsg(null);
                        setVerificationErr(null);
                        setResendingVerification(true);
                        void onResendVerification()
                          .then((res) => {
                            if (res && 'alreadyVerified' in res && res.alreadyVerified) {
                              setVerificationMsg('Email confirmed! Syncing your workspace now...');
                              void onCheckVerificationAndSync();
                            } else {
                              setVerificationMsg(
                                `Verification email requested for ${user.email ?? 'your inbox'}. Check Inbox, Spam & Promotions.`
                              );
                            }
                          })
                          .catch((err) => {
                            setVerificationErr(
                              err instanceof Error
                                ? err.message
                                : 'Could not send verification email right now. Wait 1 minute or continue with Google.'
                            );
                          })
                          .finally(() => {
                            setResendingVerification(false);
                          });
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-md border border-amber-500/40 hover:bg-amber-500/15 disabled:opacity-60 text-[11px] font-medium transition-colors"
                    >
                      {resendingVerification ? 'Sending...' : 'Resend Email'}
                    </button>
                  </div>
                  <GuidedSettingsHelp
                    topic="cloud_verify"
                    compact
                  />
                </div>
              )}

              {syncStatus.syncing && (
                <div className="rounded-lg border border-[#E5DEC9] dark:border-emerald-800/70 bg-[#FAF8F3] dark:bg-[#0D1F15] px-3 py-2">
                  <SageLoadingMotion
                    variant="inline"
                    message="Please wait, Sage is syncing your Terra Daily space..."
                  />
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    Sync State
                  </span>
                  <span
                    className={`font-semibold ${
                      syncStatus.error
                        ? 'text-rose-600 dark:text-rose-400'
                        : !user.emailVerified
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {syncStatus.syncing
                      ? 'Synchronizing...'
                      : !user.emailVerified
                      ? 'Email Verification Needed'
                      : syncStatus.error
                      ? 'Sync Blocked'
                      : syncStatus.lastSyncedAt
                      ? 'Cloud Synced'
                      : 'Connected (Ready)'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    Last Cloud Sync
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {syncStatus.lastSyncedAt ? `Cloud Synced at ${syncStatus.lastSyncedAt}` : 'Not yet synced'}
                  </span>
                </div>
              </div>

              {syncStatus.error && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 break-words space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{syncStatus.error}</span>
                    </div>
                    <button
                      type="button"
                      disabled={syncStatus.syncing}
                      onClick={onManualSync}
                      className="min-h-[30px] px-2.5 py-1 rounded-md border border-rose-500/40 font-semibold hover:bg-rose-500/15 disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Retry Sync</span>
                    </button>
                  </div>
                  {(user.emailVerified ||
                    inferHelpTopicFromMessage(syncStatus.error, {
                      isEmailVerified: user.emailVerified,
                    }) !== 'cloud_verify') && (
                    <GuidedSettingsHelp
                      topic={
                        inferHelpTopicFromMessage(syncStatus.error, {
                          isEmailVerified: user.emailVerified,
                        }) ??
                        (user.emailVerified ? 'cloud_sync_permission' : 'cloud_verify')
                      }
                      compact
                      actionLabel={user.emailVerified ? 'Retry Sync' : 'I Verified · Sync Now'}
                      onActionClick={
                        user.emailVerified
                          ? onManualSync
                          : () => void onCheckVerificationAndSync()
                      }
                    />
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={syncStatus.syncing}
                  onClick={onManualSync}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${syncStatus.syncing ? 'animate-spin' : ''}`}
                  />
                  <span>{syncStatus.syncing ? 'Syncing...' : 'Sync Now'}</span>
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-gradient-to-br from-emerald-500/8 via-slate-50 to-sky-500/8 dark:from-emerald-500/10 dark:via-slate-900/70 dark:to-sky-500/10 border border-slate-200/80 dark:border-slate-800">
                <TerraLogoLiveMotion
                  size="sm"
                  subtitle="Sign in or create your profile"
                />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Create an account with email &amp; password to start onboarding, or sign in with Google or Apple ID once your account is verified to sync your private cloud workspace.
              </p>
              {syncStatus.error && (() => {
                const needsSignup =
                  syncStatus.error.toLowerCase().includes('no existing') ||
                  syncStatus.error.toLowerCase().includes('create account') ||
                  syncStatus.error.toLowerCase().includes('create your new account');
                const helpTopic = inferHelpTopicFromMessage(syncStatus.error);
                return (
                  <div className="space-y-2">
                    <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400 leading-relaxed flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{syncStatus.error}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenAuthModal(needsSignup ? 'signup' : 'signin')}
                        className="min-h-[30px] px-2.5 py-1 rounded-md border border-rose-500/40 font-semibold hover:bg-rose-500/15 flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{needsSignup ? 'Create Account' : 'Retry Sign-In'}</span>
                      </button>
                    </div>
                    {helpTopic ? <GuidedSettingsHelp topic={helpTopic} compact /> : null}
                  </div>
                );
              })()}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('signin')}
                    className="min-h-[44px] px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Cloud className="w-4 h-4" />
                    <span>Sign In (Existing)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuthModal('signup')}
                    className="min-h-[44px] px-4 py-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Create Account</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onSignInWithApple}
                    className="min-h-[42px] px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-900 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <AppleBrandMark className="w-4 h-4" />
                    <span>Apple Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSignInWithGoogle}
                    className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <GoogleBrandMark className="w-4 h-4" />
                    <span>Google Sign In</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
                <span>Install on iPhone, Android &amp; Desktop</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Install Terra Daily as a standalone Home Screen or desktop app with offline caching.
              </p>
            </div>
            <PWAInstallButton showFallbackGuide variant="card" />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onResetLocalDataset}
                className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset All Telemetry to 0</span>
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors"
                >
                  Open Profile &amp; Settings →
                </button>
              )}
            </div>
          </div>
        </section>
          )}

          {activeSpaceMeta.id === 'targets' && (
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-6">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Account Profile &amp; Daily Targets
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Customize your name, homescreen greeting nickname, device label, and daily goals anytime.
            </p>
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {user && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Account Full Name
                  </span>
                  <input
                    type="text"
                    maxLength={64}
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="e.g. Alfred Adesope"
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </label>
              )}

              <label className={`block space-y-1.5 ${user ? '' : 'sm:col-span-2'}`}>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Nickname (Used for your homescreen greeting)
                </span>
                <input
                  type="text"
                  maxLength={40}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="e.g. Alfred, Lexi, Champ"
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Phone / Device Name
                </span>
                <input
                  type="text"
                  maxLength={64}
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Daily Walking Step Goal
                </span>
                <input
                  type="number"
                  min={1000}
                  max={100000}
                  value={stepGoal}
                  onChange={(e) => setStepGoal(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Daily Screen Time Budget (minutes)
                </span>
                <input
                  type="number"
                  min={15}
                  max={1440}
                  value={screenLimit}
                  onChange={(e) => setScreenLimit(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Daily Mobile Data Cap (MB)
                </span>
                <input
                  type="number"
                  min={50}
                  max={500000}
                  value={dataCap}
                  onChange={(e) => setDataCap(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>
            </div>

            <label className="flex items-center gap-3 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={sensorAutoSync}
                onChange={(e) => setSensorAutoSync(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Automatically push live sensor and usage updates to cloud storage when signed in
              </span>
            </label>

            <div className="pt-2 flex items-center justify-between gap-4">
              <span className="text-xs text-emerald-600 dark:text-emerald-400">
                {savedFeedback ? 'Profile & preferences saved.' : ''}
              </span>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                Save Changes
              </button>
            </div>
          </form>
        </section>
          )}
        </ToolSpaceShell>
      )}
    </div>
  );
}

