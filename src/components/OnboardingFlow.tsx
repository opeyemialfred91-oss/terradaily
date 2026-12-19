import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  Cake,
  Camera,
  Check,
  ChevronDown,
  CloudSun,
  Compass,
  Flame,
  Footprints,
  HeartPulse,
  Leaf,
  MapPin,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sprout,
  Sun,
  Trash2,
  Trees,
  User,
  Volume2,
} from 'lucide-react';
import setupBgImg from '../assets/images/onboarding_bg_setup_1797415359672.jpg';
import permissionsBgImg from '../assets/images/onboarding_bg_permissions_1797415360404.jpg';
import welcomeBgImg from '../assets/images/onboarding_bg_welcome_1797415362406.jpg';
import { compressProfilePhotoFile } from '../lib/imageUpload';
import { PhonePermissionsReport } from '../lib/nativeBridge';
import {
  OnboardingGoalId,
  UserSettings,
  WellnessProfile,
} from '../types/telemetry';

interface OnboardingFlowProps {
  open: boolean;
  settings: UserSettings;
  wellnessProfile: WellnessProfile;
  phonePermissions: PhonePermissionsReport | null;
  gpsActive?: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onPermitBackgroundSteps: () => void;
  onPermitLocation: () => void;
  onPermitNotifications: () => void;
  onPermitUsageAccess: () => void;
  onToggleWidgetAffirmation: (allowed: boolean) => void;
  onToggleLockScreenAffirmation: (allowed: boolean) => void;
  onCompleteOnboarding: (payload: {
    onboardingGoals: string[];
    birthday: string;
    sex: 'male' | 'female' | 'non-binary';
    nickname: string;
    avatarPhotoDataUrl: string;
  }) => void;
  onSkipOnboarding: () => void;
  requireCompletion?: boolean;
  needsEmailVerification?: boolean;
}

const GOAL_OPTIONS: {
  id: OnboardingGoalId;
  title: string;
  subtitle: string;
  accentBg: string;
  accentText: string;
  icon: typeof Flame;
}[] = [
  {
    id: 'calories',
    title: 'Update on your real time calorie intake and usage',
    subtitle: 'Track meals, hydration balance, and daily calorie burn',
    accentBg: 'bg-amber-500/15 border-amber-500/40',
    accentText: 'text-amber-600 dark:text-amber-300',
    icon: Flame,
  },
  {
    id: 'checkup',
    title: 'Your regular medical check up',
    subtitle: 'Heart rate pulse, BMI/WHR measurements & Sage checkups',
    accentBg: 'bg-rose-500/15 border-rose-500/35',
    accentText: 'text-rose-600 dark:text-rose-300',
    icon: HeartPulse,
  },
  {
    id: 'maps',
    title: 'Map and road guidance',
    subtitle: '3D World Maps with Lamy live turn-by-turn navigation',
    accentBg: 'bg-emerald-500/15 border-emerald-500/40',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    icon: Compass,
  },
  {
    id: 'weather',
    title: 'Monitor the weather',
    subtitle: 'Live local conditions, rain alerts & outdoor gear picks',
    accentBg: 'bg-sky-500/15 border-sky-500/35',
    accentText: 'text-sky-600 dark:text-sky-300',
    icon: CloudSun,
  },
  {
    id: 'steps',
    title: 'Daily steps & fitness activity',
    subtitle: 'Adaptive stride pedometer, walking pace & weekly trends',
    accentBg: 'bg-emerald-600/15 border-emerald-600/40',
    accentText: 'text-emerald-700 dark:text-emerald-300',
    icon: Footprints,
  },
  {
    id: 'apps',
    title: 'Balance phone screen time & mobile data',
    subtitle: '24h app limits, eye-rest reminders & data caps',
    accentBg: 'bg-amber-500/15 border-amber-500/35',
    accentText: 'text-amber-700 dark:text-amber-300',
    icon: Smartphone,
  },
];

function calcAge(birthday: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return null;
  const [y, m, d] = birthday.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  const mDiff = now.getMonth() + 1 - m;
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < d)) {
    age -= 1;
  }
  return age >= 10 && age <= 120 ? age : null;
}

