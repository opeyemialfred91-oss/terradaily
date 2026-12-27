import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eraser,
  Eye,
  ListPlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { SageAuthRequiredError } from '../lib/firebase';
import { formatDateShort, sortCalorieLogsNewestFirst } from '../lib/formatters';
import {
  clearSilentMealTimingForFood,
  recordSilentMealTimingIfCurrent,
} from '../lib/silentMealTiming';
import { parseSmartMealInput } from '../lib/smartMealParser';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import {
  BatchCalorieRequestItem,
  estimateBatchCaloriesWithSage,
  estimateFoodCaloriesWithSage,
  organizeMealsWithSage,
} from '../services/advisorService';
import { CalorieLogSyncStatus } from '../services/cloudSync';
import {
  CalorieCategory,
  CalorieGoalMode,
  CalorieLog,
  MealGoalMode,
  MealTimetableEntry,
  WellnessProfile,
} from '../types/telemetry';
import {
  MealTimetableActionResult,
  MealTimetableCard,
} from './MealTimetableCard';
import { SageLoadingMotion } from './SageLoadingMotion';

const CLEARED_CALORIE_DISPLAY_KEY = 'terra_cleared_calorie_display_v1';

type IntakeTimingMode = 'current' | 'earlier_today' | 'yesterday' | 'custom_date';

interface StagedIntakeItem {
  id: string;
  food: string;
  portionCount: string;
  portionUnit: string;
  customUnit: string;
  dateKey: string;
  category: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
  intakeStage: 'previous' | 'current';
  timingLabel: string;
  knownCalories: string;
  caloriesScope: 'per_portion' | 'total';
  needsPortion?: boolean;
}

const PORTION_UNITS = [
  'spoons',
  'serving spoons',
  'bowls',
  'plates',
  'cups',
  'pieces',
  'packs',
  'slices',
  'wraps',
  'servings',
  'grams (g)',
  'ml',
  'custom',
] as const;

const MEAL_ORDER: Record<'Breakfast' | 'Lunch' | 'Dinner' | 'Snack', number> = {
  Breakfast: 0,
  Lunch: 1,
  Dinner: 2,
  Snack: 3,
};

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return dateKey;
  }
  const [y, m, d] = parts;
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

function formatPortionParts(
  rawCount: string | number,
  portionUnit: string,
  customUnit: string
): { count: number; unit: string; text: string } | null {
  const count = Number(rawCount);
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  const cleanCountStr = Number.isInteger(count)
    ? String(count)
    : String(Math.round(count * 100) / 100);

  let unitLabel = portionUnit;
  if (portionUnit === 'custom') {
    unitLabel = customUnit.trim();
    if (!unitLabel) return null;
  }

  if (unitLabel === 'grams (g)') {
    return { count, unit: 'grams', text: `${cleanCountStr} g` };
  }
  if (unitLabel === 'ml') {
    return { count, unit: 'ml', text: `${cleanCountStr} ml` };
  }

  const singularMap: Record<string, string> = {
    spoons: 'spoon',
    'serving spoons': 'serving spoon',
    bowls: 'bowl',
    plates: 'plate',
    cups: 'cup',
    pieces: 'piece',
    packs: 'pack',
    slices: 'slice',
    wraps: 'wrap',
    servings: 'serving',
  };

  const displayUnit =
    count === 1 && singularMap[unitLabel] ? singularMap[unitLabel] : unitLabel;

  return {
    count,
    unit: unitLabel,
    text: `${cleanCountStr} ${displayUnit}`,
  };
}

interface BodyMetricsCalculatorProps {
  profile: WellnessProfile;
  selectedDate: string;
  stepCaloriesBurnt: number;
  calorieLogs: CalorieLog[];
  onSaveProfile: (next: WellnessProfile) => void;
  onRecordMeasurementHistory?: (entry: {
    dateKey: string;
    weightKg: number;
    heightCm: number;
    waistCm: number;
    hipCm: number;
    bmi: number;
    whr: number;
    notes: string;
  }) => void;
  onAddCalorieLog: (entry: Omit<CalorieLog, 'logId' | 'ownerId'>) => void;
  onUpdateCalorieLog?: (entry: CalorieLog) => void;
  onRetryCalorieLogSync?: (logId: string) => void;
  calorieSyncStates?: Record<string, CalorieLogSyncStatus>;
  onDeleteCalorieLog: (logId: string) => void;
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
  mealTimetable?: MealTimetableEntry[];
  preferredName?: string;
  mealTimetableAuthState?: 'verified' | 'signin' | 'unverified';
  onSaveMealTimetableEntry?: (
    entry: MealTimetableEntry
  ) => Promise<MealTimetableActionResult>;
  onDeleteMealTimetableEntry?: (
    entryId: string
  ) => Promise<MealTimetableActionResult>;
  onApplyMealTimetablePlan?: (params: {
    scope: 'day' | 'week';
    dayOfWeek: number;
    entries: MealTimetableEntry[];
  }) => Promise<MealTimetableActionResult>;
  defaultGoalMode?: CalorieGoalMode;
  onboardingGoals?: string[];
  dailyStepGoal?: number;
  recentCaloriesBurnt?: number;
  onGoalModeChange?: (goalMode: MealGoalMode) => void;
  section?: 'all' | 'bmi' | 'calories';
  openSavedLogsRequest?: {
    nonce: number;
    editLogId?: string;
    filter?: 'all' | 'intake' | 'burn';
  } | null;
}

type UnitSystem = 'metric' | 'imperial';

const KG_TO_LB = 2.20462;
const CM_PER_IN = 2.54;

function formatMeasureValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '';
  return String(Math.round(value * 10) / 10);
}

function toCanonicalMetric(
  raw: string,
  unit: UnitSystem,
  kind: 'weight' | 'length'
): number | null {
  if (raw.trim() === '') return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  if (unit === 'metric') return parsed;
  return kind === 'weight' ? parsed / KG_TO_LB : parsed * CM_PER_IN;
}

function fromCanonicalMetric(
  canonical: number | null,
  unit: UnitSystem,
  kind: 'weight' | 'length'
): string {
  if (canonical === null || !Number.isFinite(canonical)) return '';
  const converted =
    unit === 'metric'
      ? canonical
      : kind === 'weight'
      ? canonical * KG_TO_LB
      : canonical / CM_PER_IN;
  return formatMeasureValue(converted);
}

