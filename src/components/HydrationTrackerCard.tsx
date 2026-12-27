import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Pencil,
  Plus,
  ShieldAlert,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeBmiWhrFluidTargetBand,
  computeFluidPhysiology,
  DEFAULT_FLUID_SPECIFIC_ANSWERS,
  FLUID_CLASSIFICATIONS,
  FLUID_CLASSIFICATION_MAP,
  FluidCategoryId,
  FluidSpecificAnswers,
  getFluidClassification,
  summarizeDailyHydrationHomeostasis,
} from '../lib/fluidClassification';
import {
  FLUID_VOLUME_UNITS,
  FluidVolumeUnit,
  formatFluidVolumeDisplay,
  formatFluidVolumePair,
  formatMlAsUnitValue,
  getPreferredFluidVolumeUnit,
  getQuickVolumePresetsForDrink,
  getVolumeInputProps,
  getVolumeRangeError,
  parseFluidVolumeToMl,
} from '../lib/fluidVolumeUnits';
import { formatDateShort } from '../lib/formatters';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { computeMedicalFluidModifiers } from '../lib/medicalRecords';
import { MedicalRecord, WaterLog, WellnessProfile } from '../types/telemetry';
import { FluidClassArtwork } from './FluidClassArtwork';
import { QuickWaterResult } from './HomeHubView';

interface HydrationTrackerCardProps {
  selectedDate: string;
  dailyWaterGoalMl: number;
  profile?: WellnessProfile;
  medicalRecord?: MedicalRecord | null;
  waterLogs: WaterLog[];
  totalSteps?: number;
  workoutCaloriesBurnt?: number;
  onAddWaterLog: (
    entry: Omit<WaterLog, 'logId' | 'ownerId'>
  ) => void | Promise<QuickWaterResult>;
  onUpdateWaterLog: (entry: WaterLog) => void;
  onDeleteWaterLog: (logId: string) => void;
  onUpdateWaterGoal: (goalMl: number) => void;
  onAskSage?: () => void;
}

const GOAL_PRESETS_ML = [2000, 2500, 3000, 3500];

const INSTANT_WATER_PRESETS = [
  { amountMl: 250, label: '+25 cl', sublabel: 'Glass' },
  { amountMl: 500, label: '+50 cl', sublabel: 'Bottle' },
  { amountMl: 750, label: '+75 cl', sublabel: 'Flask' },
];

const QUICK_TIME_SLOTS = [
  { label: '08:00', hhmm: '08:00' },
  { label: '12:30', hhmm: '12:30' },
  { label: '16:00', hhmm: '16:00' },
  { label: '20:00', hhmm: '20:00' },
];

const ALCOHOL_ABV_PRESETS = [
  { label: '4.5% Beer / Cider', abv: 4.5 },
  { label: '12% Wine', abv: 12.0 },
  { label: '18% Cocktail / Liqueur', abv: 18.0 },
  { label: '40% Spirits / Neat', abv: 40.0 },
];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#284B38] dark:focus-visible:ring-[#91AD94]';

const INPUT_CLASS =
  'w-full min-h-[44px] px-3 py-2 text-sm rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] placeholder:text-[#525F54]/70 dark:placeholder:text-[#A9B7AA]/60 focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]';

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
}

function OptionButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-[44px] px-3.5 py-2 rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${FOCUS_RING} ${
        active
          ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
          : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
      }`}
    >
      {children}
    </button>
  );
}

export function HydrationTrackerCard({
  selectedDate,
  dailyWaterGoalMl,
  profile,
  medicalRecord = null,
  waterLogs,
  totalSteps = 0,
  workoutCaloriesBurnt = 0,
  onAddWaterLog,
  onUpdateWaterLog,
  onDeleteWaterLog,
  onUpdateWaterGoal,
  onAskSage,
}: HydrationTrackerCardProps) {
  const safeGoalMl = Math.min(10000, Math.max(500, dailyWaterGoalMl || 2500));
  const safeGoalL = safeGoalMl / 1000;

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalDraft, setGoalDraft] = useState(String(safeGoalMl));

  // Progressive disclosure: ordinary water logging happens in 1 tap above.
  const [showDetailedLogger, setShowDetailedLogger] = useState(false);

  // Shared honest sync feedback for one-tap and detailed fluid logging
  const [logBusy, setLogBusy] = useState(false);
  const [logNotice, setLogNotice] = useState<QuickWaterResult | null>(null);
  const [addedFeedback, setAddedFeedback] = useState<string | null>(null);
  const logSeqRef = useRef(0);
  const logTimerRef = useRef<number | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  // Detailed drink entry state
  const [selectedFluidId, setSelectedFluidId] =
    useState<FluidCategoryId>('plain_water');
  const [fluidAnswers, setFluidAnswers] = useState<FluidSpecificAnswers>(
    DEFAULT_FLUID_SPECIFIC_ANSWERS
  );
  const [abvInput, setAbvInput] = useState(
    String(DEFAULT_FLUID_SPECIFIC_ANSWERS.alcoholAbvPct)
  );
  const [volumeUnit, setVolumeUnit] = useState<FluidVolumeUnit>('cl');
  const [volumeUnitManualOverride, setVolumeUnitManualOverride] = useState(false);
  const [volumeInput, setVolumeInput] = useState('50');
  const [drinkLabelInput, setDrinkLabelInput] = useState(
    FLUID_CLASSIFICATION_MAP.plain_water.defaultDrinkLabel
  );
  const [drinkLabelCustomEdited, setDrinkLabelCustomEdited] = useState(false);
  const [intakeTimeInput, setIntakeTimeInput] = useState(() =>
    getCurrentTimeHHMM()
  );
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Timeline edit state
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editDateKey, setEditDateKey] = useState(selectedDate);
  const [editTimeHHMM, setEditTimeHHMM] = useState('12:00');
  const [editFluidId, setEditFluidId] =
    useState<FluidCategoryId>('plain_water');
  const [editDrinkLabel, setEditDrinkLabel] = useState('Water');
  const [editUnit, setEditUnit] = useState<FluidVolumeUnit>('cl');
  const [editVolumeValue, setEditVolumeValue] = useState('25');
  const [editAlcoholAbv, setEditAlcoholAbv] = useState('5.0');
  const [editCaffeineMg, setEditCaffeineMg] = useState('0');
  const [editSugarPer100, setEditSugarPer100] = useState('0');
  const [editDetailsSummary, setEditDetailsSummary] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [justSavedId, setJustSavedId] = useState<string | null>(null);

  useEffect(() => {
    setGoalDraft(String(safeGoalMl));
  }, [safeGoalMl]);

  useEffect(() => {
    if (!justSavedId) return;
    const t = window.setTimeout(() => setJustSavedId(null), 2400);
    return () => window.clearTimeout(t);
  }, [justSavedId]);

  useEffect(() => {
    return () => {
      if (logTimerRef.current !== null) {
        window.clearTimeout(logTimerRef.current);
      }
      if (addedTimerRef.current !== null) {
        window.clearTimeout(addedTimerRef.current);
      }
    };
  }, []);

  const triggerAddedFeedback = (label: string) => {
    if (addedTimerRef.current !== null) {
      window.clearTimeout(addedTimerRef.current);
    }
    setAddedFeedback(label);
    addedTimerRef.current = window.setTimeout(() => {
      addedTimerRef.current = null;
      setAddedFeedback(null);
    }, 2400);
  };

  const dispatchWaterLog = (
    entry: Omit<WaterLog, 'logId' | 'ownerId'>,
    pendingText: string,
    localFallbackText: string
  ) => {
    const seq = ++logSeqRef.current;
    if (logTimerRef.current !== null) {
      window.clearTimeout(logTimerRef.current);
      logTimerRef.current = null;
    }

    triggerAddedFeedback('Added');
    const maybeResult = onAddWaterLog(entry);

    if (
      maybeResult &&
      typeof (maybeResult as Promise<QuickWaterResult>).then === 'function'
    ) {
      setLogBusy(true);
      setLogNotice({ status: 'pending', message: pendingText });
      void (maybeResult as Promise<QuickWaterResult>).then((result) => {
        if (logSeqRef.current !== seq) return;
        setLogBusy(false);
        setLogNotice(result);
        logTimerRef.current = window.setTimeout(() => {
          if (logSeqRef.current === seq) {
            setLogNotice(null);
          }
        }, 4500);
      });
    } else {
      setLogNotice({ status: 'saved_local', message: localFallbackText });
      logTimerRef.current = window.setTimeout(() => {
        if (logSeqRef.current === seq) {
          setLogNotice(null);
        }
      }, 3200);
    }
  };

  const handleInstantWater = (amountMl: number) => {
    setFormError(null);
    const volLabel = formatFluidVolumeDisplay(amountMl, 'cl');
    dispatchWaterLog(
      {
        dateKey: selectedDate,
        amountMl,
        drinkLabel: 'Water',
        fluidCategory: 'plain_water',
        timeHHMM: getCurrentTimeHHMM(),
        notes: '',
      },
      `Added ${volLabel} of water — syncing...`,
      `Added ${volLabel} of water.`
    );
  };

  const activeFluidMeta = FLUID_CLASSIFICATION_MAP[selectedFluidId];
  const activePhysiology = useMemo(
    () => computeFluidPhysiology(selectedFluidId, fluidAnswers),
    [selectedFluidId, fluidAnswers]
  );

  const quickVolumePresets = useMemo(
    () =>
      getQuickVolumePresetsForDrink({
        category: selectedFluidId,
        drinkLabel: drinkLabelInput,
        alcoholAbvPct: fluidAnswers.alcoholAbvPct,
        displayUnit: volumeUnit,
      }),
    [selectedFluidId, drinkLabelInput, fluidAnswers.alcoholAbvPct, volumeUnit]
  );

  const applyUnitAndConvert = (
    nextUnit: FluidVolumeUnit,
    currentVal: string,
    currentUnit: FluidVolumeUnit,
    fallbackMl?: number
  ) => {
    if (nextUnit === currentUnit) return;
    const currentMl = parseFluidVolumeToMl(currentVal, currentUnit);
    if (currentMl !== null) {
      setVolumeInput(formatMlAsUnitValue(currentMl, nextUnit));
    } else if (typeof fallbackMl === 'number') {
      setVolumeInput(formatMlAsUnitValue(fallbackMl, nextUnit));
    } else {
      setVolumeInput(getVolumeInputProps(nextUnit).defaultValue);
    }
    setVolumeUnit(nextUnit);
  };

  const handleSelectFluidClass = (id: FluidCategoryId) => {
    setSelectedFluidId(id);
    setFormError(null);
    setVolumeUnitManualOverride(false);
    const nextLabel = drinkLabelCustomEdited
      ? drinkLabelInput
      : FLUID_CLASSIFICATION_MAP[id].defaultDrinkLabel;
    if (!drinkLabelCustomEdited) {
      setDrinkLabelInput(nextLabel);
    }
    const nextAbv =
      id === 'alcohol' && fluidAnswers.alcoholAbvPct <= 0
        ? 5.0
        : fluidAnswers.alcoholAbvPct;
    if (id === 'alcohol' && fluidAnswers.alcoholAbvPct <= 0) {
      setFluidAnswers((prev) => ({ ...prev, alcoholAbvPct: 5.0 }));
      setAbvInput('5.0');
    }
    const preferredUnit = getPreferredFluidVolumeUnit({
      category: id,
      drinkLabel: nextLabel,
      alcoholAbvPct: nextAbv,
    });
    if (preferredUnit !== volumeUnit) {
      applyUnitAndConvert(preferredUnit, volumeInput, volumeUnit, preferredUnit === 'ml' ? 150 : 500);
    }
  };

  const handleSwitchVolumeUnit = (nextUnit: FluidVolumeUnit) => {
    setVolumeUnitManualOverride(true);
    applyUnitAndConvert(nextUnit, volumeInput, volumeUnit);
  };

  const handlePickVolumePreset = (amountMl: number) => {
    setFormError(null);
    setVolumeInput(formatMlAsUnitValue(amountMl, volumeUnit));
  };

  const medicalModifiers = useMemo(
    () => computeMedicalFluidModifiers(medicalRecord),
    [medicalRecord]
  );

  const dayLogs = useMemo(
    () =>
      waterLogs
        .filter((log) => log.dateKey === selectedDate)
        .sort((a, b) => b.timeHHMM.localeCompare(a.timeHHMM)),
    [waterLogs, selectedDate]
  );

  const homeostasis = useMemo(
    () =>
      summarizeDailyHydrationHomeostasis({
        logs: dayLogs,
        dailyGoalMl: safeGoalMl,
        totalSteps,
        workoutCaloriesBurnt,
        age: profile?.age,
        medicalRecord,
      }),
    [dayLogs, safeGoalMl, totalSteps, workoutCaloriesBurnt, profile?.age, medicalRecord]
  );

  const bmiWhrBand = useMemo(
    () =>
      computeBmiWhrFluidTargetBand({
        totalRawL: homeostasis.totalRawL,
        netEffectiveHydrationL: homeostasis.netEffectiveHydrationL,
        weightKg: profile?.weightKg,
        heightCm: profile?.heightCm,
        waistCm: profile?.waistCm,
        hipCm: profile?.hipCm,
        sex: profile?.sex,
        medicalRecord,
      }),
    [
      homeostasis.totalRawL,
      homeostasis.netEffectiveHydrationL,
      profile?.weightKg,
      profile?.heightCm,
      profile?.waistCm,
      profile?.hipCm,
      profile?.sex,
      medicalRecord,
    ]
  );

  const minZoneStartPct = Math.round(
    (bmiWhrBand.minL / bmiWhrBand.scaleMaxL) * 100
  );
  const maxZoneEndPct = Math.round(
    (bmiWhrBand.maxL / bmiWhrBand.scaleMaxL) * 100
  );
  const currentBarPct =
    homeostasis.totalRawL <= 0
      ? 0
      : Math.min(
          100,
          Math.max(
            0,
            Math.round((homeostasis.totalRawL / bmiWhrBand.scaleMaxL) * 100)
          )
        );
  const targetMarkerPct = Math.min(
    98,
    Math.max(2, Math.round((safeGoalL / bmiWhrBand.scaleMaxL) * 100))
  );

  const showNetEffective =
    homeostasis.entryCount > 0 &&
    Math.abs(homeostasis.netEffectiveHydrationL - homeostasis.totalRawL) >= 0.01;

  const statusToneClass =
    bmiWhrBand.status === 'too_much'
      ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
      : bmiWhrBand.status === 'optimal'
      ? 'text-[#1F5E82] dark:text-[#9FD0EB]'
      : 'text-[#7E622B] dark:text-[#DBC189]';

  const progressFillClass =
    bmiWhrBand.status === 'too_much'
      ? 'bg-[#8F3F3F] dark:bg-[#B87B7B]'
      : bmiWhrBand.status === 'optimal'
      ? 'bg-[#2D769E] dark:bg-[#5BA8D1]'
      : 'bg-[#4B91B8] dark:bg-[#72B6D9]';

  const handleSubmitFluid = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedMl = parseFluidVolumeToMl(volumeInput, volumeUnit);
    if (parsedMl === null) {
      setFormError(getVolumeRangeError(volumeUnit));
      return;
    }
    if (selectedFluidId === 'alcohol') {
      const abvNum = Number(abvInput);
      if (!Number.isFinite(abvNum) || abvNum < 0 || abvNum > 95) {
        setFormError('Enter an alcohol percentage (% ABV) between 0% and 95%.');
        return;
      }
    }

    const cleanTime = /^\d{2}:\d{2}$/.test(intakeTimeInput)
      ? intakeTimeInput
      : getCurrentTimeHHMM();
    const cleanLabel =
      drinkLabelInput.trim().slice(0, 60) || activeFluidMeta.defaultDrinkLabel;
    const cleanNotes = notesInput.trim().slice(0, 200);

    setFormError(null);
    dispatchWaterLog(
      {
        dateKey: selectedDate,
        amountMl: parsedMl,
        drinkLabel: cleanLabel,
        fluidCategory: selectedFluidId,
        alcoholAbvPct: activePhysiology.alcoholAbvPct,
        caffeineMg: activePhysiology.caffeineMg,
        sugarGPer100Ml: activePhysiology.sugarGPer100Ml,
        hydrationFactorOverride: activePhysiology.hydrationFactor,
        intakeDetailsSummary: activePhysiology.intakeDetailsSummary,
        timeHHMM: cleanTime,
        notes: cleanNotes,
      },
      `Added ${formatFluidVolumeDisplay(parsedMl, volumeUnit)} of ${cleanLabel} — syncing...`,
      `Added ${formatFluidVolumeDisplay(parsedMl, volumeUnit)} of ${cleanLabel}.`
    );
    setNotesInput('');
    setDrinkLabelCustomEdited(false);
    setDrinkLabelInput(activeFluidMeta.defaultDrinkLabel);
  };

  const handleSaveGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Math.round(Number(goalDraft));
    if (!Number.isFinite(parsed) || parsed < 500 || parsed > 10000) {
      setFormError('Daily hydration goal must be between 0.50 L and 10.00 L.');
      return;
    }
    setFormError(null);
    onUpdateWaterGoal(parsed);
    setEditingGoal(false);
  };

  const openEditRecord = (log: WaterLog) => {
    const cls = getFluidClassification(log.drinkLabel, log.fluidCategory);
    setEditingLogId(log.logId);
    setEditDateKey(log.dateKey);
    setEditTimeHHMM(log.timeHHMM || '12:00');
    setEditFluidId(cls.id);
    setEditDrinkLabel(log.drinkLabel);
    const preferredUnit = getPreferredFluidVolumeUnit({
      category: cls.id,
      drinkLabel: log.drinkLabel,
      alcoholAbvPct: log.alcoholAbvPct,
    });
    setEditUnit(preferredUnit);
    setEditVolumeValue(formatMlAsUnitValue(log.amountMl, preferredUnit));
    setEditAlcoholAbv(
      String(
        typeof log.alcoholAbvPct === 'number'
          ? log.alcoholAbvPct
          : cls.id === 'alcohol'
          ? 5.0
          : 0
      )
    );
    setEditCaffeineMg(
      String(
        typeof log.caffeineMg === 'number'
          ? log.caffeineMg
          : cls.id === 'coffee_caffeinated'
          ? 95
          : 0
      )
    );
    setEditSugarPer100(
      String(
        typeof log.sugarGPer100Ml === 'number'
          ? log.sugarGPer100Ml
          : cls.estimatedSugarGPer100Ml
      )
    );
    setEditDetailsSummary(log.intakeDetailsSummary || '');
    setEditNotes(log.notes || '');
    setEditError(null);
  };

  const handleSwitchEditUnit = (nextUnit: FluidVolumeUnit) => {
    if (nextUnit === editUnit) return;
    const currentMl = parseFluidVolumeToMl(editVolumeValue, editUnit);
    if (currentMl !== null) {
      setEditVolumeValue(formatMlAsUnitValue(currentMl, nextUnit));
    }
    setEditUnit(nextUnit);
  };

  const handleSaveEditedRecord = (e: React.FormEvent, originalLog: WaterLog) => {
    e.preventDefault();
    const parsedMl = parseFluidVolumeToMl(editVolumeValue, editUnit);
    if (parsedMl === null) {
      setEditError(getVolumeRangeError(editUnit));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDateKey)) {
      setEditError('Pick a valid intake date.');
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(editTimeHHMM)) {
      setEditError('Enter the exact intake time (HH:MM).');
      return;
    }

    const parsedAbv = Number(editAlcoholAbv);
    const parsedCaf = Number(editCaffeineMg);
    const parsedSugar = Number(editSugarPer100);
    if (
      editFluidId === 'alcohol' &&
      (!Number.isFinite(parsedAbv) || parsedAbv < 0 || parsedAbv > 95)
    ) {
      setEditError('Alcohol % ABV must be between 0% and 95%.');
      return;
    }

    const cls = FLUID_CLASSIFICATION_MAP[editFluidId];
    const cleanAbv =
      editFluidId === 'alcohol' && Number.isFinite(parsedAbv)
        ? Math.round(Math.min(95, Math.max(0, parsedAbv)) * 10) / 10
        : 0;
    const cleanCaf = Number.isFinite(parsedCaf)
      ? Math.round(Math.min(1000, Math.max(0, parsedCaf)))
      : 0;
    const cleanSugar = Number.isFinite(parsedSugar)
      ? Math.round(Math.min(60, Math.max(0, parsedSugar)) * 10) / 10
      : cls.estimatedSugarGPer100Ml;

    const nextFactor =
      editFluidId === 'alcohol'
        ? computeFluidPhysiology('alcohol', {
            ...DEFAULT_FLUID_SPECIFIC_ANSWERS,
            alcoholAbvPct: cleanAbv,
            alcoholMixer:
              cleanSugar >= 7
                ? 'sweet_juice_soda'
                : cleanSugar >= 2
                ? 'dry_tonic'
                : 'neat_water',
          }).hydrationFactor
        : originalLog.fluidCategory === editFluidId &&
          typeof originalLog.hydrationFactorOverride === 'number'
        ? originalLog.hydrationFactorOverride
        : cls.hydrationFactor;

    const autoDetails =
      editFluidId === 'alcohol'
        ? `${cleanAbv.toFixed(1)}% ABV${
            cleanSugar > 0
              ? ` · ~${cleanSugar}g sugar/100ml`
              : ' · Low/no sugar mixer'
          }`
        : editDetailsSummary.trim().slice(0, 120) ||
          (cleanCaf > 0 ? `~${cleanCaf} mg caffeine` : undefined);

    onUpdateWaterLog({
      ...originalLog,
      dateKey: editDateKey,
      timeHHMM: editTimeHHMM,
      fluidCategory: editFluidId,
      drinkLabel: editDrinkLabel.trim().slice(0, 60) || cls.defaultDrinkLabel,
      amountMl: parsedMl,
      alcoholAbvPct: cleanAbv,
      caffeineMg: cleanCaf,
      sugarGPer100Ml: cleanSugar,
      hydrationFactorOverride: nextFactor,
      intakeDetailsSummary: autoDetails,
      notes: editNotes.trim().slice(0, 200),
    });
    setJustSavedId(originalLog.logId);
    setEditingLogId(null);
    setEditError(null);
  };

  return (
    <section
      id="daily-hydration-tracker"
      aria-label="Daily Hydration & Fluid Intake"
      className="space-y-8"
    >
      {/* 1. Hydration Hero — One Authoritative Readout & Goal */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h2 className="font-[family-name:var(--font-botanical)] text-2xl sm:text-3xl font-medium tracking-[-0.02em] text-[#343B35] dark:text-[#F2F0E8]">
              Hydration
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
              {formatDateShort(selectedDate)}
              <span aria-hidden="true"> · </span>
              <span>Target </span>
              <span className="font-mono tabular-nums font-medium text-[#343B35] dark:text-[#F2F0E8]">
                {safeGoalL.toFixed(2)} L
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setGoalDraft(String(safeGoalMl));
              setEditingGoal((prev) => !prev);
            }}
            aria-expanded={editingGoal}
            className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${FOCUS_RING}`}
          >
            <Target className="w-3.5 h-3.5 text-[#78977B] shrink-0" />
            <span>{editingGoal ? 'Close Goal' : 'Edit Goal'}</span>
          </button>
        </div>

        {/* Inline Daily Hydration Goal Editor */}
        {editingGoal && (
          <form
            onSubmit={handleSaveGoal}
            className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-5 space-y-4"
          >
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                Daily hydration target (0.50 L – 10.00 L)
              </div>
              <div className="flex flex-wrap gap-2">
                {GOAL_PRESETS_ML.map((preset) => (
                  <OptionButton
                    key={preset}
                    active={Number(goalDraft) === preset}
                    onClick={() => setGoalDraft(String(preset))}
                  >
                    <span className="font-mono tabular-nums">
                      {(preset / 1000).toFixed(1)} L
                    </span>
                  </OptionButton>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs text-[#525F54] dark:text-[#A9B7AA] block">
                  Custom target (ml)
                </span>
                <input
                  type="number"
                  min={500}
                  max={10000}
                  step={50}
                  value={goalDraft}
                  onChange={(e) => setGoalDraft(e.target.value)}
                  className="w-36 min-h-[44px] px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#284B38] dark:focus:ring-[#91AD94]"
                />
              </label>
              <button
                type="submit"
                className={`min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING}`}
              >
                Save Goal
              </button>
              <button
                type="button"
                onClick={() => setEditingGoal(false)}
                className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors whitespace-nowrap ${FOCUS_RING}`}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Authoritative Metric + Understated Optimal Range Bar */}
        <div className="space-y-4 border-y border-[#DEDCCF] dark:border-[#24352B] py-6">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono tabular-nums text-4xl sm:text-5xl font-semibold tracking-[-0.03em] text-[#343B35] dark:text-[#F2F0E8]">
                {homeostasis.totalRawL.toFixed(2)}
                <span className="ml-1.5 text-xl sm:text-2xl font-normal text-[#525F54] dark:text-[#A9B7AA]">
                  L
                </span>
              </span>
              <span className="text-xs sm:text-sm font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
                {formatMlAsUnitValue(homeostasis.totalRawMl, 'cl')} cl logged
              </span>
              {showNetEffective && (
                <span className="text-xs sm:text-sm text-[#525F54] dark:text-[#A9B7AA]">
                  <span aria-hidden="true">· </span>
                  <span className="font-mono tabular-nums">
                    {homeostasis.netEffectiveHydrationL.toFixed(2)} L
                  </span>{' '}
                  net effective
                </span>
              )}
            </div>

            <div
              className={`text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 ${statusToneClass}`}
            >
              {bmiWhrBand.status === 'too_much' ? (
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : bmiWhrBand.status === 'optimal' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{bmiWhrBand.statusLabel}</span>
            </div>
          </div>

          <div
            className="space-y-2"
            role="img"
            aria-label={`Hydration progress: ${homeostasis.totalRawL.toFixed(
              2
            )} L logged. Optimal range ${bmiWhrBand.minL.toFixed(
              2
            )} to ${bmiWhrBand.maxL.toFixed(2)} L. Target ${safeGoalL.toFixed(
              2
            )} L.`}
          >
            <div className="relative h-2.5 rounded-full bg-[#ECEAE0] dark:bg-[#1E2C23] overflow-hidden">
              {/* Personalized optimal zone band */}
              <div
                style={{
                  left: `${minZoneStartPct}%`,
                  width: `${Math.max(8, maxZoneEndPct - minZoneStartPct)}%`,
                }}
                className="absolute inset-y-0 bg-[#4B91B8]/20 border-x border-[#4B91B8]/55"
              />
              {/* Daily goal tick */}
              <div
                style={{ left: `${targetMarkerPct}%` }}
                className="absolute inset-y-0 w-px bg-[#343B35]/55 dark:bg-[#F2F0E8]/60 z-20"
              />
              {/* Current total fill */}
              <div
                style={{ width: `${currentBarPct}%` }}
                className={`relative z-10 h-full rounded-full transition-all duration-300 ${progressFillClass}`}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
              <span>0 L</span>
              <span className="font-medium text-[#1F5E82] dark:text-[#9FD0EB]">
                Optimal {bmiWhrBand.minL.toFixed(2)}–{bmiWhrBand.maxL.toFixed(2)} L
              </span>
              <span>{bmiWhrBand.scaleMaxL.toFixed(1)} L</span>
            </div>

            {medicalModifiers.hasClinicalInputs && medicalModifiers.cautionSummary && (
              <p className="text-[11px] text-[#1F5E82] dark:text-[#9FD0EB] pt-1">
                Medical record active: {medicalModifiers.cautionSummary}.
              </p>
            )}
          </div>

          {/* 2. Instant One-Tap Water Logging */}
          <div className="pt-2 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] inline-flex items-center gap-2">
                <span>Quick add plain water</span>
                {addedFeedback && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] animate-terra-fade-in"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{addedFeedback}</span>
                  </span>
                )}
              </span>
              <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                Records immediately for {formatDateShort(selectedDate)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {INSTANT_WATER_PRESETS.map((preset) => (
                <button
                  key={preset.amountMl}
                  type="button"
                  disabled={logBusy}
                  onClick={() => handleInstantWater(preset.amountMl)}
                  className={`min-h-[48px] px-3 py-2.5 rounded-2xl border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#284B38] dark:hover:border-[#91AD94] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] disabled:opacity-60 transition-colors flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 ${FOCUS_RING}`}
                >
                  <span className="inline-flex items-center gap-1 text-sm font-mono font-semibold tabular-nums text-[#1F5E82] dark:text-[#D5EAF5]">
                    <Droplets
                      className="w-3.5 h-3.5 text-[#2D769E] dark:text-[#7BB8DA] shrink-0"
                      aria-hidden="true"
                    />
                    {preset.label}
                  </span>
                  <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                    {preset.sublabel}
                  </span>
                </button>
              ))}
            </div>

            {logNotice && (
              <p
                role="status"
                aria-live="polite"
                className={`text-xs font-medium flex items-center gap-1.5 pt-0.5 ${
                  logNotice.status === 'failed'
                    ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                    : logNotice.status === 'pending' ||
                      logNotice.status === 'saved_local'
                    ? 'text-[#7E622B] dark:text-[#DBC189]'
                    : 'text-[#284B38] dark:text-[#A8C2AA]'
                }`}
              >
                {logNotice.status === 'failed' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{logNotice.message}</span>
              </p>
            )}

            {formError && !showDetailedLogger && (
              <p className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9]">
                {formError}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* 3. Progressive Disclosure — Other Drinks, Fluid Classes & Custom Timing */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowDetailedLogger((prev) => !prev);
          }}
          aria-expanded={showDetailedLogger}
          aria-controls="detailed-fluid-logger"
          className={`w-full min-h-[52px] px-4 py-3 rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] transition-colors flex items-center justify-between gap-3 text-left ${FOCUS_RING}`}
        >
          <div className="min-w-0">
            <div className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#284B38] dark:text-[#91AD94] shrink-0" />
              <span>Log another drink or add details</span>
            </div>
            <p className="mt-0.5 text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
              Electrolytes, tea, milk, coffee, juice, soda, alcohol, custom time or notes
            </p>
          </div>
          {showDetailedLogger ? (
            <ChevronUp className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#525F54] dark:text-[#A9B7AA] shrink-0" />
          )}
        </button>

        {showDetailedLogger && (
          <form
            id="detailed-fluid-logger"
            onSubmit={handleSubmitFluid}
            className="rounded-2xl border border-[#DEDCCF] dark:border-[#24352B] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-6 space-y-6"
          >
            {/* Step 1: All 8 Fluid Classes with Organic Framed Artwork */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
                  Choose Fluid Class
                </h3>
                <span className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
                  Optimal · Moderate · Watch
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {FLUID_CLASSIFICATIONS.map((cls) => {
                  const isSelected = cls.id === selectedFluidId;
                  const tierLabel =
                    cls.homeostasisTier === 'risk'
                      ? 'Watch'
                      : cls.homeostasisTier === 'watch'
                      ? 'Moderate'
                      : 'Optimal';
                  const tierTextClass =
                    cls.homeostasisTier === 'risk'
                      ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                      : cls.homeostasisTier === 'watch'
                      ? 'text-[#7E622B] dark:text-[#DBC189]'
                      : 'text-[#284B38] dark:text-[#A8C2AA]';
                  const selectedCardClass =
                    cls.homeostasisTier === 'risk'
                      ? 'border-[#8F3F3F] dark:border-[#B87B7B] bg-[#8F3F3F]/6 dark:bg-[#B87B7B]/10'
                      : cls.homeostasisTier === 'watch'
                      ? 'border-[#7E622B] dark:border-[#B6985A] bg-[#7E622B]/6 dark:bg-[#B6985A]/10'
                      : 'border-[#284B38] dark:border-[#91AD94] bg-[#ECEAE0] dark:bg-[#1E2C23]';

                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => handleSelectFluidClass(cls.id)}
                      aria-pressed={isSelected}
                      className={`group min-h-[112px] rounded-2xl border p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors ${FOCUS_RING} ${
                        isSelected
                          ? selectedCardClass
                          : 'border-[#DEDCCF] dark:border-[#24352B] bg-[#F6F5EF] dark:bg-[#0D1611] hover:border-[#78977B]'
                      }`}
                    >
                      <FluidClassArtwork category={cls.id} selected={isSelected} />
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-[#343B35] dark:text-[#F2F0E8] leading-tight">
                          {cls.shortLabel}
                        </div>
                        <div className={`text-[10px] font-medium ${tierTextClass}`}>
                          {tierLabel}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Class-Specific Questions */}
            <div className="pt-5 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-4">
              <div className="flex items-center gap-3">
                <FluidClassArtwork
                  category={selectedFluidId}
                  size="sm"
                  selected
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
                    {activeFluidMeta.title}
                  </div>
                  <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    {activeFluidMeta.examples}
                  </p>
                </div>
              </div>

              {selectedFluidId === 'plain_water' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Water Type
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.waterType === 'still'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, waterType: 'still' }))
                        }
                      >
                        Still / Filtered
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.waterType === 'mineral'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, waterType: 'mineral' }))
                        }
                      >
                        Mineral / Alkaline
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.waterType === 'sparkling'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            waterType: 'sparkling',
                          }))
                        }
                      >
                        Sparkling
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Temperature
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.waterTemp === 'cool'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, waterTemp: 'cool' }))
                        }
                      >
                        Cool / Chilled
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.waterTemp === 'room'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, waterTemp: 'room' }))
                        }
                      >
                        Room Temp
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.waterTemp === 'warm'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, waterTemp: 'warm' }))
                        }
                      >
                        Warm
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'electrolyte_ors' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Sugar &amp; Salt Strength
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.electrolyteFormula === 'zero_sugar'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            electrolyteFormula: 'zero_sugar',
                          }))
                        }
                      >
                        Zero-Sugar Tab
                      </OptionButton>
                      <OptionButton
                        active={
                          fluidAnswers.electrolyteFormula === 'standard_ors'
                        }
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            electrolyteFormula: 'standard_ors',
                          }))
                        }
                      >
                        Standard ORS / Coconut
                      </OptionButton>
                      <OptionButton
                        active={
                          fluidAnswers.electrolyteFormula === 'sports_sugar'
                        }
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            electrolyteFormula: 'sports_sugar',
                          }))
                        }
                      >
                        Sports Drink (Sugared)
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Why are you taking electrolytes?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.electrolyteReason === 'daily'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            electrolyteReason: 'daily',
                          }))
                        }
                      >
                        Daily Balance
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.electrolyteReason === 'sweat'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            electrolyteReason: 'sweat',
                          }))
                        }
                      >
                        Workout / Heavy Sweat
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.electrolyteReason === 'illness'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            electrolyteReason: 'illness',
                          }))
                        }
                      >
                        Illness / Recovery
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'herbal_unsweetened_tea' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Tea Infusion Type
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.herbalBlend === 'caffeine_free'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            herbalBlend: 'caffeine_free',
                          }))
                        }
                      >
                        Chamomile / Mint (0 mg)
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.herbalBlend === 'green_tea'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            herbalBlend: 'green_tea',
                          }))
                        }
                      >
                        Green / White Tea
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.herbalBlend === 'hibiscus_ginger'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            herbalBlend: 'hibiscus_ginger',
                          }))
                        }
                      >
                        Hibiscus / Ginger
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Did you add honey or sugar?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.herbalSweetener === 'none'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            herbalSweetener: 'none',
                          }))
                        }
                      >
                        Unsweetened
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.herbalSweetener === 'light_honey'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            herbalSweetener: 'light_honey',
                          }))
                        }
                      >
                        Light Honey
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.herbalSweetener === 'sweetened'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            herbalSweetener: 'sweetened',
                          }))
                        }
                      >
                        Sweetened
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'milk_dairy_alt' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Milk / Shake Base
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.milkBase === 'dairy'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, milkBase: 'dairy' }))
                        }
                      >
                        Dairy Milk
                      </OptionButton>
                      <OptionButton
                        active={
                          fluidAnswers.milkBase === 'almond_soy_unsweetened'
                        }
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            milkBase: 'almond_soy_unsweetened',
                          }))
                        }
                      >
                        Soy / Almond
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.milkBase === 'oat'}
                        onClick={() =>
                          setFluidAnswers((p) => ({ ...p, milkBase: 'oat' }))
                        }
                      >
                        Oat Milk
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.milkBase === 'protein_shake'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            milkBase: 'protein_shake',
                          }))
                        }
                      >
                        Protein Shake
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Sweetening / Flavor
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.milkSweetener === 'plain'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            milkSweetener: 'plain',
                          }))
                        }
                      >
                        Plain / Unsweetened
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.milkSweetener === 'light_vanilla'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            milkSweetener: 'light_vanilla',
                          }))
                        }
                      >
                        Lightly Sweetened
                      </OptionButton>
                      <OptionButton
                        active={
                          fluidAnswers.milkSweetener === 'chocolate_sweet'
                        }
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            milkSweetener: 'chocolate_sweet',
                          }))
                        }
                      >
                        Chocolate / Sweet
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'coffee_caffeinated' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Caffeine Strength
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.coffeeStrength === 'mild_1shot'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeStrength: 'mild_1shot',
                          }))
                        }
                      >
                        1 Shot (~75 mg)
                      </OptionButton>
                      <OptionButton
                        active={
                          fluidAnswers.coffeeStrength === 'standard_2shot'
                        }
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeStrength: 'standard_2shot',
                          }))
                        }
                      >
                        2 Shots (~150 mg)
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.coffeeStrength === 'strong_3shot'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeStrength: 'strong_3shot',
                          }))
                        }
                      >
                        Strong (~240 mg)
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.coffeeStrength === 'tea_matcha'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeStrength: 'tea_matcha',
                          }))
                        }
                      >
                        Black Tea / Matcha
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Milk or Sugar Added?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.coffeeAddIns === 'black'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeAddIns: 'black',
                          }))
                        }
                      >
                        Black (No Sugar)
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.coffeeAddIns === 'milk_only'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeAddIns: 'milk_only',
                          }))
                        }
                      >
                        With Milk Only
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.coffeeAddIns === 'sweet_syrup'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            coffeeAddIns: 'sweet_syrup',
                          }))
                        }
                      >
                        Sweet / Syrup
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'fruit_juice' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Juice Purity
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.juicePurity === 'fresh_100'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            juicePurity: 'fresh_100',
                          }))
                        }
                      >
                        100% Fresh / Smoothie
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.juicePurity === 'concentrate'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            juicePurity: 'concentrate',
                          }))
                        }
                      >
                        Bottled Concentrate
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.juicePurity === 'nectar_sweetened'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            juicePurity: 'nectar_sweetened',
                          }))
                        }
                      >
                        Sweetened Juice Drink
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Diluted with Water?
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.juiceDilution === 'full'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            juiceDilution: 'full',
                          }))
                        }
                      >
                        Full Strength
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.juiceDilution === 'half_water'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            juiceDilution: 'half_water',
                          }))
                        }
                      >
                        Half-Diluted (50/50 Water)
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'sweetened_soda' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Sugar Variant
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.sodaVariant === 'regular_sugar'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            sodaVariant: 'regular_sugar',
                          }))
                        }
                      >
                        Regular Full-Sugar
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.sodaVariant === 'zero_diet'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            sodaVariant: 'zero_diet',
                          }))
                        }
                      >
                        Zero-Sugar / Diet
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.sodaVariant === 'energy_drink'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            sodaVariant: 'energy_drink',
                            sodaCaffeine: 'energy_high',
                          }))
                        }
                      >
                        Energy Drink
                      </OptionButton>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                      Caffeine Level
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <OptionButton
                        active={fluidAnswers.sodaCaffeine === 'none'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            sodaCaffeine: 'none',
                          }))
                        }
                      >
                        Caffeine-Free
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.sodaCaffeine === 'cola_light'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            sodaCaffeine: 'cola_light',
                          }))
                        }
                      >
                        Standard (~35 mg)
                      </OptionButton>
                      <OptionButton
                        active={fluidAnswers.sodaCaffeine === 'energy_high'}
                        onClick={() =>
                          setFluidAnswers((p) => ({
                            ...p,
                            sodaCaffeine: 'energy_high',
                          }))
                        }
                      >
                        High (~160 mg)
                      </OptionButton>
                    </div>
                  </div>
                </div>
              )}

              {selectedFluidId === 'alcohol' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <label className="md:col-span-4 block space-y-1.5">
                      <span className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9] block">
                        Alcohol Percentage (% ABV)
                      </span>
                      <div className="relative">
                        <input
                          type="number"
                          min={0}
                          max={95}
                          step={0.5}
                          value={abvInput}
                          onChange={(e) => {
                            setAbvInput(e.target.value);
                            const num = Number(e.target.value);
                            if (Number.isFinite(num)) {
                              setFluidAnswers((p) => ({
                                ...p,
                                alcoholAbvPct: Math.min(95, Math.max(0, num)),
                              }));
                            }
                          }}
                          className="w-full min-h-[44px] px-3 pr-14 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#8F3F3F]/45 dark:border-[#B87B7B]/55 bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] focus:outline-none focus:ring-2 focus:ring-[#8F3F3F]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-[#525F54] dark:text-[#A9B7AA]">
                          % ABV
                        </span>
                      </div>
                    </label>

                    <div className="md:col-span-8 flex flex-wrap gap-2">
                      {ALCOHOL_ABV_PRESETS.map((preset) => (
                        <OptionButton
                          key={preset.abv}
                          active={
                            Math.abs(fluidAnswers.alcoholAbvPct - preset.abv) <
                            0.25
                          }
                          onClick={() => {
                            setAbvInput(String(preset.abv));
                            setFluidAnswers((p) => ({
                              ...p,
                              alcoholAbvPct: preset.abv,
                            }));
                            setVolumeUnitManualOverride(false);
                            const preferred = getPreferredFluidVolumeUnit({
                              category: 'alcohol',
                              drinkLabel: drinkLabelInput,
                              alcoholAbvPct: preset.abv,
                            });
                            if (preferred !== volumeUnit) {
                              applyUnitAndConvert(
                                preferred,
                                volumeInput,
                                volumeUnit,
                                preferred === 'ml' ? 150 : 500
                              );
                            }
                          }}
                        >
                          {preset.label}
                        </OptionButton>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                        Mixer / Sugar Added
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <OptionButton
                          active={fluidAnswers.alcoholMixer === 'neat_water'}
                          onClick={() =>
                            setFluidAnswers((p) => ({
                              ...p,
                              alcoholMixer: 'neat_water',
                            }))
                          }
                        >
                          Neat / Water / Soda Water
                        </OptionButton>
                        <OptionButton
                          active={fluidAnswers.alcoholMixer === 'dry_tonic'}
                          onClick={() =>
                            setFluidAnswers((p) => ({
                              ...p,
                              alcoholMixer: 'dry_tonic',
                            }))
                          }
                        >
                          Dry Tonic / Wine
                        </OptionButton>
                        <OptionButton
                          active={
                            fluidAnswers.alcoholMixer === 'sweet_juice_soda'
                          }
                          onClick={() =>
                            setFluidAnswers((p) => ({
                              ...p,
                              alcoholMixer: 'sweet_juice_soda',
                            }))
                          }
                        >
                          Sweet Soda / Juice Mixer
                        </OptionButton>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                        Taken With Food?
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <OptionButton
                          active={fluidAnswers.alcoholFoodContext === 'with_food'}
                          onClick={() =>
                            setFluidAnswers((p) => ({
                              ...p,
                              alcoholFoodContext: 'with_food',
                            }))
                          }
                        >
                          With a Meal
                        </OptionButton>
                        <OptionButton
                          active={
                            fluidAnswers.alcoholFoodContext === 'empty_stomach'
                          }
                          onClick={() =>
                            setFluidAnswers((p) => ({
                              ...p,
                              alcoholFoodContext: 'empty_stomach',
                            }))
                          }
                        >
                          Empty Stomach
                        </OptionButton>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activePhysiology.intakeDetailsSummary && (
                <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                  Effective hydration factor:{' '}
                  <span className="font-mono tabular-nums font-medium text-[#343B35] dark:text-[#F2F0E8]">
                    {Math.round(activePhysiology.hydrationFactor * 100)}%
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{activePhysiology.intakeDetailsSummary}</span>
                </p>
              )}
            </div>

            {/* Volume & Time Presets + Form Fields */}
            <div className="pt-5 border-t border-[#DEDCCF] dark:border-[#24352B] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
                    Size:
                  </span>
                  {quickVolumePresets.map((opt) => {
                    const currentMl = parseFluidVolumeToMl(volumeInput, volumeUnit);
                    const isSelectedSize = currentMl === opt.amountMl;
                    return (
                      <OptionButton
                        key={opt.amountMl}
                        active={isSelectedSize}
                        onClick={() => handlePickVolumePreset(opt.amountMl)}
                      >
                        <span className="font-mono tabular-nums">
                          {opt.label}
                        </span>
                      </OptionButton>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIntakeTimeInput(getCurrentTimeHHMM())}
                    className={`min-h-[44px] px-3 py-2 rounded-full border border-[#78977B] text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors ${FOCUS_RING}`}
                  >
                    Now
                  </button>
                  {QUICK_TIME_SLOTS.map((slot) => (
                    <button
                      key={slot.hhmm}
                      type="button"
                      onClick={() => setIntakeTimeInput(slot.hhmm)}
                      className={`min-h-[44px] px-3 py-2 rounded-full border text-xs font-mono tabular-nums transition-colors ${FOCUS_RING} ${
                        intakeTimeInput === slot.hhmm
                          ? 'border-[#284B38] bg-[#284B38] text-[#F6F5EF] dark:border-[#78977B] dark:bg-[#78977B] dark:text-[#0D1611]'
                          : 'border-[#DEDCCF] dark:border-[#2A3F32] bg-[#F6F5EF] dark:bg-[#0D1611] text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B]'
                      }`}
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <label className="sm:col-span-3 block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                    Time Drank
                  </span>
                  <input
                    type="time"
                    required
                    value={intakeTimeInput}
                    onChange={(e) => setIntakeTimeInput(e.target.value)}
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </label>

                <div className="sm:col-span-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                      Volume ({volumeUnit})
                    </span>
                    <div className="inline-flex rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] overflow-hidden">
                      {FLUID_VOLUME_UNITS.map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => handleSwitchVolumeUnit(unit)}
                          aria-pressed={volumeUnit === unit}
                          className={`min-h-[44px] min-w-[44px] px-2.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                            volumeUnit === unit
                              ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                              : 'bg-[#F6F5EF] dark:bg-[#0D1611] text-[#525F54] dark:text-[#A9B7AA]'
                          }`}
                        >
                          {unit}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min={getVolumeInputProps(volumeUnit).min}
                    max={getVolumeInputProps(volumeUnit).max}
                    step={getVolumeInputProps(volumeUnit).step}
                    value={volumeInput}
                    onChange={(e) => setVolumeInput(e.target.value)}
                    aria-label={`Fluid volume in ${volumeUnit}`}
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </div>

                <label className="sm:col-span-5 block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                    Drink Name
                  </span>
                  <input
                    type="text"
                    maxLength={60}
                    value={drinkLabelInput}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setDrinkLabelCustomEdited(true);
                      setDrinkLabelInput(nextName);
                      if (!volumeUnitManualOverride) {
                        const preferred = getPreferredFluidVolumeUnit({
                          category: selectedFluidId,
                          drinkLabel: nextName,
                          alcoholAbvPct: fluidAnswers.alcoholAbvPct,
                        });
                        if (preferred !== volumeUnit) {
                          applyUnitAndConvert(
                            preferred,
                            volumeInput,
                            volumeUnit,
                            preferred === 'ml' ? 150 : 500
                          );
                        }
                      }
                    }}
                    placeholder={activeFluidMeta.defaultDrinkLabel}
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="sm:col-span-8 block space-y-1.5">
                  <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                    Note (optional)
                  </span>
                  <input
                    type="text"
                    maxLength={200}
                    value={notesInput}
                    onChange={(e) => setNotesInput(e.target.value)}
                    placeholder="With lunch, after run..."
                    className={INPUT_CLASS}
                  />
                </label>

                <div className="sm:col-span-4 space-y-1.5">
                  <button
                    type="submit"
                    disabled={logBusy}
                    className={`w-full min-h-[48px] px-5 py-2.5 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] disabled:opacity-60 text-[#F6F5EF] dark:text-[#0D1611] text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${FOCUS_RING}`}
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Save at {intakeTimeInput}</span>
                  </button>
                  {addedFeedback && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="text-xs font-semibold text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-1.5 animate-terra-fade-in"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Added — ready for next drink</span>
                    </p>
                  )}
                </div>
              </div>

              {formError && (
                <p className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9]">
                  {formError}
                </p>
              )}
            </div>
          </form>
        )}
      </div>

      {/* 4. Quiet Sage Hydration & Balance Summary (Unboxed Hairline Layout) */}
      <div className="border-t border-[#DEDCCF] dark:border-[#24352B] pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={SAGE_PORTRAIT_IMAGE.src}
              alt="Sage"
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover border border-[#DEDCCF] dark:border-[#2A3F32] shrink-0"
            />
            <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
              Sage Balance Note
            </h3>
          </div>

          {onAskSage && (
            <button
              type="button"
              onClick={onAskSage}
              className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] bg-[#FAF9F5] dark:bg-[#132018] hover:border-[#78977B] text-xs font-semibold text-[#284B38] dark:text-[#F2F0E8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${FOCUS_RING}`}
            >
              <span>Ask Sage About Fluids</span>
            </button>
          )}
        </div>

        <p className="text-sm text-[#343B35] dark:text-[#F2F0E8]/90 leading-relaxed max-w-3xl">
          {homeostasis.homeostasisSummary}
        </p>

        <div className="grid grid-cols-3 divide-x divide-[#DEDCCF] dark:divide-[#24352B] pt-2">
          <div className="pr-3 sm:pr-5">
            <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
              Longest gap
            </div>
            <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              {homeostasis.longestDryGapMin > 0
                ? `${Math.floor(homeostasis.longestDryGapMin / 60)}h ${
                    homeostasis.longestDryGapMin % 60
                  }m`
                : homeostasis.entryCount > 0
                ? 'Single'
                : '—'}
            </div>
          </div>
          <div className="px-3 sm:px-5">
            <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
              First / last
            </div>
            <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              {homeostasis.firstDrinkTime
                ? `${homeostasis.firstDrinkTime}–${homeostasis.latestDrinkTime}`
                : '—'}
            </div>
          </div>
          <div className="pl-3 sm:pl-5">
            <div className="text-[11px] text-[#525F54] dark:text-[#A9B7AA]">
              Entries
            </div>
            <div className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8]">
              {homeostasis.entryCount}
            </div>
          </div>
        </div>
      </div>

      {/* 5. Clean Chronological Timeline with Accessible Edit & Delete */}
      <div className="border-t border-[#DEDCCF] dark:border-[#24352B] pt-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="font-[family-name:var(--font-botanical)] text-lg font-medium text-[#343B35] dark:text-[#F2F0E8]">
              Recorded Fluids
            </h3>
            <p className="text-xs text-[#525F54] dark:text-[#A9B7AA]">
              {formatDateShort(selectedDate)}
              <span aria-hidden="true"> · </span>
              <span>Select Edit to change date, time, fluid class, or details</span>
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#525F54] dark:text-[#A9B7AA]">
            {dayLogs.length} {dayLogs.length === 1 ? 'entry' : 'entries'}
            <span aria-hidden="true"> · </span>
            {homeostasis.totalRawL.toFixed(2)} L
          </span>
        </div>

        {dayLogs.length === 0 ? (
          <p className="py-6 text-sm text-[#525F54] dark:text-[#A9B7AA] border-y border-dashed border-[#DEDCCF] dark:border-[#24352B]">
            No fluids recorded for {formatDateShort(selectedDate)} yet. Use +25 cl,
            +50 cl, or +75 cl above to log water in one tap.
          </p>
        ) : (
          <ol className="divide-y divide-[#DEDCCF] dark:divide-[#24352B] border-y border-[#DEDCCF] dark:border-[#24352B]">
            {dayLogs.map((log) => {
              const cls = getFluidClassification(
                log.drinkLabel,
                log.fluidCategory
              );
              const isEditing = editingLogId === log.logId;
              const wasSaved = justSavedId === log.logId;
              const tierCue =
                cls.homeostasisTier === 'risk'
                  ? 'Watch'
                  : cls.homeostasisTier === 'watch'
                  ? 'Moderate'
                  : null;
              const tierCueClass =
                cls.homeostasisTier === 'risk'
                  ? 'text-[#8F3F3F] dark:text-[#E2A9A9]'
                  : 'text-[#7E622B] dark:text-[#DBC189]';

              if (isEditing) {
                return (
                  <li key={log.logId} className="py-4">
                    <form
                      onSubmit={(e) => handleSaveEditedRecord(e, log)}
                      className="rounded-2xl border border-[#284B38] dark:border-[#91AD94] bg-[#FAF9F5] dark:bg-[#132018] p-4 sm:p-5 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DEDCCF] dark:border-[#24352B]">
                        <span className="text-sm font-semibold text-[#343B35] dark:text-[#F2F0E8] inline-flex items-center gap-2">
                          <Pencil className="w-3.5 h-3.5 text-[#284B38] dark:text-[#91AD94]" />
                          <span>Edit Hydration Record</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLogId(null);
                            setEditError(null);
                          }}
                          aria-label="Close record editor"
                          className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#343B35] dark:hover:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors ${FOCUS_RING}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <label className="sm:col-span-3 block space-y-1.5">
                          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                            Date
                          </span>
                          <input
                            type="date"
                            value={editDateKey}
                            onChange={(e) => setEditDateKey(e.target.value)}
                            className={`${INPUT_CLASS} font-mono text-xs`}
                          />
                        </label>

                        <label className="sm:col-span-2 block space-y-1.5">
                          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                            Time
                          </span>
                          <input
                            type="time"
                            value={editTimeHHMM}
                            onChange={(e) => setEditTimeHHMM(e.target.value)}
                            className={`${INPUT_CLASS} font-mono text-xs`}
                          />
                        </label>

                        <label className="sm:col-span-4 block space-y-1.5">
                          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                            Fluid Class
                          </span>
                          <select
                            value={editFluidId}
                            onChange={(e) => {
                              const nextId = e.target.value as FluidCategoryId;
                              setEditFluidId(nextId);
                              const nextCls = FLUID_CLASSIFICATION_MAP[nextId];
                              setEditSugarPer100(
                                String(nextCls.estimatedSugarGPer100Ml)
                              );
                              if (
                                nextId === 'alcohol' &&
                                Number(editAlcoholAbv) <= 0
                              ) {
                                setEditAlcoholAbv('5.0');
                              } else if (nextId !== 'alcohol') {
                                setEditAlcoholAbv('0');
                              }
                            }}
                            className={`${INPUT_CLASS} text-xs`}
                          >
                            {FLUID_CLASSIFICATIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.title}
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="sm:col-span-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]">
                              Volume ({editUnit})
                            </span>
                            <div className="inline-flex rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] overflow-hidden">
                              {FLUID_VOLUME_UNITS.map((unit) => (
                                <button
                                  key={unit}
                                  type="button"
                                  onClick={() => handleSwitchEditUnit(unit)}
                                  aria-pressed={editUnit === unit}
                                  className={`min-h-[44px] min-w-[44px] text-xs font-semibold ${FOCUS_RING} ${
                                    editUnit === unit
                                      ? 'bg-[#284B38] text-[#F6F5EF] dark:bg-[#78977B] dark:text-[#0D1611]'
                                      : 'bg-[#F6F5EF] dark:bg-[#0D1611] text-[#525F54] dark:text-[#A9B7AA]'
                                  }`}
                                >
                                  {unit}
                                </button>
                              ))}
                            </div>
                          </div>
                          <input
                            type="number"
                            min={getVolumeInputProps(editUnit).min}
                            max={getVolumeInputProps(editUnit).max}
                            step={getVolumeInputProps(editUnit).step}
                            value={editVolumeValue}
                            onChange={(e) => setEditVolumeValue(e.target.value)}
                            className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                          />
                        </div>

                        <label className="sm:col-span-4 block space-y-1.5">
                          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                            Drink Name
                          </span>
                          <input
                            type="text"
                            maxLength={60}
                            value={editDrinkLabel}
                            onChange={(e) => setEditDrinkLabel(e.target.value)}
                            className={`${INPUT_CLASS} text-xs`}
                          />
                        </label>

                        {editFluidId === 'alcohol' && (
                          <label className="sm:col-span-2 block space-y-1.5">
                            <span className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9] block">
                              Alcohol (% ABV)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={95}
                              step={0.5}
                              value={editAlcoholAbv}
                              onChange={(e) => setEditAlcoholAbv(e.target.value)}
                              className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                            />
                          </label>
                        )}

                        {(editFluidId === 'coffee_caffeinated' ||
                          editFluidId === 'sweetened_soda' ||
                          editFluidId === 'herbal_unsweetened_tea') && (
                          <label className="sm:col-span-2 block space-y-1.5">
                            <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                              Caffeine (mg)
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={1000}
                              step={5}
                              value={editCaffeineMg}
                              onChange={(e) => setEditCaffeineMg(e.target.value)}
                              className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                            />
                          </label>
                        )}

                        <label className="sm:col-span-2 block space-y-1.5">
                          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                            Sugar (g/100ml)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            step={0.5}
                            value={editSugarPer100}
                            onChange={(e) => setEditSugarPer100(e.target.value)}
                            className={`${INPUT_CLASS} font-mono tabular-nums text-xs`}
                          />
                        </label>

                        <label
                          className={`${
                            editFluidId === 'alcohol' ||
                            editFluidId === 'coffee_caffeinated' ||
                            editFluidId === 'sweetened_soda' ||
                            editFluidId === 'herbal_unsweetened_tea'
                              ? 'sm:col-span-4'
                              : 'sm:col-span-6'
                          } block space-y-1.5`}
                        >
                          <span className="text-xs font-medium text-[#525F54] dark:text-[#A9B7AA] block">
                            Notes
                          </span>
                          <input
                            type="text"
                            maxLength={200}
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            placeholder="Reason, brand, or correction note..."
                            className={`${INPUT_CLASS} text-xs`}
                          />
                        </label>
                      </div>

                      {editError && (
                        <p className="text-xs font-medium text-[#8F3F3F] dark:text-[#E2A9A9]">
                          {editError}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLogId(null);
                            onDeleteWaterLog(log.logId);
                          }}
                          className={`min-h-[44px] px-4 py-2 rounded-full border border-[#8F3F3F]/40 dark:border-[#B87B7B]/45 text-xs font-semibold text-[#8F3F3F] dark:text-[#E2A9A9] hover:bg-[#8F3F3F]/10 inline-flex items-center gap-1.5 transition-colors ${FOCUS_RING}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Entry</span>
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLogId(null);
                              setEditError(null);
                            }}
                            className={`min-h-[44px] px-4 py-2 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors ${FOCUS_RING}`}
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className={`min-h-[44px] px-5 py-2 rounded-full bg-[#284B38] hover:bg-[#1F3C2C] dark:bg-[#78977B] dark:hover:bg-[#89A78C] text-[#F6F5EF] dark:text-[#0D1611] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${FOCUS_RING}`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save Changes</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  </li>
                );
              }

              const detailParts: string[] = [cls.shortLabel];
              if (
                typeof log.alcoholAbvPct === 'number' &&
                log.alcoholAbvPct > 0
              ) {
                detailParts.push(`${log.alcoholAbvPct.toFixed(1)}% ABV`);
              } else if (log.intakeDetailsSummary) {
                detailParts.push(log.intakeDetailsSummary);
              }

              return (
                <li
                  key={log.logId}
                  className={`py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors ${
                    wasSaved ? 'bg-[#ECEAE0]/60 dark:bg-[#1E2C23]/60 -mx-2 px-2 rounded-xl' : ''
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    <time
                      dateTime={`${log.dateKey}T${log.timeHHMM}`}
                      className="w-12 shrink-0 pt-2.5 sm:pt-0 font-mono tabular-nums text-xs font-medium text-[#525F54] dark:text-[#A9B7AA]"
                    >
                      {log.timeHHMM}
                    </time>
                    <FluidClassArtwork category={cls.id} size="sm" />
                    <div className="min-w-0 space-y-0.5 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-medium text-[#343B35] dark:text-[#F2F0E8] truncate">
                          {log.drinkLabel}
                        </span>
                        {tierCue && (
                          <span className={`text-[11px] font-medium ${tierCueClass}`}>
                            {tierCue}
                          </span>
                        )}
                        {wasSaved && (
                          <span className="text-[11px] font-medium text-[#284B38] dark:text-[#A8C2AA] inline-flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            Saved
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#525F54] dark:text-[#A9B7AA] truncate">
                        {detailParts.join(' · ')}
                        {log.notes ? ` · ${log.notes}` : ''}
                      </p>
                    </div>
                  </div>

                  {(() => {
                    const preferredRowUnit = getPreferredFluidVolumeUnit({
                      category: cls.id,
                      drinkLabel: log.drinkLabel,
                      alcoholAbvPct: log.alcoholAbvPct,
                    });
                    const volumePair = formatFluidVolumePair(log.amountMl, preferredRowUnit);
                    return (
                      <div className="flex items-center justify-between sm:justify-end gap-2 pl-[60px] sm:pl-0 shrink-0">
                        <span className="font-mono tabular-nums text-sm font-semibold text-[#284B38] dark:text-[#F2F0E8] mr-1">
                          {volumePair.primary}
                          <span className="ml-1.5 text-xs font-normal text-[#525F54] dark:text-[#A9B7AA]">
                            ({volumePair.secondary})
                          </span>
                        </span>

                        <button
                          type="button"
                          onClick={() => openEditRecord(log)}
                          aria-label={`Edit ${log.drinkLabel} at ${log.timeHHMM}`}
                          className={`min-h-[44px] min-w-[44px] px-3 rounded-full border border-[#DEDCCF] dark:border-[#2A3F32] text-xs font-medium text-[#343B35] dark:text-[#F2F0E8] hover:border-[#78977B] inline-flex items-center justify-center gap-1.5 transition-colors ${FOCUS_RING}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteWaterLog(log.logId)}
                          aria-label={`Delete ${volumePair.primary} ${log.drinkLabel} entry`}
                          className={`min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-[#525F54] dark:text-[#A9B7AA] hover:text-[#8F3F3F] dark:hover:text-[#E2A9A9] hover:bg-[#ECEAE0] dark:hover:bg-[#1E2C23] transition-colors ${FOCUS_RING}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })()}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
