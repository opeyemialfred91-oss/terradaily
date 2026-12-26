import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarDays,
  Check,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildMealGoalPlanningGuidance,
  generateMealTimetableEntryId,
  MEAL_DAY_FULL_LABELS,
  MEAL_DAY_LABELS,
  MEAL_TIMETABLE_LIMITS,
  MEAL_TIMETABLE_SLOTS,
  resolveMealGoalFromCalorieGoal,
  sortMealTimetableEntries,
  validateMealTimetableInput,
  WEEK_DISPLAY_ORDER,
} from '../lib/mealTimetable';
import { SageAuthRequiredError } from '../lib/firebase';
import {
  generateMealTimetableWithSage,
  type SageMealTimetableResponse,
} from '../services/advisorService';
import type {
  CalorieGoalMode,
  MealGoalMode,
  MealTimetableEntry,
  MealTimetableSlot,
  WellnessProfile,
} from '../types/telemetry';

export interface MealTimetableActionResult {
  ok: boolean;
  message: string;
}

interface MealTimetableCardProps {
  profile: WellnessProfile;
  bmrKcal: number;
  entries: MealTimetableEntry[];
  preferredName?: string;
  authState?: 'verified' | 'signin' | 'unverified';
  defaultGoalMode?: CalorieGoalMode;
  onboardingGoals?: string[];
  dailyStepGoal?: number;
  recentCaloriesBurnt?: number;
  onGoalModeChange?: (goalMode: MealGoalMode) => void;
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
  onSaveEntry: (entry: MealTimetableEntry) => Promise<MealTimetableActionResult>;
  onDeleteEntry: (entryId: string) => Promise<MealTimetableActionResult>;
  onApplyPlan: (params: {
    scope: 'day' | 'week';
    dayOfWeek: number;
    entries: MealTimetableEntry[];
  }) => Promise<MealTimetableActionResult>;
}

const GOAL_OPTIONS: { value: MealGoalMode; label: string }[] = [
  { value: 'maintain', label: 'Maintain' },
  { value: 'reduce', label: 'Gradual reduction' },
  { value: 'increase', label: 'Gradual increase' },
];

