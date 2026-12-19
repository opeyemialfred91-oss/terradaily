import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eraser,
  Eye,
  Flame,
  ListPlus,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { SageAuthRequiredError } from '../lib/firebase';
import {
  clearSilentMealTimingForFood,
  recordSilentMealTimingIfCurrent,
} from '../lib/silentMealTiming';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import {
  BatchCalorieRequestItem,
  estimateBatchCaloriesWithSage,
  estimateFoodCaloriesWithSage,
  organizeMealsWithSage,
} from '../services/advisorService';
import {
  CalorieCategory,
  CalorieLog,
  WellnessProfile,
} from '../types/telemetry';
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
  onDeleteCalorieLog: (logId: string) => void;
  onRequireSignIn?: () => void;
  onRequireEmailVerification?: () => void;
  section?: 'all' | 'bmi' | 'calories';
}

type UnitSystem = 'metric' | 'imperial';

export function BodyMetricsCalculator({
  profile,
  selectedDate,
  stepCaloriesBurnt,
  calorieLogs,
  onSaveProfile,
  onRecordMeasurementHistory,
  onAddCalorieLog,
  onDeleteCalorieLog,
  onRequireSignIn,
  onRequireEmailVerification,
  section = 'all',
}: BodyMetricsCalculatorProps) {
  const [unit, setUnit] = useState<UnitSystem>('metric');
  const [weightInput, setWeightInput] = useState(String(profile.weightKg));
  const [heightInput, setHeightInput] = useState(String(profile.heightCm));
  const [waistInput, setWaistInput] = useState(String(profile.waistCm));
  const [hipInput, setHipInput] = useState(String(profile.hipCm));
  const [ageInput, setAgeInput] = useState(String(profile.age));
  const [sex, setSex] = useState<'male' | 'female' | 'non-binary'>(profile.sex);
  const [includeBmr, setIncludeBmr] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  // Keep local inputs synchronized when cloud sync, Apple Health import, or Settings updates profile
  useEffect(() => {
    setWeightInput(
      String(
        unit === 'metric'
          ? profile.weightKg
          : Math.round(profile.weightKg * 2.20462 * 10) / 10
      )
    );
    setHeightInput(
      String(
        unit === 'metric'
          ? profile.heightCm
          : Math.round((profile.heightCm / 2.54) * 10) / 10
      )
    );
    setWaistInput(
      String(
        unit === 'metric'
          ? profile.waistCm
          : Math.round((profile.waistCm / 2.54) * 10) / 10
      )
    );
    setHipInput(
      String(
        unit === 'metric'
          ? profile.hipCm
          : Math.round((profile.hipCm / 2.54) * 10) / 10
      )
    );
    setAgeInput(String(profile.age));
    setSex(profile.sex);
  }, [
    profile.weightKg,
    profile.heightCm,
    profile.waistCm,
    profile.hipCm,
    profile.age,
    profile.sex,
    unit,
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
  const [confirmMistakeLogId, setConfirmMistakeLogId] = useState<string | null>(null);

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
    const w = Number(weightInput) || 0;
    const h = Number(heightInput) || 0;
    const wa = Number(waistInput) || 0;
    const hi = Number(hipInput) || 0;

    if (nextUnit === 'imperial') {
      setWeightInput((w * 2.20462).toFixed(1));
      setHeightInput((h / 2.54).toFixed(1));
      setWaistInput((wa / 2.54).toFixed(1));
      setHipInput((hi / 2.54).toFixed(1));
    } else {
      setWeightInput((w / 2.20462).toFixed(1));
      setHeightInput((h * 2.54).toFixed(1));
      setWaistInput((wa * 2.54).toFixed(1));
      setHipInput((hi * 2.54).toFixed(1));
    }
    setUnit(nextUnit);
  };

  const normalized = useMemo(() => {
    const rawW = Math.max(0, Number(weightInput) || 0);
    const rawH = Math.max(0, Number(heightInput) || 0);
    const rawWa = Math.max(0, Number(waistInput) || 0);
    const rawHi = Math.max(0, Number(hipInput) || 0);
    const parsedAge = Number(ageInput) || 0;
    const age = parsedAge <= 0 ? 0 : Math.min(120, Math.max(10, parsedAge));

    const weightKg = unit === 'metric' ? rawW : rawW / 2.20462;
    const heightCm = unit === 'metric' ? rawH : rawH * 2.54;
    const waistCm = unit === 'metric' ? rawWa : rawWa * 2.54;
    const hipCm = unit === 'metric' ? rawHi : rawHi * 2.54;

    const heightM = heightCm / 100;
    const bmi = heightM > 0 && weightKg > 0 ? weightKg / (heightM * heightM) : 0;
    let bmiLabel = 'Not set';
    let bmiTone = 'text-slate-500 dark:text-slate-400';
    if (bmi > 0) {
      if (bmi < 18.5) {
        bmiLabel = 'Underweight';
        bmiTone = 'text-amber-600 dark:text-amber-400';
      } else if (bmi < 25) {
        bmiLabel = 'Healthy Weight';
        bmiTone = 'text-emerald-600 dark:text-emerald-400';
      } else if (bmi < 30) {
        bmiLabel = 'Overweight';
        bmiTone = 'text-amber-600 dark:text-amber-400';
      } else {
        bmiLabel = 'Obesity Range';
        bmiTone = 'text-rose-600 dark:text-rose-400';
      }
    }

    const whr = hipCm > 0 && waistCm > 0 ? waistCm / hipCm : 0;
    let whrLabel = 'Not set';
    let whrTone = 'text-slate-500 dark:text-slate-400';
    if (whr > 0) {
      if (sex === 'male') {
        if (whr <= 0.9) {
          whrLabel = 'Low Health Risk';
          whrTone = 'text-emerald-600 dark:text-emerald-400';
        } else if (whr <= 0.99) {
          whrLabel = 'Moderate Risk';
          whrTone = 'text-amber-600 dark:text-amber-400';
        } else {
          whrLabel = 'High Health Risk';
          whrTone = 'text-rose-600 dark:text-rose-400';
        }
      } else if (sex === 'non-binary') {
        if (whr <= 0.85) {
          whrLabel = 'Low Health Risk';
          whrTone = 'text-emerald-600 dark:text-emerald-400';
        } else if (whr <= 0.92) {
          whrLabel = 'Moderate Risk';
          whrTone = 'text-amber-600 dark:text-amber-400';
        } else {
          whrLabel = 'High Health Risk';
          whrTone = 'text-rose-600 dark:text-rose-400';
        }
      } else {
        if (whr <= 0.8) {
          whrLabel = 'Low Health Risk';
          whrTone = 'text-emerald-600 dark:text-emerald-400';
        } else if (whr <= 0.84) {
          whrLabel = 'Moderate Risk';
          whrTone = 'text-amber-600 dark:text-amber-400';
        } else {
          whrLabel = 'High Health Risk';
          whrTone = 'text-rose-600 dark:text-rose-400';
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
    () => calorieLogs.filter((l) => l.dateKey === selectedDate),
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

  const savedFoodIntakes = useMemo(() => {
    const q = savedFoodSearch.trim().toLowerCase();
    return calorieLogs
      .filter((l) => l.entryType === 'intake')
      .filter((l) => {
        if (!q) return true;
        return (
          l.label.toLowerCase().includes(q) ||
          l.category.toLowerCase().includes(q) ||
          l.dateKey.includes(q) ||
          (l.portion || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [calorieLogs, savedFoodSearch]);

  const totalSavedIntakeCount = useMemo(
    () => calorieLogs.filter((l) => l.entryType === 'intake').length,
    [calorieLogs]
  );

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
  };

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

  const handleQueueCurrentItem = () => {
    const food = entryLabel.trim();
    if (!food) {
      setEstimateError('Please enter what you ate before adding it to your meal queue.');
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

    const rawKnownKcal = entryCalories.trim();
    if (rawKnownKcal && (!Number.isFinite(Number(rawKnownKcal)) || Number(rawKnownKcal) <= 0)) {
      setEstimateError(
        'Leave calories blank for Sage to calculate, or enter a valid number above 0.'
      );
      return;
    }

    const timing = resolveCurrentFormTiming();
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

    const timing = resolveCurrentFormTiming();
    const notePrefix =
      timing.intakeStage === 'previous' ? `[${timing.timingLabel}] ` : '';

    setEstimateError(null);
    setEstimateAuthAction(null);
    setLastSageEstimate(null);

    const rawKnownKcal = entryCalories.trim();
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
  };

  const showBmiSection = section === 'all' || section === 'bmi';
  const showCaloriesSection = section === 'all' || section === 'calories';

  return (
    <section id="body-metrics-calculator" className="space-y-6">
      {/* 1. BMI & WHR Body Composition Calculator */}
      {showBmiSection && (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Scale className="w-4 h-4 text-emerald-500" />
              <span>BMI & Waist-to-Hip (WHR) Calculator</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Instant body mass index, waist-to-hip ratio, and resting metabolic rate.
            </p>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 self-start">
            <button
              type="button"
              onClick={() => switchUnit('metric')}
              className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                unit === 'metric'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Metric (kg/cm)
            </button>
            <button
              type="button"
              onClick={() => switchUnit('imperial')}
              className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                unit === 'imperial'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Imperial (lb/in)
            </button>
          </div>
        </div>

        {/* Live Calculated Output Strip */}
        <div className="grid grid-cols-3 gap-3 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">BMI</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
              {normalized.bmi > 0 ? normalized.bmi.toFixed(1) : '--'}
            </div>
            <div className={`mt-0.5 text-[11px] font-medium ${normalized.bmiTone}`}>
              {normalized.bmiLabel}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">WHR</div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
              {normalized.whr > 0 ? normalized.whr.toFixed(2) : '--'}
            </div>
            <div className={`mt-0.5 text-[11px] font-medium ${normalized.whrTone}`}>
              {normalized.whrLabel}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Resting BMR
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
              {normalized.bmr > 0 ? normalized.bmr.toLocaleString() : '--'}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              kcal / day
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveMeasurements} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Weight ({unit === 'metric' ? 'kg' : 'lbs'})
              </span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={800}
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Height ({unit === 'metric' ? 'cm' : 'in'})
              </span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={260}
                value={heightInput}
                onChange={(e) => setHeightInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Age (yrs)
              </span>
              <input
                type="number"
                min={0}
                max={120}
                value={ageInput}
                onChange={(e) => setAgeInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Waist ({unit === 'metric' ? 'cm' : 'in'})
              </span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={250}
                value={waistInput}
                onChange={(e) => setWaistInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Hip ({unit === 'metric' ? 'cm' : 'in'})
              </span>
              <input
                type="number"
                step="0.1"
                min={0}
                max={250}
                value={hipInput}
                onChange={(e) => setHipInput(e.target.value)}
                className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Gender
              </span>
              <select
                value={sex}
                onChange={(e) =>
                  setSex(e.target.value as 'male' | 'female' | 'non-binary')
                }
                className="w-full min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="non-binary">Non-binary</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-emerald-600 dark:text-emerald-400">
              {savedNotice ? 'Body measurements saved & synced.' : ''}
            </span>
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              Save Measurements
            </button>
          </div>
        </form>
      </div>
      )}

      {/* 2. Calories Taken & Burnt Tracker */}
      {showCaloriesSection && (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-500" />
              <span>Calories Taken & Burnt</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Log meals and workouts alongside your step sensor energy burn.
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBmr}
              onChange={(e) => setIncludeBmr(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Include Resting BMR</span>
          </label>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 gap-3 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Calories Taken
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-sky-600 dark:text-sky-400">
              {caloriesTaken.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              kcal intake
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Calories Burnt
            </div>
            <div className="mt-1 font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {totalBurnt.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {stepCaloriesBurnt} steps + {extraWorkoutBurn} workout
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Net Balance
            </div>
            <div
              className={`mt-1 font-mono tabular-nums text-2xl font-bold ${
                netCalories <= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {netCalories > 0 ? `+${netCalories.toLocaleString()}` : netCalories.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {netCalories <= 0 ? 'Calorie Deficit' : 'Calorie Surplus'}
            </div>
          </div>
        </div>

        {/* Quick Entry Form */}
        <form onSubmit={handleAddEntry} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  setEntryType('intake');
                  setEntryCategory('Lunch');
                  setEstimateError(null);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  entryType === 'intake'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                + Calories Taken
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryType('burn');
                  setEntryCategory('Workout');
                  setEstimateError(null);
                  setLastSageEstimate(null);
                }}
                className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  entryType === 'burn'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                + Workout Burnt
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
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
                      entryType === 'intake' ? 'Standard balanced meal portion' : '',
                  })
                }
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 tabular-nums whitespace-nowrap"
              >
                {entryType === 'intake' ? '+450 kcal Meal' : '+280 kcal Run'}
              </button>
            </div>
          </div>

          {entryType === 'intake' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  <img
                    src={SAGE_PORTRAIT_IMAGE.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-full object-cover ring-1 ring-emerald-500/50 shrink-0"
                  />
                  <span>Portion-based Sage calculation</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowMultiOrganizer((v) => !v);
                    setEstimateError(null);
                  }}
                  className={`min-h-[30px] px-2.5 py-1 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    showMultiOrganizer
                      ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <ListPlus className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Organize Multiple / Missed Meals</span>
                </button>
              </div>

              {showMultiOrganizer && (
                <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                        Organize mixed or forgotten meals before calculating:
                      </span>{' '}
                      list everything together (e.g. yesterday&apos;s missed meal + today&apos;s foods) and Sage will group each food with its date, meal slot, and portions first.
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMultiOrganizer(false)}
                      aria-label="Close multi-meal organizer"
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <textarea
                    rows={3}
                    value={multiOrganizerText}
                    onChange={(e) => setMultiOrganizerText(e.target.value)}
                    placeholder="Example: Yesterday dinner I forgot 10 spoons of white rice and 2 pieces of beef. This morning I had 1 bowl oatmeal, and just now 6 spoons jollof rice, 1 grilled chicken thigh, and 1 pack biscuits (150 kcal)."
                    aria-label="Describe multiple or missed meals to organize"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Nothing is calculated or logged until you review the organized list.
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleOrganizeWithSage()}
                      disabled={organizingMeals}
                      className="min-h-[34px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
                            className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                          />
                          <span>Organize with Sage</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <input
                  type="text"
                  required={stagedItems.length === 0}
                  value={entryLabel}
                  onChange={(e) => setEntryLabel(e.target.value)}
                  placeholder="Food eaten (e.g. Jollof rice, Oatmeal, Biscuits)"
                  aria-label="Food eaten"
                  className="sm:col-span-6 min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                <input
                  type="number"
                  required={stagedItems.length === 0 || Boolean(entryLabel.trim())}
                  min={0.25}
                  max={5000}
                  step="any"
                  value={portionCount}
                  onChange={(e) => setPortionCount(e.target.value)}
                  placeholder="Portions (e.g. 8)"
                  aria-label="Number of portions (required)"
                  className="sm:col-span-3 min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />

                <select
                  aria-label="Portion unit"
                  value={portionUnit}
                  onChange={(e) => setPortionUnit(e.target.value)}
                  className="sm:col-span-3 min-h-[40px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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

                {portionUnit === 'custom' && (
                  <input
                    type="text"
                    required
                    value={customPortionUnit}
                    onChange={(e) => setCustomPortionUnit(e.target.value)}
                    placeholder="Custom unit (e.g. ladles, handfuls, scoops)"
                    aria-label="Custom portion unit"
                    className="sm:col-span-12 min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                )}

                <select
                  aria-label="When did you eat this meal?"
                  value={intakeWhen}
                  onChange={(e) => setIntakeWhen(e.target.value as IntakeTimingMode)}
                  className="sm:col-span-4 min-h-[40px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="current">Current intake ({selectedDate})</option>
                  <option value="earlier_today">Missed earlier today ({selectedDate})</option>
                  <option value="yesterday">Missed yesterday ({yesterdayDate})</option>
                  <option value="custom_date">Missed earlier date...</option>
                </select>

                {intakeWhen === 'custom_date' && (
                  <input
                    type="date"
                    aria-label="Earlier meal date"
                    max={selectedDate}
                    value={customIntakeDate}
                    onChange={(e) => setCustomIntakeDate(e.target.value)}
                    className="sm:col-span-4 min-h-[40px] px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                )}

                <select
                  aria-label="Meal category"
                  value={mealSlot}
                  onChange={(e) => setEntryCategory(e.target.value as CalorieCategory)}
                  className={`${
                    intakeWhen === 'custom_date' ? 'sm:col-span-4' : 'sm:col-span-3'
                  } min-h-[40px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100`}
                >
                  <option value="Breakfast">Breakfast</option>
                  <option value="Lunch">Lunch</option>
                  <option value="Dinner">Dinner</option>
                  <option value="Snack">Snack</option>
                </select>

                <input
                  type="number"
                  min={1}
                  max={15000}
                  value={entryCalories}
                  onChange={(e) => setEntryCalories(e.target.value)}
                  placeholder="Optional kcal (food label)"
                  aria-label="Optional calories from packaged or processed food"
                  className={`${
                    intakeWhen === 'custom_date'
                      ? entryCalories.trim()
                        ? 'sm:col-span-6'
                        : 'sm:col-span-12'
                      : entryCalories.trim()
                      ? 'sm:col-span-3'
                      : 'sm:col-span-5'
                  } min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500`}
                />

                {entryCalories.trim() && (
                  <select
                    aria-label="How entered calories apply to your portion"
                    value={caloriesScope}
                    onChange={(e) =>
                      setCaloriesScope(
                        e.target.value === 'total' ? 'total' : 'per_portion'
                      )
                    }
                    className={`${
                      intakeWhen === 'custom_date' ? 'sm:col-span-6' : 'sm:col-span-2'
                    } min-h-[40px] px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100`}
                  >
                    <option value="per_portion">kcal / portion</option>
                    <option value="total">total kcal</option>
                  </select>
                )}

                <button
                  type="button"
                  onClick={handleQueueCurrentItem}
                  className="sm:col-span-5 min-h-[40px] px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  <span>+ Queue for Organizing</span>
                </button>

                <button
                  type="submit"
                  disabled={estimatingCalories}
                  className="sm:col-span-7 min-h-[40px] px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  {estimatingCalories ? (
                    <>
                      <SageLoadingMotion variant="compact" />
                      <span>Calculating...</span>
                    </>
                  ) : stagedItems.length > 0 && entryLabel.trim() ? (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add to Queue</span>
                    </>
                  ) : entryCalories.trim() && Number(entryCalories) > 0 ? (
                    <>
                      <Plus className="w-3.5 h-3.5" />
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
                        className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                      />
                      <span>Calculate & Log</span>
                    </>
                  )}
                </button>
              </div>

              {/* Organized Meal Queue (Before Calculation) */}
              {stagedItems.length > 0 && (
                <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        <span>
                          Organized Meal Queue ({stagedItems.length}{' '}
                          {stagedItems.length === 1 ? 'item' : 'items'} before calculation)
                        </span>
                      </div>
                      {organizationNote && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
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
                      className="text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                    >
                      Clear Queue
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
                    {organizedStagedGroups.map((group) => (
                      <div
                        key={group.key}
                        className="p-2.5 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                            <Calendar className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            <span>{group.heading}</span>
                          </span>
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                              group.stage === 'previous'
                                ? 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40'
                                : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40'
                            }`}
                          >
                            {group.stage === 'previous' ? 'Earlier / Missed' : 'Current'}
                          </span>
                        </div>

                        <div className="space-y-2">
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
                                className={`grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center p-2 rounded-md border ${
                                  validPortion
                                    ? 'border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40'
                                    : 'border-amber-400 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30'
                                }`}
                              >
                                <input
                                  type="text"
                                  value={item.food}
                                  onChange={(e) =>
                                    updateStagedItem(item.id, { food: e.target.value })
                                  }
                                  aria-label={`Queued food ${item.food}`}
                                  className="sm:col-span-4 min-h-[34px] px-2 py-1 text-xs font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                                  className={`sm:col-span-2 min-h-[34px] px-2 py-1 text-xs font-mono tabular-nums rounded border bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 ${
                                    validPortion
                                      ? 'border-slate-200 dark:border-slate-700'
                                      : 'border-amber-500 ring-1 ring-amber-400'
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
                                  className="sm:col-span-3 min-h-[34px] px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                                      category: e.target.value as StagedIntakeItem['category'],
                                    })
                                  }
                                  aria-label={`Meal category for ${item.food}`}
                                  className="sm:col-span-2 min-h-[34px] px-1.5 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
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
                                    className="p-1.5 rounded text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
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
                                    className="sm:col-span-6 min-h-[32px] px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                                  />
                                )}

                                <div
                                  className={`${
                                    item.portionUnit === 'custom'
                                      ? 'sm:col-span-6'
                                      : 'sm:col-span-12'
                                  } flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400`}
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
                                    className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px] text-slate-700 dark:text-slate-300"
                                  />
                                  <label className="inline-flex items-center gap-1 cursor-pointer">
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
                                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                                    />
                                    <span>Missed earlier</span>
                                  </label>
                                  {item.knownCalories && (
                                    <span className="font-mono text-emerald-700 dark:text-emerald-300">
                                      Label: {item.knownCalories} kcal (
                                      {item.caloriesScope === 'per_portion'
                                        ? 'per portion'
                                        : 'total'}
                                      )
                                    </span>
                                  )}
                                  {!validPortion && (
                                    <span className="text-amber-700 dark:text-amber-300 font-medium">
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

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/80 dark:border-amber-900/50">
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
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
                      className="min-h-[38px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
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
                            className="w-4 h-4 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                          />
                          <span>Calculate & Log All ({stagedItems.length})</span>
                        </>
                      )}
                    </button>
                  </div>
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
                <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{estimateError}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {estimateAuthAction === 'signin' && onRequireSignIn && (
                      <button
                        type="button"
                        onClick={onRequireSignIn}
                        className="min-h-[32px] px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-semibold whitespace-nowrap transition-colors"
                      >
                        Sign In
                      </button>
                    )}
                    {estimateAuthAction === 'unverified' && onRequireEmailVerification && (
                      <button
                        type="button"
                        onClick={onRequireEmailVerification}
                        className="min-h-[32px] px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-semibold whitespace-nowrap transition-colors"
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
                      className="min-h-[32px] px-2.5 py-1 rounded-md border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Sage</span>
                    </button>
                  </div>
                </div>
              )}

              {lastSageEstimate && (
                <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        Logged &ldquo;{lastSageEstimate.label}&rdquo; ·{' '}
                        <span className="font-mono tabular-nums">
                          {lastSageEstimate.calories} kcal
                        </span>
                      </span>
                    </span>
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-300 capitalize">
                      {lastSageEstimate.confidence} confidence
                    </span>
                  </div>
                  <p className="text-emerald-700/90 dark:text-emerald-300/90">
                    {lastSageEstimate.summary}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                value={entryLabel}
                onChange={(e) => setEntryLabel(e.target.value)}
                placeholder="e.g. Cycling 40 mins"
                aria-label="Workout description"
                className="sm:col-span-5 min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <input
                type="number"
                required
                min={1}
                max={15000}
                value={entryCalories}
                onChange={(e) => setEntryCalories(e.target.value)}
                placeholder="kcal"
                aria-label="Calories in kcal"
                className="sm:col-span-3 min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <div className="sm:col-span-2 min-h-[40px] px-3 py-2 text-xs rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center">
                Workout
              </div>

              <button
                type="submit"
                className="sm:col-span-2 min-h-[40px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          )}
        </form>

        {/* Log Space Toolbar + Saved Food Intake Revisit Button */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setShowSavedFoodIntake(true);
                setConfirmMistakeLogId(null);
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-sky-500/15 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Saved Food Intake ({totalSavedIntakeCount})</span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              {hiddenDateLogsCount > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreTodayLogSpace}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Eye className="w-3 h-3" />
                  <span>Show Hidden ({hiddenDateLogsCount})</span>
                </button>
              )}

              {visibleDateLogs.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearLogSpace}
                  title="Clears visible logs to free space without changing your calorie readings"
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Clear Log Space</span>
                </button>
              )}
            </div>
          </div>

          {/* Compact Recent Log View (Clearing visual space preserves Calories Taken) */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-44 overflow-y-auto">
            {dateLogs.length === 0 ? (
              <div className="py-3 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                <Utensils className="w-3.5 h-3.5 shrink-0" />
                <span>No meals or extra workouts logged for {selectedDate} yet.</span>
              </div>
            ) : visibleDateLogs.length === 0 ? (
              <div className="py-3 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Log space cleared — your {caloriesTaken.toLocaleString()} kcal reading stays intact.
                </span>
                <button
                  type="button"
                  onClick={() => setShowSavedFoodIntake(true)}
                  className="font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                >
                  Open Saved Food Intake &rarr;
                </button>
              </div>
            ) : (
              visibleDateLogs.slice(0, 4).map((log) => (
                <div key={log.logId} className="py-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {log.label}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        {log.category} · {log.entryType === 'intake' ? 'Taken' : 'Burnt'}
                        {log.portion ? ` · ${log.portion}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          log.entryType === 'intake'
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {log.entryType === 'intake' ? '+' : '-'}
                        {log.calories} kcal
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmMistakeLogId((prev) =>
                            prev === log.logId ? null : log.logId
                          )
                        }
                        title="Remove only if logged by mistake"
                        aria-label={`Mark ${log.label} as mistake`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {confirmMistakeLogId === log.logId && (
                    <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-rose-800 dark:text-rose-200">
                        Confirm this log was a mistake? Deleting updates your final calorie reading.
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleConfirmDeleteMistake(log)}
                          className="min-h-[28px] px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                        >
                          Confirm Mistake
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmMistakeLogId(null)}
                          className="min-h-[28px] px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
            {visibleDateLogs.length > 4 && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setShowSavedFoodIntake(true)}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                >
                  View all {visibleDateLogs.length} today entries in Saved Food Intake &rarr;
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Saved Food Intake Revisit Drawer/Modal */}
      {showCaloriesSection && showSavedFoodIntake && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Saved Food Intake History"
        >
          <button
            type="button"
            aria-label="Close Saved Food Intake"
            onClick={() => {
              setShowSavedFoodIntake(false);
              setConfirmMistakeLogId(null);
            }}
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
          />

          <div className="relative z-10 w-full max-w-2xl max-h-[85vh] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1710] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>Saved Food Intake</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All logged food remains saved here even after clearing card space. Confirm a mistake to delete and recalculate calories.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowSavedFoodIntake(false);
                  setConfirmMistakeLogId(null);
                }}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={savedFoodSearch}
                  onChange={(e) => setSavedFoodSearch(e.target.value)}
                  placeholder="Search saved food, meal slot, or YYYY-MM-DD..."
                  className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3 divide-y divide-slate-100 dark:divide-slate-800/80">
              {savedFoodIntakes.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No saved food intake logs found{savedFoodSearch ? ' matching your search' : ''}.
                </div>
              ) : (
                savedFoodIntakes.map((log) => (
                  <div key={log.logId} className="py-3 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {log.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                          <span className="font-mono">{log.dateKey}</span>
                          <span>·</span>
                          <span>{log.category}</span>
                          {log.portion && (
                            <>
                              <span>·</span>
                              <span>{log.portion}</span>
                            </>
                          )}
                        </div>
                        {log.notes && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {log.notes}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono tabular-nums font-bold text-sky-600 dark:text-sky-400">
                          +{log.calories} kcal
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmMistakeLogId((prev) =>
                              prev === log.logId ? null : log.logId
                            )
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-[11px] font-semibold hover:bg-rose-500/15 transition-colors whitespace-nowrap"
                        >
                          Delete Mistake
                        </button>
                      </div>
                    </div>

                    {confirmMistakeLogId === log.logId && (
                      <div className="rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-rose-800 dark:text-rose-200">
                          Confirm this entry was a mistake? Deleting updates final calorie readings for {log.dateKey}.
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteMistake(log)}
                            className="min-h-[30px] px-3 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-semibold"
                          >
                            Confirm Mistake
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmMistakeLogId(null)}
                            className="min-h-[30px] px-3 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                          >
                            Keep Log
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