function OnboardingNatureStage({ step }: { step: number }) {
  const stepMeta: Record<
    number,
    { label: string; tagline: string }
  > = {
    1: {
      label: 'Plant Your Daily Goals',
      tagline: 'Every choice grows onto your Terra Daily billboard',
    },
    2: {
      label: 'Personalize Your Roots',
      tagline: 'Make Terra Daily unmistakably yours',
    },
    3: {
      label: 'Connect Nature & GPS',
      tagline: 'Set location & sensors once for seamless guidance',
    },
    4: {
      label: 'Ready to Flourish',
      tagline: 'Live healthy · Live better · Live longer',
    },
  };
  const info = stepMeta[step] ?? stepMeta[1];

  return (
    <div className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-r from-[#0F3D22]/95 via-[#14532D]/95 to-[#1D6B3C]/95 px-4 py-3.5 text-white shadow-sm backdrop-blur-xs">
      <svg
        aria-hidden="true"
        viewBox="0 0 360 80"
        fill="none"
        className="pointer-events-none select-none absolute inset-0 w-full h-full opacity-35"
      >
        <path
          d="M -10 70 Q 90 12, 185 52 T 375 24"
          stroke="#DFBC68"
          strokeWidth="1.2"
          strokeDasharray="4 4"
        />
        <circle cx="315" cy="18" r="24" stroke="#EAB308" strokeOpacity="0.45" strokeWidth="1" />
        <circle cx="315" cy="18" r="14" stroke="#EAB308" strokeOpacity="0.65" strokeWidth="1" />
      </svg>

      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-12 h-12 rounded-2xl bg-[#071A0E]/85 border border-amber-300/55 flex items-center justify-center shrink-0 shadow-inner">
            {step === 1 && (
              <>
                <Sprout className="w-6 h-6 text-emerald-300 animate-leaf-sway" />
                <Sun className="w-3.5 h-3.5 text-amber-300 absolute -top-1.5 -right-1.5 animate-sun-breath" />
              </>
            )}
            {step === 2 && (
              <>
                <Trees className="w-6 h-6 text-emerald-300 animate-nature-float" />
                <Sparkles className="w-3.5 h-3.5 text-amber-300 absolute -top-1.5 -right-1.5 animate-fun-sparkle" />
              </>
            )}
            {step === 3 && (
              <>
                <Compass className="w-6 h-6 text-amber-300 animate-nature-float" />
                <Leaf className="w-3.5 h-3.5 text-emerald-300 absolute -top-1.5 -right-1.5 animate-leaf-sway" />
              </>
            )}
            {step === 4 && (
              <>
                <Sun className="w-6 h-6 text-amber-300 animate-sun-breath" />
                <Sprout className="w-3.5 h-3.5 text-emerald-300 absolute -bottom-1 -right-1 animate-leaf-sway" />
              </>
            )}
          </div>

          <div className="min-w-0">
            <div className="text-sm sm:text-base font-display font-bold tracking-tight text-amber-200 truncate">
              {info.label}
            </div>
            <div className="text-[11px] sm:text-xs text-emerald-100/90 truncate">
              {info.tagline}
            </div>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="hidden sm:flex items-center gap-2 shrink-0"
        >
          <span className="w-8 h-8 rounded-xl bg-white/10 border border-amber-300/35 flex items-center justify-center animate-nature-float">
            {step === 1 ? (
              <Flame className="w-4 h-4 text-amber-300" />
            ) : step === 2 ? (
              <Cake className="w-4 h-4 text-amber-300" />
            ) : step === 3 ? (
              <MapPin className="w-4 h-4 text-sky-300" />
            ) : (
              <HeartPulse className="w-4 h-4 text-rose-300" />
            )}
          </span>
          <span className="w-8 h-8 rounded-xl bg-white/10 border border-emerald-300/35 flex items-center justify-center animate-leaf-sway">
            {step === 1 ? (
              <CloudSun className="w-4 h-4 text-sky-300" />
            ) : step === 2 ? (
              <Volume2 className="w-4 h-4 text-emerald-300" />
            ) : step === 3 ? (
              <CloudSun className="w-4 h-4 text-amber-300" />
            ) : (
              <Compass className="w-4 h-4 text-emerald-300" />
            )}
          </span>
          <span className="w-8 h-8 rounded-xl bg-white/10 border border-amber-200/30 flex items-center justify-center animate-fun-sparkle">
            <Sparkles className="w-4 h-4 text-amber-200" />
          </span>
        </div>
      </div>
    </div>
  );
}

function OnboardingStepBackdrop({ step }: { step: number }) {
  const stepScene =
    step === 1
      ? {
          src: '/assets/aistudio/Terra_Daily_124c8731.png',
          isLogo: true,
        }
      : step === 2
      ? {
          src: setupBgImg,
          isLogo: false,
        }
      : step === 3
      ? {
          src: permissionsBgImg,
          isLogo: false,
        }
      : {
          src: welcomeBgImg,
          isLogo: false,
        };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-hidden"
    >
      <img
        key={step}
        src={stepScene.src}
        alt=""
        referrerPolicy="no-referrer"
        className={`w-full h-full transition-opacity duration-500 ${
          stepScene.isLogo
            ? 'object-contain p-8 sm:p-14 opacity-[0.14] dark:opacity-[0.16] mix-blend-multiply dark:mix-blend-screen'
            : 'object-cover object-center opacity-[0.24] dark:opacity-[0.28] saturate-90'
        }`}
      />
      <div
        className={`absolute inset-0 ${
          stepScene.isLogo
            ? 'bg-gradient-to-b from-[#FAF8F3]/70 via-[#FAF8F3]/45 to-[#FAF8F3]/80 dark:from-[#0B1C13]/75 dark:via-[#0B1C13]/55 dark:to-[#08160E]/82'
            : 'bg-gradient-to-b from-[#FAF8F3]/78 via-[#FAF8F3]/68 to-[#FAF8F3]/86 dark:from-[#0B1C13]/72 dark:via-[#0B1C13]/64 dark:to-[#08160E]/84'
        }`}
      />
    </div>
  );
}

export function OnboardingFlow({
  open,
  settings,
  wellnessProfile,
  phonePermissions,
  gpsActive = false,
  notificationPermission,
  onPermitBackgroundSteps,
  onPermitLocation,
  onPermitNotifications,
  onPermitUsageAccess,
  onToggleWidgetAffirmation,
  onToggleLockScreenAffirmation,
  onCompleteOnboarding,
  onSkipOnboarding,
  requireCompletion = false,
  needsEmailVerification = false,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<number>(1);
  const [selectedGoals, setSelectedGoals] = useState<string[]>(
    settings.onboardingGoals ?? []
  );
  const [lastTappedGoal, setLastTappedGoal] = useState<string | null>(null);
  const [birthday, setBirthday] = useState(settings.birthday ?? '');
  const [sex, setSex] = useState<'male' | 'female' | 'non-binary'>(
    wellnessProfile.sex === 'female'
      ? 'female'
      : wellnessProfile.sex === 'non-binary'
      ? 'non-binary'
      : 'male'
  );
  const [nickname, setNickname] = useState(settings.nickname ?? '');
  const [avatarPhotoDataUrl, setAvatarPhotoDataUrl] = useState(
    settings.avatarPhotoDataUrl ?? ''
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [locationRequestedHere, setLocationRequestedHere] = useState(false);
  const [genderBounceKey, setGenderBounceKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setStep(1);
    setSelectedGoals(settings.onboardingGoals ?? []);
    setLastTappedGoal(null);
    setBirthday(settings.birthday ?? '');
    setSex(
      wellnessProfile.sex === 'female'
        ? 'female'
        : wellnessProfile.sex === 'non-binary'
        ? 'non-binary'
        : 'male'
    );
    setNickname(settings.nickname ?? '');
    setAvatarPhotoDataUrl(settings.avatarPhotoDataUrl ?? '');
    setPhotoError(null);
    setLocationRequestedHere(false);
  }, [
    open,
    settings.onboardingGoals,
    settings.birthday,
    settings.nickname,
    settings.avatarPhotoDataUrl,
    wellnessProfile.sex,
  ]);

  if (!open) return null;

  const toggleGoal = (id: string) => {
    setLastTappedGoal(id);
    setSelectedGoals((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await compressProfilePhotoFile(file);
      setAvatarPhotoDataUrl(dataUrl);
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Unable to process photo.'
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  const computedAge = calcAge(birthday);
  const friendlyNickname = nickname.trim() || 'Pal';
  const initials =
    friendlyNickname
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'TD';

  const isLocationPermitted =
    phonePermissions?.location === 'granted' ||
    gpsActive ||
    (locationRequestedHere && wellnessProfile.weatherCity === 'Current Location');

  const triggerLocationPermission = () => {
    setLocationRequestedHere(true);
    onPermitLocation();
  };

  const grantAllSuggested = () => {
    triggerLocationPermission();
    onPermitBackgroundSteps();
    onPermitNotifications();
    onToggleWidgetAffirmation(true);
    onToggleLockScreenAffirmation(true);
  };

  const handleFinish = () => {
    onCompleteOnboarding({
      onboardingGoals: selectedGoals,
      birthday: /^\d{4}-\d{2}-\d{2}$/.test(birthday) ? birthday : '',
      sex,
      nickname: nickname.trim().slice(0, 40),
      avatarPhotoDataUrl,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#FAF8F3]/95 dark:bg-[#06110B]/95 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Terra Daily account setup"
    >
      <div className="w-full max-w-xl my-auto rounded-3xl border border-amber-500/35 dark:border-emerald-700/75 bg-[#FAF8F3] dark:bg-[#0B1C13]/95 shadow-2xl overflow-hidden flex flex-col">
        {/* Top brand bar + step progress */}
        <div className="px-5 pt-4 pb-3 border-b border-amber-500/20 dark:border-emerald-900/60 flex items-center justify-between gap-3 bg-gradient-to-r from-[#FAF8F3] via-[#FBF7EB] to-[#EEF7F1] dark:from-[#07140D] dark:via-[#0B1C13] dark:to-[#0F2A1A]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/aistudio/Terra_Daily_124c8731.png"
              alt="Terra Daily"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-amber-500/50 bg-[#FAF8F3] shrink-0 animate-terra-badge"
            />
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-bold text-emerald-700 dark:text-amber-200 truncate">
                Terra Daily Setup
              </div>
              <div className="text-[11px] font-medium text-amber-600 dark:text-amber-300/90 truncate">
                Live Healthy · Nature Companion
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((dot) => (
                <span
                  key={dot}
                  className={`h-2 rounded-full transition-all duration-300 ${
                    dot === step
                      ? 'w-5 bg-amber-500'
                      : dot < step
                      ? 'w-2 bg-emerald-500'
                      : 'w-2 bg-emerald-900/20 dark:bg-emerald-300/25'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-mono font-semibold tabular-nums text-emerald-700 dark:text-amber-200">
              {step} / 4
            </span>
            {step < 4 && !requireCompletion && (
              <button
                type="button"
                onClick={onSkipOnboarding}
                className="text-xs font-semibold text-emerald-700/75 hover:text-emerald-800 dark:text-emerald-200/80 dark:hover:text-amber-200 transition-colors"
              >
                Skip
              </button>
            )}
          </div>
        </div>

        {/* Progress indicator */}
        <div className="h-1.5 w-full bg-emerald-100 dark:bg-emerald-950">
          <div
            style={{ width: `${(step / 4) * 100}%` }}
            className="h-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-amber-400 transition-all duration-300"
          />
        </div>

        {/* Step Body with blended page-specific background art */}
        <div className="relative flex-1 max-h-[75vh] overflow-y-auto bg-[#FAF8F3] dark:bg-[#08160E]">
          <OnboardingStepBackdrop step={step} />

          <div className="relative z-10 p-5 sm:p-6 space-y-5">
            <OnboardingNatureStage step={step} />

            {/* PAGE 1: What do you plan to use Terra daily for */}
            {step === 1 && (
              <div key="step-1" className="space-y-4 animate-fun-step">
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-emerald-700 dark:text-amber-200 text-balance leading-snug">
                  Hello pal, What do you plan to use Terra daily for
                </h2>

                <div className="grid grid-cols-1 gap-2.5">
                  {GOAL_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = selectedGoals.includes(opt.id);
                    const justTapped = lastTappedGoal === opt.id;
                    return (
                      <button
                        key={`${opt.id}-${justTapped && active ? 'pop' : 'idle'}`}
                        type="button"
                        onClick={() => toggleGoal(opt.id)}
                        className={`group fun-option-card w-full text-left p-3.5 rounded-2xl border backdrop-blur-xs flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                          justTapped ? 'animate-fun-pop' : ''
                        } ${
                          active
                            ? 'border-emerald-500 bg-gradient-to-r from-emerald-500/18 via-white/85 to-amber-500/15 dark:from-emerald-500/25 dark:via-[#0F2418]/85 dark:to-amber-500/15 ring-1 ring-amber-400/50 shadow-sm'
                            : 'border-amber-500/25 dark:border-emerald-800/75 bg-white/82 dark:bg-[#0F2418]/78 hover:border-amber-500/65 hover:bg-amber-50/75 dark:hover:bg-[#132C1E]/85 hover:shadow-sm'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`fun-option-icon relative w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 ${
                              active
                                ? 'bg-emerald-600 border-amber-400/70 text-amber-100 scale-105 shadow-xs'
                                : `${opt.accentBg} ${opt.accentText}`
                            }`}
                          >
                            <Icon className={`w-5 h-5 ${active ? 'animate-nature-float' : ''}`} />
                            {active && (
                              <Leaf className="w-3.5 h-3.5 text-amber-300 absolute -top-1.5 -right-1.5 animate-leaf-sway" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div
                              className={`font-display text-sm sm:text-[15px] font-semibold leading-snug transition-colors ${
                                active
                                  ? 'text-emerald-700 dark:text-amber-200'
                                  : 'text-emerald-800 dark:text-emerald-100 group-hover:text-emerald-700 dark:group-hover:text-amber-200'
                              }`}
                            >
                              {opt.title}
                            </div>
                            <div className="text-[11px] sm:text-xs text-emerald-700/80 dark:text-emerald-200/80 leading-snug mt-0.5">
                              {opt.subtitle}
                            </div>
                          </div>
                        </div>

                        <div
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-all duration-200 ${
                            active
                              ? 'bg-emerald-600 border-amber-400 text-amber-100 scale-110'
                              : 'border-amber-500/45 dark:border-emerald-600 group-hover:border-amber-500 group-hover:scale-105'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PAGE 2: Customize your settings (Birthday, Gender, Nickname + optional Photo) */}
            {step === 2 && (
              <div key="step-2" className="space-y-4 animate-fun-step">
                <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-emerald-700 dark:text-amber-200">
                  Customize your settings
                </h2>

                {/* Profile Photo Upload */}
                <div className="fun-option-card rounded-2xl border border-amber-500/25 dark:border-emerald-800/70 bg-white/82 dark:bg-[#0F2418]/80 backdrop-blur-xs p-3.5 flex items-center gap-3.5">
                  {avatarPhotoDataUrl ? (
                    <img
                      src={avatarPhotoDataUrl}
                      alt="Profile preview"
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover ring-2 ring-amber-400 shrink-0"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: settings.avatarColor || '#1D7A46' }}
                      className="w-14 h-14 rounded-full flex items-center justify-center text-amber-100 font-display text-base font-bold ring-2 ring-amber-400/60 shrink-0"
                    >
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100">
                      Profile Photo (Optional)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handlePhotoSelected(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={photoBusy}
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-[36px] px-3 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-amber-50 font-display text-xs font-semibold inline-flex items-center gap-1.5 transition-all shadow-xs"
                      >
                        <Camera className="w-3.5 h-3.5 text-amber-200" />
                        <span>
                          {photoBusy
                            ? 'Uploading...'
                            : avatarPhotoDataUrl
                            ? 'Change Photo'
                            : 'Upload Photo'}
                        </span>
                      </button>
                      {avatarPhotoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setAvatarPhotoDataUrl('')}
                          className="min-h-[36px] px-2.5 py-1 rounded-xl border border-amber-500/35 dark:border-emerald-700 text-xs font-medium text-emerald-700 dark:text-emerald-200 inline-flex items-center gap-1 hover:bg-amber-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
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

                <div className="space-y-4">
                  {/* Nickname */}
                  <label className="block space-y-1.5">
                    <span className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100 flex items-center gap-1.5">
                      <User className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
                      <span>Nickname</span>
                    </span>
                    <input
                      type="text"
                      maxLength={40}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="What should Terra Daily call you?"
                      className="w-full min-h-[46px] px-3.5 py-2 text-sm font-medium rounded-xl border border-amber-500/30 dark:border-emerald-700/80 bg-white/85 dark:bg-[#091910]/85 backdrop-blur-xs text-emerald-900 dark:text-amber-50 placeholder:text-emerald-700/50 dark:placeholder:text-emerald-300/45 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-shadow"
                    />
                  </label>

                  {/* Birthday */}
                  <label className="block space-y-1.5">
                    <span className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100 flex items-center gap-1.5">
                      <Cake className="w-4 h-4 text-amber-500 dark:text-amber-300" />
                      <span>
                        Birthday{' '}
                        {computedAge ? (
                          <span className="text-amber-600 dark:text-amber-300 font-medium">
                            ({computedAge} yrs)
                          </span>
                        ) : (
                          ''
                        )}
                      </span>
                    </span>
                    <input
                      type="date"
                      value={birthday}
                      max={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setBirthday(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 py-2 text-sm font-medium rounded-xl border border-amber-500/30 dark:border-emerald-700/80 bg-white/85 dark:bg-[#091910]/85 backdrop-blur-xs text-emerald-900 dark:text-amber-50 focus:outline-none focus:ring-2 focus:ring-amber-500 transition-shadow"
                    />
                  </label>

                  {/* Gender selection space */}
                  <label className="block space-y-1.5">
                    <span className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100 flex items-center gap-1.5">
                      <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
                      <span>Gender</span>
                    </span>
                    <div
                      key={genderBounceKey}
                      className={`fun-option-card relative rounded-xl ${
                        genderBounceKey > 0 ? 'animate-fun-pop' : ''
                      }`}
                    >
                      <select
                        aria-label="Gender"
                        value={sex}
                        onChange={(e) => {
                          setSex(
                            e.target.value as 'male' | 'female' | 'non-binary'
                          );
                          setGenderBounceKey((k) => k + 1);
                        }}
                        className="w-full min-h-[46px] appearance-none pl-3.5 pr-10 py-2 text-sm font-display font-semibold rounded-xl border border-amber-500/35 dark:border-emerald-700/80 bg-white/85 dark:bg-[#091910]/85 backdrop-blur-xs text-emerald-800 dark:text-amber-100 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer transition-colors"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="non-binary">Non-binary</option>
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="w-4 h-4 text-amber-600 dark:text-amber-300 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* PAGE 3: Apps permission (Location & GPS prioritized for Maps & Weather) */}
            {step === 3 && (
              <div key="step-3" className="space-y-4 animate-fun-step">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-emerald-700 dark:text-amber-200">
                    Apps permission
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-emerald-800/85 dark:text-emerald-100/85 leading-relaxed">
                    Terra daily needs your permission so that we can give you a smooth experience when you use the app
                  </p>
                </div>

                <button
                  type="button"
                  onClick={grantAllSuggested}
                  className="fun-option-card w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-amber-50 font-display text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 border border-amber-400/45 shadow-sm"
                >
                  <ShieldCheck className="w-4 h-4 text-amber-200" />
                  <span>Permit Recommended Access Now</span>
                </button>

                <div className="space-y-2.5">
                  {/* Priority #1: Location & GPS Access */}
                  <div className="group fun-option-card p-3.5 rounded-2xl border-2 border-emerald-500/45 bg-white/80 dark:bg-emerald-950/70 backdrop-blur-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="fun-option-icon relative w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                        <MapPin className="w-5 h-5 animate-nature-float" />
                        <Compass className="w-3 h-3 text-amber-400 absolute -top-1 -right-1 animate-leaf-sway" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-bold text-emerald-800 dark:text-amber-100">
                          Location &amp; GPS Access (Maps &amp; Weather)
                        </div>
                        <div className="text-[11px] text-emerald-700/85 dark:text-emerald-200/85 leading-snug">
                          Automatically places you accurately on 3D Maps and keeps local Weather locked permanently once onboarded.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={triggerLocationPermission}
                      className={`min-h-[36px] px-3 py-1 rounded-xl font-display text-xs font-semibold shrink-0 active:scale-95 transition-all ${
                        isLocationPermitted
                          ? 'bg-emerald-600 text-amber-100 border border-amber-400/40'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {isLocationPermitted ? 'GPS Permitted' : 'Allow GPS'}
                    </button>
                  </div>

                  {/* Steps & Motion Sensors */}
                  <div className="group fun-option-card p-3.5 rounded-2xl border border-amber-500/25 dark:border-emerald-800/70 bg-white/82 dark:bg-[#0F2418]/80 backdrop-blur-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="fun-option-icon w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Footprints className="w-4 h-4 animate-leaf-sway" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100">
                          Steps &amp; Motion Sensors
                        </div>
                        <div className="text-[11px] text-emerald-700/80 dark:text-emerald-200/80">
                          Stays active automatically once allowed (24/7 background sync on mobile apps)
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onPermitBackgroundSteps}
                      className={`min-h-[34px] px-3 py-1 rounded-lg font-display text-xs font-semibold shrink-0 active:scale-95 transition-all ${
                        phonePermissions?.activityRecognition === 'granted'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border border-amber-500/35 dark:border-emerald-700 text-emerald-800 dark:text-amber-100 hover:bg-amber-500/10'
                      }`}
                    >
                      {phonePermissions?.activityRecognition === 'granted'
                        ? 'Permitted'
                        : 'Allow'}
                    </button>
                  </div>

                  {/* Alerts, Alarms & Lock-Screen */}
                  <div className="group fun-option-card p-3.5 rounded-2xl border border-amber-500/25 dark:border-emerald-800/70 bg-white/82 dark:bg-[#0F2418]/80 backdrop-blur-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="fun-option-icon w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                        <Bell className="w-4 h-4 animate-sun-breath" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100">
                          Alerts, Alarms &amp; Lock-Screen
                        </div>
                        <div className="text-[11px] text-emerald-700/80 dark:text-emerald-200/80">
                          5-min goal countdowns, rain alerts &amp; rest reminders
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onPermitNotifications();
                        onToggleWidgetAffirmation(true);
                        onToggleLockScreenAffirmation(true);
                      }}
                      className={`min-h-[34px] px-3 py-1 rounded-lg font-display text-xs font-semibold shrink-0 active:scale-95 transition-all ${
                        notificationPermission === 'granted'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border border-amber-500/35 dark:border-emerald-700 text-emerald-800 dark:text-amber-100 hover:bg-amber-500/10'
                      }`}
                    >
                      {notificationPermission === 'granted'
                        ? 'Permitted'
                        : 'Allow'}
                    </button>
                  </div>

                  {/* 24h App Usage Access */}
                  <div className="group fun-option-card p-3.5 rounded-2xl border border-amber-500/25 dark:border-emerald-800/70 bg-white/82 dark:bg-[#0F2418]/80 backdrop-blur-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="fun-option-icon w-9 h-9 rounded-xl bg-emerald-600/15 border border-emerald-600/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                        <Activity className="w-4 h-4 animate-nature-float" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100">
                          24h App Usage Access
                        </div>
                        <div className="text-[11px] text-emerald-700/80 dark:text-emerald-200/80">
                          Read app time &amp; data usage on supported Android devices
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onPermitUsageAccess}
                      className={`min-h-[34px] px-3 py-1 rounded-lg font-display text-xs font-semibold shrink-0 active:scale-95 transition-all ${
                        phonePermissions?.usageAccess === 'granted'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border border-amber-500/35 dark:border-emerald-700 text-emerald-800 dark:text-amber-100 hover:bg-amber-500/10'
                      }`}
                    >
                      {phonePermissions?.usageAccess === 'granted'
                        ? 'Permitted'
                        : 'Configure'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* PAGE 4: Welcome */}
            {step === 4 && (
              <div key="step-4" className="space-y-4 animate-fun-step">
                <div className="relative rounded-2xl overflow-hidden border border-amber-400/55 h-60 sm:h-64 shadow-md">
                  <img
                    src={welcomeBgImg}
                    alt="Sage welcoming you into Terra Daily sunlit garden sanctuary"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#05140C]/92 via-[#071A10]/32 to-[#071A10]/15" />

                  <div className="relative z-10 h-full p-5 sm:p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-start gap-2">
                      <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#071A0E]/65 backdrop-blur-xs border border-amber-400/40 px-3 py-1 font-display text-xs font-semibold text-amber-200">
                        <Leaf className="w-3.5 h-3.5 text-emerald-300 animate-leaf-sway" />
                        <span>Terra Daily</span>
                        <Sparkles className="w-3 h-3 text-amber-300 animate-fun-sparkle" />
                      </div>
                    </div>

                    <div className="flex items-end gap-3.5">
                      {avatarPhotoDataUrl ? (
                        <img
                          src={avatarPhotoDataUrl}
                          alt={friendlyNickname}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-full object-cover ring-2 ring-amber-400 shrink-0 shadow-md"
                        />
                      ) : (
                        <div
                          style={{ backgroundColor: settings.avatarColor || '#1D7A46' }}
                          className="w-16 h-16 rounded-full flex items-center justify-center text-amber-100 font-display text-lg font-bold ring-2 ring-amber-400 shrink-0 shadow-md"
                        >
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-amber-100 truncate">
                          Welcome, {friendlyNickname}!
                        </h2>
                        <p className="text-xs sm:text-sm text-emerald-100/95 leading-snug">
                          Your Terra Daily space is tuned to your roots, location, and goals.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-amber-500/25 dark:border-emerald-800/70 bg-white/85 dark:bg-[#0F2418]/85 backdrop-blur-xs p-4 space-y-2 text-xs text-emerald-700/90 dark:text-emerald-200/85">
                  <div className="font-display font-semibold text-sm text-emerald-800 dark:text-amber-200 flex items-center gap-1.5">
                    <Sprout className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-leaf-sway" />
                    <span>Your Personalized Billboard</span>
                  </div>
                  <p>
                    {selectedGoals.length > 0
                      ? `Your Home billboard will prioritize ${selectedGoals
                          .map((id) => GOAL_OPTIONS.find((o) => o.id === id)?.id ?? id)
                          .join(', ')} updates`
                      : 'Your Home billboard is ready with balanced health, movement, weather & route insights'}
                    {isLocationPermitted
                      ? ' · GPS & local weather locked in.'
                      : '.'}
                  </p>
                  {needsEmailVerification && (
                    <p className="pt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      When you tap Continue to App, we&apos;ll send a quick email verification link so your account stays synced with Google &amp; Apple ID next time.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Wizard Navigation */}
        <div className="px-5 py-4 border-t border-amber-500/20 dark:border-emerald-900/60 bg-gradient-to-r from-[#FAF8F3] to-[#F5EACF]/45 dark:from-[#07140D]/90 dark:to-[#0C2115] flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-amber-500/35 dark:border-emerald-700 font-display text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-100 hover:bg-amber-500/10 active:scale-95 inline-flex items-center gap-1.5 transition-all"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(4, s + 1))}
              className="fun-option-card min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-amber-50 font-display text-xs sm:text-sm font-semibold inline-flex items-center gap-2 border border-amber-400/45 shadow-sm"
            >
              <span>Next</span>
              <ArrowRight className="w-4 h-4 text-amber-200" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="fun-option-card min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 via-emerald-500 to-amber-500 hover:brightness-105 text-white font-display text-xs sm:text-sm font-semibold inline-flex items-center gap-2 border border-amber-300/60 shadow-md"
            >
              <span>Continue to App</span>
              <ArrowRight className="w-4 h-4 text-amber-100" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
