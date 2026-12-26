import {
  isValidMedicalDateKey,
  isValidMedicalRecordId,
  PRIMARY_MEDICAL_RECORD_ID,
  sanitizeMedicalRecordFields,
  VALID_GLYCEMIC_STATUSES,
  VALID_KIDNEY_STAGES,
  VALID_LIVER_STATUSES,
} from '../lib/medicalRecords.ts';
import type {
  GlycemicStatus,
  KidneyStage,
  LiverStatus,
  MedicalRecord,
} from '../types/telemetry.ts';

export const MEDICAL_RECORDS_COLLECTION = 'medicalRecords';

export type SanitizedMedicalRecordData<TTimestamp = unknown> = MedicalRecord & {
  updatedAt: TTimestamp;
};

/**
 * Produces the exact 14-field payload matching `isValidMedicalRecord` in `firestore.rules`
 * and `firebase-blueprint.json`. No extra/shadow fields are emitted.
 */
export function buildSanitizedMedicalRecordData<TTimestamp>(
  record: Partial<MedicalRecord>,
  uid: string,
  updatedAt: TTimestamp
): SanitizedMedicalRecordData<TTimestamp> {
  const clean = sanitizeMedicalRecordFields(record, uid);
  return {
    recordId: clean.recordId || PRIMARY_MEDICAL_RECORD_ID,
    ownerId: uid,
    egfrMlMin: clean.egfrMlMin,
    kidneyStage: clean.kidneyStage,
    liverStatus: clean.liverStatus,
    glycemicStatus: clean.glycemicStatus,
    hba1cPct: clean.hba1cPct,
    fluidRestrictionMl: clean.fluidRestrictionMl,
    heartConditionFluidCaution: clean.heartConditionFluidCaution,
    conditionsSummary: clean.conditionsSummary,
    medicationsSummary: clean.medicationsSummary,
    clinicalNotes: clean.clinicalNotes,
    lastLabDate: clean.lastLabDate,
    updatedAt,
  };
}

/**
 * Parses a Firestore document into a strict `MedicalRecord`.
 * Returns `null` if ownership or required invariants fail.
 */
export function readMedicalRecordFromDoc(
  data: Record<string, unknown> | undefined | null,
  fallbackDocId: string,
  expectedOwnerId: string
): MedicalRecord | null {
  if (!data || typeof data !== 'object') return null;

  const ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
  if (!ownerId || ownerId !== expectedOwnerId) return null;

  const recordId =
    typeof data.recordId === 'string' && isValidMedicalRecordId(data.recordId)
      ? data.recordId
      : isValidMedicalRecordId(fallbackDocId)
      ? fallbackDocId
      : '';
  if (!recordId) return null;

  const kidneyStage = VALID_KIDNEY_STAGES.includes(data.kidneyStage as KidneyStage)
    ? (data.kidneyStage as KidneyStage)
    : '';
  const liverStatus = VALID_LIVER_STATUSES.includes(data.liverStatus as LiverStatus)
    ? (data.liverStatus as LiverStatus)
    : '';
  const glycemicStatus = VALID_GLYCEMIC_STATUSES.includes(data.glycemicStatus as GlycemicStatus)
    ? (data.glycemicStatus as GlycemicStatus)
    : '';

  const rawDate = typeof data.lastLabDate === 'string' ? data.lastLabDate.trim() : '';
  const lastLabDate = isValidMedicalDateKey(rawDate) ? rawDate : '';

  return sanitizeMedicalRecordFields(
    {
      recordId,
      ownerId,
      egfrMlMin: typeof data.egfrMlMin === 'number' ? data.egfrMlMin : 0,
      kidneyStage,
      liverStatus,
      glycemicStatus,
      hba1cPct: typeof data.hba1cPct === 'number' ? data.hba1cPct : 0,
      fluidRestrictionMl:
        typeof data.fluidRestrictionMl === 'number' ? data.fluidRestrictionMl : 0,
      heartConditionFluidCaution: Boolean(data.heartConditionFluidCaution),
      conditionsSummary:
        typeof data.conditionsSummary === 'string' ? data.conditionsSummary : '',
      medicationsSummary:
        typeof data.medicationsSummary === 'string' ? data.medicationsSummary : '',
      clinicalNotes: typeof data.clinicalNotes === 'string' ? data.clinicalNotes : '',
      lastLabDate,
    },
    ownerId
  );
}
