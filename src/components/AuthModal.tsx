import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Eye,
  EyeOff,
  HeartPulse,
  Leaf,
  Lock,
  Mail,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { requestPasswordReset } from '../lib/firebase';
import { trackAnalyticsEvent } from '../lib/monitoring';
import { GuidedSettingsHelp, inferHelpTopicFromMessage } from './GuidedSettingsHelp';
import { SageLoadingMotion } from './SageLoadingMotion';
import { TerraLogoLiveMotion } from './TerraLogoLiveMotion';

export interface ProfileDraft {
  fullName?: string;
  nickname?: string;
  deviceName?: string;
}

interface AuthPanelSharedProps {
  initialMode?: 'signin' | 'signup';
  prefillEmail?: string;
  guidanceNotice?: string | null;
  syncing: boolean;
  error: string | null;
  defaultDeviceName: string;
  defaultNickname: string;
  allowGuestBypass?: boolean;
  showCloseButton?: boolean;
  showAccountSettingsLink?: boolean;
  onClose?: () => void;
  onClearError?: () => void;
  onSignInWithApple: (draft?: ProfileDraft, existingOnly?: boolean) => void;
  onSignInWithGoogle: (draft?: ProfileDraft, existingOnly?: boolean) => void;
  onSaveLocalProfile?: (payload: {
    fullName: string;
    nickname: string;
    deviceName: string;
  }) => void;
  onSignInWithEmail: (payload: { email: string; password: string }) => Promise<void>;
  onSignUpWithEmail: (payload: {
    email: string;
    password: string;
  }) => Promise<{ fallbackSavedLocally?: boolean }>;
  onOpenCloudTab?: () => void;
}

interface AuthModalProps extends AuthPanelSharedProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveLocalProfile: (payload: {
    fullName: string;
    nickname: string;
    deviceName: string;
  }) => void;
  onOpenCloudTab: () => void;
}

export function AppleBrandMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
  );
}

export function GoogleBrandMark({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.45c-.24 1.26-.96 2.33-2.04 3.04l3.3 2.56c1.93-1.78 3.04-4.4 3.04-7.5 0-.72-.06-1.42-.19-2.09H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.75 0 5.06-.91 6.75-2.46l-3.3-2.56c-.91.61-2.08.97-3.45.97-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64C4.57 19.72 8.01 22 12 22z"
      />
      <path
        fill="#4A90E2"
        d="M6.3 13.75A5.99 5.99 0 0 1 5.98 12c0-.61.11-1.2.32-1.75V7.61H2.89A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14.89 4.39l3.41-2.64z"
      />
      <path
        fill="#FBBC05"
        d="M12 6.05c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.05 3.01 14.74 2 12 2 8.01 2 4.57 4.28 2.89 7.61l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2z"
      />
    </svg>
  );
}

