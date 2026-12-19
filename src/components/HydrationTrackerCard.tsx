import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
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
import { formatDateShort } from '../lib/formatters';
import { SAGE_PORTRAIT_IMAGE } from '../lib/toolImages';
import { WaterLog, WellnessProfile } from '../types/telemetry';
import { FluidClassArtwork } from './FluidClassArtwork';

interface HydrationTrackerCardProps {
  selectedDate: string;
  dailyWaterGoalMl: number;
  profile?: WellnessProfile;
  waterLogs: WaterLog[];
  totalSteps?: number;
  workoutCaloriesBurnt?: number;
  onAddWaterLog: (entry: Omit<WaterLog, 'logId' | 'ownerId'>) => void;
  onUpdateWaterLog: (entry: WaterLog) => void;
  onDeleteWaterLog: (logId: string) => void;
  onUpdateWaterGoal: (goalMl: number) => void;
  onAskSage?: () => void;
}

const GOAL_PRESETS_ML = [2000, 2500, 3000, 3500];

const QUICK_VOLUME_PRESETS = [
  { amountMl: 250, litres: '0.25', label: '0.25 L Glass' },
  { amountMl: 500, litres: '0.50', label: '0.50 L Bottle' },
  { amountMl: 750, litres: '0.75', label: '0.75 L Flask' },
  { amountMl: 1000, litres: '1.00', label: '1.00 L Jug' },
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

function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
}

function parseVolumeToMl(rawValue: string, unit: 'L' | 'ml'): number | null {
  const n = Number(rawValue);
  if (!Number.isFinite(n)) return null;
  const ml = unit === 'L' ? Math.round(n * 1000) : Math.round(n);
  if (ml < 10 || ml > 5000) return null;
  return ml;
}

