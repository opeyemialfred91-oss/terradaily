import type {
  GlycemicStatus,
  KidneyStage,
  LiverStatus,
  MedicalRecord,
} from '../types/telemetry.ts';

export const PRIMARY_MEDICAL_RECORD_ID = 'primary';

export const MEDICAL_RECORD_LIMITS = {
  maxRecordIdLen: 64,
  minEgfr: 5,
  maxEgfr: 180,
  minHbA1c: 3.5,
  maxHbA1c: 18,
  minFluidRestrictionMl: 500,
  maxFluidRestrictionMl: 4000,
  maxConditionsLen: 160,
  maxMedicationsLen: 160,
  maxNotesLen: 240,
} as const;

export const VALID_KIDNEY_STAGES: readonly KidneyStage[] = [
  '',
  'normal',
  'ckd_stage_1_2',
  'ckd_stage_3a',
  'ckd_stage_3b',
  'ckd_stage_4_5',
];

export const VALID_LIVER_STATUSES: readonly LiverStatus[] = [
  '',
  'normal',
  'mild_impairment',
  'moderate_or_severe',
];

export const VALID_GLYCEMIC_STATUSES: readonly GlycemicStatus[] = [
  '',
  'normal',
  'prediabetes',
  'diabetes',
];

export const DEFAULT_MEDICAL_RECORD: MedicalRecord = {
  recordId: PRIMARY_MEDICAL_RECORD_ID,
  ownerId: 'local-device',
  egfrMlMin: 0,
  kidneyStage: '',
  liverStatus: '',
  glycemicStatus: '',
  hba1cPct: 0,
  fluidRestrictionMl: 0,
  heartConditionFluidCaution: false,
  conditionsSummary: '',
  medicationsSummary: '',
  clinicalNotes: '',
  lastLabDate: '',
};

export interface MedicalFluidModifiers {
  hasClinicalInputs: boolean;
  effectiveEgfrMlMin: number;
  renalClearanceFactor: number; // 0.45 .. 1.0 (1.0 = normal clearance)
  alcoholClearanceFactor: number; // 0.35 .. 1.0
  caffeineClearanceFactor: number; // 0.4 .. 1.0
  sugarLoadMultiplier: number; // 1.0 .. 1.65
  dailyFluidCeilingMl: number | null;
  hasFluidCaution: boolean;
  cautionSummary: string | null;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function isValidMedicalRecordId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 64 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function isValidMedicalDateKey(dateKey: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey);
}

export function sanitizeMedicalRecordFields(
  input: Partial<MedicalRecord> | null | undefined,
  ownerId: string
): MedicalRecord {
  const raw = input ?? {};
  const recordId =
    typeof raw.recordId === 'string' && isValidMedicalRecordId(raw.recordId)
      ? raw.recordId
      : PRIMARY_MEDICAL_RECORD_ID;

  const rawEgfr = Number(raw.egfrMlMin);
  const egfrMlMin =
    Number.isFinite(rawEgfr) && rawEgfr > 0
      ? Math.round(clamp(rawEgfr, MEDICAL_RECORD_LIMITS.minEgfr, MEDICAL_RECORD_LIMITS.maxEgfr))
      : 0;

  const rawHbA1c = Number(raw.hba1cPct);
  const hba1cPct =
    Number.isFinite(rawHbA1c) && rawHbA1c > 0
      ? Math.round(clamp(rawHbA1c, MEDICAL_RECORD_LIMITS.minHbA1c, MEDICAL_RECORD_LIMITS.maxHbA1c) * 10) / 10
      : 0;

  const rawFluidCap = Number(raw.fluidRestrictionMl);
  const fluidRestrictionMl =
    Number.isFinite(rawFluidCap) && rawFluidCap > 0
      ? Math.round(
          clamp(
            rawFluidCap,
            MEDICAL_RECORD_LIMITS.minFluidRestrictionMl,
            MEDICAL_RECORD_LIMITS.maxFluidRestrictionMl
          )
        )
      : 0;

  const kidneyStage = VALID_KIDNEY_STAGES.includes(raw.kidneyStage as KidneyStage)
    ? (raw.kidneyStage as KidneyStage)
    : '';
  const liverStatus = VALID_LIVER_STATUSES.includes(raw.liverStatus as LiverStatus)
    ? (raw.liverStatus as LiverStatus)
    : '';
  const glycemicStatus = VALID_GLYCEMIC_STATUSES.includes(raw.glycemicStatus as GlycemicStatus)
    ? (raw.glycemicStatus as GlycemicStatus)
    : '';

  const rawDate = typeof raw.lastLabDate === 'string' ? raw.lastLabDate.trim() : '';
  const lastLabDate = isValidMedicalDateKey(rawDate) ? rawDate : '';

  return {
    recordId,
    ownerId,
    egfrMlMin,
    kidneyStage,
    liverStatus,
    glycemicStatus,
    hba1cPct,
    fluidRestrictionMl,
    heartConditionFluidCaution: Boolean(raw.heartConditionFluidCaution),
    conditionsSummary:
      typeof raw.conditionsSummary === 'string'
        ? raw.conditionsSummary.trim().slice(0, MEDICAL_RECORD_LIMITS.maxConditionsLen)
        : '',
    medicationsSummary:
      typeof raw.medicationsSummary === 'string'
        ? raw.medicationsSummary.trim().slice(0, MEDICAL_RECORD_LIMITS.maxMedicationsLen)
        : '',
    clinicalNotes:
      typeof raw.clinicalNotes === 'string'
        ? raw.clinicalNotes.trim().slice(0, MEDICAL_RECORD_LIMITS.maxNotesLen)
        : '',
    lastLabDate,
  };
}

