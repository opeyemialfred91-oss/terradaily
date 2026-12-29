import { useState } from 'react';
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

export type CloudToolSpace = 'auth';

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
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);
  const [verificationErr, setVerificationErr] = useState<string | null>(null);
  const [resendingVerification, setResendingVerification] = useState(false);

  const providerLabel = formatUserProviderLabel(user);

  return (
    <div className="space-y-6">
      {(
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
              {activeSection === 'cloud'
                ? 'Cloud Sync & Account'
                : 'Free Forever, Gear Picks, Teams & Support'}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {activeSection === 'cloud'
                ? 'Manage cloud sign-in, email verification, syncing across devices, and app installation.'
                : 'Everything you use today stays 100% free. Explore contextual partner gear, gym/employer licensing, upcoming cloud add-ons, and native iOS/Android capabilities.'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 self-start md:self-auto shrink-0">
            <button
              type="button"
              onClick={() => onSelectSection('cloud')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeSection === 'cloud'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Cloud Sync
            </button>
            <button
              type="button"
              onClick={() => onSelectSection('partners')}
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
      ) : (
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

            <label className="flex items-center gap-3 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.sensorAutoSync}
                onChange={(e) => {
                  void onSaveProfileAndSettings({
                    ...settings,
                    sensorAutoSync: e.target.checked,
                  });
                }}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Automatically push live sensor and usage updates to cloud storage when signed in
              </span>
            </label>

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
    </div>
  );
}