export function MealTimetableCard({
  profile,
  bmrKcal,
  entries,
  preferredName = 'friend',
  authState = 'verified',
  defaultGoalMode,
  onboardingGoals,
  dailyStepGoal,
  recentCaloriesBurnt,
  onGoalModeChange,
  onRequireSignIn,
  onRequireEmailVerification,
  onSaveEntry,
  onDeleteEntry,
  onApplyPlan,
}: MealTimetableCardProps) {
  const todayDayOfWeek = useMemo(() => new Date().getDay(), []);
  const [selectedDay, setSelectedDay] = useState<number>(todayDayOfWeek);
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');

  const [goalMode, setGoalMode] = useState<MealGoalMode>(() =>
    resolveMealGoalFromCalorieGoal(defaultGoalMode)
  );
  useEffect(() => {
    if (
      defaultGoalMode === 'maintain' ||
      defaultGoalMode === 'reduce' ||
      defaultGoalMode === 'increase'
    ) {
      setGoalMode(defaultGoalMode);
    }
  }, [defaultGoalMode]);

  const planningGuidance = useMemo(
    () =>
      buildMealGoalPlanningGuidance({
        requestedGoal: goalMode,
        age: profile.age > 0 ? profile.age : null,
        sex: profile.sex,
        bmrKcal: bmrKcal > 0 ? bmrKcal : null,
        dailyStepGoal,
        recentCaloriesBurnt,
        onboardingGoals,
      }),
    [
      goalMode,
      profile.age,
      profile.sex,
      bmrKcal,
      dailyStepGoal,
      recentCaloriesBurnt,
      onboardingGoals,
    ]
  );
  const safeguard = planningGuidance.safeguard;

  const [showForm, setShowForm] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [formSlot, setFormSlot] = useState<MealTimetableSlot>('Breakfast');
  const [formTime, setFormTime] = useState<string>(
    planningGuidance.recommendedSlotTimes.Breakfast
  );
  const [formTitle, setFormTitle] = useState('');
  const [formPortion, setFormPortion] = useState('');
  const [formCalories, setFormCalories] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formReminder, setFormReminder] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'ok' | 'warn' | 'error';
    text: string;
  } | null>(null);

  const [showSagePanel, setShowSagePanel] = useState(false);
  const [sageScope, setSageScope] = useState<'day' | 'week'>('day');
  const [sagePreferences, setSagePreferences] = useState('');
  const [sageLoading, setSageLoading] = useState(false);
  const [sageError, setSageError] = useState<string | null>(null);
  const [sageDraft, setSageDraft] = useState<SageMealTimetableResponse | null>(null);
  const [applyingDraft, setApplyingDraft] = useState(false);

  const sortedEntries = useMemo(
    () => sortMealTimetableEntries(entries),
    [entries]
  );

  const dayEntries = useMemo(
    () => sortedEntries.filter((e) => e.dayOfWeek === selectedDay),
    [sortedEntries, selectedDay]
  );

  const dayCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const e of sortedEntries) {
      counts.set(e.dayOfWeek, (counts.get(e.dayOfWeek) ?? 0) + 1);
    }
    return counts;
  }, [sortedEntries]);

  const dayTotalCalories = useMemo(
    () => dayEntries.reduce((sum, item) => sum + item.estimatedCalories, 0),
    [dayEntries]
  );

  const flashStatus = (tone: 'ok' | 'warn' | 'error', text: string) => {
    setStatusMessage({ tone, text });
  };

  const resetForm = (slot: MealTimetableSlot = 'Breakfast') => {
    setEditingEntryId(null);
    setFormSlot(slot);
    setFormTime(planningGuidance.recommendedSlotTimes[slot]);
    setFormTitle('');
    setFormPortion('');
    setFormCalories('');
    setFormNotes('');
    setFormReminder(true);
    setFormError(null);
  };

  const openAddForm = () => {
    resetForm('Breakfast');
    setShowForm(true);
    setShowSagePanel(false);
    setStatusMessage(null);
  };

  const openEditForm = (entry: MealTimetableEntry) => {
    setSelectedDay(entry.dayOfWeek);
    setViewMode('day');
    setEditingEntryId(entry.entryId);
    setFormSlot(entry.mealSlot);
    setFormTime(entry.timeHHMM);
    setFormTitle(entry.title);
    setFormPortion(entry.portion);
    setFormCalories(String(entry.estimatedCalories));
    setFormNotes(entry.notes);
    setFormReminder(entry.reminderEnabled);
    setFormError(null);
    setShowForm(true);
    setShowSagePanel(false);
    setStatusMessage(null);
  };

  const handleSelectGoal = (nextGoal: MealGoalMode) => {
    if (nextGoal === 'reduce' && !safeguard.allowWeightLossGoal) {
      return;
    }
    setGoalMode(nextGoal);
    setSageDraft(null);
    onGoalModeChange?.(nextGoal);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsedCalories =
      formCalories.trim() === '' ? 0 : Number(formCalories);
    const validation = validateMealTimetableInput({
      dayOfWeek: selectedDay,
      mealSlot: formSlot,
      timeHHMM: formTime.trim(),
      title: formTitle.trim(),
      estimatedCalories: parsedCalories,
      portion: formPortion.trim(),
      notes: formNotes.trim(),
      goalMode: safeguard.effectiveGoal,
      reminderEnabled: formReminder,
    });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    const nextEntry: MealTimetableEntry = {
      entryId:
        editingEntryId ||
        generateMealTimetableEntryId(selectedDay, formSlot),
      ownerId: profile.ownerId || 'local-device',
      dayOfWeek: selectedDay,
      mealSlot: formSlot,
      timeHHMM: formTime.trim(),
      title: formTitle.trim().slice(0, MEAL_TIMETABLE_LIMITS.maxTitleLen),
      estimatedCalories: Math.round(parsedCalories),
      portion: formPortion.trim().slice(0, MEAL_TIMETABLE_LIMITS.maxPortionLen),
      notes: formNotes.trim().slice(0, MEAL_TIMETABLE_LIMITS.maxNotesLen),
      goalMode: safeguard.effectiveGoal,
      reminderEnabled: formReminder,
    };

    setSaving(true);
    try {
      const result = await onSaveEntry(nextEntry);
      if (result.ok) {
        flashStatus('ok', result.message);
        setShowForm(false);
        resetForm();
      } else {
        setFormError(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleReminder = async (entry: MealTimetableEntry) => {
    const result = await onSaveEntry({
      ...entry,
      reminderEnabled: !entry.reminderEnabled,
    });
    flashStatus(result.ok ? 'ok' : 'error', result.message);
  };

  const handleDelete = async (entry: MealTimetableEntry) => {
    const result = await onDeleteEntry(entry.entryId);
    flashStatus(result.ok ? 'ok' : 'error', result.message);
  };

  const handleGenerateWithSage = async () => {
    setSageError(null);
    if (authState === 'signin') {
      setSageError('Sign in to generate and sync a meal timetable with Sage.');
      return;
    }
    if (authState === 'unverified') {
      setSageError('Verify your email to use Sage and sync your timetable across devices.');
      return;
    }

    setSageLoading(true);
    try {
      const response = await generateMealTimetableWithSage({
        scope: sageScope,
        dayOfWeek: selectedDay,
        goalMode: safeguard.effectiveGoal,
        preferences: sagePreferences.trim(),
        onboardingGoals,
        dailyStepGoal,
        recentCaloriesBurnt,
        profile: {
          weightKg: profile.weightKg,
          heightCm: profile.heightCm,
          waistCm: profile.waistCm,
          hipCm: profile.hipCm,
          age: profile.age,
          sex: profile.sex,
          weatherCity: profile.weatherCity,
        },
        bmrKcal,
        preferredName,
      });
      setSageDraft(response);
      setStatusMessage(null);
    } catch (err) {
      if (err instanceof SageAuthRequiredError) {
        setSageError(err.message);
      } else {
        setSageError(
          err instanceof Error
            ? err.message
            : 'Sage could not draft your meal timetable right now.'
        );
      }
    } finally {
      setSageLoading(false);
    }
  };

  const handleApplyDraft = async () => {
    if (!sageDraft) return;
    setApplyingDraft(true);
    setSageError(null);
    try {
      const result = await onApplyPlan({
        scope: sageScope,
        dayOfWeek: selectedDay,
        entries: sageDraft.entries,
      });
      if (result.ok) {
        flashStatus('ok', result.message);
        if (sageScope === 'week') {
          setViewMode('week');
        } else {
          setViewMode('day');
        }
        setSageDraft(null);
        setShowSagePanel(false);
      } else {
        setSageError(result.message);
      }
    } finally {
      setApplyingDraft(false);
    }
  };

  const groupedDraftByDay = useMemo(() => {
    if (!sageDraft) return [];
    const map = new Map<number, MealTimetableEntry[]>();
    for (const entry of sortMealTimetableEntries(sageDraft.entries)) {
      const list = map.get(entry.dayOfWeek) ?? [];
      list.push(entry);
      map.set(entry.dayOfWeek, list);
    }
    return WEEK_DISPLAY_ORDER.filter((d) => map.has(d)).map((d) => ({
      dayOfWeek: d,
      entries: map.get(d) ?? [],
    }));
  }, [sageDraft]);

  return (
    <section
      aria-label="My Meal Timetable"
      className="pt-8 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h3 className="font-[family-name:var(--font-botanical)] text-xl sm:text-2xl font-medium tracking-[-0.015em] text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2">
            <CalendarDays
              className="w-5 h-5 text-[#284B38] dark:text-[#A8C2AA] shrink-0"
              aria-hidden="true"
            />
            <span>My Meal Timetable</span>
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
            Plan your weekly meals and let Terra Daily remind you right on time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowSagePanel((prev) => !prev);
              setShowForm(false);
              setSageError(null);
            }}
            className="min-h-[44px] px-4 rounded-full border border-[#284B38] dark:border-[#91AD94] bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ask Sage to plan</span>
          </button>

          <button
            type="button"
            onClick={openAddForm}
            className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] text-xs font-semibold inline-flex items-center gap-1.5 hover:border-[#78977B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add meal</span>
          </button>
        </div>
      </div>

      {/* Auth sync reminder (only when not verified) */}
      {authState !== 'verified' && (
        <div className="rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
          <span>
            {authState === 'signin'
              ? 'Sign in to save your meal timetable in the cloud and keep reminders across devices.'
              : 'Verify your email to sync your meal timetable across devices and use Sage planning.'}
          </span>
          {authState === 'signin' && onRequireSignIn && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="min-h-[36px] px-3 rounded-full border border-[#284B38] dark:border-[#91AD94] text-[#284B38] dark:text-[#A8C2AA] font-semibold whitespace-nowrap self-start sm:self-auto"
            >
              Sign in
            </button>
          )}
          {authState === 'unverified' && onRequireEmailVerification && (
            <button
              type="button"
              onClick={onRequireEmailVerification}
              className="min-h-[36px] px-3 rounded-full border border-[#284B38] dark:border-[#91AD94] text-[#284B38] dark:text-[#A8C2AA] font-semibold whitespace-nowrap self-start sm:self-auto"
            >
              Verify email
            </button>
          )}
        </div>
      )}

      {/* Goal & BMR context strip */}
      <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
              Daily Energy Reference
              {(defaultGoalMode === 'maintain' ||
                defaultGoalMode === 'reduce' ||
                defaultGoalMode === 'increase') &&
                defaultGoalMode === safeguard.effectiveGoal && (
                  <span className="font-normal normal-case tracking-normal text-[#284B38] dark:text-[#A8C2AA]">
                    {' '}
                    · Synced with your goal
                  </span>
                )}
            </div>
            <div className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] tabular-nums">
              {bmrKcal > 0
                ? `Resting BMR ${bmrKcal.toLocaleString()} kcal · Target ~${safeguard.targetCaloriesKcal.toLocaleString()} kcal/day`
                : `Estimated target ~${safeguard.targetCaloriesKcal.toLocaleString()} kcal/day (add body metrics for exact BMR)`}
            </div>
          </div>

          <div
            role="group"
            aria-label="Calorie goal"
            className="inline-flex flex-wrap gap-1.5"
          >
            {GOAL_OPTIONS.map((opt) => {
              const disabled =
                opt.value === 'reduce' && !safeguard.allowWeightLossGoal;
              const active = safeguard.effectiveGoal === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectGoal(opt.value)}
                  aria-pressed={active}
                  title={
                    disabled
                      ? 'Calorie-reduction targets are paused under age 18'
                      : undefined
                  }
                  className={`min-h-[38px] px-3 rounded-full text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                    active
                      ? 'border-[#284B38] dark:border-[#91AD94] bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611]'
                      : disabled
                      ? 'border-[#DEDCCF]/70 dark:border-[#24352B] text-[#8E968E] dark:text-[#5F6F62] cursor-not-allowed opacity-60'
                      : 'border-[#DEDCCF] dark:border-[#2A3F32] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-[#525F54] dark:text-[#A9B7AA]">
          {safeguard.safetyNotice}
        </p>
      </div>

      {/* Inline status feedback */}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
            statusMessage.tone === 'error'
              ? 'border-[#B94A3E]/40 bg-[#B94A3E]/8 text-[#8C342B] dark:text-[#F0ADA6]'
              : 'border-[#78977B]/50 bg-[#78977B]/10 text-[#284B38] dark:text-[#A8C2AA]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {statusMessage.tone === 'ok' && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
            {statusMessage.text}
          </span>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setStatusMessage(null)}
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Sage Generator Panel */}
      {showSagePanel && (
        <div className="rounded-2xl border border-[#78977B]/60 dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Generate with Sage
              </h4>
              <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                Drafts best available everyday meals and eating times for your{' '}
                <span className="font-medium text-[#343B35] dark:text-[#F2F0E8]">
                  {(
                    GOAL_OPTIONS.find((o) => o.value === safeguard.effectiveGoal)
                      ?.label ?? 'calorie'
                  ).toLowerCase()}
                </span>{' '}
                goal. Review before saving.
              </p>
            </div>
            <button
              type="button"
              aria-label="Close Sage planner"
              onClick={() => {
                setShowSagePanel(false);
                setSageError(null);
              }}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Plan span
              </span>
              <div className="inline-flex w-full p-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23]">
                <button
                  type="button"
                  onClick={() => {
                    setSageScope('day');
                    setSageDraft(null);
                  }}
                  aria-pressed={sageScope === 'day'}
                  className={`flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold transition-colors ${
                    sageScope === 'day'
                      ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] shadow-xs'
                      : 'text-[#525F54] dark:text-[#A9B7AA]'
                  }`}
                >
                  {MEAL_DAY_FULL_LABELS[selectedDay]}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSageScope('week');
                    setSageDraft(null);
                  }}
                  aria-pressed={sageScope === 'week'}
                  className={`flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold transition-colors ${
                    sageScope === 'week'
                      ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] shadow-xs'
                      : 'text-[#525F54] dark:text-[#A9B7AA]'
                  }`}
                >
                  Full week
                </button>
              </div>
            </div>

            <label className="space-y-1.5 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Preferences or restrictions (optional)
              </span>
              <input
                type="text"
                value={sagePreferences}
                maxLength={280}
                onChange={(e) => setSagePreferences(e.target.value)}
                placeholder="e.g. quick breakfast, no dairy, high protein"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#8E968E] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
              />
            </label>
          </div>

          {sageError && (
            <p role="alert" className="text-xs text-[#8C342B] dark:text-[#F0ADA6]">
              {sageError}
            </p>
          )}

          {!sageDraft ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={sageLoading}
                onClick={() => {
                  void handleGenerateWithSage();
                }}
                className="min-h-[44px] px-5 rounded-full bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-60"
              >
                {sageLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Drafting timetable…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>
                      Draft {sageScope === 'week' ? '7-day plan' : `${MEAL_DAY_FULL_LABELS[selectedDay]} plan`}
                    </span>
                  </>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-3 border-t border-[#DEDCCF] dark:border-[#24352B]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <p className="text-xs text-[#343B35] dark:text-[#F2F0E8]">
                  {sageDraft.summary}
                </p>
                <span className="text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                  ~{sageDraft.targetCaloriesKcal.toLocaleString()} kcal/day
                </span>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-[#DEDCCF] dark:divide-[#24352B] rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611]">
                {groupedDraftByDay.map((group) => (
                  <div key={group.dayOfWeek} className="p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                      <span>{MEAL_DAY_FULL_LABELS[group.dayOfWeek]}</span>
                      <span className="font-mono tabular-nums text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                        {group.entries
                          .reduce((s, x) => s + x.estimatedCalories, 0)
                          .toLocaleString()}{' '}
                        kcal
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {group.entries.map((entry) => (
                        <li
                          key={entry.entryId}
                          className="flex items-baseline justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div>
                              <span className="font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] mr-2">
                                {entry.timeHHMM}
                              </span>
                              <span className="font-medium text-[#343B35] dark:text-[#F2F0E8]">
                                {entry.title}
                              </span>
                              {entry.portion && (
                                <span className="text-[#525F54] dark:text-[#A9B7AA]">
                                  {' '}
                                  · {entry.portion}
                                </span>
                              )}
                            </div>
                            {entry.notes && (
                              <p className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                                {entry.notes}
                              </p>
                            )}
                          </div>
                          <span className="font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                            {entry.estimatedCalories} kcal
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSageDraft(null)}
                  className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={applyingDraft}
                  onClick={() => {
                    void handleApplyDraft();
                  }}
                  className="min-h-[44px] px-5 rounded-full bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {applyingDraft ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>
                        Save {sageScope === 'week' ? 'week' : MEAL_DAY_FULL_LABELS[selectedDay]} plan
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Form */}
      {showForm && (
        <form
          onSubmit={(e) => {
            void handleSubmitForm(e);
          }}
          className="rounded-2xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              {editingEntryId
                ? `Edit meal · ${MEAL_DAY_FULL_LABELS[selectedDay]}`
                : `New meal · ${MEAL_DAY_FULL_LABELS[selectedDay]}`}
            </h4>
            <button
              type="button"
              aria-label="Cancel meal edit"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-full text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Day
              </span>
              <select
                value={selectedDay}
                onChange={(e) => setSelectedDay(Number(e.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8]"
              >
                {WEEK_DISPLAY_ORDER.map((d) => (
                  <option key={d} value={d}>
                    {MEAL_DAY_FULL_LABELS[d]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Meal slot
              </span>
              <select
                value={formSlot}
                onChange={(e) => {
                  const nextSlot = e.target.value as MealTimetableSlot;
                  setFormSlot(nextSlot);
                  if (!editingEntryId) {
                    setFormTime(planningGuidance.recommendedSlotTimes[nextSlot]);
                  }
                }}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8]"
              >
                {MEAL_TIMETABLE_SLOTS.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Time (24h)
              </span>
              <input
                type="time"
                value={formTime}
                required
                onChange={(e) => setFormTime(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8] tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 block sm:col-span-2">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Meal name
              </span>
              <input
                type="text"
                value={formTitle}
                required
                maxLength={MEAL_TIMETABLE_LIMITS.maxTitleLen}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g. Oatmeal with sliced banana and eggs"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8]"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Calories (kcal)
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={MEAL_TIMETABLE_LIMITS.maxCalories}
                value={formCalories}
                onChange={(e) => setFormCalories(e.target.value)}
                placeholder="450"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8] tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Portion (optional)
              </span>
              <input
                type="text"
                value={formPortion}
                maxLength={MEAL_TIMETABLE_LIMITS.maxPortionLen}
                onChange={(e) => setFormPortion(e.target.value)}
                placeholder="e.g. 1 bowl + 2 boiled eggs"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8]"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Note (optional)
              </span>
              <input
                type="text"
                value={formNotes}
                maxLength={MEAL_TIMETABLE_LIMITS.maxNotesLen}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="e.g. Swap rice for sweet potato"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-sm text-[#343B35] dark:text-[#F2F0E8]"
              />
            </label>
          </div>

          <label className="min-h-[44px] inline-flex items-center gap-2.5 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] cursor-pointer">
            <input
              type="checkbox"
              checked={formReminder}
              onChange={(e) => setFormReminder(e.target.checked)}
              className="w-4 h-4 rounded border-[#78977B] text-[#284B38] focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
            />
            <span>
              Remind me every {MEAL_DAY_FULL_LABELS[selectedDay]} at {formTime || '--:--'}
            </span>
          </label>

          {formError && (
            <p role="alert" className="text-xs text-[#8C342B] dark:text-[#F0ADA6]">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="min-h-[44px] px-4 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-full bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {saving ? 'Saving…' : editingEntryId ? 'Update meal' : 'Save meal'}
            </button>
          </div>
        </form>
      )}

      {/* Day Tabs + Week Overview Toggle */}
      <div className="flex flex-wrap items-center gap-1.5">
        {WEEK_DISPLAY_ORDER.map((dayIdx) => {
          const count = dayCounts.get(dayIdx) ?? 0;
          const isSelected = viewMode === 'day' && selectedDay === dayIdx;
          const isToday = dayIdx === todayDayOfWeek;
          return (
            <button
              key={dayIdx}
              type="button"
              onClick={() => {
                setViewMode('day');
                setSelectedDay(dayIdx);
              }}
              aria-pressed={isSelected}
              className={`min-h-[44px] px-3.5 rounded-full text-xs font-medium transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                isSelected
                  ? 'border-[#284B38] dark:border-[#91AD94] bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611]'
                  : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
              }`}
            >
              <span>{MEAL_DAY_LABELS[dayIdx]}</span>
              {isToday && !isSelected && (
                <span className="ml-1 text-[10px] text-[#284B38] dark:text-[#A8C2AA]">•</span>
              )}
              {count > 0 && (
                <span
                  className={`ml-1.5 font-mono text-[10px] tabular-nums ${
                    isSelected
                      ? 'text-[#F6F5EF]/80 dark:text-[#0D1611]/80'
                      : 'text-[#525F54] dark:text-[#A9B7AA]'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setViewMode('week')}
          aria-pressed={viewMode === 'week'}
          className={`min-h-[44px] px-3.5 rounded-full text-xs font-medium transition-colors border ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
            viewMode === 'week'
              ? 'border-[#284B38] dark:border-[#91AD94] bg-[#284B38] dark:bg-[#91AD94] text-[#F6F5EF] dark:text-[#0D1611]'
              : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
          }`}
        >
          Week view
        </button>
      </div>

      {/* Day or Week Content */}
      {viewMode === 'day' ? (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between text-xs text-[#525F54] dark:text-[#A9B7AA]">
            <span className="font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              {MEAL_DAY_FULL_LABELS[selectedDay]}
              {selectedDay === todayDayOfWeek ? ' · Today' : ''}
            </span>
            {dayEntries.length > 0 && (
              <span className="font-mono tabular-nums">
                {dayTotalCalories.toLocaleString()} / ~{safeguard.targetCaloriesKcal.toLocaleString()} kcal planned
              </span>
            )}
          </div>

          {dayEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DEDCCF] dark:border-[#2A3F32] py-8 px-4 text-center space-y-2">
              <p className="text-sm text-[#525F54] dark:text-[#A9B7AA]">
                No meals scheduled for {MEAL_DAY_FULL_LABELS[selectedDay]} yet.
              </p>
              <p className="text-xs text-[#8E968E] dark:text-[#7F8E82]">
                Tap &ldquo;Add meal&rdquo; to enter your own plan or &ldquo;Ask Sage to plan&rdquo; for a balanced draft.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] overflow-hidden">
              {dayEntries.map((entry) => (
                <li
                  key={entry.entryId}
                  className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-mono text-xs tabular-nums font-semibold text-[#284B38] dark:text-[#A8C2AA]">
                        {entry.timeHHMM}
                      </span>
                      <span className="text-[11px] uppercase tracking-[0.05em] text-[#525F54] dark:text-[#A9B7AA]">
                        {entry.mealSlot}
                      </span>
                      <span className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8]">
                        {entry.title}
                      </span>
                    </div>
                    <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                      <span>{entry.estimatedCalories.toLocaleString()} kcal</span>
                      {entry.portion && <span> · {entry.portion}</span>}
                      {entry.notes && <span> · {entry.notes}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => {
                        void handleToggleReminder(entry);
                      }}
                      aria-label={
                        entry.reminderEnabled
                          ? `Disable reminder for ${entry.title}`
                          : `Enable reminder for ${entry.title}`
                      }
                      aria-pressed={entry.reminderEnabled}
                      className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full transition-colors ${
                        entry.reminderEnabled
                          ? 'text-[#284B38] dark:text-[#A8C2AA] bg-[#78977B]/12'
                          : 'text-[#8E968E] dark:text-[#6D7C70] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]'
                      }`}
                    >
                      {entry.reminderEnabled ? (
                        <Bell className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <BellOff className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label={`Edit ${entry.title}`}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        void handleDelete(entry);
                      }}
                      aria-label={`Delete ${entry.title}`}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[#8C342B] dark:text-[#E59C95] hover:bg-[#B94A3E]/10"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] divide-y divide-[#DEDCCF] dark:divide-[#24352B] overflow-hidden">
          {WEEK_DISPLAY_ORDER.map((dayIdx) => {
            const list = sortedEntries.filter((e) => e.dayOfWeek === dayIdx);
            const total = list.reduce((s, x) => s + x.estimatedCalories, 0);
            return (
              <div key={dayIdx} className="p-3.5 sm:px-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDay(dayIdx);
                      setViewMode('day');
                    }}
                    className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] hover:text-[#284B38] dark:hover:text-[#A8C2AA]"
                  >
                    {MEAL_DAY_FULL_LABELS[dayIdx]}
                    {dayIdx === todayDayOfWeek ? ' · Today' : ''}
                  </button>
                  <span className="font-mono text-xs tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                    {list.length > 0 ? `${total.toLocaleString()} kcal` : 'Empty'}
                  </span>
                </div>
                {list.length > 0 && (
                  <ul className="space-y-1">
                    {list.map((entry) => (
                      <li
                        key={entry.entryId}
                        className="flex items-baseline justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono tabular-nums text-[#284B38] dark:text-[#A8C2AA] mr-2">
                            {entry.timeHHMM}
                          </span>
                          <span className="text-[#343B35] dark:text-[#F2F0E8]">
                            {entry.title}
                          </span>
                          {!entry.reminderEnabled && (
                            <span className="text-[#8E968E] ml-1.5">(muted)</span>
                          )}
                        </div>
                        <span className="font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA] shrink-0">
                          {entry.estimatedCalories} kcal
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
