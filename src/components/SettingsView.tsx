import { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Bell,
  Cake,
  Calendar,
  Camera,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MailCheck,
  Moon,
  Palette,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatUserProviderLabel, userHasPasswordProvider } from '../lib/firebase';
import { compressProfilePhotoFile } from '../lib/imageUpload';
import { PhonePermissionsReport } from '../lib/nativeBridge';
import { formatDateKey } from '../lib/seedData';
import {
  CalorieGoalMode,
  SavedAccountSummary,
  SyncStatusState,
  UserSettings,
  WellnessProfile,
} from '../types/telemetry';
import { AppleBrandMark, GoogleBrandMark } from './AuthModal';
import { GuidedSettingsHelp, inferHelpTopicFromMessage } from './GuidedSettingsHelp';
import { PhonePermissionsCard } from './PhonePermissionsCard';
import { SageLoadingMotion } from './SageLoadingMotion';
import { SyncDiagnosticsCard } from './SyncDiagnosticsCard';
import {
  ToolSpaceItem,
  ToolSpaceLauncherGrid,
  ToolSpaceShell,
} from './ToolSpaceGrid';

export type SettingsToolSpace =
  | 'profile'
  | 'affirmation'
  | 'goals'
  | 'security'
  | 'permissions';

const AVATAR_SWATCHES = [
  { hex: '#10B981', label: 'Emerald' },
  { hex: '#0EA5E9', label: 'Sky' },
  { hex: '#8B5CF6', label: 'Violet' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#F43F5E', label: 'Rose' },
  { hex: '#475569', label: 'Slate' },
];

interface SettingsViewProps {
  user: User | null;
  authReady: boolean;
  settings: UserSettings;
  wellnessProfile: WellnessProfile;
  syncStatus: SyncStatusState;
  savedAccounts: SavedAccountSummary[];
  notificationPermission: NotificationPermission | 'unsupported';
  onSaveProfileAndSettings: (
    next: UserSettings,
    displayName?: string,
    birthdayAge?: number
  ) => Promise<void>;
  onUpdateAccountEmail: (newEmail: string) => Promise<void>;
  hasPasswordProvider?: boolean;
  onSetOrUpdatePassword: (newPassword: string) => Promise<'linked' | 'updated'>;
  onDeleteAccount: () => Promise<void>;
  onOpenMeasurementHistory: () => void;
  onRequestLockScreenPermission: () => void;
  onOpenAuthModal: (mode: 'signin' | 'signup', prefillEmail?: string) => void;
  onAddGoogleAccount: () => void;
  onAddAppleAccount: () => void;
  onSwitchSavedAccount: (account: SavedAccountSummary) => void;
  onRemoveSavedAccount: (uid: string) => void;
  onSignOut: () => void;
  onManualSync: () => void;
  onResendVerification?: () => Promise<{ alreadyVerified?: boolean; sentTo?: string | null } | void>;
  onCheckVerificationAndSync?: () => Promise<void>;
  onRequestNotifications: () => void;
  onResetAllTelemetryToZero: () => void;
  phonePermissions?: PhonePermissionsReport | null;
  phonePermMessage?: string | null;
  phoneSyncBusy?: boolean;
  onPermitBackgroundSteps?: () => void;
  onPermitUsageAccess?: () => void;
  onSyncPhoneUsage?: () => void;
  onPermitLocation?: () => void;
  onOpenSystemAppSettings?: () => void;
  onReopenOnboarding?: () => void;
  ropeScrollEnabled?: boolean;
  onToggleRopeScroll?: (next: boolean) => void;
}

function computeAgeFromBirthday(birthday: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return null;
  const [y, m, d] = birthday.split('-').map(Number);
  const today = new Date();
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age -= 1;
  }
  if (age < 10 || age > 120) return null;
  return age;
}