export function hasMedicalRecordData(record?: MedicalRecord | null): boolean {
  if (!record) return false;
  return Boolean(
    record.egfrMlMin > 0 ||
      record.kidneyStage !== '' ||
      record.liverStatus !== '' ||
      record.glycemicStatus !== '' ||
      record.hba1cPct > 0 ||
      record.fluidRestrictionMl > 0 ||
      record.heartConditionFluidCaution ||
      record.conditionsSummary.trim() !== '' ||
      record.medicationsSummary.trim() !== '' ||
      record.clinicalNotes.trim() !== '' ||
      record.lastLabDate.trim() !== ''
  );
}

/**
 * Resolves an effective kidney filtration estimate (eGFR mL/min/1.73m²).
 * Uses explicit lab eGFR when provided, or a conservative stage midpoint if only stage is selected.
 */
export function deriveEffectiveEgfr(record?: MedicalRecord | null): number {
  if (!record) return 0;
  if (typeof record.egfrMlMin === 'number' && Number.isFinite(record.egfrMlMin) && record.egfrMlMin >= MEDICAL_RECORD_LIMITS.minEgfr) {
    return Math.round(clamp(record.egfrMlMin, MEDICAL_RECORD_LIMITS.minEgfr, MEDICAL_RECORD_LIMITS.maxEgfr));
  }
  switch (record.kidneyStage) {
    case 'normal':
      return 95;
    case 'ckd_stage_1_2':
      return 75;
    case 'ckd_stage_3a':
      return 52;
    case 'ckd_stage_3b':
      return 37;
    case 'ckd_stage_4_5':
      return 20;
    default:
      return 0;
  }
}

/**
 * Translates optional user-entered medical records into physiological fluid concentration
 * and clinician fluid-safety modifiers. Never prescribes medical treatment or overrides clinician limits.
 */