function AuthCardContent({
  isActive = true,
  initialMode = 'signup',
  prefillEmail = '',
  guidanceNotice = null,
  syncing,
  error,
  showCloseButton = false,
  showAccountSettingsLink = false,
  onClose,
  onClearError,
  onSignInWithApple,
  onSignInWithGoogle,
  onSignInWithEmail,
  onSignUpWithEmail,
  onOpenCloudTab,
}: AuthPanelSharedProps & { isActive?: boolean }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState(prefillEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(guidanceNotice);
  const wasActiveRef = useRef(false);

  useEffect(() => {
    if (!isActive) {
      wasActiveRef.current = false;
      setPassword('');
      setShowPassword(false);
      return;
    }

    const openingFresh = !wasActiveRef.current;
    wasActiveRef.current = true;

    setMode(initialMode);
    setLocalError(null);

    if (openingFresh) {
      setNoticeMessage(guidanceNotice ?? null);
      if (prefillEmail) {
        setEmail(prefillEmail);
      }
      return;
    }

    if (guidanceNotice) {
      setNoticeMessage(guidanceNotice);
    }
    if (prefillEmail) {
      setEmail(prefillEmail);
    }
  }, [isActive, initialMode, prefillEmail, guidanceNotice]);

  const activeError = localError || error;
  const busy = syncing || submitting;
  const lowerErr = (activeError || '').toLowerCase();
  const suggestSwitchToSignup =
    mode === 'signin' &&
    (lowerErr.includes('no existing') ||
      lowerErr.includes('create a new account') ||
      lowerErr.includes('create an account') ||
      lowerErr.includes('create your account') ||
      lowerErr.includes('no matching email'));
  const suggestSwitchToSignin =
    mode === 'signup' &&
    (lowerErr.includes('already exists') || lowerErr.includes('switch to sign in'));

  const clearErrorsAndNotice = () => {
    setLocalError(null);
    setNoticeMessage(null);
    onClearError?.();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setNoticeMessage(null);

    if (!email.trim() || !password) {
      setLocalError('Please enter your email address and password.');
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await onSignUpWithEmail({
          email: email.trim(),
          password,
        });
      } else {
        await onSignInWithEmail({
          email: email.trim(),
          password,
        });
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Unable to complete authentication.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setLocalError(null);
    setNoticeMessage(null);
    if (!email.trim()) {
      setLocalError('Enter your email address above first so we can send a reset link.');
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(email);
      trackAnalyticsEvent('password_reset', { outcome: 'sent' });
      setNoticeMessage(`Password reset email sent to ${email.trim()}.`);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Could not send password reset email.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full rounded-3xl border border-amber-700/20 dark:border-emerald-800/70 bg-white dark:bg-[#0D1F15] shadow-2xl overflow-hidden">
      <div className="relative px-6 pt-5 pb-4 border-b border-slate-100 dark:border-emerald-900/60 bg-gradient-to-br from-emerald-500/8 via-transparent to-amber-500/8">
        <div className="flex items-start justify-between gap-4">
          <TerraLogoLiveMotion
            size="md"
            subtitle={
              mode === 'signup'
                ? 'Email & password to begin onboarding immediately'
                : 'Sign in with your verified account'
            }
          />

          {showCloseButton && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign-in dialog"
              className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <h2
          id="auth-modal-title"
          className="mt-3 font-display text-lg font-bold tracking-tight text-emerald-700 dark:text-amber-200"
        >
          {mode === 'signup'
            ? 'Create your Terra Daily account'
            : 'Sign in to Terra Daily'}
        </h2>
      </div>

      <div className="p-6 space-y-4">
        {/* Mode switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-emerald-950/5 dark:bg-emerald-950/60 border border-amber-500/20 dark:border-emerald-800/70">
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              clearErrorsAndNotice();
            }}
            className={`min-h-[44px] rounded-lg font-display text-xs sm:text-sm font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-white dark:bg-[#12291C] text-emerald-700 dark:text-amber-200 shadow-xs'
                : 'text-emerald-700/70 dark:text-emerald-200/70 hover:text-emerald-800 dark:hover:text-amber-100'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              clearErrorsAndNotice();
            }}
            className={`min-h-[44px] rounded-lg font-display text-xs sm:text-sm font-semibold transition-colors ${
              mode === 'signin'
                ? 'bg-white dark:bg-[#12291C] text-emerald-700 dark:text-amber-200 shadow-xs'
                : 'text-emerald-700/70 dark:text-emerald-200/70 hover:text-emerald-800 dark:hover:text-amber-100'
            }`}
          >
            Sign In
          </button>
        </div>

        {activeError && (
          <div className="space-y-2.5">
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 space-y-2 leading-relaxed">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Couldn&apos;t complete yet</span>
              </div>
              <p>{activeError}</p>
              {suggestSwitchToSignup && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setLocalError(null);
                    onClearError?.();
                    setNoticeMessage(
                      email.trim()
                        ? `Create your account with ${email.trim()} and a password below to start onboarding right away.`
                        : 'Enter your email and password below to create your account and start onboarding.'
                    );
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  Create Account with Email →
                </button>
              )}
              {suggestSwitchToSignin && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setLocalError(null);
                    onClearError?.();
                    setNoticeMessage(
                      email.trim()
                        ? `${email.trim()} already has an account. Sign in with your password, Google, or Apple ID below.`
                        : 'Switched to Sign In — sign in with Google, Apple ID, or Email below.'
                    );
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
                >
                  Switch to Sign In →
                </button>
              )}
            </div>
            {(() => {
              const helpTopic = inferHelpTopicFromMessage(activeError);
              return helpTopic ? <GuidedSettingsHelp topic={helpTopic} compact /> : null;
            })()}
          </div>
        )}

        {noticeMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{noticeMessage}</span>
          </div>
        )}

        {mode === 'signup' && (
          <p className="text-xs text-emerald-700/85 dark:text-emerald-200/85 leading-relaxed">
            Enter your email address and create a password to start your personalized onboarding. Once onboarding finishes, we&apos;ll send an email verification link so Google or Apple ID sign-in stays synced next time.
          </p>
        )}

        {mode === 'signin' && (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clearErrorsAndNotice();
                onSignInWithGoogle(undefined, true);
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
            >
              <GoogleBrandMark className="w-4 h-4 bg-white rounded-full p-0.5" />
              <span>{busy ? 'Connecting...' : 'Sign In with Google'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clearErrorsAndNotice();
                onSignInWithApple(undefined, true);
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-900 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
            >
              <AppleBrandMark className="w-4 h-4" />
              <span>{busy ? 'Connecting...' : 'Sign In with Apple ID'}</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="shrink mx-3 text-[11px] text-slate-400">
                or sign in with email &amp; password
              </span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Email Address
            </span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[42px] px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </label>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Password
              </span>
              {mode === 'signin' && (
                <button
                  type="button"
                  onClick={() => void handleForgotPassword()}
                  className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                className="w-full min-h-[42px] pl-3 pr-10 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 ${
              mode === 'signup'
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'border border-emerald-500/40 bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>
              {busy
                ? 'Please wait...'
                : mode === 'signup'
                ? 'Create Account'
                : 'Sign In with Email'}
            </span>
          </button>
          {busy && (
            <div className="pt-1 flex justify-center">
              <SageLoadingMotion
                variant="inline"
                message="Preparing your Terra Daily space"
              />
            </div>
          )}
        </form>

        {mode === 'signin' ? (
          <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            New to Terra Daily?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                clearErrorsAndNotice();
              }}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Create an account
            </button>
          </div>
        ) : (
          <div className="text-center text-[11px] text-slate-500 dark:text-slate-400">
            Already created &amp; verified your account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                clearErrorsAndNotice();
              }}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Sign in with Google, Apple ID, or Email
            </button>
          </div>
        )}

        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Onboarding starts right after account creation
          </span>
          {showAccountSettingsLink && onClose && onOpenCloudTab && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCloudTab();
              }}
              className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              Account Settings
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function AccountGateScreen(props: AuthPanelSharedProps) {
  return (
    <div className="min-h-screen bg-[#FAF8F3] text-slate-900 dark:bg-[#07120C] dark:text-slate-100 flex flex-col justify-center px-4 py-6 sm:px-6 lg:px-10">
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Nature & Wellness Welcome Showcase */}
        <section className="lg:col-span-6 relative rounded-3xl overflow-hidden border border-amber-700/25 dark:border-emerald-800/70 min-h-[240px] lg:min-h-[580px] shadow-xl flex flex-col justify-between">
          <img
            src="/assets/aistudio/clear_sky_96e7a7dd.png"
            alt="Terra Daily tranquil sunlit park"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#05140C]/95 via-[#071A10]/65 to-[#071A10]/35" />

          <div className="relative z-10 p-6 sm:p-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/Terra_Daily_124c8731.png"
                alt="Terra Daily crest"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-2xl object-cover ring-1 ring-amber-400/60 bg-[#FAF8F3] shadow-md shrink-0"
              />
              <div>
                <div className="font-display text-lg font-bold tracking-tight text-amber-100">
                  Terra Daily
                </div>
                <div className="text-xs font-medium text-amber-300/95">
                  Live Healthy · Live Better
                </div>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-emerald-200/90" aria-hidden="true">
              <Leaf className="w-5 h-5 animate-leaf-sway" />
              <Sun className="w-5 h-5 text-amber-300 animate-sun-breath" />
            </div>
          </div>

          <div className="relative z-10 p-6 sm:p-8 space-y-5">
            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-amber-100 text-balance">
                Create your account to begin
              </h1>
              <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed max-w-md">
                Register with email &amp; password, complete onboarding once, then verify your email so Google &amp; Apple ID sign-in stay synced next time.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-emerald-50">
              <div className="rounded-2xl bg-black/30 backdrop-blur-xs border border-white/15 p-3 space-y-1">
                <HeartPulse className="w-4 h-4 text-rose-300" />
                <div className="font-semibold">Health &amp; Sage</div>
                <p className="text-[11px] text-emerald-100/80 leading-snug">
                  BMI, calories, hydration &amp; personal advisor
                </p>
              </div>
              <div className="rounded-2xl bg-black/30 backdrop-blur-xs border border-white/15 p-3 space-y-1">
                <Compass className="w-4 h-4 text-amber-300" />
                <div className="font-semibold">Maps &amp; Weather</div>
                <p className="text-[11px] text-emerald-100/80 leading-snug">
                  3D routes &amp; live local conditions
                </p>
              </div>
              <div className="rounded-2xl bg-black/30 backdrop-blur-xs border border-white/15 p-3 space-y-1">
                <ShieldCheck className="w-4 h-4 text-emerald-300" />
                <div className="font-semibold">Verify &amp; Sync</div>
                <p className="text-[11px] text-emerald-100/80 leading-snug">
                  Email verify links Google &amp; Apple sign-in
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Account Creation / Sign-In Card */}
        <section className="lg:col-span-6 flex items-center">
          <AuthCardContent
            {...props}
            isActive
            initialMode={props.initialMode ?? 'signup'}
            allowGuestBypass={false}
            showCloseButton={false}
            showAccountSettingsLink={false}
          />
        </section>
      </div>
    </div>
  );
}

export function AuthModal({
  isOpen,
  initialMode = 'signup',
  prefillEmail = '',
  guidanceNotice = null,
  syncing,
  error,
  defaultDeviceName,
  defaultNickname,
  allowGuestBypass = false,
  onClose,
  onClearError,
  onSignInWithApple,
  onSignInWithGoogle,
  onSaveLocalProfile,
  onSignInWithEmail,
  onSignUpWithEmail,
  onOpenCloudTab,
}: AuthModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md my-auto">
        <AuthCardContent
          isActive={isOpen}
          initialMode={initialMode}
          prefillEmail={prefillEmail}
          guidanceNotice={guidanceNotice}
          syncing={syncing}
          error={error}
          defaultDeviceName={defaultDeviceName}
          defaultNickname={defaultNickname}
          allowGuestBypass={allowGuestBypass}
          showCloseButton
          showAccountSettingsLink
          onClose={onClose}
          onClearError={onClearError}
          onSignInWithApple={onSignInWithApple}
          onSignInWithGoogle={onSignInWithGoogle}
          onSaveLocalProfile={onSaveLocalProfile}
          onSignInWithEmail={onSignInWithEmail}
          onSignUpWithEmail={onSignUpWithEmail}
          onOpenCloudTab={onOpenCloudTab}
        />
      </div>
    </div>
  );
}