function getBirthdayLabel(birthday: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return null;
  const [, m, d] = birthday.split('-').map(Number);
  const now = new Date();
  const next = new Date(now.getFullYear(), m - 1, d);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (next < startToday) {
    next.setFullYear(now.getFullYear() + 1);
  }
  const diffDays = Math.round(
    (next.getTime() - startToday.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return 'Birthday today!';
  if (diffDays === 1) return 'Birthday tomorrow';
  return `Birthday in ${diffDays} days`;
}

export function SettingsView({
  user,
  authReady,
  settings,
  wellnessProfile,
  syncStatus,
  savedAccounts,
  notificationPermission,
  onSaveProfileAndSettings,
  onUpdateAccountEmail,
  hasPasswordProvider,
  onSetOrUpdatePassword,
  onDeleteAccount,
  onOpenMeasurementHistory,
  onRequestLockScreenPermission,
  onOpenAuthModal,
  onAddGoogleAccount,
  onAddAppleAccount,
  onSwitchSavedAccount,
  onRemoveSavedAccount,
  onSignOut,
  onManualSync,
  onResendVerification,
  onCheckVerificationAndSync,
  onRequestNotifications,
  onResetAllTelemetryToZero,
  phonePermissions = null,
  phonePermMessage = null,
  phoneSyncBusy = false,
  onPermitBackgroundSteps,
  onPermitUsageAccess,
  onSyncPhoneUsage,
  onPermitLocation,
  onOpenSystemAppSettings,
  onReopenOnboarding,
  ropeScrollEnabled = false,
  onToggleRopeScroll,
}: SettingsViewProps) {
  // 1. Profile Name, Bio, Email & Phone
  const [accountName, setAccountName] = useState(user?.displayName ?? '');
  const [nickname, setNickname] = useState(settings.nickname ?? '');
  const [phoneNumber, setPhoneNumber] = useState(settings.phoneNumber ?? '');
  const [newEmailInput, setNewEmailInput] = useState(user?.email ?? '');
  const [emailUpdateStatus, setEmailUpdateStatus] = useState<string | null>(null);
  const [emailUpdateError, setEmailUpdateError] = useState<string | null>(null);
  const [updatingEmail, setUpdatingEmail] = useState(false);

  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [birthday, setBirthday] = useState(settings.birthday ?? '');
  const [bio, setBio] = useState(settings.bio ?? '');
  const [avatarColor, setAvatarColor] = useState(settings.avatarColor || '#10B981');
  const [avatarPhotoDataUrl, setAvatarPhotoDataUrl] = useState(
    settings.avatarPhotoDataUrl ?? ''
  );
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [socialInstagram, setSocialInstagram] = useState(settings.socialInstagram ?? '');
  const [socialX, setSocialX] = useState(settings.socialX ?? '');
  const [socialStrava, setSocialStrava] = useState(settings.socialStrava ?? '');
  const [socialWebsite, setSocialWebsite] = useState(settings.socialWebsite ?? '');

  // 2. Affirmation & Permissions
  const [dailyAffirmation, setDailyAffirmation] = useState(
    settings.dailyAffirmation ?? ''
  );

  // 3. Daily Goals & Device Preferences
  const [deviceName, setDeviceName] = useState(settings.deviceName);
  const [stepGoal, setStepGoal] = useState(String(settings.dailyStepGoal));
  const [waterGoal, setWaterGoal] = useState(String(settings.dailyWaterGoalMl ?? 2500));
  const [screenLimit, setScreenLimit] = useState(String(settings.dailyScreenLimitMin));
  const [dataCap, setDataCap] = useState(String(settings.dailyDataCapMb));
  const [calorieGoalMode, setCalorieGoalMode] = useState<CalorieGoalMode>(
    settings.calorieGoalMode ?? ''
  );
  const [sensorAutoSync, setSensorAutoSync] = useState(settings.sensorAutoSync);

  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // 4. Delete Account Confirmation
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleteTypedConfirm, setDeleteTypedConfirm] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // 5. Email Verification Feedback
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);
  const [verificationErr, setVerificationErr] = useState<string | null>(null);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [activeSpace, setActiveSpace] = useState<SettingsToolSpace | null>(null);

  useEffect(() => {
    setAccountName(user?.displayName ?? '');
    setNewEmailInput(user?.email ?? '');
  }, [user?.displayName, user?.email]);

  useEffect(() => {
    setNickname(settings.nickname ?? '');
    setPhoneNumber(settings.phoneNumber ?? '');
    setBirthday(settings.birthday ?? '');
    setBio(settings.bio ?? '');
    setAvatarColor(settings.avatarColor || '#10B981');
    setAvatarPhotoDataUrl(settings.avatarPhotoDataUrl ?? '');
    setSocialInstagram(settings.socialInstagram ?? '');
    setSocialX(settings.socialX ?? '');
    setSocialStrava(settings.socialStrava ?? '');
    setSocialWebsite(settings.socialWebsite ?? '');
    setDailyAffirmation(settings.dailyAffirmation ?? '');
    setDeviceName(settings.deviceName);
    setStepGoal(String(settings.dailyStepGoal));
    setWaterGoal(String(settings.dailyWaterGoalMl ?? 2500));
    setScreenLimit(String(settings.dailyScreenLimitMin));
    setDataCap(String(settings.dailyDataCapMb));
    setCalorieGoalMode(settings.calorieGoalMode ?? '');
    setSensorAutoSync(settings.sensorAutoSync);
  }, [settings]);

  const handleUploadProfilePhoto = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const compressed = await compressProfilePhotoFile(file);
      setAvatarPhotoDataUrl(compressed);
      await applyQuickSettingUpdate({ avatarPhotoDataUrl: compressed });
      setSaveMessage('Profile photo updated.');
      window.setTimeout(() => setSaveMessage(null), 2500);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Unable to upload profile photo.'
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const displayTitle =
    accountName.trim() ||
    nickname.trim() ||
    user?.email?.split('@')[0] ||
    'Terra Daily Member';

  const initials = useMemo(() => {
    const words = displayTitle.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return 'TD';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
  }, [displayTitle]);

  const computedAge = computeAgeFromBirthday(birthday);
  const birthdayCountdown = getBirthdayLabel(birthday);

  const submitAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    setSaveError(null);
    try {
      const todayKey = formatDateKey(new Date());
      const cleanAffirmation = dailyAffirmation.trim().slice(0, 200);
      const nextSettings: UserSettings = {
        ...settings,
        nickname: nickname.trim().slice(0, 40),
        phoneNumber: phoneNumber.trim().slice(0, 32),
        birthday: /^\d{4}-\d{2}-\d{2}$/.test(birthday) ? birthday : '',
        bio: bio.trim().slice(0, 200),
        avatarColor: avatarColor || '#10B981',
        avatarPhotoDataUrl,
        socialInstagram: socialInstagram.trim().slice(0, 80),
        socialX: socialX.trim().slice(0, 80),
        socialStrava: socialStrava.trim().slice(0, 80),
        socialWebsite: socialWebsite.trim().slice(0, 120),
        dailyAffirmation: cleanAffirmation,
        dailyAffirmationDateKey: cleanAffirmation
          ? todayKey
          : settings.dailyAffirmationDateKey,
        deviceName: deviceName.trim().slice(0, 64) || 'My Phone',
        dailyStepGoal: Math.min(100000, Math.max(1000, Number(stepGoal) || 10000)),
        dailyWaterGoalMl: Math.min(10000, Math.max(500, Number(waterGoal) || 2500)),
        dailyScreenLimitMin: Math.min(
          1440,
          Math.max(15, Number(screenLimit) || 270)
        ),
        dailyDataCapMb: Math.min(500000, Math.max(50, Number(dataCap) || 2048)),
        calorieGoalMode,
        sensorAutoSync,
      };
      await onSaveProfileAndSettings(
        nextSettings,
        accountName.trim().slice(0, 64),
        computedAge ?? undefined
      );
      setSaveMessage('Profile, phone number, affirmation, and goals saved.');
      window.setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to save profile settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const applyQuickSettingUpdate = async (patch: Partial<UserSettings>) => {
    setSaveError(null);
    try {
      await onSaveProfileAndSettings({
        ...settings,
        ...patch,
      });
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : 'Unable to update setting.'
      );
    }
  };

  const handleEmailUpdate = async () => {
    setEmailUpdateStatus(null);
    setEmailUpdateError(null);
    setUpdatingEmail(true);
    try {
      await onUpdateAccountEmail(newEmailInput);
      setEmailUpdateStatus(
        `Verification link sent to ${newEmailInput.trim()}. Click it in your inbox to finish changing your login email.`
      );
    } catch (err) {
      setEmailUpdateError(
        err instanceof Error ? err.message : 'Unable to send email update link.'
      );
    } finally {
      setUpdatingEmail(false);
    }
  };

  const handleDeleteAccountConfirm = async () => {
    setDeleteError(null);
    setDeletingAccount(true);
    try {
      await onDeleteAccount();
      setConfirmDeleteOpen(false);
      setDeleteTypedConfirm('');
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : 'Unable to delete account right now.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handlePasswordSave = async () => {
    setPasswordStatus(null);
    setPasswordError(null);
    if (newPasswordInput.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordError('Passwords do not match. Re-enter the same password in both fields.');
      return;
    }
    setSavingPassword(true);
    try {
      const outcome = await onSetOrUpdatePassword(newPasswordInput);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setPasswordStatus(
        outcome === 'linked'
          ? `Password created and linked! You can now sign in with Google/Apple OR manually using ${user?.email ?? 'your email'} + password on this exact same account.`
          : 'Account password updated successfully.'
      );
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Unable to save account password.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const hasPassword =
    typeof hasPasswordProvider === 'boolean'
      ? hasPasswordProvider
      : userHasPasswordProvider(user);

  const currentProviderLabel = formatUserProviderLabel(user);

  const syncStateLabel = !user
    ? 'Local Device Mode'
    : syncStatus.syncing
    ? 'Syncing Cloud...'
    : syncStatus.error
    ? 'Sync Attention Needed'
    : syncStatus.lastSyncedAt
    ? 'Cloud Synced'
    : 'Connected';

  const toolSpaces = useMemo<ToolSpaceItem<SettingsToolSpace>[]>(
    () => [
      {
        id: 'profile',
        title: 'Name, Bio & Profile',
        description:
          'Edit your display name, greeting nickname, birthday, photo, badge color, and social links.',
        artwork: 'settings_profile',
        statText: nickname.trim() ? `@${nickname.trim()}` : 'Profile',
        tone: 'emerald',
      },
      {
        id: 'affirmation',
        title: 'Daily Affirmation',
        description:
          'Set today’s affirmation and manage home widget and lock-screen display access.',
        artwork: 'settings_affirmation',
        statText: dailyAffirmation.trim() ? 'Set today' : 'Not set',
        tone: 'amber',
      },
      {
        id: 'goals',
        title: 'Daily Goals & Theme',
        description:
          'Adjust step, water, screen, and data targets, switch color mode, or sync cloud data.',
        artwork: 'settings_goals',
        statText: `${settings.dailyStepGoal.toLocaleString()} steps`,
        tone: 'sky',
      },
      {
        id: 'security',
        title: 'Security & Accounts',
        description:
          'Update login email or password, switch saved accounts, or manage account deletion.',
        artwork: 'settings_security',
        statText: user ? currentProviderLabel : 'Sign in',
        tone: 'rose',
      },
      {
        id: 'permissions',
        title: 'Permissions & Alerts',
        description:
          'Manage pocket step counting, screen time sync, GPS location, and alert permissions.',
        artwork: 'settings_permissions',
        statText:
          notificationPermission === 'granted' ? 'Alerts on' : 'Check access',
        tone: 'indigo',
      },
    ],
    [
      nickname,
      dailyAffirmation,
      settings.dailyStepGoal,
      user,
      currentProviderLabel,
      notificationPermission,
    ]
  );

  const activeSpaceMeta =
    toolSpaces.find((space) => space.id === activeSpace) ?? null;

  const saveFooter = (label: string) => (
    <div className="space-y-3">
      {saveError && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <span>{saveError}</span>
          <button
            type="submit"
            className="min-h-[32px] px-3 py-1 rounded-md border border-rose-500/40 font-semibold shrink-0"
          >
            Retry Save
          </button>
        </div>
      )}

      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="text-xs text-emerald-600 dark:text-emerald-400">
          {saveMessage ??
            (wellnessProfile.age > 0
              ? `Current fitness profile age: ${wellnessProfile.age} yrs`
              : '')}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[42px] px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors self-start sm:self-auto"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{saving ? 'Saving...' : label}</span>
        </button>
      </div>
    </div>
  );

  const profileHeroCard = (
    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-gradient-to-br from-emerald-500/8 via-slate-50/70 to-sky-500/8 dark:from-emerald-500/10 dark:via-slate-900/70 dark:to-sky-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
      {avatarPhotoDataUrl ? (
        <img
          src={avatarPhotoDataUrl}
          alt={displayTitle}
          referrerPolicy="no-referrer"
          className="w-16 h-16 rounded-2xl object-cover shadow-md ring-2 ring-emerald-500/50 shrink-0"
        />
      ) : (
        <div
          style={{ backgroundColor: avatarColor }}
          className="w-16 h-16 rounded-2xl flex items-center justify-center text-white font-display font-bold text-xl shadow-md shrink-0"
        >
          {initials}
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50 truncate">
            {displayTitle}
          </h3>
          {nickname.trim() && (
            <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
              @{nickname.trim()}
            </span>
          )}
          {user && (
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{currentProviderLabel}</span>
            </span>
          )}
        </div>
        {bio.trim() ? (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {bio.trim()}
          </p>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Personalize your profile, goals, security, and device permissions below.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
          {user?.email && <span>{user.email}</span>}
          {phoneNumber.trim() && (
            <span className="flex items-center gap-1">
              <Phone className="w-3 h-3" />
              <span>{phoneNumber.trim()}</span>
            </span>
          )}
          {birthdayCountdown && (
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
              <Cake className="w-3.5 h-3.5" />
              <span>
                {birthdayCountdown}
                {computedAge ? ` (${computedAge} yrs)` : ''}
              </span>
            </span>
          )}
          {socialInstagram.trim() && <span>IG: {socialInstagram.trim()}</span>}
          {socialX.trim() && <span>X: {socialX.trim()}</span>}
          {socialStrava.trim() && <span>Strava: {socialStrava.trim()}</span>}
          {socialWebsite.trim() && (
            <span className="flex items-center gap-1">
              <Globe className="w-3 h-3" />
              <span>{socialWebsite.trim()}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            disabled={photoBusy}
            onClick={() => photoInputRef.current?.click()}
            className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>
              {photoBusy
                ? 'Uploading...'
                : avatarPhotoDataUrl
                ? 'Change Profile Photo'
                : 'Upload Profile Photo'}
            </span>
          </button>
          {avatarPhotoDataUrl && (
            <button
              type="button"
              onClick={() => {
                setAvatarPhotoDataUrl('');
                void applyQuickSettingUpdate({ avatarPhotoDataUrl: '' });
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Remove Photo
            </button>
          )}
          {onReopenOnboarding && (
            <button
              type="button"
              onClick={onReopenOnboarding}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200 text-xs font-semibold hover:bg-amber-500/15 transition-colors"
            >
              Edit Onboarding Setup
            </button>
          )}
        </div>
        {photoError && (
          <p className="text-[11px] text-rose-600 dark:text-rose-400">
            {photoError}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <input
        ref={photoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => void handleUploadProfilePhoto(e)}
        className="hidden"
      />

      {!activeSpaceMeta ? (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
                <Settings className="w-6 h-6 text-emerald-500 shrink-0" />
                <span>Account &amp; Profile Settings</span>
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {syncStateLabel} · {settings.dailyStepGoal.toLocaleString()} daily steps ·{' '}
                {settings.theme === 'dark' ? 'Dark' : 'Light'} theme
              </p>
            </div>
            {user && (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            )}
          </div>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-4 sm:p-5">
            {profileHeroCard}
          </section>

          <SyncDiagnosticsCard hasActiveError={Boolean(syncStatus.error)} />

          {onToggleRopeScroll && (
            <section
              aria-label="Cursor guide preference"
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md px-4 py-3.5 sm:px-5 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-[#FDFAF3] dark:bg-[#132018] flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src="/assets/rope_scroll_climber.png"
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-9 w-auto object-contain"
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Allow cursor guide
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={ropeScrollEnabled}
                aria-label="Allow cursor guide"
                onClick={() => onToggleRopeScroll(!ropeScrollEnabled)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  ropeScrollEnabled
                    ? 'border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500'
                    : 'border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-800'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                    ropeScrollEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </section>
          )}

          <ToolSpaceLauncherGrid
            heading="Settings & Account Spaces"
            subheading="Choose a category below to edit your profile, daily affirmation, goals, security, or permissions."
            items={toolSpaces}
            onSelect={(id) => setActiveSpace(id)}
          />
        </>
      ) : (
        <ToolSpaceShell
          activeTool={activeSpaceMeta}
          items={toolSpaces}
          parentTab="settings"
          onSelectTool={(id) => setActiveSpace(id)}
          onBack={() => setActiveSpace(null)}
          backLabel="Back to Settings Summary"
        >
          {activeSpaceMeta.id === 'profile' && (
            <form onSubmit={(e) => void submitAllSettings(e)}>
              {/* SECTION 1 (FIRST): NAME, BIO, CONTACT EMAIL/PHONE & PROFILE */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                    1. Name, Bio &amp; Contact Profile
                  </h2>
                  {user && (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{currentProviderLabel}</span>
                    </span>
                  )}
                </div>

                {profileHeroCard}


          {/* Avatar Color Swatches */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-emerald-500" />
              <span>Profile Badge Accent Color</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {AVATAR_SWATCHES.map((swatch) => {
                const selected = avatarColor.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    onClick={() => setAvatarColor(swatch.hex)}
                    aria-label={`Select ${swatch.label} badge color`}
                    className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-emerald-500 dark:ring-offset-[#0D1F15] scale-105'
                        : 'hover:scale-105 opacity-85'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {selected && (
                      <CheckCircle2 className="w-4 h-4 text-white drop-shadow-xs" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Name, Nickname, Birthday, Device Name, Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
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

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Nickname (Homescreen Greeting)
              </span>
              <input
                type="text"
                maxLength={40}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="e.g. Alfred, Champ"
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Phone Number (Optional Contact)
              </span>
              <input
                type="tel"
                maxLength={32}
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g. +1 555 234 5678"
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Birthday {computedAge ? `(Syncs age ${computedAge} to BMI)` : ''}
              </span>
              <input
                type="date"
                value={birthday}
                onChange={(e) => setBirthday(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Device Label
              </span>
              <input
                type="text"
                maxLength={64}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="e.g. iPhone 16 Pro"
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Profile Bio ({bio.length}/200)
            </span>
            <textarea
              rows={2}
              maxLength={200}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Morning runner, mindful screen limits, building steady daily habits..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </label>

          {/* Social Links */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Socials &amp; Links
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Instagram
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={socialInstagram}
                  onChange={(e) => setSocialInstagram(e.target.value)}
                  placeholder="@yourhandle"
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  X (Twitter)
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={socialX}
                  onChange={(e) => setSocialX(e.target.value)}
                  placeholder="@yourhandle"
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Strava Athlete
                </span>
                <input
                  type="text"
                  maxLength={80}
                  value={socialStrava}
                  onChange={(e) => setSocialStrava(e.target.value)}
                  placeholder="strava.com/athletes/..."
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Website / Portfolio
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={socialWebsite}
                  onChange={(e) => setSocialWebsite(e.target.value)}
                  placeholder="https://yoursite.com"
                  className="w-full min-h-[40px] px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </label>
            </div>
          </div>

          {saveFooter('Save Profile')}
        </section>
            </form>
          )}

          {activeSpaceMeta.id === 'affirmation' && (
            <form onSubmit={(e) => void submitAllSettings(e)}>
              {/* SECTION 2: DAILY WORDS OF AFFIRMATION & PERMISSIONS */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-500" />
              <span>2. Daily Words of Affirmation &amp; Display Access</span>
            </h2>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Today&apos;s Words of Affirmation ({dailyAffirmation.length}/200)
            </span>
            <input
              type="text"
              maxLength={200}
              value={dailyAffirmation}
              onChange={(e) => setDailyAffirmation(e.target.value)}
              placeholder="e.g. I move with energy, hydrate consistently, and protect my peace."
              className="w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Home Page Widget Display
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {settings.affirmationWidgetAllowed ? 'Permitted' : 'Access off'}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void applyQuickSettingUpdate({
                    affirmationWidgetAllowed: !settings.affirmationWidgetAllowed,
                  })
                }
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  settings.affirmationWidgetAllowed
                    ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                {settings.affirmationWidgetAllowed ? 'Enabled ✓' : 'Grant Access'}
              </button>
            </div>

            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Phone Lock-Screen Access
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Notifications: {notificationPermission}
                </div>
              </div>
              <button
                type="button"
                onClick={onRequestLockScreenPermission}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                  settings.lockScreenAffirmationAllowed &&
                  notificationPermission === 'granted'
                    ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                }`}
              >
                {settings.lockScreenAffirmationAllowed &&
                notificationPermission === 'granted'
                  ? 'Allowed ✓'
                  : 'Turn On'}
              </button>
            </div>
          </div>

          {notificationPermission === 'denied' && (
            <GuidedSettingsHelp
              topic="notifications"
              compact
              onActionClick={onRequestNotifications}
              actionLabel="Retry Alerts"
            />
          )}

          {saveFooter('Save Affirmation')}
        </section>
            </form>
          )}

          {activeSpaceMeta.id === 'goals' && (
            <form onSubmit={(e) => void submitAllSettings(e)}>
              {/* SECTION 3: DAILY WELLNESS GOALS, PREFERENCES, HISTORY & CLOUD SYNC */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              3. Daily Goals, Preferences &amp; Cloud Status
            </h2>
            <button
              type="button"
              onClick={onOpenMeasurementHistory}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5 transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>View 12-Month Measurement History →</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Step Goal
              </span>
              <input
                type="number"
                min={1000}
                max={100000}
                value={stepGoal}
                onChange={(e) => setStepGoal(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Water Goal (ml)
              </span>
              <input
                type="number"
                min={500}
                max={10000}
                step={50}
                value={waterGoal}
                onChange={(e) => setWaterGoal(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Screen Limit (min)
              </span>
              <input
                type="number"
                min={15}
                max={1440}
                value={screenLimit}
                onChange={(e) => setScreenLimit(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Mobile Data Cap (MB)
              </span>
              <input
                type="number"
                min={50}
                max={500000}
                value={dataCap}
                onChange={(e) => setDataCap(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Daily Calorie Focus
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Daily calorie focus">
              {(
                [
                  { id: 'maintain', label: 'Maintain Balance' },
                  { id: 'reduce', label: 'Reduce Net Surplus' },
                  { id: 'increase', label: 'Increase Net Surplus' },
                ] as const
              ).map((opt) => {
                const active = calorieGoalMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setCalorieGoalMode(opt.id)}
                    className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-emerald-600 bg-emerald-600/12 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-emerald-500/50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Color Theme
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Dark or light interface
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  void applyQuickSettingUpdate({
                    theme: settings.theme === 'dark' ? 'light' : 'dark',
                  })
                }
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
              >
                {settings.theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-amber-400" />
                    <span>Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-sky-500" />
                    <span>Dark Mode</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-emerald-500" />
                  <span>{syncStateLabel}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {syncStatus.lastSyncedAt ? `Synced ${syncStatus.lastSyncedAt}` : 'Not synced yet'}
                </div>
              </div>
              {user && (
                <button
                  type="button"
                  onClick={onManualSync}
                  disabled={syncStatus.syncing}
                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  {syncStatus.syncing ? (
                    <SageLoadingMotion variant="compact" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{syncStatus.syncing ? 'Syncing' : 'Sync'}</span>
                </button>
              )}
            </div>
            {syncStatus.syncing && (
              <SageLoadingMotion
                variant="inline"
                message="Please wait, Sage is syncing your Terra Daily space..."
              />
            )}

            {onToggleRopeScroll && (
              <div className="sm:col-span-2 flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-[#FDFAF3] dark:bg-[#132018] flex items-center justify-center shrink-0 overflow-hidden">
                    <img
                      src="/assets/rope_scroll_climber.png"
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-7 w-auto object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Allow cursor guide
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={ropeScrollEnabled}
                  aria-label="Allow cursor guide"
                  onClick={() => onToggleRopeScroll(!ropeScrollEnabled)}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    ropeScrollEnabled
                      ? 'border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500'
                      : 'border-slate-300 bg-slate-200 dark:border-slate-600 dark:bg-slate-800'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                      ropeScrollEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>

          {user && !user.emailVerified && (
            <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 space-y-2.5 leading-relaxed">
              <div className="font-semibold flex items-center gap-1.5">
                <MailCheck className="w-4 h-4 shrink-0" />
                <span>Verify your email to unlock Firestore Cloud Sync</span>
              </div>
              <p>
                Check Inbox, Spam &amp; Promotions ({user.email}) for the link from{' '}
                <span className="font-mono text-[11px]">firebaseapp.com</span>, click it, then tap below.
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
                    if (onCheckVerificationAndSync) {
                      void onCheckVerificationAndSync();
                    } else {
                      onManualSync();
                    }
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors"
                >
                  I Verified · Sync Now
                </button>
                {onResendVerification && (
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
                            setVerificationMsg('Email confirmed! Syncing your workspace...');
                            if (onCheckVerificationAndSync) {
                              void onCheckVerificationAndSync();
                            } else {
                              onManualSync();
                            }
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
                    {resendingVerification ? 'Sending...' : 'Resend Verification Email'}
                  </button>
                )}
              </div>
              <GuidedSettingsHelp topic="cloud_verify" compact />
            </div>
          )}

          {syncStatus.error && (
            <div className="space-y-2">
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{syncStatus.error}</span>
                </div>
                <button
                  type="button"
                  onClick={onManualSync}
                  className="min-h-[32px] px-3 py-1 rounded-md border border-rose-500/40 font-semibold shrink-0"
                >
                  Retry Sync
                </button>
              </div>
              {(user?.emailVerified ||
                inferHelpTopicFromMessage(syncStatus.error, {
                  isEmailVerified: Boolean(user?.emailVerified),
                }) !== 'cloud_verify') && (
                <GuidedSettingsHelp
                  topic={
                    inferHelpTopicFromMessage(syncStatus.error, {
                      isEmailVerified: Boolean(user?.emailVerified),
                    }) ??
                    (user?.emailVerified ? 'cloud_sync_permission' : 'cloud_verify')
                  }
                  compact
                  onActionClick={
                    user?.emailVerified || !onCheckVerificationAndSync
                      ? onManualSync
                      : () => void onCheckVerificationAndSync()
                  }
                  actionLabel={user?.emailVerified ? 'Retry Sync' : 'Refresh & Sync'}
                />
              )}
            </div>
          )}

          <SyncDiagnosticsCard
            defaultOpen={Boolean(syncStatus.error)}
            hasActiveError={Boolean(syncStatus.error)}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={sensorAutoSync}
                onChange={(e) => setSensorAutoSync(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Automatically push live sensor and usage updates to cloud storage
              </span>
            </label>

            {notificationPermission !== 'granted' && (
              <button
                type="button"
                onClick={onRequestNotifications}
                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
              >
                <Bell className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  {notificationPermission === 'denied' ? 'Retry Alerts' : 'Enable Alerts'}
                </span>
              </button>
            )}
          </div>

          {saveError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
              <span>{saveError}</span>
              <button
                type="submit"
                className="min-h-[32px] px-3 py-1 rounded-md border border-rose-500/40 font-semibold shrink-0"
              >
                Retry Save
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="text-xs text-emerald-600 dark:text-emerald-400">
              {saveMessage ??
                (wellnessProfile.age > 0
                  ? `Current fitness profile age: ${wellnessProfile.age} yrs`
                  : '')}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors self-start sm:self-auto"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Profile & Settings'}</span>
            </button>
          </div>

          {/* Local Metrics Reset */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            {!confirmResetOpen ? (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="min-h-[38px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset All Telemetry Metrics to 0</span>
              </button>
            ) : (
              <div className="p-3 rounded-lg border border-amber-500/35 bg-amber-500/10 space-y-2.5 text-xs">
                <div className="font-semibold text-amber-800 dark:text-amber-200">
                  Clear all steps, app usage, calories &amp; heart rate to 0?
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetAllTelemetryToZero();
                      setConfirmResetOpen(false);
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold transition-colors"
                  >
                    Yes, Reset to 0
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="min-h-[34px] px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </form>
          )}

          {activeSpaceMeta.id === 'permissions' && (
            <div className="space-y-5">
              {/* PHONE OS INTEGRATION & PERMISSIONS */}
              {onPermitUsageAccess &&
                onSyncPhoneUsage &&
                onPermitBackgroundSteps &&
                onPermitLocation ? (
                <PhonePermissionsCard
                  compact
                  permissions={phonePermissions}
                  statusMessage={phonePermMessage}
                  syncBusy={phoneSyncBusy}
                  onPermitBackgroundSteps={onPermitBackgroundSteps}
                  onPermitUsageAccess={onPermitUsageAccess}
                  onSyncPhoneUsage={onSyncPhoneUsage}
                  onPermitNotifications={onRequestNotifications}
                  onPermitLocation={onPermitLocation}
                  onOpenSystemAppSettings={onOpenSystemAppSettings}
                />
              ) : (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                        Notifications &amp; Device Alerts
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Current alert permission: {notificationPermission}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onRequestNotifications}
                      className="min-h-[38px] px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                    >
                      {notificationPermission === 'granted' ? 'Alerts On ✓' : 'Enable Alerts'}
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {activeSpaceMeta.id === 'security' && (
            <div className="space-y-6">
              {user && (
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 pb-3 border-b border-slate-100 dark:border-slate-800">
                    Email &amp; Password Security
                  </h2>

                  {/* Update Sign-In Email */}
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-sky-500" />
                      <span>Update Account Email Address</span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="email"
                        value={newEmailInput}
                        onChange={(e) => setNewEmailInput(e.target.value)}
                        placeholder="new-email@example.com"
                        aria-label="New account email address"
                        className="flex-1 min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        disabled={updatingEmail || !newEmailInput.trim() || newEmailInput.trim() === (user.email ?? '')}
                        onClick={() => void handleEmailUpdate()}
                        className="min-h-[40px] px-4 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-500/20 disabled:opacity-50 text-sky-700 dark:text-sky-300 text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        {updatingEmail ? 'Sending Verification...' : 'Change Email'}
                      </button>
                    </div>
                    {emailUpdateStatus && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">
                        {emailUpdateStatus}
                      </p>
                    )}
                    {emailUpdateError && (
                      <div className="space-y-2">
                        <p className="text-xs text-rose-600 dark:text-rose-400">{emailUpdateError}</p>
                        {inferHelpTopicFromMessage(emailUpdateError) === 'recent_login' && (
                          <GuidedSettingsHelp topic="recent_login" defaultOpen compact />
                        )}
                      </div>
                    )}
                  </div>

                  {/* Create / Update Password for Manual Email Sign-In */}
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
                        <span>
                          {hasPassword
                            ? 'Update Account Password'
                            : 'Create Password for Manual Email Sign-In'}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {hasPassword ? 'Password active' : 'No password set yet'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {hasPassword
                        ? `Update the password used to sign in manually with ${user.email ?? 'your email'}.`
                        : `You opened this account with ${currentProviderLabel}. Set a password here so you can also sign in manually with ${user.email ?? 'your email'} + password on this same account.`}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="relative">
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={newPasswordInput}
                          onChange={(e) => setNewPasswordInput(e.target.value)}
                          placeholder="New password (min 6 chars)"
                          aria-label="New account password"
                          className="w-full min-h-[40px] pl-3 pr-9 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        >
                          {showNewPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder="Confirm password"
                        aria-label="Confirm new account password"
                        className="w-full min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={savingPassword || !newPasswordInput || !confirmPasswordInput}
                        onClick={() => void handlePasswordSave()}
                        className="min-h-[38px] px-4 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        {savingPassword
                          ? 'Saving Password...'
                          : hasPassword
                          ? 'Update Password'
                          : 'Create Password'}
                      </button>
                      {passwordStatus && (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400">
                          {passwordStatus}
                        </p>
                      )}
                    </div>
                    {passwordError && (
                      <div className="space-y-2">
                        <p className="text-xs text-rose-600 dark:text-rose-400">{passwordError}</p>
                        {(() => {
                          const topic = inferHelpTopicFromMessage(passwordError);
                          return topic ? <GuidedSettingsHelp topic={topic} defaultOpen compact /> : null;
                        })()}
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* SECTION 4: DELETE ACCOUNT SPACE */}
              {user && (
        <section className="rounded-xl border border-rose-500/30 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <h2 className="font-display text-base font-semibold">
              4. Delete Account &amp; Cloud Data
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Permanently remove your Terra Daily cloud profile, synced history, goals, friend index, and login account ({user.email ?? user.uid}). This cannot be undone.
          </p>

          {!confirmDeleteOpen ? (
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              className="min-h-[38px] px-4 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Account</span>
            </button>
          ) : (
            <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/8 space-y-3 text-xs">
              <div className="font-semibold text-rose-800 dark:text-rose-200">
                Type DELETE to permanently remove your account and all cloud records:
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={deleteTypedConfirm}
                  onChange={(e) => setDeleteTypedConfirm(e.target.value)}
                  placeholder="Type DELETE"
                  aria-label="Type DELETE to confirm account deletion"
                  className="sm:w-56 min-h-[38px] px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={deletingAccount || deleteTypedConfirm.trim().toUpperCase() !== 'DELETE'}
                  onClick={() => void handleDeleteAccountConfirm()}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold transition-colors"
                >
                  {deletingAccount ? 'Deleting Account...' : 'Permanently Delete Account'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteOpen(false);
                    setDeleteTypedConfirm('');
                    setDeleteError(null);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
              {deleteError && (
                <div className="space-y-2 pt-1">
                  <p className="text-rose-700 dark:text-rose-300">{deleteError}</p>
                  {inferHelpTopicFromMessage(deleteError) === 'recent_login' && (
                    <GuidedSettingsHelp topic="recent_login" defaultOpen compact />
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* SECTION 5 (STRICTLY LAST): ADD ANOTHER ACCOUNT, SWITCH ACCOUNTS & LOG OUT */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-500" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              5. Add &amp; Switch Accounts
            </h2>
          </div>
          {!authReady && (
            <SageLoadingMotion
              variant="inline"
              message="Please wait, checking session..."
            />
          )}
        </div>

        {/* Add Another Account */}
        <div className="space-y-3">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
            <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
            <span>{user ? 'Add Another Account' : 'Sign In / Add Account'}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={onAddGoogleAccount}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <GoogleBrandMark className="w-4 h-4" />
              <span>Sign In with Google</span>
            </button>
            <button
              type="button"
              onClick={onAddAppleAccount}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-900 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <AppleBrandMark className="w-4 h-4" />
              <span>Sign In with Apple ID</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAuthModal(user ? 'signup' : 'signin')}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{user ? 'Another Email Account' : 'Email Sign In / Join'}</span>
            </button>
          </div>
        </div>

        {/* Saved Accounts Quick Switcher */}
        {savedAccounts.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Saved Accounts on This Device
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {savedAccounts.map((acc) => {
                const isCurrent = user?.uid === acc.uid;
                return (
                  <div
                    key={acc.uid}
                    className={`p-2.5 rounded-lg border flex items-center justify-between gap-2.5 ${
                      isCurrent
                        ? 'border-emerald-500/40 bg-emerald-500/8'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        style={{ backgroundColor: acc.avatarColor || '#10B981' }}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                      >
                        {(acc.nickname || acc.displayName || acc.email || 'U')
                          .slice(0, 2)
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                          <span className="truncate">
                            {acc.nickname || acc.displayName || acc.email}
                          </span>
                          {isCurrent && (
                            <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {acc.email || acc.providerId}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => onSwitchSavedAccount(acc)}
                          className="min-h-[32px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-800 dark:text-slate-200 transition-colors"
                        >
                          Switch
                        </button>
                      )}
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => onRemoveSavedAccount(acc.uid)}
                          aria-label={`Remove ${acc.email || acc.displayName}`}
                          className="min-h-[32px] min-w-[32px] rounded-md flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
            </div>
          )}
        </ToolSpaceShell>
      )}
    </div>
  );
}