export function BodyMetricsCalculator({
  profile,
  selectedDate,
  stepCaloriesBurnt,
  calorieLogs,
  onSaveProfile,
  onRecordMeasurementHistory,
  onAddCalorieLog,
  onUpdateCalorieLog,
  onRetryCalorieLogSync,
  calorieSyncStates = {},
  onDeleteCalorieLog,
  onRequireSignIn,
  onRequireEmailVerification,
  mealTimetable = [],
  preferredName = 'friend',
  mealTimetableAuthState = 'verified',
  onSaveMealTimetableEntry,
  onDeleteMealTimetableEntry,
  onApplyMealTimetablePlan,
  defaultGoalMode,
  onboardingGoals,
  dailyStepGoal,
  recentCaloriesBurnt,
  onGoalModeChange,
  section = 'all',
  openSavedLogsRequest = null,
}: BodyMetricsCalculatorProps) {
  const [unit, setUnit] = useState<UnitSystem>('metric');
  const unitRef = useRef<UnitSystem>('metric');
  const canonicalMetricsRef = useRef<{
    weightKg: number | null;
    heightCm: number | null;
    waistCm: number | null;
    hipCm: number | null;
  }>({
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    waistCm: profile.waistCm,
    hipCm: profile.hipCm,
  });

  const [weightInput, setWeightInput] = useState(String(profile.weightKg));
  const [heightInput, setHeightInput] = useState(String(profile.heightCm));
  const [waistInput, setWaistInput] = useState(String(profile.waistCm));
  const [hipInput, setHipInput] = useState(String(profile.hipCm));
  const [ageInput, setAgeInput] = useState(String(profile.age));
  const [sex, setSex] = useState<'male' | 'female' | 'non-binary'>(profile.sex);
  const [includeBmr, setIncludeBmr] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync local inputs only when external profile data changes — NOT on unit toggle
  useEffect(() => {
    const activeUnit = unitRef.current;
    canonicalMetricsRef.current = {
      weightKg: profile.weightKg,
      heightCm: profile.heightCm,
      waistCm: profile.waistCm,
      hipCm: profile.hipCm,
    };
    setWeightInput(fromCanonicalMetric(profile.weightKg, activeUnit, 'weight'));
    setHeightInput(fromCanonicalMetric(profile.heightCm, activeUnit, 'length'));
    setWaistInput(fromCanonicalMetric(profile.waistCm, activeUnit, 'length'));
    setHipInput(fromCanonicalMetric(profile.hipCm, activeUnit, 'length'));
    setAgeInput(String(profile.age));
    setSex(profile.sex);
  }, [
    profile.weightKg,
    profile.heightCm,
    profile.waistCm,
    profile.hipCm,
    profile.age,
    profile.sex,
  ]);

  // Calorie entry form state
  const [entryType, setEntryType] = useState<'intake' | 'burn'>('intake');
  const [entryLabel, setEntryLabel] = useState('');
  const [portionCount, setPortionCount] = useState('');
  const [portionUnit, setPortionUnit] = useState<string>('spoons');
  const [customPortionUnit, setCustomPortionUnit] = useState('');
  const [entryCalories, setEntryCalories] = useState('');
  const [caloriesScope, setCaloriesScope] = useState<'per_portion' | 'total'>('per_portion');
  const [entryCategory, setEntryCategory] = useState<CalorieCategory>('Lunch');
  const [intakeWhen, setIntakeWhen] = useState<IntakeTimingMode>('current');
  const [customIntakeDate, setCustomIntakeDate] = useState(() =>
    shiftDateKey(selectedDate, -1)
  );
  const [stagedItems, setStagedItems] = useState<StagedIntakeItem[]>([]);
  const [showOptionalMealDetails, setShowOptionalMealDetails] = useState(false);
  const [showMultiOrganizer, setShowMultiOrganizer] = useState(false);
  const [multiOrganizerText, setMultiOrganizerText] = useState('');
  const [organizingMeals, setOrganizingMeals] = useState(false);
  const [organizationNote, setOrganizationNote] = useState<string | null>(null);
  const [estimatingCalories, setEstimatingCalories] = useState(false);
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [estimateAuthAction, setEstimateAuthAction] = useState<
    'signin' | 'unverified' | null
  >(null);
  const [lastSageEstimate, setLastSageEstimate] = useState<{
    label: string;
    calories: number;
    summary: string;
    confidence: 'high' | 'medium' | 'low';
  } | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<{
    target: 'intake' | 'quick' | 'batch' | 'workout';
    text: string;
  } | null>(null);
  const addedFeedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedFeedbackTimerRef.current !== null) {
        window.clearTimeout(addedFeedbackTimerRef.current);
      }
    };
  }, []);

  const triggerAddedFeedback = (
    target: 'intake' | 'quick' | 'batch' | 'workout',
    text = 'Added'
  ) => {
    if (addedFeedbackTimerRef.current !== null) {
      window.clearTimeout(addedFeedbackTimerRef.current);
    }
    setAddedFeedback({ target, text });
    addedFeedbackTimerRef.current = window.setTimeout(() => {
      addedFeedbackTimerRef.current = null;
      setAddedFeedback(null);
    }, 2400);
  };

  // Separate visual "Clear Space" from mistake deletion + Saved Food Intake revisit drawer
  const [clearedDisplayIds, setClearedDisplayIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(CLEARED_CALORIE_DISPLAY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
    } catch {
      return [];
    }
  });
  const [showSavedFoodIntake, setShowSavedFoodIntake] = useState(false);
  const [savedFoodSearch, setSavedFoodSearch] = useState('');
  const [savedHistoryFilter, setSavedHistoryFilter] = useState<'all' | 'intake' | 'burn'>('all');
  const [confirmMistakeLogId, setConfirmMistakeLogId] = useState<string | null>(null);

  // Inline edit state for correcting existing meal & calorie records without duplicating
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editCalories, setEditCalories] = useState('');
  const [editEntryType, setEditEntryType] = useState<'intake' | 'burn'>('intake');
  const [editCategory, setEditCategory] = useState<CalorieCategory>('Lunch');
  const [editPortion, setEditPortion] = useState('');
  const [editDateKey, setEditDateKey] = useState(selectedDate);
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editFeedback, setEditFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(
        CLEARED_CALORIE_DISPLAY_KEY,
        JSON.stringify(clearedDisplayIds.slice(-300))
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [clearedDisplayIds]);

  useEffect(() => {
    setCustomIntakeDate(shiftDateKey(selectedDate, -1));
  }, [selectedDate]);

  const switchUnit = (nextUnit: UnitSystem) => {
    if (nextUnit === unit) return;
    unitRef.current = nextUnit;
    const c = canonicalMetricsRef.current;
    setWeightInput(fromCanonicalMetric(c.weightKg, nextUnit, 'weight'));
    setHeightInput(fromCanonicalMetric(c.heightCm, nextUnit, 'length'));
    setWaistInput(fromCanonicalMetric(c.waistCm, nextUnit, 'length'));
    setHipInput(fromCanonicalMetric(c.hipCm, nextUnit, 'length'));
    setUnit(nextUnit);
  };

  const normalized = useMemo(() => {
    const rawW = Math.max(0, Number(weightInput) || 0);
    const rawH = Math.max(0, Number(heightInput) || 0);
    const rawWa = Math.max(0, Number(waistInput) || 0);
    const rawHi = Math.max(0, Number(hipInput) || 0);
    const parsedAge = Number(ageInput) || 0;
    const age = parsedAge <= 0 ? 0 : Math.min(120, Math.max(10, parsedAge));

    const weightKg = unit === 'metric' ? rawW : rawW / KG_TO_LB;
    const heightCm = unit === 'metric' ? rawH : rawH * CM_PER_IN;
    const waistCm = unit === 'metric' ? rawWa : rawWa * CM_PER_IN;
    const hipCm = unit === 'metric' ? rawHi : rawHi * CM_PER_IN;

    const heightM = heightCm / 100;
    const bmi = heightM > 0 && weightKg > 0 ? weightKg / (heightM * heightM) : 0;
    let bmiLabel = 'Not set';
    let bmiTone = 'text-[#525F54] dark:text-[#A9B7AA]';
    if (bmi > 0) {
      if (bmi < 18.5) {
        bmiLabel = 'Underweight';
        bmiTone = 'text-[#7E622B] dark:text-[#DBC189]';
      } else if (bmi < 25) {
        bmiLabel = 'Healthy Weight';
        bmiTone = 'text-[#284B38] dark:text-[#A8C2AA]';
      } else if (bmi < 30) {
        bmiLabel = 'Overweight';
        bmiTone = 'text-[#7E622B] dark:text-[#DBC189]';
      } else {
        bmiLabel = 'Obesity Range';
        bmiTone = 'text-[#8F3F3F] dark:text-[#E2A9A9]';
      }
    }

    const whr = hipCm > 0 && waistCm > 0 ? waistCm / hipCm : 0;
    let whrLabel = 'Not set';
    let whrTone = 'text-[#525F54] dark:text-[#A9B7AA]';
    if (whr > 0) {
      if (sex === 'male') {
        if (whr <= 0.9) {
          whrLabel = 'Low Health Risk';
          whrTone = 'text-[#284B38] dark:text-[#A8C2AA]';
        } else if (whr <= 0.99) {
          whrLabel = 'Moderate Risk';
          whrTone = 'text-[#7E622B] dark:text-[#DBC189]';
        } else {
          whrLabel = 'High Health Risk';
          whrTone = 'text-[#8F3F3F] dark:text-[#E2A9A9]';
        }
      } else if (sex === 'non-binary') {
        if (whr <= 0.85) {
          whrLabel = 'Low Health Risk';
          whrTone = 'text-[#284B38] dark:text-[#A8C2AA]';
        } else if (whr <= 0.92) {
          whrLabel = 'Moderate Risk';
          whrTone = 'text-[#7E622B] dark:text-[#DBC189]';
        } else {
          whrLabel = 'High Health Risk';
          whrTone = 'text-[#8F3F3F] dark:text-[#E2A9A9]';
        }
      } else {
        if (whr <= 0.8) {
          whrLabel = 'Low Health Risk';
          whrTone = 'text-[#284B38] dark:text-[#A8C2AA]';
        } else if (whr <= 0.84) {
          whrLabel = 'Moderate Risk';
          whrTone = 'text-[#7E622B] dark:text-[#DBC189]';
        } else {
          whrLabel = 'High Health Risk';
          whrTone = 'text-[#8F3F3F] dark:text-[#E2A9A9]';
        }
      }
    }

    // Mifflin-St Jeor Basal Metabolic Rate (resting daily burn)
    const bmrSexConstant = sex === 'male' ? 5 : sex === 'non-binary' ? -78 : -161;
    const bmr =
      weightKg > 0 && heightCm > 0 && age > 0
        ? Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + bmrSexConstant)
        : 0;

    return {
      weightKg,
      heightCm,
      waistCm,
      hipCm,
      age,
      bmi,
      bmiLabel,
      bmiTone,
      whr,
      whrLabel,
      whrTone,
      bmr,
    };
  }, [weightInput, heightInput, waistInput, hipInput, ageInput, unit, sex]);

  const dateLogs = useMemo(
    () =>
      sortCalorieLogsNewestFirst(
        calorieLogs.filter((l) => l.dateKey === selectedDate)
      ),
    [calorieLogs, selectedDate]
  );

  const clearedIdSet = useMemo(
    () => new Set(clearedDisplayIds),
    [clearedDisplayIds]
  );

  const visibleDateLogs = useMemo(
    () => dateLogs.filter((l) => !clearedIdSet.has(l.logId)),
    [dateLogs, clearedIdSet]
  );

  const hiddenDateLogsCount = dateLogs.length - visibleDateLogs.length;

  const savedHistoryLogs = useMemo(() => {
    const q = savedFoodSearch.trim().toLowerCase();
    return sortCalorieLogsNewestFirst(
      calorieLogs
        .filter((l) =>
          savedHistoryFilter === 'all' ? true : l.entryType === savedHistoryFilter
        )
        .filter((l) => {
          if (!q) return true;
          return (
            l.label.toLowerCase().includes(q) ||
            l.category.toLowerCase().includes(q) ||
            l.dateKey.includes(q) ||
            (l.portion || '').toLowerCase().includes(q) ||
            (l.notes || '').toLowerCase().includes(q)
          );
        })
    );
  }, [calorieLogs, savedFoodSearch, savedHistoryFilter]);

  const totalSavedLogsCount = calorieLogs.length;

  const groupedSavedHistoryLogs = useMemo(() => {
    const groupsByDate = new Map<string, CalorieLog[]>();
    for (const log of savedHistoryLogs) {
      const dk = log.dateKey.trim();
      const existing = groupsByDate.get(dk);
      if (existing) {
        existing.push(log);
      } else {
        groupsByDate.set(dk, [log]);
      }
    }
    return Array.from(groupsByDate.entries()).map(([dateKey, items]) => ({
      dateKey,
      items,
    }));
  }, [savedHistoryLogs]);

  const failedOrPendingSyncEntries = useMemo(() => {
    const entries: { logId: string; status: CalorieLogSyncStatus }[] = [];
    for (const [logId, status] of Object.entries(calorieSyncStates)) {
      if (status.state === 'failed' || status.state === 'pending') {
        entries.push({ logId, status });
      }
    }
    return entries;
  }, [calorieSyncStates]);

  const handleClearLogSpace = () => {
    const idsToHide = visibleDateLogs.map((l) => l.logId);
    if (idsToHide.length === 0) return;
    setClearedDisplayIds((prev) => Array.from(new Set([...prev, ...idsToHide])));
    setConfirmMistakeLogId(null);
  };

  const handleRestoreTodayLogSpace = () => {
    const dayIds = new Set(dateLogs.map((l) => l.logId));
    setClearedDisplayIds((prev) => prev.filter((id) => !dayIds.has(id)));
  };

  const handleConfirmDeleteMistake = (log: CalorieLog) => {
    clearSilentMealTimingForFood(log.dateKey, log.label);
    onDeleteCalorieLog(log.logId);
    setClearedDisplayIds((prev) => prev.filter((id) => id !== log.logId));
    setConfirmMistakeLogId(null);
    if (editingLogId === log.logId) {
      setEditingLogId(null);
      setEditError(null);
    }
  };

  useEffect(() => {
    if (!editFeedback) return;
    const timer = window.setTimeout(() => {
      setEditFeedback(null);
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [editFeedback]);

  const startEditLog = (log: CalorieLog) => {
    setConfirmMistakeLogId(null);
    setEditingLogId(log.logId);
    setEditLabel(log.label);
    setEditCalories(String(log.calories));
    setEditEntryType(log.entryType);
    setEditCategory(log.category);
    setEditPortion(log.portion || '');
    setEditDateKey(log.dateKey);
    setEditNotes(log.notes || '');
    setEditError(null);
    setEditFeedback(null);
  };

  useEffect(() => {
    if (!openSavedLogsRequest) return;
    setSavedHistoryFilter(openSavedLogsRequest.filter ?? 'all');
    setSavedFoodSearch('');
    setConfirmMistakeLogId(null);
    setShowSavedFoodIntake(true);
    if (openSavedLogsRequest.editLogId) {
      const target = calorieLogs.find(
        (l) => l.logId === openSavedLogsRequest.editLogId
      );
      if (target) {
        startEditLog(target);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSavedLogsRequest?.nonce]);

  const cancelEditLog = () => {
    setEditingLogId(null);
    setEditError(null);
  };

  const handleSaveEditedLog = (e: React.FormEvent, originalLog: CalorieLog) => {
    e.preventDefault();
    if (!onUpdateCalorieLog) return;

    const cleanLabel = editLabel.trim();
    if (!cleanLabel) {
      setEditError('Enter a meal or activity description.');
      return;
    }
    if (cleanLabel.length > 80) {
      setEditError('Description must be 80 characters or fewer.');
      return;
    }

    const parsedCalories = Number(editCalories);
    if (
      editCalories.trim() === '' ||
      !Number.isFinite(parsedCalories) ||
      parsedCalories < 0 ||
      parsedCalories > 15000
    ) {
      setEditError('Enter a valid calorie amount between 0 and 15,000 kcal.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDateKey)) {
      setEditError('Pick a valid date (YYYY-MM-DD).');
      return;
    }

    const cleanPortion = editPortion.trim();
    if (cleanPortion.length > 100) {
      setEditError('Portion details must be 100 characters or fewer.');
      return;
    }

    const cleanNotes = editNotes.trim();
    if (cleanNotes.length > 240) {
      setEditError('Notes must be 240 characters or fewer.');
      return;
    }

    const nextCategory: CalorieCategory =
      editEntryType === 'burn'
        ? 'Workout'
        : editCategory === 'Workout'
        ? 'Lunch'
        : editCategory;

    const updatedLog: CalorieLog = {
      ...originalLog,
      logId: originalLog.logId,
      ownerId: originalLog.ownerId,
      dateKey: editDateKey,
      label: cleanLabel,
      entryType: editEntryType,
      calories: Math.round(parsedCalories),
      category: nextCategory,
      portion: cleanPortion,
      notes: cleanNotes,
    };

    if (
      originalLog.label !== cleanLabel ||
      originalLog.dateKey !== editDateKey ||
      (originalLog.entryType === 'intake' && editEntryType === 'burn')
    ) {
      clearSilentMealTimingForFood(originalLog.dateKey, originalLog.label);
    }

    onUpdateCalorieLog(updatedLog);
    setEditFeedback(
      editDateKey !== originalLog.dateKey
        ? `Updated locally and moved to ${editDateKey}. Sync status appears on the record.`
        : 'Updated locally. Sync status appears below.'
    );
    setEditingLogId(null);
    setEditError(null);
  };

  const renderSyncBadge = (logId: string) => {
    const sync = calorieSyncStates[logId];
    if (!sync) return null;
    if (sync.state === 'synced') {
      return (
        <span className="text-[11px] font-medium text-[#284B38] dark:text-[#A8C2AA] shrink-0 whitespace-nowrap">
          Synced
        </span>
      );
    }
    if (sync.state === 'pending') {
      return (
        <span className="text-[11px] font-medium text-[#7E622B] dark:text-[#DBC189] shrink-0 whitespace-nowrap">
          Sync pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8F3F3F] dark:text-[#E2A9A9] shrink-0">
        <span>Sync failed</span>
        {onRetryCalorieLogSync && (
          <button
            type="button"
            onClick={() => onRetryCalorieLogSync(logId)}
            className="min-h-[44px] px-2 inline-flex items-center underline font-semibold hover:text-[#6E2D2D] dark:hover:text-[#F0CACA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F3F3F] rounded-full"
          >
            Retry
          </button>
        )}
      </span>
    );
  };

  const renderCalorieEditForm = (log: CalorieLog, allowEntryTypeToggle: boolean) => (
    <form
      key={log.logId}
      onSubmit={(e) => handleSaveEditedLog(e, log)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancelEditLog();
        }
      }}
      aria-label={`Edit ${log.label}`}
      className="rounded-2xl border border-[#284B38] dark:border-[#91AD94] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
        <span className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2">
          <Pencil
            className="w-3.5 h-3.5 text-[#284B38] dark:text-[#91AD94]"
            aria-hidden="true"
          />
          <span>Edit Record</span>
        </span>
        <button
          type="button"
          onClick={cancelEditLog}
          aria-label="Cancel editing"
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <label className="sm:col-span-8 block space-y-1.5">
          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
            Meal or activity description
          </span>
          <input
            type="text"
            value={editLabel}
            onChange={(e) => {
              setEditLabel(e.target.value);
              if (editError) setEditError(null);
            }}
            maxLength={80}
            autoFocus
            placeholder="e.g. Grilled chicken rice bowl"
            className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          />
        </label>

        <label className="sm:col-span-4 block space-y-1.5">
          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
            Calories (kcal)
          </span>
          <input
            type="number"
            min={0}
            max={15000}
            step="any"
            inputMode="decimal"
            value={editCalories}
            onChange={(e) => {
              setEditCalories(e.target.value);
              if (editError) setEditError(null);
            }}
            className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          />
        </label>

        <label className="sm:col-span-4 block space-y-1.5">
          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
            Date
          </span>
          <input
            type="date"
            value={editDateKey}
            onChange={(e) => {
              setEditDateKey(e.target.value);
              if (editError) setEditError(null);
            }}
            className="w-full min-h-[44px] px-3 py-2 text-xs font-mono rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          />
        </label>

        {allowEntryTypeToggle && (
          <label className="sm:col-span-4 block space-y-1.5">
            <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
              Entry type
            </span>
            <select
              value={editEntryType}
              onChange={(e) => {
                const nextType = e.target.value === 'burn' ? 'burn' : 'intake';
                setEditEntryType(nextType);
                setEditCategory((prev) =>
                  nextType === 'burn' ? 'Workout' : prev === 'Workout' ? 'Lunch' : prev
                );
              }}
              className="w-full min-h-[44px] px-3 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
            >
              <option value="intake">Meal taken</option>
              <option value="burn">Workout burned</option>
            </select>
          </label>
        )}

        <label className="sm:col-span-4 block space-y-1.5">
          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
            Category
          </span>
          <select
            value={editEntryType === 'burn' ? 'Workout' : editCategory}
            disabled={editEntryType === 'burn'}
            onChange={(e) => setEditCategory(e.target.value as CalorieCategory)}
            className="w-full min-h-[44px] px-3 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          >
            {editEntryType === 'burn' ? (
              <option value="Workout">Workout</option>
            ) : (
              <>
                <option value="Breakfast">Breakfast</option>
                <option value="Lunch">Lunch</option>
                <option value="Dinner">Dinner</option>
                <option value="Snack">Snack</option>
              </>
            )}
          </select>
        </label>

        <label
          className={`${
            allowEntryTypeToggle ? 'sm:col-span-12' : 'sm:col-span-4'
          } block space-y-1.5`}
        >
          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
            Portion / quantity (optional)
          </span>
          <input
            type="text"
            value={editPortion}
            onChange={(e) => {
              setEditPortion(e.target.value);
              if (editError) setEditError(null);
            }}
            maxLength={100}
            placeholder="e.g. 2 bowls, 150 g, 1 plate"
            className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          />
        </label>

        <label className="sm:col-span-12 block space-y-1.5">
          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
            Notes (optional)
          </span>
          <input
            type="text"
            value={editNotes}
            onChange={(e) => {
              setEditNotes(e.target.value);
              if (editError) setEditError(null);
            }}
            maxLength={240}
            placeholder="Extra context, sauce, or preparation note"
            className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
          />
        </label>
      </div>

      {editError && (
        <div
          role="alert"
          className="rounded-xl border border-[#8F3F3F]/35 bg-[#8F3F3F]/8 px-3 py-2.5 text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9] flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{editError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={cancelEditLog}
          className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-[#343B35] dark:text-[#F2F0E8] text-xs font-medium hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
        >
          Save Changes
        </button>
      </div>
    </form>
  );

  const caloriesTaken = useMemo(
    () =>
      dateLogs
        .filter((l) => l.entryType === 'intake')
        .reduce((acc, item) => acc + item.calories, 0),
    [dateLogs]
  );

  const extraWorkoutBurn = useMemo(
    () =>
      dateLogs
        .filter((l) => l.entryType === 'burn')
        .reduce((acc, item) => acc + item.calories, 0),
    [dateLogs]
  );

  const activeBurn = stepCaloriesBurnt + extraWorkoutBurn;
  const totalBurnt = activeBurn + (includeBmr ? normalized.bmr : 0);
  const netCalories = caloriesTaken - totalBurnt;

  const handleSaveMeasurements = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanWeight =
      normalized.weightKg <= 0
        ? 0
        : Math.min(400, Math.max(20, Math.round(normalized.weightKg * 10) / 10));
    const cleanHeight =
      normalized.heightCm <= 0
        ? 0
        : Math.min(260, Math.max(80, Math.round(normalized.heightCm * 10) / 10));
    const cleanWaist =
      normalized.waistCm <= 0
        ? 0
        : Math.min(250, Math.max(30, Math.round(normalized.waistCm * 10) / 10));
    const cleanHip =
      normalized.hipCm <= 0
        ? 0
        : Math.min(250, Math.max(40, Math.round(normalized.hipCm * 10) / 10));

    onSaveProfile({
      ...profile,
      weightKg: cleanWeight,
      heightCm: cleanHeight,
      waistCm: cleanWaist,
      hipCm: cleanHip,
      age: normalized.age,
      sex,
    });

    if (onRecordMeasurementHistory && (cleanWeight > 0 || cleanWaist > 0)) {
      const hM = cleanHeight > 0 ? cleanHeight / 100 : 0;
      const calcBmi =
        cleanWeight > 0 && hM > 0
          ? Math.round((cleanWeight / (hM * hM)) * 10) / 10
          : 0;
      const calcWhr =
        cleanWaist > 0 && cleanHip > 0
          ? Math.round((cleanWaist / cleanHip) * 100) / 100
          : 0;
      onRecordMeasurementHistory({
        dateKey: selectedDate,
        weightKg: cleanWeight,
        heightCm: cleanHeight,
        waistCm: cleanWaist,
        hipCm: cleanHip,
        bmi: calcBmi,
        whr: calcWhr,
        notes: 'Saved in Body Calculator',
      });
    }

    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const yesterdayDate = useMemo(
    () => shiftDateKey(selectedDate, -1),
    [selectedDate]
  );

  const mealSlot: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' =
    entryCategory === 'Workout' ? 'Lunch' : entryCategory;

  const resolveCurrentFormTiming = (): {
    dateKey: string;
    intakeStage: 'previous' | 'current';
    timingLabel: string;
  } => {
    if (intakeWhen === 'earlier_today') {
      return {
        dateKey: selectedDate,
        intakeStage: 'previous',
        timingLabel: `Earlier today · Missed ${mealSlot}`,
      };
    }
    if (intakeWhen === 'yesterday') {
      return {
        dateKey: yesterdayDate,
        intakeStage: 'previous',
        timingLabel: `Yesterday · Missed ${mealSlot}`,
      };
    }
    if (intakeWhen === 'custom_date') {
      const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(customIntakeDate)
        ? customIntakeDate
        : selectedDate;
      const isPrev = cleanDate !== selectedDate;
      return {
        dateKey: cleanDate,
        intakeStage: isPrev ? 'previous' : 'current',
        timingLabel: isPrev
          ? `${cleanDate} · Missed ${mealSlot}`
          : `Current · ${mealSlot}`,
      };
    }
    return {
      dateKey: selectedDate,
      intakeStage: 'current',
      timingLabel: `Current · ${mealSlot}`,
    };
  };

  const resetIntakeFields = () => {
    setEntryLabel('');
    setPortionCount('');
    setCustomPortionUnit('');
    setEntryCalories('');
  };

  const parsedIntakePreview = useMemo(
    () =>
      parseSmartMealInput({
        rawText: entryLabel,
        mainPortionCount: portionCount,
        mainPortionUnit: portionUnit,
        mainCustomUnit: customPortionUnit,
      }),
    [entryLabel, portionCount, portionUnit, customPortionUnit]
  );

  const handleQueueCurrentItem = () => {
    const food = entryLabel.trim();
    if (!food) {
      setEstimateError('Please enter what you ate before adding it to your meal queue.');
      return;
    }

    const timing = resolveCurrentFormTiming();
    const rawKnownKcal = entryCalories.trim();
    if (rawKnownKcal && (!Number.isFinite(Number(rawKnownKcal)) || Number(rawKnownKcal) <= 0)) {
      setEstimateError(
        'Leave calories blank for Sage to calculate, or enter a valid number above 0.'
      );
      return;
    }

    if (parsedIntakePreview.isSplit) {
      if (parsedIntakePreview.needsMainPortion) {
        const mainInfo = formatPortionParts(
          portionCount,
          portionUnit,
          customPortionUnit
        );
        if (!mainInfo) {
          setEstimateError(
            portionUnit === 'custom' && !customPortionUnit.trim()
              ? 'Please enter your portion unit (e.g. ladles, handfuls) and how many portions you had for the main dish.'
              : 'Portion is required for items without their own count (e.g. enter 4 for 4 serving spoons of Jollof rice).'
          );
          return;
        }
      }

      if (rawKnownKcal) {
        setEstimateError(
          'Clear the single calorie label field when adding multiple foods together so each food is calculated accurately.'
        );
        return;
      }

      const nowId = Date.now();
      const newItems: StagedIntakeItem[] = parsedIntakePreview.items.map((item, idx) => ({
        id: `q_${nowId}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        food: item.food,
        portionCount: item.portionCount !== null ? String(item.portionCount) : '',
        portionUnit: item.portionUnit,
        customUnit: item.customUnit,
        dateKey: timing.dateKey,
        category: mealSlot,
        intakeStage: timing.intakeStage,
        timingLabel: timing.timingLabel,
        knownCalories: '',
        caloriesScope: 'total',
        needsPortion: item.portionCount === null,
      }));

      setStagedItems((prev) => [...prev, ...newItems]);
      setEstimateError(null);
      setEstimateAuthAction(null);
      setLastSageEstimate(null);
      setOrganizationNote(
        `Split into ${newItems.length} separate foods below. Add more foods or click Calculate & Log All when ready.`
      );
      resetIntakeFields();
      return;
    }

    const portionInfo = formatPortionParts(
      portionCount,
      portionUnit,
      customPortionUnit
    );
    if (!portionInfo) {
      setEstimateError(
        portionUnit === 'custom' && !customPortionUnit.trim()
          ? 'Please enter your portion unit (e.g. ladles, handfuls) and how many portions you had.'
          : 'Portion is required — please enter how many portions or spoons you had.'
      );
      return;
    }

    const newItem: StagedIntakeItem = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      food,
      portionCount: String(portionInfo.count),
      portionUnit,
      customUnit: portionUnit === 'custom' ? customPortionUnit.trim() : '',
      dateKey: timing.dateKey,
      category: mealSlot,
      intakeStage: timing.intakeStage,
      timingLabel: timing.timingLabel,
      knownCalories: rawKnownKcal,
      caloriesScope,
      needsPortion: false,
    };

    setStagedItems((prev) => [...prev, newItem]);
    setEstimateError(null);
    setEstimateAuthAction(null);
    setLastSageEstimate(null);
    setOrganizationNote(
      'Items are organized by date and meal below. Add more foods or click Calculate & Log All when ready.'
    );
    resetIntakeFields();
  };

  const handleOrganizeWithSage = async () => {
    const text = multiOrganizerText.trim();
    if (!text) {
      setEstimateError(
        'Type or paste the foods you want Sage to organize (including any earlier meals you missed).'
      );
      return;
    }

    setOrganizingMeals(true);
    setEstimateError(null);
    setEstimateAuthAction(null);
    setLastSageEstimate(null);

    try {
      const organized = await organizeMealsWithSage({
        rawText: text,
        selectedDate,
        currentMealSlot: mealSlot,
      });

      const mapped: StagedIntakeItem[] = organized.items.map((item) => ({
        id: item.id,
        food: item.food,
        portionCount: item.portionCount > 0 ? String(item.portionCount) : '',
        portionUnit: item.portionUnit || 'spoons',
        customUnit: item.customUnit || '',
        dateKey: item.dateKey || selectedDate,
        category: item.category || mealSlot,
        intakeStage: item.intakeStage,
        timingLabel: item.timingLabel,
        knownCalories:
          item.knownCalories && item.knownCalories > 0
            ? String(item.knownCalories)
            : '',
        caloriesScope: item.caloriesScope || 'total',
        needsPortion: item.needsPortion || item.portionCount <= 0,
      }));

      setStagedItems((prev) => [...prev, ...mapped]);
      setOrganizationNote(organized.organizationNote);
      setMultiOrganizerText('');
      setShowMultiOrganizer(false);
    } catch (err) {
      if (err instanceof SageAuthRequiredError) {
        setEstimateAuthAction(err.reason);
      }
      setEstimateError(
        err instanceof Error
          ? err.message
          : 'Unable to organize your meals with Sage right now.'
      );
    } finally {
      setOrganizingMeals(false);
    }
  };

  const updateStagedItem = (id: string, patch: Partial<StagedIntakeItem>) => {
    setStagedItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const next = { ...item, ...patch };
        if (patch.portionCount !== undefined) {
          const parsed = Number(patch.portionCount);
          next.needsPortion = !Number.isFinite(parsed) || parsed <= 0;
        }
        if (patch.dateKey !== undefined || patch.category !== undefined) {
          const isPrev =
            next.dateKey !== selectedDate || next.intakeStage === 'previous';
          next.intakeStage = isPrev ? 'previous' : 'current';
          next.timingLabel = isPrev
            ? `${
                next.dateKey === selectedDate
                  ? 'Earlier today'
                  : next.dateKey === yesterdayDate
                  ? 'Yesterday'
                  : next.dateKey
              } · Missed ${next.category}`
            : `Current · ${next.category}`;
        }
        return next;
      })
    );
  };

  const removeStagedItem = (id: string) => {
    setStagedItems((prev) => prev.filter((item) => item.id !== id));
  };

  const organizedStagedGroups = useMemo(() => {
    if (stagedItems.length === 0) return [];
    const sorted = [...stagedItems].sort((a, b) => {
      if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
      if (a.intakeStage !== b.intakeStage) {
        return a.intakeStage === 'previous' ? -1 : 1;
      }
      return (MEAL_ORDER[a.category] ?? 3) - (MEAL_ORDER[b.category] ?? 3);
    });

    const groups: Array<{
      key: string;
      heading: string;
      stage: 'previous' | 'current';
      dateKey: string;
      items: StagedIntakeItem[];
    }> = [];

    for (const item of sorted) {
      const dateHeading =
        item.dateKey === selectedDate
          ? 'Selected Day'
          : item.dateKey === yesterdayDate
          ? `Yesterday (${item.dateKey})`
          : item.dateKey;
      const stageHeading =
        item.intakeStage === 'previous' ? 'Previous / Missed Intake' : 'Current Intake';
      const key = `${item.dateKey}::${item.intakeStage}::${item.category}`;
      const existing = groups.find((g) => g.key === key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.push({
          key,
          heading: `${dateHeading} · ${item.category} (${stageHeading})`,
          stage: item.intakeStage,
          dateKey: item.dateKey,
          items: [item],
        });
      }
    }
    return groups;
  }, [stagedItems, selectedDate, yesterdayDate]);

  const missingPortionCount = useMemo(
    () =>
      stagedItems.filter(
        (item) =>
          !formatPortionParts(item.portionCount, item.portionUnit, item.customUnit)
      ).length,
    [stagedItems]
  );

  const runBatchCalculationAndLog = async () => {
    if (stagedItems.length === 0) return;

    if (entryLabel.trim()) {
      setEstimateError(
        `You still have "${entryLabel.trim()}" in the box above — click "+ Queue" to include it in your organized list, or clear it first.`
      );
      return;
    }

    if (missingPortionCount > 0) {
      setEstimateError(
        `${missingPortionCount} organized item${
          missingPortionCount === 1 ? ' still needs' : 's still need'
        } a portion count before Sage can calculate calories.`
      );
      return;
    }

    const batchPayload: BatchCalorieRequestItem[] = [];
    const metaById = new Map<
      string,
      {
        dateKey: string;
        category: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
        portionText: string;
        intakeStage: 'previous' | 'current';
        timingLabel: string;
      }
    >();

    for (const item of stagedItems) {
      const food = item.food.trim();
      const portionInfo = formatPortionParts(
        item.portionCount,
        item.portionUnit,
        item.customUnit
      );
      if (!food || !portionInfo) {
        setEstimateError(
          `Please make sure "${item.food || 'every item'}" has both a food name and valid portion.`
        );
        return;
      }
      const rawKnown = item.knownCalories.trim();
      const knownCalories =
        rawKnown && Number.isFinite(Number(rawKnown)) && Number(rawKnown) > 0
          ? Number(rawKnown)
          : undefined;

      batchPayload.push({
        id: item.id,
        food,
        portion: portionInfo.text,
        portionCount: portionInfo.count,
        portionUnit: portionInfo.unit,
        category: item.category,
        dateKey: item.dateKey,
        timingLabel: item.timingLabel,
        knownCalories,
        caloriesScope: item.caloriesScope,
      });

      metaById.set(item.id, {
        dateKey: item.dateKey,
        category: item.category,
        portionText: portionInfo.text,
        intakeStage: item.intakeStage,
        timingLabel: item.timingLabel,
      });
    }

    setEstimatingCalories(true);
    setEstimateError(null);
    setEstimateAuthAction(null);
    setLastSageEstimate(null);

    try {
      const results = await estimateBatchCaloriesWithSage(batchPayload);
      let totalKcal = 0;
      const dateTotals = new Map<string, number>();

      for (const resItem of results) {
        const meta = metaById.get(resItem.id);
        if (!meta) continue;
        const prefix =
          meta.intakeStage === 'previous' ? `[${meta.timingLabel}] ` : '';
        recordSilentMealTimingIfCurrent({
          dateKey: meta.dateKey,
          food: resItem.normalizedFoodLabel,
          category: meta.category,
          intakeStage: meta.intakeStage,
        });
        onAddCalorieLog({
          dateKey: meta.dateKey,
          label: resItem.normalizedFoodLabel.slice(0, 80),
          entryType: 'intake',
          calories: resItem.estimatedCalories,
          category: meta.category,
          portion: meta.portionText.slice(0, 100),
          notes: `${prefix}${resItem.portionSummary}`.slice(0, 240),
        });
        totalKcal += resItem.estimatedCalories;
        dateTotals.set(
          meta.dateKey,
          (dateTotals.get(meta.dateKey) || 0) + resItem.estimatedCalories
        );
      }

      const breakdownParts = Array.from(dateTotals.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([dk, kcal]) =>
          dk === selectedDate
            ? `${dk} (active day): ${kcal} kcal`
            : `${dk} (earlier missed): ${kcal} kcal`
        );

      setLastSageEstimate({
        label: `${results.length} organized food${results.length === 1 ? '' : 's'}`,
        calories: totalKcal,
        summary: `Calculated & saved across ${breakdownParts.join(' · ')}.`,
        confidence: 'high',
      });
      triggerAddedFeedback('batch', 'Added');
      setStagedItems([]);
      setOrganizationNote(null);
    } catch (err) {
      if (err instanceof SageAuthRequiredError) {
        setEstimateAuthAction(err.reason);
      }
      setEstimateError(
        err instanceof Error
          ? err.message
          : 'Unable to calculate organized meals with Sage right now.'
      );
    } finally {
      setEstimatingCalories(false);
    }
  };

  const runIntakeCalculationAndLog = async () => {
    if (stagedItems.length > 0 && !entryLabel.trim()) {
      await runBatchCalculationAndLog();
      return;
    }

    const food = entryLabel.trim();
    if (!food) {
      setEstimateError('Please enter what you ate so Sage can calculate your calories.');
      return;
    }

    const timing = resolveCurrentFormTiming();
    const notePrefix =
      timing.intakeStage === 'previous' ? `[${timing.timingLabel}] ` : '';
    const rawKnownKcal = entryCalories.trim();

    if (parsedIntakePreview.isSplit) {
      if (parsedIntakePreview.needsMainPortion) {
        const mainInfo = formatPortionParts(
          portionCount,
          portionUnit,
          customPortionUnit
        );
        if (!mainInfo) {
          setEstimateError(
            portionUnit === 'custom' && !customPortionUnit.trim()
              ? 'Please enter your portion unit (e.g. ladles, handfuls) and how many portions you had for the main dish.'
              : 'Portion is required for items without their own count (e.g. enter 4 for 4 serving spoons of Jollof rice).'
          );
          return;
        }
      }

      if (rawKnownKcal) {
        setEstimateError(
          'Single label calories only apply to one food at a time. Clear the calories field so Sage can calculate each item separately.'
        );
        return;
      }

      const nowId = Date.now();
      const batchPayload: BatchCalorieRequestItem[] = [];
      const portionById = new Map<string, string>();
      for (let idx = 0; idx < parsedIntakePreview.items.length; idx++) {
        const item = parsedIntakePreview.items[idx];
        const info = formatPortionParts(
          item.portionCount ?? '',
          item.portionUnit,
          item.customUnit
        );
        if (!info) {
          setEstimateError(`Could not read portion for "${item.food}". Please check its quantity.`);
          return;
        }
        const id = `split_${nowId}_${idx}`;
        batchPayload.push({
          id,
          food: item.food,
          portion: info.text,
          portionCount: info.count,
          portionUnit: info.unit,
          category: mealSlot,
          dateKey: timing.dateKey,
          timingLabel: timing.timingLabel,
          caloriesScope: 'total',
        });
        portionById.set(id, info.text);
      }

      setEstimateError(null);
      setEstimateAuthAction(null);
      setLastSageEstimate(null);
      setEstimatingCalories(true);
      try {
        const results = await estimateBatchCaloriesWithSage(batchPayload);
        let totalKcal = 0;
        const summaryParts: string[] = [];

        for (const resItem of results) {
          const itemPortion = portionById.get(resItem.id) || '';
          const cleanLabel = resItem.normalizedFoodLabel.slice(0, 80);
          recordSilentMealTimingIfCurrent({
            dateKey: timing.dateKey,
            food: cleanLabel,
            category: mealSlot,
            intakeStage: timing.intakeStage,
          });
          onAddCalorieLog({
            dateKey: timing.dateKey,
            label: cleanLabel,
            entryType: 'intake',
            calories: resItem.estimatedCalories,
            category: mealSlot,
            portion: itemPortion.slice(0, 100),
            notes: `${notePrefix}${resItem.portionSummary}`.slice(0, 240),
          });
          totalKcal += resItem.estimatedCalories;
          summaryParts.push(`${cleanLabel}: ${resItem.estimatedCalories} kcal`);
        }

        const breakdownText = summaryParts.join(' · ');
        setLastSageEstimate({
          label: `${results.length} separate foods logged`,
          calories: totalKcal,
          summary:
            timing.dateKey !== selectedDate
              ? `Saved to ${timing.dateKey} (${timing.timingLabel}) — ${breakdownText}`
              : breakdownText,
          confidence: 'high',
        });
        triggerAddedFeedback('intake', 'Added');
        resetIntakeFields();
      } catch (err) {
        if (err instanceof SageAuthRequiredError) {
          setEstimateAuthAction(err.reason);
        }
        setEstimateError(
          err instanceof Error
            ? err.message
            : 'Unable to calculate these foods separately right now.'
        );
      } finally {
        setEstimatingCalories(false);
      }
      return;
    }

    const portionInfo = formatPortionParts(
      portionCount,
      portionUnit,
      customPortionUnit
    );
    if (!portionInfo) {
      setEstimateError(
        portionUnit === 'custom' && !customPortionUnit.trim()
          ? 'Please enter your portion unit (e.g. ladles, handfuls) and how many portions you had.'
          : 'Portion is required — please enter how many portions or spoons you had.'
      );
      return;
    }

    setEstimateError(null);
    setEstimateAuthAction(null);
    setLastSageEstimate(null);

    if (rawKnownKcal) {
      const parsedKnown = Number(rawKnownKcal);
      if (!Number.isFinite(parsedKnown) || parsedKnown <= 0) {
        setEstimateError('Leave calories blank for Sage to calculate, or enter a valid number above 0.');
        return;
      }
      const perUnitKcal = Math.min(15000, parsedKnown);
      const totalKcal =
        caloriesScope === 'per_portion'
          ? Math.min(15000, Math.max(1, Math.round(perUnitKcal * portionInfo.count)))
          : Math.min(15000, Math.max(1, Math.round(perUnitKcal)));

      const cleanLabel = `${food} (${portionInfo.text})`.slice(0, 80);
      const summary =
        caloriesScope === 'per_portion'
          ? `${Math.round(perUnitKcal)} kcal per portion × ${portionInfo.text} = ${totalKcal} kcal (from food label).`
          : `${totalKcal} kcal total logged for ${portionInfo.text} (from food label).`;

      recordSilentMealTimingIfCurrent({
        dateKey: timing.dateKey,
        food: cleanLabel,
        category: mealSlot,
        intakeStage: timing.intakeStage,
      });

      onAddCalorieLog({
        dateKey: timing.dateKey,
        label: cleanLabel,
        entryType: 'intake',
        calories: totalKcal,
        category: mealSlot,
        portion: portionInfo.text.slice(0, 100),
        notes: `${notePrefix}${summary}`.slice(0, 240),
      });

      setLastSageEstimate({
        label: cleanLabel,
        calories: totalKcal,
        summary:
          timing.dateKey !== selectedDate
            ? `Saved to ${timing.dateKey} (${timing.timingLabel}) — ${summary}`
            : summary,
        confidence: 'high',
      });
      triggerAddedFeedback('intake', 'Added');
      resetIntakeFields();
      return;
    }

    setEstimatingCalories(true);
    try {
      const estimate = await estimateFoodCaloriesWithSage({
        food,
        portion: portionInfo.text,
        portionCount: portionInfo.count,
        portionUnit: portionInfo.unit,
        category: mealSlot,
      });

      const cleanLabel = estimate.normalizedFoodLabel.slice(0, 80);
      recordSilentMealTimingIfCurrent({
        dateKey: timing.dateKey,
        food: cleanLabel,
        category: mealSlot,
        intakeStage: timing.intakeStage,
      });

      onAddCalorieLog({
        dateKey: timing.dateKey,
        label: cleanLabel,
        entryType: 'intake',
        calories: estimate.estimatedCalories,
        category: mealSlot,
        portion: portionInfo.text.slice(0, 100),
        notes: `${notePrefix}${estimate.portionSummary}`.slice(0, 240),
      });

      setLastSageEstimate({
        label: cleanLabel,
        calories: estimate.estimatedCalories,
        summary:
          timing.dateKey !== selectedDate
            ? `Saved to ${timing.dateKey} (${timing.timingLabel}) — ${estimate.portionSummary}`
            : estimate.portionSummary,
        confidence: estimate.confidence,
      });
      triggerAddedFeedback('intake', 'Added');
      resetIntakeFields();
    } catch (err) {
      if (err instanceof SageAuthRequiredError) {
        setEstimateAuthAction(err.reason);
      }
      setEstimateError(
        err instanceof Error
          ? err.message
          : 'Unable to calculate calories with Sage right now.'
      );
    } finally {
      setEstimatingCalories(false);
    }
  };

  const handleAddEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (entryType === 'intake') {
      if (stagedItems.length > 0 && entryLabel.trim()) {
        handleQueueCurrentItem();
        return;
      }
      void runIntakeCalculationAndLog();
      return;
    }

    const kcal = Math.round(Number(entryCalories) || 0);
    const trimmedWorkout = entryLabel.trim();
    if (kcal <= 0 || !trimmedWorkout) return;

    onAddCalorieLog({
      dateKey: selectedDate,
      label: trimmedWorkout.slice(0, 80),
      entryType: 'burn',
      calories: Math.min(15000, kcal),
      category: 'Workout',
      portion: '',
      notes: '',
    });
    setEntryLabel('');
    setEntryCalories('');
    setEstimateError(null);
    setLastSageEstimate(null);
    triggerAddedFeedback('workout', 'Added');
  };

  const showBmiSection = section === 'all' || section === 'bmi';
  const showCaloriesSection = section === 'all' || section === 'calories';

  return (
    <section id="body-metrics-calculator" className="space-y-6">
      {/* 1. Body Measurements Overview & Form */}
      {showBmiSection && (
      <div className="space-y-6">
        {/* Editorial Header & Unit Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
              Body Measurements
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
              BMI, waist-to-hip ratio, and resting metabolic rate calculated live.
            </p>
          </div>

          <div
            role="group"
            aria-label="Measurement units"
            className="inline-flex p-1 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#ECEAE0]/70 dark:bg-[#1E2C23] self-start sm:self-auto"
          >
            <button
              type="button"
              aria-pressed={unit === 'metric'}
              onClick={() => switchUnit('metric')}
              className={`min-h-[44px] px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                unit === 'metric'
                  ? 'bg-[#284B38] text-[#F6F5EF]'
                  : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
              }`}
            >
              Metric (kg/cm)
            </button>
            <button
              type="button"
              aria-pressed={unit === 'imperial'}
              onClick={() => switchUnit('imperial')}
              className={`min-h-[44px] px-4 rounded-full text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                unit === 'imperial'
                  ? 'bg-[#284B38] text-[#F6F5EF]'
                  : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
              }`}
            >
              Imperial (lb/in)
            </button>
          </div>
        </div>

        {/* Open Hairline-Divided Readout Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
          <div className="py-4 sm:py-5 sm:pr-6 flex sm:block items-baseline justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                BMI
              </div>
              <div className="mt-1 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                {normalized.bmi > 0 ? normalized.bmi.toFixed(1) : '--'}
              </div>
            </div>
            <div className={`sm:mt-1.5 text-xs font-medium ${normalized.bmiTone}`}>
              {normalized.bmiLabel}
            </div>
          </div>

          <div className="py-4 sm:py-5 sm:px-6 flex sm:block items-baseline justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                Waist-to-Hip (WHR)
              </div>
              <div className="mt-1 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                {normalized.whr > 0 ? normalized.whr.toFixed(2) : '--'}
              </div>
            </div>
            <div className={`sm:mt-1.5 text-xs font-medium ${normalized.whrTone}`}>
              {normalized.whrLabel}
            </div>
          </div>

          <div className="py-4 sm:py-5 sm:pl-6 flex sm:block items-baseline justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#525F54] dark:text-[#A9B7AA]">
                Resting BMR
              </div>
              <div className="mt-1 font-mono tabular-nums text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                {normalized.bmr > 0 ? normalized.bmr.toLocaleString() : '--'}
              </div>
            </div>
            <div className="sm:mt-1.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
              kcal / day · Mifflin-St Jeor
            </div>
          </div>
        </div>

        {/* Calm Measurement Entry Surface */}
        <form
          onSubmit={handleSaveMeasurements}
          className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-6 space-y-5"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Weight ({unit === 'metric' ? 'kg' : 'lbs'})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={0}
                max={800}
                value={weightInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setWeightInput(val);
                  canonicalMetricsRef.current.weightKg = toCanonicalMetric(
                    val,
                    unit,
                    'weight'
                  );
                }}
                className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Height ({unit === 'metric' ? 'cm' : 'in'})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={0}
                max={260}
                value={heightInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setHeightInput(val);
                  canonicalMetricsRef.current.heightCm = toCanonicalMetric(
                    val,
                    unit,
                    'length'
                  );
                }}
                className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Age (yrs)
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={120}
                value={ageInput}
                onChange={(e) => setAgeInput(e.target.value)}
                className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Waist ({unit === 'metric' ? 'cm' : 'in'})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={0}
                max={250}
                value={waistInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setWaistInput(val);
                  canonicalMetricsRef.current.waistCm = toCanonicalMetric(
                    val,
                    unit,
                    'length'
                  );
                }}
                className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Hip ({unit === 'metric' ? 'cm' : 'in'})
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={0}
                max={250}
                value={hipInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setHipInput(val);
                  canonicalMetricsRef.current.hipCm = toCanonicalMetric(
                    val,
                    unit,
                    'length'
                  );
                }}
                className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                Gender
              </span>
              <select
                value={sex}
                onChange={(e) =>
                  setSex(e.target.value as 'male' | 'female' | 'non-binary')
                }
                className="w-full min-h-[48px] px-3.5 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="non-binary">Non-binary</option>
              </select>
            </label>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
            <div className="min-h-[20px] flex items-center gap-1.5 text-xs font-medium text-[#284B38] dark:text-[#A8C2AA]" aria-live="polite">
              {savedNotice && (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Body measurements saved &amp; synced.</span>
                </>
              )}
            </div>
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[48px] px-6 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-offset-[#132018] dark:focus-visible:ring-[#91AD94]"
            >
              Save Measurements
            </button>
          </div>
        </form>
      </div>
      )}

      {/* 2. Meals & Calories Food Journal */}
      {showCaloriesSection && (
      <div className="space-y-8">
        {/* Editorial Energy Balance Header */}
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                Meals &amp; Calories
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
                {formatDateShort(selectedDate)}
                <span aria-hidden="true"> · </span>
                <span>Simple food journal alongside your daily burn</span>
              </p>
            </div>

            <label className="min-h-[44px] px-3.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] inline-flex items-center gap-2.5 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] cursor-pointer self-start sm:self-auto hover:border-[#78977B] transition-colors">
              <input
                type="checkbox"
                checked={includeBmr}
                onChange={(e) => setIncludeBmr(e.target.checked)}
                className="w-4 h-4 rounded border-[#78977B] text-[#284B38] focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
              />
              <span>Include Resting BMR</span>
            </label>
          </div>

          {/* Unboxed Hairline Intake / Burn / Net Strip */}
          <div className="grid grid-cols-3 divide-x divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B] py-5">
            <div className="pr-3 sm:pr-6">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Intake
              </div>
              <div className="mt-1 font-mono tabular-nums text-xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
                {caloriesTaken.toLocaleString()}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                kcal eaten
              </div>
            </div>

            <div className="px-3 sm:px-6">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Burn
              </div>
              <div className="mt-1 font-mono tabular-nums text-xl sm:text-3xl font-semibold tracking-[-0.02em] text-[#284B38] dark:text-[#A8C2AA]">
                {totalBurnt.toLocaleString()}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA] tabular-nums">
                {stepCaloriesBurnt} steps + {extraWorkoutBurn} workout
                {includeBmr && normalized.bmr > 0
                  ? ` + ${normalized.bmr.toLocaleString()} BMR`
                  : ''}
              </div>
            </div>

            <div className="pl-3 sm:pl-6">
              <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#525F54] dark:text-[#A9B7AA]">
                Net
              </div>
              <div
                className={`mt-1 font-mono tabular-nums text-xl sm:text-3xl font-semibold tracking-[-0.02em] ${
                  netCalories <= 0
                    ? 'text-[#284B38] dark:text-[#A8C2AA]'
                    : 'text-[#7E622B] dark:text-[#DBC189]'
                }`}
              >
                {netCalories > 0
                  ? `+${netCalories.toLocaleString()}`
                  : netCalories.toLocaleString()}
              </div>
              <div className="mt-0.5 text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                {netCalories <= 0 ? 'Deficit' : 'Surplus'}
              </div>
            </div>
          </div>
        </div>

        {/* Simple Everyday Logger */}
        <form onSubmit={handleAddEntry} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23]">
              <button
                type="button"
                onClick={() => {
                  setEntryType('intake');
                  setEntryCategory('Lunch');
                  setEstimateError(null);
                }}
                aria-pressed={entryType === 'intake'}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                  entryType === 'intake'
                    ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] shadow-xs'
                    : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                }`}
              >
                Meal Taken
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryType('burn');
                  setEntryCategory('Workout');
                  setEstimateError(null);
                  setLastSageEstimate(null);
                }}
                aria-pressed={entryType === 'burn'}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                  entryType === 'burn'
                    ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] shadow-xs'
                    : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                }`}
              >
                Workout Burn
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {addedFeedback?.target === 'quick' && (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] animate-terra-fade-in"
                >
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{addedFeedback.text}</span>
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  onAddCalorieLog({
                    dateKey: selectedDate,
                    label:
                      entryType === 'intake'
                        ? 'Balanced Meal (1 balanced plate)'
                        : '30m Brisk Run',
                    entryType,
                    calories: entryType === 'intake' ? 450 : 280,
                    category: entryType === 'intake' ? 'Lunch' : 'Workout',
                    portion: entryType === 'intake' ? '1 balanced plate' : '',
                    notes:
                      entryType === 'intake'
                        ? 'Standard balanced meal portion'
                        : '',
                  });
                  triggerAddedFeedback('quick', 'Added');
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] hover:text-[#284B38] dark:hover:text-[#F2F0E8] hover:border-[#78977B] tabular-nums whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                {entryType === 'intake' ? 'Quick: +450 kcal meal' : 'Quick: +280 kcal run'}
              </button>
            </div>
          </div>

          {entryType === 'intake' ? (
            <div className="space-y-4">
              {/* Primary 3-Field Flow: Food Name + Portion + Calculate & Log */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <label className="sm:col-span-6 block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                    What did you eat?
                  </span>
                  <input
                    type="text"
                    required={stagedItems.length === 0}
                    value={entryLabel}
                    onChange={(e) => setEntryLabel(e.target.value)}
                    placeholder="e.g. Jollof rice, Oatmeal, Biscuits"
                    aria-label="Food eaten"
                    className="w-full min-h-[48px] px-3.5 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/70 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                </label>

                <label className="sm:col-span-3 block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                    Portions
                  </span>
                  <input
                    type="number"
                    required={
                      (stagedItems.length === 0 || Boolean(entryLabel.trim())) &&
                      !(parsedIntakePreview.isSplit && parsedIntakePreview.allHaveInlinePortions)
                    }
                    min={0.25}
                    max={5000}
                    step="any"
                    value={portionCount}
                    onChange={(e) => setPortionCount(e.target.value)}
                    placeholder="e.g. 2"
                    aria-label="Number of portions (required)"
                    className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/70 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                </label>

                <label className="sm:col-span-3 block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                    Unit
                  </span>
                  <select
                    aria-label="Portion unit"
                    value={portionUnit}
                    onChange={(e) => setPortionUnit(e.target.value)}
                    className="w-full min-h-[48px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  >
                    {PORTION_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u === 'spoons'
                          ? 'spoons (tbsp)'
                          : u === 'custom'
                          ? 'other unit...'
                          : u}
                      </option>
                    ))}
                  </select>
                </label>

                {portionUnit === 'custom' && (
                  <label className="sm:col-span-12 block space-y-1.5">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Custom portion unit
                    </span>
                    <input
                      type="text"
                      required
                      value={customPortionUnit}
                      onChange={(e) => setCustomPortionUnit(e.target.value)}
                      placeholder="e.g. ladles, handfuls, scoops"
                      aria-label="Custom portion unit"
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                    />
                  </label>
                )}
              </div>

              {parsedIntakePreview.isSplit && (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-xl border border-[#78977B]/45 bg-[#78977B]/10 px-3.5 py-2.5 text-xs text-[#284B38] dark:text-[#A8C2AA] space-y-1"
                >
                  <div className="font-semibold">
                    Detected {parsedIntakePreview.items.length} separate foods — each will be calculated and saved separately:
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#343B35] dark:text-[#F2F0E8]">
                    {parsedIntakePreview.items.map((item, idx) => (
                      <span key={`${item.food}_${idx}`} className="tabular-nums">
                        <span className="font-medium">{item.food}</span>
                        <span className="text-[#525F54] dark:text-[#A9B7AA]">
                          {' · '}
                          {item.portionText || 'needs portion'}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                  type="submit"
                  disabled={estimatingCalories}
                  className="min-h-[48px] px-6 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  {estimatingCalories ? (
                    <>
                      <SageLoadingMotion variant="compact" />
                      <span>Calculating...</span>
                    </>
                  ) : stagedItems.length > 0 && entryLabel.trim() ? (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>
                        {parsedIntakePreview.isSplit
                          ? `Add ${parsedIntakePreview.items.length} items to Queue`
                          : 'Add to Queue'}
                      </span>
                    </>
                  ) : !parsedIntakePreview.isSplit && entryCalories.trim() && Number(entryCalories) > 0 ? (
                    <>
                      <Plus className="w-4 h-4" />
                      <span>
                        {Number(portionCount) > 0 && caloriesScope === 'per_portion'
                          ? `Log ${Math.min(
                              15000,
                              Math.max(
                                1,
                                Math.round(Number(entryCalories) * Number(portionCount))
                              )
                            )} kcal`
                          : `Log ${Math.min(
                              15000,
                              Math.max(1, Math.round(Number(entryCalories)))
                            )} kcal`}
                      </span>
                    </>
                  ) : (
                    <>
                      <img
                        src={SAGE_PORTRAIT_IMAGE.src}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                      />
                      <span>
                        {parsedIntakePreview.isSplit
                          ? `Calculate & Log ${parsedIntakePreview.items.length} items`
                          : 'Calculate & Log'}
                      </span>
                    </>
                  )}
                </button>

                {addedFeedback?.target === 'intake' ? (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] animate-terra-fade-in"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Added — enter a fresh meal whenever ready.</span>
                  </span>
                ) : (
                  <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Sage estimates calories from your portion automatically.
                  </span>
                )}
              </div>

              {/* Progressive Disclosure Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowOptionalMealDetails((v) => !v)}
                  aria-expanded={showOptionalMealDetails}
                  aria-controls="optional-meal-details"
                  className={`min-h-[44px] px-3.5 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                    showOptionalMealDetails
                      ? 'border-[#284B38] dark:border-[#91AD94] bg-[#ECEAE0] dark:bg-[#1E2C23] text-[#284B38] dark:text-[#F2F0E8]'
                      : 'border-[#DEDCCF] dark:border-[#24352B] text-[#525F54] dark:text-[#A9B7AA] hover:border-[#78977B] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                  }`}
                >
                  <span>
                    Timing, category &amp; label
                    {entryCalories.trim() ? ` · ${entryCalories.trim()} kcal` : ''}
                    {intakeWhen !== 'current'
                      ? ` · ${
                          intakeWhen === 'earlier_today'
                            ? 'Earlier'
                            : intakeWhen === 'yesterday'
                            ? 'Yesterday'
                            : customIntakeDate
                        }`
                      : ''}
                  </span>
                  {showOptionalMealDetails ? (
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMultiOrganizer((v) => !v);
                    setEstimateError(null);
                  }}
                  aria-expanded={showMultiOrganizer}
                  aria-controls="multi-meal-organizer"
                  className={`min-h-[44px] px-3.5 py-2 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                    showMultiOrganizer
                      ? 'border-[#284B38] dark:border-[#91AD94] bg-[#ECEAE0] dark:bg-[#1E2C23] text-[#284B38] dark:text-[#F2F0E8]'
                      : 'border-[#DEDCCF] dark:border-[#24352B] text-[#525F54] dark:text-[#A9B7AA] hover:border-[#78977B] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                  }`}
                >
                  <ListPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>Organize Multiple / Missed Meals</span>
                </button>
              </div>

              {/* Expanded Optional Meal Details: Category, Timing/Backdating, Label Calories, Queue */}
              {showOptionalMealDetails && (
                <div
                  id="optional-meal-details"
                  className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <label className="sm:col-span-4 block space-y-1.5">
                      <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                        Meal category
                      </span>
                      <select
                        aria-label="Meal category"
                        value={mealSlot}
                        onChange={(e) =>
                          setEntryCategory(e.target.value as CalorieCategory)
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                      >
                        <option value="Breakfast">Breakfast</option>
                        <option value="Lunch">Lunch</option>
                        <option value="Dinner">Dinner</option>
                        <option value="Snack">Snack</option>
                      </select>
                    </label>

                    <label className="sm:col-span-4 block space-y-1.5">
                      <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                        When did you eat?
                      </span>
                      <select
                        aria-label="When did you eat this meal?"
                        value={intakeWhen}
                        onChange={(e) =>
                          setIntakeWhen(e.target.value as IntakeTimingMode)
                        }
                        className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                      >
                        <option value="current">
                          Current intake ({selectedDate})
                        </option>
                        <option value="earlier_today">
                          Missed earlier today ({selectedDate})
                        </option>
                        <option value="yesterday">
                          Missed yesterday ({yesterdayDate})
                        </option>
                        <option value="custom_date">
                          Missed earlier date...
                        </option>
                      </select>
                    </label>

                    {intakeWhen === 'custom_date' && (
                      <label className="sm:col-span-4 block space-y-1.5">
                        <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                          Earlier date
                        </span>
                        <input
                          type="date"
                          aria-label="Earlier meal date"
                          max={selectedDate}
                          value={customIntakeDate}
                          onChange={(e) => setCustomIntakeDate(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 text-sm font-mono rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                        />
                      </label>
                    )}

                    <label
                      className={`${
                        intakeWhen === 'custom_date'
                          ? entryCalories.trim()
                            ? 'sm:col-span-6'
                            : 'sm:col-span-12'
                          : 'sm:col-span-4'
                      } block space-y-1.5`}
                    >
                      <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                        Optional label calories (kcal)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={15000}
                        value={entryCalories}
                        onChange={(e) => setEntryCalories(e.target.value)}
                        placeholder="Leave blank for Sage"
                        aria-label="Optional calories from packaged or processed food"
                        className="w-full min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                      />
                    </label>

                    {entryCalories.trim() && (
                      <label
                        className={`${
                          intakeWhen === 'custom_date'
                            ? 'sm:col-span-6'
                            : 'sm:col-span-4'
                        } block space-y-1.5`}
                      >
                        <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                          How calories apply
                        </span>
                        <select
                          aria-label="How entered calories apply to your portion"
                          value={caloriesScope}
                          onChange={(e) =>
                            setCaloriesScope(
                              e.target.value === 'total' ? 'total' : 'per_portion'
                            )
                          }
                          className="w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                        >
                          <option value="per_portion">kcal per portion</option>
                          <option value="total">total kcal</option>
                        </select>
                      </label>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#DEDCCF] dark:border-[#24352B]">
                    <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      Logging several items? Stage them together before calculating.
                    </span>
                    <button
                      type="button"
                      onClick={handleQueueCurrentItem}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] hover:border-[#78977B] text-[#284B38] dark:text-[#F2F0E8] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      <span>Add to Organized Queue</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Expanded Multi / Missed Meals Organizer */}
              {showMultiOrganizer && (
                <div
                  id="multi-meal-organizer"
                  className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs text-[#343B35] dark:text-[#F2F0E8] leading-relaxed">
                      <span className="font-semibold">
                        Organize mixed or forgotten meals before calculating:
                      </span>{' '}
                      list everything together (e.g. yesterday&apos;s missed meal +
                      today&apos;s foods) and Sage will group each food with its date,
                      meal slot, and portions first.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowMultiOrganizer(false)}
                      aria-label="Close multi-meal organizer"
                      className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={multiOrganizerText}
                    onChange={(e) => setMultiOrganizerText(e.target.value)}
                    placeholder="Example: Yesterday dinner I forgot 10 spoons of white rice and 2 pieces of beef. This morning I had 1 bowl oatmeal, and just now 6 spoons jollof rice, 1 grilled chicken thigh, and 1 pack biscuits (150 kcal)."
                    aria-label="Describe multiple or missed meals to organize"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94] resize-y"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      Nothing is calculated or logged until you review the organized list.
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOrganizeWithSage()}
                      disabled={organizingMeals}
                      className="min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      {organizingMeals ? (
                        <>
                          <SageLoadingMotion variant="compact" />
                          <span>Organizing meals...</span>
                        </>
                      ) : (
                        <>
                          <img
                            src={SAGE_PORTRAIT_IMAGE.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                          />
                          <span>Organize with Sage</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Organized Meal Queue (Before Calculation) */}
              {stagedItems.length > 0 && (
                <div className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#7E622B] dark:text-[#DBC189]" />
                        <span>
                          Organized Queue ({stagedItems.length}{' '}
                          {stagedItems.length === 1 ? 'item' : 'items'})
                        </span>
                      </div>
                      {organizationNote && (
                        <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          {organizationNote}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setStagedItems([]);
                        setOrganizationNote(null);
                      }}
                      className="min-h-[44px] px-3 text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9]"
                    >
                      Clear Queue
                    </button>
                  </div>

                  <div className="space-y-4 max-h-96 overflow-y-auto pr-0.5">
                    {organizedStagedGroups.map((group) => (
                      <div key={group.key} className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                          <span className="inline-flex items-center gap-1.5 text-[#343B35] dark:text-[#F2F0E8]">
                            <Calendar className="w-3.5 h-3.5 text-[#78977B]" />
                            <span>{group.heading}</span>
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              group.stage === 'previous'
                                ? 'text-[#7E622B] dark:text-[#DBC189]'
                                : 'text-[#284B38] dark:text-[#A8C2AA]'
                            }`}
                          >
                            {group.stage === 'previous'
                              ? 'Earlier / Missed'
                              : 'Current'}
                          </span>
                        </div>

                        <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
                          {group.items.map((item) => {
                            const validPortion = Boolean(
                              formatPortionParts(
                                item.portionCount,
                                item.portionUnit,
                                item.customUnit
                              )
                            );
                            return (
                              <div
                                key={item.id}
                                className={`py-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center ${
                                  validPortion
                                    ? ''
                                    : 'bg-[#7E622B]/6 dark:bg-[#B6985A]/10 -mx-2 px-2 rounded-xl'
                                }`}
                              >
                                <input
                                  type="text"
                                  value={item.food}
                                  onChange={(e) =>
                                    updateStagedItem(item.id, {
                                      food: e.target.value,
                                    })
                                  }
                                  aria-label={`Queued food ${item.food}`}
                                  className="sm:col-span-4 min-h-[44px] px-3 py-2 text-xs font-medium rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]"
                                />

                                <input
                                  type="number"
                                  min={0.25}
                                  max={5000}
                                  step="any"
                                  value={item.portionCount}
                                  onChange={(e) =>
                                    updateStagedItem(item.id, {
                                      portionCount: e.target.value,
                                    })
                                  }
                                  placeholder="Portions!"
                                  aria-label={`Portion count for ${item.food}`}
                                  className={`sm:col-span-2 min-h-[44px] px-3 py-2 text-xs font-mono tabular-nums rounded-xl border bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] ${
                                    validPortion
                                      ? 'border-[#DEDCCF] dark:border-[#2A3F32]'
                                      : 'border-[#7E622B] dark:border-[#DBC189] ring-1 ring-[#7E622B]/50'
                                  }`}
                                />

                                <select
                                  value={item.portionUnit}
                                  onChange={(e) =>
                                    updateStagedItem(item.id, {
                                      portionUnit: e.target.value,
                                    })
                                  }
                                  aria-label={`Unit for ${item.food}`}
                                  className="sm:col-span-3 min-h-[44px] px-2.5 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]"
                                >
                                  {PORTION_UNITS.map((u) => (
                                    <option key={u} value={u}>
                                      {u === 'custom' ? 'other...' : u}
                                    </option>
                                  ))}
                                </select>

                                <select
                                  value={item.category}
                                  onChange={(e) =>
                                    updateStagedItem(item.id, {
                                      category: e.target
                                        .value as StagedIntakeItem['category'],
                                    })
                                  }
                                  aria-label={`Meal category for ${item.food}`}
                                  className="sm:col-span-2 min-h-[44px] px-2.5 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]"
                                >
                                  <option value="Breakfast">Breakfast</option>
                                  <option value="Lunch">Lunch</option>
                                  <option value="Dinner">Dinner</option>
                                  <option value="Snack">Snack</option>
                                </select>

                                <div className="sm:col-span-1 flex items-center justify-end">
                                  <button
                                    type="button"
                                    onClick={() => removeStagedItem(item.id)}
                                    aria-label={`Remove ${item.food} from queue`}
                                    className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23]"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>

                                {item.portionUnit === 'custom' && (
                                  <input
                                    type="text"
                                    value={item.customUnit}
                                    onChange={(e) =>
                                      updateStagedItem(item.id, {
                                        customUnit: e.target.value,
                                      })
                                    }
                                    placeholder="Custom unit (e.g. ladles)"
                                    className="sm:col-span-6 min-h-[44px] px-3 py-2 text-xs rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8]"
                                  />
                                )}

                                <div
                                  className={`${
                                    item.portionUnit === 'custom'
                                      ? 'sm:col-span-6'
                                      : 'sm:col-span-12'
                                  } flex flex-wrap items-center gap-3 text-xs text-[#525F54] dark:text-[#A9B7AA]`}
                                >
                                  <input
                                    type="date"
                                    max={selectedDate}
                                    value={item.dateKey}
                                    onChange={(e) =>
                                      updateStagedItem(item.id, {
                                        dateKey: e.target.value,
                                      })
                                    }
                                    aria-label={`Date for ${item.food}`}
                                    className="min-h-[44px] px-2.5 py-1.5 rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] font-mono text-xs text-[#343B35] dark:text-[#F2F0E8]"
                                  />
                                  <label className="min-h-[44px] inline-flex items-center gap-2 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={item.intakeStage === 'previous'}
                                      onChange={(e) =>
                                        updateStagedItem(item.id, {
                                          intakeStage: e.target.checked
                                            ? 'previous'
                                            : 'current',
                                        })
                                      }
                                      className="w-4 h-4 rounded border-[#78977B] text-[#7E622B] focus:ring-[#7E622B]"
                                    />
                                    <span>Missed earlier</span>
                                  </label>
                                  {item.knownCalories && (
                                    <span className="font-mono text-[#284B38] dark:text-[#A8C2AA]">
                                      Label: {item.knownCalories} kcal (
                                      {item.caloriesScope === 'per_portion'
                                        ? 'per portion'
                                        : 'total'}
                                      )
                                    </span>
                                  )}
                                  {!validPortion && (
                                    <span className="text-[#7E622B] dark:text-[#DBC189] font-medium">
                                      Enter portions before calculating
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#DEDCCF] dark:border-[#24352B]">
                    <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                      {missingPortionCount > 0
                        ? `${missingPortionCount} item${
                            missingPortionCount === 1 ? '' : 's'
                          } missing portion count.`
                        : 'All portions confirmed — ready for Sage to calculate.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void runBatchCalculationAndLog()}
                      disabled={estimatingCalories || missingPortionCount > 0}
                      className="min-h-[48px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                    >
                      {estimatingCalories ? (
                        <>
                          <SageLoadingMotion variant="compact" />
                          <span>Calculating all ({stagedItems.length})...</span>
                        </>
                      ) : (
                        <>
                          <img
                            src={SAGE_PORTRAIT_IMAGE.src}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded-full object-cover ring-1 ring-white/50 shrink-0"
                          />
                          <span>
                            Calculate &amp; Log All ({stagedItems.length})
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                  {addedFeedback?.target === 'batch' && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-1.5 animate-terra-fade-in"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Added — ready for a fresh meal.</span>
                    </p>
                  )}
                </div>
              )}

              {(organizingMeals || estimatingCalories) && (
                <SageLoadingMotion
                  variant="panel"
                  message={
                    organizingMeals
                      ? 'Please wait, Sage is organizing your meals...'
                      : 'Please wait, Sage is calculating calories and nutrition...'
                  }
                />
              )}

              {estimateError && (
                <div className="rounded-2xl border border-[#8F3F3F]/35 bg-[#8F3F3F]/8 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8F3F3F] dark:text-[#E2A9A9]">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{estimateError}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {estimateAuthAction === 'signin' && onRequireSignIn && (
                      <button
                        type="button"
                        onClick={onRequireSignIn}
                        className="min-h-[44px] px-4 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] text-[#F6F5EF] font-semibold whitespace-nowrap transition-colors"
                      >
                        Sign In
                      </button>
                    )}
                    {estimateAuthAction === 'unverified' &&
                      onRequireEmailVerification && (
                        <button
                          type="button"
                          onClick={onRequireEmailVerification}
                          className="min-h-[44px] px-4 py-2 rounded-full bg-[#7E622B] hover:bg-[#6A5223] text-[#F6F5EF] font-semibold whitespace-nowrap transition-colors"
                        >
                          Verify Email
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() =>
                        void (stagedItems.length > 0
                          ? runBatchCalculationAndLog()
                          : runIntakeCalculationAndLog())
                      }
                      disabled={estimatingCalories}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#8F3F3F]/40 dark:border-[#B87B7B]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#8F3F3F] dark:text-[#E2A9A9] hover:bg-[#8F3F3F]/10 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Sage</span>
                    </button>
                  </div>
                </div>
              )}

              {lastSageEstimate && (
                <div
                  role="status"
                  className="rounded-2xl border border-[#78977B]/45 bg-[#ECEAE0]/70 dark:bg-[#1E2C23]/75 p-4 text-xs text-[#284B38] dark:text-[#F2F0E8] space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#284B38] dark:text-[#A8C2AA] shrink-0" />
                      <span>
                        Logged &ldquo;{lastSageEstimate.label}&rdquo; ·{' '}
                        <span className="font-mono tabular-nums">
                          {lastSageEstimate.calories} kcal
                        </span>
                      </span>
                    </span>
                    <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA] capitalize">
                      {lastSageEstimate.confidence} confidence
                    </span>
                  </div>
                  <p className="text-[#525F54] dark:text-[#A9B7AA]">
                    {lastSageEstimate.summary}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <label className="sm:col-span-6 block space-y-1.5">
                <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                  Workout or activity
                </span>
                <input
                  type="text"
                  required
                  value={entryLabel}
                  onChange={(e) => setEntryLabel(e.target.value)}
                  placeholder="e.g. Cycling 40 mins"
                  aria-label="Workout description"
                  className="w-full min-h-[48px] px-3.5 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                />
              </label>

              <label className="sm:col-span-3 block space-y-1.5">
                <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                  Calories burnt (kcal)
                </span>
                <input
                  type="number"
                  required
                  min={1}
                  max={15000}
                  value={entryCalories}
                  onChange={(e) => setEntryCalories(e.target.value)}
                  placeholder="e.g. 280"
                  aria-label="Calories in kcal"
                  className="w-full min-h-[48px] px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                />
              </label>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full min-h-[48px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Workout</span>
                </button>
              </div>
              {addedFeedback?.target === 'workout' && (
                <p
                  role="status"
                  aria-live="polite"
                  className="sm:col-span-12 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-1.5 animate-terra-fade-in"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Added — enter a fresh workout whenever ready.</span>
                </p>
              )}
            </div>
          )}
        </form>

        {/* Daily Journal Preview + Saved Logs Toolbar */}
        <div className="pt-6 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                Logged for {formatDateShort(selectedDate)}
              </h3>
              <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                {dateLogs.length} {dateLogs.length === 1 ? 'entry' : 'entries'}
                {hiddenDateLogsCount > 0
                  ? ` · ${hiddenDateLogsCount} hidden`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hiddenDateLogsCount > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreTodayLogSpace}
                  className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Show Hidden ({hiddenDateLogsCount})</span>
                </button>
              )}

              {visibleDateLogs.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearLogSpace}
                  title="Hides rows from this view only — totals, Home check-in, and Saved Logs remain unchanged"
                  className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:border-[#78977B] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Hide List</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowSavedFoodIntake(true);
                  setConfirmMistakeLogId(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] text-[#284B38] dark:text-[#F2F0E8] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#78977B] shrink-0" />
                <span>Saved Logs ({totalSavedLogsCount})</span>
              </button>
            </div>
          </div>

          {/* Honest cloud sync feedback banner */}
          {failedOrPendingSyncEntries.length > 0 && !showSavedFoodIntake && (
            <div
              role="status"
              className={`rounded-2xl border px-4 py-3 text-xs font-medium flex flex-wrap items-center justify-between gap-3 ${
                failedOrPendingSyncEntries.some(
                  (e) => e.status.state === 'failed'
                )
                  ? 'border-[#8F3F3F]/35 bg-[#8F3F3F]/8 text-[#8F3F3F] dark:text-[#E2A9A9]'
                  : 'border-[#7E622B]/35 bg-[#7E622B]/8 text-[#7E622B] dark:text-[#DBC189]'
              }`}
            >
              <span>
                {failedOrPendingSyncEntries.some(
                  (e) => e.status.state === 'failed'
                )
                  ? `Sync failed: ${
                      failedOrPendingSyncEntries.find(
                        (e) => e.status.state === 'failed'
                      )?.status.error || 'Unable to sync one or more edits.'
                    }`
                  : `${failedOrPendingSyncEntries.length} ${
                      failedOrPendingSyncEntries.length === 1 ? 'edit' : 'edits'
                    } saved locally — sync pending.`}
              </span>
              {onRetryCalorieLogSync &&
                failedOrPendingSyncEntries.some(
                  (e) => e.status.state === 'failed'
                ) && (
                  <button
                    type="button"
                    onClick={() => {
                      for (const entry of failedOrPendingSyncEntries) {
                        if (entry.status.state === 'failed') {
                          onRetryCalorieLogSync(entry.logId);
                        }
                      }
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-full border border-[#8F3F3F]/40 dark:border-[#B87B7B]/45 bg-[#FAF9F5] dark:bg-[#132018] text-[#8F3F3F] dark:text-[#E2A9A9] font-semibold hover:bg-[#8F3F3F]/10 whitespace-nowrap"
                  >
                    Retry Sync
                  </button>
                )}
            </div>
          )}

          {editFeedback && !showSavedFoodIntake && (
            <div
              role="status"
              className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] px-4 py-3 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2"
            >
              <CheckCircle2
                className="w-4 h-4 shrink-0 text-[#284B38] dark:text-[#A8C2AA]"
                aria-hidden="true"
              />
              <span>{editFeedback}</span>
            </div>
          )}

          <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
            {dateLogs.length === 0 ? (
              <div className="py-6 text-sm text-[#525F54] dark:text-[#A9B7AA] flex items-center gap-2.5">
                <Utensils className="w-4 h-4 shrink-0 text-[#78977B]" />
                <span>
                  No meals or extra workouts logged for {formatDateShort(selectedDate)} yet.
                </span>
              </div>
            ) : visibleDateLogs.length === 0 ? (
              <div className="py-5 text-xs text-[#525F54] dark:text-[#A9B7AA] flex flex-wrap items-center justify-between gap-3">
                <span>
                  {hiddenDateLogsCount}{' '}
                  {hiddenDateLogsCount === 1 ? 'log' : 'logs'} hidden from this
                  view — still counted in your {caloriesTaken.toLocaleString()}{' '}
                  kcal total and Saved Logs.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRestoreTodayLogSpace}
                    className="min-h-[44px] px-3 font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline whitespace-nowrap"
                  >
                    Show Hidden
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSavedFoodIntake(true)}
                    className="min-h-[44px] px-3 font-semibold text-[#343B35] dark:text-[#F2F0E8] hover:underline whitespace-nowrap"
                  >
                    Open Saved Logs &rarr;
                  </button>
                </div>
              </div>
            ) : (
              visibleDateLogs.slice(0, 4).map((log) => {
                if (editingLogId === log.logId && onUpdateCalorieLog) {
                  return (
                    <div key={log.logId} className="py-3.5">
                      {renderCalorieEditForm(log, true)}
                    </div>
                  );
                }

                return (
                  <div key={log.logId} className="py-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-x-2 gap-y-0.5 flex-wrap min-w-0">
                          <span className="truncate">{log.label}</span>
                          {renderSyncBadge(log.logId)}
                        </div>
                        <div className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                          {log.entryType === 'intake' ? 'Meal' : 'Workout'}
                          <span aria-hidden="true"> · </span>
                          {log.category}
                          {log.portion ? ` · ${log.portion}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold mr-1 ${
                            log.entryType === 'intake'
                              ? 'text-[#343B35] dark:text-[#F2F0E8]'
                              : 'text-[#284B38] dark:text-[#A8C2AA]'
                          }`}
                        >
                          {log.entryType === 'intake' ? '+' : '-'}
                          {log.calories} kcal
                        </span>
                        {onUpdateCalorieLog && (
                          <button
                            type="button"
                            onClick={() => startEditLog(log)}
                            title="Edit this log"
                            aria-label={`Edit ${log.label}`}
                            className="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLogId(null);
                            setEditError(null);
                            setConfirmMistakeLogId((prev) =>
                              prev === log.logId ? null : log.logId
                            );
                          }}
                          title="Remove only if logged by mistake"
                          aria-label={`Mark ${log.label} as mistake`}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F3F3F]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {confirmMistakeLogId === log.logId && (
                      <div className="rounded-xl border border-[#8F3F3F]/35 bg-[#8F3F3F]/8 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#8F3F3F] dark:text-[#E2A9A9]">
                          Confirm this log was a mistake? Deleting updates your calorie totals.
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteMistake(log)}
                            className="min-h-[44px] px-4 py-2 rounded-full bg-[#8F3F3F] hover:bg-[#733131] text-[#F6F5EF] font-semibold"
                          >
                            Confirm Mistake
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmMistakeLogId(null)}
                            className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {visibleDateLogs.length > 4 && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setSavedHistoryFilter('all');
                  setShowSavedFoodIntake(true);
                }}
                className="min-h-[44px] px-4 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:underline"
              >
                View all {visibleDateLogs.length} entries in Saved Logs &rarr;
              </button>
            </div>
          )}
        </div>

        {onSaveMealTimetableEntry &&
          onDeleteMealTimetableEntry &&
          onApplyMealTimetablePlan && (
            <MealTimetableCard
              profile={profile}
              bmrKcal={normalized.bmr}
              entries={mealTimetable}
              preferredName={preferredName}
              authState={mealTimetableAuthState}
              defaultGoalMode={defaultGoalMode}
              onboardingGoals={onboardingGoals}
              dailyStepGoal={dailyStepGoal}
              recentCaloriesBurnt={recentCaloriesBurnt}
              onGoalModeChange={onGoalModeChange}
              onRequireSignIn={onRequireSignIn}
              onRequireEmailVerification={onRequireEmailVerification}
              onSaveEntry={onSaveMealTimetableEntry}
              onDeleteEntry={onDeleteMealTimetableEntry}
              onApplyPlan={onApplyMealTimetablePlan}
            />
          )}
      </div>
      )}

      {/* Saved Meals & Workouts History Modal */}
      {showCaloriesSection && showSavedFoodIntake && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Saved Meal and Workout Logs"
        >
          <button
            type="button"
            aria-label="Close Saved Logs"
            onClick={() => {
              setShowSavedFoodIntake(false);
              setConfirmMistakeLogId(null);
              setEditFeedback(null);
              cancelEditLog();
            }}
            className="fixed inset-0 bg-[#0D1611]/60 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-2xl max-h-[92vh] sm:max-h-[85vh] rounded-t-3xl sm:rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DEDCCF] dark:border-[#24352B] flex items-start justify-between gap-3">
              <div>
                <h3 className="font-[family-name:var(--font-botanical)] text-xl font-medium text-[#343B35] dark:text-[#F2F0E8]">
                  Saved Logs
                </h3>
                <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  All saved meals and workouts remain here even if hidden from your daily view.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSavedFoodIntake(false);
                  setConfirmMistakeLogId(null);
                  setEditFeedback(null);
                  cancelEditLog();
                }}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3.5 border-b border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={savedFoodSearch}
                    onChange={(e) => setSavedFoodSearch(e.target.value)}
                    placeholder="Search food, workout, category, or YYYY-MM-DD..."
                    aria-label="Search saved logs"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 text-sm rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/70 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                  />
                </div>
                <div
                  role="tablist"
                  aria-label="Filter saved logs"
                  className="inline-flex items-center p-1 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] shrink-0 self-start sm:self-auto"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'intake', label: 'Meals' },
                      { id: 'burn', label: 'Workouts' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      role="tab"
                      aria-selected={savedHistoryFilter === opt.id}
                      onClick={() => {
                        setSavedHistoryFilter(opt.id);
                        cancelEditLog();
                        setConfirmMistakeLogId(null);
                      }}
                      className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94] ${
                        savedHistoryFilter === opt.id
                          ? 'bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] shadow-xs'
                          : 'text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {editFeedback && (
                <div
                  role="status"
                  className="rounded-xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] px-3.5 py-2.5 text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-2"
                >
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 text-[#284B38] dark:text-[#A8C2AA]"
                    aria-hidden="true"
                  />
                  <span>{editFeedback}</span>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
              {groupedSavedHistoryLogs.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#525F54] dark:text-[#A9B7AA]">
                  No saved{' '}
                  {savedHistoryFilter === 'intake'
                    ? 'meal'
                    : savedHistoryFilter === 'burn'
                    ? 'workout'
                    : 'meal or workout'}{' '}
                  logs found{savedFoodSearch ? ' matching your search' : ''}.
                </div>
              ) : (
                groupedSavedHistoryLogs.map((group) => {
                  const groupIntake = group.items
                    .filter((item) => item.entryType === 'intake')
                    .reduce((sum, item) => sum + item.calories, 0);
                  const groupBurn = group.items
                    .filter((item) => item.entryType === 'burn')
                    .reduce((sum, item) => sum + item.calories, 0);

                  return (
                    <section key={group.dateKey} className="space-y-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h4 className="font-[family-name:var(--font-botanical)] text-base font-medium text-[#343B35] dark:text-[#F2F0E8]">
                          {formatDateShort(group.dateKey)}
                          <span className="ml-2 font-mono text-[11px] font-normal text-[#525F54] dark:text-[#A9B7AA]">
                            {group.dateKey}
                          </span>
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                          {groupIntake > 0 ? `+${groupIntake.toLocaleString()} in` : ''}
                          {groupIntake > 0 && groupBurn > 0 ? ' · ' : ''}
                          {groupBurn > 0 ? `-${groupBurn.toLocaleString()} out` : ''}
                        </span>
                      </div>

                      <div className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
                        {group.items.map((log) => {
                          if (editingLogId === log.logId && onUpdateCalorieLog) {
                            return (
                              <div key={log.logId} className="py-3.5">
                                {renderCalorieEditForm(log, true)}
                              </div>
                            );
                          }

                          return (
                            <div key={log.logId} className="py-3.5 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                                <div className="min-w-0 space-y-0.5 flex-1">
                                  <div className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] flex items-center gap-x-2 gap-y-0.5 flex-wrap">
                                    <span>{log.label}</span>
                                    {renderSyncBadge(log.logId)}
                                  </div>
                                  <div className="text-xs text-[#525F54] dark:text-[#A9B7AA] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                    <span
                                      className={`font-medium ${
                                        log.entryType === 'intake'
                                          ? 'text-[#343B35] dark:text-[#F2F0E8]'
                                          : 'text-[#284B38] dark:text-[#A8C2AA]'
                                      }`}
                                    >
                                      {log.entryType === 'intake'
                                        ? 'Meal'
                                        : 'Workout'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{log.category}</span>
                                    {log.portion && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{log.portion}</span>
                                      </>
                                    )}
                                  </div>
                                  {log.notes && (
                                    <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] leading-relaxed">
                                      {log.notes}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                                  <span
                                    className={`font-mono tabular-nums text-sm font-semibold mr-1 ${
                                      log.entryType === 'intake'
                                        ? 'text-[#343B35] dark:text-[#F2F0E8]'
                                        : 'text-[#284B38] dark:text-[#A8C2AA]'
                                    }`}
                                  >
                                    {log.entryType === 'intake' ? '+' : '-'}
                                    {log.calories} kcal
                                  </span>
                                  {onUpdateCalorieLog && (
                                    <button
                                      type="button"
                                      onClick={() => startEditLog(log)}
                                      aria-label={`Edit ${log.label}`}
                                      className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] text-[#343B35] dark:text-[#F2F0E8] text-xs font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]"
                                    >
                                      <Pencil
                                        className="w-3.5 h-3.5 shrink-0"
                                        aria-hidden="true"
                                      />
                                      <span>Edit</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      cancelEditLog();
                                      setConfirmMistakeLogId((prev) =>
                                        prev === log.logId ? null : log.logId
                                      );
                                    }}
                                    aria-label={`Delete ${log.label}`}
                                    className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#8F3F3F]/35 dark:border-[#B87B7B]/40 text-[#8F3F3F] dark:text-[#E2A9A9] hover:bg-[#8F3F3F]/10 text-xs font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </div>

                              {confirmMistakeLogId === log.logId && (
                                <div className="rounded-xl border border-[#8F3F3F]/35 bg-[#8F3F3F]/8 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-[#8F3F3F] dark:text-[#E2A9A9]">
                                    Confirm this entry was a mistake? Deleting updates calorie totals for {log.dateKey}.
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleConfirmDeleteMistake(log)
                                      }
                                      className="min-h-[44px] px-4 py-2 rounded-full bg-[#8F3F3F] hover:bg-[#733131] text-[#F6F5EF] font-semibold"
                                    >
                                      Confirm Mistake
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmMistakeLogId(null)}
                                      className="min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8]"
                                    >
                                      Keep Log
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
