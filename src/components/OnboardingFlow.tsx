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
  Sprout,
  Sun,
  Trash2,
  Trees,
  User,
} from 'lucide-react';
import setupBgImg from '../assets/images/onboarding_bg_setup_1797415359672.jpg';
import permissionsBgImg from '../assets/images/onboarding_bg_permissions_1797415360404.jpg';
import welcomeBgImg from '../assets/images/onboarding_bg_welcome_1797415362406.jpg';
import { compressProfilePhotoFile } from '../lib/imageUpload';
import { PhonePermissionsReport } from '../lib/nativeBridge';
import {
  CalorieGoalMode,
  OnboardingGoalId,
  UserSettings,
  WellnessProfile,
} from '../types/telemetry';
import { CALORIE_GOAL_OPTIONS, CalorieGoalStep } from './CalorieGoalStep';

interface OnboardingFlowProps {
  open: boolean;
  initialStep?: number;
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
    calorieGoalMode: CalorieGoalMode;
    birthday: string;
    sex: 'male' | 'female' | 'non-binary';
    nickname: string;
    avatarPhotoDataUrl: string;
    weightKg?: number;
    heightCm?: number;
    waistCm?: number;
    hipCm?: number;
  }) => void;
  onSkipOnboarding: () => void;
  requireCompletion?: boolean;
  needsEmailVerification?: boolean;
}

const GOAL_OPTIONS: {
  id: OnboardingGoalId;
  title: string;
  subtitle: string;
  icon: typeof Flame;
}[] = [
  {
    id: 'calories',
    title: 'Update on your real time calorie intake and usage',
    subtitle: 'Track meals, hydration balance, and daily calorie burn',
    icon: Flame,
  },
  {
    id: 'checkup',
    title: 'Your regular medical check up',
    subtitle: 'Heart rate pulse, BMI/WHR measurements & Sage checkups',
    icon: HeartPulse,
  },
  {
    id: 'maps',
    title: 'Map and road guidance',
    subtitle: '3D World Maps with Lamy live turn-by-turn navigation',
    icon: Compass,
  },
  {
    id: 'weather',
    title: 'Monitor the weather',
    subtitle: 'Live local conditions, rain alerts & outdoor gear picks',
    icon: CloudSun,
  },
  {
    id: 'steps',
    title: 'Daily steps & fitness activity',
    subtitle: 'Adaptive stride pedometer, walking pace & weekly trends',
    icon: Footprints,
  },
  {
    id: 'apps',
    title: 'Balance phone screen time & mobile data',
    subtitle: '24h app limits, eye-rest reminders & data caps',
    icon: Smartphone,
  },
];

const TOTAL_ONBOARDING_STEPS = 5;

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