function OptionPillButton({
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
      className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
        active
          ? 'border-sky-500 bg-sky-600 text-white shadow-xs'
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-400/60'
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

  // Step 1 & Step 2 intake entry state
  const [selectedFluidId, setSelectedFluidId] = useState<FluidCategoryId>('plain_water');
  const [fluidAnswers, setFluidAnswers] = useState<FluidSpecificAnswers>(
    DEFAULT_FLUID_SPECIFIC_ANSWERS
  );
  const [abvInput, setAbvInput] = useState(String(DEFAULT_FLUID_SPECIFIC_ANSWERS.alcoholAbvPct));
  const [volumeUnit, setVolumeUnit] = useState<'L' | 'ml'>('L');
  const [volumeInput, setVolumeInput] = useState('0.50');
  const [drinkLabelInput, setDrinkLabelInput] = useState(
    FLUID_CLASSIFICATION_MAP.plain_water.defaultDrinkLabel
  );
  const [drinkLabelCustomEdited, setDrinkLabelCustomEdited] = useState(false);
  const [intakeTimeInput, setIntakeTimeInput] = useState(() => getCurrentTimeHHMM());
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Clean Stored Records Space — Edit state when user opens any record to fix mistakes
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [editDateKey, setEditDateKey] = useState(selectedDate);
  const [editTimeHHMM, setEditTimeHHMM] = useState('12:00');
  const [editFluidId, setEditFluidId] = useState<FluidCategoryId>('plain_water');
  const [editDrinkLabel, setEditDrinkLabel] = useState('Water');
  const [editUnit, setEditUnit] = useState<'L' | 'ml'>('L');
  const [editVolumeValue, setEditVolumeValue] = useState('0.25');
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
    const t = window.setTimeout(() => setJustSavedId(null), 2200);
    return () => window.clearTimeout(t);
  }, [justSavedId]);

  const activeFluidMeta = FLUID_CLASSIFICATION_MAP[selectedFluidId];
  const activePhysiology = useMemo(
    () => computeFluidPhysiology(selectedFluidId, fluidAnswers),
    [selectedFluidId, fluidAnswers]
  );

  const handleSelectFluidClass = (id: FluidCategoryId) => {
    setSelectedFluidId(id);
    setFormError(null);
    if (!drinkLabelCustomEdited) {
      setDrinkLabelInput(FLUID_CLASSIFICATION_MAP[id].defaultDrinkLabel);
    }
    if (id === 'alcohol' && fluidAnswers.alcoholAbvPct <= 0) {
      setFluidAnswers((prev) => ({ ...prev, alcoholAbvPct: 5.0 }));
      setAbvInput('5.0');
    }
  };

  const handleSwitchVolumeUnit = (nextUnit: 'L' | 'ml') => {
    if (nextUnit === volumeUnit) return;
    const currentMl = parseVolumeToMl(volumeInput, volumeUnit);
    if (currentMl !== null) {
      setVolumeInput(
        nextUnit === 'L' ? (currentMl / 1000).toFixed(2) : String(currentMl)
      );
    } else {
      setVolumeInput(nextUnit === 'L' ? '0.50' : '500');
    }
    setVolumeUnit(nextUnit);
  };

  const handlePickVolumePreset = (preset: (typeof QUICK_VOLUME_PRESETS)[number]) => {
    setFormError(null);
    setVolumeInput(volumeUnit === 'L' ? preset.litres : String(preset.amountMl));
  };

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
      }),
    [dayLogs, safeGoalMl, totalSteps, workoutCaloriesBurnt, profile?.age]
  );

  const bmiWhrBand = useMemo(
    () =>
      computeBmiWhrFluidTargetBand({
        totalRawL: homeostasis.totalRawL,
        weightKg: profile?.weightKg,
        heightCm: profile?.heightCm,
        waistCm: profile?.waistCm,
        hipCm: profile?.hipCm,
        sex: profile?.sex,
      }),
    [
      homeostasis.totalRawL,
      profile?.weightKg,
      profile?.heightCm,
      profile?.waistCm,
      profile?.hipCm,
      profile?.sex,
    ]
  );

  const rawPct = Math.round(
    (homeostasis.totalRawL / Math.max(0.5, bmiWhrBand.maxL)) * 100
  );
  const progressPct = Math.min(100, Math.max(0, rawPct));
  const minZoneStartPct = Math.round(
    (bmiWhrBand.minL / bmiWhrBand.scaleMaxL) * 100
  );
  const maxZoneEndPct = Math.round(
    (bmiWhrBand.maxL / bmiWhrBand.scaleMaxL) * 100
  );
  const currentBarPct = Math.min(
    100,
    Math.max(0, Math.round((homeostasis.totalRawL / bmiWhrBand.scaleMaxL) * 100))
  );

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (progressPct / 100) * circumference;

  const ringStrokeClass =
    bmiWhrBand.status === 'too_much'
      ? 'stroke-rose-500'
      : bmiWhrBand.status === 'optimal'
      ? 'stroke-emerald-500'
      : 'stroke-sky-500';

  const handleSubmitFluid = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedMl = parseVolumeToMl(volumeInput, volumeUnit);
    if (parsedMl === null) {
      setFormError(
        volumeUnit === 'L'
          ? 'Enter a fluid volume between 0.01 L and 5.00 L.'
          : 'Enter a fluid volume between 10 ml and 5,000 ml.'
      );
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
    onAddWaterLog({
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
    });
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
    setEditUnit('L');
    setEditVolumeValue((log.amountMl / 1000).toFixed(2));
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

  const handleSwitchEditUnit = (nextUnit: 'L' | 'ml') => {
    if (nextUnit === editUnit) return;
    const currentMl = parseVolumeToMl(editVolumeValue, editUnit);
    if (currentMl !== null) {
      setEditVolumeValue(
        nextUnit === 'L' ? (currentMl / 1000).toFixed(2) : String(currentMl)
      );
    }
    setEditUnit(nextUnit);
  };

  const handleSaveEditedRecord = (e: React.FormEvent, originalLog: WaterLog) => {
    e.preventDefault();
    const parsedMl = parseVolumeToMl(editVolumeValue, editUnit);
    if (parsedMl === null) {
      setEditError(
        editUnit === 'L'
          ? 'Enter a valid volume between 0.01 L and 5.00 L.'
          : 'Enter a valid volume between 10 ml and 5,000 ml.'
      );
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

    // Recompute effective factor if alcohol % ABV changed or if user keeps standard class multiplier
    const nextFactor =
      editFluidId === 'alcohol'
        ? computeFluidPhysiology('alcohol', {
            ...DEFAULT_FLUID_SPECIFIC_ANSWERS,
            alcoholAbvPct: cleanAbv,
            alcoholMixer: cleanSugar >= 7 ? 'sweet_juice_soda' : cleanSugar >= 2 ? 'dry_tonic' : 'neat_water',
          }).hydrationFactor
        : originalLog.fluidCategory === editFluidId &&
          typeof originalLog.hydrationFactorOverride === 'number'
        ? originalLog.hydrationFactorOverride
        : cls.hydrationFactor;

    const autoDetails =
      editFluidId === 'alcohol'
        ? `${cleanAbv.toFixed(1)}% ABV${cleanSugar > 0 ? ` · ~${cleanSugar}g sugar/100ml` : ' · Low/no sugar mixer'}`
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
      aria-label="Daily Fluid Intake, Classification & Homeostasis Tracker"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white/88 dark:bg-[#0D1F15]/84 backdrop-blur-md p-5 sm:p-6 space-y-6"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Droplets className="w-4 h-4 text-sky-500 shrink-0" />
            <span>Fluids, Hydration &amp; Homeostasis</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Add each drink and its time for {formatDateShort(selectedDate)} so Sage can gently watch over your hydration.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
            Daily target{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {safeGoalL.toFixed(2)} L
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setGoalDraft(String(safeGoalMl));
              setEditingGoal((prev) => !prev);
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <Target className="w-3.5 h-3.5 text-sky-500" />
            <span>{editingGoal ? 'Close Goal' : 'Edit Goal'}</span>
          </button>
        </div>
      </div>

      {/* Inline Daily Hydration Goal Editor */}
      {editingGoal && (
        <form
          onSubmit={handleSaveGoal}
          className="p-4 rounded-xl border border-sky-500/30 bg-sky-500/5 space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Set Daily Net Hydration Target (0.50 L – 10.00 L)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {GOAL_PRESETS_ML.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setGoalDraft(String(preset))}
                  className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-mono tabular-nums transition-colors whitespace-nowrap ${
                    Number(goalDraft) === preset
                      ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {(preset / 1000).toFixed(1)} L ({preset.toLocaleString()} ml)
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-2">
              <span className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                Target (ml)
              </span>
              <input
                type="number"
                min={500}
                max={10000}
                step={50}
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                className="w-32 min-h-[38px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </label>
            <button
              type="submit"
              className="min-h-[38px] px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              Save Goal
            </button>
            <button
              type="button"
              onClick={() => setEditingGoal(false)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Homeostasis Telemetry Ring + Sage Readout Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-5 flex items-center gap-5">
          <div className="relative w-32 h-32 sm:w-36 sm:h-36 shrink-0 flex items-center justify-center">
            <svg
              className="w-32 h-32 sm:w-36 sm:h-36 -rotate-90"
              viewBox="0 0 140 140"
              role="img"
              aria-label={`Total liquid volume: ${homeostasis.totalRawL.toFixed(
                2
              )} L (${bmiWhrBand.statusLabel})`}
            >
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                strokeWidth="10"
                className="stroke-slate-100 dark:stroke-slate-800"
              />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`${ringStrokeClass} transition-[stroke-dashoffset] duration-300`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-slate-50">
                {homeostasis.totalRawL.toFixed(2)} L
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                total volume
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div
              className={`text-xs font-semibold flex items-center gap-1.5 ${
                bmiWhrBand.status === 'too_much'
                  ? 'text-rose-600 dark:text-rose-400'
                  : bmiWhrBand.status === 'optimal'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {bmiWhrBand.status === 'too_much' ? (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              ) : bmiWhrBand.status === 'optimal' ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{bmiWhrBand.statusLabel}</span>
            </div>

            <div className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
              {homeostasis.totalRawL.toFixed(2)} L{' '}
              <span className="text-xs font-sans font-medium text-slate-500 dark:text-slate-400">
                total fluids
              </span>
            </div>

            {/* Automatic BMI/WHR Range Bar */}
            <div className="space-y-1.5 pt-0.5">
              <div className="relative h-3 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                {/* Optimal zone band */}
                <div
                  style={{
                    left: `${minZoneStartPct}%`,
                    width: `${Math.max(8, maxZoneEndPct - minZoneStartPct)}%`,
                  }}
                  className="absolute inset-y-0 bg-emerald-500/25 border-x border-emerald-500/50"
                />
                {/* Current volume fill bar */}
                <div
                  style={{ width: `${currentBarPct}%` }}
                  className={`relative z-10 h-full rounded-full transition-all duration-300 ${
                    bmiWhrBand.status === 'too_much'
                      ? 'bg-rose-500'
                      : bmiWhrBand.status === 'optimal'
                      ? 'bg-emerald-500'
                      : 'bg-sky-500'
                  }`}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>Too small</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  {bmiWhrBand.minL.toFixed(2)}–{bmiWhrBand.maxL.toFixed(2)} L
                </span>
                <span>Too much</span>
              </div>
            </div>
          </div>
        </div>

        {/* Sage Homeostasis Readout Banner */}
        <div
          className={`lg:col-span-7 rounded-2xl border p-4 space-y-2.5 ${
            homeostasis.homeostasisStatus === 'risk'
              ? 'border-rose-500/35 bg-rose-500/8 dark:bg-rose-950/25'
              : homeostasis.homeostasisStatus === 'watch'
              ? 'border-amber-500/35 bg-amber-500/8 dark:bg-amber-950/20'
              : 'border-emerald-500/30 bg-emerald-500/8 dark:bg-emerald-950/20'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <img
                src={SAGE_PORTRAIT_IMAGE.src}
                alt="Sage"
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover ring-1 ring-emerald-500/50 shrink-0"
              />
              <span>Sage Hydration &amp; Balance Check</span>
            </div>

            {onAskSage && (
              <button
                type="button"
                onClick={onAskSage}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <img
                  src={SAGE_PORTRAIT_IMAGE.src}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-3.5 h-3.5 rounded-full object-cover ring-1 ring-white/60 shrink-0"
                />
                <span>Ask Sage About Fluids</span>
              </button>
            )}
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
            {homeostasis.homeostasisSummary}
          </p>

          <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
            <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Longest Gap</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {homeostasis.longestDryGapMin > 0
                  ? `${Math.floor(homeostasis.longestDryGapMin / 60)}h ${
                      homeostasis.longestDryGapMin % 60
                    }m`
                  : homeostasis.entryCount > 0
                  ? 'Single drink'
                  : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">First / Last</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {homeostasis.firstDrinkTime
                  ? `${homeostasis.firstDrinkTime} → ${homeostasis.latestDrinkTime}`
                  : '—'}
              </div>
            </div>
            <div className="rounded-lg bg-white/75 dark:bg-slate-900/60 px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
              <div className="text-slate-500 dark:text-slate-400">Entries Today</div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {homeostasis.entryCount} logged
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Step 1: Neat & Spacious Visual Fluid Class Grid (Artwork + Name + Color Indicator) */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            1. Choose Fluid Class
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Optimal
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              Moderate
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              Risk Watch
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {FLUID_CLASSIFICATIONS.map((cls) => {
            const isSelected = cls.id === selectedFluidId;
            const tierDot =
              cls.homeostasisTier === 'risk'
                ? 'bg-rose-500 ring-2 ring-rose-500/25'
                : cls.homeostasisTier === 'watch'
                ? 'bg-amber-400 ring-2 ring-amber-400/25'
                : 'bg-emerald-500 ring-2 ring-emerald-500/25';

            const selectedRing =
              cls.homeostasisTier === 'risk'
                ? 'border-rose-500 bg-rose-500/10 ring-1 ring-rose-500/35'
                : cls.homeostasisTier === 'watch'
                ? 'border-amber-500 bg-amber-500/10 ring-1 ring-amber-500/35'
                : 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/35';

            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => handleSelectFluidClass(cls.id)}
                className={`fun-option-card relative rounded-2xl border p-3.5 flex flex-col items-center justify-center gap-2.5 text-center transition-all ${
                  isSelected
                    ? `${selectedRing} shadow-sm`
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/45 hover:border-sky-400/50'
                }`}
              >
                <span
                  className={`absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full ${tierDot}`}
                  title={
                    cls.homeostasisTier === 'risk'
                      ? 'Risk watch fluid'
                      : cls.homeostasisTier === 'watch'
                      ? 'Moderate balance fluid'
                      : 'Optimal hydration fluid'
                  }
                />
                <FluidClassArtwork category={cls.id} />
                <span className="font-display text-xs font-bold text-slate-900 dark:text-slate-50 leading-tight">
                  {cls.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Class-Specific Questions + Time & Volume Form */}
      <form
        onSubmit={handleSubmitFluid}
        className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <FluidClassArtwork category={selectedFluidId} size="sm" />
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                2. {activeFluidMeta.title} Details &amp; Timing
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Saved for Sage so he can look after your daily balance
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIntakeTimeInput(getCurrentTimeHHMM())}
              className="min-h-[28px] px-2.5 py-0.5 rounded-md border border-sky-500/40 bg-sky-500/10 text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
            >
              Now
            </button>
            {QUICK_TIME_SLOTS.map((slot) => (
              <button
                key={slot.hhmm}
                type="button"
                onClick={() => setIntakeTimeInput(slot.hhmm)}
                className={`min-h-[28px] px-2 py-0.5 rounded-md border text-[11px] font-mono tabular-nums transition-colors ${
                  intakeTimeInput === slot.hhmm
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {slot.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dynamic Fluid-Class-Specific Questions */}
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/75 dark:bg-slate-950/40 p-3.5 space-y-3">
          {selectedFluidId === 'plain_water' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Water Type
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.waterType === 'still'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, waterType: 'still' }))
                    }
                  >
                    Still / Filtered
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.waterType === 'mineral'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, waterType: 'mineral' }))
                    }
                  >
                    Mineral / Alkaline
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.waterType === 'sparkling'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, waterType: 'sparkling' }))
                    }
                  >
                    Sparkling
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Temperature
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.waterTemp === 'cool'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, waterTemp: 'cool' }))
                    }
                  >
                    Cool / Chilled
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.waterTemp === 'room'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, waterTemp: 'room' }))
                    }
                  >
                    Room Temp
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.waterTemp === 'warm'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, waterTemp: 'warm' }))
                    }
                  >
                    Warm
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'electrolyte_ors' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Sugar &amp; Salt Strength
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.electrolyteFormula === 'zero_sugar'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        electrolyteFormula: 'zero_sugar',
                      }))
                    }
                  >
                    Zero-Sugar Tab
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.electrolyteFormula === 'standard_ors'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        electrolyteFormula: 'standard_ors',
                      }))
                    }
                  >
                    Standard ORS / Coconut
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.electrolyteFormula === 'sports_sugar'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        electrolyteFormula: 'sports_sugar',
                      }))
                    }
                  >
                    Sports Drink (Sugared)
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Why are you taking electrolytes?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.electrolyteReason === 'daily'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, electrolyteReason: 'daily' }))
                    }
                  >
                    Daily Balance
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.electrolyteReason === 'sweat'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, electrolyteReason: 'sweat' }))
                    }
                  >
                    Workout / Heavy Sweat
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.electrolyteReason === 'illness'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        electrolyteReason: 'illness',
                      }))
                    }
                  >
                    Illness / Recovery
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'herbal_unsweetened_tea' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Tea Infusion Type
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.herbalBlend === 'caffeine_free'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        herbalBlend: 'caffeine_free',
                      }))
                    }
                  >
                    Chamomile / Mint (0 mg)
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.herbalBlend === 'green_tea'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, herbalBlend: 'green_tea' }))
                    }
                  >
                    Green / White Tea
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.herbalBlend === 'hibiscus_ginger'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        herbalBlend: 'hibiscus_ginger',
                      }))
                    }
                  >
                    Hibiscus / Ginger
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Did you add honey or sugar?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.herbalSweetener === 'none'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, herbalSweetener: 'none' }))
                    }
                  >
                    Unsweetened
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.herbalSweetener === 'light_honey'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        herbalSweetener: 'light_honey',
                      }))
                    }
                  >
                    Light Honey
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.herbalSweetener === 'sweetened'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        herbalSweetener: 'sweetened',
                      }))
                    }
                  >
                    Sweetened
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'milk_dairy_alt' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Milk / Shake Base
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.milkBase === 'dairy'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, milkBase: 'dairy' }))
                    }
                  >
                    Dairy Milk
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.milkBase === 'almond_soy_unsweetened'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        milkBase: 'almond_soy_unsweetened',
                      }))
                    }
                  >
                    Soy / Almond
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.milkBase === 'oat'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, milkBase: 'oat' }))
                    }
                  >
                    Oat Milk
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.milkBase === 'protein_shake'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, milkBase: 'protein_shake' }))
                    }
                  >
                    Protein Shake
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Sweetening / Flavor
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.milkSweetener === 'plain'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, milkSweetener: 'plain' }))
                    }
                  >
                    Plain / Unsweetened
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.milkSweetener === 'light_vanilla'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        milkSweetener: 'light_vanilla',
                      }))
                    }
                  >
                    Lightly Sweetened
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.milkSweetener === 'chocolate_sweet'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        milkSweetener: 'chocolate_sweet',
                      }))
                    }
                  >
                    Chocolate / Sweet
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'coffee_caffeinated' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Caffeine Strength
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.coffeeStrength === 'mild_1shot'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        coffeeStrength: 'mild_1shot',
                      }))
                    }
                  >
                    1 Shot (~75 mg)
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.coffeeStrength === 'standard_2shot'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        coffeeStrength: 'standard_2shot',
                      }))
                    }
                  >
                    2 Shots (~150 mg)
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.coffeeStrength === 'strong_3shot'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        coffeeStrength: 'strong_3shot',
                      }))
                    }
                  >
                    Strong (~240 mg)
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.coffeeStrength === 'tea_matcha'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        coffeeStrength: 'tea_matcha',
                      }))
                    }
                  >
                    Black Tea / Matcha
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Milk or Sugar Added?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.coffeeAddIns === 'black'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, coffeeAddIns: 'black' }))
                    }
                  >
                    Black (No Sugar)
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.coffeeAddIns === 'milk_only'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, coffeeAddIns: 'milk_only' }))
                    }
                  >
                    With Milk Only
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.coffeeAddIns === 'sweet_syrup'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, coffeeAddIns: 'sweet_syrup' }))
                    }
                  >
                    Sweet / Syrup
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'fruit_juice' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Juice Purity
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.juicePurity === 'fresh_100'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, juicePurity: 'fresh_100' }))
                    }
                  >
                    100% Fresh / Smoothie
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.juicePurity === 'concentrate'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, juicePurity: 'concentrate' }))
                    }
                  >
                    Bottled Concentrate
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.juicePurity === 'nectar_sweetened'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        juicePurity: 'nectar_sweetened',
                      }))
                    }
                  >
                    Sweetened Juice Drink
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Diluted with Water?
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.juiceDilution === 'full'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, juiceDilution: 'full' }))
                    }
                  >
                    Full Strength
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.juiceDilution === 'half_water'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        juiceDilution: 'half_water',
                      }))
                    }
                  >
                    Half-Diluted (50/50 Water)
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'sweetened_soda' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Sugar Variant
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.sodaVariant === 'regular_sugar'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        sodaVariant: 'regular_sugar',
                      }))
                    }
                  >
                    Regular Full-Sugar
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.sodaVariant === 'zero_diet'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, sodaVariant: 'zero_diet' }))
                    }
                  >
                    Zero-Sugar / Diet
                  </OptionPillButton>
                  <OptionPillButton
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
                  </OptionPillButton>
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                  Caffeine Level
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <OptionPillButton
                    active={fluidAnswers.sodaCaffeine === 'none'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, sodaCaffeine: 'none' }))
                    }
                  >
                    Caffeine-Free
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.sodaCaffeine === 'cola_light'}
                    onClick={() =>
                      setFluidAnswers((p) => ({ ...p, sodaCaffeine: 'cola_light' }))
                    }
                  >
                    Standard (~35 mg)
                  </OptionPillButton>
                  <OptionPillButton
                    active={fluidAnswers.sodaCaffeine === 'energy_high'}
                    onClick={() =>
                      setFluidAnswers((p) => ({
                        ...p,
                        sodaCaffeine: 'energy_high',
                      }))
                    }
                  >
                    High (~160 mg)
                  </OptionPillButton>
                </div>
              </div>
            </div>
          )}

          {selectedFluidId === 'alcohol' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <label className="md:col-span-4 block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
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
                      className="w-full min-h-[38px] px-3 pr-10 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-rose-300 dark:border-rose-700/60 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                      % ABV
                    </span>
                  </div>
                </label>

                <div className="md:col-span-8 flex flex-wrap gap-1.5">
                  {ALCOHOL_ABV_PRESETS.map((preset) => (
                    <OptionPillButton
                      key={preset.abv}
                      active={Math.abs(fluidAnswers.alcoholAbvPct - preset.abv) < 0.25}
                      onClick={() => {
                        setAbvInput(String(preset.abv));
                        setFluidAnswers((p) => ({
                          ...p,
                          alcoholAbvPct: preset.abv,
                        }));
                      }}
                    >
                      {preset.label}
                    </OptionPillButton>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                    Mixer / Sugar Added
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <OptionPillButton
                      active={fluidAnswers.alcoholMixer === 'neat_water'}
                      onClick={() =>
                        setFluidAnswers((p) => ({ ...p, alcoholMixer: 'neat_water' }))
                      }
                    >
                      Neat / Water / Soda Water
                    </OptionPillButton>
                    <OptionPillButton
                      active={fluidAnswers.alcoholMixer === 'dry_tonic'}
                      onClick={() =>
                        setFluidAnswers((p) => ({ ...p, alcoholMixer: 'dry_tonic' }))
                      }
                    >
                      Dry Tonic / Wine
                    </OptionPillButton>
                    <OptionPillButton
                      active={fluidAnswers.alcoholMixer === 'sweet_juice_soda'}
                      onClick={() =>
                        setFluidAnswers((p) => ({
                          ...p,
                          alcoholMixer: 'sweet_juice_soda',
                        }))
                      }
                    >
                      Sweet Soda / Juice Mixer
                    </OptionPillButton>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block">
                    Taken With Food?
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <OptionPillButton
                      active={fluidAnswers.alcoholFoodContext === 'with_food'}
                      onClick={() =>
                        setFluidAnswers((p) => ({
                          ...p,
                          alcoholFoodContext: 'with_food',
                        }))
                      }
                    >
                      With a Meal
                    </OptionPillButton>
                    <OptionPillButton
                      active={fluidAnswers.alcoholFoodContext === 'empty_stomach'}
                      onClick={() =>
                        setFluidAnswers((p) => ({
                          ...p,
                          alcoholFoodContext: 'empty_stomach',
                        }))
                      }
                    >
                      Empty Stomach
                    </OptionPillButton>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Volume Presets (fills volume input cleanly — single submit button below) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
            Quick size:
          </span>
          {QUICK_VOLUME_PRESETS.map((opt) => {
            const currentMl = parseVolumeToMl(volumeInput, volumeUnit);
            const isSelectedSize = currentMl === opt.amountMl;
            return (
              <button
                key={opt.amountMl}
                type="button"
                onClick={() => handlePickVolumePreset(opt)}
                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold font-mono tabular-nums transition-colors whitespace-nowrap ${
                  isSelectedSize
                    ? 'border-sky-500 bg-sky-500/20 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-sky-400/60'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Time / Volume / Fluid Name / Context Note */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pt-2 border-t border-slate-200/70 dark:border-slate-800">
          <label className="sm:col-span-3 block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <Clock className="w-3 h-3 text-sky-500" />
              <span>Time Drank</span>
            </span>
            <input
              type="time"
              required
              value={intakeTimeInput}
              onChange={(e) => setIntakeTimeInput(e.target.value)}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </label>

          <div className="sm:col-span-3 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                Volume ({volumeUnit})
              </span>
              <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleSwitchVolumeUnit('L')}
                  className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                    volumeUnit === 'L'
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  L
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchVolumeUnit('ml')}
                  className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                    volumeUnit === 'ml'
                      ? 'bg-sky-600 text-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ml
                </button>
              </div>
            </div>
            <input
              type="number"
              min={volumeUnit === 'L' ? 0.01 : 10}
              max={volumeUnit === 'L' ? 5 : 5000}
              step={volumeUnit === 'L' ? 0.05 : 10}
              value={volumeInput}
              onChange={(e) => setVolumeInput(e.target.value)}
              aria-label={`Fluid volume in ${volumeUnit}`}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <label className="sm:col-span-3 block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Fluid Name
            </span>
            <input
              type="text"
              maxLength={60}
              value={drinkLabelInput}
              onChange={(e) => {
                setDrinkLabelCustomEdited(true);
                setDrinkLabelInput(e.target.value);
              }}
              placeholder={activeFluidMeta.defaultDrinkLabel}
              className="w-full min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </label>

          <label className="sm:col-span-3 block space-y-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Note (optional)
            </span>
            <input
              type="text"
              maxLength={200}
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="With lunch, after run..."
              className="w-full min-h-[40px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </label>

          <div className="sm:col-span-12 flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Record Fluid at {intakeTimeInput}</span>
            </button>
          </div>
        </div>

        {formError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{formError}</p>
        )}
      </form>

      {/* Clean Stored Records Space (Open & Edit Any Mistake — No Duplicate Log Button) */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Recorded Fluids Space ({formatDateShort(selectedDate)})
            </span>
            <span className="ml-2 text-slate-500 dark:text-slate-400">
              Tap any entry to edit date, time, class, or details
            </span>
          </div>
          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 font-semibold">
            {dayLogs.length} {dayLogs.length === 1 ? 'record' : 'records'} ·{' '}
            {homeostasis.totalRawL.toFixed(2)} L ({homeostasis.totalRawMl.toLocaleString()} ml)
          </span>
        </div>

        {dayLogs.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            No fluids recorded for {formatDateShort(selectedDate)} yet.
          </div>
        ) : (
          <div className="space-y-2">
            {dayLogs.map((log) => {
              const cls = getFluidClassification(log.drinkLabel, log.fluidCategory);
              const isEditing = editingLogId === log.logId;
              const wasSaved = justSavedId === log.logId;
              const tierBadgeClass =
                cls.homeostasisTier === 'risk'
                  ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : cls.homeostasisTier === 'watch'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';

              if (isEditing) {
                return (
                  <form
                    key={log.logId}
                    onSubmit={(e) => handleSaveEditedRecord(e, log)}
                    className="rounded-xl border-2 border-sky-500/50 bg-sky-500/5 dark:bg-slate-900/80 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Pencil className="w-3.5 h-3.5 text-sky-500" />
                        <span>Edit Hydration Record</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLogId(null);
                          setEditError(null);
                        }}
                        aria-label="Close record editor"
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <label className="sm:col-span-3 block space-y-1">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Date
                        </span>
                        <input
                          type="date"
                          value={editDateKey}
                          onChange={(e) => setEditDateKey(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </label>

                      <label className="sm:col-span-2 block space-y-1">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Time
                        </span>
                        <input
                          type="time"
                          value={editTimeHHMM}
                          onChange={(e) => setEditTimeHHMM(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </label>

                      <label className="sm:col-span-4 block space-y-1">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Fluid Class
                        </span>
                        <select
                          value={editFluidId}
                          onChange={(e) => {
                            const nextId = e.target.value as FluidCategoryId;
                            setEditFluidId(nextId);
                            const nextCls = FLUID_CLASSIFICATION_MAP[nextId];
                            setEditSugarPer100(String(nextCls.estimatedSugarGPer100Ml));
                            if (nextId === 'alcohol' && Number(editAlcoholAbv) <= 0) {
                              setEditAlcoholAbv('5.0');
                            } else if (nextId !== 'alcohol') {
                              setEditAlcoholAbv('0');
                            }
                          }}
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        >
                          {FLUID_CLASSIFICATIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.title}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="sm:col-span-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Volume ({editUnit})
                          </span>
                          <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => handleSwitchEditUnit('L')}
                              className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                                editUnit === 'L'
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              L
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSwitchEditUnit('ml')}
                              className={`px-1.5 py-0.5 text-[10px] font-semibold ${
                                editUnit === 'ml'
                                  ? 'bg-sky-600 text-white'
                                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              ml
                            </button>
                          </div>
                        </div>
                        <input
                          type="number"
                          min={editUnit === 'L' ? 0.01 : 10}
                          max={editUnit === 'L' ? 5 : 5000}
                          step={editUnit === 'L' ? 0.05 : 10}
                          value={editVolumeValue}
                          onChange={(e) => setEditVolumeValue(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <label className="sm:col-span-4 block space-y-1">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Fluid Name
                        </span>
                        <input
                          type="text"
                          maxLength={60}
                          value={editDrinkLabel}
                          onChange={(e) => setEditDrinkLabel(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </label>

                      {editFluidId === 'alcohol' && (
                        <label className="sm:col-span-2 block space-y-1">
                          <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            Alcohol (% ABV)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={95}
                            step={0.5}
                            value={editAlcoholAbv}
                            onChange={(e) => setEditAlcoholAbv(e.target.value)}
                            className="w-full min-h-[38px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                        </label>
                      )}

                      {(editFluidId === 'coffee_caffeinated' ||
                        editFluidId === 'sweetened_soda' ||
                        editFluidId === 'herbal_unsweetened_tea') && (
                        <label className="sm:col-span-2 block space-y-1">
                          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                            Caffeine (mg)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            step={5}
                            value={editCaffeineMg}
                            onChange={(e) => setEditCaffeineMg(e.target.value)}
                            className="w-full min-h-[38px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                          />
                        </label>
                      )}

                      <label className="sm:col-span-2 block space-y-1">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Sugar (g/100ml)
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          step={0.5}
                          value={editSugarPer100}
                          onChange={(e) => setEditSugarPer100(e.target.value)}
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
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
                        } block space-y-1`}
                      >
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                          Notes
                        </span>
                        <input
                          type="text"
                          maxLength={200}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          placeholder="Reason, brand, or correction note..."
                          className="w-full min-h-[38px] px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                        />
                      </label>
                    </div>

                    {editError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">{editError}</p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingLogId(null);
                          onDeleteWaterLog(log.logId);
                        }}
                        className="min-h-[34px] px-3 py-1 rounded-lg border border-rose-500/35 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1"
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
                          className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="min-h-[34px] px-3.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Save Changes</span>
                        </button>
                      </div>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={log.logId}
                  className={`rounded-xl border px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors ${
                    wasSaved
                      ? 'border-emerald-500/50 bg-emerald-500/10'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/40 hover:border-sky-400/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openEditRecord(log)}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left focus-visible:outline-none"
                  >
                    <FluidClassArtwork category={cls.id} size="sm" />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                          {log.timeHHMM}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-50 truncate">
                          {log.drinkLabel}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${tierBadgeClass}`}
                        >
                          {cls.shortLabel}
                        </span>
                        {typeof log.alcoholAbvPct === 'number' && log.alcoholAbvPct > 0 && (
                          <span className="text-[10px] font-mono font-semibold text-rose-600 dark:text-rose-400">
                            {log.alcoholAbvPct.toFixed(1)}% ABV
                          </span>
                        )}
                        {wasSaved && (
                          <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            Saved
                          </span>
                        )}
                      </div>

                      {log.notes && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {log.notes}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-xs font-bold text-sky-600 dark:text-sky-400">
                      {(log.amountMl / 1000).toFixed(2)} L{' '}
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        ({log.amountMl} ml)
                      </span>
                    </span>

                    <button
                      type="button"
                      onClick={() => openEditRecord(log)}
                      aria-label={`Open and edit ${log.drinkLabel} at ${log.timeHHMM}`}
                      className="min-h-[32px] px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteWaterLog(log.logId)}
                      aria-label={`Delete ${log.amountMl} ml ${log.drinkLabel} entry`}
                      className="min-h-[32px] min-w-[32px] rounded-md flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
