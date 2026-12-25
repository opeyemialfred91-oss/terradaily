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

  useEffect(() => {
    if (!isActive || !showCloseButton || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, showCloseButton, onClose]);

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
    <div className="w-full rounded-3xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] shadow-xl overflow-hidden">
      <div className="px-4 sm:px-6 pt-5 pb-4 border-b border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF]/75 dark:bg-[#0D1611]/55">
        <div className="flex items-start justify-between gap-3">
          <TerraLogoLiveMotion
            size="md"
            subtitle={
              mode === 'signup'
                ? 'Email & password to begin onboarding'
                : 'Sign in with your verified account'
            }
          />

          {showCloseButton && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close sign-in dialog"
              className="min-w-[44px] min-h-[44px] -mr-1.5 -mt-1 rounded-full flex items-center justify-center text-[#525F54] hover:text-[#343B35] dark:text-[#A9B7AA] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <h2
          id="auth-modal-title"
          className="mt-4 font-[family-name:var(--font-botanical)] text-xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]"
        >
          {mode === 'signup'
            ? 'Create your Terra Daily account'
            : 'Sign in to Terra Daily'}
        </h2>
      </div>

      <div className="p-4 sm:p-6 space-y-4">
        {/* Accessible Mode Switcher */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] border border-[#DEDCCF] dark:border-[#24352B]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              clearErrorsAndNotice();
            }}
            className={`min-h-[44px] px-3 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
              mode === 'signup'
                ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#F2F0E8] shadow-xs'
                : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
            }`}
          >
            Create Account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => {
              setMode('signin');
              clearErrorsAndNotice();
            }}
            className={`min-h-[44px] px-3 rounded-full text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
              mode === 'signin'
                ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#284B38] dark:text-[#F2F0E8] shadow-xs'
                : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
            }`}
          >
            Sign In
          </button>
        </div>

        {activeError && (
          <div className="space-y-2.5">
            <div
              role="alert"
              className="p-3.5 rounded-2xl border border-[#B87B7B]/55 bg-[#F6F5EF] dark:bg-[#0D1611] text-xs text-[#8F3F3F] dark:text-[#E2A9A9] space-y-2.5 leading-relaxed"
            >
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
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
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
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
                  className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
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
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 rounded-2xl border border-[#78977B]/55 bg-[#E6EFE6]/75 dark:bg-[#1E3125]/75 text-xs text-[#284B38] dark:text-[#A8C2AA] flex items-start gap-2 leading-relaxed"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{noticeMessage}</span>
          </div>
        )}

        {mode === 'signup' && (
          <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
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
              className="w-full min-h-[46px] px-4 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <GoogleBrandMark className="w-4 h-4 bg-[#FAF9F5] rounded-full p-0.5 shrink-0" />
              <span>{busy ? 'Connecting...' : 'Sign In with Google'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clearErrorsAndNotice();
                onSignInWithApple(undefined, true);
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#343B35] hover:bg-[#252A26] dark:bg-[#F2F0E8] dark:hover:bg-[#E5E2D6] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <AppleBrandMark className="w-4 h-4 shrink-0" />
              <span>{busy ? 'Connecting...' : 'Sign In with Apple ID'}</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-[#DEDCCF] dark:border-[#24352B]" />
              <span className="shrink mx-3 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                or sign in with email &amp; password
              </span>
              <div className="flex-grow border-t border-[#DEDCCF] dark:border-[#24352B]" />
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#343B35] dark:text-[#DDE3DC]">
              Email Address
            </span>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/60 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus-visible:ring-[#91AD94] focus:border-transparent transition-shadow"
            />
          </label>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="auth-password-input"
                className="text-xs font-medium text-[#343B35] dark:text-[#DDE3DC]"
              >
                Password
              </label>
              {mode === 'signin' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleForgotPassword()}
                  className="min-h-[44px] -my-2.5 px-1.5 inline-flex items-center text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline disabled:opacity-50 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <input
                id="auth-password-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                className="w-full min-h-[44px] pl-3.5 pr-12 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/60 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94] focus:border-transparent transition-shadow"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-[#525F54] hover:text-[#343B35] dark:text-[#A9B7AA] dark:hover:text-[#F2F0E8] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className={`w-full min-h-[46px] px-4 py-2.5 rounded-full text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
              mode === 'signup'
                ? 'bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611]'
                : 'border border-[#78977B]/60 bg-[#E6EFE6]/80 dark:bg-[#1E3125] hover:bg-[#ECEAE0] dark:hover:bg-[#243B2D] text-[#284B38] dark:text-[#A8C2AA]'
            }`}
          >
            <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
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
          <div className="text-center text-xs text-[#525F54] dark:text-[#A9B7AA]">
            New to Terra Daily?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                clearErrorsAndNotice();
              }}
              className="min-h-[44px] -my-2 px-1 inline-flex items-center font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Create an account
            </button>
          </div>
        ) : (
          <div className="text-center text-xs text-[#525F54] dark:text-[#A9B7AA]">
            Already created &amp; verified your account?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                clearErrorsAndNotice();
              }}
              className="min-h-[44px] -my-2 px-1 inline-flex items-center font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              Sign in with Google, Apple ID, or Email
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DEDCCF]/70 dark:border-[#24352B] text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
          <span className="flex items-center gap-1.5 min-w-0">
            <Lock className="w-3.5 h-3.5 text-[#284B38] dark:text-[#A8C2AA] shrink-0" aria-hidden="true" />
            <span>Onboarding starts right after account creation</span>
          </span>
          {showAccountSettingsLink && onClose && onOpenCloudTab && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCloudTab();
              }}
              className="min-h-[44px] -my-2 px-1 inline-flex items-center font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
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
    <div className="min-h-screen bg-[#F6F5EF] text-[#343B35] dark:bg-[#0D1611] dark:text-[#F2F0E8] flex flex-col justify-center px-3 py-5 sm:px-6 lg:px-10">
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-stretch">
        {/* Botanical & Wellness Welcome Showcase */}
        <section
          aria-label="Terra Daily introduction"
          className="lg:col-span-6 relative rounded-3xl overflow-hidden border border-[#DEDCCF] dark:border-[#24352B] min-h-[260px] lg:min-h-[600px] shadow-xl flex flex-col justify-between bg-[#132018]"
        >
          <img
            src="/assets/aistudio/clear_sky_96e7a7dd.png"
            alt="Terra Daily tranquil sunlit park"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0D1611]/95 via-[#0D1611]/65 to-[#0D1611]/30" />

          <div className="relative z-10 p-5 sm:p-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/assets/aistudio/terra_daily_new_logo_50c47092.png"
                alt="Terra Daily crest"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-2xl object-contain ring-1 ring-[#F2F0E8]/30 bg-[#FDFAF3] shadow-md shrink-0"
              />
              <div className="min-w-0">
                <div className="font-[family-name:var(--font-botanical)] text-lg font-medium tracking-[-0.02em] text-[#F6F5EF] truncate">
                  Terra Daily
                </div>
                <div className="text-xs font-normal text-[#A8C2AA] truncate">
                  Live Healthy · Live Better
                </div>
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-2 text-[#A8C2AA]" aria-hidden="true">
              <Leaf className="w-4 h-4 animate-leaf-sway motion-reduce:animate-none" />
              <Sun className="w-4 h-4 text-[#DBC189] animate-sun-breath motion-reduce:animate-none" />
            </div>
          </div>

          <div className="relative z-10 p-5 sm:p-8 space-y-5">
            <div className="space-y-2">
              <h1 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#F6F5EF] text-balance leading-tight">
                Create your account to begin
              </h1>
              <p className="text-xs sm:text-sm text-[#DDE3DC] leading-relaxed max-w-md">
                Register with email &amp; password, complete onboarding once, then verify your email so Google &amp; Apple ID sign-in stay synced next time.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-[#F2F0E8]">
              <div className="rounded-2xl bg-[#0D1611]/55 backdrop-blur-xs border border-[#F2F0E8]/15 p-3.5 space-y-1">
                <HeartPulse className="w-4 h-4 text-[#A8C2AA]" aria-hidden="true" />
                <div className="font-semibold">Health &amp; Sage</div>
                <p className="text-[11px] text-[#DDE3DC]/85 leading-snug">
                  BMI, calories, hydration &amp; personal advisor
                </p>
              </div>
              <div className="rounded-2xl bg-[#0D1611]/55 backdrop-blur-xs border border-[#F2F0E8]/15 p-3.5 space-y-1">
                <Compass className="w-4 h-4 text-[#DBC189]" aria-hidden="true" />
                <div className="font-semibold">Maps &amp; Weather</div>
                <p className="text-[11px] text-[#DDE3DC]/85 leading-snug">
                  3D routes &amp; live local conditions
                </p>
              </div>
              <div className="rounded-2xl bg-[#0D1611]/55 backdrop-blur-xs border border-[#F2F0E8]/15 p-3.5 space-y-1">
                <ShieldCheck className="w-4 h-4 text-[#A8C2AA]" aria-hidden="true" />
                <div className="font-semibold">Verify &amp; Sync</div>
                <p className="text-[11px] text-[#DDE3DC]/85 leading-snug">
                  Email verify links Google &amp; Apple sign-in
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Account Creation / Sign-In Card */}
        <section className="lg:col-span-6 flex items-center min-w-0">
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0D1611]/60 backdrop-blur-xs overflow-y-auto"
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