function parseOptionalMetric(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const val = Number(trimmed);
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

function formatMetricInput(
  canonicalVal: number | undefined,
  unit: 'metric' | 'imperial',
  kind: 'weight' | 'length'
): string {
  if (typeof canonicalVal !== 'number' || !Number.isFinite(canonicalVal) || canonicalVal <= 0) {
    return '';
  }
  const converted =
    unit === 'imperial'
      ? kind === 'weight'
        ? canonicalVal * 2.20462
        : canonicalVal / 2.54
      : canonicalVal;
  return String(Math.round(converted * 10) / 10);
}

function toCanonicalMetric(
  raw: string,
  unit: 'metric' | 'imperial',
  kind: 'weight' | 'length'
): number | undefined {
  const parsed = parseOptionalMetric(raw);
  if (parsed === undefined) return undefined;
  const canonical =
    unit === 'imperial'
      ? kind === 'weight'
        ? parsed / 2.20462
        : parsed * 2.54
      : parsed;
  return Math.round(canonical * 10) / 10;
}

function OnboardingNatureStage({ step }: { step: number }) {
  const stepMeta: Record<
    number,
    { label: string; tagline: string; stepTag: string }
  > = {
    1: {
      stepTag: 'Step 1 · Intentions',
      label: 'Plant Your Daily Goals',
      tagline: 'Every choice shapes your daily wellness summary',
    },
    2: {
      stepTag: 'Step 2 · Energy Target',
      label: 'Set Your Calorie Focus',
      tagline: 'Helps calibrate whether daily net calories are on target or low',
    },
    3: {
      stepTag: 'Step 3 · Profile',
      label: 'Personalize Your Roots',
      tagline: 'Tune your name, birthday, and metrics calmly',
    },
    4: {
      stepTag: 'Step 4 · Connections',
      label: 'Connect Nature & GPS',
      tagline: 'Set location and sensors once for smooth daily sync',
    },
    5: {
      stepTag: 'Step 5 · Sanctuary',
      label: 'Ready to Flourish',
      tagline: 'Live healthy · Live better · Live longer',
    },
  };
  const info = stepMeta[step] ?? stepMeta[1];

  return (
    <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 px-4 py-3.5 flex items-start sm:items-center justify-between gap-3">
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#ECEAE0] dark:bg-[#1E2C23] flex items-center justify-center shrink-0">
          {step === 1 && (
            <Sprout className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
          )}
          {step === 2 && (
            <Flame className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
          )}
          {step === 3 && (
            <Trees className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
          )}
          {step === 4 && (
            <Compass className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
          )}
          {step === 5 && (
            <Sun className="w-5 h-5 text-[#7E622B] dark:text-[#DBC189]" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0">
          <div className="text-[11px] font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
            {info.stepTag}
          </div>
          <div className="font-[family-name:var(--font-botanical)] text-base font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8] leading-snug">
            {info.label}
          </div>
          <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug">
            {info.tagline}
          </p>
        </div>
      </div>

      <Leaf
        className="hidden sm:block w-4 h-4 text-[#78977B] dark:text-[#91AD94] shrink-0"
        aria-hidden="true"
      />
    </div>
  );
}

function OnboardingStepBackdrop({ step }: { step: number }) {
  const stepScene =
    step === 1
      ? {
          src: '/assets/aistudio/terra_daily_new_logo_50c47092.png',
          isLogo: true,
        }
      : step === 2 || step === 3
      ? {
          src: setupBgImg,
          isLogo: false,
        }
      : step === 4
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
            ? 'object-contain p-8 sm:p-14 opacity-[0.09] dark:opacity-[0.11]'
            : 'object-cover object-center opacity-[0.16] dark:opacity-[0.20] saturate-75'
        }`}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#F6F5EF]/88 via-[#F6F5EF]/82 to-[#F6F5EF]/92 dark:from-[#0D1611]/86 dark:via-[#0D1611]/80 dark:to-[#0D1611]/92" />
    </div>
  );
}

export function OnboardingFlow({
  open,
  initialStep = 1,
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
  const safeInitialStep = Math.min(
    TOTAL_ONBOARDING_STEPS,
    Math.max(1, Math.round(initialStep))
  );
  const [step, setStep] = useState<number>(safeInitialStep);
  const [selectedGoals, setSelectedGoals] = useState<string[]>(
    settings.onboardingGoals ?? []
  );
  const [calorieGoalMode, setCalorieGoalMode] = useState<CalorieGoalMode>(
    settings.calorieGoalMode ?? ''
  );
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
  const [bodyUnit, setBodyUnit] = useState<'metric' | 'imperial'>('metric');
  const [weightInput, setWeightInput] = useState(() =>
    formatMetricInput(wellnessProfile.weightKg, 'metric', 'weight')
  );
  const [heightInput, setHeightInput] = useState(() =>
    formatMetricInput(wellnessProfile.heightCm, 'metric', 'length')
  );
  const [waistInput, setWaistInput] = useState(() =>
    formatMetricInput(wellnessProfile.waistCm, 'metric', 'length')
  );
  const [hipInput, setHipInput] = useState(() =>
    formatMetricInput(wellnessProfile.hipCm, 'metric', 'length')
  );
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [locationRequestedHere, setLocationRequestedHere] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setStep(safeInitialStep);
    setSelectedGoals(settings.onboardingGoals ?? []);
    setCalorieGoalMode(settings.calorieGoalMode ?? '');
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
    setBodyUnit('metric');
    setWeightInput(formatMetricInput(wellnessProfile.weightKg, 'metric', 'weight'));
    setHeightInput(formatMetricInput(wellnessProfile.heightCm, 'metric', 'length'));
    setWaistInput(formatMetricInput(wellnessProfile.waistCm, 'metric', 'length'));
    setHipInput(formatMetricInput(wellnessProfile.hipCm, 'metric', 'length'));
    setPhotoError(null);
    setLocationRequestedHere(false);
  }, [
    open,
    safeInitialStep,
    settings.onboardingGoals,
    settings.calorieGoalMode,
    settings.birthday,
    settings.nickname,
    settings.avatarPhotoDataUrl,
    wellnessProfile.sex,
    wellnessProfile.weightKg,
    wellnessProfile.heightCm,
    wellnessProfile.waistCm,
    wellnessProfile.hipCm,
  ]);

  if (!open) return null;

  const toggleGoal = (id: string) => {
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
    (locationRequestedHere && Boolean(wellnessProfile.weatherLocationLocked));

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

  const canonicalWeightKg = toCanonicalMetric(weightInput, bodyUnit, 'weight');
  const canonicalHeightCm = toCanonicalMetric(heightInput, bodyUnit, 'length');
  const canonicalWaistCm = toCanonicalMetric(waistInput, bodyUnit, 'length');
  const canonicalHipCm = toCanonicalMetric(hipInput, bodyUnit, 'length');
  const previewBmi =
    canonicalWeightKg && canonicalHeightCm && canonicalHeightCm >= 60
      ? Math.round((canonicalWeightKg / Math.pow(canonicalHeightCm / 100, 2)) * 10) / 10
      : null;

  const handleToggleBodyUnit = (nextUnit: 'metric' | 'imperial') => {
    if (nextUnit === bodyUnit) return;
    const wKg = toCanonicalMetric(weightInput, bodyUnit, 'weight');
    const hCm = toCanonicalMetric(heightInput, bodyUnit, 'length');
    const wstCm = toCanonicalMetric(waistInput, bodyUnit, 'length');
    const hpCm = toCanonicalMetric(hipInput, bodyUnit, 'length');
    setBodyUnit(nextUnit);
    setWeightInput(formatMetricInput(wKg, nextUnit, 'weight'));
    setHeightInput(formatMetricInput(hCm, nextUnit, 'length'));
    setWaistInput(formatMetricInput(wstCm, nextUnit, 'length'));
    setHipInput(formatMetricInput(hpCm, nextUnit, 'length'));
  };

  const handleFinish = () => {
    onCompleteOnboarding({
      onboardingGoals: selectedGoals,
      calorieGoalMode,
      birthday: /^\d{4}-\d{2}-\d{2}$/.test(birthday) ? birthday : '',
      sex,
      nickname: nickname.trim().slice(0, 40),
      avatarPhotoDataUrl,
      weightKg: canonicalWeightKg,
      heightCm: canonicalHeightCm,
      waistCm: canonicalWaistCm,
      hipCm: canonicalHipCm,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-[#0D1611]/65 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Terra Daily account setup"
    >
      <div className="w-full max-w-xl my-auto rounded-3xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] shadow-2xl overflow-hidden flex flex-col">
        {/* Top brand bar + step progress */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[#DEDCCF] dark:border-[#24352B] flex items-center justify-between gap-3 bg-[#FAF9F5] dark:bg-[#132018]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/aistudio/terra_daily_new_logo_50c47092.png"
              alt="Terra Daily crest"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-xl object-contain ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] bg-[#FDFAF3] shrink-0"
            />
            <div className="min-w-0">
              <div className="font-[family-name:var(--font-botanical)] text-sm sm:text-base font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8] truncate">
                Terra Daily Setup
              </div>
              <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] truncate">
                Live Healthy · Nature Companion
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4, 5].map((dot) => (
                <span
                  key={dot}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    dot === step
                      ? 'w-5 bg-[#284B38] dark:bg-[#78977B]'
                      : dot < step
                      ? 'w-1.5 bg-[#78977B] dark:bg-[#A8C2AA]'
                      : 'w-1.5 bg-[#DEDCCF] dark:bg-[#2A3F32]'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-mono font-medium tabular-nums text-[#284B38] dark:text-[#A8C2AA]">
              {step} / {TOTAL_ONBOARDING_STEPS}
            </span>
            {step < TOTAL_ONBOARDING_STEPS && !requireCompletion && (
              <button
                type="button"
                onClick={onSkipOnboarding}
                className="min-h-[44px] px-3 -my-2 rounded-full text-xs font-semibold text-[#525F54] hover:text-[#343B35] dark:text-[#A9B7AA] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                Skip
              </button>
            )}
          </div>
        </div>

        {/* Accessible Progress Indicator */}
        <div
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={TOTAL_ONBOARDING_STEPS}
          aria-valuenow={step}
          className="h-1.5 w-full bg-[#ECEAE0] dark:bg-[#1E2C23]"
        >
          <div
            style={{ width: `${(step / TOTAL_ONBOARDING_STEPS) * 100}%` }}
            className="h-full bg-[#284B38] dark:bg-[#78977B] transition-all duration-300"
          />
        </div>

        {/* Step Body with restrained blended background art */}
        <div
          data-onboarding-scroll="true"
          className="relative flex-1 max-h-[72vh] overflow-y-auto bg-[#F6F5EF] dark:bg-[#0D1611] overscroll-contain"
        >
          <OnboardingStepBackdrop step={step} />

          <div className="relative z-10 p-4 sm:p-6 space-y-5">
            <OnboardingNatureStage step={step} />

            {/* PAGE 1: What do you plan to use Terra daily for */}
            {step === 1 && (
              <div key="step-1" className="space-y-4 animate-terra-fade-in motion-reduce:animate-none">
                <h2 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8] text-balance leading-snug">
                  Hello pal, What do you plan to use Terra daily for
                </h2>

                <div className="grid grid-cols-1 gap-2.5" role="group" aria-label="Select your Terra Daily goals">
                  {GOAL_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = selectedGoals.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleGoal(opt.id)}
                        className={`group w-full min-h-[68px] text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                          active
                            ? 'border-[#284B38] dark:border-[#78977B] bg-[#E6EFE6]/85 dark:bg-[#1E3125]/85'
                            : 'border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 hover:border-[#78977B] dark:hover:border-[#78977B]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              active
                                ? 'bg-[#284B38] dark:bg-[#78977B] border-[#284B38] dark:border-[#78977B] text-[#F6F5EF] dark:text-[#0D1611]'
                                : 'bg-[#ECEAE0] dark:bg-[#1E2C23] border-[#DEDCCF] dark:border-[#2A3F32] text-[#284B38] dark:text-[#A8C2AA]'
                            }`}
                          >
                            <Icon className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] leading-snug">
                              {opt.title}
                            </div>
                            <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug mt-0.5">
                              {opt.subtitle}
                            </div>
                          </div>
                        </div>

                        <div
                          aria-hidden="true"
                          className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                            active
                              ? 'bg-[#284B38] dark:bg-[#78977B] border-[#284B38] dark:border-[#78977B] text-[#F6F5EF] dark:text-[#0D1611]'
                              : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] group-hover:border-[#78977B]'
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

            {/* PAGE 2: Calorie Goal Focus */}
            {step === 2 && (
              <div key="step-2" className="animate-terra-fade-in motion-reduce:animate-none">
                <CalorieGoalStep
                  value={calorieGoalMode}
                  onChange={setCalorieGoalMode}
                />
              </div>
            )}

            {/* PAGE 3: Customize your settings (Birthday, Gender, Nickname + optional Photo) */}
            {step === 3 && (
              <div key="step-3" className="space-y-4 animate-terra-fade-in motion-reduce:animate-none">
                <h2 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                  Customize your settings
                </h2>

                {/* Profile Photo Upload */}
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 p-4 flex items-center gap-3.5">
                  {avatarPhotoDataUrl ? (
                    <img
                      src={avatarPhotoDataUrl}
                      alt="Profile preview"
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover ring-1 ring-[#78977B] shrink-0"
                    />
                  ) : (
                    <div
                      style={{ backgroundColor: settings.avatarColor || '#284B38' }}
                      className="w-14 h-14 rounded-full flex items-center justify-center text-[#F6F5EF] font-[family-name:var(--font-botanical)] text-base font-medium ring-1 ring-[#DEDCCF] dark:ring-[#2A3F32] shrink-0"
                    >
                      {initials}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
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
                        className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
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
                          className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs font-semibold text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    {photoError && (
                      <p
                        role="alert"
                        className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9]"
                      >
                        {photoError}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  {/* Nickname */}
                  <label className="block space-y-1.5">
                    <span className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-1.5">
                      <User className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                      <span>Nickname</span>
                    </span>
                    <input
                      type="text"
                      maxLength={40}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="What should Terra Daily call you?"
                      className="w-full min-h-[46px] px-4 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/60 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  </label>

                  {/* Birthday */}
                  <label className="block space-y-1.5">
                    <span className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-1.5">
                      <Cake className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                      <span>
                        Birthday{' '}
                        {computedAge ? (
                          <span className="font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] font-medium">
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
                      className="w-full min-h-[46px] px-4 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  </label>

                  {/* Gender selection space */}
                  <label className="block space-y-1.5">
                    <span className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-1.5">
                      <Sprout className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                      <span>Gender</span>
                    </span>
                    <div className="relative rounded-xl">
                      <select
                        aria-label="Gender"
                        value={sex}
                        onChange={(e) => {
                          setSex(
                            e.target.value as 'male' | 'female' | 'non-binary'
                          );
                        }}
                        className="w-full min-h-[46px] appearance-none pl-4 pr-10 py-2 text-sm font-medium rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94] cursor-pointer"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="non-binary">Non-binary</option>
                      </select>
                      <ChevronDown
                        aria-hidden="true"
                        className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                      />
                    </div>
                  </label>

                  {/* Body Measurements (Optional · used for BMI & hydration) */}
                  <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-1.5">
                          <HeartPulse className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                          <span>Body Measurements (Optional)</span>
                        </div>
                        <p className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] mt-0.5">
                          Used for your BMI &amp; hydration range — you can skip or update later in Health &amp; Body.
                        </p>
                      </div>
                      <div
                        className="inline-flex rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] p-0.5"
                        role="group"
                        aria-label="Body measurement units"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleBodyUnit('metric')}
                          className={`min-h-[36px] px-3 rounded-full text-[11px] font-semibold transition-colors ${
                            bodyUnit === 'metric'
                              ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                              : 'text-[#525F54] dark:text-[#A9B7AA]'
                          }`}
                        >
                          kg / cm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleBodyUnit('imperial')}
                          className={`min-h-[36px] px-3 rounded-full text-[11px] font-semibold transition-colors ${
                            bodyUnit === 'imperial'
                              ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                              : 'text-[#525F54] dark:text-[#A9B7AA]'
                          }`}
                        >
                          lb / in
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-[#525F54] dark:text-[#A9B7AA]">
                          Weight ({bodyUnit === 'metric' ? 'kg' : 'lb'})
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.1"
                          value={weightInput}
                          onChange={(e) => setWeightInput(e.target.value)}
                          placeholder={bodyUnit === 'metric' ? 'e.g. 68' : 'e.g. 150'}
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/55 dark:placeholder:text-[#A9B7AA]/55 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-[#525F54] dark:text-[#A9B7AA]">
                          Height ({bodyUnit === 'metric' ? 'cm' : 'in'})
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.1"
                          value={heightInput}
                          onChange={(e) => setHeightInput(e.target.value)}
                          placeholder={bodyUnit === 'metric' ? 'e.g. 172' : 'e.g. 68'}
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/55 dark:placeholder:text-[#A9B7AA]/55 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-[#525F54] dark:text-[#A9B7AA]">
                          Waist ({bodyUnit === 'metric' ? 'cm' : 'in'})
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.1"
                          value={waistInput}
                          onChange={(e) => setWaistInput(e.target.value)}
                          placeholder="Optional"
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/55 dark:placeholder:text-[#A9B7AA]/55 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-[#525F54] dark:text-[#A9B7AA]">
                          Hip ({bodyUnit === 'metric' ? 'cm' : 'in'})
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.1"
                          value={hipInput}
                          onChange={(e) => setHipInput(e.target.value)}
                          placeholder="Optional"
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/55 dark:placeholder:text-[#A9B7AA]/55 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                        />
                      </label>
                    </div>

                    {previewBmi !== null && (
                      <div className="pt-0.5 text-xs font-medium text-[#284B38] dark:text-[#A8C2AA] font-mono tabular-nums">
                        Estimated BMI: {previewBmi.toFixed(1)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* PAGE 4: Apps permission (Location & GPS prioritized for Maps & Weather) */}
            {step === 4 && (
              <div key="step-4" className="space-y-4 animate-terra-fade-in motion-reduce:animate-none">
                <div>
                  <h2 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                    Apps permission
                  </h2>
                  <p className="mt-1.5 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                    Terra daily needs your permission so that we can give you a smooth experience when you use the app
                  </p>
                </div>

                <button
                  type="button"
                  onClick={grantAllSuggested}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Permit Recommended Access Now</span>
                </button>

                <div className="space-y-2.5">
                  {/* Priority #1: Location & GPS Access */}
                  <div className="p-3.5 rounded-2xl border border-[#78977B]/75 bg-[#FAF9F5]/95 dark:bg-[#132018]/95 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] border border-[#DEDCCF] dark:border-[#2A3F32] text-[#284B38] dark:text-[#A8C2AA] flex items-center justify-center shrink-0">
                        <MapPin className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          Location &amp; GPS Access (Maps &amp; Weather)
                        </div>
                        <p className="text-[11px] sm:text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug mt-0.5">
                          Automatically places you accurately on 3D Maps and keeps local Weather locked permanently once onboarded.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-pressed={isLocationPermitted}
                      onClick={triggerLocationPermission}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        isLocationPermitted
                          ? 'border border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                          : 'bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611]'
                      }`}
                    >
                      {isLocationPermitted ? 'GPS Permitted' : 'Allow GPS'}
                    </button>
                  </div>

                  {/* Steps & Motion Sensors */}
                  <div className="p-3.5 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] border border-[#DEDCCF] dark:border-[#2A3F32] text-[#284B38] dark:text-[#A8C2AA] flex items-center justify-center shrink-0">
                        <Footprints className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          Steps &amp; Motion Sensors
                        </div>
                        <p className="text-[11px] sm:text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug mt-0.5">
                          Stays active automatically once allowed (24/7 background sync on mobile apps)
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-pressed={phonePermissions?.activityRecognition === 'granted'}
                      onClick={onPermitBackgroundSteps}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        phonePermissions?.activityRecognition === 'granted'
                          ? 'border border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                          : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                      }`}
                    >
                      {phonePermissions?.activityRecognition === 'granted'
                        ? 'Permitted'
                        : 'Allow'}
                    </button>
                  </div>

                  {/* Alerts, Alarms & Lock-Screen */}
                  <div className="p-3.5 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] border border-[#DEDCCF] dark:border-[#2A3F32] text-[#284B38] dark:text-[#A8C2AA] flex items-center justify-center shrink-0">
                        <Bell className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          Alerts, Alarms &amp; Lock-Screen
                        </div>
                        <p className="text-[11px] sm:text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug mt-0.5">
                          5-min goal countdowns, rain alerts &amp; rest reminders
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-pressed={notificationPermission === 'granted'}
                      onClick={() => {
                        onPermitNotifications();
                        onToggleWidgetAffirmation(true);
                        onToggleLockScreenAffirmation(true);
                      }}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        notificationPermission === 'granted'
                          ? 'border border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                          : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                      }`}
                    >
                      {notificationPermission === 'granted'
                        ? 'Permitted'
                        : 'Allow'}
                    </button>
                  </div>

                  {/* 24h App Usage Access */}
                  <div className="p-3.5 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-10 h-10 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] border border-[#DEDCCF] dark:border-[#2A3F32] text-[#284B38] dark:text-[#A8C2AA] flex items-center justify-center shrink-0">
                        <Activity className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                          24h App Usage Access
                        </div>
                        <p className="text-[11px] sm:text-xs text-[#525F54] dark:text-[#A9B7AA] leading-snug mt-0.5">
                          Read app time &amp; data usage on supported Android devices
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-pressed={phonePermissions?.usageAccess === 'granted'}
                      onClick={onPermitUsageAccess}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        phonePermissions?.usageAccess === 'granted'
                          ? 'border border-[#78977B]/60 bg-[#E6EFE6] dark:bg-[#1E3125] text-[#284B38] dark:text-[#A8C2AA]'
                          : 'border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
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

            {/* PAGE 5: Welcome */}
            {step === 5 && (
              <div key="step-5" className="space-y-4 animate-terra-fade-in motion-reduce:animate-none">
                <div className="relative rounded-2xl overflow-hidden border border-[#DEDCCF] dark:border-[#24352B] h-60 sm:h-64 shadow-md bg-[#132018]">
                  <img
                    src={welcomeBgImg}
                    alt="Sage welcoming you into Terra Daily sunlit garden sanctuary"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D1611]/92 via-[#0D1611]/45 to-[#0D1611]/15" />

                  <div className="relative z-10 h-full p-5 sm:p-6 flex flex-col justify-between">
                    <div className="flex items-center justify-start">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DDE3DC]">
                        <Leaf className="w-3.5 h-3.5 text-[#A8C2AA]" aria-hidden="true" />
                        <span>Terra Daily Sanctuary</span>
                      </span>
                    </div>

                    <div className="flex items-end gap-3.5">
                      {avatarPhotoDataUrl ? (
                        <img
                          src={avatarPhotoDataUrl}
                          alt={friendlyNickname}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-full object-cover ring-2 ring-[#F2F0E8]/70 shrink-0 shadow-md"
                        />
                      ) : (
                        <div
                          style={{ backgroundColor: settings.avatarColor || '#284B38' }}
                          className="w-16 h-16 rounded-full flex items-center justify-center text-[#F6F5EF] font-[family-name:var(--font-botanical)] text-lg font-medium ring-2 ring-[#F2F0E8]/60 shrink-0 shadow-md"
                        >
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#F6F5EF] truncate">
                          Welcome, {friendlyNickname}!
                        </h2>
                        <p className="text-xs sm:text-sm text-[#DDE3DC] leading-snug">
                          Your Terra Daily space is tuned to your roots, location, and goals.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5]/95 dark:bg-[#132018]/95 p-4 space-y-2 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  <div className="font-[family-name:var(--font-botanical)] font-medium text-sm text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-1.5">
                    <Sprout className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA]" aria-hidden="true" />
                    <span>Your Personalized Billboard</span>
                  </div>
                  <p className="leading-relaxed">
                    {selectedGoals.length > 0
                      ? `Your Home billboard will prioritize ${selectedGoals
                          .map((id) => GOAL_OPTIONS.find((o) => o.id === id)?.id ?? id)
                          .join(', ')} updates`
                      : 'Your Home billboard is ready with balanced health, movement, weather & route insights'}
                    {isLocationPermitted
                      ? ' · GPS & local weather locked in'
                      : ''}
                    {calorieGoalMode
                      ? ` · Calorie focus: ${
                          CALORIE_GOAL_OPTIONS.find((o) => o.id === calorieGoalMode)
                            ?.title ?? calorieGoalMode
                        }`
                      : ''}
                    {previewBmi !== null ? ` · BMI ${previewBmi.toFixed(1)} ready.` : '.'}
                  </p>
                  {needsEmailVerification && (
                    <p className="pt-1 text-xs font-medium text-[#7E622B] dark:text-[#DBC189] leading-relaxed">
                      When you tap Continue to App, we&apos;ll send a quick email verification link so your account stays synced with Google &amp; Apple ID next time.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Wizard Navigation */}
        <div className="px-4 sm:px-5 py-4 border-t border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] text-xs sm:text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          {step < TOTAL_ONBOARDING_STEPS ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_ONBOARDING_STEPS, s + 1))}
              className="min-h-[44px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <span>Next</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
            >
              <span>Continue to App</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