export function computeMedicalFluidModifiers(
  record?: MedicalRecord | null
): MedicalFluidModifiers {
  if (!record || !hasMedicalRecordData(record)) {
    return {
      hasClinicalInputs: false,
      effectiveEgfrMlMin: 0,
      renalClearanceFactor: 1,
      alcoholClearanceFactor: 1,
      caffeineClearanceFactor: 1,
      sugarLoadMultiplier: 1,
      dailyFluidCeilingMl: null,
      hasFluidCaution: false,
      cautionSummary: null,
    };
  }

  const effectiveEgfrMlMin = deriveEffectiveEgfr(record);
  // Standard reference filtration starts around 90 mL/min/1.73m².
  // Below 90, perceived metabolite & fluid clearance slows proportionally down to a safe floor of 0.45.
  const renalClearanceFactor =
    effectiveEgfrMlMin > 0 && effectiveEgfrMlMin < 90
      ? Math.round(clamp(effectiveEgfrMlMin / 90, 0.45, 1) * 1000) / 1000
      : 1;

  const liverAlcoholPenalty =
    record.liverStatus === 'moderate_or_severe'
      ? 0.55
      : record.liverStatus === 'mild_impairment'
      ? 0.78
      : 1;
  const liverCaffeinePenalty =
    record.liverStatus === 'moderate_or_severe'
      ? 0.65
      : record.liverStatus === 'mild_impairment'
      ? 0.85
      : 1;

  const alcoholClearanceFactor =
    Math.round(clamp(renalClearanceFactor * liverAlcoholPenalty, 0.35, 1) * 1000) / 1000;
  const caffeineClearanceFactor =
    Math.round(clamp(renalClearanceFactor * liverCaffeinePenalty, 0.4, 1) * 1000) / 1000;

  let sugarLoadMultiplier = 1;
  if (record.glycemicStatus === 'diabetes' || (record.hba1cPct > 0 && record.hba1cPct >= 6.5)) {
    sugarLoadMultiplier = 1.45;
  } else if (
    record.glycemicStatus === 'prediabetes' ||
    (record.hba1cPct > 0 && record.hba1cPct >= 5.7)
  ) {
    sugarLoadMultiplier = 1.22;
  }
  if (renalClearanceFactor < 0.85) {
    sugarLoadMultiplier = Math.min(1.65, sugarLoadMultiplier + (1 - renalClearanceFactor) * 0.35);
  }
  sugarLoadMultiplier = Math.round(sugarLoadMultiplier * 1000) / 1000;

  const dailyFluidCeilingMl =
    typeof record.fluidRestrictionMl === 'number' &&
    Number.isFinite(record.fluidRestrictionMl) &&
    record.fluidRestrictionMl >= MEDICAL_RECORD_LIMITS.minFluidRestrictionMl
      ? Math.round(
          clamp(
            record.fluidRestrictionMl,
            MEDICAL_RECORD_LIMITS.minFluidRestrictionMl,
            MEDICAL_RECORD_LIMITS.maxFluidRestrictionMl
          )
        )
      : null;

  const hasFluidCaution = Boolean(
    dailyFluidCeilingMl !== null ||
      record.heartConditionFluidCaution ||
      (effectiveEgfrMlMin > 0 && effectiveEgfrMlMin < 45)
  );

  const summaryParts: string[] = [];
  if (effectiveEgfrMlMin > 0) {
    const pct = Math.round(renalClearanceFactor * 100);
    summaryParts.push(
      renalClearanceFactor < 0.99
        ? `eGFR ${effectiveEgfrMlMin} (${pct}% filtration pace)`
        : `eGFR ${effectiveEgfrMlMin} (normal filtration)`
    );
  }
  if (record.liverStatus === 'mild_impairment' || record.liverStatus === 'moderate_or_severe') {
    summaryParts.push(
      record.liverStatus === 'moderate_or_severe'
        ? 'slower hepatic alcohol/caffeine clearance'
        : 'mildly slower hepatic clearance'
    );
  }
  if (sugarLoadMultiplier > 1.05) {
    summaryParts.push(`heightened liquid sugar load (${sugarLoadMultiplier.toFixed(2)}x)`);
  }
  if (dailyFluidCeilingMl !== null) {
    summaryParts.push(`clinician fluid cap ${(dailyFluidCeilingMl / 1000).toFixed(2)} L/day`);
  } else if (record.heartConditionFluidCaution) {
    summaryParts.push('fluid-overload caution enabled');
  }

  return {
    hasClinicalInputs: true,
    effectiveEgfrMlMin,
    renalClearanceFactor,
    alcoholClearanceFactor,
    caffeineClearanceFactor,
    sugarLoadMultiplier,
    dailyFluidCeilingMl,
    hasFluidCaution,
    cautionSummary: summaryParts.length > 0 ? summaryParts.join(' · ') : null,
  };
}
